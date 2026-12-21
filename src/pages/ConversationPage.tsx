import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  BellRing,
  CheckCircle2,
  ChevronDown,
  Flag,
  MoreVertical,
  Send,
  Star,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Select,
  TextArea,
  useToast,
} from '../components/ui';
import { CONSENT_LABELS, MESSAGE_STATUS, bucketTone } from '../components/status';
import { FollowUpMessagePreview } from '../components/FollowUpMessagePreview';
import { JalaliDateFields, dateToJalaliValue, jalaliValueToDate, type JalaliValue } from '../components/JalaliDateFields';
import { formatJalali, formatPhone, isoNow, smsEstimate, uid } from '../lib/format';
import { INBOX_BUCKETS, INBOX_BUCKET_LABELS, SOURCE_LABELS, senderKey } from '../lib/inboxClassifier';
import { findOpenFollowUp } from '../lib/followUps';
import { buildFinalMessage, resolveMessageTools } from '../lib/messageTools';
import { canProcessPlusQueue } from '../lib/sendQueue';
import { dateToJalaali } from '../lib/jalali';
import type { InboxBucket, InboxMeta, SenderRule } from '../lib/types';

export default function ConversationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    conversations,
    sims,
    contacts,
    settings,
    followUps,
    markConversationRead,
    appendMessage,
    updateMessageStatus,
    archiveConversation,
    deleteConversation,
    setConversationBucket,
    setConversationsBucket,
    setSenderRuleBucket,
    deleteSenderRule,
    setConversationInbox,
    senderRules,
    setConversationPriority,
    saveFollowUp,
    completeFollowUp,
    deleteFollowUp,
    sendFollowUp,
    sendMessage,
    inboxOf,
  } = useApp();
  const { notify } = useToast();
  const [text, setText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [undoMove, setUndoMove] = useState<{ previousInbox: InboxMeta; previousRule: SenderRule | null; senderKey: string } | null>(null);
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [followUpText, setFollowUpText] = useState('');
  const [followUpDate, setFollowUpDate] = useState<JalaliValue>(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return dateToJalaliValue(tomorrow);
  });
  const [followUpTime, setFollowUpTime] = useState('09:00');
  const [followUpSimId, setFollowUpSimId] = useState(sims.find((s) => s.selected)?.id ?? sims[0]?.id ?? '');
  const [followUpSending, setFollowUpSending] = useState(false);
  const [selectedSim, setSelectedSim] = useState(sims.find((s) => s.selected)?.id ?? sims[0]?.id ?? '');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const conversation = conversations.find((c) => c.id === id);
  const contact = useMemo(
    () => contacts.find((c) => c.id === conversation?.contactId || c.phone === conversation?.phone),
    [contacts, conversation],
  );
  const openFollowUp = useMemo(
    () => (conversation ? findOpenFollowUp(followUps, conversation.id) : null),
    [conversation, followUps],
  );
  const inbox = conversation ? inboxOf(conversation) : null;
  const canUsePlus = canProcessPlusQueue(settings, new Date());
  const tools = resolveMessageTools(settings);
  const finalReply = buildFinalMessage(text, settings.signature ?? '', canUsePlus && tools.autoSignature);
  const currentYear = dateToJalaali(new Date()).jy;
  const years = Array.from({ length: 6 }, (_, i) => currentYear + i);
  const followUpSim = sims.find((s) => s.id === followUpSimId) ?? sims.find((s) => s.selected) ?? null;

  useEffect(() => {
    if (conversation && conversation.unread > 0) markConversationRead(conversation.id);
  }, [conversation, markConversationRead]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [conversation?.messages.length]);

  useEffect(() => {
    if (!actionsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actionsOpen]);

  useEffect(() => {
    if (conversation) {
      setFollowUpText(openFollowUp?.text ?? `سلام ${conversation.name || ''}`.trim() + '، پیگیری می‌کنم؛ لطفاً پاسخ بدهید.');
    }
    // Reset the draft only when switching to another conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation?.id, openFollowUp?.id]);

  if (!conversation || !inbox) {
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

  const estimate = smsEstimate(finalReply);

  const send = async () => {
    const body = finalReply.trim();
    if (!body || sending) return;
    const msgId = uid('msg');
    appendMessage(conversation.id, {
      id: msgId,
      attemptId: msgId,
      direction: 'out',
      body,
      at: isoNow(),
      status: 'queued',
      simId: selectedSim || null,
      campaignId: null,
    });
    setText('');
    setSending(true);
    const result = await sendMessage({
      simId: selectedSim,
      phone: conversation.phone,
      body,
      attemptId: msgId,
      messageId: msgId,
    });
    updateMessageStatus(conversation.id, msgId, result.ok ? 'submitted' : 'failed');
    setSending(false);
    notify(result.ok ? 'پیامک برای ارسال ثبت شد.' : result.error ?? 'ارسال ناموفق بود.', result.ok ? 'success' : 'error');
  };

  const openFollowUpModal = () => {
    if (openFollowUp) setFollowUpText(openFollowUp.text);
    else {
      const name = conversation.name ? `${conversation.name} ` : '';
      setFollowUpText(`سلام ${name}عزیز، پیگیری می‌کنم؛ لطفاً پاسخ بدهید.`);
    }
    setFollowUpOpen(true);
  };

  const submitFollowUp = () => {
    if (!canUsePlus) {
      notify('پیگیری شخصی با یارمک پرو فعال می‌شود.', 'error');
      return;
    }
    const due = jalaliValueToDate(followUpDate, followUpTime);
    if (Number.isNaN(due.getTime())) {
      notify('زمان یادآوری معتبر نیست.', 'error');
      return;
    }
    const result = saveFollowUp({
      conversationId: conversation.id,
      contactId: contact?.id ?? null,
      phone: conversation.phone,
      name: conversation.name || conversation.phone,
      text: followUpText,
      dueAt: due.toISOString(),
    });
    if (!result.ok) {
      notify(result.error ?? 'ثبت پیگیری ناموفق بود.', 'error');
      return;
    }
    notify(openFollowUp ? 'پیگیری به‌روزرسانی شد.' : 'پیگیری ثبت شد. هیچ پیامی خودکار ارسال نمی‌شود.', 'success');
    setFollowUpOpen(false);
  };

  const confirmSendFollowUp = async () => {
    if (!openFollowUp || followUpSending) return;
    const due = jalaliValueToDate(followUpDate, followUpTime);
    if (Number.isNaN(due.getTime())) {
      notify('زمان یادآوری معتبر نیست.', 'error');
      return;
    }
    const saved = saveFollowUp({
      conversationId: conversation.id,
      contactId: contact?.id ?? null,
      phone: conversation.phone,
      name: conversation.name || conversation.phone,
      text: followUpText,
      dueAt: due.toISOString(),
    });
    if (!saved.ok || !saved.followUp) {
      notify(saved.error ?? 'ذخیره پیگیری ناموفق بود.', 'error');
      return;
    }
    setFollowUpSending(true);
    const result = await sendFollowUp(saved.followUp.id, followUpSim?.id ?? null);
    setFollowUpSending(false);
    if (result.ok) {
      setFollowUpOpen(false);
      notify('پیگیری ارسال شد و به‌عنوان انجام‌شده ثبت شد.', 'success');
    } else {
      notify(result.error ?? 'ارسال پیگیری ناموفق بود.', 'error');
    }
  };

  const markFollowUpDone = () => {
    if (!openFollowUp) return;
    const result = completeFollowUp(openFollowUp.id);
    if (result.ok) {
      setFollowUpOpen(false);
      notify('پیگیری انجام‌شده علامت خورد.', 'success');
    } else {
      notify(result.error ?? 'عملیات ناموفق بود.', 'error');
    }
  };

  const removeFollowUp = () => {
    if (!openFollowUp) return;
    const result = deleteFollowUp(openFollowUp.id);
    if (result.ok) {
      setFollowUpOpen(false);
      notify('پیگیری حذف شد.', 'info');
    } else {
      notify(result.error ?? 'عملیات ناموفق بود.', 'error');
    }
  };

  return (
    <div className="animate-fade">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Link to="/inbox" className="inline-flex h-11 min-w-0 max-w-full items-center gap-1.5 rounded-[14px] pl-2 pr-3 text-[14px] text-ink/75 hover:bg-forest/5">
          <ArrowRight size={17} className="shrink-0" />
          <span className="min-w-0 truncate">صندوق</span>
        </Link>
        <div className="flex shrink-0 items-center gap-1">
          <IconButton
            label={inbox.priority ? 'حذف از پیام‌های مهم' : 'افزودن به پیام‌های مهم'}
            onClick={() => {
              setConversationPriority(conversation.id, !inbox.priority);
              notify(inbox.priority ? 'از پیام‌های مهم حذف شد.' : 'به پیام‌های مهم اضافه شد.');
            }}
          >
            <Star size={18} className={inbox.priority ? 'fill-warning text-warning' : ''} />
          </IconButton>
          <IconButton label="اطلاعات گفتگو" onClick={() => setDetailsOpen(true)}>
            <UserRound size={18} />
          </IconButton>
          <div className="relative">
            <IconButton
              label="کارهای بیشتر گفتگو"
              aria-haspopup="menu"
              aria-expanded={actionsOpen}
              onClick={() => setActionsOpen((v) => !v)}
            >
              <MoreVertical size={18} />
            </IconButton>
            {actionsOpen && (
              <>
                <button
                  type="button"
                  aria-label="بستن منو"
                  tabIndex={-1}
                  className="fixed inset-0 z-20 cursor-default"
                  onClick={() => setActionsOpen(false)}
                />
                <div
                  role="menu"
                  className="absolute left-0 top-full z-30 mt-1 w-56 rounded-[16px] border border-line bg-card p-1.5 shadow-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="flex min-h-[44px] w-full items-center gap-2 rounded-[12px] px-3 py-2 text-right text-[14px] text-ink transition hover:bg-warm"
                    onClick={() => {
                      setActionsOpen(false);
                      openFollowUpModal();
                    }}
                  >
                    <Flag size={16} className={`shrink-0 ${openFollowUp ? 'fill-warning text-warning' : ''}`} />
                    {openFollowUp ? 'پیگیری باز این گفتگو' : 'ثبت پیگیری شخصی'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="flex min-h-[44px] w-full items-center gap-2 rounded-[12px] px-3 py-2 text-right text-[14px] text-ink transition hover:bg-warm"
                    onClick={() => {
                      setActionsOpen(false);
                      archiveConversation(conversation.id, !conversation.archived);
                      notify(conversation.archived ? 'گفتگو از بایگانی خارج شد.' : 'گفتگو بایگانی شد.');
                    }}
                  >
                    {conversation.archived ? <ArchiveRestore size={16} className="shrink-0" /> : <Archive size={16} className="shrink-0" />}
                    {conversation.archived ? 'خروج از بایگانی' : 'بایگانی گفتگو'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="flex min-h-[44px] w-full items-center gap-2 rounded-[12px] px-3 py-2 text-right text-[14px] text-error transition hover:bg-error/[0.06]"
                    onClick={() => {
                      setActionsOpen(false);
                      setConfirmDelete(true);
                    }}
                  >
                    <Trash2 size={16} className="shrink-0" />
                    حذف گفتگو
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
          <div className="grid h-11 w-11 place-items-center rounded-full bg-forest text-[16px] font-semibold text-white/90">
            {(conversation.name || '؟').slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] font-semibold">{conversation.name || 'بدون نام'}</p>
            <p className="ltr text-right text-[14px] text-muted">{formatPhone(conversation.phone)}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Badge tone={bucketTone(inbox.bucket)}>
              {inbox.priority && <Star size={10} className="fill-current" />}
              {INBOX_BUCKET_LABELS[inbox.bucket]}
            </Badge>
            {contact && <Badge tone={CONSENT_LABELS[contact.consent].tone}>{CONSENT_LABELS[contact.consent].label}</Badge>}
          </div>
        </div>

        {openFollowUp && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-warm/60 px-4 py-2.5 text-[14px]">
            <Flag size={14} className="shrink-0 fill-warning text-warning" />
            <span className="min-w-0 flex-1">
              پیگیری باز تا {formatJalali(openFollowUp.dueAt, true)} — {openFollowUp.text}
            </span>
            <button type="button" onClick={openFollowUpModal} className="inline-flex min-h-[44px] items-center gap-1 font-medium text-evergreen underline">
              <BellRing size={13} /> مشاهده و ارسال
            </button>
          </div>
        )}

        <div className="max-h-[52vh] min-h-[240px] space-y-3 overflow-y-auto bg-[#FBFCFB] px-3.5 py-4 sm:px-5">
          {conversation.messages.map((m) => (
            <div key={m.id} className={`flex ${m.direction === 'out' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-[15px] px-3.5 py-2.5 text-[14px] leading-7 shadow-[0_1px_1px_rgba(0,53,45,0.05)]
                  ${m.direction === 'out' ? 'rounded-bl-[4px] bg-forest text-white' : 'rounded-br-[4px] border border-line bg-card'}`}
              >
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <div className={`mt-1.5 flex items-center gap-2 ${m.direction === 'out' ? 'text-white/65' : 'text-muted'}`}>
                  <span className="ltr text-[12px]">{formatJalali(m.at, true)}</span>
                  {m.direction === 'out' && (
                    <span
                      className={`rounded-full px-1.5 text-[12px] ${
                        m.status === 'failed'
                          ? 'bg-error/30 text-white'
                          : m.status === 'delivered'
                            ? 'bg-success/35 text-white'
                            : 'bg-white/15 text-white/90'
                      }`}
                    >
                      {MESSAGE_STATUS[m.status].label}
                    </span>
                  )}
                  {m.campaignId && m.direction === 'out' && (
                    <span className="rounded-full bg-white/20 px-1.5 text-[12px] text-white">کمپین</span>
                  )}
                </div>
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <div className="border-t border-line p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[14px] text-muted">
              <span>ارسال از</span>
              <div className="relative">
                <Select
                  value={selectedSim}
                  onChange={(e) => setSelectedSim(e.target.value)}
                  className="!w-auto !rounded-full !border-line !py-0 !pl-7 !pr-3 !text-[14px]"
                  aria-label="انتخاب سیم‌کارت"
                >
                  {sims.length === 0 && <option value="">سیم‌کارتی شناسایی نشده</option>}
                  {sims.map((s) => (
                    <option key={s.id} value={s.id}>
                      سیم {s.slot} — {s.operator} ({s.lineType})
                    </option>
                  ))}
                </Select>
                <ChevronDown size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted" />
              </div>
            </div>
            <span className="text-[14px] text-muted">
              {estimate.chars.toLocaleString('fa-IR')} نویسه • {estimate.segments.toLocaleString('fa-IR')} بخش
            </span>
          </div>
          <div className="flex items-end gap-2">
            <TextArea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={1}
              placeholder="پاسخ خود را بنویسید…"
              className="!min-h-[48px] !rounded-[15px] !py-2.5 text-[14px]"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <Button onClick={() => void send()} loading={sending} disabled={!text.trim()} className="shrink-0" size="md">
              ارسال
            </Button>
          </div>
          <p className="mt-1.5 text-[12px] text-muted">
            پیام از سیم‌کارت انتخاب‌شده و فقط در برنامه اندروید ارسال می‌شود.
            {canUsePlus && tools.autoSignature && settings.signature?.trim() ? ' امضای خودکار به انتهای پیام اضافه می‌شود.' : ''}
          </p>
        </div>
      </Card>

      <Modal open={detailsOpen} onClose={() => setDetailsOpen(false)} title="اطلاعات گفتگو">
        <div className="space-y-3 text-[14px]">
          <Row label="نام نمایشی" value={conversation.name || '—'} />
          <Row label="شماره" value={<span className="ltr">{formatPhone(conversation.phone)}</span>} />
          <Row label="صندوق" value={INBOX_BUCKET_LABELS[inbox.bucket]} />
          <Row label="اولویت" value={inbox.priority ? 'پیام مهم' : 'عادی'} />
          <Row label="تاریخ ایجاد" value={formatJalali(conversation.createdAt)} />
          <Row label="مخاطب" value={contact ? `${contact.firstName} ${contact.lastName}` : 'در دفترچه ثبت نشده'} />
          {contact && <Row label="وضعیت رضایت" value={CONSENT_LABELS[contact.consent].label} />}

          <div className="rounded-[14px] border border-line bg-warm/50 p-3">
            <p className="text-[14px] font-semibold">تغییر دسته‌بندی</p>
            <p className="mt-1 text-[14px] leading-5 text-muted">تغییر شما برای همین فرستنده ذخیره می‌شود و روی پیام‌های بعدی هم اعمال می‌گردد.</p>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {INBOX_BUCKETS.map((bucket: InboxBucket) => (
                <button
                  key={bucket}
                  type="button"
                  onClick={() => {
                    setConversationBucket(conversation.id, bucket);
                    notify(`دسته‌بندی به «${INBOX_BUCKET_LABELS[bucket]}» تغییر کرد.`);
                  }}
                  className={`min-h-11 rounded-[13px] border px-2 text-[14px] leading-5 transition ${
                    inbox.bucket === bucket
                      ? 'border-forest bg-forest text-white'
                      : 'border-line bg-card text-ink/75 hover:border-evergreen/40'
                  }`}
                >
                  {INBOX_BUCKET_LABELS[bucket]}
                </button>
              ))}
            </div>
            {inbox.bucket === 'advertising' && (
              <button
                type="button"
                onClick={() => {
                  const key = senderKey(conversation.phone);
                  setUndoMove({ previousInbox: inbox, previousRule: senderRules.find((r) => r.senderKey === key) ?? null, senderKey: key });
                  setConversationsBucket([conversation.id], 'organizational');
                  notify('به سازمانی منتقل شد. قاعده برای همین فرستنده ذخیره شد.', 'success');
                }}
                className="mt-2 min-h-11 w-full rounded-[13px] border border-forest bg-forest text-[14px] text-white transition hover:bg-evergreen"
              >
                انتقال به سازمانی (همین فرستنده از این به بعد)
              </button>
            )}
            {undoMove && (
              <button
                type="button"
                onClick={() => {
                  if (undoMove.previousRule) setSenderRuleBucket(undoMove.senderKey, undoMove.previousRule.bucket);
                  else deleteSenderRule(undoMove.senderKey);
                  setConversationInbox(conversation.id, undoMove.previousInbox);
                  setUndoMove(null);
                  notify('انتقال بازگردانده شد.', 'info');
                }}
                className="mt-2 min-h-11 w-full rounded-[13px] border border-line text-[14px] text-ink/75 hover:border-evergreen/40"
              >
                بازگردانی انتقال
              </button>
            )}
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setConversationPriority(conversation.id, true);
                  notify('به پیام‌های مهم اضافه شد.');
                }}
                className="min-h-11 rounded-[13px] border border-line text-[14px] text-ink/75 hover:border-evergreen/40"
              >
                علامت‌گذاری مهم
              </button>
              <button
                type="button"
                onClick={() => {
                  setConversationPriority(conversation.id, false);
                  notify('از پیام‌های مهم حذف شد.');
                }}
                className="min-h-11 rounded-[13px] border border-line text-[14px] text-ink/75 hover:border-evergreen/40"
              >
                حذف از مهم‌ها
              </button>
            </div>
          </div>

          <details className="rounded-[14px] border border-line bg-warm/30 p-3">
            <summary className="cursor-pointer text-[14px] font-medium text-evergreen">جزئیات فنی دسته‌بندی</summary>
            <p className="mt-2 text-[14px] leading-5 text-muted">منبع: {SOURCE_LABELS[inbox.classificationSource]}</p>
            <ul className="mt-1.5 space-y-1">
              {inbox.signals.map((signal) => (
                <li key={signal} className="text-[14px] leading-5 text-ink/75">• {signal}</li>
              ))}
            </ul>
            {inbox.priority && inbox.priorityReasons.length > 0 && (
              <p className="mt-2 text-[14px] leading-5 text-warning">
                دلیل مهم‌بودن: {inbox.priorityReasons.join('؛ ')}
              </p>
            )}
            <p className="mt-2 border-t border-line pt-2 text-[12px] leading-5 text-muted">
              دسته‌بندی و اولویت خودکار فقط کمک‌کننده‌اند. وجود نام بانک در متن، هویت فرستنده را تأیید نمی‌کند.
            </p>
          </details>

          {contact && (
            <Link to={`/contacts/${contact.id}`} className="mt-1 block text-[14px] font-medium text-evergreen hover:underline">
              مشاهده پرونده مخاطب
            </Link>
          )}
        </div>
      </Modal>

      <Modal
        open={followUpOpen}
        onClose={() => setFollowUpOpen(false)}
        title="پیگیری شخصی این گفتگو"
        footer={
          openFollowUp && canUsePlus ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" icon={<CheckCircle2 size={14} />} onClick={markFollowUpDone}>
                علامت انجام
              </Button>
              <Button variant="ghost" size="sm" icon={<Trash2 size={14} />} className="!text-error" onClick={removeFollowUp}>
                حذف
              </Button>
              <Button
                size="sm"
                icon={<Send size={14} />}
                loading={followUpSending}
                className="ms-auto"
                onClick={() => void confirmSendFollowUp()}
              >
                تأیید و ارسال پیگیری
              </Button>
            </div>
          ) : undefined
        }
      >
        {!canUsePlus ? (
          <Callout tone="warning" title="پیگیری شخصی در یارمک پرو">
            این قابلیت با یارمک پرو فعال می‌شود. هیچ پیامی خودکار فرستاده نمی‌شود و داده‌ها پاک نمی‌شوند.
          </Callout>
        ) : (
          <div className="space-y-3">
            <Callout tone="info" title="هیچ ارسال خودکاری انجام نمی‌شود">
              این مورد فقط یادآوری است. ارسال پیگیری همیشه با دیدن پیش‌نمایش و تأیید شما انجام می‌شود.
            </Callout>

            {openFollowUp && (
              <div className="rounded-[14px] border border-line bg-warm/50 p-3 text-[14px]">
                <p className="font-medium text-ink">پیگیری باز</p>
                <p className="mt-1 leading-6 text-muted">یادآوری: {formatJalali(openFollowUp.dueAt, true)}</p>
                {openFollowUp.lastSentAt && (
                  <p className="mt-0.5 text-muted">آخرین ارسال: {formatJalali(openFollowUp.lastSentAt, true)}</p>
                )}
              </div>
            )}

            <Field label="متن پیگیری" required>
              <TextArea
                value={followUpText}
                onChange={(e) => setFollowUpText(e.target.value)}
                rows={3}
                placeholder="متن پیگیری را بنویسید…"
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <JalaliDateFields label="تاریخ یادآوری" value={followUpDate} onChange={setFollowUpDate} years={years} />
              <Field label="ساعت یادآوری">
                <Input
                  type="time"
                  value={followUpTime}
                  onChange={(e) => setFollowUpTime(e.target.value)}
                  className="ltr text-left"
                />
              </Field>
            </div>

            {openFollowUp && (
              <>
                <Field label="ارسال پیگیری از سیم‌کارت">
                  <Select value={followUpSim?.id ?? ''} onChange={(e) => setFollowUpSimId(e.target.value)}>
                    {sims.length === 0 && <option value="">سیم‌کارتی شناسایی نشده است</option>}
                    {sims.map((s) => (
                      <option key={s.id} value={s.id}>
                        سیم {s.slot} — {s.operator} • {s.lineType}
                      </option>
                    ))}
                  </Select>
                </Field>
                <FollowUpMessagePreview
                  recipient={`${conversation.name || 'بدون نام'} — ${formatPhone(conversation.phone)}`}
                  timeLabel="زمان ارسال"
                  timeValue="همین حالا (پس از تأیید شما)"
                  text={followUpText}
                  sim={followUpSim}
                  smsPackageActive={Boolean(settings.smsPackageActive)}
                />
              </>
            )}

            {!openFollowUp && followUpText.trim() && (
              <div className="rounded-[14px] border border-line bg-warm/50 p-3">
                <p className="mb-1 text-[14px] font-semibold">پیش‌نمایش یادآوری</p>
                <p className="whitespace-pre-wrap break-words rounded-[12px] bg-card p-2.5 text-[14px] leading-6">
                  {followUpText.trim()}
                </p>
                <p className="mt-1.5 text-[12px] text-muted">
                  زمان یادآوری: {formatJalali(jalaliValueToDate(followUpDate, followUpTime).toISOString(), true)}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button onClick={submitFollowUp} icon={<Flag size={15} />}>
                {openFollowUp ? 'ذخیره تغییرات پیگیری' : 'ثبت یادآوری'}
              </Button>
              <Button variant="outline" onClick={() => setFollowUpOpen(false)}>
                بستن
              </Button>
            </div>
          </div>
        )}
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
    <div className="flex items-center justify-between gap-3 border-b border-line pb-2">
      <span className="text-muted">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
