import type {
  AdvertisingKind,
  Contact,
  Conversation,
  InboxBucket,
  InboxMeta,
  SenderRule,
  SmsMessage,
} from './types';
import { digitsEn, normalizePhone } from './format';

/**
 * Multi-signal local inbox classifier.
 * It never authenticates a sender. A bank name inside message text only raises
 * classification/priority signals and is shown with that limitation in the UI.
 */

export const INBOX_BUCKET_LABELS: Record<InboxBucket, string> = {
  personal: 'شخصی',
  organizational: 'سازمانی',
  advertising: 'تبلیغاتی و خدماتی',
};

export const INBOX_BUCKETS: InboxBucket[] = ['personal', 'organizational', 'advertising'];

export const SOURCE_LABELS: Record<InboxMeta['classificationSource'], string> = {
  manual: 'تغییر دستی شما',
  contact: 'مخاطب در دفترچه',
  registry: 'فهرست فرستنده‌های شناخته‌شده',
  history: 'سابقه همین فرستنده',
  content: 'نشانه‌های متن پیام',
  default: 'پیش‌فرض محافظه‌کارانه',
};

/** Known sender IDs and names. This is a local classification list, not an identity authority. */
const ORGANIZATIONAL_SENDERS: { key: string; name: string }[] = [
  { key: '100060', name: 'بانک ملت' },
  { key: '20001', name: 'همراه اول' },
  { key: '8080', name: 'ایرانسل' },
  { key: '9990', name: 'همراه اول' },
  { key: '110', name: 'پلیس' },
  { key: '09640', name: 'اورژانس اجتماعی' },
  { key: '30001515', name: 'سامانه خدمات دولتی' },
  { key: '3000505', name: 'سامانه بانکی' },
];

const TRANSACTIONAL_RE = /(رمز یکبار|رمز یک‌بار|رمز پویا|رمز تایید|رمز تأیید|کد تایید|کد تأیید|کد امنیتی|کد فعالسازی|کد فعال‌سازی|احراز هویت|ورود به اینترنت|برداشت|واریز|تراکنش|مانده حساب|صورتحساب|قبض|پرداخت|سررسید|یادآوری پرداخت|هشدار امنیتی|OTP|verification code)/i;

const PROMOTIONAL_RE = /(تخفیف|فروش ویژه|جشنواره|حراج|قرعه.?کشی|فرصت محدود|کد تخفیف|تبلیغات|محصولات ویژه|خرید ویژه|پیشنهاد ویژه|بسته ویژه|فقط امروز|هدیه|جایزه|sale|discount|promo)/i;

const SERVICE_NOTICE_RE = /(نوبت|وقت ملاقات|سفارش|مرسوله|رهگیری|اطلاع.?رسانی|اطلاعیه|پذیرش|پرونده|نتیجه آزمایش|آزمایشگاه|نسخه|داروخانه|جلسه|کلاس|حضور و غیاب|غیبت|ماموریت|شیفت|قطعی|اختلال|قطع\s+(?:سرویس|برق|آب|گاز|اینترنت|ارتباط)|خاکستری|بدهی|مهلت|تمدید|فعالسازی|فعال‌سازی|غیرفعال|تغییر شعبه|وضعیت سفارش|ارسال شد|تحویل|شارژ)/i;

const SERVICE_ALERT_RE = /(قطعی|اختلال|قطع|خاکستری|شارژ|بدهی|مهلت|تمدید|فعالسازی|فعال‌سازی|غیرفعال|تغییر شعبه|وضعیت سفارش|ارسال شد|تحویل)/i;

/** True when the message contains the opt-out phrase «لغو ۱۱» (Persian or English digits), alone or inside a sentence. */
export function isOptOutMessage(text: string): boolean {
  const normalized = digitsEn(String(text ?? '')).replace(/ي/g, 'ی').replace(/ك/g, 'ک');
  return /(?:^|[^0-9A-Za-z\u0600-\u06FF])لغو\s*11(?=$|[^0-9A-Za-z\u0600-\u06FF])/.test(normalized);
}

/** Iran mobile numbers are personal regardless of the current carrier. */
function isServiceLine(phone: string): boolean {
  const digits = digitsEn(String(phone ?? '')).replace(/\D/g, '');
  if (!digits) return false;
  const local = digits.startsWith('0098')
    ? `0${digits.slice(4)}`
    : digits.startsWith('98') && digits.length > 10
      ? `0${digits.slice(2)}`
      : digits;
  return /^(1000|2000|3000|5000|021)/.test(local);
}

export function normalizeBrandName(raw: string): string {
  return digitsEn(String(raw ?? ''))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isBrandSenderId(raw: string): boolean {
  const text = digitsEn(String(raw ?? '')).trim();
  return Boolean(text) && /[A-Za-z\u0600-\u06FF]/.test(text);
}

/**
 * Normalizes a sender address from the device inbox.
 * Mobiles become 09xxxxxxxxx, numeric short/service lines keep their digits,
 * and brand sender IDs keep their display text. Returns null for invalid input.
 */
export function normalizeSenderAddress(raw: string): { phone: string; displayName: string | null } | null {
  const original = String(raw ?? '').replace(/\s+/g, ' ').trim();
  const text = normalizeBrandName(original);
  if (!text) return null;
  const mobile = normalizePhone(text);
  if (mobile) return { phone: mobile, displayName: null };
  if (isBrandSenderId(text)) {
    if (text.length > 64) return null;
    return { phone: text, displayName: original };
  }
  const digits = text.replace(/\D/g, '');
  if (digits.length < 3) return null;
  const local = digits.startsWith('0098')
    ? `0${digits.slice(4)}`
    : digits.startsWith('98') && digits.length > 10
      ? `0${digits.slice(2)}`
      : digits;
  return { phone: local, displayName: null };
}

export function senderKey(phone: string): string {
  const mobile = normalizePhone(phone);
  if (mobile) return `m:${mobile}`;
  const text = normalizeBrandName(phone);
  if (!text) return 's:unknown';
  if (isBrandSenderId(text)) return `s:brand:${text.toLowerCase()}`;
  const digits = text.replace(/\D/g, '');
  const local = digits.startsWith('0098')
    ? `0${digits.slice(4)}`
    : digits.startsWith('98') && digits.length > 10
      ? `0${digits.slice(2)}`
      : digits;
  return local ? `s:num:${local}` : `s:raw:${text.toLowerCase()}`;
}

/** Key format used before Phase 2; only for migrating old rules and backups. */
export function legacySenderKey(phone: string): string {
  const mobile = normalizePhone(phone);
  if (mobile) return `m:${mobile}`;
  return `s:${digitsEn(String(phone ?? '')).replace(/\D/g, '') || String(phone ?? '').trim()}`;
}

export function senderRuleId(key: string): string {
  return `rule:${encodeURIComponent(key)}`;
}

export function contactGroupIds(contact: Contact | null | undefined): string[] {
  if (!contact) return [];
  return [...new Set([...(contact.groupId ? [contact.groupId] : []), ...(contact.groupIds ?? [])])];
}

export function contactMatchesConversation(contact: Contact | null | undefined, conversation: Conversation): boolean {
  if (!contact) return false;
  if (contact.id === conversation.contactId) return true;
  return normalizePhone(contact.phone) === normalizePhone(conversation.phone);
}

function latestInboundText(messages: SmsMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].direction === 'in') return messages[i].body;
  }
  return messages[messages.length - 1]?.body ?? '';
}

export interface ClassificationInput {
  phone: string;
  messages: SmsMessage[];
  contact?: Contact | null;
  rules?: SenderRule[];
  previous?: InboxMeta;
  manualBucket?: InboxBucket | null;
  priorityManual?: boolean | null;
}

export function classify(input: ClassificationInput): InboxMeta {
  const key = senderKey(input.phone);
  const rule = (input.rules ?? []).find((r) => r.senderKey === key);
  const text = latestInboundText(input.messages);
  const contact = input.contact ?? null;
  const signals: string[] = [];
  const priorityReasons: string[] = [];

  let bucket: InboxBucket = 'personal';
  let source: InboxMeta['classificationSource'] = 'default';
  let confidence = 0.4;
  let advertisingKind: AdvertisingKind | null = null;

  const rawSender = String(input.phone ?? '').trim();
  const mobile = normalizePhone(input.phone);
  const raw = digitsEn(rawSender).trim();
  const brandSender = !mobile && isBrandSenderId(rawSender);
  const shortCode = !mobile && !brandSender && /^\d{3,8}$/.test(raw);
  const serviceLine = !mobile && !brandSender && isServiceLine(rawSender);
  const org = ORGANIZATIONAL_SENDERS.find((s) => s.key === key);
  const normalizedText = digitsEn(text).replace(/ي/g, 'ی').replace(/ك/g, 'ک');
  const transactional = TRANSACTIONAL_RE.test(normalizedText);
  const promotional = PROMOTIONAL_RE.test(normalizedText);
  const serviceNotice = SERVICE_NOTICE_RE.test(normalizedText);
  const looksPromotional = promotional && !transactional;
  const looksService = transactional || (serviceNotice && !promotional);
  const hasOptOutFooter = isOptOutMessage(text);
  const inferredKind = (): AdvertisingKind =>
    looksPromotional ? 'promotional' : looksService ? 'service' : 'unknown';

  if (input.manualBucket) {
    bucket = input.manualBucket;
    source = 'manual';
    confidence = 1;
    signals.push('دسته‌بندی دستی کاربر');
    if (bucket === 'advertising') advertisingKind = inferredKind();
  } else if (rule) {
    bucket = rule.bucket;
    source = 'manual';
    confidence = 1;
    signals.push('قاعده ذخیره‌شده از تغییر دستی شما');
    if (bucket === 'advertising') advertisingKind = inferredKind();
  } else if (contact) {
    bucket = 'personal';
    source = 'contact';
    confidence = 0.9;
    signals.push('شماره در دفترچه مخاطبان شما ثبت است');
  } else if (mobile) {
    bucket = 'personal';
    source = 'default';
    confidence = 0.6;
    signals.push('شماره موبایل شخصی است (همراه اول، ایرانسل یا رایتل)');
  } else if (org || brandSender) {
    if (looksPromotional) {
      bucket = 'advertising';
      advertisingKind = 'promotional';
      source = 'content';
      confidence = 0.75;
      signals.push('فرستنده با نام تجاری و متن تبلیغاتی است');
    } else if (org) {
      bucket = 'organizational';
      source = 'registry';
      confidence = 0.85;
      signals.push(`فرستنده در فهرست محلی «${org.name}» است`);
    } else if (looksService) {
      bucket = 'organizational';
      source = 'content';
      confidence = 0.72;
      signals.push('فرستنده با نام تجاری و متن خدماتی یا تراکنشی است');
    } else {
      bucket = 'organizational';
      source = 'default';
      confidence = 0.5;
      signals.push('فرستنده با نام تجاری است؛ نشانه تبلیغاتی پیدا نشد');
    }
  } else if (serviceLine || shortCode) {
    if (transactional) {
      bucket = 'organizational';
      source = 'content';
      confidence = 0.78;
      signals.push('خط سرویسی یا شماره کوتاه با پیام تراکنشی یا کد تأیید؛ اعتبار فرستنده تأیید نشده است');
    } else if (promotional) {
      bucket = 'advertising';
      advertisingKind = 'promotional';
      source = 'content';
      confidence = 0.72;
      signals.push('خط سرویسی یا شماره کوتاه با متن تبلیغاتی');
    } else if (serviceNotice) {
      bucket = 'advertising';
      advertisingKind = 'service';
      source = 'content';
      confidence = 0.65;
      signals.push('خط سرویسی یا شماره کوتاه با متن خدماتی یا اطلاع‌رسانی؛ می‌توانید به سازمانی منتقل کنید');
    } else {
      bucket = 'advertising';
      advertisingKind = 'unknown';
      source = 'default';
      confidence = 0.5;
      signals.push('خط سرویسی یا شماره کوتاه است و نوع پیام مشخص نشد');
    }
  } else if (
    input.previous &&
    !input.previous.manual &&
    input.previous.bucket === 'advertising' &&
    input.previous.advertisingKind
  ) {
    bucket = 'advertising';
    advertisingKind = input.previous.advertisingKind;
    source = 'history';
    confidence = Math.max(0.45, input.previous.confidence - 0.05);
    signals.push('بر پایه زیرنوع قبلی همین گفتگو');
  } else {
    bucket = 'advertising';
    source = looksPromotional || serviceNotice ? 'content' : 'default';
    advertisingKind = inferredKind();
    confidence = looksPromotional || serviceNotice ? 0.62 : 0.45;
    if (looksPromotional) signals.push('فرستنده ناشناس با متن تبلیغاتی');
    else if (looksService) signals.push('فرستنده ناشناس با متن خدماتی یا تراکنشی');
    else signals.push('فرستنده ناشناس است و نوع پیام مشخص نشد');
  }

  if (hasOptOutFooter) {
    signals.push('نشانه ارسال انبوه (لغو11)؛ برای تشخیص تبلیغاتی یا خدماتی کافی نیست');
  }

  const isTransactional = TRANSACTIONAL_RE.test(normalizedText);
  const isServiceAlert = SERVICE_ALERT_RE.test(normalizedText);
  const isPromotional = PROMOTIONAL_RE.test(normalizedText);

  if (contact?.favorite) priorityReasons.push('مخاطب موردعلاقه');
  if (isTransactional) {
    priorityReasons.push('پیام تراکنشی یا کد تأیید (بر پایه متن؛ اعتبار فرستنده تأیید نشده)');
  }
  if (isServiceAlert && !isPromotional) priorityReasons.push('هشدار خدماتی مهم');

  let priority = priorityReasons.length > 0;
  if (input.priorityManual === true) {
    priority = true;
    if (!priorityReasons.includes('علامت‌گذاری دستی شما')) priorityReasons.unshift('علامت‌گذاری دستی شما');
  } else if (input.priorityManual === false) {
    priority = false;
  }

  return {
    bucket,
    classificationSource: source,
    confidence,
    signals,
    manual: Boolean(input.manualBucket || rule),
    advertisingKind,
    priority,
    priorityManual: input.priorityManual ?? null,
    priorityReasons: priority ? priorityReasons : [],
  };
}

export function classifyConversation(
  conversation: Conversation,
  contacts: Contact[],
  rules: SenderRule[],
  overrides?: { manualBucket?: InboxBucket | null; priorityManual?: boolean | null },
): InboxMeta {
  const contact = contacts.find((c) => contactMatchesConversation(c, conversation)) ?? null;
  return classify({
    phone: conversation.phone,
    messages: conversation.messages,
    contact,
    rules,
    previous: conversation.inbox,
    manualBucket: overrides?.manualBucket ?? (conversation.inbox?.manual && !overrides ? conversation.inbox.bucket : null),
    priorityManual:
      overrides && 'priorityManual' in overrides
        ? overrides.priorityManual
        : conversation.inbox?.priorityManual ?? null,
  });
}

export function effectiveInbox(conversation: Conversation, contacts: Contact[], rules: SenderRule[] = []): InboxMeta {
  // Recompute automatic fields when the stored metadata has no signals (legacy/v2 records).
  if (conversation.inbox && conversation.inbox.signals.length > 0) return conversation.inbox;
  return classifyConversation(conversation, contacts, rules);
}
