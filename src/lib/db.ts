import type { DbShape } from './types';

const DB_NAME = 'kandook-local';
/** v3 adds queue, attempts, archive, suppression, sender rules and quota ledger. Never drops v2 stores. */
export const DB_VERSION = 3;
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
] as const;
export type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      reject(new Error('IndexedDB پشتیبانی نمی‌شود'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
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
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('خطای پایگاه داده محلی'));
    req.onblocked = () => reject(new Error('پایگاه داده محلی توسط پنجره دیگری قفل شده است.'));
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
export const dbDelete = (store: StoreName, id: string) => tx<undefined>(store, 'readwrite', (s) => s.delete(id));
export const dbClear = (store: StoreName) => tx<undefined>(store, 'readwrite', (s) => s.clear());

/** Writes many records in one atomic transaction. Large queues do not produce thousands of transactions. */
export async function dbPutMany<T>(store: StoreName, values: T[]): Promise<void> {
  if (values.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    const os = t.objectStore(store);
    for (const value of values) os.put(value as never);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error('ذخیره‌سازی گروهی ناموفق بود'));
    t.onabort = () => reject(t.error ?? new Error('ذخیره‌سازی گروهی لغو شد'));
  });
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
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error('بازیابی پایگاه داده ناموفق بود'));
    t.onabort = () => reject(t.error ?? new Error('بازیابی پایگاه داده لغو شد'));
  });
}
