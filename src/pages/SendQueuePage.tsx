import { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Plus,
  RefreshCw,
  Repeat,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  DateTile,
  EmptyState,
  PageHeader,
  SegmentedTabs,
  useToast,
} from '../components/ui';
import { ScheduleJobForm } from '../components/ScheduleJobForm';
import {
  SEND_JOB_ATTEMPT_STATUS_LABELS,
  SendJobStatusBadge,
} from '../components/status';
import { digitsFa, formatJalali, formatPhone, normalizePhone } from '../lib/format';
import {
  SCHEDULED_SEND_WARNING,
  SEND_RECURRENCE_LABELS,
  canProcessPlusQueue,
} from '../lib/sendQueue';
import type { SendJobStatus } from '../lib/types';

type QueueTab = 'all' | 'active' | 'done' | 'attention' | 'cancelled';

function isWaiting(status: SendJobStatus): boolean {
  return status === 'pending' || status === 'queued';
}

const TAB_STATUSES: Record<Exclude<QueueTab, 'all'>, SendJobStatus[]> = {
  active: ['pending', 'queued'],
  done: ['submitted', 'delivered'],
  attention: ['missed', 'blocked', 'failed', 'unknown'],
  cancelled: ['cancelled'],
};

const TAB_EMPTY: Record<QueueTab, string> = {
  all: 'هنوز زمان‌بندی یا ارسالی در صف نیست.',
  active: 'نوبت در انتظار یا در صف نیست.',
  done: 'هنوز ارسال یا تحویل‌شده‌ای ثبت نشده است.',
  attention: 'موردی نیازمند رسیدگی نیست.',
  cancelled: 'مورد لغوشده‌ای نیست.',
};

type ConfirmTarget =
  | { kind: 'job'; id: string; recurring: boolean }
  | { kind: 'schedule'; id: string }
  | null;

export default function SendQueuePage() {
  const {
    sendJobs,
    sendJobAttempts,
    sendSchedules,
    contacts,
    sims,
    settings,
    confirmMissedSendJob,
    retrySendJob,
    cancelSendJob,
    cancelSendSchedule,
  } = useApp();
  const { notify } = useToast();
  const [tab, setTab] = useState<QueueTab>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [confirm, setConfirm] = useState<ConfirmTarget>(null);

  const canUsePlus = canProcessPlusQueue(settings, new Date());
  const scheduleById = useMemo(
    () => new Map(sendSchedules.map((schedule) => [schedule.id, schedule])),
    [sendSchedules],
  );
  const contactById = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const contactByPhone = useMemo(
    () => new Map(contacts.map((c) => [normalizePhone(c.phone) ?? c.phone, c])),
    [contacts],
  );
  const attemptsByJob = useMemo(() => {
    const map = new Map<string, typeof sendJobAttempts>();
    sendJobAttempts.forEach((attempt) => {
      const list = map.get(attempt.jobId) ?? [];
      list.push(attempt);
      map.set(attempt.jobId, list);
    });
    map.forEach((list) => list.sort((a, b) => a.attemptNumber - b.attemptNumber));
    return map;
  }, [sendJobAttempts]);

  const counts = useMemo(() => {
    const result: Record<QueueTab, number> = {
      all: sendJobs.length,
      active: 0,
      done: 0,
      attention: 0,
      cancelled: 0,
    };
    sendJobs.forEach((job) => {
      (Object.keys(TAB_STATUSES) as Exclude<QueueTab, 'all'>[]).forEach((key) => {
        if (TAB_STATUSES[key].includes(job.status)) result[key] += 1;
      });
    });
    return result;
  }, [sendJobs]);

  const visibleJobs = useMemo(() => {
    const list = sendJobs.filter((job) => tab === 'all' || TAB_STATUSES[tab].includes(job.status));
    return list.sort((a, b) => {
      const aWaiting = isWaiting(a.status);
      const bWaiting = isWaiting(b.status);
      if (aWaiting !== bWaiting) return aWaiting ? -1 : 1;
      if (aWaiting) return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [sendJobs, tab]);

  const toggleExpanded = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runAction = (result: { ok: boolean; error?: string }, successMessage: string) => {
    if (result.ok) notify(successMessage, 'success');
    else notify(result.error ?? 'عملیات ناموفق بود.', 'error');
  };

  const submitConfirm = () => {
    if (!confirm) return;
    if (confirm.kind === 'job') {
      runAction(cancelSendJob(confirm.id), 'نوبت انتخاب‌شده لغو شد.');
    } else {
      runAction(cancelSendSchedule(confirm.id), 'تکرار متوقف شد و نوبت‌های در انتظار آن لغو شدند.');
    }
    setConfirm(null);
  };

  const confirmText =
    confirm?.kind === 'schedule'
      ? 'با توقف تکرار، این زمان‌بندی دیگر نوبت جدید نمی‌سازد و نوبت‌های در انتظار آن لغو می‌شوند. سابقه ارسال‌ها پاک نمی‌شود.'
      : confirm?.recurring
        ? 'این نوبت لغو می‌شود. زمان‌بندی تکرارشونده باقی می‌ماند و نوبت بعدی را در زمان خود می‌سازد.'
        : 'این نوبت از صف حذف و لغو می‌شود. ارسال انجام نمی‌شود.';

  return (
    <div className="animate-fade">
      <PageHeader
        tone="tools"
        icon={<CalendarClock size={22} />}
        title="صف ارسال پلاس"
        subtitle="زمان‌بندی، تکرار و وضعیت دقیق ارسال‌های شخصی"
        actions={
          <Button
            size="sm"
            icon={<Plus size={15} />}
            disabled={!canUsePlus}
            onClick={() => setFormOpen((v) => !v)}
          >
            زمان‌بندی جدید
          </Button>
        }
      />

      <Callout tone="warning" title="ارسال در پس‌زمینه انجام نمی‌شود" className="mb-3">
        {SCHEDULED_SEND_WARNING}
      </Callout>

      {!canUsePlus && (
        <Callout tone="warning" title="اشتراک پلاس فعال نیست" className="mb-3">
          صف و زمان‌بندی‌ها فقط‌خواندنی هستند. هیچ ارسال جدیدی انجام نمی‌شود و داده‌ای پاک نمی‌شود. بعد از تمدید، فقط نوبت‌های آینده ادامه پیدا می‌کنند.
        </Callout>
      )}

      <Callout tone="info" className="mb-3">
        هر نوبت رکورد جدا دارد. نوبت گذشته خودکار ارسال نمی‌شود و نتیجه نامشخص هرگز خودکار تکرار نمی‌شود. نوبت‌های تکرارشونده یکی‌یکی ساخته می‌شوند.
      </Callout>

      {formOpen && canUsePlus && (
        <Card className="relative mb-4 overflow-hidden border-tools/25 p-4">
          <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-tools/70" aria-hidden />
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2.5 text-[16px] font-semibold">
              <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-tools-soft text-tools" aria-hidden>
                <CalendarClock size={17} />
              </span>
              زمان‌بندی پیام جدید
            </h2>
            <Button size="sm" variant="ghost" onClick={() => setFormOpen(false)}>
              بستن
            </Button>
          </div>
          <ScheduleJobForm
            onCreated={() => {
              setFormOpen(false);
              setTab('active');
            }}
          />
        </Card>
      )}

      <div className="mb-3">
        <SegmentedTabs
          tabs={[
            { key: 'all', label: 'همه', count: counts.all, activeClass: 'bg-tools text-white' },
            { key: 'active', label: 'در انتظار و صف', count: counts.active, activeClass: 'bg-tools text-white' },
            { key: 'done', label: 'ارسال‌شده', count: counts.done, activeClass: 'bg-tools text-white' },
            { key: 'attention', label: 'نیازمند رسیدگی', count: counts.attention, activeClass: 'bg-tools text-white' },
            { key: 'cancelled', label: 'لغوشده', count: counts.cancelled, activeClass: 'bg-tools text-white' },
          ]}
          value={tab}
          onChange={(next) => setTab(next as QueueTab)}
        />
      </div>

      {visibleJobs.length === 0 ? (
        <Card>
          <EmptyState
            tone="tools"
            icon={<CalendarClock size={22} strokeWidth={1.7} />}
            title="صف ارسال خالی است"
            description={TAB_EMPTY[tab]}
            action={
              tab === 'all' && canUsePlus ? (
                <Button size="sm" icon={<Plus size={15} />} onClick={() => setFormOpen(true)}>
                  زمان‌بندی جدید
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="list-rise space-y-2.5">
          {visibleJobs.map((job) => {
            const contact =
              (job.contactId ? contactById.get(job.contactId) : undefined) ?? contactByPhone.get(job.phone);
            const name = contact ? `${contact.firstName} ${contact.lastName}`.trim() : formatPhone(job.phone);
            const sim = job.simId ? sims.find((s) => s.id === job.simId) : undefined;
            const schedule = job.sourceId ? scheduleById.get(job.sourceId) : undefined;
            const recurring = Boolean(schedule && schedule.recurrence !== 'once');
            const scheduleActive = Boolean(schedule && !schedule.cancelledAt);
            const attempts = attemptsByJob.get(job.id) ?? [];
            const isOpen = expanded.has(job.id);
            const canCancel = isWaiting(job.status) || job.status === 'missed';
            const canRetry =
              job.status === 'failed' || job.status === 'unknown' || job.status === 'blocked';

            return (
              <Card key={job.id} className="relative overflow-hidden p-3.5 transition hover:border-tools/35 hover:shadow-card">
                <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-tools/60" aria-hidden />
                <div className="flex items-start gap-3">
                  <DateTile date={job.dueAt.slice(0, 10)} tone="tools" size="sm" className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-[16px] font-semibold text-ink">{name}</p>
                      <SendJobStatusBadge status={job.status} />
                    </div>
                    <p className="ltr mt-0.5 text-[14px] text-muted">{formatPhone(job.phone)}</p>
                  </div>
                  {recurring && schedule && (
                    <Badge tone="info" icon={<Repeat size={11} />} className="shrink-0">
                      {SEND_RECURRENCE_LABELS[schedule.recurrence]}
                    </Badge>
                  )}
                </div>

                <p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words text-[14px] leading-6 text-ink/85">
                  {job.text}
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] leading-5 text-muted">
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock size={12} className="shrink-0" />
                    {formatJalali(job.dueAt, true)}
                  </span>
                  {sim && (
                    <span className="inline-flex items-center gap-1">
                      <Smartphone size={12} className="shrink-0" /> سیم {digitsFa(sim.slot)}
                    </span>
                  )}
                  {job.attemptCount > 0 && <span>{digitsFa(job.attemptCount)} تلاش</span>}
                </div>

                {job.status === 'missed' && job.requiresConfirmation && (
                  <p className="mt-2 rounded-[16px] border border-warning/25 bg-warning/[0.07] px-2.5 py-2 text-[14px] leading-5 text-ink/85">
                    زمان این نوبت گذشته است. بدون تأیید شما ارسال نمی‌شود.
                  </p>
                )}
                {job.lastError && (
                  <p
                    className={`mt-2 rounded-[16px] border px-2.5 py-2 text-[14px] leading-5 ${
                      job.status === 'cancelled'
                        ? 'border-line bg-warm text-muted'
                        : 'border-error/20 bg-error/[0.05] text-error'
                    }`}
                  >
                    {job.lastError}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {job.status === 'missed' && (
                    <Button
                      size="sm"
                      icon={<CheckCircle2 size={14} />}
                      disabled={!canUsePlus}
                      onClick={() =>
                        runAction(confirmMissedSendJob(job.id), 'نوبت ازدست‌رفته دوباره در صف قرار گرفت.')
                      }
                    >
                      تأیید و قرار دادن در صف
                    </Button>
                  )}
                  {canRetry && (
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<RefreshCw size={14} />}
                      disabled={!canUsePlus}
                      onClick={() => runAction(retrySendJob(job.id), 'تلاش دوباره در صف قرار گرفت.')}
                    >
                      تلاش دوباره دستی
                    </Button>
                  )}
                  {canCancel && (
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<XCircle size={14} />}
                      onClick={() =>
                        setConfirm({ kind: 'job', id: job.id, recurring: Boolean(scheduleActive && recurring) })
                      }
                    >
                      {scheduleActive && recurring ? 'لغو این نوبت' : 'لغو'}
                    </Button>
                  )}
                  {scheduleActive && schedule && recurring && isWaiting(job.status) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirm({ kind: 'schedule', id: schedule.id })}
                    >
                      توقف تکرار
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ms-auto whitespace-nowrap"
                    icon={<History size={14} />}
                    onClick={() => toggleExpanded(job.id)}
                  >
                    جزئیات
                    {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </Button>
                </div>

                {isOpen && (
                  <div className="mt-3 space-y-2.5 border-t border-line-soft pt-3 text-[14px] leading-6 text-ink/80">
                    <div className="grid gap-1 sm:grid-cols-2">
                      <p>
                        <span className="text-muted">ایجاد: </span>
                        {formatJalali(job.createdAt, true)}
                      </p>
                      <p>
                        <span className="text-muted">آخرین تغییر: </span>
                        {formatJalali(job.updatedAt, true)}
                      </p>
                      {sim && (
                        <p>
                          <span className="text-muted">سیم‌کارت: </span>
                          سیم {digitsFa(sim.slot)} — {sim.operator} • {sim.lineType}
                        </p>
                      )}
                      {schedule && (
                        <p>
                          <span className="text-muted">تکرار: </span>
                          {SEND_RECURRENCE_LABELS[schedule.recurrence]}
                          {schedule.recurrence !== 'once' && schedule.endDate
                            ? ` تا ${formatJalali(`${schedule.endDate}T12:00:00`)}`
                            : ''}
                          {schedule.cancelledAt ? ' (متوقف‌شده)' : ''}
                        </p>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap break-words rounded-[16px] bg-tools-soft/40 p-2.5 text-[14px] text-ink/90">
                      {job.text}
                    </p>
                    <div>
                      <p className="mb-1.5 font-medium text-ink">تلاش‌های ارسال</p>
                      {attempts.length === 0 ? (
                        <p className="text-muted">هنوز تلاشی ثبت نشده است.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {attempts.map((attempt) => (
                            <li
                              key={attempt.id}
                              className="rounded-[16px] border border-line-soft bg-tools-soft/25 px-2.5 py-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="font-medium">
                                  تلاش {digitsFa(attempt.attemptNumber)} — {SEND_JOB_ATTEMPT_STATUS_LABELS[attempt.status]}
                                </span>
                                <span className="text-[12px] text-muted">
                                  {formatJalali(attempt.startedAt, true)}
                                  {attempt.finishedAt ? ` تا ${formatJalali(attempt.finishedAt, true)}` : ''}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[14px] text-muted">
                                {digitsFa(attempt.segments)} بخش
                                {attempt.errorMessage ? ` • ${attempt.errorMessage}` : ''}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={submitConfirm}
        title={confirm?.kind === 'schedule' ? 'توقف تکرار' : 'لغو نوبت'}
        description={confirmText}
        confirmLabel={confirm?.kind === 'schedule' ? 'توقف تکرار' : 'لغو نوبت'}
      />
    </div>
  );
}
