import { useState } from 'react';
import { BarChart3, ShieldCheck } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Callout, Card, PageHeader, SegmentedTabs } from '../components/ui';
import {
  PERSONAL_REPORT_RANGES,
  buildPersonalReport,
  type PersonalReportRange,
} from '../lib/personalReport';
import { canProcessPlusQueue } from '../lib/sendQueue';
import { proToolsVisible } from '../lib/plan';
import { digitsFa } from '../lib/format';

function Metric({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-[16px] border border-line bg-card px-3 py-2.5 text-center">
      <p className="text-[18px] font-bold leading-7 text-forest">{digitsFa(value)}</p>
      <p className="text-[13px] text-muted">{label}</p>
      {hint && <p className="mt-0.5 text-[12px] leading-4 text-muted">{hint}</p>}
    </div>
  );
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[14px] leading-6">
      <span className="text-muted">{label}</span>
      <span className="font-medium text-ink">{digitsFa(value)}</span>
    </div>
  );
}

export default function MyReportPage() {
  const { conversations, sends, sendJobs, settings } = useApp();
  const [range, setRange] = useState<PersonalReportRange>('all');
  const now = new Date();
  const canUsePlus = canProcessPlusQueue(settings, now);
  const visible = proToolsVisible(settings, now);

  const report = buildPersonalReport({ conversations, sends, sendJobs }, range, now);

  if (!visible) {
    return (
      <div className="animate-fade">
        <PageHeader title="گزارش ساده" subtitle="شمارش ارسال‌ها بدون نمایش محتوا" />
        <Card className="p-4">
          <Callout tone="warning" title="گزارش ساده در یارمک پرو">
            این گزارش با یارمک پرو فعال می‌شود. محتوای پیام‌ها و شماره‌ها هرگز در آن نمایش داده نمی‌شود.
          </Callout>
        </Card>
      </div>
    );
  }

  return (
    <div className="animate-fade">
      <PageHeader
        title="گزارش ساده"
        subtitle="شمارش ارسال‌ها بدون نمایش متن پیام یا مشخصات گیرنده"
        actions={<Badge tone="neutral" icon={<BarChart3 size={11} />}>فقط شمارش</Badge>}
      />

      {!canUsePlus && (
        <Callout tone="warning" title="اشتراک پلاس فعال نیست" className="mb-3">
          گزارش فقط‌خواندنی است. داده‌ها پاک نمی‌شوند و بعد از تمدید دوباره نمایش داده می‌شوند.
        </Callout>
      )}

      <div className="mb-3">
        <SegmentedTabs
          tabs={PERSONAL_REPORT_RANGES.map((item) => ({ key: item.key, label: item.label }))}
          value={range}
          onChange={(next) => setRange(next as PersonalReportRange)}
        />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Metric label="کل موارد ثبت‌شده" value={report.totals.total} />
        <Metric label="ارسال‌شده" value={report.totals.submitted} hint="پذیرفته‌شده توسط گوشی" />
        <Metric label="تحویل‌شده" value={report.totals.delivered} hint="تأیید تحویل" />
        <Metric label="ناموفق یا متوقف" value={report.totals.failed} />
        <Metric label="در انتظار" value={report.totals.pending} />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[15px] font-semibold">پیام شخصی</p>
          <p className="mt-1 text-[13px] leading-5 text-muted">پیام‌های یک‌نفره خروجی؛ پیام‌های کمپین شمرده نمی‌شوند.</p>
          <div className="mt-2 space-y-0.5">
            <Line label="کل" value={report.personal.total} />
            <Line label="ارسال‌شده" value={report.personal.sent} />
            <Line label="تحویل‌شده" value={report.personal.delivered} />
            <Line label="در صف" value={report.personal.queued} />
            <Line label="ناموفق" value={report.personal.failed} />
          </div>
        </Card>

        <Card className="p-4">
          <p className="text-[15px] font-semibold">مناسبت‌ها</p>
          <p className="mt-1 text-[13px] leading-5 text-muted">ارسال‌های مناسبت و سررسید، دستی و خودکار.</p>
          <div className="mt-2 space-y-0.5">
            <Line label="کل" value={report.occasions.total} />
            <Line label="ارسال‌شده" value={report.occasions.sent} />
            <Line label="متوقف" value={report.occasions.blocked} />
            <Line label="از دست رفته" value={report.occasions.missed} />
          </div>
        </Card>

        <Card className="p-4">
          <p className="text-[15px] font-semibold">زمان‌بندی و تکرار</p>
          <p className="mt-1 text-[13px] leading-5 text-muted">نوبت‌های شخصی ثبت‌شده در صف ارسال.</p>
          <div className="mt-2 space-y-0.5">
            <Line label="کل" value={report.scheduled.total} />
            <Line label="در انتظار" value={report.scheduled.waiting} />
            <Line label="ارسال‌شده" value={report.scheduled.sent} />
            <Line label="تحویل‌شده" value={report.scheduled.delivered} />
            <Line label="ناموفق یا نامشخص" value={report.scheduled.failed} />
            <Line label="لغوشده" value={report.scheduled.cancelled} />
          </div>
        </Card>
      </div>

      <Callout tone="success" icon={<ShieldCheck size={16} />} title="بدون نمایش محتوا" className="mt-3">
        این گزارش فقط عدد نشان می‌دهد. متن پیام‌ها، نام مخاطبان و شماره‌ها در آن نمایش داده نمی‌شوند.
      </Callout>
    </div>
  );
}
