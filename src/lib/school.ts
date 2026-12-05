// School days and bell times, so the app knows when you're at school (phones away) and when it's the holidays.
//
// ponytail: one school's calendar is built in: NSW government school terms (Eastern division) and Melonba High's
// bell times, from education.nsw.gov.au and the school's website. Add the next year's terms to TERMS when the
// department publishes them; past the last term the app falls back to treating every weekday as a school day.
// One-off days (sick, excursion, pupil-free) are marked per day with `DayLog.school`.

import type { DayLog, Entry } from './types';
import { dateOf, fmtDate } from './dates';

/** First and last student day of each term (school development days are already outside these). */
export const TERMS: [string, string][] = [
  ['2026-02-02', '2026-04-02'],
  ['2026-04-22', '2026-07-03'],
  ['2026-07-21', '2026-09-25'],
  ['2026-10-13', '2026-12-17'],
  ['2027-02-03', '2027-04-09'],
  ['2027-04-29', '2027-07-02'],
  ['2027-07-20', '2027-09-24'],
  ['2027-10-11', '2027-12-17'],
];

/** NSW public holidays that fall on a weekday inside a term. */
export const PUBLIC_HOLIDAYS: Record<string, string> = {
  '2026-06-08': 'King’s Birthday',
  '2027-03-26': 'Good Friday',
  '2027-03-29': 'Easter Monday',
  '2027-06-14': 'King’s Birthday',
};

export interface Bells {
  /** Minutes after midnight. */
  start: number;
  end: number;
  /** The two lunch breaks (there is no recess). */
  lunch1: number;
  lunch2: number;
}

const hm = (h: number, m: number) => h * 60 + m;
const NORMAL: Bells = { start: hm(8, 40), end: hm(14, 50), lunch1: hm(10, 50), lunch2: hm(13, 20) };
/** Tuesday: assembly instead of period 1, everything 30 minutes earlier, home at 2:20. */
const TUESDAY: Bells = { start: hm(8, 40), end: hm(14, 20), lunch1: hm(10, 20), lunch2: hm(12, 50) };

const LAST_TERM_DAY = TERMS[TERMS.length - 1][1];
const isWeekend = (k: string) => [0, 6].includes(dateOf(k).getDay());
const inTerm = (k: string) => TERMS.some(([a, b]) => k >= a && k <= b);

export type DayKind = 'school' | 'weekend' | 'holidays' | 'public-holiday' | 'day-off' | 'off';

/**
 * What kind of day `k` is. `override` is the day's own mark (true = at school after all, false = not at school),
 * `on` is the setting that turns the school calendar on at all.
 */
export function dayKind(k: string, override?: boolean, on = true): DayKind {
  if (!on) return 'off';
  if (override === true) return 'school';
  if (override === false) return 'day-off';
  if (isWeekend(k)) return 'weekend';
  if (PUBLIC_HOLIDAYS[k]) return 'public-holiday';
  if (k > LAST_TERM_DAY) return 'school';
  return inTerm(k) ? 'school' : 'holidays';
}

export const isSchoolDay = (k: string, override?: boolean, on = true) => dayKind(k, override, on) === 'school';

export const bellsFor = (k: string): Bells => (dateOf(k).getDay() === 2 ? TUESDAY : NORMAL);

/** Is this moment during school hours (check-in to the last bell) on a school day? */
export function atSchoolAt(k: string, minutes: number, override?: boolean, on = true): boolean {
  if (!isSchoolDay(k, override, on)) return false;
  const b = bellsFor(k);
  return minutes >= b.start && minutes < b.end;
}

/** The first day of the next term after `k`, or null past the built-in calendar. */
export function nextTermStart(k: string): string | null {
  return TERMS.find(([a]) => a > k)?.[0] ?? null;
}

/** "8:40 am", in the app's 12 h style. */
export function clockOf(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
/** "10:50", the value format of <input type="time">. */
export const hhmmOfMinutes = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** One line about the day for the coach and Profile, e.g. "school day, 8:40 am to 2:50 pm" or "school holidays, back Wed 3 Feb". */
export function dayLabel(k: string, override?: boolean, on = true): string {
  const kind = dayKind(k, override, on);
  if (kind === 'school') {
    const b = bellsFor(k);
    return `school day, ${clockOf(b.start)} to ${clockOf(b.end)}`;
  }
  if (kind === 'holidays') {
    const next = nextTermStart(k);
    return next ? `school holidays, back ${fmtDate(next, { weekday: 'short', day: 'numeric', month: 'short' })}` : 'school holidays';
  }
  if (kind === 'public-holiday') return `public holiday (${PUBLIC_HOLIDAYS[k]}), no school`;
  if (kind === 'day-off') return 'not at school today';
  if (kind === 'weekend') return 'weekend';
  return 'school calendar off';
}

/** Quick times for food eaten at school, for the time picker and "Back from school". */
export function schoolSlots(k: string): { label: string; minutes: number }[] {
  const b = bellsFor(k);
  return [
    { label: 'Lunch 1', minutes: b.lunch1 },
    { label: 'Lunch 2', minutes: b.lunch2 },
  ];
}

const minutesOf = (ms: number) => {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
};

/** The entry's time is just when it was logged (no time picked): never edited, or stamped within 2 min of `at`. */
export const timedAsLogged = (e: Entry) => e.upd == null || Math.abs(e.upd - e.at) < 2 * 60_000;

/** How long after the last bell food logged "now" may still be food eaten at school. */
export const CATCH_UP_MIN = 150;

/**
 * Entries on a school day that were probably eaten at school but logged after it (phones are away at school):
 * logged in the first CATCH_UP_MIN minutes after the last bell, with no time picked, on a day where nothing is
 * logged during school hours yet. ponytail: a guess; an after-school snack logged as you eat it counts too, which
 * is why the time picker's Lunch buttons and the Today card exist to get the time right in the first place.
 */
export function schoolFoodIds(k: string, day: DayLog | undefined, on = true): Set<string> {
  const out = new Set<string>();
  if (!day || !isSchoolDay(k, day.school, on)) return out;
  const b = bellsFor(k);
  if (day.entries.some((e) => minutesOf(e.at) >= b.start && minutesOf(e.at) < b.end)) return out;
  for (const e of day.entries) {
    const m = minutesOf(e.at);
    if (m >= b.end && m < b.end + CATCH_UP_MIN && timedAsLogged(e)) out.add(e.id);
  }
  return out;
}

/** Entries with the probable school food moved to the second lunch, for timing stats (the stored times are untouched). */
export function withSchoolTimes(k: string, day: DayLog | undefined, on = true): Entry[] {
  if (!day) return [];
  const ids = schoolFoodIds(k, day, on);
  if (!ids.size) return day.entries;
  const lunch = dateOf(k);
  lunch.setHours(0, bellsFor(k).lunch2, 0, 0);
  return day.entries.map((e) => (ids.has(e.id) ? { ...e, at: lunch.getTime() } : e));
}

/** Is it after school on a school day (up to 7 pm) with nothing logged during school hours: time for "Back from school"? */
export function backFromSchool(k: string, now: Date, day: DayLog | undefined, on = true): boolean {
  if (!isSchoolDay(k, day?.school, on)) return false;
  const b = bellsFor(k);
  const m = now.getHours() * 60 + now.getMinutes();
  if (m < b.end || m >= hm(19, 0)) return false;
  return !(day?.entries ?? []).some((e) => {
    const x = minutesOf(e.at);
    return x >= b.start && x < b.end;
  });
}
