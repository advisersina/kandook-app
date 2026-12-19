import { describe, expect, it } from 'vitest';
import type { AppSettings, Contact, SendJob, SendJobAttempt, SendSchedule, Sim, SuppressionEntry } from './types';
import {
  MISSED_GRACE_MS,
  advanceOccurrence,
  applyAttemptUpdate,
  canProcessPlusQueue,
  cancelSendJob,
  cancelSendSchedule,
  createSendJob,
  createSendJobAttempt,
  createSendSchedule,
  expandScheduleJobs,
  evaluateJobEligibility,
  evaluateJobQuota,
  makeSendAttemptId,
  makeSendJobId,
  mergeSendJobAttemptStatus,
  mergeSendJobStatus,
  nextRunnableJob,
  plusEntitlement,
  reconcileSendJobs,
  requeueSendJob,
} from './sendQueue';

const NOW = new Date('2026-12-17T10:00:00.000Z');

function makeSettings(patch: Partial<AppSettings> = {}): AppSettings {
  return {
    id: 'app',
    ownerName: '',
    timezone: 'Asia/Tehran',
    defaultSimId: null,
    signature: '',
    createdAt: '',
    lastBackupAt: null,
    appMode: 'makdan',
    ...patch,
  };
}

function makeContact(patch: Partial<Contact> = {}): Contact {
  return {
    id: 'ct1',
    firstName: 'سارا',
    lastName: 'احمدی',
    phone: '09121234567',
    city: '',
    business: '',
    groupId: null,
    createdAt: '',
    source: 'manual',
    consent: 'granted',
    consentDate: null,
    unsubscribed: false,
    unsubscribedAt: null,
    notes: '',
    ...patch,
  };
}

function makeSim(patch: Partial<Sim> = {}): Sim {
  return {
    id: 'sim_1',
    slot: 1,
    operator: 'همراه اول',
    lineType: 'دائمی',
    label: 'سیم اصلی',
    connection: 'active',
    selected: true,
    lastStatus: '',
    lastStatusAt: '',
    campaignId: null,
    check: { level: 'device', detectedAt: null, deviceId: null, subscriptionId: 1 },
    simulated: false,
    dailyQuotaParts: 10,
    ...patch,
  };
}

function makeJob(patch: Parameters<typeof createSendJob>[0] extends infer T ? Partial<T> : never = {}): SendJob {
  const job = createSendJob({
    occurrenceKey: 'once:1',
    kind: 'manual',
    phone: '09121234567',
    text: 'سلام',
    dueAt: new Date(NOW.getTime() + 60_000),
    now: NOW,
    ...patch,
  });
  if (!job) throw new Error('test setup failed');
  return job;
}

function makeAttempt(job: SendJob): SendJobAttempt {
  return createSendJobAttempt({ job, attemptNumber: 1, sim: makeSim(), now: NOW });
}

describe('sendQueue ids', () => {
  it('uses a deterministic id per occurrence and recipient', () => {
    const a = makeSendJobId('sched:1:2026-12-18', '09121234567');
    const b = makeSendJobId('sched:1:2026-12-18', '09121234567');
    const otherOccurrence = makeSendJobId('sched:1:2026-12-19', '09121234567');
    const otherPhone = makeSendJobId('sched:1:2026-12-18', '09120000000');
    expect(a).toBe(b);
    expect(a).not.toBe(otherOccurrence);
    expect(a).not.toBe(otherPhone);
  });

  it('makes a new deterministic attempt id per attempt number', () => {
    const job = makeJob();
    expect(makeSendAttemptId(job.id, 1)).not.toBe(makeSendAttemptId(job.id, 2));
    expect(makeSendAttemptId(job.id, 1)).toBe(job.id ? `sja:${job.id}:1` : '');
  });
});

describe('createSendJob', () => {
  it('rejects invalid phone, occurrence and due date', () => {
    expect(createSendJob({ occurrenceKey: 'k', kind: 'manual', phone: '123', text: 'x', dueAt: NOW })).toBeNull();
    expect(createSendJob({ occurrenceKey: '  ', kind: 'manual', phone: '09121234567', text: 'x', dueAt: NOW })).toBeNull();
    expect(createSendJob({ occurrenceKey: 'k', kind: 'manual', phone: '09121234567', text: 'x', dueAt: 'not-a-date' })).toBeNull();
  });

  it('normalizes the phone and sets status from due time', () => {
    const future = makeJob({ phone: '+98 912 123 4567' });
    expect(future.phone).toBe('09121234567');
    expect(future.status).toBe('pending');

    const dueNow = makeJob({ occurrenceKey: 'due', dueAt: new Date(NOW.getTime() - 5_000) });
    expect(dueNow.status).toBe('queued');
    expect(dueNow.requiresConfirmation).toBe(false);

    const missed = makeJob({
      occurrenceKey: 'old',
      dueAt: new Date(NOW.getTime() - MISSED_GRACE_MS - 1),
    });
    expect(missed.status).toBe('missed');
    expect(missed.requiresConfirmation).toBe(true);
    expect(missed.finishedAt).not.toBeNull();
  });

  it('returns the same deterministic id for the same recipient and occurrence', () => {
    const first = makeJob({ occurrenceKey: 'occasion:o1:2026-12-18' });
    const second = makeJob({ occurrenceKey: 'occasion:o1:2026-12-18', phone: '09121234567' });
    expect(first.id).toBe(second.id);
    expect(first.idempotencyKey).toBe(first.id);
  });
});

describe('createSendJobAttempt', () => {
  it('creates a queued attempt with deterministic id and segments', () => {
    const job = makeJob({ occurrenceKey: 'seg', text: 'سلام دنیا' });
    const attempt = createSendJobAttempt({
      job,
      attemptNumber: 2,
      sim: makeSim(),
      now: NOW,
    });
    expect(attempt.id).toBe(`sja:${job.id}:2`);
    expect(attempt.status).toBe('queued');
    expect(attempt.segments).toBeGreaterThanOrEqual(1);
    expect(attempt.subscriptionId).toBe(1);
    expect(attempt.finishedAt).toBeNull();
  });
});

describe('status merging', () => {
  it('never downgrades terminal job statuses', () => {
    expect(mergeSendJobStatus('queued', 'submitted')).toBe('submitted');
    expect(mergeSendJobStatus('submitted', 'delivered')).toBe('delivered');
    expect(mergeSendJobStatus('delivered', 'submitted')).toBe('delivered');
    expect(mergeSendJobStatus('failed', 'submitted')).toBe('failed');
    expect(mergeSendJobStatus('failed', 'delivered')).toBe('failed');
    expect(mergeSendJobStatus('missed', 'submitted')).toBe('missed');
    expect(mergeSendJobStatus('blocked', 'queued')).toBe('blocked');
    expect(mergeSendJobStatus('queued', 'unknown')).toBe('unknown');
    expect(mergeSendJobStatus('submitted', 'failed')).toBe('failed');
  });

  it('keeps attempt statuses monotonic', () => {
    expect(mergeSendJobAttemptStatus('queued', 'submitted')).toBe('submitted');
    expect(mergeSendJobAttemptStatus('submitted', 'delivered')).toBe('delivered');
    expect(mergeSendJobAttemptStatus('delivered', 'failed')).toBe('delivered');
    expect(mergeSendJobAttemptStatus('failed', 'submitted')).toBe('failed');
    expect(mergeSendJobAttemptStatus('submitted', 'submitted')).toBe('submitted');
  });
});

describe('applyAttemptUpdate', () => {
  const setup = () => {
    const job = makeJob({ occurrenceKey: 'update' });
    const attempt = makeAttempt(job);
    const dispatching = { ...job, status: 'queued' as const, currentAttemptId: attempt.id, attemptCount: 1 };
    return { job: dispatching, attempt };
  };

  it('records acceptance with segment count and a finished attempt', () => {
    const { job, attempt } = setup();
    const at = '2026-12-17T10:00:05.000Z';
    const result = applyAttemptUpdate([job], [attempt], {
      attemptId: attempt.id,
      incoming: 'submitted',
      at,
      segments: 2,
      finishOnSubmit: true,
    });
    expect(result.attemptStatus).toBe('submitted');
    expect(result.changedAttempt).toMatchObject({ status: 'submitted', segments: 2, finishedAt: at });
    expect(result.changedJob).toMatchObject({ status: 'submitted', currentAttemptId: null });
    expect(result.changedJob?.finishedAt).toBeNull();
    expect(result.jobs[0]).toBe(result.changedJob);
    expect(result.attempts[0]).toBe(result.changedAttempt);
  });

  it('moves to delivered when the native delivery callback arrives', () => {
    const { job, attempt } = setup();
    const submitted = applyAttemptUpdate([job], [attempt], {
      attemptId: attempt.id,
      incoming: 'submitted',
      at: '2026-12-17T10:00:05.000Z',
      finishOnSubmit: true,
    });
    const at = '2026-12-17T10:00:09.000Z';
    const delivered = applyAttemptUpdate(submitted.jobs, submitted.attempts, {
      attemptId: attempt.id,
      incoming: 'delivered',
      at,
    });
    expect(delivered.changedAttempt).toMatchObject({ status: 'delivered', finishedAt: '2026-12-17T10:00:05.000Z' });
    expect(delivered.changedJob).toMatchObject({ status: 'delivered', currentAttemptId: null, finishedAt: at });
  });

  it('records failure code and message on the attempt and job', () => {
    const { job, attempt } = setup();
    const at = '2026-12-17T10:00:06.000Z';
    const result = applyAttemptUpdate([job], [attempt], {
      attemptId: attempt.id,
      incoming: 'failed',
      at,
      errorCode: 'PERMISSION_DENIED',
      errorMessage: 'اجازه ارسال پیامک داده نشده است.',
    });
    expect(result.changedAttempt).toMatchObject({
      status: 'failed',
      errorCode: 'PERMISSION_DENIED',
      errorMessage: 'اجازه ارسال پیامک داده نشده است.',
      finishedAt: at,
    });
    expect(result.changedJob).toMatchObject({
      status: 'failed',
      currentAttemptId: null,
      lastError: 'اجازه ارسال پیامک داده نشده است.',
      finishedAt: at,
    });
  });

  it('does not downgrade a delivered attempt or job on a late failure', () => {
    const { job, attempt } = setup();
    const deliveredAttempt: SendJobAttempt = {
      ...attempt,
      status: 'delivered',
      finishedAt: '2026-12-17T10:00:09.000Z',
    };
    const deliveredJob: SendJob = {
      ...job,
      status: 'delivered',
      currentAttemptId: null,
      finishedAt: '2026-12-17T10:00:09.000Z',
    };
    const result = applyAttemptUpdate([deliveredJob], [deliveredAttempt], {
      attemptId: attempt.id,
      incoming: 'failed',
      at: '2026-12-17T10:00:10.000Z',
      errorMessage: 'خطای دیرهنگام',
    });
    expect(result.attemptStatus).toBe('delivered');
    expect(result.changedAttempt).toBeNull();
    expect(result.changedJob).toBeNull();
    expect(result.jobs[0]).toBe(deliveredJob);
  });

  it('ignores an unknown attempt id', () => {
    const { job, attempt } = setup();
    const result = applyAttemptUpdate([job], [attempt], {
      attemptId: 'sja:missing:1',
      incoming: 'delivered',
      at: NOW.toISOString(),
    });
    expect(result.changedAttempt).toBeNull();
    expect(result.changedJob).toBeNull();
    expect(result.jobs[0]).toBe(job);
  });
});

describe('send schedules and recurrence', () => {
  const build = (patch: Partial<Parameters<typeof createSendSchedule>[0]> = {}) => {
    const result = createSendSchedule({
      id: 'sch_test',
      recurrence: 'daily',
      phone: '09121234567',
      contactId: 'ct1',
      text: 'یادآوری روزانه',
      simId: 'sim_1',
      startAt: new Date(NOW.getTime() + 60 * 60 * 1000),
      now: NOW,
      ...patch,
    });
    if (!result) throw new Error('schedule setup failed');
    return result;
  };

  it('validates input and clears the end date for a one-time schedule', () => {
    expect(createSendSchedule({ recurrence: 'once', phone: '123', text: 'x', startAt: NOW })).toBeNull();
    expect(createSendSchedule({ recurrence: 'once', phone: '09121234567', text: '  ', startAt: NOW })).toBeNull();
    expect(
      createSendSchedule({ recurrence: 'daily', phone: '09121234567', text: 'x', startAt: 'bad', now: NOW }),
    ).toBeNull();
    expect(
      createSendSchedule({
        recurrence: 'daily',
        phone: '09121234567',
        text: 'x',
        startAt: new Date(NOW.getTime() + 86_400_000),
        endDate: '2020-01-01',
        now: NOW,
      }),
    ).toBeNull();

    const once = build({
      recurrence: 'once',
      startAt: new Date(NOW.getTime() + 60_000),
      endDate: '2027-01-01',
    });
    expect(once.schedule.recurrence).toBe('once');
    expect(once.schedule.endDate).toBeNull();
    expect(once.job.kind).toBe('scheduled');
    expect(once.job.status).toBe('pending');
    expect(once.job.sourceId).toBe(once.schedule.id);
    expect(once.job.id).toBe(`sj:schedule:${once.schedule.id}:${once.job.dueAt}:09121234567`);
  });

  it('creates a recurring schedule with its first pending job', () => {
    const { schedule, job } = build({ recurrence: 'weekly', endDate: '2027-01-20' });
    expect(schedule.recurrence).toBe('weekly');
    expect(schedule.endDate).toBe('2027-01-20');
    expect(schedule.cancelledAt).toBeNull();
    expect(job.kind).toBe('recurring');
    expect(job.status).toBe('pending');
  });

  it('advances calendar occurrences and preserves time of day', () => {
    const start = new Date(2026, 0, 31, 9, 30, 0, 0);
    expect(advanceOccurrence(start, 'daily').getMonth()).toBe(1);
    expect(advanceOccurrence(start, 'daily').getDate()).toBe(1);
    expect(advanceOccurrence(start, 'daily').getHours()).toBe(9);
    expect(advanceOccurrence(start, 'weekly').getDate()).toBe(7);
    const feb = advanceOccurrence(start, 'monthly');
    expect([feb.getFullYear(), feb.getMonth(), feb.getDate(), feb.getHours(), feb.getMinutes()]).toEqual([
      2026, 1, 28, 9, 30,
    ]);
    const leap = advanceOccurrence(new Date(2024, 0, 31, 9, 0), 'monthly');
    expect([leap.getMonth(), leap.getDate()]).toEqual([1, 29]);
    const yearly = advanceOccurrence(new Date(2024, 1, 29, 9, 0), 'yearly');
    expect([yearly.getFullYear(), yearly.getMonth(), yearly.getDate()]).toEqual([2025, 1, 28]);
  });

  it('does not create a new occurrence while the current one is still open', () => {
    const { schedule, job } = build({ recurrence: 'daily' });
    const result = expandScheduleJobs({ schedules: [schedule], jobs: [job], now: NOW });
    expect(result.changedJobs).toHaveLength(0);
    expect(result.jobs).toHaveLength(1);
  });

  it('creates only the next future occurrence after the previous one ends', () => {
    const { schedule, job } = build({ recurrence: 'daily' });
    const finished: SendJob = {
      ...job,
      dueAt: new Date(NOW.getTime() - 10 * 86_400_000).toISOString(),
      status: 'delivered',
      finishedAt: NOW.toISOString(),
    };
    const result = expandScheduleJobs({ schedules: [schedule], jobs: [finished], now: NOW });
    expect(result.changedJobs).toHaveLength(1);
    const next = result.changedJobs[0];
    expect(next.status).toBe('pending');
    expect(new Date(next.dueAt).getTime()).toBeGreaterThan(NOW.getTime());
    expect(next.kind).toBe('recurring');
    expect(next.sourceId).toBe(schedule.id);

    const again = expandScheduleJobs({ schedules: [schedule], jobs: result.jobs, now: NOW });
    expect(again.changedJobs).toHaveLength(0);
  });

  it('stops at the end date and for cancelled schedules', () => {
    const { schedule, job } = build({
      recurrence: 'daily',
      endDate: '2026-12-17',
      startAt: new Date(NOW.getTime() + 60_000),
    });
    const finished: SendJob = {
      ...job,
      dueAt: '2026-12-16T10:00:00.000Z',
      status: 'delivered',
      finishedAt: NOW.toISOString(),
    };
    expect(expandScheduleJobs({ schedules: [schedule], jobs: [finished], now: NOW }).changedJobs).toHaveLength(0);

    const cancelled = cancelSendSchedule(schedule, NOW);
    expect(cancelled.cancelledAt).toBe(NOW.toISOString());
    expect(
      expandScheduleJobs({ schedules: [cancelled], jobs: [], now: NOW }).changedJobs,
    ).toHaveLength(0);
  });

  it('creates the first job when a schedule has no job yet', () => {
    const { schedule, job } = build();
    const result = expandScheduleJobs({ schedules: [schedule], jobs: [], now: NOW });
    expect(result.changedJobs).toHaveLength(1);
    expect(result.changedJobs[0].id).toBe(job.id);
  });

  it('stops expansion while entitlement is inactive and resumes with a future occurrence after renewal', () => {
    const { schedule, job } = build({
      recurrence: 'weekly',
      startAt: new Date(NOW.getTime() - 30_000),
    });
    const pendingDue = { ...job, dueAt: new Date(NOW.getTime() - 30_000).toISOString() };
    const expired = reconcileSendJobs({
      jobs: [pendingDue],
      attempts: [],
      schedules: [schedule],
      now: NOW,
      canProcess: false,
    });
    expect(expired.jobs).toHaveLength(1);
    expect(expired.jobs[0].status).toBe('missed');
    expect(expired.changedJobs).toHaveLength(1);

    const renewed = reconcileSendJobs({
      jobs: expired.jobs,
      attempts: [],
      schedules: [schedule],
      now: NOW,
      canProcess: true,
    });
    expect(renewed.jobs).toHaveLength(2);
    expect(renewed.jobs.some((j) => j.status === 'missed')).toBe(true);
    const next = renewed.jobs.find((j) => j.id !== expired.jobs[0].id);
    expect(next?.status).toBe('pending');
    expect(new Date(next?.dueAt ?? 0).getTime()).toBeGreaterThan(NOW.getTime());
    expect(renewed.changedJobs).toHaveLength(1);
  });

  it('ignores unknown recurrence-like records with cancelledAt set', () => {
    const schedule: SendSchedule = {
      ...build().schedule,
      cancelledAt: NOW.toISOString(),
    };
    expect(expandScheduleJobs({ schedules: [schedule], jobs: [], now: NOW }).jobs).toHaveLength(0);
  });
});

describe('plus entitlement', () => {
  it('allows everything in full Makdan mode', () => {
    expect(plusEntitlement(makeSettings({ appMode: 'makdan' }), NOW)).toBe('full');
    expect(canProcessPlusQueue(makeSettings({ appMode: 'makdan' }), NOW)).toBe(true);
  });

  it('needs an active or unexpired trial entitlement in Yarmak mode', () => {
    const inactive = makeSettings({ appMode: 'yarmak', plusStatus: 'inactive' });
    expect(plusEntitlement(inactive, NOW)).toBe('inactive');
    expect(canProcessPlusQueue(inactive, NOW)).toBe(false);

    const active = makeSettings({
      appMode: 'yarmak',
      plusStatus: 'active',
      plusExpiresAt: new Date(NOW.getTime() + 86_400_000).toISOString(),
    });
    expect(canProcessPlusQueue(active, NOW)).toBe(true);

    const trial = makeSettings({
      appMode: 'yarmak',
      plusStatus: 'trial',
      plusExpiresAt: new Date(NOW.getTime() + 86_400_000).toISOString(),
    });
    expect(plusEntitlement(trial, NOW)).toBe('trial');
  });

  it('treats an expired date as expired even if status says active', () => {
    const expired = makeSettings({
      appMode: 'yarmak',
      plusStatus: 'active',
      plusExpiresAt: new Date(NOW.getTime() - 1).toISOString(),
    });
    expect(plusEntitlement(expired, NOW)).toBe('expired');
    expect(canProcessPlusQueue(expired, NOW)).toBe(false);
  });
});

describe('eligibility and quota', () => {
  it('blocks invalid numbers, suppression list, opt-out and missing consent', () => {
    const suppression: SuppressionEntry = {
      id: 'sup1',
      phoneNormalized: '09121234567',
      reason: 'opt-out',
      source: 'contact',
      sourceCampaignId: null,
      createdAt: '',
    };
    expect(
      evaluateJobEligibility({ phone: '000', contacts: [], suppressions: [] }).ok,
    ).toBe(false);
    expect(
      evaluateJobEligibility({ phone: '09121234567', contacts: [], suppressions: [suppression] }).ok,
    ).toBe(false);
    const unsubscribed = makeContact({ unsubscribed: true });
    expect(
      evaluateJobEligibility({
        phone: '09121234567',
        contactId: 'ct1',
        contacts: [unsubscribed],
        suppressions: [],
      }).ok,
    ).toBe(false);
    const pending = makeContact({ consent: 'pending' });
    expect(
      evaluateJobEligibility({
        phone: '09121234567',
        contactId: 'ct1',
        contacts: [pending],
        suppressions: [],
      }).ok,
    ).toBe(false);
    expect(
      evaluateJobEligibility({
        phone: '09121234567',
        contactId: 'ct1',
        contacts: [pending],
        suppressions: [],
        requireConsent: false,
      }).ok,
    ).toBe(true);
    expect(
      evaluateJobEligibility({ phone: '09121234567', contacts: [], suppressions: [] }).ok,
    ).toBe(false);
    expect(
      evaluateJobEligibility({
        phone: '09121234567',
        contactId: 'ct1',
        contacts: [makeContact()],
        suppressions: [],
      }).ok,
    ).toBe(true);
  });

  it('blocks missing SIM, missing handle and over-quota sends', () => {
    const sim = makeSim();
    expect(evaluateJobQuota({ sim: null, usedParts: 0, segments: 1 }).ok).toBe(false);
    expect(
      evaluateJobQuota({
        sim: makeSim({ check: { level: 'declared', detectedAt: null, deviceId: null, subscriptionId: null } }),
        usedParts: 0,
        segments: 1,
      }).ok,
    ).toBe(false);
    expect(evaluateJobQuota({ sim, usedParts: 9, segments: 1 }).ok).toBe(true);
    expect(evaluateJobQuota({ sim, usedParts: 10, segments: 1 }).ok).toBe(false);
    expect(evaluateJobQuota({ sim, usedParts: 8, segments: 3 }).ok).toBe(false);
  });
});

describe('reconcileSendJobs', () => {
  it('marks an interrupted in-flight attempt as unknown and never queued again', () => {
    const queued = makeJob({ occurrenceKey: 'in-flight' });
    const attempt = makeAttempt(queued);
    const dispatching = { ...queued, status: 'queued' as const, currentAttemptId: attempt.id, attemptCount: 1 };
    const result = reconcileSendJobs({
      jobs: [dispatching],
      attempts: [attempt],
      now: NOW,
      canProcess: true,
    });
    expect(result.jobs[0].status).toBe('unknown');
    expect(result.jobs[0].currentAttemptId).toBeNull();
    expect(result.attempts[0].status).toBe('unknown');
    expect(result.attempts[0].errorCode).toBe('APP_INTERRUPTED');
    expect(result.changedJobs).toHaveLength(1);
    expect(result.changedAttempts).toHaveLength(1);
  });

  it('turns an overdue pending job into missed and a job in grace into queued', () => {
    const pendingOld = makeJob({
      occurrenceKey: 'old-pending',
      dueAt: new Date(NOW.getTime() - MISSED_GRACE_MS - 10_000),
    });
    const pendingGrace = makeJob({
      occurrenceKey: 'grace',
      dueAt: new Date(NOW.getTime() - 5_000),
    });
    const future = makeJob({
      occurrenceKey: 'future',
      dueAt: new Date(NOW.getTime() + 60_000),
    });
    const result = reconcileSendJobs({
      jobs: [pendingOld, pendingGrace, future],
      attempts: [],
      now: NOW,
      canProcess: true,
    });
    const byOccurrence = new Map(result.jobs.map((job) => [job.occurrenceKey, job]));
    expect(byOccurrence.get('old-pending')?.status).toBe('missed');
    expect(byOccurrence.get('old-pending')?.requiresConfirmation).toBe(true);
    expect(byOccurrence.get('grace')?.status).toBe('queued');
    expect(byOccurrence.get('future')?.status).toBe('pending');
  });

  it('stops processing and marks due jobs missed when entitlement is inactive', () => {
    const due = makeJob({ occurrenceKey: 'due', dueAt: new Date(NOW.getTime() - 1_000) });
    const future = makeJob({ occurrenceKey: 'future', dueAt: new Date(NOW.getTime() + 60_000) });
    const result = reconcileSendJobs({
      jobs: [due, future],
      attempts: [],
      now: NOW,
      canProcess: false,
    });
    const byOccurrence = new Map(result.jobs.map((job) => [job.occurrenceKey, job]));
    expect(byOccurrence.get('due')?.status).toBe('missed');
    expect(byOccurrence.get('due')?.requiresConfirmation).toBe(true);
    expect(byOccurrence.get('future')?.status).toBe('pending');
  });

  it('keeps terminal statuses untouched', () => {
    const delivered = { ...makeJob({ occurrenceKey: 'd' }), status: 'delivered' as const };
    const cancelled = { ...makeJob({ occurrenceKey: 'c' }), status: 'cancelled' as const };
    const result = reconcileSendJobs({
      jobs: [delivered, cancelled],
      attempts: [],
      now: NOW,
      canProcess: false,
    });
    expect(result.changedJobs).toHaveLength(0);
    expect(result.jobs.map((j) => j.status)).toEqual(['delivered', 'cancelled']);
  });
});

describe('queue selection and manual actions', () => {
  it('selects the oldest runnable queued job and skips in-flight jobs', () => {
    const older = { ...makeJob({ occurrenceKey: 'older' }), status: 'queued' as const, dueAt: '2026-12-17T09:00:00.000Z' };
    const newer = { ...makeJob({ occurrenceKey: 'newer' }), status: 'queued' as const, dueAt: '2026-12-17T09:30:00.000Z' };
    const inFlight = {
      ...makeJob({ occurrenceKey: 'in-flight' }),
      status: 'queued' as const,
      dueAt: '2026-12-17T08:00:00.000Z',
      currentAttemptId: 'sja:x:1',
    };
    expect(nextRunnableJob([inFlight, newer, older])?.id).toBe(older.id);
  });

  it('requeues missed jobs only through explicit user action and stamps a fresh due time', () => {
    const missed = makeJob({
      occurrenceKey: 'missed',
      dueAt: new Date(NOW.getTime() - MISSED_GRACE_MS - 1),
    });
    expect(missed.status).toBe('missed');
    const requeued = requeueSendJob(missed, new Date(NOW.getTime() + 1000));
    expect(requeued.status).toBe('queued');
    expect(requeued.requiresConfirmation).toBe(false);
    expect(requeued.lastError).toBeNull();
    expect(requeued.attemptCount).toBe(0);
  });

  it('cancels pending, queued or missed jobs but not submitted ones', () => {
    const pending = makeJob({ occurrenceKey: 'cancel-pending' });
    expect(cancelSendJob(pending, NOW)?.status).toBe('cancelled');
    const submitted = { ...pending, status: 'submitted' as const };
    expect(cancelSendJob(submitted, NOW)).toBeNull();
  });

});
