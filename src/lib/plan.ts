import type { AppSettings } from './types';
import { plusEntitlement } from './sendQueue';

export type YarmakPlan = 'free' | 'pro' | 'business';

export const PLAN_LABELS: Record<YarmakPlan, string> = {
  free: 'یارمک رایگان',
  pro: 'یارمک پرو',
  business: 'یارمک بیزینس',
};

/** Business trial limits from the roadmap. Activation and expiry arrive in the sales stage. */
export const BUSINESS_TRIAL_LIMITS = {
  days: 7,
  maxRecipients: 100,
  maxSims: 1,
} as const;

/**
 * Maps current settings to the three Yarmak tiers.
 * Legacy Makdan full mode (the default for existing installs) maps to Yarmak Business.
 */
export function planOf(settings: AppSettings, now: Date = new Date()): YarmakPlan {
  if ((settings.appMode ?? 'makdan') !== 'yarmak') return 'business';
  const entitlement = plusEntitlement(settings, now);
  return entitlement === 'active' || entitlement === 'trial' ? 'pro' : 'free';
}

/** Campaign tools and reports belong to Yarmak Business only. */
export function businessToolsEnabled(settings: AppSettings, now: Date = new Date()): boolean {
  return planOf(settings, now) === 'business';
}

/** Pro pages stay visible after expiry so their data can be read as read-only. */
export function proToolsVisible(settings: AppSettings, now: Date = new Date()): boolean {
  return planOf(settings, now) !== 'free' || plusEntitlement(settings, now) === 'expired';
}
