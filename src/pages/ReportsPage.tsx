import { useMemo } from 'react';
import { BarChart3 } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Card, EmptyState, PageHeader } from '../components/ui';
import { digitsFa } from '../lib/format';
import { smsEstimate } from '../lib/format';
import { findTariff, messageCost } from '../lib/tariffs';
import { findPolicy } from '../lib/campaign';

export default function ReportsPage() {
  const { campaigns, sends, sims, settings } = useApp();
  const packageActive = Boolean(settings.smsPackageActive);

  const campaignRows = useMemo(() => {
    return campaigns.map((c) => {
      const sim = sims.find((s) => s.id === c.simId) ?? null;
      const tariff = sim ? findTariff(sim.operator, sim.lineType) : null;
      const est = smsEstimate(c.messageText);
      const perMessage = messageCost(tariff, est.encoding, est.segments, packageActive);
      const sent = c.stats.sent;
      const total = Math.round(perMessage * sent * 10) / 10;
      return { campaign: c, sim, perMessage, sent, total, eligible: c.stats.eligible };
    });
  }, [campaigns, sims, packageActive]);

  const occasionCost = useMemo(() => {
    let total = 0;
    let count = 0;
    sends.forEach((s) => {
      if (s.status !== 'sent') return;
      const sim = sims.find((x) => x.id === s.simId) ?? null;
      const tariff = sim ? findTariff(sim.operator, sim.lineType) : null;
      const est = smsEstimate(s.messageText);
      const per = messageCost(tariff, est.encoding, est.segments, packageActive);
      total += per;
      count += 1;
    });
    return { total: Math.round(total * 10) / 10, count };
  }, [sends, sims, packageActive]);

  const campaignTotal = campaignRows.reduce((s, r) => s + r.total, 0);
  const grandTotal = Math.round((campaignTotal + occasionCost.total) * 10) / 10;

  const hasData = campaigns.length > 0 || sends.length > 0;

  return (
    <div className="animate-fade">
      <PageHeader
        title="گزارش و هزینه"
        subtitle="برآورد هزینه پیامک‌های ارسال‌شده"
        actions={<Badge tone="forest">بدون مالیات</Badge>}
      />

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[10.5px] text-muted">هزینه کمپین‌ها</p>
          <p className="mt-1 text-[18px] font-bold text-forest">{digitsFa(campaignTotal)} تومان</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10.5px] text-muted">هزینه مناسبت‌ها</p>
          <p className="mt-1 text-[18px] font-bold text-forest">{digitsFa(occasionCost.total)} تومان</p>
          <p className="text-[10px] text-muted">{digitsFa(occasionCost.count)} ارسال</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10.5px] text-muted">جمع کل</p>
          <p className="mt-1 text-[18px] font-bold text-forest">{digitsFa(grandTotal)} تومان</p>
        </Card>
      </div>

      {!hasData ? (
        <Card className="mt-4">
          <EmptyState icon={<BarChart3 size={22} />} title="داده‌ای برای گزارش نیست" description="پس از اجرای کمپین یا ارسال مناسبت، گزارش اینجا نمایش داده می‌شود." />
        </Card>
      ) : (
        <>
          {campaigns.length > 0 && (
            <div className="mt-4">
              <h2 className="mb-2 text-[13px] font-semibold">کمپین‌ها</h2>
              <Card className="divide-y divide-[#F0EDE1] overflow-hidden">
                {campaignRows.map((r) => (
                  <div key={r.campaign.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[12.5px] font-medium">{r.campaign.title || 'بدون عنوان'}</p>
                      <Badge tone={r.campaign.status === 'completed' ? 'success' : 'neutral'}>{r.campaign.status}</Badge>
                    </div>
                    <div className="mt-1 grid grid-cols-4 gap-1.5 text-[10.5px] text-muted">
                      <span>واجد: {digitsFa(r.eligible)}</span>
                      <span>ارسال: {digitsFa(r.sent)}</span>
                      <span>هر پیام: {digitsFa(r.perMessage)}</span>
                      <span>جمع: {digitsFa(r.total)}</span>
                    </div>
                  </div>
                ))}
              </Card>
            </div>
          )}

          {sends.length > 0 && (
            <div className="mt-4">
              <h2 className="mb-2 text-[13px] font-semibold">مناسبت‌ها</h2>
              <Card className="divide-y divide-[#F0EDE1] overflow-hidden">
                {sends.slice(0, 50).map((s) => {
                  const sim = sims.find((x) => x.id === s.simId) ?? null;
                  const tariff = sim ? findTariff(sim.operator, sim.lineType) : null;
                  const est = smsEstimate(s.messageText);
                  const per = messageCost(tariff, est.encoding, est.segments, packageActive);
                  return (
                    <div key={s.id} className="px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[12.5px] font-medium">{s.name}</p>
                        <span className="text-[11px] text-muted">{digitsFa(per)} تومان</span>
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-muted">
                        {s.kind === 'due' ? 'یادآوری' : 'تبریک'} • {digitsFa(est.segments)} صفحه
                      </p>
                    </div>
                  );
                })}
              </Card>
            </div>
          )}
        </>
      )}

      {packageActive && (
        <p className="mt-3 text-[10.5px] text-success">بستهٔ پیامکی فعال است: همهٔ هزینه‌ها صفر.</p>
      )}
    </div>
  );
}