// The weekly plan. Default: the calisthenics park, upper/lower, 4 days a week, about an hour each.
// Built for a 15-year-old on a bulk: moderate volume, reps well short of failure, progress by adding
// reps, then a harder variation (or backpack weight at home; progress.ts). The coach can change it within limits.
// The home plan (backpack, chair, forearm trainer) stays one switch away in Profile.

import type { AppData, Place, PlanDay, Program, ProgramChange, Slot } from './types';
import { dateOf } from './dates';
import { EX, PLACE_LABEL, canLoad, usable, type Gear } from './exercises';
import { diffPrograms } from './progress';

const S = (exerciseId: string, sets: number, low: number, high: number, restS = 90, loadKg = 0): Slot => ({ exerciseId, sets, low, high, restS, loadKg });

// Park: about 45–50 minutes of sets and rest, plus a 5–10 minute warm-up (shown in the player), so about an hour.
// Pull-ups start as negatives (lowering only) until you can do a few clean ones; dips start on the bench.
export const PARK_PROGRAM: Program = {
  days: [
    {
      id: 'upper-a',
      name: 'Upper A',
      slots: [S('negative-pullup', 4, 3, 6, 120), S('incline-bar-row', 4, 8, 12, 90), S('pushup', 4, 8, 15, 90), S('pike-pushup', 3, 6, 10, 90), S('hanging-knee-raise', 3, 8, 12, 60), S('dead-hang', 3, 20, 40, 60)],
    },
    {
      id: 'lower-a',
      name: 'Lower A',
      slots: [S('bulgarian', 4, 8, 12, 120), S('step-up', 3, 10, 12, 75), S('single-leg-rdl', 3, 8, 12, 75), S('glute-bridge', 3, 12, 20, 60), S('calf-raise', 3, 12, 20, 45), S('plank', 3, 30, 60, 60)],
    },
    {
      id: 'upper-b',
      name: 'Upper B',
      slots: [S('negative-chinup', 4, 3, 6, 120), S('bench-dip', 4, 8, 15, 90), S('incline-bar-row', 3, 10, 15, 90), S('diamond-pushup', 3, 6, 12, 90), S('scap-pull', 3, 8, 12, 60), S('hollow-hold', 3, 20, 40, 60)],
    },
    {
      id: 'lower-b',
      name: 'Lower B',
      slots: [S('split-squat', 4, 8, 12, 90), S('reverse-lunge', 3, 10, 12, 75), S('single-leg-hip-thrust', 3, 10, 15, 75), S('calf-raise', 3, 12, 20, 45), S('side-plank', 3, 20, 40, 45), S('dead-hang', 3, 20, 40, 75)],
    },
  ],
  // Mon upper, Tue lower, Wed rest, Thu upper, Fri lower, weekend rest.
  week: ['upper-a', 'lower-a', null, 'upper-b', 'lower-b', null, null],
  deloadUntil: null,
};

export const HOME_PROGRAM: Program = {
  days: [
    {
      id: 'upper-a',
      name: 'Upper A',
      slots: [S('pushup', 4, 8, 15), S('pack-row', 4, 10, 15, 90, 6), S('pike-pushup', 3, 6, 10), S('pack-curl', 3, 10, 15, 60, 4), S('ytw', 2, 8, 12, 45), S('grip-squeeze', 3, 15, 25, 45)],
    },
    {
      id: 'lower-a',
      name: 'Lower A',
      slots: [S('pack-squat', 4, 10, 15, 90, 6), S('pack-rdl', 3, 10, 15, 90, 6), S('split-squat', 3, 8, 12, 60), S('calf-raise', 3, 12, 20, 45), S('plank', 3, 30, 60, 45)],
    },
    {
      id: 'upper-b',
      name: 'Upper B',
      slots: [S('diamond-pushup', 3, 6, 12), S('one-arm-row', 4, 8, 12, 60, 6), S('chair-dip', 3, 8, 15, 60), S('pack-reverse-fly', 3, 12, 15, 45, 2), S('hollow-hold', 3, 20, 40, 45), S('pack-farmer', 3, 30, 60, 60, 8)],
    },
    {
      id: 'lower-b',
      name: 'Lower B',
      slots: [S('bulgarian', 3, 8, 12, 75), S('single-leg-bridge', 3, 10, 15, 60), S('step-up', 3, 10, 12, 60), S('wall-sit', 2, 30, 60, 60), S('side-plank', 2, 20, 40, 45), S('grip-hold', 3, 20, 40, 45)],
    },
  ],
  // Mon upper, Tue lower, Wed rest, Thu upper, Fri lower, weekend rest.
  week: ['upper-a', 'lower-a', null, 'upper-b', 'lower-b', null, null],
  deloadUntil: null,
};

export const DEFAULT_PROGRAM = PARK_PROGRAM;

/**
 * The plan for training somewhere else, built from that place's template but keeping what you've earned:
 * a slot whose ladder you've already been climbing (and whose step works there) keeps your exercise and range;
 * your weekly schedule and any lighter week stay as they are. Backpack weight is dropped at the park.
 */
export function programFor(place: Place, cur: Program, g: Pick<Gear, 'hasGrip'>): Program {
  const tpl = place === 'park' ? PARK_PROGRAM : HOME_PROGRAM;
  const gear: Gear = { hasGrip: g.hasGrip, place };
  const mine = cur.days.flatMap((d) => d.slots);
  const inTpl = new Set(tpl.days.flatMap((d) => d.slots.map((s) => s.exerciseId)));
  const days = tpl.days.map((d) => {
    const taken = new Set<string>();
    const slots: Slot[] = [];
    for (const t of d.slots) {
      const te = EX[t.exerciseId];
      // Your own slot for this exercise, else one further up the same ladder that works here.
      const same = mine.find((m) => m.exerciseId === t.exerciseId);
      const ahead = mine
        .filter((m) => {
          const e = EX[m.exerciseId];
          // (Not one the plan already has on another day, so the days stay different.)
          return e && te && e.ladder === te.ladder && e.unit === te.unit && e.step > te.step && usable(e, gear) && !taken.has(e.id) && !inTpl.has(e.id);
        })
        .sort((a, b) => EX[b.exerciseId].step - EX[a.exerciseId].step)[0];
      const have = ahead ?? same;
      const s = have ? { ...t, exerciseId: have.exerciseId, low: have.low, high: have.high, loadKg: have.loadKg } : t;
      if (!usable(EX[s.exerciseId], gear) || taken.has(s.exerciseId)) continue;
      taken.add(s.exerciseId);
      slots.push({ ...s, loadKg: canLoad(EX[s.exerciseId], place) ? s.loadKg : 0 });
    }
    return { ...d, slots };
  });
  const ids = new Set(days.map((d) => d.id));
  const week = cur.week.length === 7 && cur.week.some((w) => w && ids.has(w)) ? cur.week.map((w) => (w && ids.has(w) ? w : null)) : tpl.week;
  return { days, week, deloadUntil: cur.deloadUntil };
}

/** Move the plan to another place (Profile switch, or the one-time move to the park). Undo puts the old plan back. */
export function switchPlace(d: AppData, place: Place, by: ProgramChange['by'], now: number): AppData {
  if (d.profile.place === place) return d;
  const program = programFor(place, d.program, d.profile);
  const change: ProgramChange = { at: now, by, why: `Moved to ${PLACE_LABEL[place].toLowerCase()}`, lines: diffPrograms(d.program, program), before: d.program };
  return { ...d, profile: { ...d.profile, place }, program, programLog: [...d.programLog, change].slice(-20), mod: now };
}

/**
 * The first park plan (persist version 3) had an Australian row under a hip-height bar, which this park doesn't have.
 * Rows now go under a dip bar: the old Australian row becomes the dip-bar row, the old feet-up row the feet-up one.
 */
export function fixParkRows(p: Program): Program {
  const MAP: Record<string, string> = { 'bar-row': 'incline-bar-row', 'feet-up-bar-row': 'bar-row' };
  const days = p.days.map((d) => {
    const seen = new Set<string>();
    const slots = d.slots
      .map((s) => (MAP[s.exerciseId] ? { ...s, exerciseId: MAP[s.exerciseId] } : s))
      .filter((s) => !seen.has(s.exerciseId) && !!seen.add(s.exerciseId));
    return { ...d, slots };
  });
  return { ...p, days };
}

/** Monday = 0 … Sunday = 6. */
export const weekdayOf = (date: string) => (dateOf(date).getDay() + 6) % 7;
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const dayById = (p: Program, id: string | null | undefined): PlanDay | null => p.days.find((d) => d.id === id) ?? null;

/** The plan day scheduled for a date, or null on a rest day. */
export const plannedDay = (p: Program, date: string): PlanDay | null => dayById(p, p.week[weekdayOf(date)]);

export const inDeload = (p: Program, date: string) => !!p.deloadUntil && date <= p.deloadUntil;

/** Today's version of a day: fewer sets in a deload week or when readiness says take it easy. */
export function slotsFor(p: Program, day: PlanDay, date: string, easy = false): Slot[] {
  const cut = inDeload(p, date) ? 0.6 : easy ? 0.75 : 1;
  return day.slots.map((s) => ({ ...s, sets: Math.max(1, Math.round(s.sets * cut)) }));
}

/** Rough session length in minutes: each set (about 40 s, or the hold time; twice for one side at a time) plus the rest after it. */
export function minutes(slots: Slot[]): number {
  const s = slots.reduce((t, x) => {
    const e = EX[x.exerciseId];
    const work = (e?.unit === 'secs' ? x.high : 40) * (e?.perSide ? 2 : 1);
    return t + x.sets * (work + x.restS);
  }, 0);
  return Math.round(s / 60 / 5) * 5 || 5;
}
