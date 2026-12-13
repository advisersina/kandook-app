import { describe, it, expect } from 'vitest';
import { buildOccasionPlan } from './occasions';
import { OPERATOR_RULES } from './operatorRules';
import type { Contact, Occasion, OccasionSend, Sim } from './types';

const policy = OPERATOR_RULES.find((p) => p.operator === 'همراه اول' && p.lineType === 'دائمی') ?? null;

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

const occasion: Occasion = {
  id: 'o1',
  kind: 'birthday',
  contactId: 'c1',
  phone: '09120000101',
  name: 'سارا احمدی',
  dueKind: null,
  title: 'تولد',
  amount: '',
  jalali: { year: null, month: 1, day: 1 },
  offsets: [0],
  template: 'سلام {نام}',
  discount: null,
  active: true,
  createdAt: new Date().toISOString(),
};

describe('occasions', () => {
  it('returns a plan with cap from policy', () => {
    const plan = buildOccasionPlan({
      occasions: [occasion],
      contacts: [contact],
      sends: [],
      sim,
      policy,
      days: 14,
    });
    expect(plan.cap).toBe(1000);
    expect(plan.policyTitle).toContain('همراه اول');
  });

  it('marks a send as duplicate when key already sent', () => {
    const key = `${occasion.id}|${Object.keys({})[0] ?? ''}|0`;
    // build a send record with matching key by running plan first to get eventDate
    const plan0 = buildOccasionPlan({ occasions: [occasion], contacts: [contact], sends: [], sim, policy, days: 14 });
    const first = plan0.rows[0];
    if (!first) return;
    const send: OccasionSend = {
      id: 's1',
      key: first.key,
      occasionId: occasion.id,
      kind: 'birthday',
      phone: contact.phone,
      name: contact.firstName,
      eventDate: first.eventDate,
      runDate: first.runDate,
      offset: first.offset,
      status: 'sent',
      lateDays: 0,
      discountCode: null,
      messageText: 'hi',
      simId: sim.id,
      at: new Date().toISOString(),
    };
    const plan1 = buildOccasionPlan({ occasions: [occasion], contacts: [contact], sends: [send], sim, policy, days: 14 });
    expect(plan1.rows.find((r) => r.key === first.key)).toBeUndefined();
  });
});