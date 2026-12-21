import { useState } from 'react';
import { CalendarClock, CheckCircle2, Repeat, Send } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Button, Callout, Checkbox, Field, Input, PreviewRow, Select, TextArea, useToast } from './ui';
import { JalaliDateFields, dateToJalaliValue, jalaliValueToDate, type JalaliValue } from './JalaliDateFields';
import {
  SEND_RECURRENCE_LABELS,
  canProcessPlusQueue,
  evaluateJobEligibility,
  evaluateJobQuota,
} from '../lib/sendQueue';
import { dateToJalaali, dayKey } from '../lib/jalali';
import { digitsFa, formatJalali, formatPhone, normalizePhone, smsEstimate } from '../lib/format';
import { estimateSmsCost } from '../lib/tariffs';
import type { SendRecurrence } from '../lib/types';

export interface ScheduleJobFormProps {
  initialPhone?: string;
  initialText?: string;
  initialSimId?: string;
  onCreated?: () => void;
}

export function ScheduleJobForm({
  initialPhone = '',
  initialText = '',
  initialSimId,
  onCreated,
}: ScheduleJobFormProps) {
  const { contacts, sims, settings, suppression, createSendSchedule } = useApp();
  const { notify } = useToast();

  const now = new Date();
  const currentYear = dateToJalaali(now).jy;
  const years = Array.from({ length: 7 }, (_, i) => currentYear + i);

  const [contactId, setContactId] = useState('');
  const [phone, setPhone] = useState(initialPhone);
  const [simId, setSimId] = useState(
    initialSimId ?? sims.find((s) => s.selected)?.id ?? sims[0]?.id ?? '',
  );
  const [text, setText] = useState(initialText);
  const [recurrence, setRecurrence] = useState<SendRecurrence>('once');
  const [startDate, setStartDate] = useState<JalaliValue>(() => dateToJalaliValue(now));
  const [startTime, setStartTime] = useState('09:00');
  const [hasEndDate, setHasEndDate] = useState(false);
  const [endDate, setEndDate] = useState<JalaliValue>(() => {
    const later = new Date(now.getTime());
    later.setDate(later.getDate() + 30);
    return dateToJalaliValue(later);
  });
  const [submitError, setSubmitError] = useState('');

  const canUsePlus = canProcessPlusQueue(settings, now);
  const normalized = normalizePhone(phone);
  const contact =
    contacts.find((c) => c.id === contactId) ??
    contacts.find((c) => normalizePhone(c.phone) === normalized) ??
    null;
  const sim = sims.find((s) => s.id === simId) ?? null;
  const estimate = smsEstimate(text);
  const parts = Math.max(1, estimate.segments || 1);
  const due = jalaliValueToDate(startDate, startTime);
  const endDay = dayKey(jalaliValueToDate(endDate, '12:00'));
  const endIso = recurrence === 'once' || !hasEndDate ? null : endDay;
  const contactName = contact ? `${contact.firstName} ${contact.lastName}`.trim() : '';
  const recipientLabel = normalized
    ? `${contactName ? `${contactName} — ` : ''}${formatPhone(normalized)}`
    : '—';

  const eligibility =
    normalized && text.trim()
      ? evaluateJobEligibility({
          phone: normalized,
          contactId: contact?.id ?? null,
          contacts,
          suppressions: suppression,
          requireConsent: true,
        })
      : null;
  const quota = evaluateJobQuota({ sim, usedParts: 0, segments: parts });
  const cost = sim
    ? estimateSmsCost(sim, estimate.encoding, estimate.segments, Boolean(settings.smsPackageActive))
    : null;

  let problem = '';
  if (!canUsePlus) problem = 'اشتراک پلاس فعال نیست؛ زمان‌بندی جدید ثبت نمی‌شود.';
  else if (!normalized) problem = 'شماره موبایل معتبر نیست. قالب درست: 09xxxxxxxxx';
  else if (!text.trim()) problem = 'متن پیام را وارد کنید.';
  else if (!sim) problem = 'سیم‌کارت ارسال را انتخاب کنید.';
  else if (eligibility && !eligibility.ok) problem = eligibility.reason;
  else if (!quota.ok) problem = quota.reason;
  else if (due.getTime() <= Date.now()) problem = 'زمان انتخاب‌شده گذشته است؛ یک زمان آینده انتخاب کنید.';
  else if (recurrence !== 'once' && hasEndDate && endDay < dayKey(due)) {
    problem = 'تاریخ پایان باید برابر یا بعد از تاریخ شروع باشد.';
  }

  const submit = () => {
    if (problem) return;
    setSubmitError('');
    const result = createSendSchedule({
      recurrence,
      phone: normalized ?? '',
      contactId: contact?.id ?? null,
      text: text.trim(),
      simId: simId || null,
      startAt: due,
      endDate: endIso,
    });
    if (!result.ok || !result.schedule || !result.job) {
      const message = result.error ?? 'ثبت زمان‌بندی ناموفق بود.';
      setSubmitError(message);
      notify(message, 'error');
      return;
    }
    notify(
      recurrence === 'once'
        ? 'زمان‌بندی ثبت شد و در صف ارسال قرار گرفت.'
        : 'ارسال تکرارشونده ثبت شد؛ نوبت بعدی در صف ارسال است.',
      'success',
    );
    onCreated?.();
  };

  return (
    <div className="space-y-4">
      {!canUsePlus && (
        <Callout tone="warning" title="اشتراک پلاس فعال نیست">
          زمان‌بندی جدید ثبت نمی‌شود. زمان‌بندی‌های قبلی و نوبت‌های آینده پاک نمی‌شوند و بعد از تمدید ادامه پیدا می‌کنند.
        </Callout>
      )}

      <Field label="مخاطب" hint="می‌توانید از دفترچه انتخاب کنید یا شماره را دستی بنویسید.">
        <Select
          value={contact?.id ?? ''}
          onChange={(e) => {
            const id = e.target.value;
            setContactId(id);
            const picked = contacts.find((c) => c.id === id);
            if (picked) setPhone(picked.phone);
          }}
        >
          <option value="">شماره دستی / بدون مخاطب</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {`${c.firstName} ${c.lastName}`.trim()} — {c.phone}
            </option>
          ))}
        </Select>
      </Field>

      <Field
        label="شماره گیرنده"
        required
        hint={
          contact && contact.consent !== 'granted'
            ? 'رضایت این مخاطب ثبت نشده است؛ ارسال مسدود می‌شود.'
            : 'قالب درست: 09xxxxxxxxx'
        }
      >
        <Input
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setContactId('');
          }}
          placeholder="09xxxxxxxxx"
          className="ltr text-left"
          inputMode="tel"
        />
      </Field>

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

      <Field
        label="متن پیام"
        required
        hint={`${digitsFa(estimate.chars)} نویسه • تخمین ${digitsFa(estimate.segments)} بخش پیامک`}
      >
        <TextArea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          placeholder="متن پیام را بنویسید…"
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <JalaliDateFields label="تاریخ شروع" value={startDate} onChange={setStartDate} years={years} />
        <Field label="ساعت شروع" hint="ترجیحاً بین ۰۸:۰۰ تا ۲۰:۰۰">
          <Input
            type="time"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            className="ltr text-left"
          />
        </Field>
      </div>

      <Field label="تکرار">
        <Select value={recurrence} onChange={(e) => setRecurrence(e.target.value as SendRecurrence)}>
          {(Object.keys(SEND_RECURRENCE_LABELS) as SendRecurrence[]).map((key) => (
            <option key={key} value={key}>
              {SEND_RECURRENCE_LABELS[key]}
            </option>
          ))}
        </Select>
      </Field>

      {recurrence !== 'once' && (
        <div className="rounded-[16px] border border-line-soft bg-warm/60 p-3">
          <Checkbox checked={hasEndDate} onChange={setHasEndDate} label="این تکرار تاریخ پایان دارد" />
          {hasEndDate && (
            <div className="mt-3">
              <JalaliDateFields
                label="تاریخ پایان (شامل خود آن روز)"
                value={endDate}
                onChange={setEndDate}
                years={years}
              />
            </div>
          )}
        </div>
      )}

      <div className="rounded-[16px] border border-evergreen/25 bg-evergreen-soft/60 p-3.5">
        <p className="mb-2 flex items-center gap-1.5 text-[16px] font-semibold text-forest">
          <CalendarClock size={15} /> پیش‌نمایش پیش از ثبت
        </p>
        <dl className="space-y-1.5 text-[14px] leading-6">
          <PreviewRow label="گیرنده">{recipientLabel}</PreviewRow>
          <PreviewRow label="زمان شروع">{formatJalali(due.toISOString(), true)}</PreviewRow>
          <PreviewRow label="تکرار">
            {SEND_RECURRENCE_LABELS[recurrence]}
            {endIso ? ` تا ${formatJalali(`${endIso}T12:00:00`)}` : ''}
          </PreviewRow>
          <PreviewRow label="تعداد بخش">{digitsFa(parts)} بخش</PreviewRow>
          <PreviewRow label="برآورد هزینه پیامک">
            {cost == null
              ? 'نامشخص'
              : settings.smsPackageActive
                ? 'بدون هزینه (بسته پیامکی فعال)'
                : `حدود ${cost.toLocaleString('fa-IR', { maximumFractionDigits: 1 })} تومان در هر نوبت`}
          </PreviewRow>
        </dl>
        <p className="mt-2 whitespace-pre-wrap break-words rounded-[16px] bg-white/70 p-2 text-[14px] leading-6 text-ink/85">
          {text.trim() || 'متن پیام اینجا نمایش داده می‌شود.'}
        </p>
        <p className="mt-2 text-[12px] leading-5 text-muted">
          هزینه پیامک جدا از اشتراک است و به اپراتور پرداخت می‌شود. نوبت‌ها یکی‌یکی و فقط وقتی اشتراک فعال است ساخته می‌شوند.
        </p>
        <div className="mt-2">
          {eligibility?.ok && quota.ok ? (
            <Badge tone="success" icon={<CheckCircle2 size={12} />}>
              رضایت و سیم‌کارت بررسی شد
            </Badge>
          ) : (
            <Badge tone="warning">{problem || 'اطلاعات را کامل کنید'}</Badge>
          )}
        </div>
      </div>

      {submitError && (
        <Callout tone="error" title="ثبت زمان‌بندی ممکن نیست">
          {submitError}
        </Callout>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={submit}
          disabled={Boolean(problem)}
          icon={recurrence === 'once' ? <Send size={16} /> : <Repeat size={16} />}
        >
          {recurrence === 'once' ? 'ثبت زمان‌بندی' : 'ثبت ارسال تکرارشونده'}
        </Button>
        {problem && <span className="text-[14px] leading-5 text-muted">{problem}</span>}
      </div>
    </div>
  );
}
