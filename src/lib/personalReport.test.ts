import { describe, expect, it } from 'vitest';
import { buildPersonalReport } from './personalReport';
import type { Conversation, OccasionSend, SendJob } from './types';

const NOW = new Date(2026, 11, 18, 12, 0, 0);

const message = (id: string, at: string, status: Conversation['messages'][number]['status'], direction: 'in' | 'out' = 'out', campaignId: string | null = null) => ({
  id,
  direction,
  body: 'متن محرمانه پیام',
  at,
  status,
  simId: 'sim1',
  campaignId,
});

const conversation: Conversation = {
  id: 'cnv1',
  phone: '09120000000',
  name: 'نام محرمانه',
  contactId: null,
  category: 'sent',
  archived: false,
  unread: 0,
  createdAt: new Date(2026, 11, 17, 9).toISOString(),
  updatedAt: new Date(2026, 11, 18, 9).toISOString(),
  messages: [
    message('m1', new Date(2026, 11, 18, 9).toISOString(), 'submitted'),
    message('m2', new Date(2026, 11, 18, 9, 5).toISOString(), 'delivered'),
    message('m3', new Date(2026, 11, 17, 9).toISOString(), 'failed'),
    message('m4', new Date(2026, 11, 18, 9, 10).toISOString(), 'received', 'in'),
    message('m5', new Date(2026, 11, 18, 9, 15).toISOString(), 'submitted', 'out', 'cmp1'),
    message('m6', new Date(2026, 11, 1, 9).toISOString(), 'submitted'),
  ],
};

const sends: OccasionSend[] = [
  {
    id: 's1', key: 'k1', occasionId: 'o1', kind: 'birthday', phone: '09120000000', name: 'نام محرمانه',
    eventDate: '2026-12-18', runDate: '2026-12-18', offset: 0, status: 'sent', lateDays: 0,
    discountCode: null, messageText: 'متن مناسبت محرمانه', simId: 'sim1', at: new Date(2026, 11, 18, 10).toISOString(),
  },
  {
    id: 's2', key: 'k2', occasionId: 'o2', kind: 'due', phone: '09120000001', name: 'نام محرمانه ۲',
    eventDate: '2026-12-17', runDate: '2026-12-17', offset: 0, status: 'blocked', lateDays: 0,
    discountCode: null, messageText: 'متن محرمانه', simId: 'sim1', at: new Date(2026, 11, 1, 10).toISOString(),
  },
];

const job = (id: string, status: SendJob['status'], updatedAt: string): SendJob => ({
  id, idempotencyKey: id, kind: 'scheduled', sourceId: null, occurrenceKey: id,
  phone: '09120000000', phoneOriginal: '09120000000', contactId: null,
  text: 'متن زمان‌بندی محرمانه', simId: 'sim1', dueAt: updatedAt, status, attemptCount: 0,
  currentAttemptId: null, lastError: null, requiresConfirmation: false,
  createdAt: updatedAt, updatedAt, finishedAt: null,
});

describe('simple personal report', () => {
  it('counts personal, occasion and scheduled sends without content', () => {
    const report = buildPersonalReport(
      {
        conversations: [conversation],
        sends,
        sendJobs: [
          job('j1', 'delivered', new Date(2026, 11, 18, 11).toISOString()),
          job('j2', 'queued', new Date(2026, 11, 18, 11).toISOString()),
          job('j3', 'failed', new Date(2026, 11, 18, 8).toISOString()),
          job('j4', 'cancelled', new Date(2026, 11, 1, 11).toISOString()),
        ],
      },
      'today',
      NOW,
    );
    expect(report.personal).toEqual({ total: 2, queued: 0, sent: 1, delivered: 1, failed: 0 });
    expect(report.occasions).toEqual({ total: 1, sent: 1, blocked: 0, missed: 0 });
    expect(report.scheduled).toEqual({ total: 3, waiting: 1, sent: 0, delivered: 1, failed: 1, cancelled: 0 });
    expect(report.totals).toEqual({ total: 6, submitted: 2, delivered: 2, failed: 1, pending: 1 });
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('محرمانه');
    expect(serialized).not.toContain('0912');
  });

  it('filters by range and keeps data for longer periods', () => {
    const week = buildPersonalReport({ conversations: [conversation], sends, sendJobs: [] }, '7d', NOW);
    expect(week.personal.total).toBe(3);
    expect(week.occasions.total).toBe(1);
    const all = buildPersonalReport({ conversations: [conversation], sends, sendJobs: [] }, 'all', NOW);
    expect(all.personal.total).toBe(4);
    expect(all.occasions.total).toBe(2);
    expect(all.totals.failed).toBe(2);
  });
});
