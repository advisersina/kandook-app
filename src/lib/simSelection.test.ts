import { describe, expect, it } from 'vitest';
import type { Sim } from './types';
import {
  DEFAULT_SIM_ID,
  DEFAULT_SIM_SUBSCRIPTION_ID,
  getSimOptionLabel,
  makeDefaultDeviceSim,
  normalizeDeviceSims,
  resolveSendSim,
} from './simSelection';

function makeSim(overrides: Partial<Sim> = {}): Sim {
  return {
    id: 'sim_1',
    slot: 1,
    operator: 'همراه اول',
    lineType: 'دائمی',
    label: 'سیم ۱',
    connection: 'active',
    selected: false,
    lastStatus: '',
    lastStatusAt: '',
    campaignId: null,
    check: { level: 'device', detectedAt: null, deviceId: null, subscriptionId: 1 },
    simulated: false,
    ...overrides,
  };
}

describe('resolveSendSim', () => {
  it('uses the default SIM when no SIM is requested', () => {
    const sim1 = makeSim({ id: 'sim_1', selected: true, check: { level: 'device', detectedAt: null, deviceId: null, subscriptionId: 1 } });
    const sim2 = makeSim({ id: 'sim_2', slot: 2, check: { level: 'device', detectedAt: null, deviceId: null, subscriptionId: 2 } });
    const result = resolveSendSim({ sims: [sim1, sim2], requestedSimId: null, defaultSimId: 'sim_1' });
    expect(result.subscriptionId).toBe(1);
    expect(result.sim?.id).toBe('sim_1');
    expect(result.usedFallback).toBe(true);
  });

  it('uses the SIM chosen by the user even when another SIM is default', () => {
    const sim1 = makeSim({ id: 'sim_1', selected: true });
    const sim2 = makeSim({ id: 'sim_2', slot: 2, check: { level: 'device', detectedAt: null, deviceId: null, subscriptionId: 7 } });
    const result = resolveSendSim({ sims: [sim1, sim2], requestedSimId: 'sim_2', defaultSimId: 'sim_1' });
    expect(result.subscriptionId).toBe(7);
    expect(result.sim?.id).toBe('sim_2');
    expect(result.usedFallback).toBe(false);
  });

  it('falls back to the default SIM when the requested SIM does not exist', () => {
    const sim1 = makeSim({ id: 'sim_1', selected: true });
    const result = resolveSendSim({ sims: [sim1], requestedSimId: 'sim_missing', defaultSimId: 'sim_1' });
    expect(result.subscriptionId).toBe(1);
    expect(result.sim?.id).toBe('sim_1');
    expect(result.usedFallback).toBe(true);
  });

  it('falls back to the default SIM when the selected SIM has an invalid subscription ID', () => {
    const bad = makeSim({ id: 'sim_bad', check: { level: 'declared', detectedAt: null, deviceId: null, subscriptionId: -9 } });
    const good = makeSim({ id: 'sim_good', selected: true, check: { level: 'device', detectedAt: null, deviceId: null, subscriptionId: 3 } });
    const result = resolveSendSim({ sims: [bad, good], requestedSimId: 'sim_bad' });
    expect(result.subscriptionId).toBe(3);
    expect(result.sim?.id).toBe('sim_good');
  });

  it('uses the system default SIM when no usable SIM exists', () => {
    const result = resolveSendSim({ sims: [], requestedSimId: 'sim_2', defaultSimId: 'sim_1' });
    expect(result.subscriptionId).toBeNull();
    expect(result.sim).toBeNull();
    expect(result.usedFallback).toBe(true);
  });

  it('treats the «پیشفرض» option as the system default SIM', () => {
    const fallback = makeSim({
      id: DEFAULT_SIM_ID,
      slot: 0,
      selected: true,
      check: { level: 'device', detectedAt: null, deviceId: null, subscriptionId: DEFAULT_SIM_SUBSCRIPTION_ID },
    });
    const result = resolveSendSim({ sims: [fallback], defaultSimId: DEFAULT_SIM_ID });
    expect(result.sim?.id).toBe(DEFAULT_SIM_ID);
    expect(result.subscriptionId).toBeNull();
    expect(getSimOptionLabel(fallback)).toBe('پیشفرض');
  });
});

describe('normalizeDeviceSims', () => {
  it('shows only one «پیشفرض» option when reading fails or permission is missing', () => {
    for (const list of [normalizeDeviceSims([], true), normalizeDeviceSims([], false)]) {
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id: DEFAULT_SIM_ID, displayName: 'پیشفرض', subscriptionId: DEFAULT_SIM_SUBSCRIPTION_ID });
    }
    expect(makeDefaultDeviceSim().label).toBe('پیشفرض');
  });

  it('keeps valid active SIMs with an id and label', () => {
    const list = normalizeDeviceSims([
      { id: 'sim_4', slotIndex: 0, carrierName: 'MCI', displayName: 'خط کاری', label: 'خط کاری', subscriptionId: 4, number: '' },
      { slotIndex: 1, carrierName: 'MTN', displayName: '', subscriptionId: -1, number: '' },
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'sim_4', subscriptionId: 4, label: 'خط کاری' });
  });
});
