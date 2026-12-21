import { describe, expect, it } from 'vitest';
import { isSettingsSyncMessage, mergeSettingsPatch, SETTINGS_SYNC_MESSAGE } from './settingsSync';
import type { AppSettings } from './types';

function makeSettings(patch: Partial<AppSettings> = {}): AppSettings {
  return {
    id: 'app',
    ownerName: 'سارا',
    timezone: 'Asia/Tehran',
    defaultSimId: 'sim_1',
    signature: 'یارمک',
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

describe('mergeSettingsPatch', () => {
  it('keeps both simultaneous changes from two windows', () => {
    const stored = makeSettings();
    // Window A changes the font size first and saves it.
    const afterWindowA = mergeSettingsPatch(stored, { fontSize: 'large' });
    // Window B still has old state in memory; it only writes the field it changed.
    const afterWindowB = mergeSettingsPatch(afterWindowA, { ownerName: 'مینا' });
    expect(afterWindowB.fontSize).toBe('large');
    expect(afterWindowB.ownerName).toBe('مینا');
    // Fields neither window changed stay as they were.
    expect(afterWindowB.signature).toBe('یارمک');
    expect(afterWindowB.defaultSimId).toBe('sim_1');
    expect(afterWindowB.id).toBe('app');
  });

  it('does not revive an old value for a field changed by the other window', () => {
    const stored = makeSettings({ fontSize: 'large' });
    // Window A's edit saves fontSize; window B saves only its own field.
    const merged = mergeSettingsPatch(stored, { smsPackageActive: true });
    expect(merged.fontSize).toBe('large');
    expect(merged.smsPackageActive).toBe(true);
  });

  it('lets a newer change to the same field win', () => {
    const stored = makeSettings({ fontSize: 'large' });
    expect(mergeSettingsPatch(stored, { fontSize: 'xlarge' }).fontSize).toBe('xlarge');
  });

  it('falls back to defaults when nothing is stored yet', () => {
    const merged = mergeSettingsPatch(undefined, { ownerName: 'تازه' });
    expect(merged.ownerName).toBe('تازه');
  });
});

describe('isSettingsSyncMessage', () => {
  it('accepts only valid sync messages', () => {
    expect(isSettingsSyncMessage({ type: SETTINGS_SYNC_MESSAGE, source: 'tab_1', at: 1 })).toBe(true);
    expect(isSettingsSyncMessage({ type: 'other', source: 'tab_1' })).toBe(false);
    expect(isSettingsSyncMessage({ type: SETTINGS_SYNC_MESSAGE })).toBe(false);
    expect(isSettingsSyncMessage(null)).toBe(false);
    expect(isSettingsSyncMessage('settings-updated')).toBe(false);
  });
});
