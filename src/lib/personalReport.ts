import type { Conversation, OccasionSend, SendJob } from './types';

/** Counts only. Message bodies, names and phone numbers never enter this report. */
export type PersonalReportRange = 'today' | '7d' | '30d' | 'all';

export const PERSONAL_REPORT_RANGES: { key: PersonalReportRange; label: string }[] = [
  { key: 'today', label: 'امروز' },
  { key: '7d', label: '۷ روز' },
  { key: '30d', label: '۳۰ روز' },
  { key: 'all', label: 'همه' },
];

export interface PersonalReport {
  range: PersonalReportRange;
  personal: { total: number; queued: number; sent: number; delivered: number; failed: number };
  occasions: { total: number; sent: number; blocked: number; missed: number };
  scheduled: { total: number; waiting: number; sent: number; delivered: number; failed: number; cancelled: number };
  totals: { total: number; submitted: number; delivered: number; failed: number; pending: number };
}

function rangeStart(range: PersonalReportRange, now: Date): number | null {
  if (range === 'all') return null;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === 'today') return start.getTime();
  const days = range === '7d' ? 7 : 30;
  start.setDate(start.getDate() - (days - 1));
  return start.getTime();
}

function inRange(iso: string | null | undefined, start: number | null): boolean {
  if (start == null) return true;
  if (!iso) return false;
  const time = new Date(iso).getTime();
  return Number.isFinite(time) && time >= start;
}

/**
 * Builds a content-free summary of personal outgoing SMS and scheduled jobs.
 * Campaign messages are excluded; occasion sends and scheduled jobs have their own counts.
 */
export function buildPersonalReport(
  input: {
    conversations: Conversation[];
    sends: OccasionSend[];
    sendJobs: SendJob[];
  },
  range: PersonalReportRange,
  now: Date = new Date(),
): PersonalReport {
  const start = rangeStart(range, now);
  const personal = { total: 0, queued: 0, sent: 0, delivered: 0, failed: 0 };
  const occasions = { total: 0, sent: 0, blocked: 0, missed: 0 };
  const scheduled = { total: 0, waiting: 0, sent: 0, delivered: 0, failed: 0, cancelled: 0 };

  input.conversations.forEach((conversation) => {
    conversation.messages.forEach((message) => {
      if (message.direction !== 'out' || message.campaignId || !inRange(message.at, start)) return;
      personal.total += 1;
      if (message.status === 'queued') personal.queued += 1;
      else if (message.status === 'submitted') personal.sent += 1;
      else if (message.status === 'delivered') personal.delivered += 1;
      else if (message.status === 'failed') personal.failed += 1;
    });
  });

  input.sends.forEach((send) => {
    if (!inRange(send.at, start)) return;
    occasions.total += 1;
    if (send.status === 'sent') occasions.sent += 1;
    else if (send.status === 'blocked') occasions.blocked += 1;
    else if (send.status === 'missed') occasions.missed += 1;
  });

  input.sendJobs.forEach((job) => {
    if (!inRange(job.updatedAt, start)) return;
    scheduled.total += 1;
    if (job.status === 'pending' || job.status === 'queued') scheduled.waiting += 1;
    else if (job.status === 'submitted') scheduled.sent += 1;
    else if (job.status === 'delivered') scheduled.delivered += 1;
    else if (job.status === 'cancelled') scheduled.cancelled += 1;
    else scheduled.failed += 1;
  });

  const submitted = personal.sent + occasions.sent + scheduled.sent;
  const delivered = personal.delivered + scheduled.delivered;
  const failed = personal.failed + occasions.blocked + occasions.missed + scheduled.failed;
  const pending = personal.queued + scheduled.waiting;
  return {
    range,
    personal,
    occasions,
    scheduled,
    totals: {
      total: personal.total + occasions.total + scheduled.total,
      submitted,
      delivered,
      failed,
      pending,
    },
  };
}
