import { useMemo, useState } from 'react';
import { CalendarHeart, CalendarClock, ListChecks, Plus, Send, Ticket, Trash2 } from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  Checkbox,
  Field,
  Input,
  JalaliTile,
  Modal,
  PageHeader,
  Select,
  SectionTitle,
  Switch,
  TextArea,
  useToast,
} from '../components/ui';
import { digitsFa, formatJalali, isoNow, smsEstimate, uid } from '../lib/format';
import { estimateSmsCost } from '../lib/tariffs';
import { SEND_WINDOW_LABEL } from '../lib/operatorRules';
import { findPolicy } from '../lib/campaign';
import {
  DUE_LATE_DAYS,
  DUE_LABELS,
  KIND_LABELS,
  STATUS_LABELS,
  buildOccasionPlan,
  offsetLabel,
  type PlannedSend,
} from '../lib/occasions';
import { JALALI_MONTHS, dateToJalaali, dayKey } from '../lib/jalali';
import { canProcessPlusQueue, plusEntitlement } from '../lib/sendQueue';
import { businessToolsEnabled } from '../lib/plan';
import type { DueKind, Occasion, OccasionKind } from '../lib/types';

const BIRTHDAY_TEMPLATE =
  '{نام} عزیز، تولدت مبارک! 🎂 با کد {کد_تخفیف} تا پایان امروز ۱۵٪ تخفیف {نام_کسب_و_کار} برایت فعال است.';
const DUE_TEMPLATE = '{نام} عزیز، یادآوری {عنوان} — سررسید {تاریخ}. برای هماهنگی با {نام_کسب_و_کار} تماس بگیرید.';

const STATUS_TONE = {
  ready: 'success',
  late: 'warning',
  waiting: 'info',
  blocked: 'error',
  missed: 'neutral',
} as const;

export default function OccasionsPage() {
  const {
    occasions,
    contacts,
    sends,
    campaigns,
    sims,
    settings,
    updateSettings,
    saveOccasion,
    deleteOccasion,
    recordOccasionSends,
    sendMessage,
  } = useApp();
  const { notify } = useToast();
  const [sending, setSending] = useState(false);
  const [autoConfirmOpen, setAutoConfirmOpen] = useState(false);
  const canUsePlus = canProcessPlusQueue(settings, new Date());
  const expired = plusEntitlement(settings) === 'expired';
  const businessMode = businessToolsEnabled(settings);
  const autoOn = Boolean(settings.autoOccasionEnabled) && canUsePlus;

  const today = dayKey(new Date());
  const currentJy = dateToJalaali(new Date()).jy;
  const selectedSim = sims.find((s) => s.selected) ?? null;
  const policy = findPolicy(selectedSim);

  const plan = useMemo(
    () =>
      buildOccasionPlan({
        occasions,
        contacts,
        sends,
        campaigns,
        sim: selectedSim,
        policy,
        days: 14,
      }),
    [occasions, contacts, sends, campaigns, selectedSim, policy],
  );

  const [kind, setKind] = useState<OccasionKind>('birthday');
  const [contactId, setContactId] = useState('');
  const [dueKind, setDueKind] = useState<DueKind>('cheque');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [year, setYear] = useState(String(currentJy));
  const [month, setMonth] = useState('1');
  const [day, setDay] = useState('1');
  const [offsets, setOffsets] = useState<number[]>([0, 3]);
  const [template, setTemplate] = useState(BIRTHDAY_TEMPLATE);
  const [discountOn, setDiscountOn] = useState(true);
  const [error, setError] = useState('');

  const changeKind = (next: OccasionKind) => {
    setKind(next);
    setOffsets(next === 'birthday' ? [0, 3] : [0, 3]);
    setTemplate(next === 'birthday' ? BIRTHDAY_TEMPLATE : DUE_TEMPLATE);
    setError('');
  };

  const submit = () => {
    const contact = contacts.find((c) => c.id === contactId);
    if (!contact) {
      setError('یک مخاطب از دفترچه تلفن انتخاب کنید.');
      return;
    }
    const jm = Number(month);
    const jd = Number(day);
    if (!(jm >= 1 && jm <= 12) || !(jd >= 1 && jd <= 31)) {
      setError('تاریخ شمسی معتبر نیست.');
      return;
    }
    if (offsets.length === 0) {
      setError('حداقل یک روز ارسال انتخاب کنید.');
      return;
    }
    if (kind === 'due' && !title.trim()) {
      setError('عنوان سررسید را بنویسید (مثلاً چک ۱۲ میلیون).');
      return;
    }
    const occasion: Occasion = {
      id: uid('occ'),
      kind,
      contactId: contact.id,
      phone: contact.phone,
      name: `${contact.firstName} ${contact.lastName}`.trim(),
      dueKind: kind === 'due' ? dueKind : null,
      title: kind === 'due' ? title.trim() : 'تولد',
      amount: kind === 'due' ? amount.trim() : '',
      jalali: {
        year: kind === 'birthday' ? null : Number(year) || currentJy,
        month: jm,
        day: jd,
      },
      offsets: [...offsets].sort((a, b) => a - b),
      template: template.trim() || (kind === 'birthday' ? BIRTHDAY_TEMPLATE : DUE_TEMPLATE),
      discount: kind === 'birthday' ? { enabled: discountOn, untilEvent: true } : null,
      active: true,
      createdAt: isoNow(),
    };
    saveOccasion(occasion);
    notify(kind === 'birthday' ? 'تولد به برنامه اضافه شد.' : 'یادآوری سررسید اضافه شد.');
    setTitle('');
    setAmount('');
    setError('');
  };

  const todayReady = plan.rows.filter(
    (r) => r.runDate === today && (r.status === 'ready' || r.status === 'late'),
  );

  const runSimulation = async () => {
    if (todayReady.length === 0 || sending) return;
    setSending(true);
    const records = [];
    for (const r of todayReady) {
      const result = await sendMessage({ simId: selectedSim?.id ?? null, phone: r.phone, body: r.messageText });
      records.push({
        id: uid('snd'),
        key: r.key,
        occasionId: r.occasionId,
        kind: r.kind,
        phone: r.phone,
        name: r.name,
        eventDate: r.eventDate,
        runDate: r.runDate,
        offset: r.offset,
        status: (result.ok ? 'sent' : 'blocked') as 'sent' | 'missed' | 'blocked',
        lateDays: r.lateDays,
        discountCode: r.discountCode,
        messageText: r.messageText,
        simId: selectedSim?.id ?? null,
        at: isoNow(),
      });
    }
    recordOccasionSends(records);
    const ok = records.filter((r) => r.status === 'sent').length;
    setSending(false);
    notify(`${digitsFa(ok)} از ${digitsFa(records.length)} پیامک ارسال شد.`, ok === records.length ? 'success' : 'error');
  };

  const grouped = useMemo(() => {
    const map = new Map<string, PlannedSend[]>();
    plan.rows.forEach((r) => map.set(r.runDate, [...(map.get(r.runDate) ?? []), r]));
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [plan.rows]);

  return (
    <div className="animate-fade">
      <PageHeader
        title="مناسبت‌ها و سررسیدها"
        tone="occasions"
        icon={<CalendarHeart size={22} />}
        subtitle="تبریک تولد و یادآوری سررسید با پیامک واقعی"
      />

      <Card className="mt-4 border-occasions/20 bg-occasions-soft/40 p-4">
        <Switch
          checked={autoOn}
          disabled={!canUsePlus}
          onChange={(value) => {
            if (!canUsePlus) {
              notify(expired ? 'اشتراک پلاس منقضی شده است؛ تمدید کنید.' : 'ارسال خودکار مناسبت با یارمک پرو فعال می‌شود.', 'error');
              return;
            }
            if (value) {
              setAutoConfirmOpen(true);
              return;
            }
            updateSettings({ autoOccasionEnabled: false });
            notify('ارسال خودکار مناسبت‌ها خاموش شد؛ هیچ پیام خودکاری فرستاده نمی‌شود.', 'info');
          }}
          label="ارسال خودکار مناسبت‌ها"
          description={
            !canUsePlus
              ? expired
                ? 'اشتراک پلاس منقضی شده است؛ ارسال خودکار متوقف است و داده‌ها فقط‌خواندنی مانده‌اند.'
                : 'این قابلیت با یارمک پرو فعال می‌شود. به‌صورت پیش‌فرض خاموش است.'
              : 'به‌صورت پیش‌فرض خاموش است. وقتی روشن باشد، موارد آماده امروز به‌صورت خودکار و یک‌بار ارسال می‌شوند و پیام تکراری ساخته نمی‌شود. خاموش‌کردن، ارسال خودکار را متوقف می‌کند.'
          }
        />
        {businessMode && (
          <p className="mt-2 border-t border-occasions/15 pt-2 text-[12px] leading-5 text-muted">
            ارسال دستی امروز همیشه در دسترس است؛ ارسال خودکار فقط برای مواردی است که برای امروز آماده شده‌اند.
          </p>
        )}
      </Card>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Card className="border-occasions/20 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-occasions text-white">
              <Send size={19} />
            </span>
            <div className="min-w-0">
              <p className="text-[16px] font-bold text-ink">صف امروز</p>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{plan.policyTitle}</p>
            </div>
          </div>
          <div className="mt-3 flex items-end gap-1.5">
            <span className="text-[28px] font-extrabold leading-9 text-occasions">{digitsFa(plan.usedToday)}</span>
            <span className="pb-1 text-[14px] text-muted">
              از {plan.cap === null ? '—' : plan.cap.toLocaleString('fa-IR')} پیامک امروز
            </span>
          </div>
          <p className="mt-1 text-[14px] leading-6 text-muted">
            ارسال فقط {SEND_WINDOW_LABEL}. وقتی سقف پر شود، یادآوری سررسیدها پیش از تبریک تولدها ارسال می‌شوند.
          </p>
          <div className="mt-3">
            <Button size="sm" icon={<Send size={15} />} loading={sending} onClick={() => void runSimulation()} disabled={todayReady.length === 0}>
              {todayReady.length === 0
                ? 'امروز مورد قابل ارسال نیست'
                : `اجرای ارسال امروز (${digitsFa(todayReady.length)})`}
            </Button>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-tools-soft text-tools">
              <ListChecks size={19} />
            </span>
            <p className="text-[16px] font-bold text-ink">قواعد این بخش</p>
          </div>
          <ul className="mt-3 space-y-1.5 text-[14px] leading-6 text-muted">
            <li>• تبریک تولد فقط در همان روز تا ساعت ۲۰:۰۰ ارسال می‌شود؛ دیرکرد پذیرفته نیست.</li>
            <li>• یادآوری سررسید تا {digitsFa(DUE_LATE_DAYS)} روز بعد هم ارسال می‌شود.</li>
            <li>• ۳۰ اسفند در سال غیرکبیسه وجود ندارد؛ آخرین روز سال انتخاب می‌شود.</li>
            <li>• سقف روزانه از قاعده اپراتور همان سیم‌کارت خوانده می‌شود و قابل ویرایش نیست.</li>
            <li>• هر رویداد + تاریخ + فاصله یک کلید یکتا دارد؛ ارسال تکراری ثبت نمی‌شود.</li>
          </ul>
        </Card>
      </div>

      <Modal
        open={autoConfirmOpen}
        onClose={() => setAutoConfirmOpen(false)}
        title="تأیید فعال‌سازی ارسال خودکار مناسبت‌ها"
        footer={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setAutoConfirmOpen(false)}>
              انصراف
            </Button>
            <Button
              className="ms-auto"
              disabled={!selectedSim}
              onClick={() => {
                updateSettings({ autoOccasionEnabled: true });
                setAutoConfirmOpen(false);
                notify('ارسال خودکار مناسبت‌ها روشن شد؛ فقط موارد آماده امروز یک‌بار ارسال می‌شوند.', 'success');
              }}
            >
              فعال‌سازی ارسال خودکار
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Callout tone="info" title="پیش‌نمایش پیش از فعال‌سازی">
            وقتی روشن باشد، موارد آماده امروز {SEND_WINDOW_LABEL} از سیم‌کارت انتخاب‌شده یک‌بار ارسال می‌شوند. ارسال تکراری ساخته
            نمی‌شود و با خاموش‌کردن، ارسال خودکار متوقف می‌شود.
          </Callout>
          {!selectedSim ? (
            <Callout tone="warning" title="سیم‌کارت شناسایی نشده است">
              برای فعال‌سازی، اول در صفحه مدیریت سیم‌کارت دستگاه را به‌روز کنید.
            </Callout>
          ) : (
            <>
              <p className="text-[14px] leading-6 text-muted">
                سیم‌کارت: سیم {digitsFa(selectedSim.slot)} — {selectedSim.operator} • {plan.rows.filter((r) => r.runDate === today && (r.status === 'ready' || r.status === 'late') && !r.autoDisabled).length.toLocaleString('fa-IR')} مورد آماده امروز
              </p>
              {(() => {
                const pending = plan.rows.filter(
                  (r) => r.runDate === today && (r.status === 'ready' || r.status === 'late') && !r.autoDisabled,
                );
                if (pending.length === 0) {
                  return <p className="rounded-[12px] bg-warm px-3 py-2.5 text-[14px] text-muted">امروز مورد آماده‌ای برای ارسال خودکار نیست؛ با فعال‌سازی، موارد روزهای بعد یک‌بار ارسال می‌شوند.</p>;
                }
                return (
                  <ul className="max-h-60 space-y-2 overflow-y-auto">
                    {pending.map((row) => {
                      const est = smsEstimate(row.messageText);
                      const cost = estimateSmsCost(selectedSim, est.encoding, est.segments, Boolean(settings.smsPackageActive));
                      return (
                        <li key={`${row.key}|${row.runDate}`} className="rounded-[12px] border border-line bg-warm/50 p-2.5 text-[14px] leading-6">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-ink">{row.name} · {row.kind === 'due' ? row.title : 'تولد'}</span>
                            <span className="text-muted">{digitsFa(est.segments)} بخش • {settings.smsPackageActive ? 'بدون هزینه' : cost == null ? 'هزینه نامشخص' : `حدود ${cost.toLocaleString('fa-IR', { maximumFractionDigits: 1 })} تومان`}</span>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap break-words rounded-[10px] bg-card px-2 py-1.5 text-ink/85">{row.messageText}</p>
                        </li>
                      );
                    })}
                  </ul>
                );
              })()}
            </>
          )}
        </div>
      </Modal>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card className="h-fit min-w-0 p-4">
          <SectionTitle title="افزودن مناسبت" subtitle="رویداد را به یک مخاطب دفترچه تلفن وصل کنید." />

          <div className="mb-4 flex gap-1.5">
            {(['birthday', 'due'] as OccasionKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => changeKind(k)}
                className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[14px] border text-[14px] font-medium transition
                  ${kind === k ? 'border-occasions bg-occasions text-white' : 'border-line bg-card text-ink/75 hover:border-occasions/40'}`}
              >
                {k === 'birthday' ? <CalendarHeart size={15} /> : <CalendarClock size={15} />}
                {KIND_LABELS[k]}
              </button>
            ))}
          </div>

          <Field label="مخاطب" required htmlFor="occ-contact">
            <Select id="occ-contact" value={contactId} onChange={(e) => setContactId(e.target.value)}>
              <option value="">انتخاب از دفترچه تلفن…</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.firstName} {c.lastName} — {c.phone}
                </option>
              ))}
            </Select>
          </Field>

          {kind === 'due' && (
            <>
              <Field label="عنوان سررسید" required htmlFor="occ-title">
                <Input
                  id="occ-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="چک ۱۲ میلیون تومانی"
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="نوع" htmlFor="occ-due-kind">
                  <Select id="occ-due-kind" value={dueKind} onChange={(e) => setDueKind(e.target.value as DueKind)}>
                    {(Object.keys(DUE_LABELS) as DueKind[]).map((k) => (
                      <option key={k} value={k}>
                        {DUE_LABELS[k]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="مبلغ (اختیاری)" htmlFor="occ-amount">
                  <Input
                    id="occ-amount"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="۱۲۰۰۰۰۰۰"
                    inputMode="numeric"
                  />
                </Field>
              </div>
            </>
          )}

          <div className="grid grid-cols-3 gap-2">
            {kind === 'due' && (
              <Field label="سال" htmlFor="occ-year">
                <Input
                  id="occ-year"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  inputMode="numeric"
                  className="ltr text-center"
                />
              </Field>
            )}
            <Field label={kind === 'birthday' ? 'ماه تولد' : 'ماه'} htmlFor="occ-month">
              <Select id="occ-month" value={month} onChange={(e) => setMonth(e.target.value)}>
                {JALALI_MONTHS.map((name, i) => (
                  <option key={name} value={String(i + 1)}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="روز" htmlFor="occ-day">
              <Input
                id="occ-day"
                value={day}
                onChange={(e) => setDay(e.target.value)}
                inputMode="numeric"
                className="ltr text-center"
              />
            </Field>
          </div>

          <Field label="زمان ارسال" hint="می‌توانید چند روز قبل هم بفرستید.">
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {[0, 1, 2, 3, 4, 5].map((offset) => (
                <Checkbox
                  key={offset}
                  checked={offsets.includes(offset)}
                  onChange={(v) =>
                    setOffsets((prev) => (v ? [...prev, offset] : prev.filter((o) => o !== offset)))
                  }
                  label={offsetLabel(offset)}
                />
              ))}
            </div>
          </Field>

          <Field
            label="متن پیامک"
            hint="توکن‌ها: {نام}، {نام_خانوادگی}، {شهر}، {نام_کسب_و_کار}"
            htmlFor="occ-template"
          >
            <TextArea id="occ-template" rows={3} value={template} onChange={(e) => setTemplate(e.target.value)} />
          </Field>

          {kind === 'birthday' && (
            <div className="mb-3 flex items-start gap-2 rounded-[14px] border border-info/30 bg-info/[0.06] px-3 py-2">
              <Ticket size={15} className="mt-0.5 shrink-0 text-info" />
              <div className="min-w-0 flex-1">
                <Switch
                  checked={discountOn}
                  onChange={setDiscountOn}
                  label="کد تخفیف اختصاصی هر مخاطب"
                  description="نمایشی؛ تا پایان روز تولد معتبر نشان داده می‌شود."
                />
              </div>
            </div>
          )}

          {error && <p className="mb-3 text-[14px] text-error">{error}</p>}

          <Button className="w-full" icon={<Plus size={16} />} onClick={submit}>
            افزودن به برنامه
          </Button>
        </Card>

        <div className="min-w-0 space-y-3">
          <Card className="min-w-0 p-4">
            <SectionTitle title="مناسبت‌های ثبت‌شده" subtitle={`${digitsFa(occasions.length)} رویداد`} />
            {occasions.length === 0 ? (
              <p className="py-4 text-center text-[14px] text-muted">هنوز مناسبت یا سررسیدی ثبت نشده است.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {occasions.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-start gap-x-3 py-3">
                    <JalaliTile
                      jm={o.jalali.month}
                      jd={o.jalali.day}
                      tone={o.kind === 'due' ? 'tools' : 'occasions'}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[16px] font-semibold leading-6 text-ink">
                        {o.name}
                        <span className="mr-1.5 text-[14px] font-normal text-muted">
                          {o.kind === 'due' ? `— ${o.title}` : '— تولد'}
                        </span>
                      </p>
                      {o.kind === 'birthday' && o.discount?.enabled && (
                        <Badge tone="info" className="mt-1">
                          کد تخفیف اختصاصی
                        </Badge>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label="حذف مناسبت"
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] text-muted hover:bg-error/5 hover:text-error"
                      onClick={() => {
                        deleteOccasion(o.id);
                        notify('مناسبت حذف شد.', 'info');
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                    <p className="mt-1 w-full truncate text-[12px] leading-5 text-muted">
                      {digitsFa(o.jalali.day)} {JALALI_MONTHS[o.jalali.month - 1]}
                      {o.jalali.year ? ` ${digitsFa(o.jalali.year)}` : ' (هر سال)'} ·{' '}
                      {o.offsets.map(offsetLabel).join('، ')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            <SectionTitle
              title="برنامه ۱۴ روز آینده"
              subtitle="یادآوری‌ها اولویت یک و تبریک‌ها اولویت دو دارند."
            />
            {grouped.length === 0 ? (
              <p className="py-4 text-center text-[14px] text-muted">در این بازه ارسالی برنامه‌ریزی نشده است.</p>
            ) : (
              <div className="space-y-4">
                {grouped.map(([runDate, rows]) => (
                  <div key={runDate}>
                    <div className="mb-2 flex items-center gap-2">
                      <span aria-hidden className="h-2 w-2 rounded-full bg-occasions" />
                      <p className="text-[14px] font-bold text-ink">
                        {runDate === today ? 'امروز' : formatJalali(`${runDate}T12:00:00`)}
                      </p>
                      <span className="mr-auto rounded-full bg-occasions-soft px-2.5 py-0.5 text-[12px] font-medium leading-5 text-occasions">
                        {digitsFa(rows.length)} مورد
                      </span>
                    </div>
                    <ul className="space-y-1.5">
                      {rows.map((r) => (
                        <li key={`${r.key}|${r.runDate}`} className="rounded-[13px] border border-line-soft p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="min-w-0 truncate text-[14px] font-medium">
                              {r.name} <span className="font-normal text-muted">· {r.kind === 'due' ? r.title : 'تولد'}</span>
                            </p>
                            <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABELS[r.status]}</Badge>
                          </div>
                          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-muted">
                            <span className="min-w-0 max-w-full truncate">
                              {offsetLabel(r.offset)} · رویداد: {formatJalali(`${r.eventDate}T12:00:00`)}
                            </span>
                            {r.lateDays > 0 && <span>· دیرکرد {digitsFa(r.lateDays)} روز</span>}
                            {r.discountCode && <span className="ltr font-medium text-info">{r.discountCode}</span>}
                          </div>
                          {r.autoDisabled && (
                            <p className="mt-1 text-[14px] leading-5 text-muted">ارسال خودکار برای این مخاطب خاموش است؛ ارسال دستی ممکن است.</p>
                          )}
                          {r.reason && <p className="mt-1 text-[14px] leading-5 text-warning">{r.reason}</p>}
                          {r.note && <p className="mt-1 text-[14px] leading-5 text-info">{r.note}</p>}
                          <details className="mt-1">
                            <summary className="flex min-h-[44px] cursor-pointer items-center text-[14px] text-evergreen">متن پیام</summary>
                            <p className="mt-1 rounded-[8px] bg-warm px-2 py-1.5 text-[14px] leading-6">{r.messageText}</p>
                          </details>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {plan.sentToday.length > 0 && (
            <Card className="p-4">
              <SectionTitle title="ثبت‌شده امروز" subtitle="فقط در حافظه این مرورگر." />
              <ul className="space-y-1.5">
                {plan.sentToday.slice(0, 8).map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 text-[14px]">
                    <span className="min-w-0 truncate">
                      {s.name} · {s.kind === 'due' ? 'یادآوری' : 'تبریک'}
                    </span>
                    <span className="shrink-0 text-muted">
                      {new Date(s.at).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
