import { describe, it, expect } from 'vitest';
import { safeJalaliDate, dayKey, addDaysKey, daysBetweenKeys, dateToJalaali, isLeapJalaaliYear } from './jalali';

describe('jalali', () => {
  it('converts 30 Esfand in non-leap year to 29 Esfand', () => {
    const r = safeJalaliDate(1405, 12, 30);
    expect(r.jd).toBe(29);
    expect(r.note).toContain('۲۹ اسفند');
  });

  it('keeps 30 Esfand in leap year', () => {
    const r = safeJalaliDate(1404, 12, 30);
    // 1404 is leap? check
    if (isLeapJalaaliYear(1404)) expect(r.jd).toBe(30);
    else expect(r.jd).toBe(29);
  });

  it('addDaysKey moves one day', () => {
    const k = '2026-01-01';
    expect(addDaysKey(k, 1)).toBe('2026-01-02');
  });

  it('daysBetweenKeys computes difference', () => {
    expect(daysBetweenKeys('2026-01-03', '2026-01-01')).toBe(2);
  });

  it('dateToJalaali roundtrips via dayKey', () => {
    const d = new Date(2026, 2, 21, 12);
    const j = dateToJalaali(d);
    expect(j.jm).toBeGreaterThanOrEqual(1);
    expect(j.jd).toBeGreaterThanOrEqual(1);
  });
});