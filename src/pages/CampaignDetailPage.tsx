import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Pause,
  Pencil,
  Play,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { isWithinSendWindow, SEND_WINDOW_LABEL } from '../lib/operatorRules';
import type { CampaignQueueState } from '../lib/types';
import {
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  DateTile,
  EmptyState,
  Progress,
  SectionPattern,
  useToast,
} from '../components/ui';
import { CampaignStatusBadge, PolicyStatusBadge } from '../components/status';
import { digitsFa, formatJalali, formatPhone, renderTemplate, smsEstimate } from '../lib/format';
import {
  buildAudience,
  CAMPAIGN_STEPS,
  campaignScheduleDate,
  estimateDurationMinutes,
  evaluatePolicy,
  findPolicy,
} from '../lib/campaign';
import {
  DELIVERY_LABELS,
  ELIGIBILITY_LABELS,
  QUEUE_STATE_LABELS,
  SUBMISSION_LABELS,
  queueSummary,
  recipientsForCampaign,
} from '../lib/campaignEngine';
import { isNativeApp } from '../services/smsGateway';

const QUEUE_LABELS: Record<CampaignQueueState, string> = {
  pending: 'در انتظار شروع',
  running: 'در حال اجرا',
  paused: 'متوقف',
  completed: 'تکمیل‌شده',
  failed: 'ناموفق',
  cancelled: 'لغوشده',
};

const PAGE_SIZE = 25;

export default function CampaignDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    campaigns,
    contacts,
    sims,
    suppression,
    setCampaignQueue,
    removeCampaign,
    campaignRecipients,
    archiveEvents,
  } = useApp();
  const { notify } = useToast();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [page, setPage] = useState(0);

  const campaign = campaigns.find((c) => c.id === id);
  const analysis = useMemo(
    () => (campaign ? buildAudience(campaign, contacts, suppression) : null),
    [campaign, contacts, suppression],
  );
  const recipients = useMemo(
    () => (campaign ? recipientsForCampaign(campaignRecipients, campaign.id) : []),
    [campaign, campaignRecipients],
  );
  const summary = useMemo(
    () => (campaign ? queueSummary(campaignRecipients, campaign.id) : null),
    [campaign, campaignRecipients],
  );
  const campaignArchiveCount = useMemo(
    () => archiveEvents.filter((e) => campaign && e.campaignId === campaign.id).length,
    [archiveEvents, campaign],
  );

  if (!campaign || !analysis || !summary) {
    return (
      <Card>
        <EmptyState
          tone="campaigns"
          icon={<Send size={22} />}
          title="کمپین پیدا نشد"
          description="این کمپین حذف شده یا نشانی آن درست نیست."
          action={<Button onClick={() => navigate('/campaigns')}>بازگشت به کمپین‌ها</Button>}
        />
      </Card>
    );
  }

  const sim = sims.find((s) => s.id === campaign.simId) ?? null;
  const policy = findPolicy(sim);
  const gate = evaluatePolicy(policy, analysis.eligible.length, campaignScheduleDate(campaign));
  const estimate = smsEstimate(campaign.messageText);
  const duration = estimateDurationMinutes(analysis.eligible.length, campaign.schedule.intervalMin);
  const start = campaignScheduleDate(campaign);
  const end = new Date(start.getTime() + duration * 60000);
  const finishedCount = summary.finished + summary.cancelled;
  const progress = summary.total > 0 ? Math.min(100, Math.round((finishedCount / summary.total) * 100)) : 0;
  const canEdit = ['draft', 'scheduled', 'paused'].includes(campaign.status);
  const canStart = ['scheduled', 'paused'].includes(campaign.status) && Boolean(campaign.approvedAt);
  const canPause = campaign.status === 'running';
  const canCancel = ['scheduled', 'running', 'paused'].includes(campaign.status);
  const pageCount = Math.max(1, Math.ceil(recipients.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageItems = recipients.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const native = isNativeApp();

  const startCampaign = () => {
    if (!native) {
      notify('ارسال واقعی فقط در برنامه اندروید ممکن است. در مرورگر می‌توانید کمپین را آماده و زمان‌بندی کنید.', 'error');
      return;
    }
    if (!isWithinSendWindow(new Date(), 'campaign')) {
      notify(`ارسال فقط از ساعت ${SEND_WINDOW_LABEL} مجاز است.`, 'error');
      return;
    }
    setCampaignQueue(campaign.id, 'start');
    notify('اجرای کمپین آغاز شد.', 'info');
  };

  return (
    <div className="animate-fade">
      <Link to="/campaigns" className="mb-3 inline-flex h-11 items-center gap-1.5 rounded-[14px] pl-2 pr-3 text-[14px] text-ink/75 hover:bg-forest/5">
        <ArrowRight size={17} /> کمپین‌ها
      </Link>

      <div className="relative mb-5 overflow-hidden rounded-[24px] border border-campaigns/25 bg-campaigns-soft px-4 py-4 sm:px-5 sm:py-5">
        <SectionPattern className="pointer-events-none absolute -left-10 -top-12 h-44 w-44 text-campaigns opacity-[0.08]" />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[16px] bg-campaigns text-white shadow-sm" aria-hidden>
              <Send size={22} />
            </span>
            <div className="min-w-0">
              <h1 className="text-[22px] font-bold leading-8 text-ink sm:text-[22px]">{campaign.title || 'بدون عنوان'}</h1>
              <p className="mt-1 text-[14px] leading-6 text-ink/80 sm:text-[16px]">{campaign.purpose || 'بدون هدف ثبت‌شده'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <DateTile date={campaign.schedule.startDate} tone="campaigns" size="sm" />
            <CampaignStatusBadge status={campaign.status} />
          </div>
        </div>

        <div className="relative mt-4 flex flex-wrap gap-1.5">
          {canEdit && (
            <Link to={`/campaigns/${campaign.id}/edit`}>
              <Button size="sm" variant="outline" icon={<Pencil size={14} />}>ویرایش مراحل</Button>
            </Link>
          )}
          {canStart && (
            <Button size="sm" icon={<Play size={14} />} onClick={startCampaign}>
              {campaign.status === 'paused' ? 'ادامه اجرا' : 'شروع اجرا'}
            </Button>
          )}
          {canPause && (
            <Button
              size="sm"
              variant="secondary"
              icon={<Pause size={14} />}
              onClick={() => {
                setCampaignQueue(campaign.id, 'pause');
                notify('اجرا متوقف شد.', 'info');
              }}
            >
              توقف موقت
            </Button>
          )}
          {canCancel && (
            <Button size="sm" variant="ghost" className="!text-error" icon={<XCircle size={14} />} onClick={() => setConfirmCancel(true)}>
              لغو کمپین
            </Button>
          )}
          {campaign.status === 'draft' && (
            <Button size="sm" variant="ghost" className="!text-error" icon={<Trash2 size={14} />} onClick={() => setConfirmDelete(true)}>
              حذف پیش‌نویس
            </Button>
          )}
        </div>
      </div>

      {!native && (
        <div className="mt-3">
          <Callout tone="warning" icon={<AlertTriangle size={16} />} title="ارسال واقعی در مرورگر ممکن نیست">
            می‌توانید کمپین را بسازید، بازبینی و زمان‌بندی کنید. ارسال پیامک با سیم‌کارت فقط در برنامه اندروید انجام می‌شود؛ اگر کمپین در مرورگر شروع شود، موتور ارسال آن را متوقف می‌کند و هیچ مخاطبی را ناموفق ثبت نمی‌کند.
          </Callout>
        </div>
      )}

      {/* queue */}
      {campaign.approvedAt && (
        <Card className="relative mt-4 overflow-hidden p-4">
          <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-campaigns/70" aria-hidden />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-[11px] bg-campaigns-soft text-campaigns" aria-hidden>
                <Send size={16} />
              </span>
              <p className="text-[16px] font-semibold">صف ارسال</p>
            </div>
            <Badge tone={campaign.queueState === 'running' ? 'info' : campaign.queueState === 'paused' ? 'warning' : campaign.queueState === 'completed' ? 'success' : campaign.queueState === 'failed' || campaign.queueState === 'cancelled' ? 'error' : 'neutral'}>
              {QUEUE_LABELS[campaign.queueState]}
            </Badge>
          </div>
          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between text-[14px] text-muted">
              <span>پیشرفت صف ماندگار</span>
              <span className="ltr">{digitsFa(progress)}%</span>
            </div>
            <Progress
              value={progress}
              tone={campaign.status === 'completed' ? 'success' : 'campaigns'}
              label={`پیشرفت ارسال کمپین «${campaign.title}»`}
            />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-1.5 text-center sm:grid-cols-4">
            {[
              { label: 'در صف', value: summary.queued + summary.paused, tone: 'text-muted' },
              { label: 'ارسال‌شده', value: summary.sent, tone: 'text-evergreen' },
              { label: DELIVERY_LABELS.DELIVERED, value: summary.delivered, tone: 'text-success' },
              { label: 'ارسال ناموفق', value: summary.failed, tone: 'text-error' },
              { label: 'نتیجه نامشخص', value: summary.unknown, tone: 'text-warning' },
              { label: DELIVERY_LABELS.UNDELIVERABLE, value: summary.undeliverable, tone: 'text-error' },
              { label: DELIVERY_LABELS.PARTIAL_DELIVERY, value: summary.partial, tone: 'text-warning' },
              { label: 'در انتظار تحویل', value: summary.deliveryPending, tone: 'text-muted' },
            ].map((s) => (
              <div key={s.label} className="rounded-[12px] bg-campaigns-soft/50 px-1 py-2">
                <p className={`ltr text-[16px] font-semibold ${s.tone}`}>{digitsFa(s.value)}</p>
                <p className="mt-0.5 text-[12px] leading-4 text-muted">{s.label}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] leading-5 text-muted">
              «ارسال‌شده» یعنی درخواست ارسال پذیرفته شده و با «تحویل تأییدشده» یکسان نیست. هر تلاش و هر بخش پیامک جداگانه ثبت می‌شود.
            </p>
            {(summary.failed + summary.undeliverable + summary.partial + summary.unknown + summary.deliveryUnknown) > 0 && (
              <Link to={`/archive?campaign=${campaign.id}`} className="inline-flex min-h-[44px] items-center text-[14px] font-medium text-tools underline">
                بایگانی نتایج ناموفق ({digitsFa(campaignArchiveCount)})
              </Link>
            )}
          </div>
        </Card>
      )}

      {/* compliance */}
      <div className="mt-3">
        {gate.allowed ? (
          <Callout tone="success" icon={<ShieldCheck size={16} />} title={gate.title}>{gate.detail}</Callout>
        ) : (
          <Callout tone="warning" icon={<ShieldAlert size={16} />} title={gate.title}>
            {gate.detail}{' '}
            <Link to="/compliance" className="font-medium underline">مشاهده قواعد اپراتور</Link>
          </Callout>
        )}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card className="relative overflow-hidden p-4">
          <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-campaigns/70" aria-hidden />
          <div className="mb-2.5 flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-[11px] bg-campaigns-soft text-campaigns" aria-hidden>
              <CalendarClock size={16} />
            </span>
            <p className="text-[16px] font-semibold">مشخصات کمپین</p>
          </div>
          <div className="space-y-2 text-[14px]">
            <Info icon={<Smartphone size={14} />} label="سیم‌کارت" value={sim ? `سیم ${digitsFa(sim.slot)} — ${sim.operator} ${sim.lineType}` : 'انتخاب نشده'} />
            <Info icon={<CalendarClock size={14} />} label="شروع" value={formatJalali(start.toISOString(), true)} />
            <Info icon={<Clock size={14} />} label="فاصله / پایان تقریبی" value={`هر ${digitsFa(campaign.schedule.intervalMin)} دقیقه • ${formatJalali(end.toISOString(), true)}`} />
            <Info icon={<Users size={14} />} label="مخاطبان واجد شرایط" value={`${digitsFa(summary.total || analysis.eligible.length)} از ${digitsFa(analysis.totalRaw)}`} />
            <Info icon={<Send size={14} />} label="بخش پیامک" value={`${digitsFa(estimate.segments)} بخش • ${digitsFa(estimate.chars)} نویسه`} />
            <Info icon={<ShieldCheck size={14} />} label="قاعده اپراتور" value={policy ? <PolicyStatusBadge status={policy.status} /> : 'ثبت نشده'} />
            {campaign.dailyCap != null && <Info icon={<Clock size={14} />} label="سقف روزانه کمپین" value={`${digitsFa(campaign.dailyCap)} مخاطب`} />}
          </div>
          {campaign.notes && <p className="mt-3 rounded-[12px] bg-warm px-2.5 py-2 text-[14px] leading-6 text-muted">{campaign.notes}</p>}
        </Card>

        <Card className="relative overflow-hidden p-4">
          <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-campaigns/70" aria-hidden />
          <div className="mb-2.5 flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-[11px] bg-campaigns-soft text-campaigns" aria-hidden>
              <Send size={16} />
            </span>
            <p className="text-[16px] font-semibold">پیش‌نمایش متن</p>
          </div>
          <div className="rounded-[13px] bg-forest px-3 py-2.5 text-[14px] leading-7 text-white">
            <p className="whitespace-pre-wrap break-words">
              {campaign.messageText
                ? renderTemplate(campaign.messageText, {
                    firstName: analysis.eligible[0]?.name?.split(' ')[0] ?? 'سارا',
                    lastName: analysis.eligible[0]?.name?.split(' ')[1] ?? 'احمدی',
                    city: 'اصفهان',
                    business: 'گالری آفتاب',
                  })
                : 'متن ثبت نشده است.'}
            </p>
          </div>
          <p className="mt-2 text-[12px] leading-5 text-muted">نمونه با متغیرهای شخصی‌سازی پر شده است. پیش‌نمایش تخمینی است.</p>

          <div className="mt-3 grid grid-cols-2 gap-1.5 text-[14px]">
            <div className="rounded-[12px] border border-campaigns/20 bg-campaigns-soft/40 p-2">
              <span className="text-muted">تکراری</span>
              <p className="ltr font-semibold">{digitsFa(analysis.duplicates.length)}</p>
            </div>
            <div className="rounded-[12px] border border-campaigns/20 bg-campaigns-soft/40 p-2">
              <span className="text-muted">لغو عضویت / عدم ارسال</span>
              <p className="ltr font-semibold">{digitsFa(analysis.unsubscribed.length + analysis.suppressed.length)}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* recipient queue table (paginated) */}
      {recipients.length > 0 && (
        <Card className="mt-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[14px] font-semibold">وضعیت مخاطبان صف</p>
            <Badge tone="neutral">{digitsFa(recipients.length)} مخاطب</Badge>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-right text-[14px]">
              <thead className="text-muted">
                <tr className="border-b border-line">
                  <th className="py-1.5 font-medium">ردیف</th>
                  <th className="py-1.5 font-medium">شماره</th>
                  <th className="py-1.5 font-medium">صف</th>
                  <th className="py-1.5 font-medium">ارسال</th>
                  <th className="py-1.5 font-medium">تحویل</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((r) => (
                  <tr key={r.id} className="border-b border-line/70 last:border-0">
                    <td className="ltr py-2 text-muted">{r.rowNumber != null ? digitsFa(r.rowNumber) : '—'}</td>
                    <td className="py-2">
                      <span className="ltr block">{formatPhone(r.phoneNormalized ?? r.phoneOriginal)}</span>
                      <span className="block max-w-[140px] truncate text-[12px] text-muted">{r.name || ELIGIBILITY_LABELS[r.eligibility]}</span>
                    </td>
                    <td className="py-2">{r.eligibility !== 'VALID' ? ELIGIBILITY_LABELS[r.eligibility] : QUEUE_STATE_LABELS[r.queueState]}</td>
                    <td className="py-2">
                      {SUBMISSION_LABELS[r.submissionState]}
                      {r.lastError && <span className="mt-0.5 block max-w-[150px] truncate text-[12px] text-error" title={r.lastError}>{r.lastError}</span>}
                    </td>
                    <td className="py-2">{DELIVERY_LABELS[r.deliveryState]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pageCount > 1 && (
            <div className="mt-3 flex items-center justify-between text-[14px] text-muted">
              <span>صفحه {digitsFa(currentPage + 1)} از {digitsFa(pageCount)} • نمایش {digitsFa(pageItems.length)} از {digitsFa(recipients.length)}</span>
              <div className="flex gap-1.5">
                <Button size="sm" variant="outline" disabled={currentPage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>قبلی</Button>
                <Button size="sm" variant="outline" disabled={currentPage >= pageCount - 1} onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}>بعدی</Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* steps */}
      <Card className="relative mt-3 overflow-hidden p-4">
        <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-campaigns/70" aria-hidden />
        <p className="mb-2 text-[16px] font-semibold">مراحل کمپین</p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {CAMPAIGN_STEPS.map((s, i) => {
            const done = i + 1 < campaign.step;
            const current = i + 1 === campaign.step;
            return (
              <div key={s} className={`flex items-center gap-1.5 rounded-[12px] px-2 py-1.5 text-[14px] ${current ? 'bg-campaigns-soft font-medium text-campaigns' : done ? 'text-success' : 'text-muted'}`}>
                {done ? <CheckCircle2 size={12} /> : current ? <Clock size={12} /> : <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />}
                <span className="truncate">{digitsFa(i + 1)}. {s}</span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* events */}
      <Card className="relative mt-3 overflow-hidden p-4">
        <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-campaigns/70" aria-hidden />
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[16px] font-semibold">تاریخچه قابل حسابرسی</p>
          <Badge tone="neutral">{digitsFa(campaign.events.length)} رویداد</Badge>
        </div>
        <ol className="relative space-y-2.5 border-r border-line pr-3">
          {[...campaign.events].reverse().slice(0, 60).map((ev) => (
            <li key={ev.id} className="relative">
              <span className="absolute -right-[17px] top-1.5 h-2 w-2 rounded-full bg-campaigns/70" />
              <p className="text-[14px]">{ev.message}</p>
              <p className="ltr text-right text-[12px] text-muted">{formatJalali(ev.at, true)}</p>
            </li>
          ))}
        </ol>
      </Card>

      <div className="mt-3">
        <Callout tone="neutral" icon={<AlertTriangle size={16} />} title="یادآوری صداقت گزارش">
          «ارسال‌شده» و «تحویل تأییدشده» دو وضعیت جدا هستند. اگر گوشی یا اپراتور گزارش تحویل ندهد، پیام در انتظار گزارش می‌ماند و یارمک آن را تحویل‌شده اعلام نمی‌کند.
        </Callout>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => {
          setCampaignQueue(campaign.id, 'cancel');
          notify('کمپین لغو شد.', 'info');
        }}
        title="لغو کمپین"
        description="مخاطبان در صف لغو می‌شوند و ارسال‌های در حال انجام بدون ارسال دوباره تعیین تکلیف می‌شوند. این رویداد در تاریخچه می‌ماند."
        confirmLabel="لغو کن"
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          const result = await removeCampaign(campaign.id);
          if (!result.ok) {
            notify(result.error ?? 'حذف کمپین ناموفق بود.', 'error');
            return;
          }
          notify('پیش‌نویس حذف شد.');
          navigate('/campaigns');
        }}
        title="حذف پیش‌نویس"
        description="این پیش‌نویس و تاریخچه آن از حافظه محلی حذف می‌شود."
        confirmLabel="حذف کن"
      />
    </div>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line pb-1.5">
      <span className="flex shrink-0 items-center gap-1.5 text-[14px] text-muted">
        {icon} {label}
      </span>
      <span className="text-left text-[14px] font-medium">{value}</span>
    </div>
  );
}
