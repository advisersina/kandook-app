import { Badge } from './ui';
import type {
  CampaignStatus,
  InboxBucket,
  MessageStatus,
  PolicyStatus,
  SendJobAttemptStatus,
  SendJobStatus,
} from '../lib/types';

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
    <Badge tone={s.tone} className={subtle ? '!px-1.5 !py-0 !text-[12px]' : ''}>
      {s.label}
    </Badge>
  );
}

export const CAMPAIGN_STATUS: Record<CampaignStatus, { label: string; tone: 'neutral' | 'warning' | 'success' | 'error' | 'info' }> = {
  draft: { label: 'پیش‌نویس', tone: 'neutral' },
  scheduled: { label: 'زمان‌بندی‌شده', tone: 'info' },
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

const SEND_JOB_STATUS: Record<SendJobStatus, { label: string; tone: 'neutral' | 'warning' | 'info' | 'success' | 'error' }> = {
  pending: { label: 'در انتظار', tone: 'neutral' },
  queued: { label: 'در صف', tone: 'info' },
  submitted: { label: 'ارسال‌شده', tone: 'info' },
  delivered: { label: 'تحویل‌شده', tone: 'success' },
  failed: { label: 'ناموفق', tone: 'error' },
  unknown: { label: 'نامشخص', tone: 'warning' },
  missed: { label: 'زمان از دست رفته', tone: 'warning' },
  blocked: { label: 'مسدود', tone: 'error' },
  cancelled: { label: 'لغوشده', tone: 'neutral' },
};

export function SendJobStatusBadge({ status }: { status: SendJobStatus }) {
  const s = SEND_JOB_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export const SEND_JOB_ATTEMPT_STATUS_LABELS: Record<SendJobAttemptStatus, string> = {
  queued: 'در صف',
  submitted: 'ارسال‌شده',
  delivered: 'تحویل‌شده',
  failed: 'ناموفق',
  unknown: 'نامشخص',
};

/** Gold is reserved for Yarmak Pro; advertising bucket uses the warning tone. */
export function bucketTone(bucket: InboxBucket): 'success' | 'info' | 'warning' {
  if (bucket === 'personal') return 'success';
  if (bucket === 'organizational') return 'info';
  return 'warning';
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
