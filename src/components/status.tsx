import { Badge } from './ui';
import type { CampaignStatus, InboxBucket, InboxCategory, MessageStatus, PolicyStatus } from '../lib/types';

export const MESSAGE_STATUS: Record<MessageStatus, { label: string; tone: 'neutral' | 'warning' | 'info' | 'success' | 'error' }> = {
  received: { label: 'دریافت‌شده', tone: 'neutral' },
  queued: { label: 'در صف', tone: 'warning' },
  submitted: { label: 'ارسال درخواست‌شده', tone: 'info' },
  delivered: { label: 'تحویل تأییدشده', tone: 'success' },
  failed: { label: 'ناموفق', tone: 'error' },
};

export function MessageStatusBadge({ status, subtle = false }: { status: MessageStatus; subtle?: boolean }) {
  const s = MESSAGE_STATUS[status];
  return (
    <Badge tone={s.tone} className={subtle ? '!px-1.5 !py-0 !text-[10px]' : ''}>
      {s.label}
    </Badge>
  );
}

export const CAMPAIGN_STATUS: Record<CampaignStatus, { label: string; tone: 'neutral' | 'warning' | 'success' | 'error' | 'info' | 'gold' }> = {
  draft: { label: 'پیش‌نویس', tone: 'neutral' },
  scheduled: { label: 'زمان‌بندی‌شده', tone: 'gold' },
  running: { label: 'در حال اجرا', tone: 'info' },
  paused: { label: 'متوقف‌شده', tone: 'warning' },
  completed: { label: 'تکمیل‌شده', tone: 'success' },
  failed: { label: 'ناموفق', tone: 'error' },
  cancelled: { label: 'لغو‌شده', tone: 'error' },
};

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  const s = CAMPAIGN_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

/** Legacy labels kept for old records and pages that still read Conversation.category. */
export const CATEGORY_LABELS: Record<InboxCategory, string> = {
  personal: 'شخصی',
  campaign: 'کمپین',
  sent: 'ارسالی',
  uncategorized: 'دسته‌بندی‌نشده',
};

export function bucketTone(bucket: InboxBucket): 'success' | 'info' | 'gold' {
  if (bucket === 'personal') return 'success';
  if (bucket === 'organizational') return 'info';
  return 'gold';
}

export function PolicyStatusBadge({ status }: { status: PolicyStatus }) {
  const map = {
    verified: { label: 'تأییدشده', tone: 'success' as const },
    needs_verification: { label: 'نیازمند بررسی', tone: 'warning' as const },
    unknown: { label: 'نامشخص', tone: 'error' as const },
  };
  const s = map[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export const CONSENT_LABELS = {
  granted: { label: 'رضایت داده', tone: 'success' as const },
  pending: { label: 'بدون رضایت', tone: 'warning' as const },
  denied: { label: 'رضایت نداده', tone: 'error' as const },
};

export const SOURCE_LABELS = {
  manual: 'ورود دستی',
  phonebook: 'دفترچه تلفن',
  csv: 'فایل CSV',
  xlsx: 'فایل Excel',
  demo: 'داده نمونه',
};
