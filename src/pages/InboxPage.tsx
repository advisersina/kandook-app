import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive, Building2, Inbox, Megaphone, MessageSquarePlus, Plus, RefreshCw, Search, Settings2, SlidersHorizontal, Star, Undo2 } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, BottomSheet, Button, Callout, Card, Checkbox, EmptyState, Field, Input, Modal, PageHeader, SearchInput, SegmentedTabs, Select, TextArea, useToast } from '../components/ui';
import { checkSmsPermissions, isDefaultSmsApp, isNativeApp, openDefaultSmsSettings, readDeviceInbox, requestSmsPermissions } from '../services/smsGateway';
import { filterNewInboxMessages, mapDeviceInboxMessages } from '../lib/deviceInbox';
import { MessageStatusBadge, bucketTone } from '../components/status';
import { formatPhone, relativeTime } from '../lib/format';
import { INBOX_BUCKET_LABELS, normalizeSenderAddress, senderKey } from '../lib/inboxClassifier';
import type { Conversation, InboxBucket, InboxMeta, SenderRule } from '../lib/types';
import type { OptOutUndoInfo } from '../lib/optOut';

const TABS = [
  { key: 'all', label: 'همه پیام‌ها' },
  { key: 'priority', label: 'پیام‌های مهم' },
  { key: 'personal', label: 'شخصی' },
  { key: 'organizational', label: 'سازمانی' },
  { key: 'advertising', label: 'تبلیغاتی و خدماتی' },
  { key: 'archived', label: 'بایگانی' },
];

const VALID_TABS = new Set(TABS.map((t) => t.key));

const TAB_ACTIVE: Record<string, string> = {
  all: 'bg-forest text-white',
  priority: 'bg-warning text-white',
  personal: 'bg-inbox-personal text-white',
  organizational: 'bg-inbox-org text-white',
  advertising: 'bg-inbox-ads text-white',
  archived: 'bg-tools text-white',
};

const ROW_STYLES: Record<InboxBucket, { rail: string; avatar: string; unread: string }> = {
  personal: {
    rail: 'bg-inbox-personal',
    avatar: 'bg-inbox-personal-soft text-inbox-personal',
    unread: 'bg-inbox-personal',
  },
  organizational: {
    rail: 'bg-inbox-org',
    avatar: 'bg-inbox-org-soft text-inbox-org',
    unread: 'bg-inbox-org',
  },
  advertising: {
    rail: 'bg-inbox-ads',
    avatar: 'bg-inbox-ads-soft text-inbox-ads',
    unread: 'bg-inbox-ads',
  },
};

const ARCHIVED_ROW_STYLE = {
  rail: 'bg-line-strong',
  avatar: 'bg-tools-soft text-tools',
  unread: 'bg-tools',
};

const ADVERTISING_KIND_LABELS: Record<string, string> = {
  all: 'همه',
  promotional: 'تبلیغاتی',
  service: 'خدماتی',
  unknown: 'نامشخص',
};

interface UndoMoveItem {
  conversationId: string;
  previousInbox: InboxMeta;
  previousRule: SenderRule | null;
  senderKey: string;
}

export default function InboxPage() {
  const { conversations, senderRules, importIncoming, undoOptOut, inboxOf, setConversationsBucket, setSenderRuleBucket, deleteSenderRule, setConversationInbox } = useApp();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('view') ?? 'all';
  const [tab, setTab] = useState(VALID_TABS.has(initialTab) ? initialTab : 'all');
  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [manualSender, setManualSender] = useState('');
  const [manualBody, setManualBody] = useState('');
  const [manualError, setManualError] = useState('');
  const [advertisingKindFilter, setAdvertisingKindFilter] = useState<'all' | 'promotional' | 'service' | 'unknown'>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftKind, setDraftKind] = useState<'all' | 'promotional' | 'service' | 'unknown'>('all');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [undoMove, setUndoMove] = useState<{ items: UndoMoveItem[] } | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [defaultSms, setDefaultSms] = useState<boolean | null>(null);
  const [defaultBusy, setDefaultBusy] = useState(false);
  const native = isNativeApp();

  useEffect(() => {
    if (!native) {
      setDefaultSms(false);
      return;
    }
    let active = true;
    const refreshDefaultSms = async () => {
      const value = await isDefaultSmsApp();
      if (active) setDefaultSms(value);
    };
    void refreshDefaultSms();
    window.addEventListener('focus', refreshDefaultSms);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshDefaultSms);
    };
  }, [native]);

  const makeDefaultSmsApp = async () => {
    if (!native) {
      notify('این کار فقط در برنامه اندروید ممکن است.', 'info');
      return;
    }
    setDefaultBusy(true);
    try {
      const permission = await checkSmsPermissions();
      if (!permission.sms) {
        const granted = await requestSmsPermissions();
        if (!granted) {
          notify('اجازه خواندن پیامک داده نشد. برای خواندن صندوق، مجوز پیامک را روشن کنید.', 'error');
          return;
        }
      }
      await openDefaultSmsSettings();
      notify('یارمک را در صفحه پیش‌فرض پیامک انتخاب کنید و به برنامه برگردید.', 'info');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'باز کردن تنظیمات پیش‌فرض پیامک ناموفق بود.', 'error');
    } finally {
      setDefaultBusy(false);
    }
  };

  const syncInbox = async () => {
    if (!native) {
      notify('خواندن صندوق گوشی فقط در برنامه اندروید ممکن است.', 'info');
      return;
    }
    setSyncing(true);
    try {
      const isDefault = await isDefaultSmsApp();
      setDefaultSms(isDefault);
      if (!isDefault) {
        notify('برای خواندن صندوق، ابتدا یارمک را اپ پیش‌فرض پیامک کنید.', 'info');
        return;
      }
      const permission = await checkSmsPermissions();
      if (!permission.sms) {
        const granted = await requestSmsPermissions();
        if (!granted) {
          notify('اجازه خواندن پیامک داده نشد.', 'error');
          return;
        }
      }
      const raw = await readDeviceInbox(200);
      const fresh = filterNewInboxMessages(mapDeviceInboxMessages(raw), conversations);
      const result = importIncoming(fresh);
      notify(
        result.added > 0
          ? `${result.added.toLocaleString('fa-IR')} پیامک از گوشی اضافه شد.`
          : 'پیامک جدیدی پیدا نشد.',
        result.added > 0 ? 'success' : 'info',
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : 'خواندن پیامک‌های گوشی ناموفق بود.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    const onInboxUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ added: number; optOuts: OptOutUndoInfo[] }>).detail;
      if (!detail) return;
      if (detail.optOuts.length > 0) {
        const first = detail.optOuts[0];
        const undone = detail.optOuts;
        notify(`پیام تازه رسید. شماره ${formatPhone(first.phone)} لغو عضویت شد.`, 'info', {
          label: 'بازگرداندن',
          onClick: () => {
            let ok = true;
            undone.forEach((item) => {
              const outcome = undoOptOut(item);
              if (!outcome.ok) ok = false;
            });
            if (ok) notify('لغو عضویت بازگردانده شد.', 'success');
            else notify('بازگرداندن لغو عضویت کامل نشد.', 'error');
          },
        });
      } else if (detail.added > 0) {
        notify(`${detail.added.toLocaleString('fa-IR')} پیامک تازه رسید.`, 'success');
      }
    };
    window.addEventListener('kandook:inbox-updated', onInboxUpdated);
    return () => window.removeEventListener('kandook:inbox-updated', onInboxUpdated);
  }, [notify, undoOptOut]);

  useEffect(() => {
    const view = searchParams.get('view');
    if (view && VALID_TABS.has(view) && view !== tab) setTab(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const changeTab = (next: string) => {
    setTab(next);
    setSearchParams(next === 'all' ? {} : { view: next }, { replace: true });
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const activeFilterCount = advertisingKindFilter === 'all' ? 0 : 1;
  const openFilters = () => {
    setDraftKind(advertisingKindFilter);
    setFiltersOpen(true);
  };
  const applyFilters = () => {
    setAdvertisingKindFilter(draftKind);
    setFiltersOpen(false);
  };
  const clearFilters = () => {
    setDraftKind('all');
    setAdvertisingKindFilter('all');
  };

  const openAddMessage = () => {
    setManualSender('');
    setManualBody('');
    setManualError('');
    setAddOpen(true);
  };

  const addManualMessage = () => {
    const sender = normalizeSenderAddress(manualSender);
    const body = manualBody.trim();
    if (!manualSender.trim()) {
      setManualError('شماره یا نام فرستنده را وارد کنید.');
      return;
    }
    if (!sender) {
      setManualError('فرستنده معتبر نیست. شماره موبایل، کد کوتاه یا نام فرستنده را وارد کنید.');
      return;
    }
    if (!body) {
      setManualError('متن پیام را وارد کنید.');
      return;
    }
    const result = importIncoming([{ phoneNumber: manualSender.trim(), body, date: Date.now() }]);
    if (result.optOuts.length > 0) {
      const first = result.optOuts[0];
      const undone = result.optOuts;
      notify(`شماره ${formatPhone(first.phone)} لغو عضویت شد.`, 'info', {
        label: 'بازگرداندن',
        onClick: () => {
          let ok = true;
          undone.forEach((item) => {
            const outcome = undoOptOut(item);
            if (!outcome.ok) ok = false;
          });
          if (ok) notify('لغو عضویت بازگردانده شد.', 'success');
          else notify('بازگرداندن لغو عضویت کامل نشد.', 'error');
        },
      });
    } else {
      notify('پیام به صندوق اضافه شد.', 'success');
    }
    setAddOpen(false);
  };

  const metaMap = useMemo(() => {
    const map = new Map<string, InboxMeta>();
    conversations.forEach((c) => map.set(c.id, inboxOf(c)));
    return map;
  }, [conversations, inboxOf]);

  const counts = useMemo(() => {
    const base = conversations.filter((c) => !c.archived);
    const countBucket = (bucket: InboxMeta['bucket']) => base.filter((c) => metaMap.get(c.id)?.bucket === bucket).length;
    return {
      all: base.length,
      priority: base.filter((c) => metaMap.get(c.id)?.priority).length,
      personal: countBucket('personal'),
      organizational: countBucket('organizational'),
      advertising: countBucket('advertising'),
      archived: conversations.filter((c) => c.archived).length,
    } as Record<string, number>;
  }, [conversations, metaMap]);

  const advertisingKindCounts = useMemo(() => {
    const base = conversations.filter((c) => !c.archived && metaMap.get(c.id)?.bucket === 'advertising');
    const countKind = (kind: string) => (kind === 'all' ? base.length : base.filter((c) => metaMap.get(c.id)?.advertisingKind === kind).length);
    return {
      all: countKind('all'),
      promotional: countKind('promotional'),
      service: countKind('service'),
      unknown: countKind('unknown'),
    };
  }, [conversations, metaMap]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations
      .filter((c) => {
        const meta = metaMap.get(c.id);
        if (advertisingKindFilter !== 'all' && meta?.advertisingKind !== advertisingKindFilter) return false;
        if (tab === 'archived') return c.archived;
        if (c.archived) return false;
        if (tab === 'all') return true;
        if (tab === 'priority') return Boolean(meta?.priority);
        if (meta?.bucket !== tab) return false;
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        const meta = metaMap.get(c.id);
        const haystack = [c.name, c.phone, meta?.bucket ? INBOX_BUCKET_LABELS[meta.bucket] : '', ...c.messages.map((m) => m.body)].join(' ').toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        if (tab === 'priority') {
          const pa = Number(metaMap.get(a.id)?.priority) || 0;
          const pb = Number(metaMap.get(b.id)?.priority) || 0;
          if (pa !== pb) return pb - pa;
        }
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [conversations, tab, query, metaMap, advertisingKindFilter]);

  const totalUnread = conversations.reduce((s, c) => s + (c.archived ? 0 : c.unread), 0);

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const captureUndo = (ids: string[]) => {
    const selectedConversations = conversations.filter((c) => ids.includes(c.id));
    const keys = new Set(selectedConversations.map((c) => senderKey(c.phone)));
    const items: UndoMoveItem[] = conversations
      .filter((c) => keys.has(senderKey(c.phone)))
      .map((c) => {
        const key = senderKey(c.phone);
        return {
          conversationId: c.id,
          previousInbox: inboxOf(c),
          previousRule: senderRules.find((r) => r.senderKey === key) ?? null,
          senderKey: key,
        };
      });
    setUndoMove({ items });
  };

  const moveOne = (id: string) => {
    const conv = conversations.find((c) => c.id === id);
    if (!conv) return;
    captureUndo([id]);
    setConversationsBucket([id], 'organizational');
    notify('به سازمانی منتقل شد. قاعده برای همین فرستنده ذخیره شد.', 'success');
  };

  const moveSelected = () => {
    if (selectedIds.size === 0) return;
    captureUndo([...selectedIds]);
    setConversationsBucket([...selectedIds], 'organizational');
    setSelectionMode(false);
    setSelectedIds(new Set());
    notify(`${selectedIds.size.toLocaleString('fa-IR')} گفتگو منتقل شد.`, 'success');
  };

  const undoLastMove = () => {
    if (!undoMove) return;
    const byKey = new Map<string, SenderRule | null>();
    undoMove.items.forEach((item) => {
      if (!byKey.has(item.senderKey)) byKey.set(item.senderKey, item.previousRule);
    });
    byKey.forEach((rule, key) => {
      if (rule) setSenderRuleBucket(key, rule.bucket);
      else deleteSenderRule(key);
    });
    undoMove.items.forEach((item) => setConversationInbox(item.conversationId, item.previousInbox));
    setUndoMove(null);
    notify('انتقال بازگردانده شد.', 'info');
  };

  return (
    <div className="animate-fade">
      <PageHeader
        title="صندوق پیامک"
        tone="inbox"
        icon={<Inbox size={22} />}
        subtitle={`${INBOX_BUCKET_LABELS.personal}، ${INBOX_BUCKET_LABELS.organizational} و ${INBOX_BUCKET_LABELS.advertising} • ${totalUnread.toLocaleString('fa-IR')} خوانده‌نشده`}
        actions={
          <Link to="/inbox/new" className="w-full sm:w-auto">
            <Button size="sm" icon={<MessageSquarePlus size={16} />} className="w-full whitespace-nowrap sm:w-auto">
              نوشتن
            </Button>
          </Link>
        }
      />

      {native && defaultSms === false && (
        <div className="mb-3">
          <Callout tone="warning" title="یارمک هنوز اپ پیش‌فرض پیامک نیست">
            برای خواندن صندوق ورودی گوشی، یارمک باید اپ پیش‌فرض پیامک باشد. با زدن دکمه، صفحه تنظیمات پیش‌فرض پیامک باز می‌شود؛ یارمک را انتخاب کنید و به برنامه برگردید. اگر مجوز خواندن پیامک داده نشده باشد، اول از شما پرسیده می‌شود.
            <div className="mt-2">
              <Button size="sm" onClick={() => void makeDefaultSmsApp()} loading={defaultBusy}>
                پیش‌فرض کردن برنامه
              </Button>
            </div>
          </Callout>
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          icon={<RefreshCw size={15} />}
          loading={syncing}
          onClick={() => void syncInbox()}
          className="grow whitespace-nowrap"
        >
          پیامک‌های گوشی
        </Button>
        <Button size="sm" variant="outline" icon={<Plus size={15} />} onClick={openAddMessage} className="grow whitespace-nowrap">
          افزودن پیام
        </Button>
        <Button size="sm" variant="outline" icon={<Settings2 size={15} />} onClick={() => setRulesOpen(true)} className="grow whitespace-nowrap">
          قواعد فرستنده
        </Button>
        <Button
          size="sm"
          variant="outline"
          icon={<SlidersHorizontal size={15} />}
          onClick={openFilters}
          className="grow whitespace-nowrap"
          aria-label={activeFilterCount > 0 ? `فیلترها، ${activeFilterCount.toLocaleString('fa-IR')} فیلتر فعال` : 'فیلترها'}
        >
          <span className="inline-flex items-center gap-1.5">
            فیلترها
            {activeFilterCount > 0 && (
              <span className="ltr inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-forest px-1.5 text-[12px] font-semibold text-white">
                {activeFilterCount.toLocaleString('fa-IR')}
              </span>
            )}
          </span>
        </Button>
      </div>

      <div className="space-y-3">
        <SearchInput value={query} onChange={setQuery} placeholder="جستجوی نام، شماره، دسته یا متن پیام…" />
        <SegmentedTabs
          tabs={TABS.map((t) => ({ ...t, count: counts[t.key], activeClass: TAB_ACTIVE[t.key] }))}
          value={tab}
          onChange={changeTab}
          centerActive
        />
        {tab === 'priority' && (
          <p className="rounded-[14px] border border-warning/30 bg-warning/[0.07] px-3 py-2.5 text-[14px] leading-6 text-ink/80">
            <Star size={13} className="ml-1 inline fill-warning text-warning" />
            «پیام‌های مهم» یک نمای جداگانه روی هر سه صندوق است، نه دسته چهارم. نشانه‌های متن فقط اولویت را پیشنهاد می‌دهند و هویت فرستنده را تأیید نمی‌کنند.
          </p>
        )}
        {tab === 'advertising' && (
          <div className="flex flex-wrap items-center gap-2">
            {!selectionMode ? (
              <Button size="sm" variant="outline" onClick={() => setSelectionMode(true)} className="grow whitespace-nowrap sm:grow-0">
                انتخاب چندتایی
              </Button>
            ) : (
              <>
                <Button size="sm" variant="outline" onClick={() => setSelectedIds(new Set(list.map((c) => c.id)))} className="grow whitespace-nowrap sm:grow-0">
                  انتخاب همه
                </Button>
                <Button size="sm" variant="outline" onClick={() => setSelectedIds(new Set())} className="grow whitespace-nowrap sm:grow-0">
                  لغو انتخاب
                </Button>
                <Button size="sm" onClick={moveSelected} disabled={selectedIds.size === 0} className="w-full whitespace-normal sm:w-auto">
                  انتقال انتخاب‌شده‌ها به سازمانی
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setSelectionMode(false); setSelectedIds(new Set()); }} className="grow whitespace-nowrap sm:grow-0">
                  پایان انتخاب
                </Button>
              </>
            )}
          </div>
        )}
        {undoMove && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-forest/15 bg-forest/[0.04] px-3 py-2.5 text-[14px] text-ink/80">
            <span>انتقال اخیر را می‌توانید بازگردانید.</span>
            <Button size="sm" variant="outline" icon={<Undo2 size={14} />} onClick={undoLastMove}>
              بازگردانی
            </Button>
          </div>
        )}
      </div>

      <div className="mt-4">
        {list.length === 0 ? (
          <Card>
            <EmptyState
              icon={query ? <Search size={22} /> : tab === 'archived' ? <Archive size={22} /> : <Inbox size={22} />}
              title={query ? 'نتیجه‌ای پیدا نشد' : tab === 'archived' ? 'بایگانی خالی است' : 'پیامی در این بخش نیست'}
              description={
                query
                  ? 'عبارت جستجو یا فیلتر را تغییر دهید.'
                  : 'پیام دریافتی را با دکمه «افزودن پیام» وارد کنید یا پیام تازه بنویسید.'
              }
              action={<Link to="/inbox/new"><Button size="sm" icon={<MessageSquarePlus size={15} />}>نوشتن پیام</Button></Link>}
            />
          </Card>
        ) : (
          <Card className="overflow-hidden divide-y divide-line">
            {list.map((c) => (
              <ConversationRow
                key={c.id}
                conversation={c}
                meta={metaMap.get(c.id)}
                selectable={selectionMode && tab === 'advertising' && !c.archived}
                selected={selectedIds.has(c.id)}
                onToggle={() => toggleSelected(c.id)}
                showMove={tab === 'advertising' && !c.archived}
                onMove={() => moveOne(c.id)}
              />
            ))}
          </Card>
        )}
      </div>

      <BottomSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="فیلترهای صندوق"
        footer={
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1 !px-2" onClick={clearFilters}>
              پاک کردن
            </Button>
            <Button variant="ghost" className="flex-1 !px-2" onClick={() => setFiltersOpen(false)}>
              بستن
            </Button>
            <Button className="flex-1 !px-2" onClick={applyFilters}>
              اعمال
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-[14px] font-medium text-ink">نوع پیام</p>
            <div className="grid grid-cols-2 gap-2">
              {(['all', 'promotional', 'service', 'unknown'] as const).map((kind) => {
                const active = draftKind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDraftKind(kind)}
                    className={`flex min-h-[44px] items-center justify-between gap-2 rounded-[14px] border px-3 py-2 text-right text-[14px] transition ${
                      active ? 'border-inbox-ads bg-inbox-ads font-semibold text-white' : 'border-line bg-card text-ink/75 hover:border-inbox-ads/40'
                    }`}
                  >
                    <span className="min-w-0">{ADVERTISING_KIND_LABELS[kind]}</span>
                    <span className={`ltr shrink-0 text-[12px] ${active ? 'text-white' : 'text-muted'}`}>
                      {advertisingKindCounts[kind].toLocaleString('fa-IR')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-[14px] leading-7 text-muted">
            با انتخاب «تبلیغاتی»، «خدماتی» یا «نامشخص»، فقط گفتگوهای همان نوع نمایش داده می‌شوند. «همه» فیلتر نوع پیام را برمی‌دارد.
          </p>
        </div>
      </BottomSheet>

      <Modal open={rulesOpen} onClose={() => setRulesOpen(false)} title="مدیریت قواعد فرستنده">
        <div className="space-y-3 text-[14px]">
          <p className="text-[14px] leading-5 text-muted">
            قواعد ذخیره‌شده تعیین می‌کنند پیام‌های هر فرستنده در کدام صندوق نمایش داده شوند. حذف یک قاعده، دسته‌بندی را دوباره بر پایه محتوا محاسبه می‌کند.
          </p>
          {senderRules.length === 0 ? (
            <p className="rounded-[14px] border border-line bg-warm/40 px-3 py-4 text-center text-muted">قاعده ذخیره‌شده‌ای نیست.</p>
          ) : (
            <div className="space-y-2">
              {[...senderRules].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((rule) => {
                const affected = conversations.filter((c) => senderKey(c.phone) === rule.senderKey).length;
                return (
                  <div key={rule.id} className="rounded-[14px] border border-line bg-card p-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{rule.senderName || rule.senderKey}</p>
                      <p className="ltr truncate text-[12px] text-muted">{rule.senderKey}</p>
                      <p className="mt-1 text-[12px] text-muted">{affected.toLocaleString('fa-IR')} گفتگو</p>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <Select
                          value={rule.bucket}
                          onChange={(e) => setSenderRuleBucket(rule.senderKey, e.target.value as any)}
                          className="!h-11 !text-[14px]"
                        >
                          <option value="personal">شخصی</option>
                          <option value="organizational">سازمانی</option>
                          <option value="advertising">تبلیغاتی و خدماتی</option>
                        </Select>
                      </div>
                      <Button size="sm" variant="ghost" className="shrink-0 !text-error" onClick={() => deleteSenderRule(rule.senderKey)}>
                        حذف
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="افزودن پیام به صندوق"
        footer={
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setAddOpen(false)}>
              انصراف
            </Button>
            <Button className="flex-1" onClick={addManualMessage}>
              افزودن پیام
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="rounded-[14px] border border-line bg-warm/50 px-3 py-2.5 text-[14px] leading-6 text-muted">
            به دلیل محدودیت امنیتی گوگل، یارمک صندوق پیامک گوشی را مستقیم نمی‌خواند. متن پیامک دریافتی را از برنامه پیام‌رسان کپی کنید و اینجا وارد کنید. پیام فقط روی همین دستگاه ذخیره می‌شود.
          </p>
          <Field label="فرستنده" required hint="شماره موبایل، کد کوتاه یا نام فرستنده">
            <Input
              value={manualSender}
              onChange={(e) => setManualSender(e.target.value)}
              placeholder="مثلاً 09121234567 یا بانک ملت"
            />
          </Field>
          <Field label="متن پیام" required>
            <TextArea
              value={manualBody}
              onChange={(e) => setManualBody(e.target.value)}
              rows={4}
              placeholder="متن پیامک را اینجا بچسبانید…"
            />
          </Field>
          {manualError && (
            <p className="text-[14px] leading-6 text-error" role="alert">
              {manualError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}

function ConversationRow({
  conversation: c,
  meta,
  selectable,
  selected,
  onToggle,
  showMove,
  onMove,
}: {
  conversation: Conversation;
  meta?: InboxMeta;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
  showMove: boolean;
  onMove: () => void;
}) {
  const last = c.messages[c.messages.length - 1];
  const inbox = meta;
  const rowStyle = c.archived ? ARCHIVED_ROW_STYLE : inbox ? ROW_STYLES[inbox.bucket] : ARCHIVED_ROW_STYLE;
  return (
    <div className="relative flex flex-wrap items-center gap-2 py-3.5 pl-4 pr-5 transition hover:bg-warm/60">
      <span aria-hidden className={`absolute inset-y-0 right-0 w-1 ${rowStyle.rail}`} />
      {selectable && (
        <Checkbox
          checked={selected}
          onChange={() => onToggle()}
          label=""
          className="!min-h-[44px] min-w-[44px] shrink-0 items-center justify-center !py-0"
        />
      )}
      <Link to={`/inbox/${c.id}`} className="flex min-h-[44px] min-w-0 flex-1 basis-[180px]">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-[14px] ${rowStyle.avatar}`}>
            {inbox?.bucket === 'organizational' ? (
              <Building2 size={20} strokeWidth={1.9} aria-hidden />
            ) : inbox?.bucket === 'advertising' ? (
              <Megaphone size={19} strokeWidth={1.9} aria-hidden />
            ) : (
              <span className="text-[16px] font-bold">{(c.name || '؟').slice(0, 1)}</span>
            )}
            {c.unread > 0 && <span className="absolute -left-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-warning" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className={`truncate text-[16px] leading-6 ${c.unread > 0 ? 'font-semibold' : 'font-medium'}`}>{c.name || 'بدون نام'}</p>
              {inbox?.priority && <Star size={12} className="shrink-0 fill-warning text-warning" aria-label="پیام مهم" />}
              <span className="ltr shrink-0 text-[12px] text-muted">{formatPhone(c.phone)}</span>
              <span className="mr-auto shrink-0 text-[12px] text-muted">{relativeTime(c.updatedAt)}</span>
            </div>
            <div className="mt-1 flex min-w-0 items-center gap-2">
              <p className={`min-w-0 flex-1 truncate text-[14px] leading-6 ${c.unread > 0 ? 'text-ink' : 'text-muted'}`}>
                {last?.direction === 'out' && <span className="text-muted">شما: </span>}
                {last?.body ?? 'بدون پیام'}
              </p>
              {last && (
                <span className="hidden shrink-0 sm:block">
                  <MessageStatusBadge status={last.status} subtle />
                </span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {inbox && (
                <Badge tone={bucketTone(inbox.bucket)} className="!py-0 !text-[12px]">
                  {INBOX_BUCKET_LABELS[inbox.bucket]}
                </Badge>
              )}
              {inbox?.advertisingKind && inbox.bucket === 'advertising' && (
                <Badge tone="neutral" className="!py-0 !text-[12px]">{ADVERTISING_KIND_LABELS[inbox.advertisingKind]}</Badge>
              )}
              {inbox?.priority && inbox.priorityReasons[0] && (
                <span className="truncate text-[12px] text-muted">{inbox.priorityReasons[0]}</span>
              )}
              {inbox?.manual && <Badge tone="neutral" className="!py-0 !text-[12px]">دسته دستی</Badge>}
              {c.archived && <Badge tone="neutral" className="!py-0 !text-[12px]">بایگانی</Badge>}
              {c.unread > 0 && (
                <span className={`ltr mr-auto rounded-full px-1.5 text-[12px] font-semibold leading-5 text-white ${rowStyle.unread}`}>
                  {c.unread.toLocaleString('fa-IR')}
                </span>
              )}
            </div>
          </div>
        </div>
      </Link>
      {showMove && (
        <Button
          size="sm"
          variant="outline"
          className="w-full whitespace-normal sm:w-auto sm:shrink-0"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onMove(); }}
        >
          انتقال به سازمانی
        </Button>
      )}
    </div>
  );
}
