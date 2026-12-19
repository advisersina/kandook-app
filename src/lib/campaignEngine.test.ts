import { describe, expect, it } from 'vitest';
import {
  applyPartDelivered,
  applyPartSent,
  buildRecipientPlan,
  canSubmitNow,
  deliveryStateFromParts,
  evaluateQuota,
  hasPartialSend,
  makeParts,
  nextQueuedRecipient,
  queueSummary,
  reconcileInterrupted,
  resizeAttemptParts,
  simQuotaParts,
  submissionStateFromParts,
} from './campaignEngine';
import { findPolicy } from './campaign';
import { OPERATOR_RULES } from './operatorRules';
import type { Campaign, CampaignRecipient, SendAttempt, Sim } from './types';

const campaign = (overrides: Partial<Campaign> = {}): Campaign => ({
  id: 'cmp_test',
  title: 'تست',
  purpose: '',
  notes: '',
  simId: 'sim_1',
  messageText: 'سلام {نام} عزیز، این یک پیام تست است.',
  audience: {
    contactIds: [],
    groupIds: [],
    manualNumbers: [],
    fileNumbers: [],
    excludeUnsubscribed: true,
    requireConsent: true,
    rangeStart: null,
    rangeEnd: null,
  },
  schedule: { mode: 'once', startDate: '2026-01-01', startTime: '10:00', intervalMin: 2, repeatKind: 'daily', customDays: 1 },
  timezone: 'Asia/Tehran',
  status: 'running',
  queueState: 'running',
  step: 8,
  testConfirmed: true,
  approvedAt: new Date().toISOString(),
  startedAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  stats: { total: 0, eligible: 0, sent: 0, delivered: 0, failed: 0 },
  events: [],
  ...overrides,
});

const sim = (): Sim => ({
  id: 'sim_1',
  slot: 1,
  operator: 'همراه اول',
  lineType: 'دائمی',
  label: 'تست',
  connection: 'active',
  selected: true,
  lastStatus: '',
  lastStatusAt: new Date().toISOString(),
  campaignId: null,
  check: { level: 'device', detectedAt: null, deviceId: null, subscriptionId: 1 },
  simulated: false,
});

describe('campaign engine', () => {
  it('selects rows 1050-1500 from 10,000 rows and preserves original row numbers', () => {
    const c = campaign({
      audience: {
        ...campaign().audience,
        fileNumbers: Array.from({ length: 10000 }, (_, i) => ({
          phone: `0912${String(1000000 + i)}`,
          source: 'xlsx' as const,
          rowNumber: i + 1,
        })),
        rangeStart: 1050,
        rangeEnd: 1500,
      },
    });
    const plan = buildRecipientPlan(c, []);
    expect(plan).toHaveLength(451);
    expect(plan[0].rowNumber).toBe(1050);
    expect(plan[plan.length - 1].rowNumber).toBe(1500);
    expect(new Set(plan.map((r) => r.id)).size).toBe(451);
  });

  it('creates one deterministic recipient per normalized phone and is idempotent', () => {
    const c = campaign({
      audience: {
        ...campaign().audience,
        manualNumbers: ['09120000101', '+989120000101', '9120000101'],
        requireConsent: false,
      },
    });
    const first = buildRecipientPlan(c, []);
    expect(first).toHaveLength(1);
    expect(first[0].id).toBe('rcp:cmp_test:09120000101');
    const second = buildRecipientPlan(c, [], [], first);
    expect(second).toHaveLength(0);
    expect(first[0].queueState).toBe('QUEUED');
  });

  it('blocks suppressed numbers and contacts without promotional consent', () => {
    const c = campaign({
      audience: {
        ...campaign().audience,
        contactIds: ['c1', 'c2'],
        manualNumbers: ['09120000103'],
      },
    });
    const contacts = [
      {
        id: 'c1', firstName: 'الف', lastName: '', phone: '09120000101', city: '', business: '', groupId: null,
        createdAt: '', source: 'manual' as const, consent: 'granted' as const, consentDate: null, unsubscribed: false,
        unsubscribedAt: null, notes: '',
      },
      {
        id: 'c2', firstName: 'ب', lastName: '', phone: '09120000102', city: '', business: '', groupId: null,
        createdAt: '', source: 'manual' as const, consent: 'pending' as const, consentDate: null, unsubscribed: false,
        unsubscribedAt: null, notes: '',
      },
    ];
    const suppressions = [
      { id: 'sup1', phoneNormalized: '09120000101', reason: 'opt out', source: 'manual' as const, sourceCampaignId: null, createdAt: '' },
    ];
    const plan = buildRecipientPlan(c, contacts, suppressions);
    const byPhone = new Map(plan.map((r) => [r.phoneNormalized, r]));
    expect(byPhone.get('09120000101')?.eligibility).toBe('SUPPRESSED');
    expect(byPhone.get('09120000102')?.eligibility).toBe('CONSENT_REQUIRED');
    // Manual/file numbers without a contact record have no recorded consent.
    expect(byPhone.get('09120000103')?.eligibility).toBe('CONSENT_REQUIRED');
  });

  it('blocks a manual number with no contact when consent is required', () => {
    const c = campaign({
      audience: { ...campaign().audience, manualNumbers: ['09120000103'] },
    });
    const recipient = buildRecipientPlan(c, [])[0];
    expect(canSubmitNow({ campaign: c, recipient, contacts: [], suppressions: [] }).ok).toBe(false);
    const permissive = campaign({
      audience: { ...campaign().audience, manualNumbers: ['09120000103'], requireConsent: false },
    });
    const allowedRecipient = buildRecipientPlan(permissive, [])[0];
    expect(allowedRecipient.eligibility).toBe('VALID');
  });

  it('does not treat a partial multipart send as fully failed or retryable', () => {
    let parts = makeParts(2);
    parts = applyPartSent(parts, 0, 2, true);
    parts = applyPartSent(parts, 1, 2, false, 'RESULT_ERROR_GENERIC_FAILURE');
    expect(hasPartialSend(parts)).toBe(true);
    expect(submissionStateFromParts(parts)).toBe('SUBMISSION_UNKNOWN');
    parts = applyPartSent(parts, 1, 2, false, 'RESULT_ERROR_GENERIC_FAILURE');
    expect(submissionStateFromParts(parts)).toBe('SUBMISSION_UNKNOWN');
  });

  it('extends parts from native totalParts instead of clamping late part indexes', () => {
    const estimated = makeParts(1);
    const afterSecond = applyPartSent(estimated, 1, 2, true);
    expect(afterSecond).toHaveLength(2);
    expect(afterSecond[1].sentState).toBe('SENT');
    expect(afterSecond[0].sentState).toBe('PENDING');
    const delivered = applyPartDelivered(afterSecond, 1, 2, true);
    expect(delivered[1].deliveryState).toBe('DELIVERED');
    expect(resizeAttemptParts(delivered, 3)).toHaveLength(3);
  });

  it('never treats SENT as DELIVERED and separates delivery states per part', () => {
    const parts = makeParts(2);
    expect(parts).toHaveLength(2);
    expect(deliveryStateFromParts(parts)).toBe('PENDING');
    parts[0].deliveryState = 'DELIVERED';
    parts[1].deliveryState = 'UNDELIVERABLE';
    expect(deliveryStateFromParts(parts)).toBe('PARTIAL_DELIVERY');
    parts[1].deliveryState = 'DELIVERED';
    expect(deliveryStateFromParts(parts)).toBe('DELIVERED');
  });

  it('marks interrupted DISPATCHING recipients as SUBMISSION_UNKNOWN and does not requeue them', () => {
    const c = campaign();
    const recipient: CampaignRecipient = {
      id: 'rcp:cmp_test:09120000101',
      campaignId: c.id,
      sequence: 0,
      rowNumber: 1,
      phoneOriginal: '09120000101',
      phoneNormalized: '09120000101',
      name: '',
      contactId: null,
      source: 'file',
      eligibility: 'VALID',
      eligibilityReason: '',
      queueState: 'DISPATCHING',
      submissionState: 'NOT_SUBMITTED',
      deliveryState: 'NOT_REQUESTED',
      currentAttemptId: 'att_1',
      attemptCount: 1,
      simId: 'sim_1',
      carrier: null,
      lastError: null,
      createdAt: '',
      updatedAt: '',
      finishedAt: null,
    };
    const attempt: SendAttempt = {
      id: 'att_1', recipientId: recipient.id, campaignId: c.id, attemptNumber: 1, simId: 'sim_1', simSlot: 1,
      carrier: null, subscriptionId: 1, text: 'x', segments: 1, parts: makeParts(1), startedAt: '',
      finishedAt: null, submissionState: 'NOT_SUBMITTED', deliveryState: 'NOT_REQUESTED', errorCode: null, errorMessage: null,
    };
    const result = reconcileInterrupted([recipient], [attempt], [c]);
    expect(result.recipients[0].submissionState).toBe('SUBMISSION_UNKNOWN');
    expect(result.recipients[0].queueState).toBe('FINISHED');
    expect(result.archiveEvents[0].type).toBe('DELIVERY_UNKNOWN');
    expect(nextQueuedRecipient(result.recipients, c.id)).toBeNull();
    expect(result.attempts[0].submissionState).toBe('SUBMISSION_UNKNOWN');
  });

  it('keeps already delivered parts when native reports a larger actual part count', () => {
    let parts = makeParts(1);
    parts = applyPartSent(parts, 0, 1, true);
    parts = applyPartDelivered(parts, 0, 1, true);
    const resized = resizeAttemptParts(parts, 2);
    expect(resized).toHaveLength(2);
    expect(resized[0].deliveryState).toBe('DELIVERED');
    expect(resized[1].sentState).toBe('PENDING');
  });

  it('uses configured SMS part quota and pauses before exceeding it', () => {
    const s = sim();
    s.dailyQuotaParts = 10;
    const policy = findPolicy(s);
    expect(simQuotaParts(s)).toBe(10);
    expect(evaluateQuota({ sim: s, policy, usedParts: 8, nextSegments: 1, queuedRecipients: 1 }).allowed).toBe(true);
    expect(evaluateQuota({ sim: s, policy, usedParts: 9, nextSegments: 2, queuedRecipients: 1 }).allowed).toBe(false);
    const defaultSim = sim();
    expect(simQuotaParts(defaultSim)).toBe(1000);
    expect(OPERATOR_RULES.length).toBeGreaterThan(0);
  });

  it('queue summary counts finished, sent, failed and unknown independently', () => {
    const c = campaign();
    const base: CampaignRecipient = {
      id: 'r1', campaignId: c.id, sequence: 0, rowNumber: 1, phoneOriginal: '09120000101', phoneNormalized: '09120000101',
      name: '', contactId: null, source: 'file', eligibility: 'VALID', eligibilityReason: '', queueState: 'FINISHED',
      submissionState: 'SENT', deliveryState: 'DELIVERED', currentAttemptId: null, attemptCount: 1, simId: 'sim_1',
      carrier: null, lastError: null, createdAt: '', updatedAt: '', finishedAt: null,
    };
    const summary = queueSummary(
      [
        base,
        { ...base, id: 'r2', submissionState: 'SEND_FAILED', deliveryState: 'NOT_REQUESTED' },
        { ...base, id: 'r3', submissionState: 'SUBMISSION_UNKNOWN', deliveryState: 'PENDING' },
        { ...base, id: 'r4', queueState: 'QUEUED', submissionState: 'NOT_SUBMITTED', deliveryState: 'NOT_REQUESTED' },
      ],
      c.id,
    );
    expect(summary.sent).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.unknown).toBe(1);
    expect(summary.delivered).toBe(1);
    expect(summary.queued).toBe(1);
  });
});
