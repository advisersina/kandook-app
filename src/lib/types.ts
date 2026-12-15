export type Operator = 'همراه اول' | 'ایرانسل' | 'سایر';
export type LineType = 'دائمی' | 'اعتباری';

/**
 * Two trust levels for a SIM card.
 * - declared: the user typed it in and nothing was checked.
 * - device: the phone read the slot/subscription; this does not prove the number.
 * There is no operator level: carrier confirmation needs a server, which this app does not use.
 */
export type SimTrustLevel = 'declared' | 'device';

export interface SimCheck {
  level: SimTrustLevel;
  detectedAt: string | null;
  deviceId: string | null;
  /** Android SubscriptionInfo.subId; used only as a sending handle, not as identity. */
  subscriptionId: number | null;
}

export interface Sim {
  id: string;
  slot: number;
  operator: Operator;
  lineType: LineType;
  label: string;
  connection: 'active' | 'inactive';
  selected: boolean;
  lastStatus: string;
  lastStatusAt: string;
  campaignId: string | null;
  check: SimCheck;
  simulated: boolean;
  /** User-configured daily SMS part quota. This is not a verified carrier limit. */
  dailyQuotaParts?: number | null;
}

export type ConsentStatus = 'granted' | 'pending' | 'denied';
export type ContactSource = 'manual' | 'phonebook' | 'csv' | 'xlsx' | 'demo';

export interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  city: string;
  business: string;
  groupId: string | null;
  createdAt: string;
  source: ContactSource;
  consent: ConsentStatus;
  consentDate: string | null;
  unsubscribed: boolean;
  unsubscribedAt: string | null;
  notes: string;
  /** Extra groups beyond the legacy primary groupId. */
  groupIds?: string[];
  tags?: string[];
  favorite?: boolean;
  customFields?: { label: string; value: string }[];
}

export interface ContactGroup {
  id: string;
  name: string;
  description: string;
  color: string;
}

export type MessageStatus = 'received' | 'queued' | 'submitted' | 'delivered' | 'failed';
export type InboxCategory = 'personal' | 'campaign' | 'sent' | 'uncategorized';

export interface SmsMessage {
  id: string;
  direction: 'in' | 'out';
  body: string;
  at: string;
  status: MessageStatus;
  simId: string | null;
  campaignId: string | null;
}

export type InboxBucket = 'personal' | 'organizational' | 'advertising';

export interface InboxMeta {
  bucket: InboxBucket;
  classificationSource: 'manual' | 'contact' | 'registry' | 'history' | 'content' | 'default';
  confidence: number;
  signals: string[];
  manual: boolean;
  priority: boolean;
  priorityManual: boolean | null;
  priorityReasons: string[];
}

export interface Conversation {
  id: string;
  phone: string;
  name: string;
  contactId: string | null;
  category: InboxCategory;
  archived: boolean;
  unread: number;
  createdAt: string;
  updatedAt: string;
  messages: SmsMessage[];
  inbox?: InboxMeta;
}

export type CampaignStatus =
  | 'draft'
  | 'scheduled'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type CampaignQueueState = 'pending' | 'running' | 'paused' | 'completed' | 'failed';

export interface ImportedNumber {
  phone: string;
  name?: string;
  source: 'csv' | 'xlsx' | 'txt' | 'paste';
  /** 1-based row number in the original imported list. Never renumbered. */
  rowNumber?: number;
  rawPhone?: string;
}

export interface CampaignAudience {
  contactIds: string[];
  groupIds: string[];
  manualNumbers: string[];
  fileNumbers: ImportedNumber[];
  excludeUnsubscribed: boolean;
  requireConsent: boolean;
  /** Optional inclusive original-row range for imported numbers. */
  rangeStart?: number | null;
  rangeEnd?: number | null;
}

export interface CampaignSchedule {
  mode: 'once' | 'repeat';
  startDate: string;
  startTime: string;
  intervalMin: number;
  repeatKind: 'daily' | 'weekly' | 'custom';
  customDays: number;
}

export interface CampaignEvent {
  id: string;
  at: string;
  type:
    | 'created'
    | 'step'
    | 'approved'
    | 'started'
    | 'paused'
    | 'resumed'
    | 'cancelled'
    | 'completed'
    | 'failed'
    | 'test'
    | 'queued';
  message: string;
}

export interface CampaignStats {
  total: number;
  eligible: number;
  sent: number;
  delivered: number;
  failed: number;
}

export interface Campaign {
  id: string;
  title: string;
  purpose: string;
  notes: string;
  simId: string | null;
  messageText: string;
  audience: CampaignAudience;
  schedule: CampaignSchedule;
  timezone: string;
  status: CampaignStatus;
  queueState: CampaignQueueState;
  step: number;
  testConfirmed: boolean;
  approvedAt: string | null;
  startedAt: string | null;
  createdAt: string;
  updatedAt: string;
  stats: CampaignStats;
  events: CampaignEvent[];
  campaignType?: 'instant' | 'professional';
  /** Optional configured cap per day for this campaign. Null means no extra cap. */
  dailyCap?: number | null;
}

export type PolicyStatus = 'verified' | 'needs_verification' | 'unknown';

export interface PolicyRule {
  id: string;
  country: string;
  operator: Operator | 'سایر';
  lineType: LineType | 'هر دو';
  dailyLimit: number | null;
  timeRestrictions: string;
  campaignRestrictions: string;
  cost: string;
  sourceUrl: string;
  /** Server-defined sending window, e.g. 08:00 تا 20:00 */
  sendWindow: string;
  /** Basis for the daily counter, e.g. 00:00 تا 23:59 */
  dayWindow: string;
  /** True when the rule comes from the central server and the user cannot edit it. */
  locked: boolean;
  verifiedAt: string | null;
  expiresAt: string | null;
  status: PolicyStatus;
  notes: string;
}

export interface AppSettings {
  id: string;
  ownerName: string;
  timezone: string;
  defaultSimId: string | null;
  signature: string;
  createdAt: string;
  lastBackupAt: string | null;
  /** True when an SMS package is active: per-message cost becomes zero. */
  smsPackageActive?: boolean;
  /** Remote version.json endpoint for in-app update checks. */
  updateUrl?: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  area: 'inbox' | 'contacts' | 'campaign' | 'sim' | 'policy' | 'privacy' | 'settings';
  action: string;
  detail: string;
}

export type OccasionKind = 'birthday' | 'due';
export type DueKind = 'cheque' | 'installment' | 'renewal';

export interface Occasion {
  id: string;
  kind: OccasionKind;
  contactId: string | null;
  /** Snapshot of the phone and name at creation time. */
  phone: string;
  name: string;
  dueKind: DueKind | null;
  /** Short title; used for due reminders (e.g. چک ۱۲ میلیون). */
  title: string;
  amount: string;
  /** year is null for birthdays, because they repeat every year. */
  jalali: { year: number | null; month: number; day: number };
  /** Days before the event; 0 means the event day itself. */
  offsets: number[];
  template: string;
  discount: { enabled: boolean; untilEvent: boolean } | null;
  active: boolean;
  createdAt: string;
}

export type OccasionSendStatus = 'sent' | 'missed' | 'blocked';

export interface OccasionSend {
  id: string;
  /** occasion + event date + offset; prevents a duplicate send. */
  key: string;
  occasionId: string;
  kind: OccasionKind;
  phone: string;
  name: string;
  eventDate: string;
  runDate: string;
  offset: number;
  status: OccasionSendStatus;
  lateDays: number;
  discountCode: string | null;
  messageText: string;
  simId: string | null;
  at: string;
}

export type RecipientEligibility = 'VALID' | 'INVALID' | 'SUPPRESSED' | 'CONSENT_REQUIRED';
export type RecipientQueueState =
  | 'NOT_QUEUED'
  | 'QUEUED'
  | 'DISPATCHING'
  | 'RETRY_WAIT'
  | 'PAUSED'
  | 'CANCELLED'
  | 'FINISHED';
export type RecipientSubmissionState = 'NOT_SUBMITTED' | 'SUBMISSION_UNKNOWN' | 'SENT' | 'SEND_FAILED';
export type RecipientDeliveryState =
  | 'NOT_REQUESTED'
  | 'PENDING'
  | 'DELIVERED'
  | 'UNDELIVERABLE'
  | 'PARTIAL_DELIVERY'
  | 'DELIVERY_UNKNOWN';

export interface CampaignRecipient {
  /** Deterministic idempotency key: campaignId + normalized phone. */
  id: string;
  campaignId: string;
  /** Stable plan order; also preserves original imported-row order. */
  sequence?: number;
  /** 1-based row number in the imported list; null for contacts/manual numbers. */
  rowNumber: number | null;
  phoneOriginal: string;
  phoneNormalized: string | null;
  name: string;
  contactId: string | null;
  source: 'contacts' | 'group' | 'manual' | 'file';
  eligibility: RecipientEligibility;
  eligibilityReason: string;
  queueState: RecipientQueueState;
  submissionState: RecipientSubmissionState;
  deliveryState: RecipientDeliveryState;
  currentAttemptId: string | null;
  attemptCount: number;
  simId: string | null;
  carrier: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export interface AttemptPart {
  partIndex: number;
  totalParts: number;
  sentState: 'PENDING' | 'SENT' | 'SEND_FAILED';
  deliveryState: 'PENDING' | 'DELIVERED' | 'UNDELIVERABLE' | 'UNKNOWN';
  errorCode: string | null;
}

export interface SendAttempt {
  id: string;
  recipientId: string;
  campaignId: string;
  attemptNumber: number;
  simId: string | null;
  simSlot: number | null;
  carrier: string | null;
  subscriptionId: number | null;
  text: string;
  segments: number;
  parts: AttemptPart[];
  startedAt: string;
  finishedAt: string | null;
  submissionState: RecipientSubmissionState;
  deliveryState: RecipientDeliveryState;
  errorCode: string | null;
  errorMessage: string | null;
}

export type ArchiveEventType = 'SEND_FAILED' | 'DELIVERY_FAILED' | 'DELIVERY_UNKNOWN' | 'PARTIAL_DELIVERY' | 'RESOLVED';

export interface ArchiveEvent {
  id: string;
  campaignId: string | null;
  recipientId: string | null;
  attemptId: string | null;
  type: ArchiveEventType;
  phoneOriginal: string;
  phoneNormalized: string | null;
  contactId: string | null;
  rowNumber: number | null;
  simId: string | null;
  carrier: string | null;
  reason: string;
  errorCode: string | null;
  at: string;
  resolutionStatus: 'OPEN' | 'RETRIED' | 'RESOLVED' | 'IGNORED';
  retryHistory: { at: string; attemptId: string; note: string }[];
}

export interface SuppressionEntry {
  id: string;
  phoneNormalized: string;
  reason: string;
  source: 'manual' | 'contact' | 'opt_out';
  sourceCampaignId: string | null;
  createdAt: string;
}

export interface SenderRule {
  id: string;
  senderKey: string;
  bucket: InboxBucket;
  createdAt: string;
}

export interface QuotaLedgerEntry {
  id: string;
  simId: string;
  campaignId: string | null;
  recipientId: string | null;
  attemptId: string | null;
  day: string;
  parts: number;
  at: string;
}

export interface DbShape {
  contacts: Contact[];
  groups: ContactGroup[];
  conversations: Conversation[];
  campaigns: Campaign[];
  sims: Sim[];
  policies: PolicyRule[];
  occasions: Occasion[];
  sends: OccasionSend[];
  settings: AppSettings;
  audit: AuditEntry[];
  campaignRecipients: CampaignRecipient[];
  sendAttempts: SendAttempt[];
  archiveEvents: ArchiveEvent[];
  suppression: SuppressionEntry[];
  senderRules: SenderRule[];
  quotaLedger: QuotaLedgerEntry[];
}
