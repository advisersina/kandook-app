import { describe, expect, it } from 'vitest';
import { dateToJalaali } from './jalali';
import { isWithinSendWindow, SEND_WINDOW } from './operatorRules';
import {
  formatTehranClock,
  formatTehranDateTime,
  fromTehranWallTime,
  isWithinTehranWindow,
  tehranDateTimeParts,
  tehranDayKey,
  tehranJalaliDateTimeToDate,
  tehranMinutesOfDay,
  tehranOffsetMinutes,
} from './tehranTime';

/** Builds a UTC instant for a Tehran wall-clock time (Tehran is UTC+03:30). */
function tehran(dateTime: string): Date {
  return new Date(`${dateTime}+03:30`);
}

describe('Tehran send window', () => {
  it('accepts the exact window boundaries 08:00 and 19:59 Tehran time', () => {
    // 04:30 UTC = 08:00 Tehran, 16:29 UTC = 19:59 Tehran
    expect(isWithinSendWindow(new Date('2026-12-21T04:30:00.000Z'))).toBe(true);
    expect(isWithinSendWindow(new Date('2026-12-21T16:29:00.000Z'))).toBe(true);
    expect(isWithinTehranWindow(tehran('2026-12-21T08:00'), 8, 20)).toBe(true);
    expect(isWithinTehranWindow(tehran('2026-12-21T19:59'), 8, 20)).toBe(true);
  });

  it('rejects times just outside the window', () => {
    expect(isWithinSendWindow(new Date('2026-12-21T04:29:59.000Z'))).toBe(false); // 07:59:59 Tehran
    expect(isWithinSendWindow(new Date('2026-12-21T16:30:00.000Z'))).toBe(false); // 20:00 Tehran
    expect(isWithinSendWindow(tehran('2026-12-21T07:59'))).toBe(false);
    expect(isWithinSendWindow(tehran('2026-12-21T20:00'))).toBe(false);
  });

  it('uses Tehran time even when the UTC date is different (midnight rollover)', () => {
    // 20:30 UTC on Dec 21 is 00:00 on Dec 22 in Tehran.
    const afterMidnight = new Date('2026-12-21T20:30:00.000Z');
    expect(tehranDateTimeParts(afterMidnight)).toMatchObject({
      year: 2026,
      month: 12,
      day: 22,
      hour: 0,
      minute: 0,
    });
    expect(isWithinSendWindow(afterMidnight)).toBe(false);
    expect(tehranDayKey(afterMidnight)).toBe('2026-12-22');
    expect(tehranJalaliDateTimeToDate({ jy: 1405, jm: 10, jd: 1 }, '00:00').getTime()).toBe(
      afterMidnight.getTime(),
    );
    // 16:29 UTC is 19:59 Tehran on the same day; 16:30 UTC is 20:00 Tehran.
    expect(tehranDayKey(new Date('2026-12-21T16:30:00.000Z'))).toBe('2026-12-21');
    expect(tehranMinutesOfDay(new Date('2026-12-21T20:30:00.000Z'))).toBe(0);
  });

  it('rejects campaign sending outside the window at any hour', () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const date = tehran(`2026-12-21T${String(hour).padStart(2, '0')}:30`);
      const expected = hour >= SEND_WINDOW.startHour && hour < SEND_WINDOW.endHour;
      expect(isWithinSendWindow(date, 'campaign')).toBe(expected);
    }
  });

  it('allows personal sending at 23:00 and 03:00 while campaigns stay restricted', () => {
    for (const time of ['23:00', '03:00']) {
      const date = tehran(`2026-12-21T${time}`);
      expect(isWithinSendWindow(date, 'personal')).toBe(true);
      expect(isWithinSendWindow(date, 'campaign')).toBe(false);
    }
    expect(isWithinSendWindow(tehran('2026-12-21T08:00'), 'personal')).toBe(true);
    expect(isWithinSendWindow(tehran('2026-12-21T20:00'), 'personal')).toBe(true);
    expect(isWithinSendWindow(tehran('2026-12-21T08:00'), 'campaign')).toBe(true);
    expect(isWithinSendWindow(tehran('2026-12-21T19:59'), 'campaign')).toBe(true);
    expect(isWithinSendWindow(tehran('2026-12-21T20:00'), 'campaign')).toBe(false);
  });
});

describe('Tehran wall-time helpers', () => {
  it('converts Tehran wall time to an instant and back', () => {
    const date = fromTehranWallTime(2026, 12, 22, 9, 30);
    expect(date.toISOString()).toBe('2026-12-22T06:00:00.000Z');
    expect(tehranOffsetMinutes(date)).toBe(210);
    expect(formatTehranClock(date)).toBe('۰۹:۳۰');
    expect(isWithinSendWindow(date)).toBe(true);
  });

  it('interprets a Jalali date and time as Tehran time', () => {
    const jalali = dateToJalaali(new Date(2026, 11, 22, 12));
    const date = tehranJalaliDateTimeToDate(jalali, '20:15');
    expect(tehranDateTimeParts(date)).toMatchObject({ year: 2026, month: 12, day: 22, hour: 20, minute: 15 });
    expect(isWithinSendWindow(date)).toBe(false);
    expect(formatTehranDateTime(date)).toContain('۲۰:۱۵');
  });
});
