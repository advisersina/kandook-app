import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  ChevronDown,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Modal,
  Select,
  TextArea,
  useToast,
} from '../components/ui';
import { CATEGORY_LABELS, CONSENT_LABELS, MESSAGE_STATUS, MessageStatusBadge } from '../components/status';
import { formatJalali, formatPhone, isoNow, renderTemplate, smsEstimate, uid } from '../lib/format';
import { SimulationNotice } from '../components/Layout';
import type { InboxCategory } from '../lib/types';

export default function ConversationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { conversations, sims, contacts, markConversationRead, appendMessage, updateMessageStatus, archiveConversation, deleteConversation, setConversationCategory } = useApp();
  const { notify } = useToast();
  const [text, setText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedSim, setSelectedSim] = useState(sims.find((s) => s.selected)?.id ?? sims[0]?.id ?? '');
  const endRef = useRef<HTMLDivElement>(null);

  const conversation = conversations.find((c) => c.id === id);
  const contact = useMemo(
    () => contacts.find((c) => c.id === conversation?.contactId || c.phone === conversation?.phone),
    [contacts, conversation],
  );

  useEffect(() => {
    if (conversation && conversation.unread > 0) markConversationRead(conversation.id);
  }, [conversation, markConversationRead]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [conversation?.messages.length]);

  if (!conversation) {
    return (
      <Card>
        <EmptyState
          title="گفتگو پیدا نشد"
          description="این گفتگو حذف شده یا نشانی آن درست نیست."
          action={<Button onClick={() => navigate('/inbox')}>بازگشت به صندوق</Button>}
        />
      </Card>
    );
  }

  const estimate = smsEstimate(text);

  const send = () => {
    const body = text.trim();
    if (!body) return;
    const msgId = uid('msg');
    appendMessage(conversation.id, {
      id: msgId,
      direction: 'out',
      body,
      at: isoNow(),
      status: 'queued',
      simId: selectedSim || null,
      campaignId: null,
    });
    setText('');
    notify('پیام در صف شبیه‌سازی قرار گرفت.', 'info');
    window.setTimeout(() => {
      updateMessageStatus(conversation.id, msgId, 'submitted');
      window.setTimeout(() => updateMessageStatus(conversation.id, msgId, 'delivered'), 2200);
    }, 1400);
  };

  return (
    <div className="animate-fade">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Link to="/inbox" className="inline-flex h-11 items-center gap-1.5 rounded-[12px] pl-2 pr-3 text-[12.5px] text-ink/75 hover:bg-forest/5">
          <ArrowRight size={17} /> صندوق
        </Link>
        <div className="flex items-center gap-1">
          <IconButton label="اطلاعات گفتگو" onClick={() => setDetailsOpen(true)}>
            <UserRound size={18} />
          </IconButton>
          <IconButton
            label={conversation.archived ? 'خروج از بایگانی' : 'بایگانی گفتگو'}
            onClick={() => {
              archiveConversation(conversation.id, !conversation.archived);
              notify(conversation.archived ? 'گفتگو از بایگانی خارج شد.' : 'گفتگو بایگانی شد.');
            }}
          >
            {conversation.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
          </IconButton>
          <IconButton label="حذف گفتگو" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={18} />
          </IconButton>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center gap-3 border-b border-[#EFEBDE] px-4 py-3.5">
          <div className="grid h-11 w-11 place-items-center rounded-full bg-forest text-[15px] font-semibold text-softgold">
            {(conversation.name || '؟').slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px] font-semibold">{conversation.name || 'بدون نام'}</p>
            <p className="ltr text-right text-[11.5px] text-muted">{formatPhone(conversation.phone)}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Badge tone={conversation.category === 'campaign' ? 'gold' : conversation.category === 'uncategorized' ? 'warning' : 'neutral'}>
              {CATEGORY_LABELS[conversation.category]}
            </Badge>
            {contact && (
              <Badge tone={CONSENT_LABELS[contact.consent].tone}>{CONSENT_LABELS[contact.consent].label}</Badge>
            )}
          </div>
        </div>

        <div className="max-h-[52vh] min-h-[240px] space-y-3 overflow-y-auto bg-[#FAF8F1] px-3.5 py-4 sm:px-5">
          {conversation.messages.map((m) => (
            <div key={m.id} className={`flex ${m.direction === 'out' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-[14px] px-3.5 py-2.5 text-[13px] leading-7 shadow-[0_1px_1px_rgba(6,44,38,0.04)]
                  ${m.direction === 'out' ? 'bg-forest text-white rounded-bl-[4px]' : 'bg-card border border-[#EAE6D9] rounded-br-[4px]'}`}
              >
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <div className={`mt-1.5 flex items-center gap-2 ${m.direction === 'out' ? 'text-white/60' : 'text-muted'}`}>
                  <span className="ltr text-[10px]">{formatJalali(m.at, true)}</span>
                  {m.direction === 'out' && (
                    <span
                      className={`rounded-full px-1.5 text-[9.5px] ${
                        m.status === 'failed'
                          ? 'bg-error/25 text-white'
                          : m.status === 'delivered'
                            ? 'bg-success/30 text-white'
                            : 'bg-white/15 text-white/90'
                      }`}
                    >
                      {MESSAGE_STATUS[m.status].label}
                    </span>
                  )}
                  {m.campaignId && m.direction === 'out' && (
                    <span className="rounded-full bg-gold/25 px-1.5 text-[9.5px] text-white">کمپین</span>
                  )}
                </div>
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <div className="border-t border-[#EFEBDE] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10.5px] text-muted">
              <span>ارسال از</span>
              <div className="relative">
                <Select
                  value={selectedSim}
                  onChange={(e) => setSelectedSim(e.target.value)}
                  className="!h-8 !w-auto !rounded-full !border-[#E4E0D2] !py-0 !pr-2.5 !pl-6 !text-[10.5px]"
                  aria-label="انتخاب سیم‌کارت"
                >
                  {sims.map((s) => (
                    <option key={s.id} value={s.id}>
                      سیم {s.slot} — {s.operator} ({s.lineType})
                    </option>
                  ))}
                </Select>
                <ChevronDown size={11} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted" />
              </div>
            </div>
            <span className="text-[10.5px] text-muted">
              {estimate.chars.toLocaleString('fa-IR')} نویسه • {estimate.segments.toLocaleString('fa-IR')} بخش
            </span>
          </div>
          <div className="flex items-end gap-2">
            <TextArea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={1}
              placeholder="پاسخ خود را بنویسید…"
              className="!min-h-[46px] !rounded-[14px] !py-2.5 text-[13px]"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <Button onClick={send} disabled={!text.trim()} className="shrink-0" size="md">
              ارسال
            </Button>
          </div>
          <p className="mt-1.5 text-[10px] text-muted">ارسال واقعی در این نسخه فعال نیست؛ وضعیت پیام شبیه‌سازی می‌شود.</p>
        </div>
      </Card>

      <div className="mt-3">
        <SimulationNotice>
          این گفتگو نمونه است. پیام‌ها به شبکه اپراتور ارسال نمی‌شوند و روی همین مرورگر ذخیره می‌شوند.
        </SimulationNotice>
      </div>

      <Modal open={detailsOpen} onClose={() => setDetailsOpen(false)} title="اطلاعات گفتگو">
        <div className="space-y-3 text-[13px]">
          <Row label="نام نمایشی" value={conversation.name || '—'} />
          <Row label="شماره" value={<span className="ltr">{formatPhone(conversation.phone)}</span>} />
          <Row label="دسته‌بندی" value={CATEGORY_LABELS[conversation.category]} />
          <Row label="تاریخ ایجاد" value={formatJalali(conversation.createdAt)} />
          <Row label="شماره مخاطب" value={contact ? `${contact.firstName} ${contact.lastName}` : 'در دفترچه ثبت نشده'} />
          {contact && <Row label="وضعیت رضایت" value={CONSENT_LABELS[contact.consent].label} />}
          {contact && <Row label="لغو عضویت" value={contact.unsubscribed ? 'بله' : 'خیر'} />}

          <div className="pt-2">
            <p className="label">تغییر دسته‌بندی دستی</p>
            <p className="hint mb-2">
              کندوک پیام نامشخص را خودکار به کمپین نسبت نمی‌دهد. دسته‌بندی را خودتان انتخاب کنید.
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(['personal', 'campaign', 'sent', 'uncategorized'] as InboxCategory[]).map((cat) => (
                <button
                  key={cat}
                  onClick={() => {
                    setConversationCategory(conversation.id, cat);
                    notify(`دسته‌بندی به «${CATEGORY_LABELS[cat]}» تغییر کرد.`);
                  }}
                  className={`h-10 rounded-[11px] border text-[12px] transition ${
                    conversation.category === cat
                      ? 'border-forest bg-forest text-white'
                      : 'border-[#E4E0D2] bg-card text-ink/75 hover:border-evergreen/40'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>
          {contact && (
            <Link to={`/contacts/${contact.id}`} className="mt-1 block text-[12px] font-medium text-evergreen hover:underline">
              مشاهده پرونده مخاطب
            </Link>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          deleteConversation(conversation.id);
          notify('گفتگو حذف شد.');
          navigate('/inbox');
        }}
        title="حذف گفتگو"
        description="این گفتگو و همه پیام‌های آن از حافظه محلی این دستگاه حذف می‌شود. این عمل قابل بازگشت نیست."
        confirmLabel="حذف کن"
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[#F2EFE4] pb-2">
      <span className="text-muted">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
