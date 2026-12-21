import { FileText } from 'lucide-react';
import { PreviewRow } from './ui';
import { digitsFa, smsEstimate } from '../lib/format';
import { estimateSmsCost } from '../lib/tariffs';
import type { Sim } from '../lib/types';

/** Shared preview for follow-up confirmation and reminder setup. */
export function FollowUpMessagePreview({
  recipient,
  timeLabel,
  timeValue,
  text,
  sim,
  smsPackageActive,
}: {
  recipient: string;
  timeLabel: string;
  timeValue: string;
  text: string;
  sim: Sim | null;
  smsPackageActive: boolean;
}) {
  const estimate = smsEstimate(text);
  const segments = Math.max(1, estimate.segments || 1);
  const cost = sim ? estimateSmsCost(sim, estimate.encoding, segments, smsPackageActive) : null;
  return (
    <div className="rounded-[16px] border border-evergreen/25 bg-evergreen-soft/60 p-3.5">
      <p className="mb-2 flex items-center gap-1.5 text-[16px] font-semibold text-forest">
        <FileText size={15} /> پیش‌نمایش پیگیری
      </p>
      <dl className="space-y-1.5 text-[14px] leading-6">
        <PreviewRow label="گیرنده">{recipient}</PreviewRow>
        <PreviewRow label={timeLabel}>{timeValue}</PreviewRow>
        <PreviewRow label="تعداد بخش">{digitsFa(segments)} بخش</PreviewRow>
        <PreviewRow label="برآورد هزینه پیامک">
          {cost == null
            ? 'نامشخص'
            : smsPackageActive
              ? 'بدون هزینه (بسته پیامکی فعال)'
              : `حدود ${cost.toLocaleString('fa-IR', { maximumFractionDigits: 1 })} تومان`}
        </PreviewRow>
      </dl>
      <p className="mt-2 whitespace-pre-wrap break-words rounded-[16px] bg-white/70 p-2.5 text-[14px] leading-6 text-ink/90">
        {text.trim() || 'متن پیگیری اینجا نمایش داده می‌شود.'}
      </p>
      <p className="mt-2 text-[12px] leading-5 text-muted">
        ارسال فقط با تأیید شما انجام می‌شود؛ هیچ پیام پس‌زمینه یا خودکاری فرستاده نمی‌شود.
      </p>
    </div>
  );
}
