import { describe, expect, it } from 'vitest';
import type { SendJob } from './types';
import { createSendJob, getMissedSendJobs, reconcileSendJobs, requeueMissedSendJobs } from './sendQueue';

const NOW = new Date('2026-12-21T10:00:00.000Z');

function makeJob(occurrenceKey: string, dueAt: string, patch: Partial<SendJob> = {}): SendJob {
  const job = createSendJob({
    occurrenceKey,
    kind: 'scheduled',
    phone: '09121234567',
    text: 'پیام آزمایشی',
    simId: 'sim_1',
    dueAt,
    now: new Date('2026-12-21T08:00:00.000Z'),
  });
  if (!job) throw new Error('job not created');
  return { ...job, ...patch };
}

describe('missed send jobs', () => {
  it('detects jobs that became missed after the app reopened', () => {
    const overdue = makeJob('once:overdue', '2026-12-21T09:00:00.000Z');
    const future = makeJob('once:future', '2026-12-21T12:00:00.000Z');

    const reconciled = reconcileSendJobs({
      jobs: [overdue, future],
      attempts: [],
      now: NOW,
      canProcess: true,
    });
    const missed = getMissedSendJobs(reconciled.jobs);
    expect(missed).toHaveLength(1);
    expect(missed[0].id).toBe(overdue.id);
    expect(missed[0].status).toBe('missed');
    expect(missed[0].requiresConfirmation).toBe(true);
  });

  it('does not list sent, cancelled, queued or future jobs as missed', () => {
    const jobs: SendJob[] = [
      makeJob('once:sent', '2026-12-21T09:00:00.000Z', { status: 'submitted' }),
      makeJob('once:cancelled', '2026-12-21T09:00:00.000Z', { status: 'cancelled' }),
      makeJob('once:queued', '2026-12-21T10:00:00.000Z', { status: 'queued' }),
      makeJob('once:future', '2026-12-21T12:00:00.000Z', { status: 'pending' }),
    ];
    expect(getMissedSendJobs(jobs)).toEqual([]);
  });

  it('returns every missed job to the queue with a fresh due time and leaves others alone', () => {
    const first = makeJob('once:first', '2026-12-21T08:00:00.000Z', {
      status: 'missed',
      requiresConfirmation: true,
      lastError: 'زمان ارسال گذشته است؛ ارسال نیاز به تأیید کاربر دارد.',
      finishedAt: '2026-12-21T09:00:00.000Z',
    });
    const second = makeJob('once:second', '2026-12-21T09:00:00.000Z', {
      status: 'missed',
      requiresConfirmation: true,
      lastError: 'زمان ارسال گذشته است؛ ارسال نیاز به تأیید کاربر دارد.',
      finishedAt: '2026-12-21T09:30:00.000Z',
    });
    const sent = makeJob('once:sent', '2026-12-21T07:00:00.000Z', { status: 'submitted' });

    const result = requeueMissedSendJobs([sent, first, second], NOW);
    expect(result.requeued).toHaveLength(2);
    expect(result.requeued.map((j) => j.id).sort()).toEqual([first.id, second.id].sort());
    expect(result.requeued.every((j) => j.status === 'queued')).toBe(true);
    expect(result.requeued.every((j) => j.dueAt === NOW.toISOString())).toBe(true);
    expect(result.requeued.every((j) => j.requiresConfirmation === false && j.lastError === null)).toBe(true);
    expect(result.requeued.every((j) => j.finishedAt === null)).toBe(true);

    expect(result.jobs.find((j) => j.id === sent.id)).toEqual(sent);
    expect(getMissedSendJobs(result.jobs)).toHaveLength(0);
  });

  it('is a no-op when there are no missed jobs', () => {
    const jobs = [makeJob('once:sent', '2026-12-21T07:00:00.000Z', { status: 'submitted' })];
    const result = requeueMissedSendJobs(jobs, NOW);
    expect(result.requeued).toEqual([]);
    expect(result.jobs).toEqual(jobs);
  });
});
