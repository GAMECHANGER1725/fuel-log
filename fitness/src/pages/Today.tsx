import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { EX, targetText } from '../lib/exercises';
import { WEEKDAYS, inDeload, minutes, plannedDay, slotsFor } from '../lib/program';
import { addDays, dateOf, fmtDate, weekStart } from '../lib/dates';
import { clock12, clockOf, durationMin, hm, onTime, wakeOffset } from '../lib/sleep';
import { BAND_LABEL } from '../lib/readiness';
import { currentAi, morningBriefing, useCoach } from '../lib/coach';
import { friendlyError, hasAi } from '../lib/ai';
import { Bar, Head, Icon, ProfileLink, Ring, go, toast, useGame, useToday } from '../components/ui';
import { useFuelData, useReadiness } from '../components/data';
import type { PlanDay } from '../lib/types';

export default function Today() {
  const today = useToday();
  const program = useStore((s) => s.program);
  const active = useStore((s) => s.active);
  const sessions = useStore((s) => s.sessions);
  const startWorkout = useStore((s) => s.startWorkout);
  const ready = useReadiness();
  const planned = plannedDay(program, today);
  const doneToday = Object.values(sessions).filter((s) => s.date === today);
  const [pick, setPick] = useState(false);
  const easy = ready.band === 'easy';

  const start = (day: PlanDay) => {
    startWorkout(day, easy);
    go('workout');
  };

  const day = planned;
  const slots = day ? slotsFor(program, day, today, easy) : [];

  return (
    <main>
      <Head over={fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long' })} title={doneToday.length ? 'Done for today' : day ? day.name : 'Rest day'} right={<ProfileLink />} />
      <div className="page">
        <WakeCard />

        <section className="card soft stack" style={{ gap: 16 }} aria-label="Readiness">
          <div className="row" style={{ gap: 18, flexWrap: 'wrap' }}>
            <Ring size={124} width={12} frac={ready.score / 100} track="var(--s3)" color={easy ? 'var(--warn)' : 'var(--acc)'}>
              <span className="num" style={{ fontSize: 40, lineHeight: 1 }}>{ready.score}</span>
              <span className="small mut">out of 100</span>
            </Ring>
            <div className="stack grow" style={{ gap: 12, minWidth: 148 }}>
              <div className="stack" style={{ gap: 0 }}>
                <span className="small mut">Readiness</span>
                <h2 className="h2">{BAND_LABEL[ready.band]}</h2>
              </div>
              <div className="parts">
                {([['Sleep', ready.sleep, 40, 'var(--sleep)'], ['Food', ready.fuel, 30, 'var(--fuel)'], ['Recovery', ready.load, 30, 'var(--acc)']] as const).map(([l, v, max, c]) => (
                  <div key={l}>
                    <span>{l}</span>
                    <Bar value={v} max={max} color={c} height={6} label={l} />
                    <span>{v}/{max}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <Briefing fallback={ready.notes.slice(0, 2).join('. ') + (ready.notes.length ? '.' : '')} />
          {active ? (
            <button className="btn primary block" onClick={() => go('workout')}>
              <Icon name="play" size={18} fill /> Resume {active.name}
            </button>
          ) : doneToday.length ? (
            <p className="bold">{doneToday.map((s) => s.name).join(' and ')} done. Eat well and get to bed on time.</p>
          ) : day ? (
            <button className="btn primary block" onClick={() => start(day)}>
              <Icon name="play" size={18} fill /> Start workout · {minutes(slots)} min{easy ? ', lighter' : ''}
            </button>
          ) : (
            <button className="btn block" onClick={() => setPick(!pick)}>
              Rest day. Train anyway?
            </button>
          )}
          {pick && !day && (
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {program.days.map((d) => (
                <button key={d.id} className="chip" onClick={() => start(d)}>{d.name}</button>
              ))}
            </div>
          )}
        </section>

        {day && !doneToday.length && (
          <section className="card" style={{ padding: '6px 18px' }} aria-label="Today's exercises">
            {inDeload(program, today) && <p className="small mut" style={{ paddingTop: 12 }}>Lighter week: fewer sets so your body can catch up.</p>}
            {slots.map((s) => {
              const e = EX[s.exerciseId];
              return (
                <div className="item" key={s.exerciseId}>
                  <span className="grow bold">{e?.name ?? s.exerciseId}</span>
                  <span className="small mut" style={{ textAlign: 'right' }}>
                    {s.sets} × {targetText(e, s.low, s.high)}
                    {s.loadKg ? ` · ${s.loadKg} kg` : ''}
                  </span>
                </div>
              );
            })}
          </section>
        )}

        <FuelStrip />
        <WeekStrip />
      </div>
    </main>
  );
}

function WakeCard() {
  const today = useToday();
  const night = useStore((s) => s.nights[today]);
  const wakeTarget = useStore((s) => s.settings.wakeTarget);
  const wokeUp = useStore((s) => s.wokeUp);
  const g = useGame();
  const hour = new Date().getHours();
  if (night?.wake == null) {
    if (hour >= 14) return null;
    return (
      <button
        className="card"
        style={{ display: 'flex', alignItems: 'center', gap: 14, border: 0, textAlign: 'left', color: 'var(--ink)', width: '100%' }}
        onClick={() => {
          wokeUp();
          const n = useStore.getState().nights[today];
          toast(onTime(n, wakeTarget) ? 'Up on time. Nice.' : 'Logged. Aim for the target tomorrow.');
        }}
      >
        <span style={{ width: 52, height: 52, borderRadius: 18, background: 'var(--sleep)', color: 'var(--on-sleep)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          <Icon name="sun" size={26} />
        </span>
        <span className="grow">
          <span className="h2" style={{ display: 'block' }}>I’m up</span>
          <span className="small mut">Target {clock12(wakeTarget)}{g.wake ? ` · ${g.wake}-day streak` : ''}</span>
        </span>
        <Icon name="right" />
      </button>
    );
  }
  const off = wakeOffset(night, wakeTarget) ?? 0;
  const dur = durationMin(night);
  return (
    <a href="#/sleep" className="card tight" style={{ display: 'flex', alignItems: 'center', gap: 14, color: 'var(--ink)', textDecoration: 'none' }}>
      <span style={{ width: 46, height: 46, borderRadius: 16, background: 'var(--sleep-soft)', color: 'var(--sleep)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
        <Icon name="sun" />
      </span>
      <span className="grow">
        <span className="bold" style={{ display: 'block' }}>
          Up at {clockOf(night.wake)}, {off <= 15 ? (off < -5 ? 'early' : 'on time') : `${off} min late`}
        </span>
        <span className="small mut">
          {dur != null ? `${hm(dur)} sleep` : 'No bedtime logged'}
          {g.wake ? ` · ${g.wake}-day wake streak` : ''}
        </span>
      </span>
    </a>
  );
}

/** The coach's morning briefing (once a day, with an AI key), else readiness notes. */
function Briefing({ fallback }: { fallback: string }) {
  const today = useToday();
  const b = useCoach((c) => c.briefing);
  const [busy, setBusy] = useState(false);
  const ai = hasAi(currentAi());
  const fresh = b?.date === today;
  const load = () => {
    setBusy(true);
    morningBriefing()
      .catch((e) => toast(friendlyError(e)))
      .finally(() => setBusy(false));
  };
  useEffect(() => {
    if (ai && !fresh && !busy) {
      useCoach.getState().set({ briefing: b ? { ...b, date: today } : null }); // one try a day
      load();
    }
  }, [ai, today]);
  if (fresh && b) {
    return (
      <div className="stack" style={{ gap: 6 }}>
        <p className="bold" style={{ fontSize: 16 }}>{b.headline}</p>
        {b.train && <p className="small" style={{ opacity: 0.9 }}>{b.train}</p>}
      </div>
    );
  }
  return <p className="bold" style={{ fontSize: 15 }}>{busy ? 'Your coach is reading last night and yesterday…' : fallback || 'Log sleep and food to sharpen this.'}</p>;
}

function FuelStrip() {
  const today = useToday();
  const fuel = useFuelData();
  const t = fuel?.targets;
  const f = fuel?.days[today];
  const text = !fuel ? 'Link Fuel Log to see your food here' : t ? `${Math.max(0, Math.round(t.kcal - (f?.kcal ?? 0))).toLocaleString('en-AU')} kcal and ${Math.max(0, Math.round(t.protein - (f?.protein ?? 0)))} g protein to go` : 'No targets in Fuel Log yet';
  return (
    <a href="#/fuel" className="card tight" style={{ display: 'flex', alignItems: 'center', gap: 14, color: 'var(--ink)', textDecoration: 'none' }}>
      <span className="ico" style={{ background: 'var(--fuel-soft)', color: 'var(--fuel)' }}><Icon name="flame" /></span>
      <span className="grow">
        <span className="small mut" style={{ display: 'block' }}>From Fuel Log</span>
        <span className="bold">{text}</span>
      </span>
      <Icon name="right" />
    </a>
  );
}

function WeekStrip() {
  const today = useToday();
  const program = useStore((s) => s.program);
  const sessions = useStore((s) => s.sessions);
  const ws = weekStart(today);
  const done = new Set(Object.values(sessions).map((s) => s.date));
  return (
    <section className="card stack" style={{ gap: 12 }} aria-label="This week">
      <div className="between">
        <h2 className="h2">This week</h2>
        <a href="#/train" className="small bold" style={{ textDecoration: 'none' }}>Plan</a>
      </div>
      <div className="week">
        {WEEKDAYS.map((w, i) => {
          const k = addDays(ws, i);
          const plan = program.week[i];
          const cls = done.has(k) ? 'done' : plan && k >= today ? 'plan' : '';
          return (
            <div key={w}>
              <i className={`${cls}${k === today ? ' today' : ''}`} aria-label={`${w}: ${done.has(k) ? 'done' : plan ? 'planned' : 'rest'}`}>
                {done.has(k) ? <Icon name="check" size={18} stroke={3} /> : dateOf(k).getDate()}
              </i>
              {w}
            </div>
          );
        })}
      </div>
    </section>
  );
}
