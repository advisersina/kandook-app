import { describe, expect, it } from 'vitest';
import { autoOccasionRows, makeOccasionSendRecord } from './autoOccasions';
import { buildOccasionPlan } from './occasions';
import { OPERATOR_RULES } from './operatorRules';
import { addDaysKey, dateToJalaali, dayKey } from './jalali';
import { isoNow } from './format';
import type { Contact, Occasion, Sim } from './types';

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
  lastStatusAt: '2026-12-17T00:00:00.000Z',
  campaignId: null,
  check: { level: 'device', detectedAt: null, deviceId: null, subscriptionId: 1 },
  simulated: true,
};

const NOW = new Date(2026, 11, 17, 10, 0, 0);
const todayJalali = dateToJalaali(NOW);

const contact = (patch: Partial<Contact> = {}): Contact => ({
  id: 'c1',
  firstName: 'سارا',
  lastName: 'احمدی',
  phone: '09120000101',
  city: 'تهران',
  business: 'کسب',
  groupId: null,
  createdAt: isoNow(),
  source: 'manual',
  consent: 'granted',
  consentDate: isoNow(),
  unsubscribed: false,
  unsubscribedAt: null,
  notes: '',
  ...patch,
});

const occasion = (patch: Partial<Occasion> = {}): Occasion => ({
  id: 'o1',
  kind: 'birthday',
  contactId: 'c1',
  phone: '09120000101',
  name: 'سارا احمدی',
  dueKind: null,
  title: 'تولد',
  amount: '',
  jalali: { year: null, month: todayJalali.jm, day: todayJalali.jd },
  offsets: [0],
  template: 'سلام {نام}',
  discount: null,
  active: true,
  createdAt: isoNow(),
  ...patch,
});

const planFor = ({
  occasions = [occasion()],
  contacts = [contact()],
  now = NOW,
  autoOnly = false,
  rule = policy,
}: {
  occasions?: Occasion[];
  contacts?: Contact[];
  now?: Date;
  autoOnly?: boolean;
  rule?: typeof policy;
} = {}) =>
  buildOccasionPlan({ occasions, contacts, sends: [], sim, policy: rule, days: 14, now, autoOnly });

describe('automatic occasion sending', () => {
  it('selects only today’s ready rows within the 14-day plan', () => {
    const plan = planFor();
    expect(plan.rows).toHaveLength(1);
    expect(plan.rows[0].status).toBe('ready');
    expect(plan.rows[0].autoDisabled).toBe(false);
    const ready = autoOccasionRows(plan, [], NOW);
    expect(ready).toHaveLength(1);
    expect(ready[0].contactId).toBe('c1');

    const future = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 5, 10, 0, 0);
    const futureJalali = dateToJalaali(future);
    const futurePlan = planFor({
      occasions: [occasion({ id: 'o2', jalali: { year: null, month: futureJalali.jm, day: futureJalali.jd } })],
    });
    expect(futurePlan.rows[0].runDate).toBe(addDaysKey(dayKey(NOW), 5));
    expect(autoOccasionRows(futurePlan, [], NOW)).toHaveLength(0);
  });

  it('skips contacts that turned automatic occasions off', () => {
    const plan = planFor({ contacts: [contact({ occasionAutoOptOut: true })] });
    expect(plan.rows[0].autoDisabled).toBe(true);
    expect(plan.rows[0].status).toBe('ready');
    expect(autoOccasionRows(plan, [], NOW)).toHaveLength(0);
  });

  it('never repeats a row that already has a send record', () => {
    const plan = planFor();
    const row = plan.rows[0];
    const blocked = makeOccasionSendRecord(row, sim.id, 'blocked', NOW.toISOString());
    expect(blocked).toMatchObject({
      key: row.key,
      occasionId: row.occasionId,
      kind: row.kind,
      phone: row.phone,
      name: row.name,
      eventDate: row.eventDate,
      runDate: row.runDate,
      offset: row.offset,
      status: 'blocked',
      messageText: row.messageText,
      simId: sim.id,
    });
    expect(autoOccasionRows(plan, [blocked], NOW)).toHaveLength(0);
    const sent = makeOccasionSendRecord(row, sim.id, 'sent', NOW.toISOString());
    expect(autoOccasionRows(plan, [sent], NOW)).toHaveLength(0);
  });

  it('skips contacts without consent and unsubscribed contacts, and allows personal occasions at night', () => {
    for (const patch of [
      { consent: 'pending' as const },
      { consent: 'denied' as const },
      { unsubscribed: true },
    ]) {
      const plan = planFor({ contacts: [contact(patch)] });
      expect(plan.rows[0].status).toBe('missed');
      expect(autoOccasionRows(plan, [], NOW)).toHaveLength(0);
    }

    const lateNight = new Date(2026, 11, 17, 22, 0, 0);
    const plan = planFor({ now: lateNight });
    expect(plan.rows[0].status).toBe('ready');
    expect(autoOccasionRows(plan, [], lateNight)).toHaveLength(1);
  });

  it('does not let opted-out rows use daily capacity for automatic sending', () => {
    const tightPolicy = policy ? { ...policy, dailyLimit: 1 } : null;
    const optedOutContact = contact({ id: 'c1', occasionAutoOptOut: true });
    const eligibleContact = contact({ id: 'c2', firstName: 'رضا', phone: '09120000102' });
    const optedOutDue = occasion({
      id: 'o_due',
      kind: 'due',
      contactId: 'c1',
      dueKind: 'cheque',
      title: 'چک',
      jalali: { year: todayJalali.jy, month: todayJalali.jm, day: todayJalali.jd },
    });
    const eligibleBirthday = occasion({
      id: 'o_bday',
      contactId: 'c2',
      phone: '09120000102',
      name: 'رضا محمدی',
    });
    const args = {
      occasions: [optedOutDue, eligibleBirthday],
      contacts: [optedOutContact, eligibleContact],
      rule: tightPolicy,
    };

    const manualPlan = planFor(args);
    expect(manualPlan.rows.find((row) => row.contactId === 'c1')?.status).toBe('ready');
    expect(manualPlan.rows.find((row) => row.contactId === 'c2')?.status).toBe('blocked');

    const autoPlan = planFor({ ...args, autoOnly: true });
    const ready = autoOccasionRows(autoPlan, [], NOW);
    expect(ready).toHaveLength(1);
    expect(ready[0].contactId).toBe('c2');
    expect(ready[0].status).toBe('ready');
  });
});
