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
import {
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  EmptyState,
  Progress,
  useToast,
} from '../components/ui';
import { CampaignStatusBadge, PolicyStatusBadge, MESSAGE_STATUS } from '../components/status';
import { digitsFa, formatJalali, renderTemplate, smsEstimate } from '../lib/format';
import {
  buildAudience,
  CAMPAIGN_STEPS,
  campaignProgress,
  campaignScheduleDate,
  estimateDurationMinutes,
  evaluatePolicy,
  findPolicy,
} from '../lib/campaign';

const QUEUE_LABELS = {
  pending: 'در انتظار شروع',
  running: 'در حال اجرا',
  paused: 'متوقف',
  completed: 'تکمیل‌شده',
  failed: 'ناموفق / لغو‌شده',
} as const;

export default function CampaignDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { campaigns, contacts, sims, policies, setCampaignQueue, removeCampaign } = useApp();
  const { notify } = useToast();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const campaign = campaigns.find((c) => c.id === id);
  const analysis = useMemo(() => (campaign ? buildAudience(campaign, contacts) : null), [campaign, contacts]);

  if (!campaign || !analysis) {
    return (
      <Card>
        <EmptyState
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
  const progress = campaignProgress(campaign);
  const canEdit = ['draft', 'scheduled', 'paused'].includes(campaign.status);
  const canStart = ['scheduled', 'paused'].includes(campaign.status) && campaign.approvedAt;
  const canPause = campaign.status === 'running';
  const canCancel = ['scheduled', 'running', 'paused'].includes(campaign.status);
  const pendingCount = Math.max(0, campaign.stats.eligible - campaign.stats.sent - campaign.stats.failed);

  return (
    <div className="animate-fade">
      <Link to="/campaigns" className="mb-3 inline-flex h-11 items-center gap-1.5 rounded-[12px] pl-2 pr-3 text-[12.5px] text-ink/75 hover:bg-forest/5">
        <ArrowRight size={17} /> کمپین‌ها
      </Link>

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[20px] font-bold leading-8">{campaign.title || 'بدون عنوان'}</h1>
          <p className="mt-1 text-[12px] leading-6 text-muted">{campaign.purpose || 'بدون هدف ثبت‌شده'}</p>
        </div>
        <CampaignStatusBadge status={campaign.status} />
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {canEdit && (
          <Link to={`/campaigns/${campaign.id}/edit`}>
            <Button size="sm" variant="outline" icon={<Pencil size={14} />}>ویرایش مراحل</Button>
          </Link>
        )}
        {canStart && (
          <Button
            size="sm"
            icon={<Play size={14} />}
            onClick={() => {
              if (!isWithinSendWindow(new Date())) {
                notify(`ارسال فقط از ساعت ${SEND_WINDOW_LABEL} مجاز است.`, 'error');
                return;
              }
              setCampaignQueue(campaign.id, 'start');
              notify('اجرای شبیه‌سازی آغاز شد.', 'info');
            }}
          >
            {campaign.status === 'paused' ? 'ادامه اجرا' : 'شروع اجرا (شبیه‌سازی)'}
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

      {/* queue */}
      {campaign.approvedAt && (
        <Card className="mt-4 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Send size={16} className="text-evergreen" />
              <p className="text-[13px] font-semibold">صف ارسال (شبیه‌سازی)</p>
            </div>
            <Badge tone={campaign.queueState === 'running' ? 'info' : campaign.queueState === 'paused' ? 'warning' : campaign.queueState === 'completed' ? 'success' : campaign.queueState === 'failed' ? 'error' : 'neutral'}>
              {QUEUE_LABELS[campaign.queueState]}
            </Badge>
          </div>
          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted">
              <span>پیشرفت</span>
              <span className="ltr">{digitsFa(progress)}%</span>
            </div>
            <Progress value={progress} tone={campaign.status === 'completed' ? 'success' : 'forest'} />
          </div>
          <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
            {[
              { label: 'در صف', value: pendingCount, tone: 'text-muted' },
              { label: 'ارسال‌شده', value: campaign.stats.sent, tone: 'text-evergreen' },
              { label: MESSAGE_STATUS.delivered.label, value: campaign.stats.delivered, tone: 'text-success' },
              { label: MESSAGE_STATUS.failed.label, value: campaign.stats.failed, tone: 'text-error' },
            ].map((s) => (
              <div key={s.label} className="rounded-[10px] bg-warm/70 px-1 py-2">
                <p className={`ltr text-[14px] font-semibold ${s.tone}`}>{digitsFa(s.value)}</p>
                <p className="mt-0.5 text-[9.5px] leading-4 text-muted">{s.label}</p>
              </div>
            ))}
          </div>
          <p className="mt-2.5 text-[10px] leading-5 text-muted">
            «ارسال‌شده» یعنی درخواست به صف شبیه‌سازی ثبت شده است و با «تحویل تأییدشده» یکسان نیست.
          </p>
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
        <Card className="p-4">
          <p className="mb-2 text-[12.5px] font-semibold">مشخصات کمپین</p>
          <div className="space-y-2 text-[12px]">
            <Info icon={<Smartphone size={14} />} label="سیم‌کارت" value={sim ? `سیم ${digitsFa(sim.slot)} — ${sim.operator} ${sim.lineType}` : 'انتخاب نشده'} />
            <Info icon={<CalendarClock size={14} />} label="شروع" value={formatJalali(start.toISOString(), true)} />
            <Info icon={<Clock size={14} />} label="فاصله / پایان تقریبی" value={`هر ${digitsFa(campaign.schedule.intervalMin)} دقیقه • ${formatJalali(end.toISOString(), true)}`} />
            <Info icon={<Users size={14} />} label="مخاطبان واجد شرایط" value={`${digitsFa(analysis.eligible.length)} از ${digitsFa(analysis.totalRaw)}`} />
            <Info icon={<Send size={14} />} label="بخش پیامک" value={`${digitsFa(estimate.segments)} بخش • ${digitsFa(estimate.chars)} نویسه`} />
            <Info icon={<ShieldCheck size={14} />} label="قاعده اپراتور" value={policy ? <PolicyStatusBadge status={policy.status} /> : 'ثبت نشده'} />
          </div>
          {campaign.notes && <p className="mt-3 rounded-[10px] bg-warm px-2.5 py-2 text-[11px] leading-6 text-muted">{campaign.notes}</p>}
        </Card>

        <Card className="p-4">
          <p className="mb-2 text-[12.5px] font-semibold">پیش‌نمایش متن</p>
          <div className="rounded-[11px] bg-forest px-3 py-2.5 text-[12px] leading-7 text-white">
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
          <p className="mt-2 text-[10px] leading-5 text-muted">نمونه با متغیرهای شخصی‌سازی پر شده است. پیش‌نمایش تخمینی است.</p>

          <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="rounded-[10px] border border-[#EDE9DC] p-2">
              <span className="text-muted">تکراری</span>
              <p className="ltr font-semibold">{digitsFa(analysis.duplicates.length)}</p>
            </div>
            <div className="rounded-[10px] border border-[#EDE9DC] p-2">
              <span className="text-muted">لغو عضویت / بدون رضایت</span>
              <p className="ltr font-semibold">{digitsFa(analysis.unsubscribed.length + analysis.noConsent.length)}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* steps */}
      <Card className="mt-3 p-4">
        <p className="mb-2 text-[12.5px] font-semibold">مراحل کمپین</p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {CAMPAIGN_STEPS.map((s, i) => {
            const done = i + 1 < campaign.step;
            const current = i + 1 === campaign.step;
            return (
              <div key={s} className={`flex items-center gap-1.5 rounded-[9px] px-2 py-1.5 text-[10.5px] ${current ? 'bg-forest/[0.06] text-forest' : done ? 'text-success' : 'text-muted'}`}>
                {done ? <CheckCircle2 size={12} /> : current ? <Clock size={12} /> : <span className="h-1.5 w-1.5 rounded-full bg-[#D4D0C2]" />}
                <span className="truncate">{digitsFa(i + 1)}. {s}</span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* events */}
      <Card className="mt-3 p-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[12.5px] font-semibold">تاریخچه قابل حسابرسی</p>
          <Badge tone="neutral">{digitsFa(campaign.events.length)} رویداد</Badge>
        </div>
        <ol className="relative space-y-2.5 border-r border-[#EAE6D9] pr-3">
          {[...campaign.events].reverse().map((ev) => (
            <li key={ev.id} className="relative">
              <span className="absolute -right-[17px] top-1.5 h-2 w-2 rounded-full bg-evergreen/60" />
              <p className="text-[11.5px]">{ev.message}</p>
              <p className="ltr text-right text-[10px] text-muted">{formatJalali(ev.at, true)}</p>
            </li>
          ))}
        </ol>
      </Card>

      <div className="mt-3">
        <Callout tone="gold" icon={<AlertTriangle size={16} />} title="یادآوری">
          این صفحه فقط رفتار محصول را شبیه‌سازی می‌کند. هیچ پیامکی به اپراتور ارسال نمی‌شود و وضعیت تحویل واقعی نیست.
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
        description="اجرای این کمپین متوقف و وضعیت آن «لغو‌شده» ثبت می‌شود. این رویداد در تاریخچه می‌ماند."
        confirmLabel="لغو کن"
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          removeCampaign(campaign.id);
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
    <div className="flex items-start justify-between gap-3 border-b border-[#F2EFE4] pb-1.5">
      <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted">
        {icon} {label}
      </span>
      <span className="text-left text-[11.5px] font-medium">{value}</span>
    </div>
  );
}
