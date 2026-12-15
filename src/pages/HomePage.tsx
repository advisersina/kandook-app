import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  ChevronLeft,
  Inbox,
  Plus,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Button, Card, EmptyState, Progress, SectionTitle } from '../components/ui';
import { CampaignStatusBadge, CATEGORY_LABELS, MessageStatusBadge } from '../components/status';
import { formatJalali, relativeTime, smsEstimate } from '../lib/format';
import { buildAudience, campaignProgress, evaluatePolicy, findPolicy } from '../lib/campaign';
import { OverviewStat } from '../components/Layout';
import { useToast } from '../components/ui';
import { isNativeApp } from '../services/smsGateway';

export default function HomePage() {
  const { contacts, conversations, campaigns, sims, policies, settings, syncSims } = useApp();
  const { notify } = useToast();
  const [syncing, setSyncing] = useState(false);

  const enableSms = async () => {
    setSyncing(true);
    const result = await syncSims();
    setSyncing(false);
    if (result.ok) notify(`${result.count.toLocaleString('fa-IR')} سیم‌کارت شناسایی شد.`, 'success');
    else notify(result.error ?? 'خواندن سیم‌کارت ناموفق بود.', 'error');
  };

  const unread = conversations.reduce((sum, c) => sum + (c.archived ? 0 : c.unread), 0);
  const eligible = contacts.filter((c) => c.consent === 'granted' && !c.unsubscribed).length;
  const activeCampaigns = campaigns.filter((c) => ['scheduled', 'running', 'paused'].includes(c.status));
  const selectedSim = sims.find((s) => s.selected) ?? sims[0] ?? null;
  const recent = [...conversations]
    .filter((c) => !c.archived)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 4);
  const nextCampaign = [...campaigns]
    .filter((c) => ['scheduled', 'running', 'paused'].includes(c.status))
    .sort((a, b) => a.schedule.startDate.localeCompare(b.schedule.startDate))[0];
  const policy = findPolicy(selectedSim);
  const gate = evaluatePolicy(policy, nextCampaign ? buildAudience(nextCampaign, contacts).eligible.length : 0);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'صبح بخیر' : hour < 18 ? 'روز بخیر' : 'شب بخیر';

  return (
    <div className="space-y-5 animate-fade">
      {/* hero */}
      <section className="relative overflow-hidden rounded-[20px] bg-forest px-5 py-5 text-white sm:px-7 sm:py-6">
        <svg
          className="pointer-events-none absolute -left-8 -top-10 h-52 w-52 opacity-[0.13]"
          viewBox="0 0 96 96"
          fill="none"
          aria-hidden
        >
          <path d="M48 10 L80 28 V64 L48 82 L16 64 V28 Z" stroke="#E1C98E" strokeWidth="2" />
          <path d="M48 22 L70 35 V57 L48 70 L26 57 V35 Z" stroke="#E1C98E" strokeWidth="1.5" />
        </svg>
        <div className="relative">
          <p className="text-[11.5px] font-medium tracking-wide text-softgold/90">KANDOOK • ارتباط پیامکی</p>
          <h1 className="mt-1.5 text-[20px] font-bold leading-8 sm:text-[24px]">
            {greeting}
            {settings.ownerName ? `، ${settings.ownerName}` : ''}
          </h1>
          <p className="mt-1 max-w-md text-[12.5px] leading-6 text-white/70">
            ارتباطات پیامکی، منظم و در اختیار شما. همه داده‌ها روی همین دستگاه می‌ماند.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/campaigns/new">
              <Button variant="gold" size="sm" icon={<Plus size={16} />}>
                کمپین جدید
              </Button>
            </Link>
            <Link to="/inbox/new">
              <Button
                size="sm"
                className="!border-white/25 !bg-white/10 !text-white hover:!bg-white/15"
                icon={<Send size={15} />}
              >
                ارسال پیام
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* stats */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <OverviewStat label="پیام خوانده‌نشده" value={unread.toLocaleString('fa-IR')} icon={<Inbox size={16} />} accent />
        <OverviewStat
          label="مخاطب واجد شرایط"
          value={eligible.toLocaleString('fa-IR')}
          hint={`از ${contacts.length.toLocaleString('fa-IR')} مخاطب`}
          icon={<Users size={16} />}
        />
        <OverviewStat
          label="کمپین فعال"
          value={activeCampaigns.length.toLocaleString('fa-IR')}
          hint={`${campaigns.length.toLocaleString('fa-IR')} کمپین ثبت‌شده`}
          icon={<Send size={16} />}
        />
        <OverviewStat
          label="سیم‌کارت فعال"
          value={sims.filter((s) => s.connection === 'active').length.toLocaleString('fa-IR')}
          hint="شناسایی‌شده از دستگاه"
          icon={<Smartphone size={16} />}
        />
      </section>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="min-w-0 space-y-5 lg:col-span-3">
          {/* recent conversations */}
          <section>
            <SectionTitle
              title="آخرین گفتگوها"
              subtitle="پیام‌های شخصی، کمپین و ارسالی در یک صندوق اختصاصی"
              action={
                <Link to="/inbox" className="flex items-center gap-1 text-[12px] font-medium text-evergreen hover:underline">
                  همه <ChevronLeft size={14} />
                </Link>
              }
            />
            <Card className="divide-y divide-[#F0EDE1] overflow-hidden">
              {recent.length === 0 ? (
                <EmptyState
                  icon={<Inbox size={22} />}
                  title="هنوز گفتگویی ندارید"
                  description="پیام‌های دریافتی و ارسالی در این بخش دسته‌بندی می‌شوند."
                  action={
                    <Link to="/inbox/new">
                      <Button size="sm" icon={<Send size={15} />}>شروع گفتگو</Button>
                    </Link>
                  }
                />
              ) : (
                recent.map((c) => {
                  const last = c.messages[c.messages.length - 1];
                  return (
                                            <Link key={c.id} to={`/inbox/${c.id}`} className="flex min-w-0 items-center gap-3 px-4 py-3 hover:bg-warm/60 transition">
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-forest/[0.07] text-[12px] font-semibold text-evergreen">
                        {(c.name || '؟').slice(0, 1)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className={`truncate text-[13.5px] ${c.unread > 0 ? 'font-semibold' : 'font-medium'}`}>{c.name}</p>
                          <Badge tone={c.category === 'campaign' ? 'gold' : 'neutral'} className="!text-[10px] !py-0">
                            {CATEGORY_LABELS[c.category]}
                          </Badge>
                          {c.unread > 0 && (
                            <span className="ltr mr-auto rounded-full bg-forest px-1.5 text-[10px] font-medium text-white">
                              {c.unread.toLocaleString('fa-IR')}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[12px] text-muted">{last?.body ?? 'بدون پیام'}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="whitespace-nowrap text-[10.5px] text-muted">{relativeTime(c.updatedAt)}</span>
                        {last && (
                          <span className="hidden sm:block">
                            <MessageStatusBadge status={last.status} subtle />
                          </span>
                        )}
                      </div>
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
              subtitle="وضعیت صف، برنامه زمانی و وضعیت قواعد اپراتور"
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
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock size={13} /> {formatJalali(`${nextCampaign.schedule.startDate}T${nextCampaign.schedule.startTime}:00`)}
                      </span>
                      <span className="ltr">{smsEstimate(nextCampaign.messageText).segments} SMS</span>
                      <span>هر {nextCampaign.schedule.intervalMin} دقیقه</span>
                    </p>
                  </div>
                  <CampaignStatusBadge status={nextCampaign.status} />
                </div>
                <div className="mt-3.5">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted">
                    <span>پیشرفت صف</span>
                    <span className="ltr">{campaignProgress(nextCampaign)}%</span>
                  </div>
                  <Progress value={campaignProgress(nextCampaign)} />
                </div>
                <div
                  className={`mt-3 flex items-start gap-2 rounded-[11px] px-3 py-2 ${
                    gate.allowed ? 'bg-success/[0.07] text-ink' : 'bg-warning/[0.08] text-ink'
                  }`}
                >
                  <ShieldCheck size={15} className={`mt-0.5 shrink-0 ${gate.allowed ? 'text-success' : 'text-warning'}`} />
                  <p className="text-[11px] leading-6">{gate.allowed ? gate.title : 'قاعده اپراتور برای این خط تأیید نشده است؛ اجرای کمپین مسدود می‌ماند.'}</p>
                </div>
              </Card>
            ) : (
              <Card>
                <EmptyState
                  icon={<Send size={22} />}
                  title="کمپین فعالی نیست"
                  description="یک کمپین هشت‌مرحله‌ای بسازید: عنوان، سیم‌کارت، متن، مخاطبان، بازبینی، گزارش، تست و تأیید نهایی."
                  action={
                    <Link to="/campaigns/new">
                      <Button size="sm" icon={<Plus size={15} />}>ساخت کمپین</Button>
                    </Link>
                  }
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
                        <p className="text-[13.5px] font-semibold">
                          سیم {selectedSim.slot} — {selectedSim.operator}
                        </p>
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
                    <Badge tone={gate.allowed ? 'success' : gate.status === 'missing' || gate.status === 'unknown' ? 'error' : 'warning'}>
                      {gate.allowed ? 'تأییدشده' : gate.status === 'unknown' ? 'نامشخص' : gate.status === 'missing' ? 'ثبت نشده' : policy?.status === 'verified' ? 'نیازمند بررسی' : 'نیازمند بررسی'}
                    </Badge>
                  </div>
                  <Link
                    to="/sims"
                    className="mt-3 flex items-center justify-between rounded-[11px] border border-[#EDE9DC] px-3 py-2.5 text-[12px] text-evergreen hover:border-evergreen/40"
                  >
                    مدیریت سیم‌کارت‌ها <ArrowLeft size={14} />
                  </Link>
                </>
              ) : (
                <p className="p-4 text-[12px] text-muted">سیم‌کارتی تعریف نشده است.</p>
              )}
            </Card>
          </section>

          {/* quick actions */}
          <section>
            <SectionTitle title="اقدام‌های سریع" />
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { to: '/contacts/new', label: 'افزودن مخاطب', icon: UserPlus },
                { to: '/contacts/import', label: 'ورود فایل مخاطب', icon: Users },
                { to: '/compliance', label: 'بررسی قواعد', icon: ShieldCheck },
                { to: '/privacy', label: 'حریم خصوصی', icon: Sparkles },
              ].map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={to}
                  className="card flex flex-col gap-2 p-3.5 transition hover:border-evergreen/35"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-evergreen/[0.07] text-evergreen">
                    <Icon size={16} strokeWidth={1.9} />
                  </span>
                  <span className="text-[12px] font-medium leading-5">{label}</span>
                </Link>
              ))}
            </div>
          </section>

          <Card className="border-gold/25 bg-gold/[0.06] p-4">
            <p className="text-[11.5px] font-semibold text-[#8A6B2C]">ارسال واقعی پیامک</p>
            <p className="mt-1 text-[11px] leading-6 text-ink/75">
              کندوک پیامک را با سیم‌کارت انتخابی همین گوشی می‌فرستد. برای کار با کمپین‌ها و صندوق، خط را فعال کنید.
            </p>
            {isNativeApp() && (
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                loading={syncing}
                onClick={() => void enableSms()}
              >
                فعال‌سازی دسترسی پیامک
              </Button>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
