import type {
  ArchiveEvent,
  ArchiveEventType,
  AttemptPart,
  Campaign,
  CampaignRecipient,
  Contact,
  LineType,
  Operator,
  PolicyRule,
  RecipientDeliveryState,
  RecipientSubmissionState,
  SendAttempt,
  Sim,
  SuppressionEntry,
} from './types';
import { digitsFa, isoNow, normalizePhone, renderTemplate, smsEstimate, uid } from './format';
import { buildAudience } from './campaign';
import { dayKey } from './jalali';
import { isWithinSendWindow } from './operatorRules';

/** Local quota assumptions. They are editable estimates, never verified carrier limits. */
export const SIM_QUOTA_ASSUMPTIONS: Record<string, number> = {
  'همراه اول|اعتباری': 500,
  'همراه اول|دائمی': 1000,
  'ایرانسل|اعتباری': 500,
  'ایرانسل|دائمی': 5000,
};

export function defaultQuotaParts(operator: Operator, lineType: LineType): number {
  return SIM_QUOTA_ASSUMPTIONS[`${operator}|${lineType}`] ?? 500;
}

export function simQuotaParts(sim: Sim | null): number {
  if (!sim) return 0;
  return sim.dailyQuotaParts != null && Number.isFinite(sim.dailyQuotaParts) && sim.dailyQuotaParts > 0
    ? Math.floor(sim.dailyQuotaParts)
    : defaultQuotaParts(sim.operator, sim.lineType);
}

export const ELIGIBILITY_LABELS: Record<CampaignRecipient['eligibility'], string> = {
  VALID: 'معتبر',
  INVALID: 'نامعتبر',
  SUPPRESSED: 'در فهرست عدم ارسال',
  CONSENT_REQUIRED: 'نیازمند رضایت',
};

export const QUEUE_STATE_LABELS: Record<CampaignRecipient['queueState'], string> = {
  NOT_QUEUED: 'در صف نیست',
  QUEUED: 'در صف',
  DISPATCHING: 'در حال ارسال',
  RETRY_WAIT: 'در انتظار تلاش دوباره',
  PAUSED: 'متوقف',
  CANCELLED: 'لغو‌شده',
  FINISHED: 'پایان‌یافته',
};

export const SUBMISSION_LABELS: Record<RecipientSubmissionState, string> = {
  NOT_SUBMITTED: 'ارسال نشده',
  SUBMISSION_UNKNOWN: 'نتیجه ارسال نامشخص',
  SENT: 'ارسال‌شده',
  SEND_FAILED: 'ارسال ناموفق',
};

export const DELIVERY_LABELS: Record<RecipientDeliveryState, string> = {
  NOT_REQUESTED: 'درخواست نشده',
  PENDING: 'در انتظار گزارش تحویل',
  DELIVERED: 'تحویل تأییدشده',
  UNDELIVERABLE: 'تحویل‌نشده',
  PARTIAL_DELIVERY: 'تحویل بخشی',
  DELIVERY_UNKNOWN: 'وضعیت تحویل نامشخص',
};

export const ARCHIVE_TYPE_LABELS: Record<ArchiveEventType, string> = {
  SEND_FAILED: 'ارسال ناموفق',
  DELIVERY_FAILED: 'تحویل‌نشده',
  DELIVERY_UNKNOWN: 'وضعیت نامشخص',
  PARTIAL_DELIVERY: 'تحویل بخشی',
  RESOLVED: 'رفع‌شده',
};

export const ARCHIVE_CATEGORIES: { key: Exclude<ArchiveEventType, 'RESOLVED'>; label: string; file: string }[] = [
  { key: 'SEND_FAILED', label: 'ارسال ناموفق', file: 'campaign_send_failed' },
  { key: 'DELIVERY_FAILED', label: 'تحویل‌نشده', file: 'campaign_undelivered' },
  { key: 'DELIVERY_UNKNOWN', label: 'وضعیت نامشخص', file: 'campaign_delivery_unknown' },
  { key: 'PARTIAL_DELIVERY', label: 'تحویل بخشی', file: 'campaign_partial_delivery' },
];

export function recipientId(campaignId: string, phoneNormalized: string): string {
  return `rcp:${campaignId}:${phoneNormalized}`;
}

/**
 * Builds one durable recipient per campaign + normalized phone.
 * Duplicate rows are excluded, not renumbered. Existing recipients are kept.
 */
export function buildRecipientPlan(
  campaign: Campaign,
  contacts: Contact[],
  suppressions: SuppressionEntry[] = [],
  existing: CampaignRecipient[] = [],
): CampaignRecipient[] {
  const analysis = buildAudience(campaign, contacts, suppressions);
  const now = isoNow();
  const existingIds = new Set(existing.filter((r) => r.campaignId === campaign.id).map((r) => r.id));
  const plan: CampaignRecipient[] = [];
  let sequence = 0;

  for (const entry of analysis.entries) {
    if (!entry.valid || entry.duplicate) continue;
    const id = recipientId(campaign.id, entry.phone);
    if (existingIds.has(id) || plan.some((r) => r.id === id)) continue;

    let eligibility: CampaignRecipient['eligibility'] = 'VALID';
    let reason = '';
    if (entry.suppressed || (campaign.audience.excludeUnsubscribed && entry.unsubscribed)) {
      eligibility = 'SUPPRESSED';
      reason = entry.suppressed ? 'در فهرست سراسری عدم ارسال' : 'مخاطب لغو عضویت کرده است';
    } else if (campaign.audience.requireConsent && entry.noConsent) {
      eligibility = 'CONSENT_REQUIRED';
      reason = 'رضایت تبلیغاتی ثبت نشده است';
    }

    plan.push({
      id,
      campaignId: campaign.id,
      sequence: sequence++,
      rowNumber: entry.fileRow,
      phoneOriginal: entry.originalPhone || entry.phone,
      phoneNormalized: entry.phone,
      name: entry.name,
      contactId: entry.contactId,
      source: entry.source,
      eligibility,
      eligibilityReason: reason,
      queueState: eligibility === 'VALID' ? 'QUEUED' : 'NOT_QUEUED',
      submissionState: 'NOT_SUBMITTED',
      deliveryState: 'NOT_REQUESTED',
      currentAttemptId: null,
      attemptCount: 0,
      simId: campaign.simId,
      carrier: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
      finishedAt: null,
    });
  }

  return plan.sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
}

export function recipientsForCampaign(recipients: CampaignRecipient[], campaignId: string): CampaignRecipient[] {
  return recipients
    .filter((r) => r.campaignId === campaignId)
    .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
}

export function nextQueuedRecipient(recipients: CampaignRecipient[], campaignId: string): CampaignRecipient | null {
  return recipientsForCampaign(recipients, campaignId).find((r) => r.queueState === 'QUEUED') ?? null;
}

export function queueSummary(recipients: CampaignRecipient[], campaignId: string) {
  const list = recipientsForCampaign(recipients, campaignId);
  const count = (predicate: (r: CampaignRecipient) => boolean) => list.filter(predicate).length;
  return {
    total: list.length,
    queued: count((r) => r.queueState === 'QUEUED'),
    dispatching: count((r) => r.queueState === 'DISPATCHING'),
    paused: count((r) => r.queueState === 'PAUSED'),
    finished: count((r) => r.queueState === 'FINISHED'),
    cancelled: count((r) => r.queueState === 'CANCELLED'),
    sent: count((r) => r.submissionState === 'SENT'),
    failed: count((r) => r.submissionState === 'SEND_FAILED'),
    unknown: count((r) => r.submissionState === 'SUBMISSION_UNKNOWN'),
    delivered: count((r) => r.deliveryState === 'DELIVERED'),
    undeliverable: count((r) => r.deliveryState === 'UNDELIVERABLE'),
    partial: count((r) => r.deliveryState === 'PARTIAL_DELIVERY'),
    deliveryUnknown: count((r) => r.deliveryState === 'DELIVERY_UNKNOWN'),
    deliveryPending: count((r) => r.deliveryState === 'PENDING'),
    eligible: count((r) => r.eligibility === 'VALID'),
    invalid: count((r) => r.eligibility === 'INVALID'),
    suppressed: count((r) => r.eligibility === 'SUPPRESSED'),
    consentRequired: count((r) => r.eligibility === 'CONSENT_REQUIRED'),
  };
}

export function usedPartsToday(
  ledger: { simId: string; day: string; parts: number }[],
  simId: string,
  day: string,
): number {
  return ledger.filter((e) => e.simId === simId && e.day === day).reduce((sum, e) => sum + (e.parts || 0), 0);
}

export function attemptsTodayForCampaign(attempts: SendAttempt[], campaignId: string, day: string): number {
  return attempts.filter((a) => a.campaignId === campaignId && dayKey(new Date(a.startedAt)) === day).length;
}

export function makeParts(segments: number): AttemptPart[] {
  const count = Math.max(1, Math.floor(segments || 1));
  return Array.from({ length: count }, (_, partIndex) => ({
    partIndex,
    totalParts: count,
    sentState: 'PENDING' as const,
    deliveryState: 'PENDING' as const,
    errorCode: null,
  }));
}

export function newAttempt(args: {
  recipient: CampaignRecipient;
  campaign: Campaign;
  sim: Sim | null;
  text: string;
  attemptNumber: number;
  now?: string;
}): SendAttempt {
  const { recipient, campaign, sim, text, attemptNumber } = args;
  const estimate = smsEstimate(text);
  return {
    id: uid('att'),
    recipientId: recipient.id,
    campaignId: campaign.id,
    attemptNumber,
    simId: sim?.id ?? campaign.simId,
    simSlot: sim?.slot ?? null,
    carrier: sim ? `${sim.operator} ${sim.lineType}` : null,
    subscriptionId: sim?.check.subscriptionId ?? null,
    text,
    segments: estimate.segments,
    parts: makeParts(estimate.segments),
    startedAt: args.now ?? isoNow(),
    finishedAt: null,
    submissionState: 'NOT_SUBMITTED',
    deliveryState: 'NOT_REQUESTED',
    errorCode: null,
    errorMessage: null,
  };
}

export function renderCampaignText(campaign: Campaign, entry: { name: string; contactId: string | null }, contacts: Contact[]): string {
  const contact = contacts.find((c) => c.id === entry.contactId);
  const [firstName, ...rest] = (entry.name || '').split(' ');
  return renderTemplate(campaign.messageText, {
    firstName: firstName || 'مشتری',
    lastName: rest.join(' '),
    city: contact?.city ?? '',
    business: contact?.business ?? '',
  });
}

export function resizeAttemptParts(parts: AttemptPart[], totalParts: number): AttemptPart[] {
  const requested = Number.isFinite(totalParts) ? Math.floor(totalParts) : 1;
  const count = Math.max(1, requested);
  const byIndex = new Map(parts.map((p) => [p.partIndex, p]));
  return Array.from({ length: count }, (_, partIndex) => {
    const existing = byIndex.get(partIndex);
    if (existing) return { ...existing, totalParts: count };
    return {
      partIndex,
      totalParts: count,
      sentState: 'PENDING' as const,
      deliveryState: 'PENDING' as const,
      errorCode: null,
    };
  });
}

function updateAttemptPart(
  parts: AttemptPart[],
  partIndex: number,
  totalParts: number | undefined,
  update: (part: AttemptPart) => AttemptPart,
): AttemptPart[] {
  const index = Math.max(0, Math.floor(partIndex || 0));
  const declared = totalParts != null && Number.isFinite(totalParts) && totalParts > 0 ? Math.floor(totalParts) : 0;
  const count = Math.max(1, declared, index + 1, declared === 0 ? parts.length : 0);
  return resizeAttemptParts(parts, count).map((p) => (p.partIndex === index ? update(p) : p));
}

/** Native reports the real part count. Never clamp a late part into an earlier slot. */
export function applyPartSent(
  parts: AttemptPart[],
  partIndex: number,
  totalParts: number | undefined,
  ok: boolean,
  errorCode?: string | null,
): AttemptPart[] {
  return updateAttemptPart(parts, partIndex, totalParts, (p) => ({
    ...p,
    sentState: ok ? 'SENT' : 'SEND_FAILED',
    errorCode: ok ? null : errorCode ?? 'SENT_FAILED',
  }));
}

export function applyPartDelivered(
  parts: AttemptPart[],
  partIndex: number,
  totalParts: number | undefined,
  ok: boolean,
): AttemptPart[] {
  return updateAttemptPart(parts, partIndex, totalParts, (p) => ({
    ...p,
    deliveryState: ok ? 'DELIVERED' : 'UNDELIVERABLE',
  }));
}

export function hasPartialSend(parts: AttemptPart[]): boolean {
  return parts.some((p) => p.sentState === 'SENT') && parts.some((p) => p.sentState === 'SEND_FAILED');
}

export function deliveryStateFromParts(parts: AttemptPart[]): RecipientDeliveryState {
  const delivered = parts.filter((p) => p.deliveryState === 'DELIVERED').length;
  const failed = parts.filter((p) => p.deliveryState === 'UNDELIVERABLE').length;
  const unknown = parts.filter((p) => p.deliveryState === 'UNKNOWN').length;
  if (parts.length === 0) return 'NOT_REQUESTED';
  if (delivered === parts.length) return 'DELIVERED';
  if (failed === parts.length) return 'UNDELIVERABLE';
  if (delivered > 0 && failed + unknown > 0) return 'PARTIAL_DELIVERY';
  if (unknown > 0 && delivered === 0) return 'DELIVERY_UNKNOWN';
  if (delivered > 0 && delivered < parts.length) return 'PENDING';
  return 'PENDING';
}

export function submissionStateFromParts(parts: AttemptPart[]): RecipientSubmissionState {
  const sent = parts.filter((p) => p.sentState === 'SENT').length;
  const failed = parts.filter((p) => p.sentState === 'SEND_FAILED').length;
  if (failed === parts.length) return 'SEND_FAILED';
  if (sent === parts.length) return 'SENT';
  // Some parts were accepted and some failed. The whole message is not safely retryable.
  if (sent > 0 && failed > 0) return 'SUBMISSION_UNKNOWN';
  return 'NOT_SUBMITTED';
}

export function archiveTypeForDelivery(state: RecipientDeliveryState): ArchiveEventType | null {
  if (state === 'UNDELIVERABLE') return 'DELIVERY_FAILED';
  if (state === 'PARTIAL_DELIVERY') return 'PARTIAL_DELIVERY';
  if (state === 'DELIVERY_UNKNOWN') return 'DELIVERY_UNKNOWN';
  return null;
}

export function makeArchiveEvent(args: {
  type: ArchiveEventType;
  campaignId: string | null;
  recipient: CampaignRecipient;
  attemptId: string | null;
  simId: string | null;
  carrier: string | null;
  reason: string;
  errorCode: string | null;
  now?: string;
}): ArchiveEvent {
  return {
    id: uid('arc'),
    campaignId: args.campaignId,
    recipientId: args.recipient.id,
    attemptId: args.attemptId,
    type: args.type,
    phoneOriginal: args.recipient.phoneOriginal,
    phoneNormalized: args.recipient.phoneNormalized,
    contactId: args.recipient.contactId,
    rowNumber: args.recipient.rowNumber,
    simId: args.simId ?? args.recipient.simId,
    carrier: args.carrier,
    reason: args.reason,
    errorCode: args.errorCode,
    at: args.now ?? isoNow(),
    resolutionStatus: 'OPEN',
    retryHistory: [],
  };
}

/**
 * Startup recovery. A DISPATCHING recipient from a previous app process has an
 * uncertain submission result, so it is never sent again automatically.
 */
export function reconcileInterrupted(
  recipients: CampaignRecipient[],
  attempts: SendAttempt[],
  campaigns: Campaign[],
  now = isoNow(),
): {
  recipients: CampaignRecipient[];
  attempts: SendAttempt[];
  archiveEvents: ArchiveEvent[];
  campaigns: Campaign[];
} {
  const changedRecipients: CampaignRecipient[] = [];
  const changedAttempts: SendAttempt[] = [];
  const archiveEvents: ArchiveEvent[] = [];
  const changedCampaigns = new Map<string, Campaign>();

  const interrupted = recipients.filter((r) => r.queueState === 'DISPATCHING');
  for (const r of interrupted) {
    const attempt = attempts.find((a) => a.id === r.currentAttemptId) ?? null;
    const updatedRecipient: CampaignRecipient = {
      ...r,
      queueState: 'FINISHED',
      submissionState: 'SUBMISSION_UNKNOWN',
      deliveryState: 'PENDING',
      lastError: 'نتیجه ارسال پیش از بسته‌شدن برنامه مشخص نشد؛ ارسال دوباره خودکار انجام نمی‌شود.',
      updatedAt: now,
      finishedAt: now,
    };
    changedRecipients.push(updatedRecipient);
    if (attempt && attempt.finishedAt == null) {
      changedAttempts.push({
        ...attempt,
        submissionState: 'SUBMISSION_UNKNOWN',
        deliveryState: 'PENDING',
        errorCode: 'APP_INTERRUPTED',
        errorMessage: 'برنامه پیش از دریافت نتیجه ارسال بسته شد.',
        finishedAt: now,
      });
    }
    archiveEvents.push(
      makeArchiveEvent({
        type: 'DELIVERY_UNKNOWN',
        campaignId: r.campaignId,
        recipient: updatedRecipient,
        attemptId: r.currentAttemptId,
        simId: r.simId,
        carrier: attempt?.carrier ?? null,
        reason: 'نتیجه ارسال پیش از بسته‌شدن برنامه نامشخص ماند؛ برای جلوگیری از ارسال تکراری خودکار ارسال نشد.',
        errorCode: 'APP_INTERRUPTED',
        now,
      }),
    );
    const campaign = campaigns.find((c) => c.id === r.campaignId);
    if (campaign && !changedCampaigns.has(campaign.id)) {
      changedCampaigns.set(campaign.id, {
        ...campaign,
        events: [
          ...campaign.events,
          {
            id: uid('ev'),
            at: now,
            type: 'failed',
            message: `نتیجه ارسال ${digitsFa(1)} مخاطب نامشخص ماند و در بایگانی ثبت شد. ارسال خودکار انجام نمی‌شود.`,
          },
        ],
      });
    }
  }

  return {
    recipients: changedRecipients,
    attempts: changedAttempts,
    archiveEvents,
    campaigns: [...changedCampaigns.values()],
  };
}

/** Consent and suppression are checked again immediately before every new submission. */
export function canSubmitNow(args: {
  campaign: Campaign;
  recipient: CampaignRecipient;
  contacts: Contact[];
  suppressions: SuppressionEntry[];
  now?: Date;
}): { ok: boolean; reason: string } {
  const { campaign, recipient, contacts, suppressions } = args;
  const now = args.now ?? new Date();
  if (!isWithinSendWindow(now)) return { ok: false, reason: 'outside_window' };
  if (!recipient.phoneNormalized) return { ok: false, reason: 'شماره مقصد معتبر نیست.' };
  if (recipient.eligibility !== 'VALID') return { ok: false, reason: 'این مخاطب برای ارسال واجد شرایط نیست.' };
  const suppressed = suppressions.some(
    (s) => normalizePhone(s.phoneNormalized) === recipient.phoneNormalized || s.phoneNormalized === recipient.phoneNormalized,
  );
  if (suppressed) return { ok: false, reason: 'مخاطب در فهرست سراسری عدم ارسال است.' };
  const contact = contacts.find(
    (c) => c.id === recipient.contactId || normalizePhone(c.phone) === recipient.phoneNormalized,
  );
  if (campaign.audience.excludeUnsubscribed && contact?.unsubscribed) {
    return { ok: false, reason: 'مخاطب لغو عضویت کرده است.' };
  }
  if (campaign.audience.requireConsent && (!contact || contact.consent !== 'granted')) {
    return { ok: false, reason: 'رضایت تبلیغاتی معتبر نیست.' };
  }
  return { ok: true, reason: '' };
}

/** Information-only policy gate for quota parts. Operator policy remains read-only. */
export function evaluateQuota(args: {
  sim: Sim | null;
  policy: PolicyRule | null;
  usedParts: number;
  nextSegments: number;
  queuedRecipients: number;
}): { allowed: boolean; title: string; detail: string } {
  const { sim, policy, usedParts, nextSegments, queuedRecipients } = args;
  if (!sim) return { allowed: false, title: 'سیم‌کارت در دسترس نیست', detail: 'سیم‌کارت انتخاب‌شده روی این دستگاه پیدا نشد.' };
  const quota = simQuotaParts(sim);
  if (usedParts + nextSegments > quota) {
    return {
      allowed: false,
      title: 'سهم روزانه این سیم‌کارت پر شده است',
      detail: `سهم پیکربندی‌شده ${digitsFa(quota)} بخش در روز است. ${digitsFa(usedParts)} بخش امروز مصرف شده و ارسال بعدی به ${digitsFa(nextSegments)} بخش نیاز دارد. این عدد سقف تأییدشده اپراتور نیست.`,
    };
  }
  if (policy?.dailyLimit != null && queuedRecipients > policy.dailyLimit) {
    return {
      allowed: false,
      title: 'صف از سقف روزانه قاعده اپراتور بیشتر است',
      detail: `قاعده اپراتور ${digitsFa(policy.dailyLimit)} پیامک در روز است. صف فعلی ${digitsFa(queuedRecipients)} مخاطب دارد.`,
    };
  }
  return {
    allowed: true,
    title: 'سهم روزانه اجازه ارسال می‌دهد',
    detail: `${digitsFa(quota - usedParts)} بخش از سهم پیکربندی‌شده امروز باقی مانده است.`,
  };
}
