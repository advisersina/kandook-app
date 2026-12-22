import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Info,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  Checkbox,
  Field,
  Input,
  Progress,
  SectionPattern,
  Select,
  Switch,
  TextArea,
  useToast,
} from '../components/ui';
import { CampaignStatusBadge, PolicyStatusBadge } from '../components/status';
import { TabFadeOverlay, useTabFadeSides } from '../components/ScrollFades';
import { SmsLengthCounter, smsOverLimitMessage } from '../components/SmsCounter';
import {
  digitsFa,
  downloadFile,
  formatJalali,
  isoNow,
  normalizePhone,
  PERSONALIZATION_TOKENS,
  renderTemplate,
  smsEstimate,
  uid,
} from '../lib/format';
import {
  buildAudience,
  CAMPAIGN_STEPS,
  campaignScheduleDate,
  estimateDurationMinutes,
  evaluatePolicy,
  findPolicy,
  manualNumberList,
  newCampaign,
} from '../lib/campaign';
import { formatPhone } from '../lib/format';
import { MAX_SMS_CHARS, smsLimitInfo } from '../lib/smsLength';
import { SCHEDULED_SEND_WARNING } from '../lib/sendQueue';
import { clampToSendWindow, SEND_WINDOW, SEND_WINDOW_LABEL } from '../lib/operatorRules';
import { countSendsToday } from '../lib/dailyCounter';
import { dayKey } from '../lib/jalali';
import { toCsv } from '../lib/csv';
import type { Campaign, Contact, ContactGroup, ImportedNumber, PolicyRule, Sim } from '../lib/types';

export default function CampaignWizardPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { campaigns, contacts, groups, sims, sends, suppression, saveCampaign, log } = useApp();
  const { notify } = useToast();
  const existing = campaigns.find((c) => c.id === id);
  const [draft, setDraft] = useState<Campaign>(existing ?? newCampaign());
  const [error, setError] = useState('');
  const [finalChecked, setFinalChecked] = useState(false);
  const lastSaved = useRef('');
  const stepStripRef = useRef<HTMLDivElement>(null);
  const stepFadeSides = useTabFadeSides(stepStripRef, [draft.step, id]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!draft.title && !draft.messageText) return;
      const json = JSON.stringify(draft);
      if (json === lastSaved.current) return;
      lastSaved.current = json;
      void saveCampaign(draft).catch(() => undefined);
    }, 700);
    return () => window.clearTimeout(t);
  }, [draft, saveCampaign]);

  const update = (patch: Partial<Campaign>) => setDraft((d) => ({ ...d, ...patch }));
  const step = draft.step;

  useEffect(() => {
    const strip = stepStripRef.current;
    if (!strip) return;
    const active = strip.querySelector<HTMLElement>('[data-step-active="true"]');
    active?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [step]);
  const analysis = useMemo(() => buildAudience(draft, contacts, suppression), [draft, contacts, suppression]);
  const sim = sims.find((s) => s.id === draft.simId) ?? null;
  const policy = findPolicy(sim);
  const usedToday = countSendsToday({
    simId: sim?.id ?? null,
    day: dayKey(campaignScheduleDate(draft)),
    campaigns,
    sends,
    excludeCampaignId: draft.id,
  });
  const gate = evaluatePolicy(policy, analysis.eligible.length, campaignScheduleDate(draft), usedToday);
  const estimate = smsEstimate(draft.messageText);
  const limitInfo = smsLimitInfo(draft.messageText);
  const overLimit = limitInfo.overLimit;
  const duration = estimateDurationMinutes(analysis.eligible.length, draft.schedule.intervalMin);

  if (id && !existing) {
    return (
      <Card className="p-6 text-center">
        <p className="text-[16px] font-medium">کمپین پیدا نشد</p>
        <Link to="/campaigns" className="mt-3 inline-block text-[14px] text-evergreen underline">بازگشت به فهرست کمپین‌ها</Link>
      </Card>
    );
  }

  const validation = (target: number): string => {
    if (target >= 2 && draft.title.trim().length < 3) return 'عنوان کمپین را کامل کنید.';
    if (target >= 3 && !draft.simId) return 'یک سیم‌کارت انتخاب کنید.';
    if (target >= 4 && draft.messageText.trim().length === 0) return 'متن پیامک را بنویسید.';
    if (target >= 4 && overLimit) return smsOverLimitMessage();
    if (target >= 5 && analysis.totalRaw === 0) return 'حداقل یک مخاطب یا شماره اضافه کنید.';
    if (target >= 6 && analysis.eligible.length === 0) return 'هیچ مخاطب واجد شرایطی وجود ندارد.';
    if (target >= 6 && sim && draft.schedule.intervalMin < 1) return 'فاصله ارسال باید حداقل یک دقیقه باشد.';
    if (target >= 8 && !gate.allowed) return 'تا تأیید قاعده اپراتور، ادامه ممکن نیست.';
    return '';
  };

  const go = (target: number) => {
    if (target > step) {
      const err = validation(target);
      if (err) {
        setError(err);
        return;
      }
    }
    setError('');
    update({ step: Math.min(8, Math.max(1, target)) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const approve = async (confirmed: boolean) => {
    if (!confirmed) {
      setError('تأیید نهایی را فعال کنید.');
      return;
    }
    if (overLimit) {
      const message = smsOverLimitMessage();
      setError(message);
      notify(message, 'error');
      return;
    }
    if (!gate.allowed) {
      setError('قاعده اپراتور تأیید نشده است؛ اجرای کمپین مسدود می‌ماند.');
      return;
    }
    const now = isoNow();
    const startAt = campaignScheduleDate(draft).getTime();
    const approved: Campaign = {
      ...draft,
      step: 8,
      approvedAt: now,
      updatedAt: now,
      status: startAt <= Date.now() ? 'running' : 'scheduled',
      queueState: 'pending',
      startedAt: startAt <= Date.now() ? now : null,
      stats: {
        total: analysis.totalRaw,
        eligible: analysis.eligible.length,
        sent: 0,
        delivered: 0,
        failed: 0,
      },
      events: [
        ...draft.events,
        { id: uid('ev'), at: now, type: 'approved', message: 'تأیید نهایی توسط کاربر ثبت شد.' },
        ...(startAt <= Date.now()
          ? [{ id: uid('ev'), at: now, type: 'started' as const, message: 'اجرای کمپین آغاز شد.' }]
          : []),
      ],
    };
    const saved = await saveCampaign(approved);
    if (!saved.ok) {
      const message = saved.error ?? 'ثبت کمپین ناموفق بود.';
      setError(message);
      notify(message, 'error');
      return;
    }
    log({ area: 'campaign', action: 'تأیید نهایی کمپین', detail: `کمپین «${approved.title}» برای ${analysis.eligible.length} مخاطب تأیید شد.` });
    notify('کمپین تأیید و در صف ارسال ثبت شد.');
    navigate(`/campaigns/${approved.id}`);
  };

  return (
    <div className="animate-fade">
      <div className="pb-[150px]">
        <div className="mb-3 flex items-center justify-between gap-2">
        <Link to="/campaigns" className="inline-flex h-11 items-center gap-1.5 rounded-[14px] pl-2 pr-3 text-[14px] text-ink/75 hover:bg-forest/5">
          <ArrowRight size={17} /> کمپین‌ها
        </Link>
      </div>

      <div className="relative mb-4 overflow-hidden rounded-[24px] border border-campaigns/25 bg-campaigns-soft px-4 py-4 sm:px-5">
        <SectionPattern className="pointer-events-none absolute -left-10 -top-12 h-44 w-44 text-campaigns opacity-[0.08]" />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[16px] bg-campaigns text-white shadow-sm" aria-hidden>
              <Send size={22} />
            </span>
            <div className="min-w-0">
              <h1 className="text-[22px] font-bold leading-8 sm:text-[22px]">{existing ? 'ادامه ساخت کمپین' : 'کمپین جدید'}</h1>
              <p className="mt-1 text-[14px] leading-6 text-ink/80 sm:text-[16px]">
                {draft.title || 'بدون عنوان'} • پیش‌نویس به‌صورت خودکار در حافظه محلی ذخیره می‌شود.
              </p>
            </div>
          </div>
          {existing && <CampaignStatusBadge status={existing.status} />}
        </div>
      </div>

      {/* stepper */}
      <div className="relative mt-4">
        <div ref={stepStripRef} className="overflow-x-auto no-scrollbar">
          <div className="flex w-max items-center gap-1 px-[calc(50%_-_3.1rem)]">
          {CAMPAIGN_STEPS.map((label, i) => {
            const n = i + 1;
            const done = n < step;
            const active = n === step;
            return (
              <button
                key={label}
                data-step-active={active ? 'true' : 'false'}
                onClick={() => go(n)}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-[14px] transition
                  ${active ? 'border-campaigns bg-campaigns text-white' : done ? 'border-success/30 bg-success/[0.07] text-success' : 'border-line bg-card text-muted'}`}
              >
                <span className={`grid h-4 w-4 place-items-center rounded-full text-[12px] ${active ? 'bg-white text-campaigns' : done ? 'bg-success text-white' : 'bg-line'}`}>
                  {done ? <Check size={9} strokeWidth={3} /> : digitsFa(n)}
                </span>
                {label}
              </button>
            );
          })}
          </div>
        </div>
        <TabFadeOverlay sides={stepFadeSides} />
      </div>
      <div className="mt-2.5">
        <Progress value={(step / 8) * 100} tone="campaigns" label="پیشرفت ساخت کمپین" />
      </div>

      <Card className="relative mt-4 overflow-hidden border-campaigns/20 p-4 sm:p-5">
        <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-campaigns/70" aria-hidden />
        <div className="mb-4 flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-campaigns text-[16px] font-bold text-white shadow-sm" aria-hidden>
            {digitsFa(step)}
          </span>
          <h2 className="text-[16px] font-semibold">{CAMPAIGN_STEPS[step - 1]}</h2>
        </div>

        {step === 1 && (
          <StepIdentity draft={draft} update={update} />
        )}
        {step === 2 && <StepSim sims={sims} draft={draft} update={update} />}
        {step === 3 && <StepMessage draft={draft} update={update} estimate={estimate} sample={analysis.eligible[0]} />}
        {step === 4 && (
          <StepSource
            draft={draft}
            update={update}
            contacts={contacts}
            groups={groups}
            analysis={analysis}
          />
        )}
        {step === 5 && <StepAudience draft={draft} update={update} analysis={analysis} />}
        {step === 6 && (
          <StepAudit
            draft={draft}
            analysis={analysis}
            sim={sim}
            policy={policy}
            gate={gate}
            estimate={estimate}
            duration={duration}
          />
        )}
        {step === 7 && (
          <StepTest draft={draft} update={update} sim={sim} notify={notify} testConfirmed={draft.testConfirmed} />
        )}
        {step === 8 && (
          <StepFinal
            draft={draft}
            analysis={analysis}
            sim={sim}
            gate={gate}
            estimate={estimate}
            duration={duration}
            checked={finalChecked}
            onCheckedChange={setFinalChecked}
          />
        )}
      </Card>

        {error && (
          <div className="mt-3">
            <Callout tone="error" icon={<AlertTriangle size={17} />} title="ادامه ممکن نیست">
              {error}
            </Callout>
          </div>
        )}
      </div>

      {/* sticky action bar */}
      <div className="sticky bottom-[70px] z-20 mt-4 mb-[calc(70px_-_7rem)] rounded-[15px] border border-line bg-card p-2.5 shadow-[0_8px_20px_-12px_rgba(6,44,38,0.4)] lg:bottom-4 lg:mb-[calc(16px_-_3.5rem)]">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => go(step - 1)}
            disabled={step === 1}
            icon={<ArrowRight size={15} />}
            className="whitespace-nowrap"
          >
            قبلی
          </Button>
          <span className="mr-auto whitespace-nowrap text-[14px] text-muted">
            مرحله {digitsFa(step)} از {digitsFa(8)}
          </span>
          {step < 8 ? (
            <Button onClick={() => go(step + 1)} icon={<ArrowLeft size={15} />} className="grow flex-row-reverse whitespace-nowrap sm:grow-0">
              بعدی
            </Button>
          ) : (
            <Button
              onClick={() => approve(finalChecked || Boolean(draft.approvedAt))}
              disabled={!gate.allowed || !draft.testConfirmed || analysis.eligible.length === 0 || overLimit}
              icon={<CheckCircle2 size={17} />}
              className="w-full whitespace-nowrap sm:mr-3 sm:w-auto"
            >
              تأیید و ثبت کمپین
            </Button>
          )}
        </div>
      </div>

    </div>
  );
}

/* ------------------------------- Step 1 ---------------------------------- */

function StepIdentity({ draft, update }: { draft: Campaign; update: (p: Partial<Campaign>) => void }) {
  return (
    <div>
      <Field label="عنوان کمپین" required hint="عنوان کوتاه و روشن؛ در فهرست کمپین‌ها دیده می‌شود.">
        <Input value={draft.title} onChange={(e) => update({ title: e.target.value })} placeholder="مثلاً معرفی خدمات زمستانه" />
      </Field>
      <Field label="هدف کمپین" hint="چرا این کمپین اجرا می‌شود و انتظار چه واکنشی دارید؟">
        <Input value={draft.purpose} onChange={(e) => update({ purpose: e.target.value })} placeholder="اطلاع‌رسانی تخفیف پایان فصل" />
      </Field>
      <Field label="یادداشت داخلی" hint="این یادداشت فقط روی دستگاه شما ذخیره می‌شود.">
        <TextArea value={draft.notes} onChange={(e) => update({ notes: e.target.value })} rows={3} placeholder="توضیح اختیاری برای خودتان…" />
      </Field>
      <Callout tone="neutral" icon={<Info size={16} />}>
        پس از هر تغییر، پیش‌نویس به‌صورت خودکار ذخیره می‌شود. می‌توانید بعداً از فهرست کمپین‌ها ادامه دهید.
      </Callout>
    </div>
  );
}

/* ------------------------------- Step 2 ---------------------------------- */

function StepSim({ sims, draft, update }: { sims: Sim[]; draft: Campaign; update: (p: Partial<Campaign>) => void }) {
  return (
    <div>
      <p className="mb-3 text-[14px] leading-6 text-muted">
        سیم‌کارت ارسال‌کننده را صریح انتخاب کنید. اطلاعات زیر از سیم‌کارت‌های دستگاه خوانده می‌شود.
      </p>
      <div className="space-y-2.5">
        {sims.map((s) => {
          const active = draft.simId === s.id;
          return (
            <button
              key={s.id}
              onClick={() => update({ simId: s.id })}
              className={`w-full rounded-[15px] border p-3.5 text-right transition ${
                active ? 'border-forest bg-forest/[0.04] ring-1 ring-forest/20' : 'border-line hover:border-evergreen/40'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <span className={`grid h-10 w-10 place-items-center rounded-[13px] ${active ? 'bg-forest text-white/90' : 'bg-warm text-evergreen'}`}>
                    <Smartphone size={18} strokeWidth={1.8} />
                  </span>
                  <div>
                    <p className="text-[16px] font-semibold">
                      سیم {digitsFa(s.slot)} — {s.operator} {s.lineType}
                    </p>
                    <p className="mt-0.5 text-[14px] text-muted">{s.label} • اسلات {digitsFa(s.slot)}</p>
                    <p className="mt-1 text-[14px] text-muted">{s.lastStatus}</p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <Badge tone={s.connection === 'active' ? 'success' : 'error'}>{s.connection === 'active' ? 'فعال' : 'غیرفعال'}</Badge>
                  {active && <Badge tone="forest">انتخاب‌شده</Badge>}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      <div className="mt-3">
        <Callout tone="warning" icon={<ShieldAlert size={16} />} title="پیش از اجرا">
          قاعده ارسال اپراتور برای سیم‌کارت انتخابی باید در مرحله گزارش بررسی شود. بدون تأیید، اجرا مسدود می‌ماند.
        </Callout>
      </div>
    </div>
  );
}

/* ------------------------------- Step 3 ---------------------------------- */

function StepMessage({
  draft,
  update,
  estimate,
  sample,
}: {
  draft: Campaign;
  update: (p: Partial<Campaign>) => void;
  estimate: ReturnType<typeof smsEstimate>;
  sample?: { name: string; phone: string; contactId: string | null };
}) {
  const sampleVars = {
    firstName: sample?.name?.split(' ')[0] ?? 'سارا',
    lastName: sample?.name?.split(' ')[1] ?? 'احمدی',
    city: 'اصفهان',
    business: 'گالری آفتاب',
  };
  const insert = (token: string) => update({ messageText: `${draft.messageText}${token}` });

  return (
    <div>
      <Field
        label="متن پیامک"
        required
        htmlFor="campaign-message"
        hint="حداکثر ۱۰ بخش پیامک (۱۴۰۰ کاراکتر)"
      >
        <TextArea
          id="campaign-message"
          value={draft.messageText}
          onChange={(e) => update({ messageText: e.target.value })}
          rows={6}
          maxLength={MAX_SMS_CHARS}
          placeholder={'سلام {نام} عزیز،\n…'}
        />
        <SmsLengthCounter text={draft.messageText} />
      </Field>

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {PERSONALIZATION_TOKENS.map((t) => (
          <button
            key={t.token}
            onClick={() => insert(t.token)}
            className="rounded-full border border-line-strong bg-warm px-2.5 py-1 text-[14px] text-evergreen hover:border-evergreen/40"
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2">
        <MiniStat label="نویسه" value={digitsFa(estimate.chars)} />
        <MiniStat label="بخش پیامک" value={digitsFa(estimate.segments)} />
        <MiniStat label="باقی‌مانده" value={digitsFa(estimate.remaining)} />
      </div>

      <div className="rounded-[14px] border border-line bg-warm p-3">
        <p className="mb-2 flex items-center gap-1.5 text-[14px] font-medium text-muted">
          <MessageSquare size={13} /> پیش‌نمایش نمونه
        </p>
        <div className="rounded-[14px] bg-forest px-3 py-2.5 text-[14px] leading-7 text-white">
          <p className="whitespace-pre-wrap break-words">
            {draft.messageText ? renderTemplate(draft.messageText, sampleVars) : 'متن پیام اینجا نمایش داده می‌شود.'}
          </p>
        </div>
        <p className="mt-2 text-[14px] leading-5 text-muted">
          این پیش‌نمایش با داده نمونه ساخته شده است. تعداد بخش‌ها تخمینی است و اپراتور ممکن است محاسبه متفاوتی داشته باشد.
        </p>
      </div>

      {estimate.segments > 3 && (
        <div className="mt-3">
          <Callout tone="warning" title="پیام طولانی است">
            متن بیش از ۳ بخش است. هر بخش هزینه جداگانه دارد و پیام طولانی ممکن است برای گیرنده ناخوشایند باشد.
          </Callout>
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[13px] border border-line-soft bg-warm/60 px-2.5 py-2 text-center">
      <p className="ltr text-[16px] font-semibold text-forest">{value}</p>
      <p className="mt-0.5 text-[12px] text-muted">{label}</p>
    </div>
  );
}

/* ------------------------------- Step 4 ---------------------------------- */

function StepSource({
  draft,
  update,
  contacts,
  groups,
  analysis,
}: {
  draft: Campaign;
  update: (p: Partial<Campaign>) => void;
  contacts: Contact[];
  groups: ContactGroup[];
  analysis: ReturnType<typeof buildAudience>;
}) {
  const [query, setQuery] = useState('');
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);
  const [manualText, setManualText] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [fileError, setFileError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const aud = draft.audience;

  const toggleContact = (id: string) =>
    update({
      audience: {
        ...aud,
        contactIds: aud.contactIds.includes(id) ? aud.contactIds.filter((c) => c !== id) : [...aud.contactIds, id],
      },
    });

  const toggleGroup = (id: string) =>
    update({
      audience: {
        ...aud,
        groupIds: aud.groupIds.includes(id) ? aud.groupIds.filter((g) => g !== id) : [...aud.groupIds, id],
      },
    });

  const filtered = contacts.filter((c) => {
    const q = query.trim().toLowerCase();
    return !q || `${c.firstName} ${c.lastName} ${c.phone}`.toLowerCase().includes(q);
  });

  const addManual = () => {
    const list = manualNumberList(manualText);
    if (list.length === 0) return;
    update({ audience: { ...aud, manualNumbers: [...new Set([...aud.manualNumbers, ...list])] } });
    setManualText('');
  };

  const handleFile = async (file: File) => {
    setFileError('');
    try {
      const lower = file.name.toLowerCase();
      let rows: Record<string, string>[] = [];
      let source: ImportedNumber['source'] = 'csv';
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
        source = 'xlsx';
      } else if (lower.endsWith('.txt')) {
        const lines = (await file.text()).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
        rows = lines.map((line) => {
          const [phone, ...nameParts] = line.split(/[\t,;]/);
          return { phone: phone ?? '', name: nameParts.join(' ').trim() };
        });
        source = 'txt';
      } else {
        const { parseCsv } = await import('../lib/csv');
        rows = parseCsv(await file.text()).rows;
      }
      const first = rows[0] ?? {};
      const phoneKey = Object.keys(first).find((k) => /phone|mobile|شماره|موبایل|تل/i.test(k)) ?? (source === 'txt' ? 'phone' : undefined);
      const nameKey = Object.keys(first).find((k) => /name|نام/i.test(k)) ?? (source === 'txt' ? 'name' : undefined);
      if (!phoneKey) throw new Error('ستون شماره در فایل پیدا نشد.');
      const list: ImportedNumber[] = rows
        .map((r, index) => {
          const rawPhone = String(r[phoneKey] ?? '').trim();
          return {
            phone: normalizePhone(rawPhone) ?? rawPhone,
            rawPhone,
            name: nameKey ? String(r[nameKey] ?? '').trim() || undefined : undefined,
            source,
            rowNumber: index + 1,
          };
        })
        .filter((r) => r.phone);
      if (list.length === 0) throw new Error('هیچ شماره‌ای در فایل پیدا نشد.');
      update({ audience: { ...aud, fileNumbers: [...aud.fileNumbers, ...list] } });
    } catch (e) {
      setFileError(e instanceof Error ? e.message : 'خواندن فایل ناموفق بود.');
    }
  };

  const addPasted = () => {
    const lines = pastedText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return;
    const offset = aud.fileNumbers.length;
    const list: ImportedNumber[] = lines.map((line, index) => {
      const [rawPhone, ...nameParts] = line.split(/[\t,;]/);
      const raw = (rawPhone ?? '').trim();
      return {
        phone: normalizePhone(raw) ?? raw,
        rawPhone: raw,
        name: nameParts.join(' ').trim() || undefined,
        source: 'paste' as const,
        rowNumber: offset + index + 1,
      };
    });
    update({ audience: { ...aud, fileNumbers: [...aud.fileNumbers, ...list] } });
    setPastedText('');
  };

  return (
    <div>
      <p className="mb-3 text-[14px] leading-6 text-muted">
        می‌توانید چند منبع را با هم ترکیب کنید. شماره‌های تکراری در مرحله بازبینی حذف می‌شوند.
      </p>

      {/* contacts + groups */}
      <div className="rounded-[15px] border border-line p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-evergreen" />
            <p className="text-[14px] font-semibold">دفترچه مخاطبان یارمک</p>
          </div>
          <Badge tone="neutral">{digitsFa(aud.contactIds.length + aud.groupIds.length)} انتخاب</Badge>
        </div>

        <button
          onClick={() => setGroupPickerOpen((v) => !v)}
          className="mt-2.5 flex w-full items-center justify-between rounded-[12px] border border-line-soft bg-warm/60 px-3 py-2 text-[14px]"
        >
          <span>انتخاب گروه مخاطب</span>
          <span className="text-muted">
            {aud.groupIds.length > 0 ? `${digitsFa(aud.groupIds.length)} گروه` : 'بدون گروه'}
          </span>
        </button>
        {groupPickerOpen && (
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {groups.map((g) => (
              <button
                key={g.id}
                onClick={() => toggleGroup(g.id)}
                className={`flex items-center justify-between rounded-[12px] border px-2.5 py-1.5 text-[14px] ${
                  aud.groupIds.includes(g.id) ? 'border-forest bg-forest/[0.05] text-forest' : 'border-line text-ink/70'
                }`}
              >
                <span className="truncate">{g.name}</span>
                <span className="ltr text-[12px] text-muted">{digitsFa(contacts.filter((c) => c.groupId === g.id || c.groupIds?.includes(g.id)).length)}</span>
              </button>
            ))}
          </div>
        )}

        <div className="mt-2.5">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جستجوی مخاطب…" className="!text-[14px]" />
        </div>
        <div className="mt-2 max-h-48 space-y-0.5 overflow-y-auto">
          {filtered.slice(0, 40).map((c) => {
            const checked = aud.contactIds.includes(c.id);
            const blocked = c.unsubscribed || c.consent !== 'granted';
            return (
              <button
                key={c.id}
                onClick={() => toggleContact(c.id)}
                className="flex w-full items-center gap-2 rounded-[8px] px-2 py-1.5 text-right hover:bg-warm"
              >
                <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-[4px] border ${checked ? 'border-forest bg-forest text-white' : 'border-line-strong'}`}>
                  {checked && <Check size={10} strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1 truncate text-[14px]">
                  {c.firstName} {c.lastName}
                </span>
                {blocked && <span className="shrink-0 text-[12px] text-warning">{c.unsubscribed ? 'لغو عضویت' : 'بدون رضایت'}</span>}
                <span className="ltr shrink-0 text-[12px] text-muted">{formatPhone(c.phone)}</span>
              </button>
            );
          })}
          {filtered.length === 0 && <p className="py-2 text-center text-[14px] text-muted">مخاطبی پیدا نشد.</p>}
        </div>
      </div>

      {/* manual */}
      <div className="mt-2.5 rounded-[15px] border border-line p-3.5">
        <div className="flex items-center gap-2">
          <Plus size={16} className="text-evergreen" />
          <p className="text-[14px] font-semibold">ورود دستی شماره</p>
        </div>
        <p className="mt-1 text-[14px] leading-5 text-muted">هر شماره در یک خط یا با کاما. شماره‌های نامعتبر در بازبینی مشخص می‌شوند.</p>
        <TextArea
          value={manualText}
          onChange={(e) => setManualText(e.target.value)}
          rows={2}
          placeholder={'09120000130\n09120000131'}
          className="ltr mt-2 text-left text-[14px]"
        />
        <Button size="sm" variant="outline" className="mt-2" onClick={addManual} disabled={!manualText.trim()}>
          افزودن به فهرست
        </Button>
        {aud.manualNumbers.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {aud.manualNumbers.map((n) => (
              <span key={n} className="inline-flex items-center gap-1 rounded-full bg-warm px-2 py-0.5 text-[14px]">
                <span className="ltr">{n}</span>
                <button
                  onClick={() => update({ audience: { ...aud, manualNumbers: aud.manualNumbers.filter((x) => x !== n) } })}
                  aria-label="حذف شماره"
                >
                  <X size={11} className="text-muted" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* file */}
      <div className="mt-2.5 rounded-[15px] border border-line p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet size={16} className="text-evergreen" />
            <p className="text-[14px] font-semibold">فایل Excel، CSV یا TXT</p>
          </div>
          <Badge tone={aud.fileNumbers.length > 0 ? 'success' : 'neutral'}>{digitsFa(aud.fileNumbers.length)} ردیف</Badge>
        </div>
        <button
          onClick={() => fileRef.current?.click()}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-[12px] border border-dashed border-line-strong bg-warm/40 py-3 text-[14px] text-evergreen hover:border-evergreen/40"
        >
          <Plus size={14} /> انتخاب فایل
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.txt,.xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = '';
          }}
        />
        {fileError && <p className="mt-1.5 text-[14px] text-error">{fileError}</p>}
        {aud.fileNumbers.length > 0 && (
          <button
            onClick={() => update({ audience: { ...aud, fileNumbers: [] } })}
            className="mt-2 flex items-center gap-1 text-[14px] text-error"
          >
            <Trash2 size={12} /> پاک کردن فهرست فایل
          </button>
        )}
        <p className="mt-2 text-[12px] leading-5 text-muted">فایل در مرورگر خوانده می‌شود و به هیچ سروری ارسال نمی‌شود. شماره ردیف اصلی هر ردیف حفظ می‌شود.</p>
      </div>

      {/* plain text paste */}
      <div className="mt-2.5 rounded-[15px] border border-line p-3.5">
        <div className="flex items-center gap-2">
          <ClipboardPaste size={16} className="text-evergreen" />
          <p className="text-[14px] font-semibold">چسباندن فهرست از Notepad</p>
        </div>
        <TextArea
          value={pastedText}
          onChange={(e) => setPastedText(e.target.value)}
          rows={3}
          placeholder={'09120000130\n09120000131, نام مخاطب'}
          className="ltr mt-2 text-left text-[14px]"
        />
        <Button size="sm" variant="outline" className="mt-2" onClick={addPasted} disabled={!pastedText.trim()}>
          افزودن متن به فهرست
        </Button>
      </div>

      {/* original row range */}
      {aud.fileNumbers.length > 0 && (
        <div className="mt-2.5 rounded-[15px] border border-line p-3.5">
          <p className="text-[14px] font-semibold">انتخاب بازه ردیف اصلی (اختیاری)</p>
          <p className="mt-1 text-[14px] leading-5 text-muted">
            شماره ردیف فایل اصلی را وارد کنید. ردیف‌ها بعد از فیلتر دوباره شماره‌گذاری نمی‌شوند. مثال: از ۱۰۵۰ تا ۱۵۰۰ → ۴۵۱ ردیف.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Field label="از ردیف" className="!mb-0">
              <Input
                type="number"
                min={1}
                value={aud.rangeStart ?? ''}
                onChange={(e) => update({ audience: { ...aud, rangeStart: e.target.value ? Math.max(1, Number(e.target.value)) : null } })}
                className="ltr text-left"
                placeholder="1050"
              />
            </Field>
            <Field label="تا ردیف" className="!mb-0">
              <Input
                type="number"
                min={1}
                value={aud.rangeEnd ?? ''}
                onChange={(e) => update({ audience: { ...aud, rangeEnd: e.target.value ? Math.max(1, Number(e.target.value)) : null } })}
                className="ltr text-left"
                placeholder="1500"
              />
            </Field>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[14px] text-muted">
            <span>
              {digitsFa(analysis.entries.filter((e) => e.source === 'file').length)} ردیف در بازه انتخاب شده
              {analysis.rangeExcluded > 0 ? ` • ${digitsFa(analysis.rangeExcluded)} ردیف بیرون بازه` : ''}
            </span>
            {(aud.rangeStart != null || aud.rangeEnd != null) && (
              <button onClick={() => update({ audience: { ...aud, rangeStart: null, rangeEnd: null } })} className="font-medium text-evergreen">
                حذف محدوده
              </button>
            )}
          </div>
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <MiniStat label="ردیف در بازه" value={digitsFa(analysis.totalRaw)} />
        <MiniStat label="واجد شرایط" value={digitsFa(analysis.eligible.length)} />
      </div>
    </div>
  );
}

/* ------------------------------- Step 5 ---------------------------------- */

function StepAudience({
  draft,
  update,
  analysis,
}: {
  draft: Campaign;
  update: (p: Partial<Campaign>) => void;
  analysis: ReturnType<typeof buildAudience>;
}) {
  const aud = draft.audience;
  const [showEntries, setShowEntries] = useState(false);

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <MiniStat label="کل فهرست" value={digitsFa(analysis.totalRaw)} />
        <MiniStat label="واجد شرایط" value={digitsFa(analysis.eligible.length)} />
        <MiniStat label="تکراری" value={digitsFa(analysis.duplicates.length)} />
        <MiniStat label="بدون رضایت / لغو" value={digitsFa(analysis.unsubscribed.length + analysis.noConsent.length)} />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <MiniStat label="در فهرست عدم ارسال" value={digitsFa(analysis.suppressed.length)} />
        <MiniStat label="نیازمند بررسی رضایت" value={digitsFa(analysis.consentReview)} />
        <MiniStat label="بیرون از بازه" value={digitsFa(analysis.rangeExcluded)} />
      </div>

      <div className="mt-3 space-y-2 rounded-[14px] border border-line bg-warm/40 p-3">
        <Switch
          checked={aud.excludeUnsubscribed}
          onChange={(v) => update({ audience: { ...aud, excludeUnsubscribed: v } })}
          label="حذف مخاطبان لغو عضویت‌شده"
          description="فهرست عدم ارسال سراسری است و در همه کمپین‌ها اعمال می‌شود."
        />
        <Switch
          checked={aud.requireConsent}
          onChange={(v) => update({ audience: { ...aud, requireConsent: v } })}
          label="فقط مخاطبان با رضایت معتبر"
          description="بدون رضایت ثبت‌شده، ارسال تبلیغاتی مجاز نیست. توصیه می‌شود این گزینه فعال بماند."
        />
        <div className="flex items-start gap-2 border-t border-line pt-2 text-[14px] leading-6 text-muted">
          <Info size={14} className="mt-1 shrink-0" />
          شماره‌های تکراری همیشه یک‌بار ارسال می‌شوند. {analysis.duplicates.length > 0 && `${digitsFa(analysis.duplicates.length)} شماره تکراری حذف شد.`}
        </div>
      </div>

      {(analysis.invalid.length > 0 || analysis.unsubscribed.length > 0 || analysis.noConsent.length > 0 || analysis.suppressed.length > 0 || analysis.consentReview > 0) && (
        <div className="mt-3">
          <Callout tone="warning" title="موارد نیازمند توجه">
            {analysis.invalid.length > 0 && <span className="block">{digitsFa(analysis.invalid.length)} شماره نامعتبر</span>}
            {analysis.unsubscribed.length > 0 && <span className="block">{digitsFa(analysis.unsubscribed.length)} مخاطب لغو عضویت کرده است</span>}
            {analysis.noConsent.length > 0 && <span className="block">{digitsFa(analysis.noConsent.length)} مخاطب رضایت معتبر ندارد</span>}
            {analysis.suppressed.length > 0 && <span className="block">{digitsFa(analysis.suppressed.length)} شماره در فهرست سراسری عدم ارسال است</span>}
            {analysis.consentReview > 0 && <span className="block">{digitsFa(analysis.consentReview)} شماره خارج از دفترچه برای بررسی رضایت تبلیغاتی نیاز دارد</span>}
            <button
              type="button"
              className="mt-2 inline-flex items-center gap-1 text-[14px] font-medium text-evergreen underline"
              onClick={() => {
                const excluded = analysis.entries.filter((e) => e.reason);
                const csv = toCsv(
                  ['ردیف اصلی', 'شماره اصلی', 'نام', 'منبع', 'دلیل'],
                  excluded.map((e) => [e.fileRow ?? '', e.originalPhone, e.name, e.source, e.reason]),
                );
                downloadFile(`campaign_import_errors_${Date.now()}.csv`, csv, 'text/csv');
              }}
            >
              <Download size={13} /> خروجی ردیف‌های خارج‌شده از صف
            </button>
          </Callout>
        </div>
      )}

      <button
        onClick={() => setShowEntries((v) => !v)}
        className="mt-3 flex w-full items-center justify-between rounded-[13px] border border-line px-3 py-2 text-[14px]"
      >
        <span>پیش‌نمایش فهرست انتخاب‌شده</span>
        <span className="text-muted">{showEntries ? 'بستن' : 'نمایش'}</span>
      </button>
      {showEntries && (
        <div className="mt-2 max-h-52 overflow-y-auto rounded-[13px] border border-line-soft">
          {analysis.entries.length === 0 ? (
            <p className="p-3 text-center text-[14px] text-muted">فهرست خالی است.</p>
          ) : (
            analysis.entries.map((e, i) => (
              <div key={`${e.phone}-${i}`} className="flex items-center justify-between gap-2 border-b border-line-soft px-3 py-1.5 last:border-0">
                <span className="min-w-0 truncate text-[14px]">{e.name || 'بدون نام'}</span>
                <span className="ltr text-[12px] text-muted">{e.phone}</span>
                {e.reason && <span className="shrink-0 text-[12px] text-warning">{e.reason}</span>}
              </div>
            ))
          )}
        </div>
      )}

      <div className="mt-5 border-t border-[#EFEBDE] pt-4">
        <p className="mb-2.5 text-[14px] font-semibold">زمان‌بندی درخواستی</p>
        <Callout tone="warning" icon={<AlertTriangle size={16} />} className="mb-3">
          {SCHEDULED_SEND_WARNING}
        </Callout>
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Field label="تاریخ شروع">
            <Input
              type="date"
              value={draft.schedule.startDate}
              onChange={(e) => update({ schedule: { ...draft.schedule, startDate: e.target.value } })}
              className="ltr text-left"
            />
          </Field>
          <Field label="ساعت شروع" hint={`فقط ${SEND_WINDOW_LABEL}`}>
            <Input
              type="time"
              min={`${String(SEND_WINDOW.startHour).padStart(2, '0')}:00`}
              max={`${String(SEND_WINDOW.endHour - 1).padStart(2, '0')}:59`}
              value={draft.schedule.startTime}
              onChange={(e) =>
                update({ schedule: { ...draft.schedule, startTime: clampToSendWindow(e.target.value) } })
              }
              className="ltr text-left"
            />
          </Field>
        </div>

        <Field label="نوع برنامه">
          <Select
            value={draft.schedule.mode}
            onChange={(e) => update({ schedule: { ...draft.schedule, mode: e.target.value as 'once' | 'repeat' } })}
          >
            <option value="once">یک‌بار</option>
            <option value="repeat">تکرارشونده</option>
          </Select>
        </Field>
        {draft.schedule.mode === 'repeat' && (
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="الگوی تکرار">
              <Select
                value={draft.schedule.repeatKind}
                onChange={(e) => update({ schedule: { ...draft.schedule, repeatKind: e.target.value as 'daily' | 'weekly' | 'custom' } })}
              >
                <option value="daily">روزانه</option>
                <option value="weekly">هفتگی</option>
                <option value="custom">فاصله دلخواه</option>
              </Select>
            </Field>
            {draft.schedule.repeatKind === 'custom' && (
              <Field label="فاصله (روز)">
                <Input
                  type="number"
                  min={1}
                  value={draft.schedule.customDays}
                  onChange={(e) => update({ schedule: { ...draft.schedule, customDays: Math.max(1, Number(e.target.value)) } })}
                  className="ltr text-left"
                />
              </Field>
            )}
          </div>
        )}

        <Field label="سقف ارسال روزانه این کمپین" hint="اختیاری؛ خالی یعنی فقط سقف سیم‌کارت و قاعده اپراتور اعمال شود.">
          <Input
            type="number"
            min={1}
            value={draft.dailyCap ?? ''}
            onChange={(e) => update({ dailyCap: e.target.value ? Math.max(1, Number(e.target.value)) : null })}
            placeholder="مثلاً 300"
            className="ltr text-left"
          />
        </Field>

        <Field label="فاصله ارسال" hint="این فاصله یک درخواست زمان‌بندی است، نه نرخ مجاز تأییدشده اپراتور.">
          <div className="flex flex-wrap gap-1.5">
            {[2, 5].map((m) => (
              <button
                key={m}
                onClick={() => update({ schedule: { ...draft.schedule, intervalMin: m } })}
                className={`h-9 rounded-full border px-3 text-[14px] ${
                  draft.schedule.intervalMin === m ? 'border-forest bg-forest text-white' : 'border-line-strong bg-card text-ink/75'
                }`}
              >
                هر {digitsFa(m)} دقیقه
              </button>
            ))}
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={1}
                value={draft.schedule.intervalMin}
                onChange={(e) => update({ schedule: { ...draft.schedule, intervalMin: Math.max(1, Number(e.target.value)) } })}
                className="ltr w-20 text-center"
                aria-label="فاصله دلخواه"
              />
              <span className="text-[14px] text-muted">دقیقه (دلخواه)</span>
            </div>
          </div>
        </Field>

        <div className="flex items-center justify-between rounded-[13px] bg-warm px-3 py-2 text-[14px]">
          <span className="text-muted">منطقه زمانی</span>
          <span className="ltr font-medium">{draft.timezone}</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- Step 6 ---------------------------------- */

function StepAudit({
  draft,
  analysis,
  sim,
  policy,
  gate,
  estimate,
  duration,
}: {
  draft: Campaign;
  analysis: ReturnType<typeof buildAudience>;
  sim: Sim | null;
  policy: PolicyRule | null;
  gate: ReturnType<typeof evaluatePolicy>;
  estimate: ReturnType<typeof smsEstimate>;
  duration: number;
}) {
  const start = campaignScheduleDate(draft);
  const end = new Date(start.getTime() + duration * 60000);
  const eligible = analysis.eligible.length;

  return (
    <div>
      <p className="mb-3 text-[14px] leading-6 text-muted">
        این گزارش پیش از اجرا ساخته می‌شود. هر عدد باید قابل ردیابی باشد؛ هیچ محدودیت اپراتوری حدس زده نمی‌شود.
      </p>

      <div className={`mb-3 rounded-[14px] border p-3.5 ${gate.allowed ? 'border-success/25 bg-success/[0.05]' : 'border-warning/30 bg-warning/[0.07]'}`}>
        <div className="flex items-start gap-2">
          {gate.allowed ? <ShieldCheck size={18} className="mt-0.5 shrink-0 text-success" /> : <ShieldAlert size={18} className="mt-0.5 shrink-0 text-warning" />}
          <div className="min-w-0">
            <p className="text-[14px] font-semibold">{gate.title}</p>
            <p className="mt-1 text-[14px] leading-6 text-ink/75">{gate.detail}</p>
            <p className="mt-1 text-[14px] leading-5 text-muted">
              این قاعده برای کاربر قابل ویرایش نیست. سهم روزانه بخش‌های پیامک در صفحه سیم‌کارت قابل پیکربندی است و سقف تأییدشده اپراتور نیست.
            </p>
          </div>
        </div>
      </div>

      <RowGroup title="هویت کمپین">
        <Row label="عنوان" value={draft.title || '—'} />
        <Row label="هدف" value={draft.purpose || '—'} />
      </RowGroup>

      <RowGroup title="سیم‌کارت">
        <Row label="انتخاب‌شده" value={sim ? `سیم ${digitsFa(sim.slot)} — ${sim.operator}` : 'انتخاب نشده'} />
        <Row label="نوع خط" value={sim?.lineType ?? '—'} />
        <Row label="وضعیت اتصال" value={sim?.connection === 'active' ? 'فعال' : 'غیرفعال'} />
      </RowGroup>

      <RowGroup title="پیام">
        <Row label="متن" value={<span className="block max-w-[240px] whitespace-pre-wrap text-right text-[14px] leading-6">{draft.messageText || '—'}</span>} />
        <Row label="تعداد نویسه" value={digitsFa(estimate.chars)} />
        <Row label="بخش پیامک (تخمین)" value={digitsFa(estimate.segments)} />
      </RowGroup>

      <RowGroup title="مخاطبان">
        <Row label="کل انتخاب‌شده" value={digitsFa(analysis.totalRaw)} />
        <Row label="واجد شرایط" value={digitsFa(eligible)} tone="success" />
        <Row label="تکراری" value={digitsFa(analysis.duplicates.length)} />
        <Row label="نامعتبر" value={digitsFa(analysis.invalid.length)} />
        <Row label="لغو عضویت" value={digitsFa(analysis.unsubscribed.length)} />
        <Row label="بدون رضایت" value={digitsFa(analysis.noConsent.length)} />
      </RowGroup>

      <RowGroup title="زمان‌بندی">
        <Row label="شروع درخواستی" value={formatJalali(start.toISOString(), true)} />
        <Row label="فاصله درخواستی" value={`هر ${digitsFa(draft.schedule.intervalMin)} دقیقه`} />
        <Row label="مدت تقریبی" value={duration === 0 ? 'کمتر از یک دقیقه' : `${digitsFa(duration)} دقیقه`} />
        <Row label="پایان تقریبی" value={formatJalali(end.toISOString(), true)} />
        <Row label="منطقه زمانی" value={<span className="ltr">Asia/Tehran</span>} />
      </RowGroup>

      <RowGroup title="سیاست اپراتور و هزینه">
        <Row label="قاعده" value={policy ? `${policy.operator} • ${policy.lineType}` : 'ثبت نشده'} />
        <Row label="وضعیت تأیید" value={policy ? <PolicyStatusBadge status={policy.status} /> : <Badge tone="error">ثبت نشده</Badge>} />
        <Row label="سقف روزانه" value={policy?.dailyLimit != null ? `${digitsFa(policy.dailyLimit)} پیامک` : 'نامشخص'} />
        <Row label="محدودیت زمانی" value={policy?.timeRestrictions || 'ثبت نشده'} />
        <Row label="بازه ارسال مجاز" value={policy?.sendWindow || '—'} />
        <Row
          label="هزینه تخمینی"
          value={
            policy?.status === 'verified' && policy.cost
              ? policy.cost
              : <span className="text-muted">تعرفه تأییدشده ثبت نشده است</span>
          }
        />
      </RowGroup>

      {!gate.allowed && (
        <Callout tone="error" icon={<AlertTriangle size={16} />} title="تأیید کمپین مسدود است">
          تا زمانی که محدودیت رسمی اپراتور با منبع و تاریخ ثبت نشود، یارمک اجازه اجرا نمی‌دهد. این محدودیت عمدی است و
          نباید دور زده شود.
        </Callout>
      )}
    </div>
  );
}

function RowGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 rounded-[14px] border border-line p-3">
      <p className="mb-1.5 text-[14px] font-semibold text-evergreen">{title}</p>
      <div className="divide-y divide-line-soft">{children}</div>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'success' }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <span className="shrink-0 text-[14px] text-muted">{label}</span>
      <span className={`text-left text-[14px] font-medium ${tone === 'success' ? 'text-success' : ''}`}>{value}</span>
    </div>
  );
}

/* ------------------------------- Step 7 ---------------------------------- */

function StepTest({
  draft,
  update,
  sim,
  notify,
}: {
  draft: Campaign;
  update: (p: Partial<Campaign>) => void;
  sim: Sim | null;
  notify: (m: string, k?: 'success' | 'error' | 'info') => void;
  testConfirmed: boolean;
}) {
  const { sendMessage } = useApp();
  const [phone, setPhone] = useState('');
  const [stage, setStage] = useState<'idle' | 'queued' | 'submitted' | 'failed'>('idle');
  const [sending, setSending] = useState(false);

  const run = async () => {
    const normalized = normalizePhone(phone);
    if (!normalized) {
      notify('شماره تست معتبر نیست.', 'error');
      return;
    }
    if (!sim) {
      notify('سیم‌کارت ارسال‌کننده انتخاب نشده است.', 'error');
      return;
    }
    setStage('queued');
    setSending(true);
    const result = await sendMessage({ simId: sim.id, phone: normalized, body: renderTemplate(draft.messageText || 'متن کمپین خالی است.', { firstName: 'تست', lastName: 'یارمک', city: 'تهران', business: 'کسب‌وکار نمونه' }) });
    setSending(false);
    if (result.ok) {
      setStage('submitted');
      update({ testConfirmed: true });
      notify('پیامک تست برای ارسال ثبت شد؛ تحویل تأییدشده نیست.', 'success');
    } else {
      setStage('failed');
      notify(result.error ?? 'تست ناموفق بود.', 'error');
    }
  };

  return (
    <div>
      <Callout tone="info" icon={<FlaskConical size={16} />} title="تست ارسال">
        پیامک تست را از سیم‌کارت انتخابی به یک شماره واقعی می‌فرستید. برای تأیید نهایی، این مرحله را کامل کنید.
      </Callout>

      <div className="mt-3">
        <Field label="شماره تست (گیرنده)">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09xxxxxxxxx" className="ltr text-left" inputMode="tel" />
        </Field>
        <p className="mt-1 text-[14px] text-muted">
          ارسال از: {sim ? `سیم ${digitsFa(sim.slot)} — ${sim.operator}` : 'انتخاب نشده'}
        </p>
      </div>

      <div className="mt-3 rounded-[14px] border border-line bg-warm p-3">
        <div className="rounded-[13px] bg-forest px-3 py-2.5 text-[14px] leading-7 text-white">
          <p className="whitespace-pre-wrap break-words">
            {renderTemplate(draft.messageText || 'متن کمپین خالی است.', {
              firstName: 'تست',
              lastName: 'یارمک',
              city: 'تهران',
              business: 'کسب‌وکار نمونه',
            })}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => void run()} disabled={!phone.trim() || !sim || !draft.messageText.trim()} loading={sending} icon={<FlaskConical size={15} />}>
          ارسال تست
        </Button>
        {stage !== 'idle' && (
          <span className={`rounded-full px-2 py-0.5 text-[12px] ${stage === 'submitted' ? 'bg-success/15 text-success' : stage === 'failed' ? 'bg-error/15 text-error' : 'bg-warm text-muted'}`}>
            {stage === 'queued' ? 'در صف' : stage === 'submitted' ? 'برای ارسال ثبت شد' : 'ناموفق'}
          </span>
        )}
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-[13px] border border-line bg-warm/50 p-3">
        <Checkbox
          checked={draft.testConfirmed}
          onChange={(v) => update({ testConfirmed: v })}
          label="متن و نتیجه تست را بررسی کردم و تأیید می‌کنم."
        />
      </div>
    </div>
  );
}

/* ------------------------------- Step 8 ---------------------------------- */

function StepFinal({
  draft,
  analysis,
  sim,
  gate,
  estimate,
  duration,
  checked,
  onCheckedChange,
}: {
  draft: Campaign;
  analysis: ReturnType<typeof buildAudience>;
  sim: Sim | null;
  gate: ReturnType<typeof evaluatePolicy>;
  estimate: ReturnType<typeof smsEstimate>;
  duration: number;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const start = campaignScheduleDate(draft);
  const end = new Date(start.getTime() + duration * 60000);
  const alreadyApproved = Boolean(draft.approvedAt);

  return (
    <div>
      <div className="rounded-[15px] border border-forest/20 bg-forest/[0.04] p-3.5">
        <p className="text-[14px] font-semibold">{draft.title || 'بدون عنوان'}</p>
        <div className="mt-2 space-y-1.5 text-[14px] text-ink/80">
          <p>سیم‌کارت: {sim ? `سیم ${digitsFa(sim.slot)} — ${sim.operator} ${sim.lineType}` : 'انتخاب نشده'}</p>
          <p>مخاطبان واجد شرایط: {digitsFa(analysis.eligible.length)} نفر</p>
          <p>بخش پیامک: {digitsFa(estimate.segments)} بخش • فاصله: هر {digitsFa(draft.schedule.intervalMin)} دقیقه</p>
          <p>شروع: {formatJalali(start.toISOString(), true)}</p>
          <p>پایان تقریبی: {formatJalali(end.toISOString(), true)}</p>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {!gate.allowed ? (
          <Callout tone="error" icon={<ShieldAlert size={16} />} title="اجرا مسدود است">
            {gate.detail}
          </Callout>
        ) : (
          <Callout tone="success" icon={<ShieldCheck size={16} />} title="قاعده اپراتور تأییدشده است">
            {gate.detail}
          </Callout>
        )}
        {!draft.testConfirmed && (
          <Callout tone="warning" icon={<AlertTriangle size={16} />} title="تست انجام نشده">
            پیش از تأیید نهایی، مرحله تست را کامل کنید.
          </Callout>
        )}
        <Callout tone="warning" icon={<AlertTriangle size={16} />} title="ارسال زمان‌بندی‌شده">
          {SCHEDULED_SEND_WARNING}
        </Callout>
        <Callout tone="neutral" icon={<Info size={16} />} title="اجرای کمپین">
          با تأیید نهایی، صف ارسال آغاز می‌شود. ارسال به شماره‌های واقعی انجام می‌شود و می‌توانید اجرا را متوقف یا لغو کنید.
        </Callout>
      </div>

      <div className="mt-3 rounded-[14px] border border-line p-3">
        <Checkbox
          checked={checked || alreadyApproved}
          onChange={onCheckedChange}
          label="مسئولیت محتوای پیام، فهرست مخاطبان و رعایت قواعد اپراتور را می‌پذیرم و تأیید نهایی را ثبت می‌کنم."
        />
      </div>

      {(!gate.allowed || !draft.testConfirmed) && (
        <p className="mt-2 text-center text-[14px] leading-5 text-muted">
          دکمه تأیید تا رفع موارد مسدودکننده فعال نمی‌شود.
        </p>
      )}
    </div>
  );
}
