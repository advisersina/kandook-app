import type {
  AppSettings,
  Contact,
  SendJob,
  SendJobAttempt,
  SendJobAttemptStatus,
  SendJobKind,
  SendJobStatus,
  SendRecurrence,
  SendSchedule,
  Sim,
  SuppressionEntry,
} from './types';
import { normalizePhone, smsEstimate, uid } from './format';
import { simQuotaParts } from './campaignEngine';
import { dayKey } from './jalali';

/** A job that became due more than this after its time is missed, not auto-sent. */
export const MISSED_GRACE_MS = 60_000;

/** Shown wherever the user schedules a send or opens the send queue. */
export const SCHEDULED_SEND_WARNING =
  'ارسال زمان‌بندی‌شده فقط وقتی انجام می‌شود که برنامه باز باشد. برنامه را بسته نگه ندارید.';

export const SEND_RECURRENCE_LABELS: Record<SendRecurrence, string> = {
  once: 'یک‌بار',
  daily: 'روزانه',
  weekly: 'هفتگی',
  monthly: 'ماهانه',
  yearly: 'سالانه',
};

const TERMINAL_JOB_STATUSES: SendJobStatus[] = [
  'delivered',
  'failed',
  'unknown',
  'missed',
  'blocked',
  'cancelled',
];

const OPEN_JOB_STATUSES: SendJobStatus[] = ['pending', 'queued', 'submitted'];

export type PlusEntitlement = 'full' | 'active' | 'trial' | 'expired' | 'inactive';

/** Yarmak Business (legacy full mode) is always allowed. Yarmak mode needs a local active/trial Pro state. */
export function plusEntitlement(settings: AppSettings, now: Date = new Date()): PlusEntitlement {
  if ((settings.appMode ?? 'makdan') !== 'yarmak') return 'full';
  const status = settings.plusStatus ?? 'inactive';
  if (status === 'active' || status === 'trial') {
    if (settings.plusExpiresAt && new Date(settings.plusExpiresAt).getTime() <= now.getTime()) return 'expired';
    return status;
  }
  return status === 'expired' ? 'expired' : 'inactive';
}

export function canProcessPlusQueue(settings: AppSettings, now: Date = new Date()): boolean {
  const entitlement = plusEntitlement(settings, now);
  return entitlement === 'full' || entitlement === 'active' || entitlement === 'trial';
}

export function makeSendJobId(occurrenceKey: string, phoneNormalized: string): string {
  return `sj:${occurrenceKey}:${phoneNormalized}`;
}

export function makeSendAttemptId(jobId: string, attemptNumber: number): string {
  return `sja:${jobId}:${attemptNumber}`;
}

export interface CreateSendJobInput {
  occurrenceKey: string;
  kind: SendJobKind;
  sourceId?: string | null;
  phone: string;
  contactId?: string | null;
  text: string;
  simId?: string | null;
  dueAt: string | Date;
  now?: Date;
  graceMs?: number;
}

/** Returns null for invalid input. The id is deterministic, so repeated calls give the same job. */
export function createSendJob(input: CreateSendJobInput): SendJob | null {
  const phone = normalizePhone(input.phone);
  if (!phone) return null;
  const occurrenceKey = input.occurrenceKey.trim();
  if (!occurrenceKey) return null;
  const due = input.dueAt instanceof Date ? input.dueAt : new Date(input.dueAt);
  if (Number.isNaN(due.getTime())) return null;
  const now = input.now ?? new Date();
  const grace = input.graceMs ?? MISSED_GRACE_MS;
  const dueMs = due.getTime();
  const nowMs = now.getTime();
  const id = makeSendJobId(occurrenceKey, phone);
  const at = now.toISOString();

  let status: SendJobStatus = 'pending';
  let requiresConfirmation = false;
  let lastError: string | null = null;
  let finishedAt: string | null = null;
  if (dueMs <= nowMs) {
    if (dueMs <= nowMs - grace) {
      status = 'missed';
      requiresConfirmation = true;
      lastError = 'زمان ارسال گذشته است؛ ارسال نیاز به تأیید کاربر دارد.';
      finishedAt = at;
    } else {
      status = 'queued';
    }
  }

  return {
    id,
    idempotencyKey: id,
    kind: input.kind,
    sourceId: input.sourceId ?? null,
    occurrenceKey,
    phone,
    phoneOriginal: String(input.phone ?? ''),
    contactId: input.contactId ?? null,
    text: String(input.text ?? ''),
    simId: input.simId ?? null,
    dueAt: due.toISOString(),
    status,
    attemptCount: 0,
    currentAttemptId: null,
    lastError,
    requiresConfirmation,
    createdAt: at,
    updatedAt: at,
    finishedAt,
  };
}

/** Advances one calendar occurrence in local time, keeping the original time of day. */
export function advanceOccurrence(date: Date, recurrence: Exclude<SendRecurrence, 'once'>): Date {
  const next = new Date(date.getTime());
  const day = next.getDate();
  if (recurrence === 'daily') {
    next.setDate(day + 1);
  } else if (recurrence === 'weekly') {
    next.setDate(day + 7);
  } else {
    next.setDate(1);
    if (recurrence === 'monthly') next.setMonth(next.getMonth() + 1);
    else next.setFullYear(next.getFullYear() + 1);
    const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(day, lastDay));
  }
  return next;
}

export interface CreateSendScheduleInput {
  id?: string;
  recurrence: SendRecurrence;
  phone: string;
  contactId?: string | null;
  text: string;
  simId?: string | null;
  startAt: string | Date;
  /** Inclusive local end day (YYYY-MM-DD) for recurring schedules. */
  endDate?: string | null;
  now?: Date;
  graceMs?: number;
}

/** Builds the first job for a schedule. The id is deterministic per schedule and due time. */
export function buildScheduleJob(
  schedule: SendSchedule,
  due: Date,
  now: Date = new Date(),
  graceMs?: number,
): SendJob | null {
  if (schedule.cancelledAt) return null;
  return createSendJob({
    occurrenceKey: `schedule:${schedule.id}:${due.toISOString()}`,
    kind: schedule.recurrence === 'once' ? 'scheduled' : 'recurring',
    sourceId: schedule.id,
    phone: schedule.phone,
    contactId: schedule.contactId,
    text: schedule.text,
    simId: schedule.simId,
    dueAt: due,
    now,
    graceMs,
  });
}

export function createSendSchedule(input: CreateSendScheduleInput): { schedule: SendSchedule; job: SendJob } | null {
  const phone = normalizePhone(input.phone);
  if (!phone || !input.text.trim()) return null;
  const recurrence = input.recurrence;
  if (!(recurrence in SEND_RECURRENCE_LABELS)) return null;
  const start = input.startAt instanceof Date ? input.startAt : new Date(input.startAt);
  if (Number.isNaN(start.getTime())) return null;
  const now = input.now ?? new Date();
  const startDay = dayKey(start);
  let endDate: string | null = null;
  if (recurrence !== 'once' && input.endDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) return null;
    const end = new Date(`${input.endDate}T12:00:00`);
    if (Number.isNaN(end.getTime()) || input.endDate < startDay) return null;
    endDate = input.endDate;
  }
  const at = now.toISOString();
  const schedule: SendSchedule = {
    id: input.id ?? uid('sch'),
    recurrence,
    contactId: input.contactId ?? null,
    phone,
    phoneOriginal: String(input.phone ?? ''),
    text: String(input.text ?? ''),
    simId: input.simId ?? null,
    startAt: start.toISOString(),
    endDate,
    createdAt: at,
    updatedAt: at,
    cancelledAt: null,
  };
  const job = buildScheduleJob(schedule, start, now, input.graceMs);
  if (!job) return null;
  return { schedule, job };
}

export function cancelSendSchedule(schedule: SendSchedule, now: Date = new Date()): SendSchedule {
  const at = now.toISOString();
  return { ...schedule, cancelledAt: schedule.cancelledAt ?? at, updatedAt: at };
}

/**
 * Creates the next future occurrence for active schedules. The latest occurrence
 * must be finished first, and skipped past occurrences are not backfilled.
 */
export function expandScheduleJobs(args: {
  schedules: SendSchedule[];
  jobs: SendJob[];
  now: Date;
  graceMs?: number;
}): { jobs: SendJob[]; changedJobs: SendJob[] } {
  const nowMs = args.now.getTime();
  const added: SendJob[] = [];
  const ids = new Set(args.jobs.map((job) => job.id));
  const grace = args.graceMs ?? MISSED_GRACE_MS;

  for (const schedule of args.schedules) {
    if (schedule.cancelledAt) continue;
    const own = [...args.jobs, ...added].filter(
      (job) => job.sourceId === schedule.id && (job.kind === 'scheduled' || job.kind === 'recurring'),
    );
    if (own.length === 0) {
      const first = buildScheduleJob(schedule, new Date(schedule.startAt), args.now, grace);
      if (first && !ids.has(first.id)) {
        ids.add(first.id);
        added.push(first);
      }
      continue;
    }
    if (schedule.recurrence === 'once') continue;
    const latest = own.reduce((a, b) => (new Date(a.dueAt).getTime() >= new Date(b.dueAt).getTime() ? a : b));
    if (OPEN_JOB_STATUSES.includes(latest.status)) continue;

    let next = new Date(latest.dueAt);
    let guard = 0;
    do {
      next = advanceOccurrence(next, schedule.recurrence);
      guard += 1;
    } while (next.getTime() <= nowMs && guard < 1000);
    if (next.getTime() <= nowMs) continue;
    if (schedule.endDate && dayKey(next) > schedule.endDate) continue;

    const candidate = buildScheduleJob(schedule, next, args.now, grace);
    if (candidate && !ids.has(candidate.id)) {
      ids.add(candidate.id);
      added.push(candidate);
    }
  }

  return { jobs: added.length > 0 ? [...args.jobs, ...added] : args.jobs, changedJobs: added };
}

export function createSendJobAttempt(args: {
  job: SendJob;
  attemptNumber: number;
  sim: Sim | null;
  now?: Date;
}): SendJobAttempt {
  const { job, attemptNumber, sim } = args;
  const at = (args.now ?? new Date()).toISOString();
  return {
    id: makeSendAttemptId(job.id, attemptNumber),
    jobId: job.id,
    attemptNumber,
    text: job.text,
    segments: Math.max(1, smsEstimate(job.text).segments || 1),
    simId: sim?.id ?? job.simId ?? null,
    subscriptionId: sim?.check.subscriptionId ?? null,
    status: 'queued',
    errorCode: null,
    errorMessage: null,
    startedAt: at,
    finishedAt: null,
  };
}

/** Never downgrade a terminal result or overwrite it with a late optimistic update. */
export function mergeSendJobStatus(current: SendJobStatus, incoming: SendJobStatus): SendJobStatus {
  if (current === incoming) return current;
  if (TERMINAL_JOB_STATUSES.includes(current)) return current;
  if (incoming === 'delivered' || incoming === 'failed' || incoming === 'unknown') return incoming;
  if (incoming === 'submitted') {
    return current === 'pending' || current === 'queued' ? 'submitted' : current;
  }
  return current;
}

export function mergeSendJobAttemptStatus(
  current: SendJobAttemptStatus,
  incoming: SendJobAttemptStatus,
): SendJobAttemptStatus {
  if (current === incoming) return current;
  if (current === 'delivered' || current === 'failed' || current === 'unknown') return current;
  if (incoming === 'delivered' || incoming === 'failed' || incoming === 'unknown' || incoming === 'submitted') {
    return incoming;
  }
  return current;
}

export interface AttemptUpdate {
  attemptId: string;
  incoming: SendJobAttemptStatus;
  at: string;
  errorCode?: string | null;
  errorMessage?: string | null;
  segments?: number;
  finishOnSubmit?: boolean;
}

export interface AttemptUpdateResult {
  jobs: SendJob[];
  attempts: SendJobAttempt[];
  changedJob: SendJob | null;
  changedAttempt: SendJobAttempt | null;
  attemptStatus: SendJobAttemptStatus;
}

/** Applies one native or queue outcome monotonically to an attempt and its job. */
export function applyAttemptUpdate(
  jobs: SendJob[],
  attempts: SendJobAttempt[],
  update: AttemptUpdate,
): AttemptUpdateResult {
  const attempt = attempts.find((a) => a.id === update.attemptId);
  if (!attempt) {
    return { jobs, attempts, changedJob: null, changedAttempt: null, attemptStatus: 'queued' };
  }

  const attemptStatus = mergeSendJobAttemptStatus(attempt.status, update.incoming);
  const terminal = attemptStatus === 'delivered' || attemptStatus === 'failed' || attemptStatus === 'unknown';
  const segments = update.segments != null ? Math.max(1, Math.floor(update.segments)) : attempt.segments;
  const errorCode =
    attemptStatus === 'failed' ? (attempt.errorCode ?? update.errorCode ?? 'SEND_FAILED') : attempt.errorCode;
  const errorMessage =
    attemptStatus === 'failed' ? (attempt.errorMessage ?? update.errorMessage ?? null) : attempt.errorMessage;
  const finishedAt =
    attempt.finishedAt ??
    (terminal || (update.finishOnSubmit && attemptStatus === 'submitted') ? update.at : null);

  const attemptChanged =
    attemptStatus !== attempt.status ||
    segments !== attempt.segments ||
    errorCode !== attempt.errorCode ||
    errorMessage !== attempt.errorMessage ||
    finishedAt !== attempt.finishedAt;
  const changedAttempt = attemptChanged
    ? { ...attempt, status: attemptStatus, segments, errorCode, errorMessage, finishedAt }
    : null;
  const nextAttempts = changedAttempt
    ? attempts.map((a) => (a.id === attempt.id ? changedAttempt : a))
    : attempts;

  const job = jobs.find((j) => j.id === attempt.jobId);
  let changedJob: SendJob | null = null;
  if (job) {
    const incomingJobStatus: SendJobStatus =
      attemptStatus === 'delivered'
        ? 'delivered'
        : attemptStatus === 'failed'
          ? 'failed'
          : attemptStatus === 'unknown'
            ? 'unknown'
            : 'submitted';
    const status = mergeSendJobStatus(job.status, incomingJobStatus);
    const clearCurrent = job.currentAttemptId === attempt.id;
    if (status !== job.status || clearCurrent) {
      const jobTerminal = status === 'delivered' || status === 'failed' || status === 'unknown';
      changedJob = {
        ...job,
        status,
        currentAttemptId: clearCurrent ? null : job.currentAttemptId,
        lastError: status === 'failed' ? (job.lastError ?? update.errorMessage ?? 'ارسال ناموفق بود.') : job.lastError,
        updatedAt: update.at,
        finishedAt: jobTerminal ? (job.finishedAt ?? update.at) : job.finishedAt,
      };
    }
  }

  return {
    jobs: changedJob ? jobs.map((j) => (j.id === changedJob.id ? changedJob : j)) : jobs,
    attempts: nextAttempts,
    changedJob,
    changedAttempt,
    attemptStatus,
  };
}

export interface JobEligibility {
  ok: boolean;
  reason: string;
}

/** Re-checks suppression, opt-out and consent immediately before sending. */
export function evaluateJobEligibility(args: {
  phone: string;
  contactId?: string | null;
  contacts: Contact[];
  suppressions: SuppressionEntry[];
  requireConsent?: boolean;
}): JobEligibility {
  const phone = normalizePhone(args.phone);
  if (!phone) return { ok: false, reason: 'شماره مقصد معتبر نیست.' };
  const suppressed = args.suppressions.some(
    (entry) =>
      entry.phoneNormalized === phone || normalizePhone(entry.phoneNormalized) === phone,
  );
  if (suppressed) return { ok: false, reason: 'مخاطب در فهرست سراسری عدم ارسال است.' };

  const contact =
    args.contacts.find((c) => c.id === args.contactId) ??
    args.contacts.find((c) => normalizePhone(c.phone) === phone) ??
    null;
  if (contact) {
    if (contact.unsubscribed) return { ok: false, reason: 'مخاطب لغو عضویت کرده است.' };
    if ((args.requireConsent ?? true) && contact.consent !== 'granted') {
      return { ok: false, reason: 'رضایت مخاطب برای ارسال ثبت نشده است.' };
    }
  } else if (args.requireConsent ?? true) {
    return { ok: false, reason: 'مخاطب در دفترچه تلفن نیست و رضایت ثبت نشده است.' };
  }
  return { ok: true, reason: '' };
}

/** Checks the SIM handle and the user-configured daily part quota. */
export function evaluateJobQuota(args: {
  sim: Sim | null;
  usedParts: number;
  segments: number;
}): JobEligibility {
  const { sim, usedParts } = args;
  if (!sim) return { ok: false, reason: 'سیم‌کارت انتخاب‌شده روی این دستگاه پیدا نشد.' };
  if (sim.check.subscriptionId == null) {
    return { ok: false, reason: 'سیم‌کارت انتخاب‌شده شناسایی نشده است. از صفحه سیم‌کارت‌ها دستگاه را به‌روز کنید.' };
  }
  const quota = simQuotaParts(sim);
  const needed = Math.max(1, Math.floor(args.segments || 1));
  if (usedParts + needed > quota) {
    return { ok: false, reason: 'سهم روزانه این سیم‌کارت پر شده است؛ ارسال به روز بعد موکول شد.' };
  }
  return { ok: true, reason: '' };
}

export interface ReconcileSendJobsResult {
  jobs: SendJob[];
  attempts: SendJobAttempt[];
  changedJobs: SendJob[];
  changedAttempts: SendJobAttempt[];
}

/**
 * Startup/offline recovery and due promotion:
 * - an in-flight attempt left by a closed app becomes unknown, never resent automatically;
 * - due jobs beyond the grace window become missed and need user confirmation;
 * - due jobs within grace are queued when processing is allowed;
 * - when processing is disallowed (inactive/expired subscription), due jobs become missed.
 */
export function reconcileSendJobs(args: {
  jobs: SendJob[];
  attempts: SendJobAttempt[];
  schedules?: SendSchedule[];
  now: Date;
  canProcess: boolean;
  graceMs?: number;
}): ReconcileSendJobsResult {
  const nowMs = args.now.getTime();
  const at = args.now.toISOString();
  const grace = args.graceMs ?? MISSED_GRACE_MS;
  const attempts = args.attempts.slice();
  const changedAttempts: SendJobAttempt[] = [];
  const changedJobs: SendJob[] = [];
  const attemptIndexById = new Map(attempts.map((a, i) => [a.id, i]));

  const updateAttempt = (attempt: SendJobAttempt) => {
    const i = attemptIndexById.get(attempt.id);
    if (i == null) return;
    attempts[i] = attempt;
    changedAttempts.push(attempt);
  };

  const jobs = args.jobs.map((job) => {
    const pushJob = (next: SendJob) => {
      changedJobs.push(next);
      return next;
    };

    if (job.status === 'queued' && job.currentAttemptId) {
      const attempt = attempts.find((a) => a.id === job.currentAttemptId);
      if (!attempt || attempt.status === 'queued') {
        if (attempt) {
          updateAttempt({
            ...attempt,
            status: 'unknown',
            errorCode: 'APP_INTERRUPTED',
            errorMessage: 'برنامه پیش از دریافت نتیجه ارسال بسته شد.',
            finishedAt: attempt.finishedAt ?? at,
          });
        }
        return pushJob({
          ...job,
          status: 'unknown',
          currentAttemptId: null,
          lastError: 'نتیجه ارسال پیش از بسته‌شدن برنامه نامشخص ماند؛ ارسال دوباره خودکار انجام نمی‌شود.',
          requiresConfirmation: false,
          updatedAt: at,
          finishedAt: job.finishedAt ?? at,
        });
      }
      const synced = mergeSendJobStatus(job.status, attempt.status);
      const terminal = TERMINAL_JOB_STATUSES.includes(synced);
      return pushJob({
        ...job,
        status: synced,
        currentAttemptId: null,
        lastError: synced === 'failed' ? (attempt.errorMessage ?? job.lastError ?? 'ارسال ناموفق بود.') : job.lastError,
        updatedAt: at,
        finishedAt: terminal ? (job.finishedAt ?? attempt.finishedAt ?? at) : job.finishedAt,
      });
    }

    if (job.status !== 'pending' && job.status !== 'queued') return job;

    const dueMs = new Date(job.dueAt).getTime();
    if (!Number.isFinite(dueMs)) return job;
    const duePassed = dueMs <= nowMs;

    if (!args.canProcess) {
      if (!duePassed) return job;
      return pushJob({
        ...job,
        status: 'missed',
        lastError: 'اشتراک پلاس فعال نیست؛ ارسال انجام نشد و نیاز به تأیید کاربر دارد.',
        requiresConfirmation: true,
        updatedAt: at,
        finishedAt: job.finishedAt ?? at,
      });
    }

    if (!duePassed) {
      if (job.status === 'queued') return pushJob({ ...job, status: 'pending', updatedAt: at });
      return job;
    }

    if (dueMs <= nowMs - grace) {
      return pushJob({
        ...job,
        status: 'missed',
        lastError: 'زمان ارسال گذشته است؛ ارسال نیاز به تأیید کاربر دارد.',
        requiresConfirmation: true,
        updatedAt: at,
        finishedAt: job.finishedAt ?? at,
      });
    }

    if (job.status === 'queued') return job;
    return pushJob({ ...job, status: 'queued', updatedAt: at });
  });

  let finalJobs = jobs;
  if (args.canProcess && args.schedules && args.schedules.length > 0) {
    const expanded = expandScheduleJobs({ schedules: args.schedules, jobs, now: args.now, graceMs: grace });
    if (expanded.changedJobs.length > 0) {
      finalJobs = expanded.jobs;
      changedJobs.push(...expanded.changedJobs);
    }
  }
  return { jobs: finalJobs, attempts, changedJobs, changedAttempts };
}

/** Picks the oldest queued job that has no in-flight attempt. */
export function nextRunnableJob(jobs: SendJob[]): SendJob | null {
  return (
    jobs
      .filter((job) => job.status === 'queued' && !job.currentAttemptId)
      .sort((a, b) => {
        const due = new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
        if (due !== 0) return due;
        return a.createdAt.localeCompare(b.createdAt);
      })[0] ?? null
  );
}

/** User-confirmed requeue of a missed, failed, unknown or blocked job. */
export function canManuallyRequeue(job: SendJob): boolean {
  return job.status === 'missed' || job.status === 'failed' || job.status === 'unknown' || job.status === 'blocked';
}

export function requeueSendJob(job: SendJob, now: Date = new Date()): SendJob {
  const at = now.toISOString();
  return {
    ...job,
    status: 'queued',
    dueAt: at,
    lastError: null,
    requiresConfirmation: false,
    updatedAt: at,
    finishedAt: null,
  };
}

/** Jobs that were due while the app was closed or unable to send and now wait for the user. */
export function getMissedSendJobs(jobs: SendJob[]): SendJob[] {
  return jobs
    .filter((job) => job.status === 'missed')
    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
}

/** Returns all missed jobs to the queue so they can be sent again. Other jobs stay unchanged. */
export function requeueMissedSendJobs(
  jobs: SendJob[],
  now: Date = new Date(),
): { jobs: SendJob[]; requeued: SendJob[] } {
  const requeued: SendJob[] = [];
  const next = jobs.map((job) => {
    if (job.status !== 'missed') return job;
    const updated = requeueSendJob(job, now);
    requeued.push(updated);
    return updated;
  });
  return { jobs: next, requeued };
}

export function cancelSendJob(job: SendJob, now: Date = new Date()): SendJob | null {
  if (job.status !== 'pending' && job.status !== 'queued' && job.status !== 'missed') return null;
  const at = now.toISOString();
  return {
    ...job,
    status: 'cancelled',
    currentAttemptId: null,
    lastError: 'توسط کاربر لغو شد.',
    requiresConfirmation: false,
    updatedAt: at,
    finishedAt: job.finishedAt ?? at,
  };
}

