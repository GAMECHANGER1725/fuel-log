import { describe, expect, it } from 'vitest';
import { atSchoolAt, backFromSchool, bellsFor, clockOf, dayKind, dayLabel, isSchoolDay, schoolFoodIds, schoolSlots, withSchoolTimes } from '../src/lib/school';
import { insights } from '../src/lib/meals';
import type { DayLog, Entry } from '../src/lib/types';

const at = (k: string, h: number, m = 0) => {
  const [y, mo, d] = k.split('-').map(Number);
  return new Date(y, mo - 1, d, h, m).getTime();
};
const food = (id: string, ms: number, kcal = 500, upd?: number): Entry => ({ id, name: id, serving: '', base: { kcal, protein: 20, carbs: 50, fat: 15 }, qty: 1, source: 'db', at: ms, ...(upd ? { upd } : {}) });
const day = (entries: Entry[], school?: boolean): DayLog => ({ entries, water: 0, checks: {}, ...(school === undefined ? {} : { school }) });

describe('school calendar', () => {
  it('knows term days, weekends, holidays and public holidays', () => {
    expect(dayKind('2026-12-07')).toBe('school'); // Monday in Term 4
    expect(dayKind('2026-12-05')).toBe('weekend');
    expect(dayKind('2026-12-18')).toBe('holidays'); // summer holidays start
    expect(dayKind('2027-01-27')).toBe('holidays');
    expect(dayKind('2027-02-02')).toBe('holidays'); // development day, no students
    expect(dayKind('2027-02-03')).toBe('school');
    expect(dayKind('2026-06-08')).toBe('public-holiday');
    expect(dayKind('2026-04-21')).toBe('holidays');
  });
  it('follows the day mark and the setting', () => {
    expect(dayKind('2026-12-07', false)).toBe('day-off');
    expect(isSchoolDay('2026-12-19', true)).toBe(true);
    expect(isSchoolDay('2026-12-07', undefined, false)).toBe(false);
  });
  it('has the Tuesday timetable', () => {
    expect(clockOf(bellsFor('2026-12-08').end)).toBe('2:20 pm');
    expect(clockOf(bellsFor('2026-12-07').end)).toBe('2:50 pm');
    expect(schoolSlots('2026-12-08').map((x) => clockOf(x.minutes))).toEqual(['10:20 am', '12:50 pm']);
  });
  it('is at school only between the bells on a school day', () => {
    expect(atSchoolAt('2026-12-07', 9 * 60)).toBe(true);
    expect(atSchoolAt('2026-12-07', 15 * 60)).toBe(false);
    expect(atSchoolAt('2026-12-08', 14 * 60 + 30)).toBe(false);
    expect(atSchoolAt('2026-12-21', 9 * 60)).toBe(false);
  });
  it('labels the day for the coach', () => {
    expect(dayLabel('2026-12-07')).toBe('school day, 8:40 am to 2:50 pm');
    expect(dayLabel('2026-12-21')).toMatch(/^school holidays, back Wed,? 3 Feb$/);
  });
});

describe('food logged after school', () => {
  const k = '2026-12-07';
  it('counts food logged just after school, with no time picked, as school food', () => {
    const d = day([food('wrap', at(k, 15, 40)), food('chips', at(k, 15, 41)), food('dinner', at(k, 19, 30))]);
    expect([...schoolFoodIds(k, d)].sort()).toEqual(['chips', 'wrap']);
    const moved = withSchoolTimes(k, d);
    expect(new Date(moved[0].at).getHours()).toBe(13);
    expect(moved[2].at).toBe(at(k, 19, 30));
    expect(d.entries[0].at).toBe(at(k, 15, 40)); // stored times untouched
  });
  it('leaves it alone when a time was picked, school food is already logged, or it was no school day', () => {
    expect(schoolFoodIds(k, day([food('snack', at(k, 16), 500, at(k, 18))])).size).toBe(0);
    expect(schoolFoodIds(k, day([food('lunch', at(k, 10, 50), 500, at(k, 15, 30)), food('snack', at(k, 15, 40))])).size).toBe(0);
    expect(schoolFoodIds(k, day([food('snack', at(k, 15, 40))], false)).size).toBe(0);
    expect(schoolFoodIds('2026-12-21', day([food('snack', at('2026-12-21', 15, 40))])).size).toBe(0);
  });
  it('asks "Back from school?" only after the bell with nothing logged at school', () => {
    expect(backFromSchool(k, new Date(at(k, 15, 30)), day([]))).toBe(true);
    expect(backFromSchool(k, new Date(at(k, 12)), day([]))).toBe(false);
    expect(backFromSchool(k, new Date(at(k, 15, 30)), day([food('lunch', at(k, 13, 20))]))).toBe(false);
    expect(backFromSchool(k, new Date(at(k, 15, 30)), day([], false))).toBe(false);
  });
  it('stops the weekly notes calling lunch the lightest meal', () => {
    const days: Record<string, DayLog> = {};
    for (const d of ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'])
      days[d] = day([food('b', at(d, 7, 30), 600), food('school', at(d, 15, 20), 900), food('d', at(d, 19), 900)]);
    const text = (on: boolean) => insights(days, '2026-12-05', { kcal: 3000, protein: 120 }, (x) => `${Math.round(x)} kcal`, on).map((x) => x.text).join(' ');
    expect(text(false)).toMatch(/Lunch averages/);
    expect(text(true)).not.toMatch(/Lunch averages/);
  });
});
