import type { DbShape } from './types';

const DB_NAME = 'kandook-local';
/** v6 adds personal follow-ups. v7 is the current schema for Yarmak Pro data. Existing stores are never dropped. */
export const DB_VERSION = 7;
export const STORES = [
  'contacts',
  'groups',
  'conversations',
  'campaigns',
  'sims',
  'policies',
  'occasions',
  'sends',
  'settings',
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
export type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      dbPromise = null;
      reject(new Error('IndexedDB پشتیبانی نمی‌شود'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    const fail = (error: Error) => {
      // Clear the cached promise so a later call can retry, for example after
      // another tab releases an older v6 connection that blocked the v6 to v7 upgrade.
      dbPromise = null;
      reject(error);
    };
    req.onupgradeneeded = () => {
      const db = req.result;
      STORES.forEach((name) => {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      });
      // Indexes are added only when missing. Existing v2 records stay untouched.
      const tx = req.transaction;
      if (tx) {
        const ensureIndex = (store: string, index: string, keyPath: string | string[]) => {
          if (!db.objectStoreNames.contains(store)) return;
          const os = tx.objectStore(store);
          if (!os.indexNames.contains(index)) os.createIndex(index, keyPath, { unique: false });
        };
        ensureIndex('campaignRecipients', 'campaignId', 'campaignId');
        ensureIndex('campaignRecipients', 'phoneNormalized', 'phoneNormalized');
        ensureIndex('campaignRecipients', 'queueState', 'queueState');
        ensureIndex('sendAttempts', 'recipientId', 'recipientId');
        ensureIndex('sendAttempts', 'campaignId', 'campaignId');
        ensureIndex('archiveEvents', 'campaignId', 'campaignId');
        ensureIndex('archiveEvents', 'type', 'type');
        ensureIndex('suppression', 'phoneNormalized', 'phoneNormalized');
        ensureIndex('senderRules', 'senderKey', 'senderKey');
        ensureIndex('quotaLedger', 'simId', 'simId');
        ensureIndex('quotaLedger', 'day', 'day');
        ensureIndex('sendJobs', 'status', 'status');
        ensureIndex('sendJobs', 'dueAt', 'dueAt');
        ensureIndex('sendJobs', 'idempotencyKey', 'idempotencyKey');
        ensureIndex('sendJobAttempts', 'jobId', 'jobId');
        ensureIndex('followUps', 'conversationId', 'conversationId');
        ensureIndex('followUps', 'status', 'status');
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // When another tab opens a newer schema version (for example v6 to v7),
      // close this connection so the upgrade is not blocked. The next call reopens it.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => fail(req.error ?? new Error('خطای پایگاه داده محلی'));
    req.onblocked = () => fail(new Error('پایگاه داده محلی توسط پنجره دیگری قفل شده است.'));
  });
  return dbPromise;
}

async function tx<T>(store: StoreName, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = run(t.objectStore(store));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
    t.onabort = () => reject(t.error ?? new Error('تراکنش پایگاه داده لغو شد'));
  });
}

export const dbAll = <T>(store: StoreName) => tx<T[]>(store, 'readonly', (s) => s.getAll());
export const dbGet = <T>(store: StoreName, id: string) => tx<T | undefined>(store, 'readonly', (s) => s.get(id));
export const dbPut = <T>(store: StoreName, value: T) => tx<IDBValidKey>(store, 'readwrite', (s) => s.put(value as never));

/** Reads the latest record and writes the merged result in one readwrite transaction. */
export async function dbUpdate<T>(store: StoreName, id: string, merge: (existing: T | undefined) => T): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    const os = t.objectStore(store);
    let next: T | undefined;
    const req = os.get(id);
    req.onsuccess = () => {
      try {
        next = merge(req.result as T | undefined);
        os.put(next as never);
      } catch (error) {
        try {
          t.abort();
        } catch {
          // ignore abort errors
        }
        reject(error);
      }
    };
    req.onerror = () => reject(req.error);
    t.oncomplete = () => resolve(next as T);
    t.onerror = () => reject(t.error ?? new Error('تراکنش پایگاه داده لغو شد'));
    t.onabort = () => reject(t.error ?? new Error('تراکنش پایگاه داده لغو شد'));
  });
}
export const dbDelete = (store: StoreName, id: string) => tx<undefined>(store, 'readwrite', (s) => s.delete(id));
export const dbClear = (store: StoreName) => tx<undefined>(store, 'readwrite', (s) => s.clear());

export type DbBatchEntry =
  | { store: StoreName; value: unknown }
  | { store: StoreName; deleteId: string };

/** Applies puts and deletes across stores in one atomic transaction. */
export async function dbPutBatch(entries: DbBatchEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const db = await openDb();
  const storeNames = [...new Set(entries.map((e) => e.store))];
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(storeNames, 'readwrite');
    for (const entry of entries) {
      const os = t.objectStore(entry.store);
      if ('deleteId' in entry) os.delete(entry.deleteId);
      else os.put(entry.value as never);
    }
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error('ذخیره‌سازی اتمی ناموفق بود'));
    t.onabort = () => reject(t.error ?? new Error('ذخیره‌سازی اتمی لغو شد'));
  });
}

/** Writes many records in one atomic transaction. Large queues do not produce thousands of transactions. */
export async function dbPutMany<T>(store: StoreName, values: T[]): Promise<void> {
  await dbPutBatch(values.map((value) => ({ store, value })));
}

export async function loadAll(): Promise<Partial<DbShape>> {
  const [
    contacts,
    groups,
    conversations,
    campaigns,
    sims,
    policies,
    occasions,
    sends,
    audit,
    campaignRecipients,
    sendAttempts,
    archiveEvents,
    suppression,
    senderRules,
    quotaLedger,
    sendJobs,
    sendJobAttempts,
    sendSchedules,
    followUps,
  ] = await Promise.all([
    dbAll<DbShape['contacts'][number]>('contacts'),
    dbAll<DbShape['groups'][number]>('groups'),
    dbAll<DbShape['conversations'][number]>('conversations'),
    dbAll<DbShape['campaigns'][number]>('campaigns'),
    dbAll<DbShape['sims'][number]>('sims'),
    dbAll<DbShape['policies'][number]>('policies'),
    dbAll<DbShape['occasions'][number]>('occasions'),
    dbAll<DbShape['sends'][number]>('sends'),
    dbAll<DbShape['audit'][number]>('audit'),
    dbAll<DbShape['campaignRecipients'][number]>('campaignRecipients'),
    dbAll<DbShape['sendAttempts'][number]>('sendAttempts'),
    dbAll<DbShape['archiveEvents'][number]>('archiveEvents'),
    dbAll<DbShape['suppression'][number]>('suppression'),
    dbAll<DbShape['senderRules'][number]>('senderRules'),
    dbAll<DbShape['quotaLedger'][number]>('quotaLedger'),
    dbAll<DbShape['sendJobs'][number]>('sendJobs'),
    dbAll<DbShape['sendJobAttempts'][number]>('sendJobAttempts'),
    dbAll<DbShape['sendSchedules'][number]>('sendSchedules'),
    dbAll<DbShape['followUps'][number]>('followUps'),
  ]);
  const settings = await dbGet<DbShape['settings']>('settings', 'app');
  return {
    contacts,
    groups,
    conversations,
    campaigns,
    sims,
    policies,
    occasions,
    sends,
    audit,
    settings,
    campaignRecipients,
    sendAttempts,
    archiveEvents,
    suppression,
    senderRules,
    quotaLedger,
    sendJobs,
    sendJobAttempts,
    sendSchedules,
    followUps,
  };
}

export async function wipeAll(): Promise<void> {
  await Promise.all(STORES.map((s) => dbClear(s)));
}

export async function replaceAll(data: Partial<DbShape> & Pick<DbShape, 'settings'>): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction([...STORES], 'readwrite');
    STORES.forEach((store) => t.objectStore(store).clear());
    const put = <K extends StoreName>(store: K, rows: DbShape[K]) => {
      const os = t.objectStore(store);
      (rows as { id: string }[]).forEach((row) => os.put(row));
    };
    put('contacts', data.contacts ?? []);
    put('groups', data.groups ?? []);
    put('conversations', data.conversations ?? []);
    put('campaigns', data.campaigns ?? []);
    put('sims', data.sims ?? []);
    put('policies', data.policies ?? []);
    put('occasions', data.occasions ?? []);
    put('sends', data.sends ?? []);
    put('audit', data.audit ?? []);
    t.objectStore('settings').put(data.settings);
    put('campaignRecipients', data.campaignRecipients ?? []);
    put('sendAttempts', data.sendAttempts ?? []);
    put('archiveEvents', data.archiveEvents ?? []);
    put('suppression', data.suppression ?? []);
    put('senderRules', data.senderRules ?? []);
    put('quotaLedger', data.quotaLedger ?? []);
    put('sendJobs', data.sendJobs ?? []);
    put('sendJobAttempts', data.sendJobAttempts ?? []);
    put('sendSchedules', data.sendSchedules ?? []);
    put('followUps', data.followUps ?? []);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error('بازیابی پایگاه داده ناموفق بود'));
    t.onabort = () => reject(t.error ?? new Error('بازیابی پایگاه داده لغو شد'));
  });
}
