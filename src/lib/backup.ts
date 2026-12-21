import { DB_VERSION } from './db';
import { isoNow } from './format';
import type { AppSettings, ConsentStatus, Contact, ContactSource } from './types';

export const MAX_BACKUP_BYTES = 25 * 1024 * 1024;

export type BackupApp = 'KANDOOK' | 'MAKDAN' | 'YARMAK';
const BACKUP_APPS: BackupApp[] = ['KANDOOK', 'MAKDAN', 'YARMAK'];

export const BACKUP_ARRAY_STORES = [
  'contacts',
  'groups',
  'conversations',
  'campaigns',
  'sims',
  'policies',
  'occasions',
  'sends',
  'audit',
  'campaignRecipients',
  'sendAttempts',
  'archiveEvents',
  'suppression',
  'senderRules',
  'quotaLedger',
  'sendJobs',
  'sendJobAttempts',
  'sendSchedules',
  'followUps',
] as const;

const STORE_LABELS: Record<string, string> = {
  contacts: 'مخاطبان',
  groups: 'گروه‌ها',
  conversations: 'گفتگوها',
  campaigns: 'کمپین‌ها',
  sims: 'سیم‌کارت‌ها',
  occasions: 'مناسبت‌ها',
  sends: 'ارسال‌های مناسبت',
  audit: 'رویدادهای ممیزی',
  campaignRecipients: 'گیرندگان کمپین',
  sendAttempts: 'تلاش‌های ارسال',
  archiveEvents: 'رویدادهای بایگانی',
  suppression: 'فهرست عدم ارسال',
  senderRules: 'قواعد فرستنده',
  quotaLedger: 'دفتر سهمیه',
  sendJobs: 'انبار ارسال',
  sendJobAttempts: 'تلاش‌های انبار ارسال',
  sendSchedules: 'زمان‌بندی‌ها',
  followUps: 'پیگیری‌ها',
  settings: 'تنظیمات',
};

export interface ValidatedBackup {
  app: BackupApp;
  version: number;
  exportedAt: string | null;
  data: Record<string, unknown>;
  settings: Partial<AppSettings>;
  hasLockInFile: boolean;
}

export type LockSettings = Pick<AppSettings, 'appLockEnabled' | 'appLockPinHash' | 'appLockSalt'>;

function byteSize(text: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
  return text.length * 2;
}

const CONSENT_VALUES: ConsentStatus[] = ['granted', 'pending', 'denied'];
const SOURCE_VALUES: ContactSource[] = ['manual', 'phonebook', 'csv', 'xlsx', 'demo'];

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Fills every missing or invalid contact field with a safe default. Missing consent becomes pending. */
export function normalizeContact(c: Partial<Contact>): Contact {
  const groupId = typeof c.groupId === 'string' && c.groupId ? c.groupId : null;
  const groupIds = [
    ...new Set([
      ...(groupId ? [groupId] : []),
      ...(Array.isArray(c.groupIds) ? c.groupIds.filter((g): g is string => typeof g === 'string' && g.length > 0) : []),
    ]),
  ];
  const tags = Array.isArray(c.tags)
    ? [...new Set(c.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean))]
    : [];
  const customFields = Array.isArray(c.customFields)
    ? c.customFields.filter(
        (field): field is { label: string; value: string } =>
          Boolean(field) && typeof field.label === 'string' && typeof field.value === 'string',
      )
    : [];
  const consent: ConsentStatus = CONSENT_VALUES.includes(c.consent as ConsentStatus) ? (c.consent as ConsentStatus) : 'pending';
  const source: ContactSource = SOURCE_VALUES.includes(c.source as ContactSource) ? (c.source as ContactSource) : 'manual';
  return {
    ...c,
    id: asString(c.id),
    firstName: asString(c.firstName),
    lastName: asString(c.lastName),
    phone: asString(c.phone),
    city: asString(c.city),
    business: asString(c.business),
    groupId,
    groupIds,
    tags,
    favorite: Boolean(c.favorite),
    customFields,
    createdAt: asString(c.createdAt) || isoNow(),
    source,
    consent,
    consentDate: asString(c.consentDate) || null,
    unsubscribed: Boolean(c.unsubscribed),
    unsubscribedAt: asString(c.unsubscribedAt) || null,
    notes: asString(c.notes),
    occasionAutoOptOut: Boolean(c.occasionAutoOptOut),
  };
}

/** Validates the backup file before any current data is touched. Throws a clear Persian error. */
export function validateBackup(json: string, maxBytes: number = MAX_BACKUP_BYTES): ValidatedBackup {
  if (typeof json !== 'string' || json.trim() === '') {
    throw new Error('فایل پشتیبان خالی یا نامعتبر است.');
  }
  if (byteSize(json) > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`حجم فایل پشتیبان بیش از حد مجاز است (حداکثر ${limitMb.toLocaleString('fa-IR')} مگابایت).`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('فایل پشتیبان JSON معتبر نیست.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('ساختار فایل پشتیبان معتبر نیست.');
  }
  const raw = parsed as { app?: unknown; version?: unknown; exportedAt?: unknown; data?: unknown };
  if (typeof raw.app !== 'string' || !BACKUP_APPS.includes(raw.app as BackupApp)) {
    throw new Error('این فایل، پشتیبان یارمک نیست یا ساختار آن معتبر نیست.');
  }
  const app = raw.app as BackupApp;
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) {
    throw new Error('نسخه فایل پشتیبان مشخص نیست؛ ساختار فایل ناقص است.');
  }
  if (raw.version > DB_VERSION) {
    throw new Error(
      `این فایل پشتیبان با نسخه جدیدتر برنامه ساخته شده است (نسخه فایل ${raw.version}، نسخه فعلی ${DB_VERSION}). ابتدا برنامه را به‌روز کنید.`,
    );
  }
  if (!raw.data || typeof raw.data !== 'object' || Array.isArray(raw.data)) {
    throw new Error('بخش داده‌های فایل پشتیبان ناقص است.');
  }
  const data = raw.data as Record<string, unknown>;
  const missing = BACKUP_ARRAY_STORES.filter((name) => !Array.isArray(data[name]));
  if (missing.length > 0) {
    const labels = missing.map((name) => `${STORE_LABELS[name] ?? name} (${name})`).join('، ');
    throw new Error(`ساختار فایل پشتیبان ناقص است؛ این بخش‌ها وجود ندارند یا آرایه نیستند: ${labels}.`);
  }
  if (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) {
    throw new Error('بخش تنظیمات در فایل پشتیبان ناقص است.');
  }
  const contacts = data.contacts as unknown[];
  for (let i = 0; i < contacts.length; i += 1) {
    const entry = contacts[i];
    if (
      !entry ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      typeof (entry as { id?: unknown }).id !== 'string' ||
      !(entry as { id: string }).id.trim()
    ) {
      throw new Error(`اطلاعات مخاطب شماره ${(i + 1).toLocaleString('fa-IR')} در فایل پشتیبان ناقص است (شناسه ندارد).`);
    }
  }
  const settings = data.settings as Partial<AppSettings>;
  const exportedAt =
    typeof raw.exportedAt === 'string' && !Number.isNaN(new Date(raw.exportedAt).getTime()) ? raw.exportedAt : null;
  return {
    app,
    version: raw.version,
    exportedAt,
    data,
    settings,
    hasLockInFile: Boolean(settings.appLockEnabled || settings.appLockPinHash || settings.appLockSalt),
  };
}

/** Restores settings from a backup but always keeps the device's current app lock. */
export function mergeRestoredSettings(
  defaults: AppSettings,
  backupSettings: Partial<AppSettings>,
  current: LockSettings,
): AppSettings {
  return {
    ...defaults,
    ...backupSettings,
    appLockEnabled: current.appLockEnabled,
    appLockPinHash: current.appLockPinHash,
    appLockSalt: current.appLockSalt,
  };
}
