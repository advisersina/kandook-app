import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarClock, Send, UserRound } from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  Field,
  Input,
  PreviewRow,
  Select,
  TextArea,
  useToast,
} from '../components/ui';
import { MessageToolsPanel } from '../components/MessageToolsPanel';
import { SmsLengthCounter, smsOverLimitMessage } from '../components/SmsCounter';
import { ScheduleJobForm } from '../components/ScheduleJobForm';
import { digitsFa, formatPhone, normalizePhone, smsEstimate } from '../lib/format';
import { isWithinSendWindow, SEND_WINDOW_LABEL } from '../lib/operatorRules';
import { isNativeApp } from '../services/smsGateway';
import { buildFinalMessage, insertTextAtCursor, resolveMessageTools } from '../lib/messageTools';
import { canProcessPlusQueue } from '../lib/sendQueue';
import { planOf } from '../lib/plan';
import { estimateSmsCost } from '../lib/tariffs';
import { MAX_SMS_CHARS, smsLimitInfo } from '../lib/smsLength';

export default function ComposePage() {
  const navigate = useNavigate();
  const { contacts, sims, settings, startConversation, sendMessage, updateMessageStatus } = useApp();
  const { notify } = useToast();
  const [mode, setMode] = useState<'now' | 'schedule'>('now');
  const [phone, setPhone] = useState('');
  const [body, setBody] = useState('');
  const [simId, setSimId] = useState(sims.find((s) => s.selected)?.id ?? sims[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const tools = resolveMessageTools(settings);
  const canUsePlus = canProcessPlusQueue(settings, new Date());
  const autoSignature = canUsePlus && tools.autoSignature;
  const finalBody = buildFinalMessage(body, settings.signature ?? '', autoSignature);
  const normalized = normalizePhone(phone);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts
      .filter((c) => !q || `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 5);
  }, [contacts, query]);

  const estimate = smsEstimate(finalBody);
  const limitInfo = smsLimitInfo(finalBody);
  const overLimit = limitInfo.overLimit;
  const sim = sims.find((s) => s.id === simId) ?? null;
  const cost = sim ? estimateSmsCost(sim, estimate.encoding, estimate.segments, Boolean(settings.smsPackageActive)) : null;

  const insertText = (snippet: string) => {
    const el = bodyRef.current;
    const result = insertTextAtCursor(body, snippet, el?.selectionStart, el?.selectionEnd);
    setBody(result.text);
    window.setTimeout(() => {
      if (!bodyRef.current) return;
      bodyRef.current.focus();
      bodyRef.current.setSelectionRange(result.caret, result.caret);
    }, 0);
  };

  const submitNow = async () => {
    if (sending) return;
    if (!normalized) {
      setError('شماره موبایل معتبر نیست. قالب درست: 09xxxxxxxxx');
      return;
    }
    if (!body.trim()) {
      setError('متن پیام را وارد کنید.');
      return;
    }
    if (overLimit) {
      setError(smsOverLimitMessage());
      return;
    }
    if (!isNativeApp()) {
      setError('ارسال واقعی پیامک فقط در برنامه اندروید ممکن است. در مرورگر می‌توانید مخاطب و متن را آماده کنید.');
      return;
    }
    if (!isWithinSendWindow(new Date())) {
      setError(`ارسال پیام فقط از ساعت ${SEND_WINDOW_LABEL} مجاز است.`);
      return;
    }
    setError('');
    const contact = contacts.find((c) => normalizePhone(c.phone) === normalized);
    const conv = startConversation(
      normalized,
      contact ? `${contact.firstName} ${contact.lastName}`.trim() : picked || normalized,
      finalBody,
      simId || null,
    );
    const messageId = conv.messages[0]?.id;
    setSending(true);
    const result = await sendMessage({
      simId,
      phone: normalized,
      body: finalBody,
      attemptId: messageId,
      messageId,
    });
    if (messageId) updateMessageStatus(conv.id, messageId, result.ok ? 'submitted' : 'failed');
    setSending(false);
    if (result.ok) {
      notify('پیامک برای ارسال ثبت شد؛ تحویل تأییدشده نیست.', 'success');
    } else {
      notify(result.error ?? 'ارسال پیامک ناموفق بود.', 'error');
    }
    navigate(`/inbox/${conv.id}`);
  };

  const recipientLabel = normalized
    ? `${contacts.find((c) => normalizePhone(c.phone) === normalized)?.firstName ?? picked ?? ''}`.trim() || formatPhone(normalized)
    : '—';

  return (
    <div className="animate-fade">
      <Link to="/inbox" className="mb-3 inline-flex h-11 items-center gap-1.5 rounded-[14px] pl-2 pr-3 text-[14px] text-ink/75 hover:bg-forest/5">
        <ArrowRight size={17} /> صندوق
      </Link>

      <Card className="p-4 sm:p-5">
        <h1 className="text-[22px] font-bold leading-8 sm:text-[22px]">نوشتن پیام جدید</h1>
        <p className="mt-1 text-[14px] leading-6 text-ink/80 sm:text-[16px]">
          پیام تک‌نفره از سیم‌کارت انتخابی روی همین گوشی ارسال می‌شود. می‌توانید همین حالا بفرستید یا برای آینده زمان‌بندی کنید.
        </p>
        {!isNativeApp() && (
          <div className="mt-3">
            <Callout tone="warning" title="حالت مرورگر">
              ارسال واقعی پیامک فقط در برنامه اندروید ممکن است. در مرورگر می‌توانید مخاطب و متن را آماده کنید، اما پیام ارسال نمی‌شود.
            </Callout>
          </div>
        )}

        <div className="mt-4 inline-flex rounded-[14px] border border-line bg-warm/60 p-1" role="tablist" aria-label="نوع ارسال">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'now'}
            onClick={() => setMode('now')}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[11px] px-3.5 text-[14px] font-medium transition ${
              mode === 'now' ? 'bg-forest text-white' : 'text-ink/75 hover:bg-card'
            }`}
          >
            <Send size={14} /> ارسال فوری
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'schedule'}
            onClick={() => setMode('schedule')}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[11px] px-3.5 text-[14px] font-medium transition ${
              mode === 'schedule' ? 'bg-forest text-white' : 'text-ink/75 hover:bg-card'
            }`}
          >
            <CalendarClock size={14} /> زمان‌بندی
          </button>
        </div>

        {mode === 'schedule' ? (
          <div className="mt-4">
            {!canUsePlus && (
              <Callout tone="warning" title="زمان‌بندی در یارمک پرو" className="mb-3">
                زمان‌بندی و صف ارسال با اشتراک پلاس فعال می‌شوند. متن شما حفظ می‌شود.
              </Callout>
            )}
            <ScheduleJobForm
              initialPhone={normalized ?? phone}
              initialText={finalBody || body}
              initialSimId={simId}
              onCreated={() => navigate('/queue')}
            />
          </div>
        ) : (
          <>
            <div className="mt-4">
              <Field label="گیرنده" required error={error} hint="شماره موبایل ایران با قالب 09xxxxxxxxx">
                <Input
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setError('');
                  }}
                  placeholder="09xxxxxxxxx"
                  className="ltr text-left"
                  inputMode="tel"
                  invalid={Boolean(error)}
                />
              </Field>

              <div className="mb-4 rounded-[14px] border border-line-soft bg-warm/60 p-3">
                <div className="relative mb-2">
                  <UserRound size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="جستجوی مخاطب در دفترچه یارمک…"
                    className="!bg-card pr-9 text-[14px]"
                  />
                </div>
                <div className="max-h-40 space-y-1 overflow-y-auto">
                  {suggestions.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setPhone(c.phone);
                        setPicked(`${c.firstName} ${c.lastName}`.trim());
                        setError('');
                      }}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[12px] px-2 py-1.5 text-right hover:bg-card"
                    >
                      <span className="truncate text-[14px]">
                        {c.firstName} {c.lastName}
                      </span>
                      <span className="ltr shrink-0 text-[14px] text-muted">{formatPhone(c.phone)}</span>
                    </button>
                  ))}
                  {suggestions.length === 0 && <p className="text-[14px] text-muted">مخاطبی پیدا نشد.</p>}
                </div>
              </div>

              <Field label="ارسال از سیم‌کارت" required>
                <Select value={simId} onChange={(e) => setSimId(e.target.value)}>
                  {sims.length === 0 && <option value="">سیم‌کارتی شناسایی نشده است</option>}
                  {sims.map((s) => (
                    <option key={s.id} value={s.id}>
                      سیم {s.slot} — {s.operator} • {s.lineType}
                    </option>
                  ))}
                </Select>
              </Field>

              <MessageToolsPanel body={body} onInsert={insertText} />

              <Field
                label="متن پیام"
                required
                htmlFor="compose-message"
                hint="حداکثر ۱۰ بخش پیامک (۱۴۰۰ کاراکتر)"
              >
                <TextArea
                  id="compose-message"
                  ref={bodyRef}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={5}
                  maxLength={MAX_SMS_CHARS}
                  placeholder="متن پیام را بنویسید…"
                />
                <SmsLengthCounter text={finalBody} />
              </Field>

              {(body.trim() || phone.trim()) && (
                <div className="mb-4 rounded-[14px] border border-line bg-warm/50 p-3">
                  <p className="mb-1.5 text-[14px] font-semibold text-ink">پیش‌نمایش پیش از ارسال</p>
                  <dl className="space-y-1 text-[14px] leading-6">
                    <PreviewRow label="گیرنده">{recipientLabel}</PreviewRow>
                    <PreviewRow label="زمان ارسال">همین حالا (پس از تأیید شما)</PreviewRow>
                    <PreviewRow label="تعداد بخش">{digitsFa(estimate.segments)} بخش</PreviewRow>
                    <PreviewRow label="برآورد هزینه">
                      {cost == null
                        ? 'نامشخص'
                        : settings.smsPackageActive
                          ? 'بدون هزینه (بسته پیامکی فعال)'
                          : `حدود ${cost.toLocaleString('fa-IR', { maximumFractionDigits: 1 })} تومان`}
                    </PreviewRow>
                  </dl>
                  <p className="mt-2 whitespace-pre-wrap break-words rounded-[12px] bg-card p-2.5 text-[14px] leading-6 text-ink/90">
                    {finalBody.trim() || 'متن پیام اینجا نمایش داده می‌شود.'}
                  </p>
                  {autoSignature && settings.signature?.trim() && (
                    <p className="mt-1.5 text-[12px] text-muted">امضای خودکار به انتهای پیام اضافه شد.</p>
                  )}
                </div>
              )}

              <div className="mb-4 flex flex-wrap items-center gap-2">
                {sim && (
                  <Badge tone={sim.connection === 'active' ? 'success' : 'error'}>
                    سیم {digitsFa(sim.slot)} {sim.connection === 'active' ? 'فعال' : 'غیرفعال'}
                  </Badge>
                )}
                {planOf(settings, new Date()) === 'pro' && <Badge tone="gold">یارمک پرو</Badge>}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  onClick={() => void submitNow()}
                  loading={sending}
                  disabled={overLimit}
                  icon={<Send size={16} />}
                  className="flex-1 sm:flex-none"
                >
                  ارسال پیامک
                </Button>
                <Button variant="outline" onClick={() => navigate('/inbox')}>
                  انصراف
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
