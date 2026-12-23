import type { PolicyRule } from './types';
import { tehranMinutesOfDay } from './tehranTime';

/**
 * قواعد ارسال اپراتور — توسط مالک سامانه (فایل به‌روزرسانی) تعیین می‌شود، بدون سرور.
 * این مقادیر در نسخه نمایشی داخل بسته برنامه ثابت هستند و کاربر هیچ راهی
 * برای ویرایش آن‌ها ندارد. منبع: اعلام شفاهی اپراتور؛ صفحه مستندات عمومی وجود ندارد.
 */

export const SEND_WINDOW = { startHour: 8, endHour: 20 } as const;

export const SEND_WINDOW_LABEL = '۰۸:۰۰ تا ۲۰:۰۰';

export const DAILY_WINDOW_LABEL = '۰۰:۰۰ تا ۲۳:۵۹';

const verifiedAt = '2026-12-13T00:00:00.000Z';

const rule = (
  id: string,
  operator: PolicyRule['operator'],
  lineType: PolicyRule['lineType'],
  dailyLimit: number,
  cost: string,
  notes: string,
): PolicyRule => ({
  id,
  country: 'ایران',
  operator,
  lineType,
  dailyLimit,
  timeRestrictions: `ارسال فقط ${SEND_WINDOW_LABEL}؛ مبنای روزانه ${DAILY_WINDOW_LABEL}`,
  campaignRestrictions: '',
  cost,
  sourceUrl: '',
  sendWindow: SEND_WINDOW_LABEL,
  dayWindow: DAILY_WINDOW_LABEL,
  verifiedAt,
  expiresAt: null,
  status: 'verified',
  locked: true,
  notes,
});

export const OPERATOR_RULES: PolicyRule[] = [
  rule('pol_mci_prepaid', 'همراه اول', 'اعتباری', 500, 'اعتباری: فارسی ۱۹٫۴ / انگلیسی ۴۸٫۴ تومان هر صفحه (بدون مالیات)', 'اعلام اپراتور: حداکثر ۵۰۰ پیامک در روز برای سیم‌کارت اعتباری.'),
  rule('pol_mci_postpaid', 'همراه اول', 'دائمی', 1000, 'دائمی: فارسی ۱۶٫۲ / انگلیسی ۴۰٫۴ تومان هر صفحه (بدون مالیات)', 'اعلام اپراتور: حداکثر ۱۰۰۰ پیامک در روز برای سیم‌کارت دائمی.'),
  rule('pol_irancell_prepaid', 'ایرانسل', 'اعتباری', 500, 'اعتباری: فارسی ۲۳٫۴ / انگلیسی ۵۲٫۴ تومان هر صفحه (بدون مالیات)', 'اعلام اپراتور: حداکثر ۵۰۰ پیامک در روز برای سیم‌کارت اعتباری.'),
  rule('pol_irancell_postpaid', 'ایرانسل', 'دائمی', 5000, 'دائمی: فارسی ۲۰٫۲ / انگلیسی ۴۴٫۴ تومان هر صفحه (بدون مالیات)', 'اعلام اپراتور: حداکثر ۵۰۰۰ پیامک در روز برای سیم‌کارت دائمی.'),
];

/** Minutes from midnight for the allowed sending window. */
export function sendWindowBounds(): { start: number; end: number } {
  return { start: SEND_WINDOW.startHour * 60, end: SEND_WINDOW.endHour * 60 };
}

export type SendWindowKind = 'campaign' | 'personal';

/**
 * True when the instant is inside the allowed window in Tehran time, regardless of device time zone.
 * The 08:00–20:00 window applies only to campaigns; personal sends are allowed at any hour.
 */
export function isWithinSendWindow(date: Date, kind: SendWindowKind = 'campaign'): boolean {
  if (kind === 'personal') return true;
  const minutes = tehranMinutesOfDay(date);
  const { start, end } = sendWindowBounds();
  return minutes >= start && minutes < end;
}

/** Clamps a time input (HH:mm) into the allowed window. */
export function clampToSendWindow(time: string): string {
  const [h, m] = time.split(':').map((v) => Number(v));
  const minutes = (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
  const { start, end } = sendWindowBounds();
  const clamped = Math.min(Math.max(minutes, start), end - 1);
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}
