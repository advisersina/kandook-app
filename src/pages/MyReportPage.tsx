import { useState } from 'react';
import { BarChart3, CalendarClock, CalendarHeart, MessageSquare, ShieldCheck } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Callout, Card, PageHeader, SegmentedTabs } from '../components/ui';
import { TONE_STYLE, type SectionTone } from '../components/tones';
import {
  PERSONAL_REPORT_RANGES,
  buildPersonalReport,
  type PersonalReportRange,
} from '../lib/personalReport';
import { canProcessPlusQueue } from '../lib/sendQueue';
import { proToolsVisible } from '../lib/plan';
import { digitsFa } from '../lib/format';

function Metric({
  label,
  value,
  hint,
  tone = 'reports',
}: {
  label: string;
  value: number;
  hint?: string;
  tone?: 'reports' | 'success' | 'error' | 'warning';
}) {
  const color =
    tone === 'success' ? 'text-success' : tone === 'error' ? 'text-error' : tone === 'warning' ? 'text-warning' : 'text-reports';
  const surface =
    tone === 'success'
      ? 'border-success/20 bg-success/[0.06]'
      : tone === 'error'
        ? 'border-error/20 bg-error/[0.05]'
        : tone === 'warning'
          ? 'border-warning/25 bg-warning/[0.06]'
          : 'border-reports/20 bg-reports-soft/60';
  return (
    <div className={`rounded-[16px] border px-3 py-2.5 text-center transition ${surface}`}>
      <p className={`text-[18px] font-bold leading-7 ${color}`}>{digitsFa(value)}</p>
      <p className="text-[14px] text-muted">{label}</p>
      {hint && <p className="mt-0.5 text-[12px] leading-4 text-muted">{hint}</p>}
    </div>
  );
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line-soft py-1 text-[14px] leading-6 last:border-0">
      <span className="text-muted">{label}</span>
      <span className="font-medium text-ink">{digitsFa(value)}</span>
    </div>
  );
}

function ReportCard({
  title,
  description,
  icon,
  tone,
  children,
}: {
  title: string;
  description: string;
  icon: React.ReactNode;
  tone: SectionTone;
  children: React.ReactNode;
}) {
  const style = TONE_STYLE[tone];
  return (
    <Card className="relative overflow-hidden p-4 transition hover:shadow-card">
      <span className={`absolute inset-y-3 right-0 w-1 rounded-l-full opacity-70 ${style.rail}`} aria-hidden />
      <div className="flex items-center gap-2.5">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-[12px] ${style.soft} ${style.text}`} aria-hidden>
          {icon}
        </span>
        <p className="text-[16px] font-semibold">{title}</p>
      </div>
      <p className="mt-2 text-[14px] leading-6 text-muted">{description}</p>
      <div className="mt-2">{children}</div>
    </Card>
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
        <PageHeader tone="reports" icon={<BarChart3 size={22} />} title="گزارش ساده" subtitle="شمارش ارسال‌ها بدون نمایش محتوا" />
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
        tone="reports"
        icon={<BarChart3 size={22} />}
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
          tabs={PERSONAL_REPORT_RANGES.map((item) => ({ key: item.key, label: item.label, activeClass: 'bg-reports text-white' }))}
          value={range}
          onChange={(next) => setRange(next as PersonalReportRange)}
        />
      </div>

      <div className="list-rise grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Metric label="کل موارد ثبت‌شده" value={report.totals.total} />
        <Metric label="ارسال‌شده" value={report.totals.submitted} hint="پذیرفته‌شده توسط گوشی" />
        <Metric label="تحویل‌شده" value={report.totals.delivered} hint="تأیید تحویل" tone="success" />
        <Metric label="ناموفق یا متوقف" value={report.totals.failed} tone="error" />
        <Metric label="در انتظار" value={report.totals.pending} tone="warning" />
      </div>

      <div className="list-rise mt-3 grid gap-3 sm:grid-cols-3">
        <ReportCard
          title="پیام شخصی"
          description="پیام‌های یک‌نفره خروجی؛ پیام‌های کمپین شمرده نمی‌شوند."
          icon={<MessageSquare size={16} />}
          tone="inbox"
        >
          <Line label="کل" value={report.personal.total} />
          <Line label="ارسال‌شده" value={report.personal.sent} />
          <Line label="تحویل‌شده" value={report.personal.delivered} />
          <Line label="در صف" value={report.personal.queued} />
          <Line label="ناموفق" value={report.personal.failed} />
        </ReportCard>

        <ReportCard
          title="مناسبت‌ها"
          description="ارسال‌های مناسبت و سررسید، دستی و خودکار."
          icon={<CalendarHeart size={16} />}
          tone="occasions"
        >
          <Line label="کل" value={report.occasions.total} />
          <Line label="ارسال‌شده" value={report.occasions.sent} />
          <Line label="متوقف" value={report.occasions.blocked} />
          <Line label="از دست رفته" value={report.occasions.missed} />
        </ReportCard>

        <ReportCard
          title="زمان‌بندی و تکرار"
          description="نوبت‌های شخصی ثبت‌شده در صف ارسال."
          icon={<CalendarClock size={16} />}
          tone="tools"
        >
          <Line label="کل" value={report.scheduled.total} />
          <Line label="در انتظار" value={report.scheduled.waiting} />
          <Line label="ارسال‌شده" value={report.scheduled.sent} />
          <Line label="تحویل‌شده" value={report.scheduled.delivered} />
          <Line label="ناموفق یا نامشخص" value={report.scheduled.failed} />
          <Line label="لغوشده" value={report.scheduled.cancelled} />
        </ReportCard>
      </div>

      <Callout tone="success" icon={<ShieldCheck size={16} />} title="بدون نمایش محتوا" className="mt-3">
        این گزارش فقط عدد نشان می‌دهد. متن پیام‌ها، نام مخاطبان و شماره‌ها در آن نمایش داده نمی‌شوند.
      </Callout>
    </div>
  );
}
