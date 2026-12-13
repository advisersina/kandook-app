import type { DbShape } from './types';

const DB_NAME = 'kandook-local';
const DB_VERSION = 2;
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
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('خطای پایگاه داده محلی'));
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
  });
}

export const dbAll = <T>(store: StoreName) => tx<T[]>(store, 'readonly', (s) => s.getAll());
export const dbGet = <T>(store: StoreName, id: string) => tx<T | undefined>(store, 'readonly', (s) => s.get(id));
export const dbPut = <T>(store: StoreName, value: T) => tx<IDBValidKey>(store, 'readwrite', (s) => s.put(value as never));
export const dbDelete = (store: StoreName, id: string) => tx<undefined>(store, 'readwrite', (s) => s.delete(id));
export const dbClear = (store: StoreName) => tx<undefined>(store, 'readwrite', (s) => s.clear());

export async function loadAll(): Promise<Partial<DbShape>> {
  const [contacts, groups, conversations, campaigns, sims, policies, occasions, sends, audit] = await Promise.all([
    dbAll<DbShape['contacts'][number]>('contacts'),
    dbAll<DbShape['groups'][number]>('groups'),
    dbAll<DbShape['conversations'][number]>('conversations'),
    dbAll<DbShape['campaigns'][number]>('campaigns'),
    dbAll<DbShape['sims'][number]>('sims'),
    dbAll<DbShape['policies'][number]>('policies'),
    dbAll<DbShape['occasions'][number]>('occasions'),
    dbAll<DbShape['sends'][number]>('sends'),
    dbAll<DbShape['audit'][number]>('audit'),
  ]);
  const settings = await dbGet<DbShape['settings']>('settings', 'app');
  return { contacts, groups, conversations, campaigns, sims, policies, occasions, sends, audit, settings };
}

export async function wipeAll(): Promise<void> {
  await Promise.all(STORES.map((s) => dbClear(s)));
}

export async function replaceAll(data: {
  contacts: DbShape['contacts'];
  groups: DbShape['groups'];
  conversations: DbShape['conversations'];
  campaigns: DbShape['campaigns'];
  sims: DbShape['sims'];
  policies: DbShape['policies'];
  occasions?: DbShape['occasions'];
  sends?: DbShape['sends'];
  settings: DbShape['settings'];
  audit?: DbShape['audit'];
}): Promise<void> {
  await wipeAll();
  await Promise.all([
    ...data.contacts.map((c) => dbPut('contacts', c)),
    ...data.groups.map((g) => dbPut('groups', g)),
    ...data.conversations.map((c) => dbPut('conversations', c)),
    ...data.campaigns.map((c) => dbPut('campaigns', c)),
    ...data.sims.map((s) => dbPut('sims', s)),
    ...data.policies.map((p) => dbPut('policies', p)),
    ...(data.occasions ?? []).map((o) => dbPut('occasions', o)),
    ...(data.sends ?? []).map((s) => dbPut('sends', s)),
    ...(data.audit ?? []).map((a) => dbPut('audit', a)),
    dbPut('settings', data.settings),
  ]);
}
