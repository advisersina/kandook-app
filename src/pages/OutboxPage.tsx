import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Send } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Card, EmptyState, PageHeader, SearchInput, SegmentedTabs } from '../components/ui';
import { MessageStatusBadge } from '../components/status';
import { formatPhone, relativeTime } from '../lib/format';

import type { OccasionSendStatus } from '../lib/types';

const TABS = [
  { key: 'all', label: 'همه' },
  { key: 'queued', label: 'در صف' },
  { key: 'submitted', label: 'ارسال‌شده' },
  { key: 'delivered', label: 'تحویل‌شده' },
  { key: 'failed', label: 'ناموفق' },
];

const OCCASION_TONE: Record<OccasionSendStatus, 'success' | 'warning' | 'error' | 'neutral'> = {
  sent: 'success',
  missed: 'warning',
  blocked: 'error',
};

export default function OutboxPage() {
  const { conversations, sends } = useApp();
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');

  const outMessages = useMemo(() => {
    const list: {
      id: string;
      body: string;
      at: string;
      status: string;
      phone: string;
      name: string;
      conversationId: string;
      campaignId: string | null;
    }[] = [];
    conversations.forEach((c) => {
      c.messages
        .filter((m) => m.direction === 'out')
        .forEach((m) => {
          list.push({
            id: m.id,
            body: m.body,
            at: m.at,
            status: m.status,
            phone: c.phone,
            name: c.name,
            conversationId: c.id,
            campaignId: m.campaignId,
          });
        });
    });
    return list.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }, [conversations]);

  const filteredMessages = useMemo(() => {
    const q = query.trim().toLowerCase();
    return outMessages.filter((m) => {
      if (tab !== 'all' && m.status !== tab) return false;
      if (!q) return true;
      return [m.name, m.phone, m.body].join(' ').toLowerCase().includes(q);
    });
  }, [outMessages, tab, query]);

  const counts = useMemo(() => {
    const base: Record<string, number> = { all: outMessages.length, queued: 0, submitted: 0, delivered: 0, failed: 0 };
    outMessages.forEach((m) => {
      if (base[m.status] !== undefined) base[m.status] += 1;
    });
    return base;
  }, [outMessages]);

  return (
    <div className="animate-fade">
      <PageHeader
        title="صندوق خروجی"
        subtitle="وضعیت ارسال پیامک‌های خروجی"
      />

      <div className="space-y-3">
        <SearchInput value={query} onChange={setQuery} placeholder="جستجوی نام، شماره یا متن پیام…" />
        <SegmentedTabs tabs={TABS.map((t) => ({ ...t, count: counts[t.key] }))} value={tab} onChange={setTab} />
      </div>

      <div className="mt-4">
        {filteredMessages.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Send size={22} />}
              title="پیام خروجی نیست"
              description="پیام‌های ارسال‌شده از گفتگوها و کمپین‌ها اینجا نمایش داده می‌شوند."
            />
          </Card>
        ) : (
          <Card className="divide-y divide-[#F0EDE1] overflow-hidden">
            {filteredMessages.map((m) => (
              <Link key={m.id} to={`/inbox/${m.conversationId}`} className="block px-4 py-3.5 transition hover:bg-warm/60">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[13px] font-medium">{m.name || 'بدون نام'}</p>
                      <span className="ltr shrink-0 text-[10.5px] text-muted">{formatPhone(m.phone)}</span>
                      <span className="mr-auto shrink-0 text-[10.5px] text-muted">{relativeTime(m.at)}</span>
                    </div>
                    <p className="mt-1 truncate text-[12px] text-muted">{m.body}</p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <MessageStatusBadge status={m.status as never} subtle />
                      {m.campaignId && <Badge tone="gold" className="!py-0 !text-[10px]">کمپین</Badge>}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </Card>
        )}
      </div>

      {sends.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 text-[13px] font-semibold">ارسال‌های مناسبت</h2>
          <Card className="divide-y divide-[#F0EDE1] overflow-hidden">
            {sends.slice(0, 50).map((s) => (
              <div key={s.id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-[12.5px] font-medium">{s.name}</p>
                  <Badge tone={OCCASION_TONE[s.status]}>{s.status === 'sent' ? 'ارسال‌شده' : s.status === 'missed' ? 'از دست رفته' : 'متوقف'}</Badge>
                </div>
                <p className="mt-0.5 text-[10.5px] text-muted">
                  {s.kind === 'due' ? 'یادآوری' : 'تبریک'} • {relativeTime(s.at)}
                </p>
              </div>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
}