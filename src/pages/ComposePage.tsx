import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Send, UserRound } from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  Field,
  Input,
  Select,
  TextArea,
  useToast,
} from '../components/ui';
import { normalizePhone, smsEstimate } from '../lib/format';
import { isWithinSendWindow, SEND_WINDOW_LABEL } from '../lib/operatorRules';
import { isNativeApp } from '../services/smsGateway';

export default function ComposePage() {
  const navigate = useNavigate();
  const { contacts, sims, startConversation, sendMessage, updateMessageStatus } = useApp();
  const { notify } = useToast();
  const [phone, setPhone] = useState('');
  const [body, setBody] = useState('');
  const [simId, setSimId] = useState(sims.find((s) => s.selected)?.id ?? sims[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts
      .filter((c) => !q || `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 5);
  }, [contacts, query]);

  const estimate = smsEstimate(body);
  const sim = sims.find((s) => s.id === simId);

  const submit = async () => {
    if (sending) return;
    const normalized = normalizePhone(phone);
    if (!normalized) {
      setError('شماره موبایل معتبر نیست. قالب درست: 09xxxxxxxxx');
      return;
    }
    if (!body.trim()) {
      setError('متن پیام را وارد کنید.');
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
    const contact = contacts.find((c) => c.phone === normalized);
    const conv = startConversation(
      normalized,
      contact ? `${contact.firstName} ${contact.lastName}` : picked || normalized,
      body.trim(),
      simId,
    );
    const messageId = conv.messages[0]?.id;
    setSending(true);
    const result = await sendMessage({ simId, phone: normalized, body: body.trim() });
    if (messageId) updateMessageStatus(conv.id, messageId, result.ok ? 'submitted' : 'failed');
    setSending(false);
    if (result.ok) {
      notify('پیامک برای ارسال ثبت شد؛ تحویل تأییدشده نیست.', 'success');
    } else {
      notify(result.error ?? 'ارسال پیامک ناموفق بود.', 'error');
    }
    navigate(`/inbox/${conv.id}`);
  };

  return (
    <div className="animate-fade">
      <Link to="/inbox" className="mb-3 inline-flex h-11 items-center gap-1.5 rounded-[12px] pl-2 pr-3 text-[12.5px] text-ink/75 hover:bg-forest/5">
        <ArrowRight size={17} /> صندوق
      </Link>

      <Card className="p-4 sm:p-5">
        <h1 className="text-[17px] font-bold">نوشتن پیام جدید</h1>
        <p className="mt-1 text-[12px] leading-6 text-muted">یک پیام تک‌نفره از سیم‌کارت انتخابی روی همین گوشی ارسال می‌شود. پیام‌های شخصی در صف جدا و به‌ترتیب ارسال می‌شوند.</p>
        {!isNativeApp() && (
          <div className="mt-3">
            <Callout tone="warning" title="حالت مرورگر">
              ارسال واقعی پیامک فقط در برنامه اندروید ممکن است. در مرورگر می‌توانید مخاطب و متن را آماده کنید، اما پیام ارسال نمی‌شود.
            </Callout>
          </div>
        )}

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

          <div className="mb-4 rounded-[13px] border border-[#EDE9DC] bg-warm/60 p-3">
            <div className="relative mb-2">
              <UserRound size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جستجوی مخاطب در دفترچه مکدان…"
                className="!h-10 !bg-card pr-9 text-[12.5px]"
              />
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {suggestions.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setPhone(c.phone);
                    setPicked(`${c.firstName} ${c.lastName}`);
                    setError('');
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-[9px] px-2 py-1.5 text-right hover:bg-card"
                >
                  <span className="truncate text-[12px]">
                    {c.firstName} {c.lastName}
                  </span>
                  <span className="ltr shrink-0 text-[10.5px] text-muted">{c.phone}</span>
                </button>
              ))}
              {suggestions.length === 0 && <p className="text-[11px] text-muted">مخاطبی پیدا نشد.</p>}
            </div>
          </div>

          <Field label="ارسال از سیم‌کارت" required>
            <Select value={simId} onChange={(e) => setSimId(e.target.value)}>
              {sims.map((s) => (
                <option key={s.id} value={s.id}>
                  سیم {s.slot} — {s.operator} • {s.lineType}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="متن پیام"
            required
            hint={`${estimate.chars.toLocaleString('fa-IR')} نویسه • تخمین ${estimate.segments.toLocaleString('fa-IR')} بخش پیامک (${
              estimate.encoding === 'unicode' ? 'یونیکد فارسی' : 'GSM-7'
            })`}
          >
            <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={5} placeholder="متن پیام را بنویسید…" />
          </Field>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            {sim && <Badge tone={sim.connection === 'active' ? 'success' : 'error'}>سیم {sim.slot} {sim.connection === 'active' ? 'فعال' : 'غیرفعال'}</Badge>}
            <Badge tone="gold">تخمین بخش‌ها، نه قطعیت</Badge>
          </div>

          <div className="mt-4 flex gap-2">
            <Button onClick={() => void submit()} loading={sending} icon={<Send size={16} />} className="flex-1 sm:flex-none">
              ارسال پیامک
            </Button>
            <Button variant="outline" onClick={() => navigate('/inbox')}>
              انصراف
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
