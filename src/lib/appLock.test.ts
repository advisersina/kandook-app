import { describe, expect, it } from 'vitest';
import {
  LOCKOUT_DELAYS_MS,
  PIN_HASH_VERSION,
  createMemoryLockStorage,
  hashPin,
  lockoutDelayMs,
  pinHashVersion,
  readLockout,
  recordFailedAttempt,
  remainingLockoutMs,
  resetLockout,
  verifyPin,
  verifyPinDetailed,
} from './appLock';

async function legacySha256(pin: string, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

describe('PIN hashing', () => {
  it('hashes with PBKDF2-SHA256 and stores the method version', async () => {
    const salt = 'a1b2c3d4e5f60718';
    const hash = await hashPin('1234', salt);
    expect(hash.startsWith(`v${PIN_HASH_VERSION}:pbkdf2-sha256:`)).toBe(true);
    expect(hash).toContain(':120000:');
    expect(hash).not.toContain('1234');
    expect(pinHashVersion(hash)).toBe(PIN_HASH_VERSION);
    expect(await hashPin('1234', salt)).toBe(hash);
    expect(await hashPin('1234', 'different-salt')).not.toBe(hash);
  });

  it('verifies the correct PIN and rejects a wrong PIN', async () => {
    const salt = 'abc123';
    const hash = await hashPin('4321', salt);
    expect(await verifyPin('4321', salt, hash)).toBe(true);
    expect(await verifyPin('1111', salt, hash)).toBe(false);
    expect((await verifyPinDetailed('4321', salt, hash)).upgraded).toBeUndefined();
  });

  it('accepts an old hash and offers a new-method upgrade on first success', async () => {
    const oldSalt = 'oldsalt';
    const oldHash = await legacySha256('9876', oldSalt);
    expect(pinHashVersion(oldHash)).toBe(1);
    expect(await verifyPin('9876', oldSalt, oldHash)).toBe(true);

    const result = await verifyPinDetailed('9876', oldSalt, oldHash);
    expect(result.ok).toBe(true);
    expect(result.upgraded).toBeDefined();
    expect(result.upgraded!.salt).not.toBe(oldSalt);
    expect(pinHashVersion(result.upgraded!.hash)).toBe(PIN_HASH_VERSION);
    expect(await verifyPin('9876', result.upgraded!.salt, result.upgraded!.hash)).toBe(true);
    expect(await verifyPin('0000', result.upgraded!.salt, result.upgraded!.hash)).toBe(false);
  });

  it('does not upgrade when the legacy PIN is wrong', async () => {
    const oldSalt = 'oldsalt2';
    const oldHash = await legacySha256('9876', oldSalt);
    const result = await verifyPinDetailed('1234', oldSalt, oldHash);
    expect(result.ok).toBe(false);
    expect(result.upgraded).toBeUndefined();
  });
});

describe('incremental lockout', () => {
  it('uses 1, 2, 4, 8 and then 30 second delays', () => {
    expect(lockoutDelayMs(0)).toBe(0);
    expect(lockoutDelayMs(1)).toBe(1000);
    expect(lockoutDelayMs(2)).toBe(2000);
    expect(lockoutDelayMs(3)).toBe(4000);
    expect(lockoutDelayMs(4)).toBe(8000);
    expect(lockoutDelayMs(5)).toBe(30000);
    expect(lockoutDelayMs(9)).toBe(LOCKOUT_DELAYS_MS[4]);
  });

  it('persists failed attempts and the lock deadline across app restarts', () => {
    const storage = createMemoryLockStorage();
    let now = 1_000_000;
    const first = recordFailedAttempt(now, storage);
    expect(first).toEqual({ failedAttempts: 1, lockedUntil: now + 1000 });
    now += 1000;
    const second = recordFailedAttempt(now, storage);
    expect(second).toEqual({ failedAttempts: 2, lockedUntil: now + 2000 });
    now += 2000;
    for (let i = 3; i <= 5; i += 1) {
      recordFailedAttempt(now, storage);
      now += 30_000;
    }

    const persisted = readLockout(now, storage);
    expect(persisted.failedAttempts).toBe(5);

    // Simulate closing and reopening the app before the deadline.
    const lockedAt = now;
    const fifth = recordFailedAttempt(lockedAt, storage);
    expect(fifth.failedAttempts).toBe(6);
    expect(fifth.lockedUntil).toBe(lockedAt + 30_000);
    expect(remainingLockoutMs(readLockout(lockedAt + 5_000, storage), lockedAt + 5_000)).toBe(25_000);
    expect(remainingLockoutMs(readLockout(lockedAt + 40_000, storage), lockedAt + 40_000)).toBe(0);
    expect(readLockout(lockedAt + 40_000, storage).failedAttempts).toBe(6);

    resetLockout(storage);
    expect(readLockout(lockedAt, storage)).toEqual({ failedAttempts: 0, lockedUntil: 0 });
  });
});
