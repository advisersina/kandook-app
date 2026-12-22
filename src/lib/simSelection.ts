import type { DeviceSim } from '../services/smsGateway';
import type { Sim } from './types';

/** Marker for the system default SIM option (no specific subscription selected). */
export const DEFAULT_SIM_SUBSCRIPTION_ID = -1;
export const DEFAULT_SIM_ID = 'sim_default';
export const DEFAULT_SIM_LABEL = 'پیشفرض';

export function makeDefaultDeviceSim(): DeviceSim {
  return {
    id: DEFAULT_SIM_ID,
    slotIndex: -1,
    carrierName: '',
    displayName: DEFAULT_SIM_LABEL,
    label: DEFAULT_SIM_LABEL,
    subscriptionId: DEFAULT_SIM_SUBSCRIPTION_ID,
    number: '',
  };
}

/**
 * Keeps only valid active SIM entries. When permission is missing, reading failed,
 * or no SIM is found, returns a single "پیشفرض" option and no error.
 */
export function normalizeDeviceSims(devices: DeviceSim[], fallbackDefault = false): DeviceSim[] {
  const valid = (Array.isArray(devices) ? devices : [])
    .filter((d) => Number.isInteger(d.subscriptionId) && d.subscriptionId >= 0)
    .map((d) => ({
      ...d,
      id: d.id || `sim_${d.subscriptionId}`,
      label: d.label || d.displayName || d.carrierName || `سیم ${d.slotIndex + 1}`,
    }));
  if (fallbackDefault || valid.length === 0) return [makeDefaultDeviceSim()];
  return valid;
}

/** Label for a SIM option in settings. */
export function getSimOptionLabel(sim: Pick<Sim, 'id' | 'slot' | 'operator' | 'lineType' | 'check'>): string {
  if (sim.id === DEFAULT_SIM_ID || sim.check.subscriptionId === DEFAULT_SIM_SUBSCRIPTION_ID) {
    return DEFAULT_SIM_LABEL;
  }
  return `سیم ${sim.slot} — ${sim.operator} (${sim.lineType})`;
}

export interface ResolvedSendSim {
  sim: Sim | null;
  /** null means: let Android use the system default SIM. */
  subscriptionId: number | null;
  usedFallback: boolean;
}

function sendableSubscription(sim: Sim): { ok: boolean; subscriptionId: number | null } {
  const value = sim.check.subscriptionId;
  if (value == null || !Number.isInteger(value) || value < DEFAULT_SIM_SUBSCRIPTION_ID) {
    return { ok: false, subscriptionId: null };
  }
  if (value === DEFAULT_SIM_SUBSCRIPTION_ID) return { ok: true, subscriptionId: null };
  return { ok: true, subscriptionId: value };
}

/**
 * Resolves which subscription ID to use for a send.
 * - A valid user-selected SIM wins.
 * - If the SIM is missing or its subscription ID is invalid, the default SIM is used.
 * - If no usable SIM is known, null is returned so Android uses its default SIM.
 */
export function resolveSendSim(args: {
  sims: Sim[];
  requestedSimId?: string | null;
  defaultSimId?: string | null;
}): ResolvedSendSim {
  const { sims, requestedSimId, defaultSimId } = args;
  if (requestedSimId) {
    const requested = sims.find((s) => s.id === requestedSimId);
    if (requested) {
      const result = sendableSubscription(requested);
      if (result.ok) return { sim: requested, subscriptionId: result.subscriptionId, usedFallback: false };
    }
  }
  const fallback = sims.find((s) => s.id === defaultSimId) ?? sims.find((s) => s.selected) ?? null;
  if (fallback) {
    const result = sendableSubscription(fallback);
    if (result.ok) return { sim: fallback, subscriptionId: result.subscriptionId, usedFallback: true };
  }
  return { sim: null, subscriptionId: null, usedFallback: true };
}
