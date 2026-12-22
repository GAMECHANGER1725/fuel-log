import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalize } from '../src/lib/backup';
import { attempts, complete, friendlyError, toClaude, toGemini, type AiConfig, type Body } from '../src/lib/ai';

const cfg = (patch: Partial<AiConfig> = {}): AiConfig => ({ claudeKey: '', claudeModel: 'claude-opus-5-6', aiKey: 'ds', aiModel: 'deepseek-v4.1-flash:free', geminiKey: 'gm', geminiModel: 'gemini-flash-latest', aiFirst: 'deepseek', ...patch });
const body: Body = { messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'hi' }], json: true };

const ok = (url: string) =>
  url.includes('googleapis')
    ? { candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: 'from gemini' }] } }] }
    : { choices: [{ message: { content: 'from deepseek' } }] };

/** fetch that answers each URL with the next status in its list (200 = a normal reply). */
function fakeFetch(statuses: { ds?: number[]; gm?: number[] }) {
  const calls: string[] = [];
  const f = vi.fn(async (url: string, init: { body: string }) => {
    const who = url.includes('googleapis') ? 'gm' : 'ds';
    calls.push(`${who}:${who === 'gm' ? url.split('/models/')[1].split(':')[0] : JSON.parse(init.body).model}`);
    const status = statuses[who]?.shift() ?? 200;
    return { ok: status === 200, status, json: async () => (status === 200 ? ok(url) : { error: { message: status === 429 ? 'Rate limit reached' : 'nope' } }) };
  });
  vi.stubGlobal('fetch', f);
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('ai providers', () => {
  it('orders the attempts by the first choice, with Gemini Flash-Lite as an extra try', () => {
    expect(attempts(cfg()).map((a) => `${a.provider}:${a.model}`)).toEqual(['deepseek:deepseek-v4.1-flash:free', 'gemini:gemini-flash-latest', 'gemini:gemini-flash-lite-latest']);
    expect(attempts(cfg({ aiFirst: 'gemini' }))[0].provider).toBe('gemini');
    expect(attempts(cfg({ aiKey: '' })).every((a) => a.provider === 'gemini')).toBe(true);
    expect(attempts(cfg({ aiKey: ' ', geminiKey: '' }))).toEqual([]);
  });

  it('uses DeepSeek while it works', async () => {
    const calls = fakeFetch({});
    expect(await complete(cfg(), body)).toEqual(['from deepseek', 'deepseek-v4.1-flash:free']);
    expect(calls).toEqual(['ds:deepseek-v4.1-flash:free']);
  });

  it('switches to Gemini when DeepSeek hits its limit, skipping Gemini’s thinking', async () => {
    const calls = fakeFetch({ ds: [429] });
    expect(await complete(cfg(), body)).toEqual(['from gemini', 'gemini-flash-latest']);
    expect(calls).toEqual(['ds:deepseek-v4.1-flash:free', 'gm:gemini-flash-latest']);
  });

  it('a rejected Gemini key goes straight to DeepSeek, not to Flash-Lite', async () => {
    const calls = fakeFetch({ gm: [401] });
    expect((await complete(cfg({ aiFirst: 'gemini' }), body))[0]).toBe('from deepseek');
    expect(calls).toEqual(['gm:gemini-flash-latest', 'ds:deepseek-v4.1-flash:free']);
  });

  it('when everything is used up, says so and names both', async () => {
    fakeFetch({ ds: [429], gm: [429, 429] });
    const e = await complete(cfg(), body).catch((x) => x);
    expect(friendlyError(e)).toMatch(/Both DeepSeek and Gemini/);
  });

  it('with only one key, the limit message points to the other as a backup', async () => {
    fakeFetch({ ds: [429] });
    const e = await complete(cfg({ geminiKey: '' }), body).catch((x) => x);
    expect(friendlyError(e)).toMatch(/DeepSeek has hit the limit.*Gemini key/);
  });

  /** Claude answers with this status and body; the others work. */
  function claudeSays(status: number, reply: object) {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL, init: { body: string }) => {
      const claude = String(url).includes('api.anthropic.com');
      calls.push(claude ? 'claude' : 'other');
      if (claude) expect(JSON.parse(init.body).model).toBe('claude-opus-5-6');
      return new Response(JSON.stringify(claude ? reply : ok(String(url))), { status: claude ? status : 200, headers: { 'content-type': 'application/json' } });
    }));
    return calls;
  }
  const claude = cfg({ claudeKey: 'cl', aiFirst: 'claude' });
  const message = (stop_reason: string) => ({ type: 'message', role: 'assistant', stop_reason, content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: 'from claude' }] });
  const failure = (type: string, m: string) => ({ type: 'error', error: { type, message: m } });

  it('tries Claude first, then DeepSeek, then Gemini', async () => {
    expect(attempts(claude).map((a) => a.provider)).toEqual(['claude', 'deepseek', 'gemini', 'gemini']);
    const calls = claudeSays(200, message('end_turn'));
    expect(await complete(claude, body)).toEqual(['from claude', 'claude-opus-5-6']);
    expect(calls).toEqual(['claude']);
  });

  it.each([
    ['out of credits', 400, failure('invalid_request_error', 'Your credit balance is too low to access the Anthropic API.')],
    ['billing problem', 402, failure('billing_error', 'Payment required')],
    ['rate limited', 429, failure('rate_limit_error', 'Slow down')],
    ['overloaded', 529, failure('overloaded_error', 'Overloaded')],
    ['bad key', 401, failure('authentication_error', 'invalid x-api-key')],
    ['refusal', 200, message('refusal')],
    ['cut off', 200, message('max_tokens')],
  ])('goes to the backup when Claude fails: %s', async (_n, status, reply) => {
    const calls = claudeSays(status as number, reply as object);
    expect((await complete(claude, body))[0]).toBe('from deepseek');
    expect(calls).toEqual(['claude', 'other']);
  });

  it('goes to the backup when Claude can’t be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      if (String(url).includes('anthropic')) throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify(ok(String(url))));
    }));
    expect((await complete(claude, body))[0]).toBe('from deepseek');
  });

  it('with only a Claude key, used-up credits read as a limit and suggest a backup', async () => {
    claudeSays(400, failure('invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'));
    const e = await complete({ ...claude, aiKey: '', geminiKey: '' }, body).catch((x) => x);
    expect(friendlyError(e)).toMatch(/Claude has hit the limit.*TokenHarbor or Gemini key/);
  });

  it('turns a chat request into Claude’s format, starting with the user', () => {
    const c = toClaude({
      messages: [
        { role: 'system', content: 'rules' },
        { role: 'assistant', content: 'left over from a trimmed chat' },
        { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }, { type: 'text', text: 'what is this' }] },
      ],
    }, 'claude-opus-5-6');
    expect(c.system).toBe('rules');
    expect(c.messages).toEqual([{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }, { type: 'text', text: 'what is this' }] }]);
  });

  it('moves old saves to Claude first, and keeps a later choice', () => {
    const first = (settings: object) => normalize({ settings }).settings.aiFirst;
    expect(first({ aiKey: 'k', aiFirst: 'deepseek' })).toBe('claude');
    expect(first({ claudeKey: '', aiFirst: 'gemini' })).toBe('gemini');
  });

  it('turns a chat request into Gemini’s format', () => {
    const g = toGemini({
      messages: [
        { role: 'system', content: 'rules' },
        { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }, { type: 'text', text: 'what is this' }] },
        { role: 'assistant', content: 'a dal' },
      ],
      json: true,
    });
    expect(g.system_instruction).toEqual({ parts: [{ text: 'rules' }] });
    expect(g.contents[0]).toEqual({ role: 'user', parts: [{ inline_data: { mime_type: 'image/png', data: 'AAAA' } }, { text: 'what is this' }] });
    expect(g.contents[1].role).toBe('model');
    expect(g.generationConfig?.responseMimeType).toBe('application/json');
  });
});
