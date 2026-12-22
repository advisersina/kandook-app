import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Inbox,
  Lock,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  SquarePen,
  Star,
  Upload,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Button, DateTile, SectionPattern, useToast } from '../components/ui';
import { TONE_STYLE, type SectionTone } from '../components/tones';
import { InstallBanner } from '../components/InstallBanner';
import { SmsPermissionGuide } from '../components/SmsPermissionGuide';
import { CampaignStatusBadge } from '../components/status';
import { digitsFa, formatJalali, formatPhone } from '../lib/format';
import { formatClockTime, formatJalaliDateLong } from '../lib/jalali';
import { buildAudience, evaluatePolicy, findPolicy } from '../lib/campaign';
import { businessToolsEnabled, planOf, proToolsVisible } from '../lib/plan';
import { canProcessPlusQueue, getMissedSendJobs } from '../lib/sendQueue';
import { countDueFollowUps } from '../lib/followUps';
import { upcomingOccasions } from '../lib/occasions';
import { checkSmsPermissions, isNativeApp } from '../services/smsGateway';
import { INBOX_BUCKET_LABELS } from '../lib/inboxClassifier';
import type { Conversation, InboxBucket as Bucket, InboxMeta } from '../lib/types';

interface BucketStyle {
  surface: string;
  text: string;
  iconWrap: string;
  chip: string;
  icon: typeof UserRound;
}

const BUCKET_STYLES: Record<Bucket, BucketStyle> = {
  personal: {
    surface: 'border-inbox-personal/25 bg-inbox-personal-soft',
    text: 'text-inbox-personal',
    iconWrap: 'bg-inbox-personal',
    chip: 'bg-inbox-personal-soft text-inbox-personal',
    icon: UserRound,
  },
  organizational: {
    surface: 'border-inbox-org/25 bg-inbox-org-soft',
    text: 'text-inbox-org',
    iconWrap: 'bg-inbox-org',
    chip: 'bg-inbox-org-soft text-inbox-org',
    icon: Building2,
  },
  advertising: {
    surface: 'border-inbox-ads/30 bg-inbox-ads-soft',
    text: 'text-inbox-ads',
    iconWrap: 'bg-inbox-ads',
    chip: 'bg-inbox-ads-soft text-inbox-ads',
    icon: Megaphone,
  },
};

function quickToneFor(to: string): SectionTone {
  if (to.startsWith('/inbox')) return 'inbox';
  if (to.startsWith('/contacts')) return 'contacts';
  if (to.startsWith('/occasions')) return 'occasions';
  if (to.startsWith('/followups')) return 'gold';
  if (to.startsWith('/campaigns')) return 'campaigns';
  if (to.startsWith('/my-report') || to.startsWith('/reports')) return 'reports';
  return 'tools';
}

type QuickAction = { to: string; label: string; icon: typeof Send; primary?: boolean; proOnly?: boolean };

const QUICK = {
  newMessage: { to: '/inbox/new', label: 'پیام جدید', icon: SquarePen, primary: true },
  newContact: { to: '/contacts/new', label: 'مخاطب جدید', icon: UserPlus },
  importContacts: { to: '/contacts/import', label: 'ورود مخاطب', icon: Upload },
  newCampaign: { to: '/campaigns/new', label: 'کمپین جدید', icon: Send },
  groups: { to: '/contacts?tab=groups', label: 'گروه‌ها', icon: Users },
  bulkImport: { to: '/contacts/bulk-import', label: 'ورود گروهی مخاطب', icon: Users },
  archive: { to: '/archive', label: 'بایگانی ناموفق', icon: Archive },
  occasions: { to: '/occasions', label: 'مناسبت‌ها', icon: CalendarClock },
  queue: { to: '/queue', label: 'صف ارسال', icon: CalendarClock },
  followUps: { to: '/followups', label: 'پیگیری‌ها', icon: Bell, proOnly: true },
  myReport: { to: '/my-report', label: 'گزارش ساده', icon: BarChart3, proOnly: true },
} satisfies Record<string, QuickAction>;

const BASE_QUICK_ACTIONS: QuickAction[] = [
  QUICK.newMessage,
  QUICK.newContact,
  QUICK.importContacts,
  QUICK.groups,
  QUICK.queue,
  QUICK.occasions,
];

const ADVANCED_QUICK_ACTIONS: QuickAction[] = [QUICK.newCampaign, QUICK.bulkImport, QUICK.archive];

function faNumber(value: number, max = 999): string {
  return value > max ? `${digitsFa(max)}+` : value.toLocaleString('fa-IR');
}

function recentTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const time = date.getTime();
  if (time >= todayStart) {
    return digitsFa(`${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`);
  }
  if (time >= todayStart - 86400000) return 'دیروز';
  return formatJalali(iso);
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function SectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="min-w-0 text-[18px] font-bold leading-7 text-ink">{title}</h2>
      {action}
    </div>
  );
}

function BucketCard({ bucket, unread }: { bucket: Bucket; unread: number }) {
  const style = BUCKET_STYLES[bucket];
  const Icon = style.icon;
  return (
    <Link
      to={`/inbox?view=${bucket}`}
      aria-label={`${INBOX_BUCKET_LABELS[bucket]}، ${unread.toLocaleString('fa-IR')} پیام خوانده‌نشده`}
      className={`relative flex min-h-[124px] min-w-0 flex-col justify-between overflow-hidden rounded-[20px] border p-3 transition hover:brightness-[0.99] active:scale-[0.98] ${style.surface}`}
    >
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-[12px] text-white ${style.iconWrap}`}>
        <Icon size={18} strokeWidth={2} />
      </span>
      <div className="mt-2">
        <p className="text-[28px] font-extrabold leading-8 text-ink">{faNumber(unread)}</p>
        <p className={`mt-0.5 line-clamp-2 text-[12px] font-semibold leading-5 ${style.text}`}>
          {INBOX_BUCKET_LABELS[bucket]}
        </p>
        <p className="text-[12px] leading-4 text-muted">خوانده‌نشده</p>
      </div>
      <span aria-hidden className={`absolute inset-x-4 -bottom-px h-1 rounded-t-full ${style.iconWrap}`} />
    </Link>
  );
}

function QuickTile({
  to,
  label,
  icon: Icon,
  primary = false,
  proAccent = false,
}: {
  to: string;
  label: string;
  icon: typeof Send;
  primary?: boolean;
  proAccent?: boolean;
}) {
  return (
    <Link
      to={to}
      className={`flex min-h-[88px] min-w-0 flex-col items-center justify-center gap-2 rounded-card border px-2 py-3 text-center transition active:scale-[0.98] ${
        primary
          ? 'border-forest bg-forest text-white shadow-[0_10px_24px_-18px_rgba(0,77,64,0.9)]'
          : 'border-line bg-card text-ink shadow-card hover:border-evergreen/40'
      }`}
    >
      <span
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] ${
          primary
            ? 'bg-white/10 text-white'
            : proAccent
              ? 'bg-gold-soft text-gold-ink'
              : `${TONE_STYLE[quickToneFor(to)].soft} ${TONE_STYLE[quickToneFor(to)].icon}`
        }`}
      >
        <Icon size={21} strokeWidth={1.9} />
      </span>
      <span className="line-clamp-2 text-[14px] font-medium leading-5">{label}</span>
    </Link>
  );
}

function RecentRow({ conversation: c, meta }: { conversation: Conversation; meta: InboxMeta }) {
  const style = BUCKET_STYLES[meta.bucket];
  const Icon = style.icon;
  const last = c.messages[c.messages.length - 1];
  const name = c.name?.trim() || formatPhone(c.phone) || 'ناشناس';
  const unread = c.unread > 0;
  return (
    <Link
      to={`/inbox/${c.id}`}
      className="grid min-h-[88px] grid-cols-[44px_minmax(0,1fr)_auto] items-start gap-3 px-3.5 py-3 transition hover:bg-warm active:bg-warm"
    >
      <span
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] ${style.chip} ${
          meta.bucket === 'personal' ? 'text-[16px] font-bold' : ''
        }`}
        aria-hidden
      >
        {meta.bucket === 'personal' ? name.slice(0, 1) || '؟' : <Icon size={20} strokeWidth={1.9} />}
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <p className={`min-w-0 truncate text-[16px] leading-6 text-ink ${unread ? 'font-semibold' : 'font-medium'}`}>
            {name}
          </p>
          {meta.priority && (
            <Star size={15} className="shrink-0 fill-warning text-warning" aria-label="پیام مهم" />
          )}
        </div>
        <p className={`mt-0.5 truncate text-[14px] leading-6 text-muted ${unread ? 'font-medium' : ''}`}>
          {last?.body || 'بدون پیام'}
        </p>
        <span className={`mt-1.5 inline-flex min-h-[24px] items-center rounded-[8px] px-2 py-0.5 text-[12px] font-medium leading-5 ${style.chip}`}>
          {INBOX_BUCKET_LABELS[meta.bucket]}
        </span>
      </div>
      <div className="flex min-w-[44px] flex-col items-end gap-1.5">
        <span className="whitespace-nowrap text-[14px] leading-5 text-muted">{recentTime(c.updatedAt)}</span>
        {unread && (
          <span
            className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-full px-1.5 text-[12px] font-semibold leading-6 text-white ${style.iconWrap}`}
            aria-label={`${c.unread.toLocaleString('fa-IR')} پیام خوانده‌نشده`}
          >
            {faNumber(c.unread, 99)}
          </span>
        )}
      </div>
    </Link>
  );
}

export default function HomePage() {
  const {
    contacts,
    conversations,
    campaigns,
    occasions,
    sims,
    syncSims,
    inboxOf,
    suppression,
    settings,
    followUps,
    sendJobs,
    requeueMissedSendJobs,
  } = useApp();
  const { notify } = useToast();
  const now = useNow();
  const ownerName = settings.ownerName?.trim();
  const simpleMode = !businessToolsEnabled(settings, now);
  const showProTools = proToolsVisible(settings, now);
  const proAccent = planOf(settings, now) === 'pro';
  const dueFollowUps = countDueFollowUps(followUps, canProcessPlusQueue(settings, now), now);
  const missedSendJobs = useMemo(() => getMissedSendJobs(sendJobs), [sendJobs]);
  const quickActions: QuickAction[] = [...BASE_QUICK_ACTIONS, ...(showProTools ? [QUICK.followUps, QUICK.myReport] : [])];
  const upcoming = upcomingOccasions({ occasions, contacts, days: 14 });
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const native = isNativeApp();
  const [smsPermission, setSmsPermission] = useState<boolean | null>(native ? null : true);

  useEffect(() => {
    if (!native) {
      setSmsPermission(true);
      return;
    }
    let alive = true;
    void checkSmsPermissions()
      .then((permission) => {
        if (alive) setSmsPermission(Boolean(permission.sms && permission.phone));
      })
      .catch(() => {
        if (alive) setSmsPermission(false);
      });
    return () => {
      alive = false;
    };
  }, [native]);

  const enableSms = async () => {
    setSyncing(true);
    const result = await syncSims();
    if (native) {
      const permission = await checkSmsPermissions();
      setSmsPermission(Boolean(permission.sms && permission.phone));
    }
    setSyncing(false);
    if (result.ok) notify(`${result.count.toLocaleString('fa-IR')} سیم‌کارت شناسایی شد.`, 'success');
    else notify(result.error ?? 'خواندن سیم‌کارت ناموفق بود.', 'error');
  };

  const active = useMemo(() => conversations.filter((c) => !c.archived), [conversations]);
  const metaById = useMemo(() => {
    const map = new Map<string, InboxMeta>();
    active.forEach((c) => map.set(c.id, inboxOf(c)));
    return map;
  }, [active, inboxOf]);

  const bucketCounts = useMemo(() => {
    const result: Record<Bucket, { unread: number; total: number }> = {
      personal: { unread: 0, total: 0 },
      organizational: { unread: 0, total: 0 },
      advertising: { unread: 0, total: 0 },
    };
    active.forEach((c) => {
      const meta = metaById.get(c.id);
      if (!meta) return;
      result[meta.bucket].unread += c.unread;
      result[meta.bucket].total += 1;
    });
    return result;
  }, [active, metaById]);

  const priority = useMemo(
    () => active.filter((c) => metaById.get(c.id)?.priority),
    [active, metaById],
  );
  const priorityUnread = priority.reduce((sum, c) => sum + c.unread, 0);
  const unread = active.reduce((sum, c) => sum + c.unread, 0);
  const activeBucketCount = Object.values(bucketCounts).filter((bucket) => bucket.total > 0).length;

  const activeCampaigns = campaigns.filter((c) => ['scheduled', 'running', 'paused'].includes(c.status));
  const selectedSim = sims.find((s) => s.selected) ?? sims[0] ?? null;
  const recent = [...active]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 5);
  const nextCampaign = [...campaigns]
    .filter((c) => ['scheduled', 'running', 'paused'].includes(c.status))
    .sort((a, b) => a.schedule.startDate.localeCompare(b.schedule.startDate))[0];
  const policy = findPolicy(selectedSim);
  const gate = evaluatePolicy(policy, nextCampaign ? buildAudience(nextCampaign, contacts, suppression).eligible.length : 0);
  const showPermissionButton = native && smsPermission === false;

  const retryMissedSends = () => {
    const result = requeueMissedSendJobs();
    if (result.ok) notify('نوبت‌های عقب‌افتاده دوباره در صف قرار گرفتند.', 'success');
    else notify(result.error ?? 'تلاش دوباره ناموفق بود.', 'error');
  };

  const subtitle =
    unread > 0
      ? `${faNumber(unread)} پیام خوانده‌نشده در ${faNumber(activeBucketCount)} صندوق`
      : active.length > 0
        ? 'همه پیام‌ها خوانده شده‌اند'
        : 'پیامی خوانده‌نشده ندارید';

  const hasTodayItems = dueFollowUps > 0 || priorityUnread > 0;

  return (
    <div className="animate-fade bg-forest lg:bg-transparent">
      <div className="home-content-bottom rounded-t-[24px] bg-warm px-4 pt-4 lg:rounded-none lg:bg-transparent lg:p-0">
        <div className="mx-auto w-full max-w-[560px] lg:max-w-none">
          <section
            className="relative mb-5 overflow-hidden rounded-[24px] bg-gradient-to-bl from-forest via-forest to-night p-4 text-white shadow-[0_18px_40px_-28px_rgba(0,53,45,0.9)] sm:p-5"
            aria-label="خلاصه امروز"
          >
            <SectionPattern className="pointer-events-none absolute -left-10 -top-12 h-52 w-52 text-white opacity-[0.10]" />
            <div className="relative">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[12px] leading-5 text-white/70">
                    <CalendarDays size={14} aria-hidden />
                    <span className="truncate">{formatJalaliDateLong(now)}</span>
                  </p>
                  <h1 className="mt-1.5 text-[22px] font-bold leading-8 sm:text-[22px]">
                    سلام{ownerName ? `، ${ownerName}` : ''}
                  </h1>
                  <p className="mt-1 text-[14px] leading-6 text-white/80 sm:text-[16px]">{subtitle}</p>
                </div>
                <div
                  className="shrink-0 rounded-[16px] border border-white/15 bg-white/10 px-3 py-2 text-center"
                  aria-label="ساعت"
                >
                  <p className="ltr text-[18px] font-bold leading-6">{formatClockTime(now)}</p>
                  <p className="mt-0.5 text-[12px] leading-4 text-white/65">ساعت</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  to="/inbox/new"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[14px] bg-card px-4 py-2 text-[14px] font-semibold text-forest transition hover:bg-white active:scale-[0.98]"
                >
                  <SquarePen size={17} /> نوشتن پیام
                </Link>
                <Link
                  to="/inbox"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[14px] border border-white/25 bg-white/10 px-4 py-2 text-[14px] font-medium text-white transition hover:bg-white/20 active:scale-[0.98]"
                >
                  <Inbox size={17} /> صندوق پیام‌ها
                </Link>
              </div>
            </div>
          </section>

          <InstallBanner />
          <SmsPermissionGuide open={guideOpen} onClose={() => setGuideOpen(false)} />

          {missedSendJobs.length > 0 && (
            <section
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-warning/35 bg-warning/10 p-3.5"
              aria-label="ارسال‌های عقب‌افتاده"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-warning/20 text-warning">
                  <CalendarClock size={19} />
                </span>
                <div className="min-w-0">
                  <p className="text-[16px] font-semibold leading-6 text-ink">
                    {missedSendJobs.length.toLocaleString('fa-IR')} ارسال عقب افتاد
                  </p>
                  <p className="text-[14px] leading-6 text-muted">
                    برنامه در زمان ارسال باز نبود. با «تلاش دوباره» همین نوبت‌ها به صف برمی‌گردند.
                  </p>
                </div>
              </div>
              <Button size="sm" variant="outline" icon={<RefreshCw size={15} />} onClick={retryMissedSends}>
                تلاش دوباره
              </Button>
            </section>
          )}

          <section className="mb-5" aria-label="صندوق‌های پیام">
            <SectionHeading
              title="صندوق‌ها"
              action={
                <Link
                  to="/inbox?view=all"
                  className="flex min-h-[44px] shrink-0 items-center gap-0.5 text-[14px] font-medium text-inbox-personal"
                >
                  همه پیام‌ها
                  <ChevronLeft size={16} />
                </Link>
              }
            />
            <div className="grid grid-cols-3 gap-2">
              {(['personal', 'organizational', 'advertising'] as Bucket[]).map((bucket) => (
                <BucketCard key={bucket} bucket={bucket} unread={bucketCounts[bucket].unread} />
              ))}
            </div>
          </section>

          <section className="mb-5" aria-label="کارهای امروز">
            <SectionHeading title="امروز" />
            {hasTodayItems ? (
              <div className="space-y-2">
                {dueFollowUps > 0 && (
                  <Link
                    to="/followups"
                    className="flex min-h-[72px] items-center gap-3 rounded-[18px] border border-gold/30 bg-gold-soft/60 p-3.5 transition active:scale-[0.99]"
                  >
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-gold-ink text-white">
                      <Bell size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] font-semibold leading-6 text-ink">پیگیری‌های سررسیده</p>
                      <p className="text-[14px] leading-6 text-muted">
                        {faNumber(dueFollowUps)} پیگیری منتظر تأیید شماست
                      </p>
                    </div>
                    <ChevronLeft size={18} className="shrink-0 text-gold-ink" />
                  </Link>
                )}
                {priorityUnread > 0 && (
                  <Link
                    to="/inbox?view=priority"
                    className="flex min-h-[72px] items-center gap-3 rounded-[18px] border border-inbox-personal/25 bg-inbox-personal-soft p-3.5 transition active:scale-[0.99]"
                  >
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-inbox-personal text-white">
                      <Star size={20} fill="currentColor" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] font-semibold leading-6 text-inbox-personal">پیام‌های مهم</p>
                      <p className="text-[14px] leading-6 text-muted">
                        {faNumber(priorityUnread)} خوانده‌نشده از {faNumber(priority.length)} گفتگو
                      </p>
                    </div>
                    <ChevronLeft size={18} className="shrink-0 text-inbox-personal" />
                  </Link>
                )}
              </div>
            ) : (
              <div className="flex min-h-[56px] items-center gap-2.5 rounded-[18px] border border-line bg-card px-3.5 py-3 text-[14px] text-muted">
                <CheckCircle2 size={20} className="shrink-0 text-inbox-personal" />
                امروز کار فوری ندارید.
              </div>
            )}
          </section>

          <section className="mb-5" aria-label="مناسبت‌های نزدیک">
            <SectionHeading
              title="مناسبت‌های نزدیک"
              action={
                <Link
                  to="/occasions"
                  className="flex min-h-[44px] shrink-0 items-center gap-0.5 text-[14px] font-medium text-occasions"
                >
                  همه مناسبت‌ها
                  <ChevronLeft size={16} />
                </Link>
              }
            />
            {upcoming.length === 0 ? (
              <div className="flex min-h-[56px] items-center gap-2.5 rounded-[18px] border border-line bg-card px-3.5 py-3 text-[14px] text-muted">
                <CalendarDays size={20} className="shrink-0 text-occasions" />
                در ۱۴ روز آینده مناسبت یا سررسیدی ندارید.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {upcoming.slice(0, 4).map((item) => (
                  <Link
                    key={`${item.occasionId}|${item.eventDate}`}
                    to="/occasions"
                    className="flex min-h-[76px] items-center gap-3 rounded-[18px] border border-occasions/20 bg-card p-3 shadow-card transition hover:border-occasions/45 active:scale-[0.99]"
                  >
                    <DateTile date={item.eventDate} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[16px] font-semibold leading-6 text-ink">
                        {item.kind === 'due' ? `${item.title} • ${item.name}` : `تولد ${item.name}`}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] leading-5 text-muted">
                        {formatJalali(`${item.eventDate}T12:00:00`)}
                        {item.kind === 'due' ? ' • یادآوری' : ' • تبریک تولد'}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold leading-5 ${
                        item.daysUntil === 0
                          ? 'bg-occasions text-white'
                          : item.daysUntil <= 2
                            ? 'bg-warning/[0.07] text-warning'
                            : 'bg-occasions-soft text-occasions'
                      }`}
                    >
                      {item.daysUntil === 0 ? 'امروز' : item.daysUntil === 1 ? 'فردا' : `${digitsFa(item.daysUntil)} روز`}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-5">
            <div className="contents lg:block lg:min-w-0 lg:space-y-5">
              <section className="order-3 lg:order-none" aria-label="ابزارها">
                <SectionHeading title="ابزارها" />
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {quickActions.map((action) => (
                    <QuickTile
                      key={action.to}
                      to={action.to}
                      label={action.label}
                      icon={action.icon}
                      primary={action.primary}
                      proAccent={proAccent && Boolean(action.proOnly)}
                    />
                  ))}
                </div>

                {!simpleMode && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setAdvancedOpen((v) => !v)}
                      aria-expanded={advancedOpen}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[12px] px-1 py-2 text-[14px] font-semibold text-muted hover:text-ink"
                    >
                      <span>ابزارهای پیشرفته</span>
                      <ChevronDown size={18} className={`transition ${advancedOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {advancedOpen && (
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {ADVANCED_QUICK_ACTIONS.map((action) => (
                          <QuickTile key={action.to} to={action.to} label={action.label} icon={action.icon} />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>

              <section className="order-4 lg:order-none">
                <SectionHeading
                  title="آخرین پیام‌ها"
                  action={
                    <Link
                      to="/inbox?view=all"
                      className="flex min-h-[44px] shrink-0 items-center gap-0.5 text-[14px] font-medium text-inbox-personal"
                    >
                      همه پیام‌ها
                      <ChevronLeft size={16} />
                    </Link>
                  }
                />
                <div className="overflow-hidden rounded-card border border-line bg-card shadow-card">
                  {recent.length === 0 ? (
                    <div className="flex flex-col items-center px-4 py-8 text-center">
                      <span className="grid h-16 w-16 place-items-center rounded-[20px] bg-inbox-personal-soft text-inbox-personal">
                        <Inbox size={26} strokeWidth={1.8} />
                      </span>
                      <h3 className="mt-3 text-[18px] font-semibold leading-7 text-ink">هنوز پیامی ندارید</h3>
                      <p className="mt-1 max-w-[300px] text-[14px] leading-7 text-muted">
                        پیام‌های دریافتی را در صندوق ببینید یا یک گفتگوی تازه بسازید.
                      </p>
                      <div className="mt-4 flex w-full max-w-[300px] flex-col gap-2">
                        <Link
                          to="/inbox/new"
                          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-forest px-4 py-2 text-[16px] font-semibold text-white transition hover:bg-evergreen active:bg-night"
                        >
                          <SquarePen size={18} />
                          شروع گفتگو
                        </Link>
                        <Link
                          to="/inbox"
                          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-line-strong bg-card px-4 py-2 text-[16px] font-semibold text-forest transition hover:border-evergreen hover:bg-warm"
                        >
                          <Inbox size={18} />
                          رفتن به صندوق
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-line-soft">
                      {recent.map((conversation) => {
                        const meta = metaById.get(conversation.id);
                        return meta ? (
                          <RecentRow key={conversation.id} conversation={conversation} meta={meta} />
                        ) : null;
                      })}
                    </div>
                  )}
                </div>
              </section>
            </div>

            <div className="contents lg:block lg:space-y-5">
              <section className="order-5 lg:order-none" aria-label="وضعیت">
                <SectionHeading
                  title={simpleMode ? 'سیم‌کارت' : `کمپین فعال: ${faNumber(activeCampaigns.length)}`}
                  action={
                    simpleMode ? undefined : (
                      <Link
                        to="/campaigns"
                        className="flex min-h-[44px] shrink-0 items-center gap-0.5 text-[14px] font-medium text-evergreen-strong"
                      >
                        همه کمپین‌ها
                        <ChevronLeft size={16} />
                      </Link>
                    )
                  }
                />

                <div className="space-y-3">
                  <div className="rounded-card border border-line bg-card shadow-card">
                    <Link
                      to="/sims"
                      className="flex min-h-[84px] items-center gap-3 rounded-card p-3.5 transition active:bg-warm"
                    >
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-tools text-white">
                        <Smartphone size={20} strokeWidth={1.8} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[16px] font-semibold leading-6 text-ink">
                          {selectedSim ? `سیم ${selectedSim.slot} — ${selectedSim.operator}` : 'سیم‌کارت انتخابی'}
                        </p>
                        <p className="truncate text-[14px] leading-6 text-muted">
                          {selectedSim
                            ? `${selectedSim.lineType} • ${selectedSim.label}`
                            : 'سیم‌کارتی شناسایی نشده است'}
                        </p>
                      </div>
                      {selectedSim && (
                        <Badge
                          tone={selectedSim.connection === 'active' ? 'success' : 'error'}
                          className="shrink-0"
                        >
                          {selectedSim.connection === 'active' ? 'فعال' : 'غیرفعال'}
                        </Badge>
                      )}
                      <ChevronLeft size={18} className="shrink-0 text-evergreen" />
                    </Link>
                    {showPermissionButton && (
                      <div className="space-y-2 border-t border-line-soft px-3.5 pb-3.5 pt-3">
                        <Button
                          variant="outline"
                          className="w-full"
                          icon={<ShieldCheck size={18} />}
                          loading={syncing}
                          onClick={() => void enableSms()}
                        >
                          فعال‌سازی دسترسی پیامک
                        </Button>
                        <button
                          type="button"
                          onClick={() => setGuideOpen(true)}
                          className="min-h-[44px] w-full rounded-[10px] px-2 py-2 text-center text-[14px] font-medium text-evergreen-strong hover:bg-evergreen-soft"
                        >
                          راهنمای اجازه پیامک
                        </button>
                      </div>
                    )}
                  </div>

                  {!simpleMode && (nextCampaign ? (
                    <Link
                      to={`/campaigns/${nextCampaign.id}`}
                      className="block rounded-card border border-line bg-card p-3.5 shadow-card transition active:bg-warm"
                    >
                      <div className="flex items-start gap-3">
                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-campaigns-soft text-campaigns">
                          <CalendarClock size={20} strokeWidth={1.8} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="min-w-0 flex-1 truncate text-[16px] font-semibold leading-6 text-ink">
                              {nextCampaign.title || 'کمپین بدون عنوان'}
                            </p>
                            <CampaignStatusBadge status={nextCampaign.status} />
                          </div>
                          <p className="mt-1 flex items-center gap-1.5 text-[14px] leading-6 text-muted">
                            <CalendarClock size={15} className="shrink-0" />
                            <span className="truncate">
                              {formatJalali(
                                `${nextCampaign.schedule.startDate}T${nextCampaign.schedule.startTime || '09:00'}:00`,
                              )}
                            </span>
                          </p>
                          <div className="mt-1.5 flex items-start gap-1.5">
                            <ShieldCheck
                              size={16}
                              className={`mt-1 shrink-0 ${gate.allowed ? 'text-success' : 'text-warning'}`}
                            />
                            <p className={`text-[14px] leading-6 ${gate.allowed ? 'text-muted' : 'text-warning'}`}>
                              {gate.allowed
                                ? gate.title
                                : 'قاعده اپراتور تأیید نشده است؛ اجرای کمپین مسدود می‌ماند.'}
                            </p>
                          </div>
                        </div>
                        <ChevronLeft size={18} className="mt-1 shrink-0 text-evergreen" />
                      </div>
                    </Link>
                  ) : (
                    <div className="rounded-card border border-line bg-card p-3.5 shadow-card">
                      <div className="flex min-h-[56px] items-center gap-3">
                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-campaigns-soft text-campaigns">
                          <Send size={20} strokeWidth={1.8} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[16px] font-semibold leading-6 text-ink">کمپین فعالی نیست</p>
                          <p className="text-[14px] leading-6 text-muted">کمپین تازه‌ای بسازید.</p>
                        </div>
                      </div>
                      <Link
                        to="/campaigns/new"
                        className="mt-3 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-forest px-4 py-2 text-[16px] font-semibold text-white transition hover:bg-evergreen active:bg-night"
                      >
                        <Plus size={18} />
                        ساخت کمپین
                      </Link>
                    </div>
                  ))}
                </div>
              </section>

              <p className="order-6 flex items-center justify-center gap-1.5 text-center text-[14px] leading-6 text-muted lg:order-none">
                <Lock size={15} className="shrink-0" />
                داده‌ها فقط روی همین دستگاه ذخیره می‌شود.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
