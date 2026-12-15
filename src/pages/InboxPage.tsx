import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Download, Inbox, MessageSquarePlus, Search } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Button, Card, EmptyState, PageHeader, SearchInput, SegmentedTabs } from '../components/ui';
import { CATEGORY_LABELS, MessageStatusBadge } from '../components/status';
import { formatPhone, relativeTime } from '../lib/format';
import { isNativeApp, readDeviceInbox } from '../services/smsGateway';
import { useToast } from '../components/ui';
import type { Conversation } from '../lib/types';

const TABS = [
  { key: 'all', label: 'همه' },
  { key: 'personal', label: 'شخصی' },
  { key: 'campaign', label: 'کمپین' },
  { key: 'sent', label: 'ارسالی' },
  { key: 'uncategorized', label: 'دسته‌بندی‌نشده' },
  { key: 'archived', label: 'بایگانی' },
];

export default function InboxPage() {
  const { conversations, importIncoming } = useApp();
  const { notify } = useToast();
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [syncing, setSyncing] = useState(false);

  const syncInbox = async () => {
    setSyncing(true);
    try {
      const messages = await readDeviceInbox(100);
      const added = importIncoming(messages);
      notify(added > 0 ? `${added.toLocaleString('fa-IR')} پیامک از گوشی اضافه شد.` : 'پیامک جدیدی پیدا نشد.', added > 0 ? 'success' : 'info');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'خواندن پیامک‌های گوشی ناموفق بود.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const counts = useMemo(() => {
    const base = conversations.filter((c) => !c.archived);
    return {
      all: base.length,
      personal: base.filter((c) => c.category === 'personal').length,
      campaign: base.filter((c) => c.category === 'campaign').length,
      sent: base.filter((c) => c.category === 'sent').length,
      uncategorized: base.filter((c) => c.category === 'uncategorized').length,
      archived: conversations.filter((c) => c.archived).length,
    } as Record<string, number>;
  }, [conversations]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations
      .filter((c) => {
        if (tab === 'archived') return c.archived;
        if (c.archived) return false;
        if (tab === 'all') return true;
        return c.category === tab;
      })
      .filter((c) => {
        if (!q) return true;
        const haystack = [c.name, c.phone, ...c.messages.map((m) => m.body)].join(' ').toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [conversations, tab, query]);

  const totalUnread = conversations.reduce((s, c) => s + (c.archived ? 0 : c.unread), 0);

  return (
    <div className="animate-fade">
      <PageHeader
        title="صندوق پیامک"
        subtitle={`صندوق اختصاصی کندوک • ${totalUnread.toLocaleString('fa-IR')} پیام خوانده‌نشده`}
        actions={
          <div className="flex items-center gap-1.5">
            {isNativeApp() && (
              <Button size="sm" variant="outline" icon={<Download size={15} />} loading={syncing} onClick={() => void syncInbox()}>
                پیامک‌های گوشی
              </Button>
            )}
            <Link to="/inbox/new">
              <Button size="sm" icon={<MessageSquarePlus size={16} />}>
                نوشتن
              </Button>
            </Link>
          </div>
        }
      />

      <div className="space-y-3">
        <SearchInput value={query} onChange={setQuery} placeholder="جستجوی نام، شماره یا متن پیام…" />

        <SegmentedTabs tabs={TABS.map((t) => ({ ...t, count: counts[t.key] }))} value={tab} onChange={setTab} />
      </div>

      <div className="mt-4">
        {list.length === 0 ? (
          <Card>
            <EmptyState
              icon={query ? <Search size={22} /> : tab === 'archived' ? <Archive size={22} /> : <Inbox size={22} />}
              title={query ? 'نتیجه‌ای پیدا نشد' : tab === 'archived' ? 'بایگانی خالی است' : 'پیامی در این دسته نیست'}
              description={
                query
                  ? 'عبارت جستجو را تغییر دهید. جستجو روی نام، شماره و متن پیام انجام می‌شود.'
                  : 'با نوشتن پیام جدید یا دریافت پیام نمونه، این بخش پر می‌شود.'
              }
              action={
                <Link to="/inbox/new">
                  <Button size="sm" icon={<MessageSquarePlus size={15} />}>نوشتن پیام</Button>
                </Link>
              }
            />
          </Card>
        ) : (
          <Card className="divide-y divide-[#F0EDE1] overflow-hidden">
            {list.map((c) => (
              <ConversationRow key={c.id} conversation={c} />
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}

function ConversationRow({ conversation: c }: { conversation: Conversation }) {
  const last = c.messages[c.messages.length - 1];
  return (
    <Link to={`/inbox/${c.id}`} className="block px-4 py-3.5 transition hover:bg-warm/60">
      <div className="flex min-w-0 items-start gap-3">
        <div className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-forest/[0.07] text-[13px] font-semibold text-evergreen">
          {(c.name || '؟').slice(0, 1)}
          {c.unread > 0 && <span className="absolute -left-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-gold" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className={`truncate text-[14px] ${c.unread > 0 ? 'font-semibold' : 'font-medium'}`}>{c.name || 'بدون نام'}</p>
            <span className="ltr shrink-0 text-[10.5px] text-muted">{formatPhone(c.phone)}</span>
            <span className="mr-auto shrink-0 text-[10.5px] text-muted">{relativeTime(c.updatedAt)}</span>
          </div>
          <div className="mt-1 flex min-w-0 items-center gap-2">
            <p className={`min-w-0 flex-1 truncate text-[12.5px] ${c.unread > 0 ? 'text-ink' : 'text-muted'}`}>
              {last?.direction === 'out' && <span className="text-muted">شما: </span>}
              {last?.body ?? 'بدون پیام'}
            </p>
            {last && (
              <span className="hidden shrink-0 sm:block">
                <MessageStatusBadge status={last.status} subtle />
              </span>
            )}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <Badge tone={c.category === 'campaign' ? 'gold' : c.category === 'uncategorized' ? 'warning' : 'neutral'} className="!py-0 !text-[10px]">
              {CATEGORY_LABELS[c.category]}
            </Badge>
            {c.archived && <Badge tone="neutral" className="!py-0 !text-[10px]">بایگانی</Badge>}
            {c.unread > 0 && (
              <span className="ltr rounded-full bg-forest px-1.5 text-[10px] font-medium text-white">
                {c.unread.toLocaleString('fa-IR')}
              </span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
