import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CalendarClock, CheckCircle2, Send } from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  DateTile,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  SegmentedTabs,
  Select,
  useToast,
} from '../components/ui';
import { FollowUpMessagePreview } from '../components/FollowUpMessagePreview';
import { followUpTiming, type FollowUpTiming } from '../lib/followUps';
import { canProcessPlusQueue } from '../lib/sendQueue';
import { proToolsVisible } from '../lib/plan';
import { formatJalali, formatPhone } from '../lib/format';
import { isNativeApp } from '../services/smsGateway';
import type { FollowUp } from '../lib/types';

type FollowUpTab = 'due' | 'upcoming' | 'done';

const TAB_EMPTY: Record<FollowUpTab, string> = {
  due: 'پیگیری سررسیده‌ای نیست.',
  upcoming: 'پیگیری باز دیگری نیست.',
  done: 'هنوز پیگیری انجام‌شده‌ای ثبت نشده است.',
};

const TIMING_BADGE: Record<FollowUpTiming, { label: string; tone: 'success' | 'warning' | 'info' }> = {
  done: { label: 'انجام‌شده', tone: 'success' },
  due: { label: 'سررسیده', tone: 'warning' },
  paused: { label: 'متوقف تا تمدید', tone: 'warning' },
  upcoming: { label: 'در انتظار', tone: 'info' },
};

function ProBadge() {
  return (
    <span className="inline-flex items-center rounded-full border border-gold/40 bg-gold-soft px-2.5 py-1 text-[12px] font-medium text-gold-ink">
      یارمک پرو
    </span>
  );
}

export default function FollowUpsPage() {
  const {
    followUps,
    sims,
    settings,
    completeFollowUp,
    sendFollowUp,
  } = useApp();
  const { notify } = useToast();
  const [now, setNow] = useState(() => new Date());
  const [tab, setTab] = useState<FollowUpTab>('due');
  const [sendTarget, setSendTarget] = useState<FollowUp | null>(null);
  const [sendSimId, setSendSimId] = useState(sims.find((s) => s.selected)?.id ?? sims[0]?.id ?? '');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const canUsePlus = canProcessPlusQueue(settings, now);
  const visible = proToolsVisible(settings, now);
  const sendSim = sims.find((s) => s.id === sendSimId) ?? sims.find((s) => s.selected) ?? sims[0] ?? null;

  const grouped = useMemo(() => {
    const result: Record<FollowUpTab, FollowUp[]> = { due: [], upcoming: [], done: [] };
    followUps.forEach((item) => {
      const timing = followUpTiming(item, canUsePlus, now);
      if (timing === 'done') result.done.push(item);
      else if (timing === 'due') result.due.push(item);
      else result.upcoming.push(item);
    });
    result.due.sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
    result.upcoming.sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
    result.done.sort((a, b) => new Date(b.completedAt ?? b.updatedAt).getTime() - new Date(a.completedAt ?? a.updatedAt).getTime());
    return result;
  }, [followUps, canUsePlus, now]);

  if (!visible) {
    return (
      <div className="animate-fade">
        <PageHeader
          tone="gold"
          icon={<Bell size={22} />}
          title="پیگیری‌های شخصی"
          subtitle="یادآوری پاسخ‌نداده‌ها با تأیید شما"
          actions={<ProBadge />}
        />
        <Card className="p-4">
          <Callout tone="warning" title="پیگیری شخصی در یارمک پرو">
            این قابلیت با یارمک پرو فعال می‌شود. هیچ پیامی خودکار ارسال نمی‌شود و با پایان اشتراک، داده‌ها حذف نمی‌شوند.
          </Callout>
        </Card>
      </div>
    );
  }

  const complete = (id: string) => {
    const result = completeFollowUp(id);
    notify(result.ok ? 'پیگیری انجام‌شده علامت خورد.' : result.error ?? 'عملیات ناموفق بود.', result.ok ? 'success' : 'error');
  };

  const confirmSend = async () => {
    if (!sendTarget || sending) return;
    setSending(true);
    const result = await sendFollowUp(sendTarget.id, sendSim?.id ?? null);
    setSending(false);
    if (result.ok) {
      setSendTarget(null);
      notify('پیگیری ارسال شد و به‌عنوان انجام‌شده ثبت شد.', 'success');
    } else {
      notify(result.error ?? 'ارسال پیگیری ناموفق بود.', 'error');
    }
  };

  return (
    <div className="animate-fade">
      <PageHeader
        tone="gold"
        icon={<Bell size={22} />}
        title="پیگیری‌های شخصی"
        subtitle="یادآوری پاسخ‌نداده‌ها؛ ارسال فقط با تأیید شما"
        actions={<ProBadge />}
      />

      {!canUsePlus && (
        <Callout tone="warning" title="اشتراک پلاس فعال نیست" className="mb-3">
          یادآوری‌های جدید و ارسال پیگیری متوقف است. پیگیری‌های قبلی پاک نمی‌شوند و بعد از تمدید دوباره در دسترس‌اند.
        </Callout>
      )}

      <Callout tone="info" className="mb-3">
        پیگیری شخصی هیچ پیامی را خودکار نمی‌فرستد. در گفتگو روی علامت پرچم بزنید یا از این صفحه ارسال را با دیدن پیش‌نمایش تأیید کنید.
      </Callout>

      <div className="mb-3">
        <SegmentedTabs
          tabs={[
            { key: 'due', label: 'سررسیده', count: grouped.due.length, activeClass: 'bg-gold-ink text-white' },
            { key: 'upcoming', label: 'در انتظار', count: grouped.upcoming.length, activeClass: 'bg-gold-ink text-white' },
            { key: 'done', label: 'انجام‌شده', count: grouped.done.length, activeClass: 'bg-gold-ink text-white' },
          ]}
          value={tab}
          onChange={(next) => setTab(next as FollowUpTab)}
        />
      </div>

      {grouped[tab].length === 0 ? (
        <Card>
          <EmptyState
            tone="gold"
            icon={<Bell size={22} strokeWidth={1.7} />}
            title="موردی در این بخش نیست"
            description={TAB_EMPTY[tab]}
            action={
              tab !== 'done' ? (
                <Link to="/inbox" className="inline-flex min-h-[44px] items-center text-[14px] font-medium text-gold-ink underline decoration-dotted">
                  رفتن به صندوق پیام‌ها
                </Link>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="list-rise space-y-2.5">
          {grouped[tab].map((item) => {
            const timing = followUpTiming(item, canUsePlus, now);
            const badge = TIMING_BADGE[timing];
            return (
              <Card key={item.id} className="relative overflow-hidden p-3.5 transition hover:border-gold/50 hover:shadow-card">
                <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-gold/70" aria-hidden />
                <div className="flex items-start gap-3">
                  <DateTile date={item.dueAt.slice(0, 10)} tone="gold" size="sm" className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[16px] font-semibold text-ink">{item.name || 'بدون نام'}</p>
                        <p className="ltr mt-0.5 text-[14px] text-muted">{formatPhone(item.phone)}</p>
                      </div>
                      <Badge tone={badge.tone} className="shrink-0">{badge.label}</Badge>
                    </div>

                    <p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words text-[14px] leading-6 text-ink/85">
                      {item.text}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] leading-5 text-muted">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock size={12} className="shrink-0" />
                        یادآوری: {formatJalali(item.dueAt, true)}
                      </span>
                      {item.completedAt && <span>انجام: {formatJalali(item.completedAt, true)}</span>}
                      <Link to={`/inbox/${item.conversationId}`} className="font-medium text-gold-ink underline decoration-dotted">
                        گفتگو
                      </Link>
                    </div>

                    {timing !== 'done' && canUsePlus && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <Button size="sm" icon={<Send size={14} />} onClick={() => setSendTarget(item)}>
                          ارسال پیگیری
                        </Button>
                        <Button size="sm" variant="outline" icon={<CheckCircle2 size={14} />} onClick={() => complete(item.id)}>
                          علامت انجام
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={sendTarget !== null}
        onClose={() => setSendTarget(null)}
        title="تأیید ارسال پیگیری"
        footer={
          sendTarget && canUsePlus ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => setSendTarget(null)}>
                انصراف
              </Button>
              <Button loading={sending} icon={<Send size={15} />} className="ms-auto" onClick={() => void confirmSend()}>
                تأیید و ارسال پیگیری
              </Button>
            </div>
          ) : undefined
        }
      >
        {sendTarget && (
          <div className="space-y-3">
            {!canUsePlus ? (
              <Callout tone="warning" title="اشتراک پلاس فعال نیست">
                ارسال پیگیری متوقف است و داده‌ها فقط‌خواندنی مانده‌اند.
              </Callout>
            ) : (
              <>
                {!isNativeApp() && (
                  <Callout tone="warning" title="حالت مرورگر">
                    ارسال واقعی پیامک فقط در برنامه اندروید ممکن است. در مرورگر پیش‌نمایش را می‌بینید، اما پیام ارسال نمی‌شود.
                  </Callout>
                )}
                <Field label="ارسال از سیم‌کارت" required>
                  <Select value={sendSim?.id ?? ''} onChange={(e) => setSendSimId(e.target.value)}>
                    {sims.length === 0 && <option value="">سیم‌کارتی شناسایی نشده است</option>}
                    {sims.map((s) => (
                      <option key={s.id} value={s.id}>
                        سیم {s.slot} — {s.operator} • {s.lineType}
                      </option>
                    ))}
                  </Select>
                </Field>
                <FollowUpMessagePreview
                  recipient={`${sendTarget.name || 'بدون نام'} — ${formatPhone(sendTarget.phone)}`}
                  timeLabel="زمان ارسال"
                  timeValue="همین حالا (پس از تأیید شما)"
                  text={sendTarget.text}
                  sim={sendSim}
                  smsPackageActive={Boolean(settings.smsPackageActive)}
                />
                <Callout tone="info" title="تأیید شما لازم است">
                  با تأیید، این پیگیری از سیم‌کارت انتخاب‌شده ارسال و در گفتگو ثبت می‌شود. هیچ ارسال خودکاری انجام نمی‌شود.
                </Callout>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
