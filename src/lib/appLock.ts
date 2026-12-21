/** Local app lock helpers. Only a salted hash of the PIN is stored. */

import { digitsEn } from './format';

export const PIN_HASH_VERSION = 2;
export const PBKDF2_ITERATIONS = 120_000;
const PBKDF2_ALGORITHM = 'pbkdf2-sha256';
const PBKDF2_PREFIX = `v${PIN_HASH_VERSION}:${PBKDF2_ALGORITHM}:`;

export function normalizePin(raw: string): string {
  return digitsEn(String(raw ?? '')).replace(/\D/g, '').slice(0, 6);
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export function makeSalt(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}

/** Small fallback hash for environments without SubtleCrypto. */
function fallbackHash(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 16777619) >>> 0;
    h2 = Math.imul(h2 + code, 2246822519) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

function subtleCrypto(): SubtleCrypto | null {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  if (typeof crypto.subtle.importKey !== 'function' || typeof crypto.subtle.deriveBits !== 'function') return null;
  return crypto.subtle;
}

/** Version 1 hash (single SHA-256 digest, or the fallback hash). Kept to verify old PINs. */
async function legacyHashPin(pin: string, salt: string): Promise<string> {
  const input = `${salt}:${normalizePin(pin)}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      return toHex(digest);
    } catch {
      // fall through to fallback hash
    }
  }
  return `fb-${fallbackHash(input)}`;
}

/** Version 2 hash with PBKDF2-SHA256. Returns null when SubtleCrypto PBKDF2 is unavailable. */
async function pbkdf2HashPin(pin: string, salt: string): Promise<string | null> {
  const subtle = subtleCrypto();
  if (!subtle) return null;
  try {
    const encoder = new TextEncoder();
    const key = await subtle.importKey('raw', encoder.encode(normalizePin(pin)), 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle.deriveBits(
      { name: 'PBKDF2', salt: encoder.encode(salt), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      key,
      256,
    );
    return `${PBKDF2_PREFIX}${PBKDF2_ITERATIONS}:${toHex(bits)}`;
  } catch {
    return null;
  }
}

/** Hash format version of a stored hash. Old hashes have no version prefix and count as version 1. */
export function pinHashVersion(expectedHash: string): number {
  const match = /^v(\d+):/.exec(expectedHash);
  if (match) return Number(match[1]);
  return expectedHash ? 1 : 0;
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const strong = await pbkdf2HashPin(pin, salt);
  if (strong) return strong;
  return legacyHashPin(pin, salt);
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface VerifyPinResult {
  ok: boolean;
  /** New salt and hash when an old PIN hash was verified and upgraded. */
  upgraded?: { salt: string; hash: string };
}

/** Verifies a PIN and reports whether an old hash can be upgraded to the new method. */
export async function verifyPinDetailed(pin: string, salt: string, expectedHash: string): Promise<VerifyPinResult> {
  if (!expectedHash) return { ok: false };
  if (pinHashVersion(expectedHash) >= 2) {
    const actual = await pbkdf2HashPin(pin, salt);
    if (!actual) return { ok: false };
    return { ok: safeEqual(actual, expectedHash) };
  }
  const legacy = await legacyHashPin(pin, salt);
  if (!safeEqual(legacy, expectedHash)) return { ok: false };
  const newSalt = makeSalt();
  const newHash = await pbkdf2HashPin(pin, newSalt);
  if (newHash) return { ok: true, upgraded: { salt: newSalt, hash: newHash } };
  return { ok: true };
}

export async function verifyPin(pin: string, salt: string, expectedHash: string): Promise<boolean> {
  return (await verifyPinDetailed(pin, salt, expectedHash)).ok;
}

/* ---------- Incremental lockout after wrong PIN attempts ---------- */

export const LOCKOUT_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 30_000] as const;
const LOCKOUT_STORAGE_KEY = 'yarmak.appLock.lockout';

export interface LockoutState {
  failedAttempts: number;
  /** Epoch milliseconds until which the lock screen stays disabled. */
  lockedUntil: number;
}

export interface LockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** In-memory storage for tests and environments without localStorage. */
export function createMemoryLockStorage(initial: Record<string, string> = {}): LockStorage {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

/** Delay after the given number of wrong attempts: 1, 2, 4, 8 then 30 seconds. */
export function lockoutDelayMs(failedAttempts: number): number {
  if (failedAttempts <= 0) return 0;
  const index = Math.min(failedAttempts, LOCKOUT_DELAYS_MS.length) - 1;
  return LOCKOUT_DELAYS_MS[index];
}

function defaultLockStorage(): LockStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function remainingLockoutMs(state: Pick<LockoutState, 'lockedUntil'>, now = Date.now()): number {
  return Math.max(0, state.lockedUntil - now);
}

export function readLockout(now = Date.now(), storage: LockStorage | null = defaultLockStorage()): LockoutState {
  if (!storage) return { failedAttempts: 0, lockedUntil: 0 };
  try {
    const raw = storage.getItem(LOCKOUT_STORAGE_KEY);
    if (!raw) return { failedAttempts: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<LockoutState>;
    const failedAttempts = Number.isFinite(parsed.failedAttempts) ? Math.max(0, Math.floor(parsed.failedAttempts ?? 0)) : 0;
    const lockedUntil = Number.isFinite(parsed.lockedUntil) ? Math.max(0, Math.floor(parsed.lockedUntil ?? 0)) : 0;
    return { failedAttempts, lockedUntil };
  } catch {
    return { failedAttempts: 0, lockedUntil: 0 };
  }
}

export function recordFailedAttempt(
  now = Date.now(),
  storage: LockStorage | null = defaultLockStorage(),
): LockoutState {
  const previous = readLockout(now, storage);
  const failedAttempts = previous.failedAttempts + 1;
  const next: LockoutState = {
    failedAttempts,
    lockedUntil: now + lockoutDelayMs(failedAttempts),
  };
  try {
    storage?.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // storage full or unavailable; the delay still applies in this session
  }
  return next;
}

export function resetLockout(storage: LockStorage | null = defaultLockStorage()): void {
  try {
    storage?.removeItem(LOCKOUT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
