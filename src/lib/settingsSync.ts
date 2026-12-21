import type { AppSettings } from './types';

export const SETTINGS_SYNC_CHANNEL = 'kandook-settings-sync';
export const SETTINGS_SYNC_STORAGE_KEY = 'kandook-settings-sync';
export const SETTINGS_SYNC_MESSAGE = 'settings-updated';

export interface SettingsSyncMessage {
  type: typeof SETTINGS_SYNC_MESSAGE;
  source: string;
  at: number;
}

/**
 * Applies only the fields present in patch on top of the latest stored settings.
 * Fields that were not changed by this window keep the value another window saved.
 */
export function mergeSettingsPatch(
  stored: AppSettings | null | undefined,
  patch: Partial<AppSettings>,
): AppSettings {
  return { ...((stored ?? {}) as AppSettings), ...patch };
}

export function isSettingsSyncMessage(value: unknown): value is SettingsSyncMessage {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { type?: unknown; source?: unknown };
  return candidate.type === SETTINGS_SYNC_MESSAGE && typeof candidate.source === 'string';
}
