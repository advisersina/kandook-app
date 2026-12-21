import { describe, expect, it } from 'vitest';
import { DB_VERSION } from './db';
import {
  BACKUP_ARRAY_STORES,
  mergeRestoredSettings,
  normalizeContact,
  validateBackup,
} from './backup';
import type { AppSettings } from './types';

function baseData(settings: Record<string, unknown> = {}): Record<string, unknown> {
  const data: Record<string, unknown> = { contacts: [], settings };
  for (const name of BACKUP_ARRAY_STORES) {
    if (name !== 'contacts') data[name] = [];
  }
  return data;
}

function makeBackup(
  patch: { app?: unknown; version?: unknown; data?: Record<string, unknown> } = {},
): string {
  return JSON.stringify({
    app: 'app' in patch ? patch.app : 'YARMAK',
    version: 'version' in patch ? patch.version : DB_VERSION,
    exportedAt: '2026-12-20T10:00:00.000Z',
    data: patch.data ?? baseData(),
  });
}

function makeSettings(patch: Partial<AppSettings> = {}): AppSettings {
  return {
    id: 'app',
    ownerName: '',
    timezone: 'Asia/Tehran',
    defaultSimId: null,
    signature: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    lastBackupAt: null,
    smsPackageActive: false,
    updateUrl: '',
    appMode: 'makdan',
    fontSize: 'normal',
    appLockEnabled: false,
    appLockPinHash: null,
    appLockSalt: null,
    ...patch,
  };
}

describe('validateBackup', () => {
  it('accepts a complete current backup', () => {
    const result = validateBackup(makeBackup());
    expect(result.app).toBe('YARMAK');
    expect(result.version).toBe(DB_VERSION);
    expect(result.exportedAt).toBe('2026-12-20T10:00:00.000Z');
    expect(result.hasLockInFile).toBe(false);
  });

  it('rejects a file with a missing section or missing app and version', () => {
    const incomplete = baseData();
    delete incomplete.sendJobs;
    delete incomplete.occasions;
    expect(() => validateBackup(makeBackup({ data: incomplete }))).toThrow(/ساختار فایل پشتیبان ناقص/);
    expect(() => validateBackup(makeBackup({ app: 'OTHER' }))).toThrow(/پشتیبان یارمک نیست/);
    expect(() => validateBackup(makeBackup({ version: undefined }))).toThrow(/نسخه فایل پشتیبان مشخص نیست/);
    expect(() => validateBackup(makeBackup({ version: DB_VERSION + 1 }))).toThrow(/نسخه جدیدتر برنامه/);
    expect(() => validateBackup('not json')).toThrow(/JSON معتبر نیست/);
  });

  it('rejects files larger than the size limit', () => {
    const json = makeBackup();
    expect(() => validateBackup(json, 10)).toThrow(/حجم فایل پشتیبان بیش از حد مجاز/);
  });

  it('rejects a contact entry without an id', () => {
    const data = baseData();
    data.contacts = [{ phone: '09121234567' }];
    expect(() => validateBackup(makeBackup({ data }))).toThrow(/اطلاعات مخاطب شماره ۱/);
  });
});

describe('normalizeContact for restored contacts', () => {
  it('fills safe defaults when fields such as consent are missing', () => {
    const contact = normalizeContact({ id: 'ct1', phone: '09121234567' });
    expect(contact.consent).toBe('pending');
    expect(contact.unsubscribed).toBe(false);
    expect(contact.firstName).toBe('');
    expect(contact.lastName).toBe('');
    expect(contact.city).toBe('');
    expect(contact.business).toBe('');
    expect(contact.notes).toBe('');
    expect(contact.source).toBe('manual');
    expect(contact.groupIds).toEqual([]);
    expect(contact.tags).toEqual([]);
    expect(contact.favorite).toBe(false);
    expect(contact.customFields).toEqual([]);
    expect(contact.createdAt).toBeTruthy();
  });

  it('keeps valid consent, source, groups, and tags', () => {
    const contact = normalizeContact({
      id: 'ct2',
      firstName: 'سارا',
      lastName: 'احمدی',
      phone: '09120000002',
      consent: 'granted',
      source: 'csv',
      groupId: 'g1',
      groupIds: ['g2', 'g2'],
      tags: ['مشتری', ' مشتری ', ''],
      favorite: true,
    });
    expect(contact.consent).toBe('granted');
    expect(contact.source).toBe('csv');
    expect(contact.groupIds).toEqual(['g1', 'g2']);
    expect(contact.tags).toEqual(['مشتری']);
    expect(contact.favorite).toBe(true);
  });

  it('can validate a backup whose contact has no consent field', () => {
    const data = baseData();
    data.contacts = [{ id: 'ct1', phone: '09121234567' }];
    const backup = validateBackup(makeBackup({ data }));
    const contacts = (backup.data.contacts as Record<string, unknown>[]).map((c) => normalizeContact(c));
    expect(contacts[0].consent).toBe('pending');
  });
});

describe('restoring settings with an old lock in the backup file', () => {
  it('detects a lock inside the backup file', () => {
    const data = baseData({ appLockEnabled: true, appLockPinHash: 'old-hash', appLockSalt: 'old-salt' });
    const backup = validateBackup(makeBackup({ data }));
    expect(backup.hasLockInFile).toBe(true);
  });

  it('keeps the current app lock and does not accept the backup lock', () => {
    const current = { appLockEnabled: true, appLockPinHash: 'current-hash', appLockSalt: 'current-salt' };
    const fromOldBackup = mergeRestoredSettings(
      makeSettings(),
      { ownerName: 'نام فایل', appLockEnabled: true, appLockPinHash: 'old-hash', appLockSalt: 'old-salt' },
      current,
    );
    expect(fromOldBackup.ownerName).toBe('نام فایل');
    expect(fromOldBackup.appLockEnabled).toBe(true);
    expect(fromOldBackup.appLockPinHash).toBe('current-hash');
    expect(fromOldBackup.appLockSalt).toBe('current-salt');

    const fromUnlockedBackup = mergeRestoredSettings(
      makeSettings(),
      { appLockEnabled: false, appLockPinHash: null, appLockSalt: null },
      current,
    );
    expect(fromUnlockedBackup.appLockEnabled).toBe(true);
    expect(fromUnlockedBackup.appLockPinHash).toBe('current-hash');
    expect(fromUnlockedBackup.appLockSalt).toBe('current-salt');
  });
});
