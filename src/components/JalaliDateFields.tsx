import { Select } from './ui';
import { digitsFa } from '../lib/format';
import { JALALI_MONTHS, dateToJalaali, isLeapJalaaliYear, safeJalaliDate } from '../lib/jalali';

export interface JalaliValue {
  jy: number;
  jm: number;
  jd: number;
}

function daysInJalaliMonth(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isLeapJalaaliYear(jy) ? 30 : 29;
}

function clampDay(value: JalaliValue): JalaliValue {
  return { ...value, jd: Math.min(value.jd, daysInJalaliMonth(value.jy, value.jm)) };
}

export function dateToJalaliValue(date: Date): JalaliValue {
  const { jy, jm, jd } = dateToJalaali(date);
  return { jy, jm, jd };
}

export function jalaliValueToDate(value: JalaliValue, time: string): Date {
  const safe = safeJalaliDate(value.jy, value.jm, value.jd);
  const [h, m] = time.split(':').map((part) => Number(part));
  safe.date.setHours(Number.isFinite(h) ? h : 9, Number.isFinite(m) ? m : 0, 0, 0);
  return safe.date;
}

export function JalaliDateFields({
  value,
  onChange,
  years,
  label,
}: {
  value: JalaliValue;
  onChange: (next: JalaliValue) => void;
  years: number[];
  label: string;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-ink/80">{label}</p>
      <div className="grid grid-cols-3 gap-2">
        <Select
          aria-label={`${label} — روز`}
          value={value.jd}
          onChange={(e) => onChange(clampDay({ ...value, jd: Number(e.target.value) }))}
        >
          {Array.from({ length: daysInJalaliMonth(value.jy, value.jm) }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>
              {digitsFa(d)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={`${label} — ماه`}
          value={value.jm}
          onChange={(e) => onChange(clampDay({ ...value, jm: Number(e.target.value) }))}
        >
          {JALALI_MONTHS.map((month, i) => (
            <option key={month} value={i + 1}>
              {month}
            </option>
          ))}
        </Select>
        <Select
          aria-label={`${label} — سال`}
          value={value.jy}
          onChange={(e) => onChange(clampDay({ ...value, jy: Number(e.target.value) }))}
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {digitsFa(y)}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
