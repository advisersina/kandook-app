import type { Campaign, CampaignAudience, Contact, Conversation, PolicyRule, Sim, SuppressionEntry } from './types';
import { digitsEn, isoDaysFromNow, normalizePhone, uid } from './format';
import { clampToSendWindow, isWithinSendWindow, OPERATOR_RULES } from './operatorRules';

export interface AudienceEntry {
  phone: string;
  originalPhone: string;
  name: string;
  contactId: string | null;
  source: 'contacts' | 'group' | 'manual' | 'file';
  valid: boolean;
  duplicate: boolean;
  unsubscribed: boolean;
  noConsent: boolean;
  suppressed: boolean;
  consentReview: boolean;
  fileRow: number | null;
  reason: string;
}

export interface AudienceAnalysis {
  entries: AudienceEntry[];
  totalRaw: number;
  sourceTotal: number;
  rangeExcluded: number;
  eligible: AudienceEntry[];
  duplicates: AudienceEntry[];
  invalid: AudienceEntry[];
  unsubscribed: AudienceEntry[];
  noConsent: AudienceEntry[];
  suppressed: AudienceEntry[];
  consentReview: number;
}

const emptyAudience = (): CampaignAudience => ({
  contactIds: [],
  groupIds: [],
  manualNumbers: [],
  fileNumbers: [],
  excludeUnsubscribed: true,
  requireConsent: true,
});

export function buildAudience(
  campaign: Campaign,
  contacts: Contact[],
  suppressions: SuppressionEntry[] = [],
): AudienceAnalysis {
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const suppressedPhones = new Set(
    suppressions.map((s) => normalizePhone(s.phoneNormalized) ?? s.phoneNormalized).filter(Boolean),
  );
  const seen = new Set<string>();
  const entries: AudienceEntry[] = [];
  const aud = campaign.audience;

  const start = aud.rangeStart != null && Number.isFinite(aud.rangeStart) ? Math.max(1, Math.floor(aud.rangeStart)) : null;
  const end = aud.rangeEnd != null && Number.isFinite(aud.rangeEnd) ? Math.max(1, Math.floor(aud.rangeEnd)) : null;
  const fileRows = aud.fileNumbers.filter((row, index) => {
    if (start == null && end == null) return true;
    const rowNumber = row.rowNumber ?? index + 1;
    if (start != null && rowNumber < start) return false;
    if (end != null && rowNumber > end) return false;
    return true;
  });
  const rangeExcluded = aud.fileNumbers.length - fileRows.length;

  const add = (
    phoneRaw: string,
    base: Omit<AudienceEntry, 'phone' | 'originalPhone' | 'valid' | 'duplicate' | 'unsubscribed' | 'noConsent' | 'suppressed' | 'consentReview' | 'fileRow' | 'reason'> & {
      fileRow?: number | null;
      consentReview?: boolean;
    },
  ) => {
    const phone = normalizePhone(phoneRaw);
    const fileRow = base.fileRow ?? null;
    const consentReview = Boolean(base.consentReview);
    if (!phone) {
      entries.push({
        ...base,
        fileRow,
        consentReview,
        phone: phoneRaw.trim() || '—',
        originalPhone: phoneRaw.trim(),
        valid: false,
        duplicate: false,
        unsubscribed: false,
        noConsent: false,
        suppressed: false,
        reason: 'شماره نامعتبر',
      });
      return;
    }
    const contact = base.contactId ? byId.get(base.contactId) : undefined;
    const duplicate = seen.has(phone);
    if (!duplicate) seen.add(phone);
    const isSuppressed = suppressedPhones.has(phone) || Boolean(contact?.unsubscribed);
    const lacksConsent = contact ? contact.consent !== 'granted' : false;
    entries.push({
      ...base,
      fileRow,
      consentReview,
      phone,
      originalPhone: phoneRaw.trim(),
      valid: true,
      duplicate,
      unsubscribed: Boolean(contact?.unsubscribed),
      noConsent: lacksConsent,
      suppressed: isSuppressed,
      reason: duplicate
        ? 'تکراری در فهرست'
        : isSuppressed
          ? 'در فهرست عدم ارسال است'
          : lacksConsent
            ? 'رضایت تبلیغاتی ندارد'
            : '',
    });
  };

  aud.contactIds.forEach((id) => {
    const c = byId.get(id);
    if (!c) return;
    add(c.phone, {
      name: `${c.firstName} ${c.lastName}`.trim(),
      contactId: c.id,
      source: 'contacts',
    });
  });

  const groupIds = new Set(aud.groupIds);
  if (groupIds.size > 0) {
    contacts
      .filter((c) => c.groupId && groupIds.has(c.groupId) && !aud.contactIds.includes(c.id))
      .forEach((c) =>
        add(c.phone, {
          name: `${c.firstName} ${c.lastName}`.trim(),
          contactId: c.id,
          source: 'group',
        }),
      );
  }

  aud.manualNumbers.forEach((raw) =>
    add(raw, { name: 'ورود دستی', contactId: null, source: 'manual', consentReview: true }),
  );

  fileRows.forEach((row, index) => {
    const originalIndex = aud.fileNumbers.indexOf(row);
    const known = contacts.find((c) => normalizePhone(c.phone) === normalizePhone(row.phone));
    add(row.phone, {
      name: row.name || (known ? `${known.firstName} ${known.lastName}` : 'فایل ورودی'),
      contactId: known?.id ?? null,
      source: 'file',
      fileRow: row.rowNumber ?? (originalIndex >= 0 ? originalIndex + 1 : index + 1),
      consentReview: !known,
    });
  });

  const duplicates = entries.filter((e) => e.valid && e.duplicate);
  const invalid = entries.filter((e) => !e.valid);
  const unsubscribed = entries.filter((e) => e.valid && !e.duplicate && e.unsubscribed);
  const noConsent = entries.filter((e) => e.valid && !e.duplicate && !e.unsubscribed && !e.suppressed && e.noConsent);
  const suppressed = entries.filter((e) => e.valid && !e.duplicate && e.suppressed);
  const eligible = entries.filter(
    (e) =>
      e.valid &&
      !e.duplicate &&
      !(aud.excludeUnsubscribed && e.unsubscribed) &&
      !e.suppressed &&
      !(aud.requireConsent && e.noConsent),
  );

  return {
    entries,
    totalRaw: entries.length,
    sourceTotal: aud.contactIds.length + aud.groupIds.length + aud.manualNumbers.length + aud.fileNumbers.length,
    rangeExcluded,
    eligible,
    duplicates,
    invalid,
    unsubscribed,
    noConsent,
    suppressed,
    consentReview: entries.filter((e) => e.valid && !e.duplicate && e.consentReview).length,
  };
}

/** Operator rules come only from the central server (read-only). */
export function findPolicy(sim: Sim | null): PolicyRule | null {
  if (!sim) return null;
  return (
    OPERATOR_RULES.find(
      (p) => p.operator === sim.operator && (p.lineType === sim.lineType || p.lineType === 'هر دو'),
    ) ?? null
  );
}

export type PolicyGate = {
  allowed: boolean;
  status:
    | 'verified'
    | 'needs_verification'
    | 'unknown'
    | 'missing'
    | 'expired'
    | 'over_limit'
    | 'outside_window';
  title: string;
  detail: string;
};

export function evaluatePolicy(policy: PolicyRule | null, eligibleCount: number, startAt?: Date, usedToday?: number): PolicyGate {
  if (!policy) {
    return {
      allowed: false,
      status: 'missing',
      title: 'قاعده اپراتور ثبت نشده است',
      detail:
        'برای این اپراتور و نوع خط هیچ قاعده‌ای در سامانه نیست. تا زمانی که محدودیت رسمی ثبت و تأیید نشود، اجرای کمپین مسدود می‌ماند.',
    };
  }
  const expired = policy.expiresAt ? new Date(policy.expiresAt).getTime() < Date.now() : false;
  if (expired) {
    return {
      allowed: false,
      status: 'expired',
      title: 'قاعده اپراتور منقضی شده است',
      detail: 'تاریخ اعتبار این قاعده گذشته است. محدودیت را دوباره از منبع رسمی بررسی و تاریخ جدید ثبت کنید.',
    };
  }
  if (!policy.locked || policy.status !== 'verified') {
    return {
      allowed: false,
      status: policy.status === 'unknown' ? 'unknown' : 'needs_verification',
      title: policy.status === 'unknown' ? 'محدودیت اپراتور نامشخص است' : 'قاعده اپراتور نیازمند بررسی است',
      detail:
        'قاعده ارسال این اپراتور از فایل به‌روزرسانی مالک دریافت نشده است. تا دریافت قاعده، تأیید کمپین ممکن نیست.',
    };
  }
  if (policy.dailyLimit === null) {
    return {
      allowed: false,
      status: 'unknown',
      title: 'سقف روزانه این خط ثبت نشده است',
      detail: 'قاعده اپراتور بدون سقف روزانه است. مکدان عددی را حدس نمی‌زند.',
    };
  }
  const used = usedToday ?? 0;
  if (used + eligibleCount > policy.dailyLimit) {
    return {
      allowed: false,
      status: 'over_limit',
      title: 'تعداد مخاطبان از سقف روزانه بیشتر است',
      detail: `سقف روزانه این خط ${policy.dailyLimit.toLocaleString('fa-IR')} پیامک است؛ ${used.toLocaleString('fa-IR')} پیامک امروز استفاده شده و ${eligibleCount.toLocaleString('fa-IR')} مخاطب جدید انتخاب شده است.`,
    };
  }
  if (startAt && !isWithinSendWindow(startAt)) {
    return {
      allowed: false,
      status: 'outside_window',
      title: 'زمان شروع بیرون از بازه مجاز است',
      detail: `ارسال پیامک فقط از ساعت ${policy.sendWindow} مجاز است. زمان شروع را داخل این بازه تنظیم کنید.`,
    };
  }
  return {
    allowed: true,
    status: 'verified',
    title: 'قاعده اپراتور تأییدشده است',
    detail: `سقف ${policy.dailyLimit.toLocaleString('fa-IR')} پیامک در روز (مبنای ${policy.dayWindow}) و بازه ارسال ${policy.sendWindow} از فایل به‌روزرسانی مالک اعمال می‌شود.`,
  };
}

export function estimateDurationMinutes(count: number, intervalMin: number): number {
  if (count <= 1) return 0;
  return (count - 1) * Math.max(1, intervalMin);
}

export function campaignScheduleDate(campaign: Campaign): Date {
  const { startDate, startTime } = campaign.schedule;
  const d = new Date(`${startDate}T${startTime || '09:00'}:00`);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

export function newCampaign(): Campaign {
  const now = new Date();
  const start = new Date(now.getTime() + 60 * 60 * 1000);
  return {
    id: uid('cmp'),
    title: '',
    purpose: '',
    notes: '',
    simId: null,
    messageText: '',
    audience: emptyAudience(),
    schedule: {
      mode: 'once',
      startDate: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`,
      startTime: clampToSendWindow(`${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`),
      intervalMin: 2,
      repeatKind: 'daily',
      customDays: 1,
    },
    timezone: 'Asia/Tehran',
    status: 'draft',
    queueState: 'pending',
    step: 1,
    testConfirmed: false,
    approvedAt: null,
    startedAt: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    stats: { total: 0, eligible: 0, sent: 0, delivered: 0, failed: 0 },
    events: [
      { id: uid('ev'), at: now.toISOString(), type: 'created', message: 'پیش‌نویس کمپین ساخته شد.' },
    ],
  };
}

export function campaignProgress(campaign: Campaign): number {
  const total = campaign.stats.eligible || 0;
  if (total === 0) return 0;
  const done = campaign.stats.sent + campaign.stats.failed;
  return Math.min(100, Math.round((done / total) * 100));
}

export const CAMPAIGN_STEPS = [
  'عنوان کمپین',
  'انتخاب سیم‌کارت',
  'متن پیامک',
  'منبع مخاطب',
  'بازبینی و زمان‌بندی',
  'گزارش پیش از اجرا',
  'ارسال آزمایشی',
  'تأیید نهایی',
];

export const STATUS_LABELS = {
  draft: 'پیش‌نویس',
  scheduled: 'زمان‌بندی‌شده',
  running: 'در حال اجرا',
  paused: 'متوقف‌شده',
  completed: 'تکمیل‌شده',
  failed: 'ناموفق',
  cancelled: 'لغو‌شده',
} as const;

export function manualNumberList(value: string): string[] {
  return value
    .split(/[\n,;]+/)
    .map((v) => digitsEn(v).trim())
    .filter(Boolean);
}

export function demoStartDate(): string {
  return isoDaysFromNow(1, 10, 0).slice(0, 10);
}

export function conversationPreview(conversation: Conversation): string {
  const last = conversation.messages[conversation.messages.length - 1];
  return last?.body ?? '';
}
