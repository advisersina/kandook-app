/** Text, phone and date helpers. All processing stays in the browser. */

export const uid = (prefix = 'id'): string =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const digitsFa = (value: string | number): string =>
  String(value).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

export const digitsEn = (value: string): string =>
  value
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

/** Normalizes an Iranian mobile number to 09xxxxxxxxx. Returns null when invalid. */
export function normalizePhone(raw: string): string | null {
  let v = digitsEn(String(raw ?? '')).replace(/[\s\-()._]/g, '');
  if (v.startsWith('+98')) v = '0' + v.slice(3);
  else if (v.startsWith('0098')) v = '0' + v.slice(4);
  else if (v.startsWith('98') && v.length === 12) v = '0' + v.slice(2);
  else if (/^9\d{9}$/.test(v)) v = '0' + v;
  v = v.replace(/\D/g, '');
  if (!/^09\d{9}$/.test(v)) return null;
  return v;
}

export const isValidMobile = (raw: string): boolean => normalizePhone(raw) !== null;

export const maskPhone = (phone: string): string => {
  const p = normalizePhone(phone) ?? phone;
  if (p.length < 11) return p;
  return `${p.slice(0, 4)}***${p.slice(-4)}`;
};

export const formatPhone = (phone: string): string => {
  const p = normalizePhone(phone) ?? phone;
  if (p.length !== 11) return p;
  return `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}`;
};

const FA_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];

export function formatJalali(iso: string | null | undefined, withTime = false): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const head = `${digitsFa(day)} ${FA_MONTHS[month - 1] ?? ''} ${digitsFa(year)}`;
  if (!withTime) return head;
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${head} • ${digitsFa(time)}`;
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'همین الان';
  if (min < 60) return `${digitsFa(min)} دقیقه پیش`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${digitsFa(hours)} ساعت پیش`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${digitsFa(days)} روز پیش`;
  return formatJalali(iso);
}

export function isoNow(): string {
  return new Date().toISOString();
}

export function isoDaysFromNow(days: number, hour = 10, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export function toDateInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function toTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '09:00';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Estimated SMS segments. Persian text is encoded as UCS-2 by carriers. */
export function smsEstimate(text: string): {
  chars: number;
  segments: number;
  encoding: 'gsm7' | 'unicode';
  perSegment: number;
  remaining: number;
} {
  const chars = Array.from(text).length;
  const gsmRe = /^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;
  const encoding: 'gsm7' | 'unicode' = gsmRe.test(text) ? 'gsm7' : 'unicode';
  const single = encoding === 'gsm7' ? 160 : 70;
  const multi = encoding === 'gsm7' ? 153 : 67;
  const segments = chars === 0 ? 0 : chars <= single ? 1 : Math.ceil(chars / multi);
  const perSegment = segments <= 1 ? single : multi;
  const used = chars % perSegment;
  const remaining = chars === 0 ? single : segments <= 1 ? single - chars : perSegment - used;
  return { chars, segments, encoding, perSegment, remaining };
}

export const PERSONALIZATION_TOKENS = [
  { token: '{نام}', label: 'نام', sample: 'سارا' },
  { token: '{نام_خانوادگی}', label: 'نام خانوادگی', sample: 'احمدی' },
  { token: '{شهر}', label: 'شهر', sample: 'اصفهان' },
  { token: '{نام_کسب_و_کار}', label: 'نام کسب‌وکار', sample: 'گالری آفتاب' },
];

export function renderTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(نام|نام_خانوادگی|شهر|نام_کسب_و_کار)\}/g, (match, key: string) => {
    const map: Record<string, string> = {
      نام: vars.firstName ?? 'مشتری',
      نام_خانوادگی: vars.lastName ?? 'گرامی',
      شهر: vars.city ?? 'شهر شما',
      نام_کسب_و_کار: vars.business ?? 'کسب‌وکار شما',
    };
    return map[key] ?? match;
  });
}

export function downloadFile(filename: string, content: string, type = 'application/json'): void {
  const blob = new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
