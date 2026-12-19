import { describe, expect, it } from 'vitest';
import { BUSINESS_TRIAL_LIMITS, businessToolsEnabled, planOf, proToolsVisible } from './plan';
import type { AppSettings } from './types';

const NOW = new Date('2026-12-17T10:00:00.000Z');

const makeSettings = (patch: Partial<AppSettings> = {}): AppSettings => ({
  id: 'app',
  ownerName: '',
  timezone: 'Asia/Tehran',
  defaultSimId: null,
  signature: '',
  createdAt: '',
  lastBackupAt: null,
  ...patch,
});

describe('Yarmak plans', () => {
  it('maps legacy full mode and the default to Yarmak Business', () => {
    expect(planOf(makeSettings(), NOW)).toBe('business');
    expect(planOf(makeSettings({ appMode: 'makdan' }), NOW)).toBe('business');
    expect(businessToolsEnabled(makeSettings({ appMode: 'makdan' }), NOW)).toBe(true);
  });

  it('maps active and trial Plus in Yarmak mode to Yarmak Pro', () => {
    for (const plusStatus of ['active', 'trial'] as const) {
      const settings = makeSettings({
        appMode: 'yarmak',
        plusStatus,
        plusExpiresAt: new Date(NOW.getTime() + 86_400_000).toISOString(),
      });
      expect(planOf(settings, NOW)).toBe('pro');
      expect(businessToolsEnabled(settings, NOW)).toBe(false);
    }
  });

  it('maps inactive or expired Plus in Yarmak mode to Yarmak Free', () => {
    expect(planOf(makeSettings({ appMode: 'yarmak', plusStatus: 'inactive' }), NOW)).toBe('free');
    expect(
      planOf(
        makeSettings({
          appMode: 'yarmak',
          plusStatus: 'active',
          plusExpiresAt: new Date(NOW.getTime() - 1).toISOString(),
        }),
        NOW,
      ),
    ).toBe('free');
    expect(businessToolsEnabled(makeSettings({ appMode: 'yarmak', plusStatus: 'inactive' }), NOW)).toBe(false);
  });

  it('keeps Pro pages visible after expiry but hidden for an inactive free user', () => {
    expect(proToolsVisible(makeSettings({ appMode: 'yarmak', plusStatus: 'active', plusExpiresAt: new Date(NOW.getTime() - 1).toISOString() }), NOW)).toBe(true);
    expect(proToolsVisible(makeSettings({ appMode: 'yarmak', plusStatus: 'expired' }), NOW)).toBe(true);
    expect(proToolsVisible(makeSettings({ appMode: 'yarmak', plusStatus: 'inactive' }), NOW)).toBe(false);
    expect(proToolsVisible(makeSettings({ appMode: 'makdan' }), NOW)).toBe(true);
    expect(proToolsVisible(makeSettings({ appMode: 'yarmak', plusStatus: 'trial', plusExpiresAt: new Date(NOW.getTime() + 86_400_000).toISOString() }), NOW)).toBe(true);
  });

  it('defines the Yarmak Business trial limits', () => {
    expect(BUSINESS_TRIAL_LIMITS).toEqual({ days: 7, maxRecipients: 100, maxSims: 1 });
  });
});
