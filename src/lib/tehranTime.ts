/** Time helpers that always use Tehran wall-clock time, regardless of the device time zone. */

import { digitsFa } from './format';
import { dateToJalaali, formatJalaliParts, safeJalaliDate } from './jalali';

export const TEHRAN_TIME_ZONE = 'Asia/Tehran';

export interface TehranDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const tehranFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TEHRAN_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Gregorian date and clock parts of the given instant in Tehran. */
export function tehranDateTimeParts(date: Date): TehranDateTimeParts {
  const parts: Record<string, number> = {};
  tehranFormatter.formatToParts(date).forEach((part) => {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  });
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 1,
    day: parts.day ?? 1,
    hour: (parts.hour ?? 0) % 24,
    minute: parts.minute ?? 0,
    second: parts.second ?? 0,
  };
}

/** Minutes since midnight in Tehran (0..1439). */
export function tehranMinutesOfDay(date: Date): number {
  const parts = tehranDateTimeParts(date);
  return parts.hour * 60 + parts.minute;
}

/** True when the instant falls inside [startHour:00, endHour:00) Tehran time. */
export function isWithinTehranWindow(date: Date, startHour: number, endHour: number): boolean {
  const minutes = tehranMinutesOfDay(date);
  return minutes >= startHour * 60 && minutes < endHour * 60;
}

/** Difference between Tehran wall time and UTC for the given instant, in minutes (usually 210). */
export function tehranOffsetMinutes(date: Date): number {
  const parts = tehranDateTimeParts(date);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - truncated) / 60_000);
}

/** Builds a Date from Tehran wall-clock Gregorian fields. */
export function fromTehranWallTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  let offset = tehranOffsetMinutes(new Date(guess));
  let result = new Date(guess - offset * 60_000);
  const secondOffset = tehranOffsetMinutes(result);
  if (secondOffset !== offset) {
    offset = secondOffset;
    result = new Date(guess - offset * 60_000);
  }
  return result;
}

/** Builds an instant from a Jalali date and HH:mm, both interpreted as Tehran time. */
export function tehranJalaliDateTimeToDate(
  value: { jy: number; jm: number; jd: number },
  time: string,
): Date {
  const safe = safeJalaliDate(value.jy, value.jm, value.jd);
  const g = safe.date;
  const [h, m] = time.split(':').map((part) => Number(part));
  return fromTehranWallTime(
    g.getFullYear(),
    g.getMonth() + 1,
    g.getDate(),
    Number.isFinite(h) ? h : 9,
    Number.isFinite(m) ? m : 0,
  );
}

/** Tehran calendar day as yyyy-mm-dd. */
export function tehranDayKey(date: Date): string {
  const p = tehranDateTimeParts(date);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Tehran clock as HH:mm with Persian digits. */
export function formatTehranClock(date: Date): string {
  const p = tehranDateTimeParts(date);
  return digitsFa(`${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`);
}

/** Jalali date and clock of the instant in Tehran. */
export function formatTehranDateTime(date: Date): string {
  const p = tehranDateTimeParts(date);
  const jalali = dateToJalaali(new Date(p.year, p.month - 1, p.day, 12));
  return `${formatJalaliParts(jalali.jy, jalali.jm, jalali.jd)} — ${formatTehranClock(date)}`;
}

/** Today's Jalali date in Tehran. */
export function tehranTodayJalali(now: Date = new Date()): { jy: number; jm: number; jd: number } {
  const p = tehranDateTimeParts(now);
  return dateToJalaali(new Date(p.year, p.month - 1, p.day, 12));
}
