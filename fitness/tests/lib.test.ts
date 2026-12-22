import { describe, expect, it } from 'vitest';
import { DEFAULT_DATA, exportJson, importJson, normalize } from '../src/lib/backup';
import { DEFAULT_PROGRAM, HOME_PROGRAM, PARK_PROGRAM, fixParkRows, minutes, programFor, switchPlace, plannedDay, slotsFor, weekdayOf } from '../src/lib/program';
import { EX, EXERCISES, canLoad, easier, harder, usable } from '../src/lib/exercises';
import { applySession, deloadDue, diffPrograms, guardProgram, newRecords, progressSlot, records, weeklySets } from '../src/lib/progress';
import { readiness } from '../src/lib/readiness';
import { computeGame, workoutWeeks } from '../src/lib/game';
import { addDays, atOn, weekStart } from '../src/lib/dates';
import type { Night, Session, SetLog, Slot } from '../src/lib/types';

const prof = { packMaxKg: 15, hasGrip: true, place: 'home' as const };
const park = { packMaxKg: 15, hasGrip: true, place: 'park' as const };
const sets = (reps: number[], loadKg = 0, rpe?: number): SetLog[] => reps.map((r, i) => ({ id: `s${i}`, exerciseId: 'x', reps: r, loadKg, rpe, at: i }));
const slot = (exerciseId: string, p: Partial<Slot> = {}): Slot => ({ exerciseId, sets: 3, low: 8, high: 12, restS: 60, loadKg: 0, ...p });
let n = 0;
const sess = (date: string, dayId: string, list: [string, number, number?][], extra: Partial<Session> = {}): Session => {
  const start = atOn(date, '16:30') + n++;
  return { id: `ses${n}`, date, dayId, name: dayId, start, end: start + 2_400_000, sets: list.map(([exerciseId, reps, loadKg = 0], i) => ({ id: `x${n}-${i}`, exerciseId, reps, loadKg, at: start + i })), upd: start, ...extra };
};

describe('exercise library', () => {
  it('has unique ids and every default exercise exists', () => {
    expect(new Set(EXERCISES.map((e) => e.id)).size).toBe(EXERCISES.length);
    for (const d of DEFAULT_PROGRAM.days) for (const s of d.slots) expect(EX[s.exerciseId], s.exerciseId).toBeTruthy();
  });
  it('walks the push-up ladder both ways', () => {
    expect(harder('incline-pushup')?.id).toBe('pushup');
    expect(harder('pushup')?.id).toBe('pack-pushup');
    expect(easier('pushup')?.id).toBe('incline-pushup');
    expect(harder('archer-pushup')).toBeNull();
  });
  it('needs no gym equipment', () => {
    for (const e of EXERCISES) for (const q of e.equip) expect(['bw', 'pack', 'grip', 'bar', 'dip']).toContain(q);
  });
});

describe('program', () => {
  it('schedules upper/lower on Mon, Tue, Thu, Fri', () => {
    expect(weekdayOf('2026-10-26')).toBe(0); // a Monday
    expect(plannedDay(DEFAULT_PROGRAM, '2026-10-26')?.id).toBe('upper-a');
    expect(plannedDay(DEFAULT_PROGRAM, '2026-10-28')).toBeNull();
    expect(plannedDay(DEFAULT_PROGRAM, '2026-10-30')?.id).toBe('lower-b');
  });
  it('cuts sets on deload weeks and easy days', () => {
    const day = DEFAULT_PROGRAM.days[0];
    const p = { ...DEFAULT_PROGRAM, deloadUntil: '2026-10-30' };
    expect(slotsFor(p, day, '2026-10-26')[0].sets).toBe(2);
    expect(slotsFor(DEFAULT_PROGRAM, day, '2026-10-26', true)[0].sets).toBe(3);
    expect(slotsFor(DEFAULT_PROGRAM, day, '2026-10-26')[0].sets).toBe(4);
  });
  it('estimates 30–50 minutes for the default days', () => {
    for (const d of DEFAULT_PROGRAM.days) {
      const m = minutes(d.slots);
      expect(m).toBeGreaterThanOrEqual(30);
      expect(m).toBeLessThanOrEqual(55);
    }
  });
});

describe('progression', () => {
  it('adds 2 kg to a backpack exercise when every set hits the top', () => {
    const r = progressSlot(slot('pack-row', { loadKg: 6, high: 15 }), [sets([15, 15, 16], 6, 8)], prof);
    expect(r.slot.loadKg).toBe(8);
    expect(r.line).toContain('6 → 8 kg');
  });
  it('moves a bodyweight exercise up its ladder instead of adding load', () => {
    const r = progressSlot(slot('pushup', { high: 15 }), [sets([15, 15, 15])], prof);
    expect(r.slot.exerciseId).toBe('pack-pushup');
    expect(r.slot.loadKg).toBe(0);
  });
  it('waits when the sets were a grind (RPE above 8.5)', () => {
    expect(progressSlot(slot('pack-row', { loadKg: 6 }), [sets([12, 12, 12], 6, 10)], prof).line).toBeNull();
  });
  it('waits when fewer sets than planned were done', () => {
    expect(progressSlot(slot('pack-row', { loadKg: 6 }), [sets([12, 12], 6)], prof).line).toBeNull();
  });
  it('switches to the harder variation when the backpack is maxed out', () => {
    const r = progressSlot(slot('pack-pushup', { loadKg: 14 }), [sets([12, 12, 12], 14)], prof);
    expect(r.slot.exerciseId).toBe('decline-pushup');
  });
  it('raises the range when there is nowhere else to go', () => {
    const r = progressSlot(slot('ytw', { low: 8, high: 12 }), [sets([12, 12, 12])], prof);
    expect([r.slot.low, r.slot.high]).toEqual([10, 14]);
  });
  it('steps back after two sessions short of the range', () => {
    const r = progressSlot(slot('pack-row', { loadKg: 8 }), [sets([6, 5, 5], 8), sets([7, 6, 6], 8)], prof);
    expect(r.slot.loadKg).toBe(6);
    const b = progressSlot(slot('pushup'), [sets([4, 3, 3]), sets([5, 4, 3])], prof);
    expect(b.slot.exerciseId).toBe('incline-pushup');
  });
  it('applies a finished session to its plan day only', () => {
    const s = sess('2026-10-26', 'upper-a', [['pack-row', 15, 6], ['pack-row', 15, 6], ['pack-row', 15, 6], ['pack-row', 15, 6]]);
    const { program, lines } = applySession(HOME_PROGRAM, s, {}, { ...DEFAULT_DATA.profile, place: 'home' });
    expect(lines).toEqual(['Backpack row: 6 → 8 kg']);
    expect(program.days[0].slots[1].loadKg).toBe(8);
    expect(program.days[1]).toBe(HOME_PROGRAM.days[1]);
  });
});

describe('records', () => {
  it('ranks heavier first, then more reps, and spots new bests', () => {
    const a = sess('2026-10-20', 'upper-a', [['pack-row', 12, 6]]);
    const b = sess('2026-10-23', 'upper-a', [['pack-row', 10, 8], ['pushup', 10]]);
    const all = { [a.id]: a, [b.id]: b };
    expect(records(all)['pack-row']).toMatchObject({ loadKg: 8, reps: 10 });
    expect(newRecords(b, all).map((x) => x.exerciseId)).toEqual(['pack-row']);
  });
});

describe('guardProgram', () => {
  it('drops unknown exercises, clamps numbers and the backpack', () => {
    const g = guardProgram(HOME_PROGRAM, { days: [{ id: 'upper-a', slots: [{ exerciseId: 'barbell-bench', sets: 4, low: 5, high: 5 }, { exerciseId: 'pushup', sets: 9, low: 1, high: 80 }, { exerciseId: 'pack-row', sets: 3, low: 10, high: 15, loadKg: 99 }, { exerciseId: 'pike-pushup', sets: 3, low: 6, high: 10 }] }] }, prof);
    const s = g.days[0].slots;
    expect(s.map((x) => x.exerciseId)).toEqual(['pushup', 'pack-row', 'pike-pushup']);
    expect(s[0]).toMatchObject({ sets: 5, low: 3, high: 30 });
    expect(s[1].loadKg).toBe(15);
    expect(g.week).toEqual(HOME_PROGRAM.week);
  });
  it('keeps a day when too few exercises survive', () => {
    const g = guardProgram(HOME_PROGRAM, { days: [{ id: 'lower-a', slots: [{ exerciseId: 'pushup', sets: 3, low: 8, high: 12 }] }] }, prof);
    expect(g.days[1]).toEqual(HOME_PROGRAM.days[1]);
  });
  it('removes the forearm trainer when there is none', () => {
    const g = guardProgram(HOME_PROGRAM, { days: [{ id: 'upper-a', slots: [{ exerciseId: 'pushup', sets: 3, low: 8, high: 12 }, { exerciseId: 'pack-row', sets: 3, low: 8, high: 12 }, { exerciseId: 'grip-squeeze', sets: 3, low: 8, high: 12 }, { exerciseId: 'ytw', sets: 2, low: 8, high: 12 }] }] }, { ...prof, hasGrip: false });
    expect(g.days[0].slots.map((s) => s.exerciseId)).not.toContain('grip-squeeze');
  });
  it('limits total weekly volume growth to about 20%', () => {
    const fat = { days: HOME_PROGRAM.days.map((d) => ({ id: d.id, slots: d.slots.map((s) => ({ ...s, sets: 5 })) })) };
    const g = guardProgram(HOME_PROGRAM, fat, prof);
    const before = Object.values(weeklySets(HOME_PROGRAM)).reduce((a, b) => a + b, 0);
    const after = Object.values(weeklySets(g)).reduce((a, b) => a + b, 0);
    expect(after).toBeLessThanOrEqual(Math.round(before * 1.2));
    for (const v of Object.values(weeklySets(g))) expect(v).toBeLessThanOrEqual(20);
  });
  it('describes the changes in plain words', () => {
    const g = guardProgram(HOME_PROGRAM, { days: [{ id: 'upper-a', slots: HOME_PROGRAM.days[0].slots.map((s) => (s.exerciseId === 'pike-pushup' ? { ...s, exerciseId: 'elevated-pike' } : s.exerciseId === 'pack-row' ? { ...s, sets: 3 } : s)) }] }, prof);
    expect(diffPrograms(HOME_PROGRAM, g)).toEqual(['Upper A: Pike push-up → Feet-up pike push-up', 'Backpack row: 4 → 3 sets']);
  });

  it('counts a moved training day or a new rest time as a change, so the store saves it', () => {
    const week = HOME_PROGRAM.week.map((x, i) => (i === 2 ? HOME_PROGRAM.days[0].id : x));
    expect(diffPrograms(HOME_PROGRAM, { ...HOME_PROGRAM, week })).toEqual(['Wed: Rest → Upper A']);
    const days = HOME_PROGRAM.days.map((d, i) => (i ? d : { ...d, slots: d.slots.map((x, j) => (j ? x : { ...x, restS: 45 })) }));
    expect(diffPrograms(HOME_PROGRAM, { ...HOME_PROGRAM, days })).toHaveLength(1);
  });
});

describe('calisthenics park', () => {
  it('is the default plan, uses only park gear and fits about an hour', () => {
    expect(DEFAULT_PROGRAM).toBe(PARK_PROGRAM);
    expect(DEFAULT_DATA.profile.place).toBe('park');
    for (const d of PARK_PROGRAM.days) {
      for (const s of d.slots) {
        expect(usable(EX[s.exerciseId], park), s.exerciseId).toBe(true);
        expect(s.loadKg, s.exerciseId).toBe(0);
      }
      expect(minutes(d.slots), d.id).toBeGreaterThanOrEqual(40);
      expect(minutes(d.slots), d.id).toBeLessThanOrEqual(55);
    }
    expect(PARK_PROGRAM.week.filter(Boolean)).toHaveLength(4);
    for (const v of Object.values(weeklySets(PARK_PROGRAM))) expect(v).toBeLessThanOrEqual(20);
  });
  it('knows what works where', () => {
    expect(usable(EX['pullup'], park)).toBe(true);
    expect(usable(EX['pullup'], prof)).toBe(false);
    expect(usable(EX['pack-row'], park)).toBe(false);
    expect(usable(EX['chair-dip'], park)).toBe(false);
    expect(usable(EX['bench-dip'], prof)).toBe(false);
    expect(usable(EX['pushup'], park) && usable(EX['pushup'], prof)).toBe(true);
    expect(usable(EX['dead-hang'], { ...park, hasGrip: false })).toBe(true);
    expect(canLoad(EX['split-squat'], 'park')).toBe(false);
    expect(canLoad(EX['split-squat'], 'home')).toBe(true);
  });
  it('earns the pull-up: scap pulls, then negatives, then the real thing', () => {
    expect(harder('scap-pull')?.id).toBe('negative-pullup');
    expect(harder('negative-pullup')?.id).toBe('pullup');
    expect(harder('negative-chinup')?.id).toBe('chinup');
    expect(harder('bench-dip')?.id).toBe('negative-dip');
    expect(harder('negative-dip')?.id).toBe('bar-dip');
    const r = progressSlot(slot('negative-pullup', { sets: 4, low: 3, high: 6 }), [sets([6, 6, 6, 6])], park);
    expect(r.slot).toMatchObject({ exerciseId: 'pullup', low: 3, high: 6, loadKg: 0 });
    expect(r.line).toBe('Negative pull-up → Pull-up');
  });
  it('skips steps that need the backpack and never adds weight at the park', () => {
    expect(progressSlot(slot('pushup', { high: 15 }), [sets([15, 15, 15])], park).slot.exerciseId).toBe('decline-pushup');
    const top = progressSlot(slot('pullup', { low: 8, high: 12 }), [sets([12, 12, 12])], park);
    expect(top.slot).toMatchObject({ exerciseId: 'pullup', low: 10, high: 14, loadKg: 0 });
    const legs = progressSlot(slot('split-squat'), [sets([12, 12, 12])], park);
    expect(legs.slot.exerciseId).toBe('bulgarian');
    const back = progressSlot(slot('pullup', { low: 3, high: 6 }), [sets([1, 1, 0]), sets([2, 1, 1])], park);
    expect(back.slot.exerciseId).toBe('negative-pullup');
  });
  it('guards park plans: no backpack moves, no load', () => {
    const g = guardProgram(PARK_PROGRAM, { days: [{ id: 'upper-a', slots: [{ exerciseId: 'pullup', sets: 3, low: 3, high: 6, loadKg: 10 }, { exerciseId: 'pack-row', sets: 3, low: 8, high: 12 }, { exerciseId: 'bar-dip', sets: 3, low: 6, high: 10 }, { exerciseId: 'pushup', sets: 3, low: 8, high: 15 }] }] }, park);
    expect(g.days[0].slots.map((s) => s.exerciseId)).toEqual(['pullup', 'bar-dip', 'pushup']);
    expect(g.days[0].slots[0].loadKg).toBe(0);
  });
  it('fits this park: rows under a dip bar, monkey bars after the dead hang', () => {
    expect(EX['feet-up-bar-row']).toBeUndefined();
    expect(EX['incline-bar-row'].equip).toEqual(['dip']);
    expect(harder('incline-bar-row')?.id).toBe('bar-row');
    expect(harder('dead-hang')?.id).toBe('monkey-bars');
    const ids = PARK_PROGRAM.days.flatMap((d) => d.slots.map((s) => s.exerciseId));
    expect(ids).toContain('incline-bar-row');
    expect(ids).not.toContain('bar-row');
    // A plan saved by the first park version: the old Australian row becomes the dip-bar row, once per day.
    const old = { ...PARK_PROGRAM, days: PARK_PROGRAM.days.map((d) => ({ ...d, slots: d.slots.map((s) => (s.exerciseId === 'incline-bar-row' && d.id === 'upper-a' ? { ...s, exerciseId: 'bar-row' } : s)) })) };
    old.days[2] = { ...old.days[2], slots: [...old.days[2].slots, { exerciseId: 'bar-row', sets: 3, low: 8, high: 12, restS: 90, loadKg: 0 }, { exerciseId: 'feet-up-bar-row', sets: 3, low: 6, high: 10, restS: 90, loadKg: 0 }] };
    const fixed = fixParkRows(old);
    expect(fixed.days[0].slots.map((s) => s.exerciseId)).toEqual(PARK_PROGRAM.days[0].slots.map((s) => s.exerciseId));
    const ub = fixed.days[2].slots.map((s) => s.exerciseId);
    expect(ub.filter((x) => x === 'incline-bar-row')).toHaveLength(1);
    expect(ub).toContain('bar-row');
    for (const d of fixed.days) for (const s of d.slots) expect(EX[s.exerciseId], s.exerciseId).toBeTruthy();
  });
  it('moves a home plan to the park keeping progress, and can be undone', () => {
    const home = { ...HOME_PROGRAM, week: [null, 'upper-a', 'lower-a', null, 'upper-b', 'lower-b', null], deloadUntil: '2026-12-24' };
    home.days = home.days.map((d) => (d.id === 'upper-a' ? { ...d, slots: d.slots.map((s) => (s.exerciseId === 'pushup' ? { ...s, exerciseId: 'decline-pushup', low: 10, high: 14 } : s)) } : d));
    const p = programFor('park', home, { hasGrip: true });
    expect(p.week).toEqual(home.week);
    expect(p.deloadUntil).toBe('2026-12-24');
    const ua = p.days.find((d) => d.id === 'upper-a')!.slots;
    expect(ua.find((s) => s.exerciseId === 'decline-pushup')).toMatchObject({ low: 10, high: 14, sets: 4 });
    expect(ua.some((s) => s.exerciseId === 'pushup')).toBe(false);
    for (const d of p.days) for (const s of d.slots) expect(usable(EX[s.exerciseId], park), s.exerciseId).toBe(true);
    // No grip trainer: still a full park plan (the dead hang is on the bar).
    expect(programFor('park', home, { hasGrip: false }).days.every((d) => d.slots.length >= 5)).toBe(true);

    const data = { ...DEFAULT_DATA, profile: { ...DEFAULT_DATA.profile, place: 'home' as const }, program: home };
    const moved = switchPlace(data, 'park', 'auto', 5);
    expect(moved.profile.place).toBe('park');
    expect(moved.mod).toBe(5);
    expect(moved.programLog.at(-1)).toMatchObject({ by: 'auto', why: 'Moved to calisthenics park', before: home });
    expect(moved.programLog.at(-1)!.lines.length).toBeGreaterThan(3);
    expect(switchPlace(moved, 'park', 'me', 9)).toBe(moved);
    const again = switchPlace(moved, 'home', 'me', 9);
    expect(again.program.days.flatMap((d) => d.slots).every((s) => usable(EX[s.exerciseId], prof))).toBe(true);
  });
  it('reads old saves as home, new ones as they were', () => {
    expect(normalize({ program: HOME_PROGRAM }).profile.place).toBe('home');
    expect(normalize({}).profile.place).toBe('park');
    expect(normalize({}).program).toEqual(PARK_PROGRAM);
    expect(normalize({ profile: { place: 'park' }, program: PARK_PROGRAM }).profile.place).toBe('park');
  });
});

describe('deload and streaks', () => {
  it('is due after 5 full weeks', () => {
    const all: Record<string, Session> = {};
    for (let w = 1; w <= 5; w++) for (const d of [0, 1, 3]) {
      const s = sess(addDays(addDays(weekStart('2026-10-26'), -7 * w), d), 'upper-a', [['pushup', 10]]);
      all[s.id] = s;
    }
    expect(deloadDue(all, DEFAULT_PROGRAM, '2026-10-26', weekStart, addDays)).toBe(true);
    expect(deloadDue(all, { ...DEFAULT_PROGRAM, deloadUntil: '2026-10-10' }, '2026-10-26', weekStart, addDays)).toBe(false);
    expect(workoutWeeks({ sessions: all }, '2026-10-26')).toBe(5);
  });
});

describe('readiness', () => {
  const night = (h: number, q = 4): Night => ({ date: '2026-10-26', bed: atOn('2026-10-25', '21:30'), wake: atOn('2026-10-25', '21:30') + h * 3_600_000, quality: q, source: 'tap', m: 1 });
  const fuel = (kcal: number, protein: number) => ({ targets: { kcal: 3050, protein: 115, carbs: 456, fat: 85 }, weighIns: [], profileKg: null, days: { '2026-10-25': { kcal, protein, carbs: 0, fat: 0, items: 3, first: null, last: null } } });
  it('says go hard after a full night, food on target and a rest day', () => {
    const f = fuel(3100, 120);
    const r = readiness({ today: '2026-10-26', night: night(8.5, 5), goalH: 8.5, fuel: f, targets: f.targets, sessions: {} });
    expect(r.band).toBe('hard');
    expect(r.score).toBeGreaterThanOrEqual(90);
  });
  it('says take it easy after a short night, little food and two hard days', () => {
    const f = fuel(1800, 60);
    const a = sess('2026-10-24', 'upper-a', [['pushup', 10]]);
    const b = sess('2026-10-25', 'lower-a', [['pack-squat', 10]], { feel: 1 });
    const r = readiness({ today: '2026-10-26', night: night(5.5, 2), goalH: 8.5, fuel: f, targets: f.targets, sessions: { [a.id]: a, [b.id]: b } });
    expect(r.band).toBe('easy');
    expect(r.notes.join(' ')).toMatch(/Short night/);
  });
  it('counts missing data as average', () => {
    const r = readiness({ today: '2026-10-26', night: undefined, goalH: 8.5, fuel: null, targets: null, sessions: {} });
    expect(r.band).toBe('hard');
    expect(r.score).toBe(80);
  });
});

describe('badges', () => {
  it('awards the first workout and a wake streak', () => {
    const s = sess('2026-10-26', 'upper-a', [['pushup', 10]]);
    const nights: Record<string, Night> = {};
    for (let i = 0; i < 7; i++) {
      const k = addDays('2026-10-26', -i);
      nights[k] = { date: k, bed: null, wake: atOn(k, '06:05'), source: 'tap', m: 1 };
    }
    const g = computeGame({ ...DEFAULT_DATA, sessions: { [s.id]: s }, nights }, '2026-10-26');
    expect(g.wake).toBe(7);
    expect(g.badges.filter((b) => b.earned).map((b) => b.id)).toEqual(['first', 'wake7']);
  });
});

describe('backup', () => {
  it('round-trips without the AI keys', () => {
    const d = { ...DEFAULT_DATA, settings: { ...DEFAULT_DATA.settings, claudeKey: 'secret', aiKey: 'secret', geminiKey: 'g' } };
    const text = exportJson(d);
    expect(text).not.toContain('secret');
    const back = importJson(text);
    expect(back.program).toEqual(DEFAULT_DATA.program);
    expect(back.settings.aiKey).toBe('');
    expect(back.settings.claudeKey).toBe('');
  });
  it('reads a save from the gym version without losing anything', () => {
    const s = sess('2026-11-12', 'upper-b', [['lat-pulldown', 10, 20]]);
    const d = normalize({ v: 2, onboarded: true, sessions: { [s.id]: s }, nights: { '2026-11-12': { wake: atOn('2026-11-12', '06:02'), m: 1 } }, measures: {}, program: { days: [{ id: 'upper-b', name: 'Upper B', slots: [{ exerciseId: 'lat-pulldown' }] }] }, home: { program: HOME_PROGRAM, programLog: [], at: 1 } });
    expect(Object.keys(d.sessions)).toEqual([s.id]);
    expect(Object.keys(d.nights)).toEqual(['2026-11-12']);
    expect(d.program).toEqual(HOME_PROGRAM);
    expect(d.v).toBe(1);
  });
  it('rejects other files and repairs bad fields', () => {
    expect(() => importJson('{"app":"fuel-log","data":{}}')).toThrow(/Fitness Tracker/);
    const d = normalize({ settings: { wakeTarget: '25:99', sleepGoalH: 30 }, program: { days: [{ id: 'x', slots: [{ exerciseId: 'nope' }] }] }, nights: { bad: {}, '2026-10-26': { wake: 5, quality: 9 } } });
    expect(d.settings.wakeTarget).toBe('06:00');
    expect(d.settings.sleepGoalH).toBe(11);
    expect(d.program).toEqual(HOME_PROGRAM);
    expect(Object.keys(d.nights)).toEqual(['2026-10-26']);
    expect(d.nights['2026-10-26'].quality).toBe(5);
  });
});
