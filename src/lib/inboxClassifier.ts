import type {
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

const ADVERTISING_SENDERS: { key: string; name: string }[] = [
  { key: '10006001', name: 'پیام انبوه تبلیغاتی' },
  { key: '20002000', name: 'پیام انبوه خدماتی' },
  { key: '5000', name: 'پیامک تبلیغاتی' },
  { key: '9000', name: 'پیامک تبلیغاتی' },
];

const TRANSACTIONAL_RE = /(رمز یکبار|رمز پویا|رمز تایید|رمز تأیید|کد تایید|کد تأیید|کد فعالسازی|کد فعال‌سازی|احراز هویت|ورود به اینترنت|برداشت|واریز|تراکنش|مانده حساب|صورتحساب|قبض|پرداخت|سررسید|یادآوری پرداخت|هشدار امنیتی|OTP|verification code)/i;

const PROMOTIONAL_RE = /(تخفیف|فروش ویژه|جشنواره|حراج|قرعه.?کشی|فرصت محدود|کد تخفیف|لغو تبلیغ|لغو11|لغو ۱۱|تبلیغات|محصولات ویژه|خرید ویژه|پیشنهاد ویژه|sale|discount|promo)/i;

const SERVICE_ALERT_RE = /(قطعی|اختلال|قطع|خاکستری|شارژ|بدهی|مهلت|تمدید|فعالسازی|فعال‌سازی|غیرفعال|تغییر شعبه|وضعیت سفارش|ارسال شد|تحویل)/i;

export function senderKey(phone: string): string {
  const mobile = normalizePhone(phone);
  if (mobile) return `m:${mobile}`;
  return `s:${digitsEn(String(phone ?? '')).replace(/\D/g, '') || String(phone ?? '').trim()}`;
}

export function normalizeTags(tags: string[] | undefined): string[] {
  return [...new Set((tags ?? []).map((t) => t.trim()).filter(Boolean))];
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

function findContact(conversation: Conversation, contacts: Contact[]): Contact | null {
  return (
    contacts.find((c) => c.id === conversation.contactId) ??
    contacts.find((c) => normalizePhone(c.phone) === normalizePhone(conversation.phone)) ??
    null
  );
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

  if (input.manualBucket) {
    bucket = input.manualBucket;
    source = 'manual';
    confidence = 1;
    signals.push('دسته‌بندی دستی کاربر');
  } else if (rule) {
    bucket = rule.bucket;
    source = 'manual';
    confidence = 1;
    signals.push('قاعده ذخیره‌شده از تغییر دستی شما');
  } else if (contact) {
    bucket = 'personal';
    source = 'contact';
    confidence = 0.9;
    signals.push('شماره در دفترچه مخاطبان شما ثبت است');
  } else {
    const org = ORGANIZATIONAL_SENDERS.find((s) => s.key === key);
    const adv = ADVERTISING_SENDERS.find((s) => s.key === key);
    const raw = digitsEn(String(input.phone ?? '')).trim();
    const isShortCode = !normalizePhone(input.phone) && /^\d{3,8}$/.test(raw);
    const transactional = TRANSACTIONAL_RE.test(text);
    const promotional = PROMOTIONAL_RE.test(text);
    const serviceAlert = SERVICE_ALERT_RE.test(text);

    if (org) {
      bucket = 'organizational';
      source = 'registry';
      confidence = 0.85;
      signals.push(`فرستنده در فهرست محلی «${org.name}» است`);
    } else if (adv) {
      bucket = 'advertising';
      source = 'registry';
      confidence = 0.8;
      signals.push(`فرستنده در فهرست محلی «${adv.name}» است`);
    } else if (transactional && !promotional) {
      bucket = 'organizational';
      source = 'content';
      confidence = 0.7;
      signals.push('متن نشانه پیام تراکنشی یا کد تأیید دارد؛ اعتبار فرستنده تأیید نشده است');
    } else if (promotional) {
      bucket = 'advertising';
      source = 'content';
      confidence = 0.68;
      signals.push('متن نشانه پیام تبلیغاتی دارد');
    } else if (serviceAlert && isShortCode) {
      bucket = 'advertising';
      source = 'content';
      confidence = 0.6;
      signals.push('شماره کوتاه سازمانی همراه با نشانه اطلاع‌رسانی خدماتی');
    } else if (isShortCode) {
      bucket = 'advertising';
      source = 'history';
      confidence = 0.55;
      signals.push('فرستنده شماره کوتاه است و در دفترچه شما نیست');
    } else if (input.previous && !input.previous.manual) {
      bucket = input.previous.bucket;
      source = 'history';
      confidence = Math.max(0.5, input.previous.confidence - 0.05);
      signals.push('بر پایه سابقه دسته‌بندی همین گفتگو');
    } else {
      bucket = 'personal';
      source = 'default';
      confidence = 0.5;
      signals.push('شماره موبایل شخصی و خارج از دفترچه؛ دسته‌بندی محافظه‌کارانه شخصی');
    }
  }

  const isTransactional = TRANSACTIONAL_RE.test(text);
  const isServiceAlert = SERVICE_ALERT_RE.test(text);
  const isPromotional = PROMOTIONAL_RE.test(text);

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

export function unreadCount(conversations: Conversation[], inboxOf: (c: Conversation) => InboxMeta): number {
  return conversations.reduce((sum, c) => sum + (c.archived ? 0 : c.unread), 0);
}

export function defaultInboxMeta(bucket: InboxBucket, priority = false, reasons: string[] = []): InboxMeta {
  return {
    bucket,
    classificationSource: 'default',
    confidence: 0.4,
    signals: ['دسته‌بندی اولیه'],
    manual: false,
    priority,
    priorityManual: null,
    priorityReasons: priority ? reasons : [],
  };
}
