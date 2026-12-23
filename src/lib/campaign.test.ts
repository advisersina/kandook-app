import { describe, it, expect } from 'vitest';
import { evaluatePolicy, findPolicy, buildAudience } from './campaign';
import type { Campaign, Contact, Sim } from './types';

const sim: Sim = {
  id: 'sim_1',
  slot: 1,
  operator: 'همراه اول',
  lineType: 'دائمی',
  label: 'test',
  connection: 'active',
  selected: true,
  lastStatus: '',
  lastStatusAt: new Date().toISOString(),
  campaignId: null,
  check: { level: 'device', detectedAt: null, deviceId: null, subscriptionId: 1 },
  simulated: true,
};

const contact: Contact = {
  id: 'c1',
  firstName: 'سارا',
  lastName: 'احمدی',
  phone: '09120000101',
  city: 'تهران',
  business: 'کسب',
  groupId: null,
  createdAt: new Date().toISOString(),
  source: 'manual',
  consent: 'granted',
  consentDate: new Date().toISOString(),
  unsubscribed: false,
  unsubscribedAt: null,
  notes: '',
};

describe('campaign', () => {
  it('findPolicy returns rule for sim', () => {
    const p = findPolicy(sim);
    expect(p).not.toBeNull();
    expect(p?.operator).toBe('همراه اول');
  });

  it('evaluatePolicy rejects when eligible exceeds cap', () => {
    const p = findPolicy(sim)!;
    const gate = evaluatePolicy(p, 2000);
    expect(gate.allowed).toBe(false);
    expect(gate.status).toBe('over_limit');
  });

  it('evaluatePolicy accepts when within cap and accounting usedToday', () => {
    const p = findPolicy(sim)!;
    const gate = evaluatePolicy(p, 10, undefined, 990);
    // 990 + 10 = 1000 <= 1000 allowed (if window? startAt undefined skips window check)
    expect(gate.allowed).toBe(true);
  });

  it('evaluatePolicy keeps campaigns inside 08:00-20:00 Tehran', () => {
    const p = findPolicy(sim)!;
    const tehran = (time: string) => new Date(`2026-12-21T${time}+03:30`);
    expect(evaluatePolicy(p, 10, tehran('23:00'), 0).status).toBe('outside_window');
    expect(evaluatePolicy(p, 10, tehran('03:00'), 0).status).toBe('outside_window');
    expect(evaluatePolicy(p, 10, tehran('08:00'), 0).allowed).toBe(true);
    expect(evaluatePolicy(p, 10, tehran('19:59'), 0).allowed).toBe(true);
    expect(evaluatePolicy(p, 10, tehran('20:00'), 0).status).toBe('outside_window');
  });

  it('buildAudience marks duplicates', () => {
    const campaign: Campaign = {
      id: 'cmp',
      title: 't',
      purpose: '',
      notes: '',
      simId: null,
      messageText: 'hi',
      audience: { contactIds: ['c1', 'c1'], groupIds: [], manualNumbers: [], fileNumbers: [], excludeUnsubscribed: true, requireConsent: true },
      schedule: { mode: 'once', startDate: '2026-01-01', startTime: '10:00', intervalMin: 2, repeatKind: 'daily', customDays: 1 },
      timezone: 'Asia/Tehran',
      status: 'draft',
      queueState: 'pending',
      step: 1,
      testConfirmed: false,
      approvedAt: null,
      startedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      stats: { total: 0, eligible: 0, sent: 0, delivered: 0, failed: 0 },
      events: [],
    };
    const analysis = buildAudience(campaign, [contact]);
    expect(analysis.duplicates.length).toBe(1);
    expect(analysis.eligible.length).toBe(1);
  });
});