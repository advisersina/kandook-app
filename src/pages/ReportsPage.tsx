import { useMemo } from 'react';
import { BarChart3, Smartphone } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Card, EmptyState, PageHeader, Progress } from '../components/ui';
import { digitsFa, smsEstimate } from '../lib/format';
import { dayKey } from '../lib/jalali';
import { findTariff, messageCost } from '../lib/tariffs';
import { simQuotaParts, usedPartsToday } from '../lib/campaignEngine';

export default function ReportsPage() {
  const { campaigns, sends, sims, settings, campaignRecipients, sendAttempts, quotaLedger, archiveEvents } = useApp();
  const packageActive = Boolean(settings.smsPackageActive);
  const today = dayKey(new Date());

  const metrics = useMemo(() => {
    const recipients = campaignRecipients;
    const legacyCampaigns = campaigns.filter((c) => !recipients.some((r) => r.campaignId === c.id));
    const legacyStats = legacyCampaigns.reduce(
      (acc, c) => {
        const segments = smsEstimate(c.messageText).segments || 1;
        acc.sentParts += c.stats.sent * segments;
        acc.delivered += c.stats.delivered;
        acc.failed += c.stats.failed;
        acc.pending += Math.max(0, c.stats.eligible - c.stats.sent - c.stats.failed);
        return acc;
      },
      { sentParts: 0, delivered: 0, failed: 0, pending: 0 },
    );

    const sentParts = sendAttempts.filter((a) => a.submissionState === 'SENT').reduce((sum, a) => sum + a.segments, 0) + legacyStats.sentParts;
    const pending = recipients.filter((r) => ['QUEUED', 'PAUSED', 'DISPATCHING'].includes(r.queueState)).length + legacyStats.pending;
    const delivered = recipients.filter((r) => r.deliveryState === 'DELIVERED').length + legacyStats.delivered;
    const failedSends = recipients.filter((r) => r.submissionState === 'SEND_FAILED').length + legacyStats.failed;
    const undelivered = recipients.filter((r) => r.deliveryState === 'UNDELIVERABLE').length;
    const partial = recipients.filter((r) => r.deliveryState === 'PARTIAL_DELIVERY').length;
    const unknown = recipients.filter((r) => r.submissionState === 'SUBMISSION_UNKNOWN' || r.deliveryState === 'DELIVERY_UNKNOWN').length;
    const deliveryPending = recipients.filter((r) => r.deliveryState === 'PENDING' && r.submissionState === 'SENT').length;

    return {
      totalCampaigns: campaigns.length,
      activeCampaigns: campaigns.filter((c) => ['scheduled', 'running', 'paused'].includes(c.status)).length,
      completedCampaigns: campaigns.filter((c) => c.status === 'completed').length,
      pending,
      sentParts,
      delivered,
      failedSends,
      undelivered,
      partial,
      unknown,
      deliveryPending,
      openArchive: archiveEvents.filter((e) => e.resolutionStatus === 'OPEN').length,
    };
  }, [campaigns, campaignRecipients, sendAttempts, archiveEvents]);

  const campaignRows = useMemo(() => {
    return campaigns.map((c) => {
      const sim = sims.find((s) => s.id === c.simId) ?? null;
      const tariff = sim ? findTariff(sim.operator, sim.lineType) : null;
      const est = smsEstimate(c.messageText);
      const perMessage = messageCost(tariff, est.encoding, est.segments, packageActive);
      const attempts = sendAttempts.filter((a) => a.campaignId === c.id);
      const hasQueue = campaignRecipients.some((r) => r.campaignId === c.id);
      const sent = hasQueue ? attempts.filter((a) => a.submissionState === 'SENT').length : c.stats.sent;
      const parts = hasQueue ? attempts.filter((a) => a.submissionState === 'SENT').reduce((sum, a) => sum + a.segments, 0) : sent * (est.segments || 1);
      const total = Math.round(perMessage * (hasQueue ? parts : sent) * 10) / 10;
      return { campaign: c, sim, perMessage, sent, parts, total, hasQueue };
    });
  }, [campaigns, sims, packageActive, sendAttempts, campaignRecipients]);

  const campaignTotal = campaignRows.reduce((s, r) => s + r.total, 0);

  const simRows = useMemo(() => {
    return sims.map((sim) => {
      const usedParts = usedPartsToday(quotaLedger, sim.id, today);
      const quota = simQuotaParts(sim);
      const attempts = sendAttempts.filter((a) => a.simId === sim.id);
      const delivered = campaignRecipients.filter((r) => r.simId === sim.id && r.deliveryState === 'DELIVERED').length;
      const failed = campaignRecipients.filter((r) => r.simId === sim.id && (r.submissionState === 'SEND_FAILED' || r.deliveryState === 'UNDELIVERABLE')).length;
      return {
        sim,
        usedParts,
        quota,
        remaining: Math.max(0, quota - usedParts),
        percent: quota > 0 ? Math.min(100, Math.round((usedParts / quota) * 100)) : 0,
        attempts: attempts.length,
        delivered,
        failed,
      };
    });
  }, [sims, quotaLedger, today, sendAttempts, campaignRecipients]);

  const occasionCost = useMemo(() => {
    let total = 0;
    let count = 0;
    sends.forEach((s) => {
      if (s.status !== 'sent') return;
      const sim = sims.find((x) => x.id === s.simId) ?? null;
      const tariff = sim ? findTariff(sim.operator, sim.lineType) : null;
      const est = smsEstimate(s.messageText);
      total += messageCost(tariff, est.encoding, est.segments, packageActive);
      count += 1;
    });
    return { total: Math.round(total * 10) / 10, count };
  }, [sends, sims, packageActive]);

  const grandTotal = Math.round((campaignTotal + occasionCost.total) * 10) / 10;
  const hasData = campaigns.length > 0 || sendAttempts.length > 0 || sends.length > 0;

  return (
    <div className="animate-fade">
      <PageHeader
        title="گزارش‌ها"
        subtitle="آمار واقعی از پایگاه داده محلی؛ ارسال، تحویل و نتیجه نامشخص جدا گزارش می‌شوند"
        actions={<Badge tone="neutral">بدون داده نمونه</Badge>}
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        <Metric label="کل کمپین‌ها" value={metrics.totalCampaigns} />
        <Metric label="کمپین فعال" value={metrics.activeCampaigns} />
        <Metric label="کمپین تکمیل‌شده" value={metrics.completedCampaigns} />
        <Metric label="مخاطب در انتظار" value={metrics.pending} />
        <Metric label="بخش پیامک ارسال‌شده" value={metrics.sentParts} tone="forest" />
        <Metric label="تحویل تأییدشده" value={metrics.delivered} tone="success" />
        <Metric label="ارسال ناموفق" value={metrics.failedSends} tone="error" />
        <Metric label="تحویل‌نشده" value={metrics.undelivered} tone="error" />
        <Metric label="تحویل بخشی" value={metrics.partial} tone="warning" />
        <Metric label="وضعیت نامشخص" value={metrics.unknown} tone="warning" />
        <Metric label="در انتظار گزارش تحویل" value={metrics.deliveryPending} />
        <Metric label="رویداد باز بایگانی" value={metrics.openArchive} tone="warning" />
      </div>

      <div className="mt-3">
        <p className="text-[10.5px] leading-5 text-muted">
          «ارسال‌شده» با «تحویل تأییدشده» برابر نیست. فقط گزارش تحویل اپراتور، وضعیت تحویل را تأیید می‌کند. کمپین‌های قدیمی که صف ماندگار ندارند با آمار ثبت‌شده خودشان نمایش داده می‌شوند.
        </p>
      </div>

      {!hasData ? (
        <Card className="mt-4">
          <EmptyState icon={<BarChart3 size={22} />} title="داده‌ای برای گزارش نیست" description="پس از ساخت و اجرای کمپین، آمار واقعی اینجا نمایش داده می‌شود." />
        </Card>
      ) : (
        <>
          <div className="mt-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold"><Smartphone size={15} className="text-evergreen" /> سهم روزانه و عملکرد سیم‌کارت</h2>
            {simRows.length === 0 ? (
              <Card className="p-4 text-[12px] text-muted">سیم‌کارتی شناسایی نشده است.</Card>
            ) : (
              <div className="space-y-2.5">
                {simRows.map((row) => (
                  <Card key={row.sim.id} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[13px] font-semibold">سیم {digitsFa(row.sim.slot)} — {row.sim.operator} {row.sim.lineType}</p>
                        <p className="mt-0.5 text-[10.5px] text-muted">سهم پیکربندی‌شده: {digitsFa(row.quota)} بخش در روز • سقف تأییدشده اپراتور نیست</p>
                      </div>
                      <div className="text-left">
                        <p className="ltr text-[13px] font-semibold text-forest">{digitsFa(row.usedParts)} / {digitsFa(row.quota)}</p>
                        <p className="text-[9.5px] text-muted">بخش مصرف‌شده امروز</p>
                      </div>
                    </div>
                    <div className="mt-2.5">
                      <Progress value={row.percent} tone={row.percent >= 90 ? 'gold' : 'forest'} />
                    </div>
                    <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center text-[10px]">
                      <span className="rounded-[9px] bg-warm/70 px-1 py-1.5 text-muted">باقی‌مانده<br /><strong className="ltr text-ink">{digitsFa(row.remaining)}</strong></span>
                      <span className="rounded-[9px] bg-warm/70 px-1 py-1.5 text-muted">تلاش ارسال<br /><strong className="ltr text-ink">{digitsFa(row.attempts)}</strong></span>
                      <span className="rounded-[9px] bg-warm/70 px-1 py-1.5 text-muted">تحویل تأییدشده<br /><strong className="ltr text-success">{digitsFa(row.delivered)}</strong></span>
                      <span className="rounded-[9px] bg-warm/70 px-1 py-1.5 text-muted">ناموفق<br /><strong className="ltr text-error">{digitsFa(row.failed)}</strong></span>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          <div className="mt-5">
            <h2 className="mb-2 text-[13px] font-semibold">برآورد هزینه (تومان، بدون مالیات)</h2>
            <Card className="p-4">
              <div className="grid gap-2 text-[11.5px] sm:grid-cols-3">
                <div className="rounded-[11px] bg-warm/60 p-3">
                  <p className="text-muted">برآورد کمپین‌ها</p>
                  <p className="mt-0.5 text-[15px] font-bold text-forest">{digitsFa(campaignTotal)}</p>
                </div>
                <div className="rounded-[11px] bg-warm/60 p-3">
                  <p className="text-muted">برآورد مناسبت‌ها</p>
                  <p className="mt-0.5 text-[15px] font-bold text-forest">{digitsFa(occasionCost.total)}</p>
                </div>
                <div className="rounded-[11px] bg-warm/60 p-3">
                  <p className="text-muted">جمع برآورد</p>
                  <p className="mt-0.5 text-[15px] font-bold text-forest">{digitsFa(grandTotal)}</p>
                </div>
              </div>
              <p className="mt-2 text-[10px] leading-5 text-muted">
                این مبلغ برآورد بر پایه تعرفه اعلامی و تعداد بخش‌های پیامک است. مبلغ واقعی صورت‌حساب اپراتور ممکن است متفاوت باشد.
                {packageActive ? ' بسته پیامکی فعال است و هزینه در محاسبه صفر شده است.' : ''}
              </p>
            </Card>
          </div>

          {campaigns.length > 0 && (
            <div className="mt-5">
              <h2 className="mb-2 text-[13px] font-semibold">جزئیات کمپین‌ها</h2>
              <Card className="overflow-hidden divide-y divide-line">
                {campaignRows.map((r) => (
                  <div key={r.campaign.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[12.5px] font-medium">{r.campaign.title || 'بدون عنوان'}</p>
                      <Badge tone={r.campaign.status === 'completed' ? 'success' : 'neutral'}>{r.campaign.status}</Badge>
                    </div>
                    <div className="mt-1 grid grid-cols-4 gap-1.5 text-[10px] text-muted">
                      <span>ارسال: {digitsFa(r.sent)}</span>
                      <span>بخش: {digitsFa(r.parts)}</span>
                      <span>هر بخش: {digitsFa(r.perMessage)}</span>
                      <span>برآورد: {digitsFa(r.total)}</span>
                    </div>
                  </div>
                ))}
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Metric({ label, value, tone = 'neutral' }: { label: string; value: number; tone?: 'neutral' | 'forest' | 'success' | 'warning' | 'error' }) {
  const color = tone === 'success' ? 'text-success' : tone === 'error' ? 'text-error' : tone === 'warning' ? 'text-warning' : tone === 'forest' ? 'text-forest' : 'text-ink';
  return (
    <div className="rounded-[14px] border border-line bg-card px-3.5 py-3">
      <p className="text-[10.5px] leading-5 text-muted">{label}</p>
      <p className={`ltr mt-0.5 text-[19px] font-bold ${color}`}>{digitsFa(value)}</p>
    </div>
  );
}
