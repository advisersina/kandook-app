import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  ChevronLeft,
  Inbox,
  Megaphone,
  MessageSquareText,
  Plus,
  Send,
  ShieldCheck,
  Smartphone,
  Star,
  UserRound,
  Users,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Button, Card, EmptyState, SectionTitle, useToast } from '../components/ui';
import { CampaignStatusBadge, MessageStatusBadge, bucketTone } from '../components/status';
import { formatJalali, relativeTime, smsEstimate } from '../lib/format';
import { buildAudience, campaignProgress, evaluatePolicy, findPolicy } from '../lib/campaign';
import { OverviewStat } from '../components/Layout';
import { isNativeApp } from '../services/smsGateway';
import { INBOX_BUCKET_LABELS } from '../lib/inboxClassifier';
import type { InboxBucket as Bucket } from '../lib/types';

const BUCKETS: { key: Bucket; icon: typeof UserRound; caption: string }[] = [
  { key: 'personal', icon: UserRound, caption: 'از شماره‌های موبایل شخصی' },
  { key: 'organizational', icon: Building2, caption: 'بانک‌ها، اپراتورها و سازمان‌ها' },
  { key: 'advertising', icon: Megaphone, caption: 'پیام‌های انبوه و خدماتی' },
];

export default function HomePage() {
  const { contacts, conversations, campaigns, sims, settings, syncSims, inboxOf, suppression } = useApp();
  const { notify } = useToast();
  const [syncing, setSyncing] = useState(false);

  const enableSms = async () => {
    setSyncing(true);
    const result = await syncSims();
    setSyncing(false);
    if (result.ok) notify(`${result.count.toLocaleString('fa-IR')} سیم‌کارت شناسایی شد.`, 'success');
    else notify(result.error ?? 'خواندن سیم‌کارت ناموفق بود.', 'error');
  };

  const active = conversations.filter((c) => !c.archived);
  const metaById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof inboxOf>>();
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

  const priority = active.filter((c) => metaById.get(c.id)?.priority);
  const priorityUnread = priority.reduce((sum, c) => sum + c.unread, 0);
  const unread = active.reduce((sum, c) => sum + c.unread, 0);
  const eligible = contacts.filter((c) => c.consent === 'granted' && !c.unsubscribed).length;
  const activeCampaigns = campaigns.filter((c) => ['scheduled', 'running', 'paused'].includes(c.status));
  const selectedSim = sims.find((s) => s.selected) ?? sims[0] ?? null;
  const recent = [...active].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 5);
  const nextCampaign = [...campaigns]
    .filter((c) => ['scheduled', 'running', 'paused'].includes(c.status))
    .sort((a, b) => a.schedule.startDate.localeCompare(b.schedule.startDate))[0];
  const policy = findPolicy(selectedSim);
  const gate = evaluatePolicy(policy, nextCampaign ? buildAudience(nextCampaign, contacts, suppression).eligible.length : 0);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'صبح بخیر' : hour < 18 ? 'روز بخیر' : 'شب بخیر';

  return (
    <div className="animate-fade space-y-5">
      <section className="relative overflow-hidden rounded-[22px] bg-forest px-5 py-5 text-white sm:px-7 sm:py-6">
        <svg className="pointer-events-none absolute -left-10 -top-12 h-56 w-56 opacity-[0.14]" viewBox="0 0 96 96" fill="none" aria-hidden>
          <path d="M48 10 L80 28 V64 L48 82 L16 64 V28 Z" stroke="#EAD28A" strokeWidth="2" />
          <path d="M48 22 L70 35 V57 L48 70 L26 57 V35 Z" stroke="#EAD28A" strokeWidth="1.5" />
        </svg>
        <div className="relative">
          <p className="text-[11.5px] font-medium tracking-wide text-softgold/90">MAKDAN • در پیامک، همه‌چیزدان</p>
          <h1 className="mt-1.5 text-[21px] font-bold leading-8 sm:text-[25px]">
            {greeting}
            {settings.ownerName ? `، ${settings.ownerName}` : ''}
          </h1>
          <p className="mt-1 max-w-md text-[12.5px] leading-6 text-white/75">
            صندوق‌ها، مخاطبان و کمپین‌ها یک‌جا و منظم. همه داده‌ها روی همین دستگاه می‌ماند.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/campaigns/new">
              <Button variant="gold" size="sm" icon={<Plus size={16} />}>کمپین جدید</Button>
            </Link>
            <Link to="/inbox/new">
              <Button size="sm" className="!border-white/25 !bg-white/10 !text-white hover:!bg-white/15" icon={<Send size={15} />}>
                ارسال پیام
              </Button>
            </Link>
            <Link to="/inbox">
              <Button size="sm" className="!border-white/25 !bg-transparent !text-white hover:!bg-white/10" icon={<Inbox size={15} />}>
                صندوق پیامک
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <OverviewStat label="پیام خوانده‌نشده" value={unread.toLocaleString('fa-IR')} icon={<Inbox size={16} />} accent />
        <OverviewStat label="پیام‌های مهم" value={priority.length.toLocaleString('fa-IR')} hint={`${priorityUnread.toLocaleString('fa-IR')} خوانده‌نشده`} icon={<Star size={16} />} />
        <OverviewStat label="مخاطب واجد شرایط" value={eligible.toLocaleString('fa-IR')} hint={`از ${contacts.length.toLocaleString('fa-IR')} مخاطب`} icon={<Users size={16} />} />
        <OverviewStat label="کمپین فعال" value={activeCampaigns.length.toLocaleString('fa-IR')} hint={`${campaigns.length.toLocaleString('fa-IR')} کمپین ثبت‌شده`} icon={<Send size={16} />} />
      </section>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="min-w-0 space-y-5 lg:col-span-3">
          {/* Three inbox categories */}
          <section>
            <SectionTitle
              title="صندوق‌های پیام"
              subtitle="دسته‌بندی با چند نشانه: دفترچه مخاطبان، فهرست فرستنده‌ها، متن پیام و سابقه شما"
              action={
                <Link to="/inbox?view=all" className="flex items-center gap-1 text-[12px] font-medium text-evergreen hover:underline">
                  همه پیام‌ها <ChevronLeft size={14} />
                </Link>
              }
            />
            <div className="grid gap-2.5 sm:grid-cols-3">
              {BUCKETS.map(({ key, icon: Icon, caption }) => (
                <Link
                  key={key}
                  to={`/inbox?view=${key}`}
                  className="card group p-4 transition hover:border-evergreen/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`grid h-11 w-11 place-items-center rounded-[13px] ${
                      key === 'personal' ? 'bg-evergreen/10 text-evergreen' : key === 'organizational' ? 'bg-[#1B5E8A]/10 text-[#1B5E8A]' : 'bg-gold/15 text-[#8A6B2C]'
                    }`}>
                      <Icon size={21} strokeWidth={1.8} />
                    </span>
                    <div className="text-left">
                      <p className="text-[22px] font-bold leading-7 text-ink">{bucketCounts[key].unread.toLocaleString('fa-IR')}</p>
                      <p className="text-[10px] text-muted">خوانده‌نشده</p>
                    </div>
                  </div>
                  <p className="mt-3 text-[13.5px] font-semibold text-ink">{INBOX_BUCKET_LABELS[key]}</p>
                  <p className="mt-0.5 min-h-[2.5rem] text-[10.5px] leading-5 text-muted">{caption}</p>
                  <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[10.5px] text-muted">
                    <span>{bucketCounts[key].total.toLocaleString('fa-IR')} گفتگو</span>
                    <span className="inline-flex items-center gap-1 font-medium text-evergreen">مشاهده <ChevronLeft size={13} /></span>
                  </div>
                </Link>
              ))}
            </div>
          </section>

          {/* Priority inbox: a view, not a fourth category */}
          <section>
            <Link
              to="/inbox?view=priority"
              className="flex items-center gap-3 rounded-[16px] border border-forest/15 bg-gradient-to-l from-forest/[0.07] to-card px-4 py-3.5 transition hover:border-forest/35"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] bg-forest text-softgold">
                <Star size={20} strokeWidth={1.9} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-forest">پیام‌های مهم | Priority Inbox</p>
                <p className="mt-0.5 text-[10.5px] leading-5 text-muted">
                  نمای ویژه روی هر سه صندوق: کد تأیید، پیام بانکی، هشدار خدماتی، مخاطب موردعلاقه و علامت‌های دستی شما.
                </p>
              </div>
              <div className="shrink-0 text-left">
                <p className="text-[20px] font-bold leading-6 text-forest">{priorityUnread.toLocaleString('fa-IR')}</p>
                <p className="text-[9.5px] text-muted">خوانده‌نشده</p>
              </div>
              <ChevronLeft size={17} className="shrink-0 text-evergreen" />
            </Link>
          </section>

          {/* recent messages */}
          <section>
            <SectionTitle
              title="آخرین پیام‌ها"
              subtitle="دسته‌بندی خودکار فقط پیشنهاد است؛ شما هر زمان می‌توانید آن را عوض کنید."
              action={
                <Link to="/inbox" className="flex items-center gap-1 text-[12px] font-medium text-evergreen hover:underline">
                  صندوق <ChevronLeft size={14} />
                </Link>
              }
            />
            <Card className="overflow-hidden divide-y divide-line">
              {recent.length === 0 ? (
                <EmptyState
                  icon={<MessageSquareText size={22} />}
                  title="هنوز پیامی ندارید"
                  description="پیام‌های دریافتی از گوشی را در صندوق وارد کنید یا یک گفتگوی تازه بسازید."
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Link to="/inbox"><Button size="sm" variant="outline" icon={<Inbox size={15} />}>رفتن به صندوق</Button></Link>
                      <Link to="/inbox/new"><Button size="sm" icon={<Send size={15} />}>شروع گفتگو</Button></Link>
                    </div>
                  }
                />
              ) : (
                recent.map((c) => {
                  const last = c.messages[c.messages.length - 1];
                  const meta = metaById.get(c.id);
                  if (!meta) return null;
                  return (
                    <Link key={c.id} to={`/inbox/${c.id}`} className="flex min-w-0 items-center gap-3 px-4 py-3 transition hover:bg-warm/60">
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-forest/[0.07] text-[12px] font-semibold text-evergreen">
                        {(c.name || '؟').slice(0, 1)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className={`truncate text-[13px] ${c.unread > 0 ? 'font-semibold' : 'font-medium'}`}>{c.name}</p>
                          {meta.priority && <Star size={12} className="shrink-0 fill-gold text-gold" />}
                          <Badge tone={bucketTone(meta.bucket)} className="!py-0 !text-[9.5px]">{INBOX_BUCKET_LABELS[meta.bucket]}</Badge>
                          {c.unread > 0 && (
                            <span className="ltr mr-auto rounded-full bg-forest px-1.5 text-[10px] font-medium text-white">{c.unread.toLocaleString('fa-IR')}</span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11.5px] text-muted">{last?.body ?? 'بدون پیام'}</p>
                      </div>
                      <span className="shrink-0 whitespace-nowrap text-[10px] text-muted">{relativeTime(c.updatedAt)}</span>
                    </Link>
                  );
                })
              )}
            </Card>
          </section>

          {/* upcoming campaign */}
          <section>
            <SectionTitle
              title="کمپین در پیش رو"
              subtitle="صف ماندگار، ارسال بخشی و ثبت نتیجه هر تلاش"
              action={
                <Link to="/campaigns" className="flex items-center gap-1 text-[12px] font-medium text-evergreen hover:underline">
                  کمپین‌ها <ChevronLeft size={14} />
                </Link>
              }
            />
            {nextCampaign ? (
              <Card className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/campaigns/${nextCampaign.id}`} className="text-[14px] font-semibold hover:text-evergreen">
                      {nextCampaign.title || 'کمپین بدون عنوان'}
                    </Link>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock size={13} /> {formatJalali(`${nextCampaign.schedule.startDate}T${nextCampaign.schedule.startTime}:00`)}
                      </span>
                      <span className="ltr">{smsEstimate(nextCampaign.messageText).segments} SMS</span>
                      <span>هر {nextCampaign.schedule.intervalMin} دقیقه</span>
                    </p>
                  </div>
                  <CampaignStatusBadge status={nextCampaign.status} />
                </div>
                <div className="mt-3 flex items-center gap-2 text-[11px] text-muted">
                  <ShieldCheck size={14} className={gate.allowed ? 'text-success' : 'text-warning'} />
                  <span>{gate.allowed ? gate.title : 'قاعده اپراتور تأیید نشده است؛ اجرای کمپین مسدود می‌ماند.'}</span>
                </div>
              </Card>
            ) : (
              <Card>
                <EmptyState
                  icon={<Send size={22} />}
                  title="کمپین فعالی نیست"
                  description="کمپین فوری سه‌مرحله‌ای یا کمپین حرفه‌ای چندمرحله‌ای بسازید."
                  action={<Link to="/campaigns/new"><Button size="sm" icon={<Plus size={15} />}>ساخت کمپین</Button></Link>}
                />
              </Card>
            )}
          </section>
        </div>

        <div className="min-w-0 space-y-5 lg:col-span-2">
          {/* selected sim */}
          <section>
            <SectionTitle title="سیم‌کارت انتخابی" subtitle="خط واقعی این گوشی برای ارسال" />
            <Card className="p-4">
              {selectedSim ? (
                <>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="grid h-10 w-10 place-items-center rounded-[12px] bg-forest text-softgold">
                        <Smartphone size={19} strokeWidth={1.8} />
                      </div>
                      <div>
                        <p className="text-[13.5px] font-semibold">سیم {selectedSim.slot} — {selectedSim.operator}</p>
                        <p className="text-[11px] text-muted">{selectedSim.lineType} • {selectedSim.label}</p>
                      </div>
                    </div>
                    <Badge tone={selectedSim.connection === 'active' ? 'success' : 'error'}>
                      {selectedSim.connection === 'active' ? 'فعال' : 'غیرفعال'}
                    </Badge>
                  </div>
                  <p className="mt-3 rounded-[10px] bg-warm px-3 py-2 text-[11px] leading-6 text-muted">{selectedSim.lastStatus}</p>
                  <div className="mt-3 flex items-center justify-between text-[11px]">
                    <span className="text-muted">قاعده اپراتور</span>
                    <Badge tone={gate.allowed ? 'success' : 'warning'}>{gate.allowed ? 'تأییدشده' : 'نیازمند بررسی'}</Badge>
                  </div>
                  <Link to="/sims" className="mt-3 flex items-center justify-between rounded-[11px] border border-line px-3 py-2.5 text-[12px] text-evergreen hover:border-evergreen/40">
                    مدیریت سیم‌کارت‌ها <ArrowLeft size={14} />
                  </Link>
                </>
              ) : (
                <p className="p-2 text-[12px] text-muted">سیم‌کارتی شناسایی نشده است. در صفحه سیم‌کارت‌ها دستگاه را به‌روز کنید.</p>
              )}
            </Card>
          </section>

          {/* quick actions */}
          <section>
            <SectionTitle title="دسترسی سریع" />
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { to: '/contacts/new', label: 'افزودن مخاطب', icon: UserRound },
                { to: '/contacts/import', label: 'ورود فایل مخاطب', icon: Users },
                { to: '/archive', label: 'بایگانی ناموفق', icon: ShieldCheck },
                { to: '/reports', label: 'گزارش‌ها', icon: CalendarClock },
              ].map(({ to, label, icon: Icon }) => (
                <Link key={to} to={to} className="card flex flex-col gap-2 p-3.5 transition hover:border-evergreen/35">
                  <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-evergreen/[0.07] text-evergreen">
                    <Icon size={16} strokeWidth={1.9} />
                  </span>
                  <span className="text-[12px] font-medium leading-5">{label}</span>
                </Link>
              ))}
            </div>
          </section>

          <Card className="border-gold/30 bg-gold/[0.06] p-4">
            <p className="text-[11.5px] font-semibold text-[#7A5A11]">ارسال واقعی پیامک</p>
            <p className="mt-1 text-[11px] leading-6 text-ink/75">
              مکدان پیامک را با سیم‌کارت انتخابی همین گوشی می‌فرستد. ارسال واقعی فقط در برنامه اندروید ممکن است؛ در مرورگر می‌توانید داده‌ها و کمپین‌ها را آماده کنید.
            </p>
            {isNativeApp() && (
              <Button size="sm" variant="outline" className="mt-2" loading={syncing} onClick={() => void enableSms()}>
                فعال‌سازی دسترسی پیامک
              </Button>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
