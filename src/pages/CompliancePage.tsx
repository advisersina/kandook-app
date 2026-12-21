import { Ban, Clock, Lock, MessageSquare, Plus, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useApp } from '../store/AppStore';
import { Badge, Button, Callout, Card, EmptyState, Input, PageHeader, TextArea, useToast } from '../components/ui';
import { formatPhone, normalizePhone } from '../lib/format';
import { PolicyStatusBadge } from '../components/status';
import { digitsFa, formatJalali } from '../lib/format';
import { DAILY_WINDOW_LABEL, OPERATOR_RULES, SEND_WINDOW_LABEL } from '../lib/operatorRules';

export default function CompliancePage() {
  const { policies, suppression, addSuppression, removeSuppression } = useApp();
  const { notify } = useToast();
  const rules = policies.length > 0 ? policies : OPERATOR_RULES;
  const [smsText, setSmsText] = useState('');
  const [suppressPhone, setSuppressPhone] = useState('');
  const [suppressReason, setSuppressReason] = useState('');
  const numbers = useMemo(() => smsText.match(/\d[\d.,]*/g) ?? [], [smsText]);

  return (
    <div className="animate-fade">
      <PageHeader
        tone="tools"
        icon={<ShieldCheck size={22} />}
        title="قواعد اپراتور"
        subtitle="سقف ارسال روزانه و بازه مجاز ارسال برای هر خط"
        actions={<Badge tone="forest" icon={<Lock size={11} />}>تعیین‌شده توسط مالک</Badge>}
      />

      <Callout tone="info" icon={<Lock size={16} />} title="این قواعد فقط توسط مالک تعیین می‌شود">
        قواعد ارسال توسط مالک (به‌صورت فایل به‌روزرسانی) ثبت می‌شود و در این بخش فقط قابل مشاهده است. کاربر نمی‌تواند سقف روزانه یا بازه
        ارسال را تغییر دهد. این اعداد بر اساس اعلام اپراتور (همراه اول و ایرانسل) ثبت شده‌اند؛ صفحه مستندات عمومی برای این
        محدودیت‌ها وجود ندارد.
      </Callout>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <WindowBox label="بازه مجاز ارسال" value={SEND_WINDOW_LABEL} />
        <WindowBox label="مبنای شمارش روزانه" value={DAILY_WINDOW_LABEL} />
      </div>

      <div className="list-rise mt-4 space-y-2.5">
        {rules.map((p) => (
          <Card key={p.id} className="relative overflow-hidden p-4 transition hover:border-tools/35">
            <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-tools/70" aria-hidden />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-tools-soft text-tools" aria-hidden>
                  <ShieldCheck size={18} />
                </span>
                <div>
                  <p className="text-[15px] font-semibold">
                    {p.operator} • {p.lineType}
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted">{p.country}</p>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <PolicyStatusBadge status={p.status} />
                <span className="inline-flex items-center gap-1 text-[12px] text-muted">
                  <Lock size={10} /> بدون ویرایش
                </span>
              </div>
            </div>

            <div className="mt-3 rounded-[13px] border border-tools/15 bg-tools-soft/50 px-3 py-2.5">
              <p className="text-[13px] text-muted">سقف ارسال روزانه</p>
              <p className="mt-0.5 text-[16px] font-bold text-tools">
                {p.dailyLimit != null ? `${digitsFa(p.dailyLimit)} پیامک` : 'نامشخص'}
              </p>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[14px]">
              <Detail label="بازه ارسال" value={p.sendWindow || SEND_WINDOW_LABEL} />
              <Detail label="مبنای روزانه" value={p.dayWindow || DAILY_WINDOW_LABEL} />
              <Detail label="تاریخ اعلام" value={formatJalali(p.verifiedAt)} />
              <Detail label="تعرفه" value={p.cost || 'ثبت نشده'} />
            </dl>

            {p.notes && <p className="mt-2 rounded-[12px] bg-tools-soft/40 px-2.5 py-1.5 text-[13px] leading-6 text-muted">{p.notes}</p>}
          </Card>
        ))}
      </div>

      <Card className="relative mt-4 overflow-hidden p-4">
        <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-tools/70" aria-hidden />
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-tools-soft text-tools" aria-hidden>
            <MessageSquare size={17} />
          </span>
          <p className="text-[15px] font-semibold">پیشنهاد از پیامک اپراتور (فقط پیشنهاد)</p>
        </div>
        <p className="mt-2 text-[13px] leading-6 text-muted">
          متن پیامک اپراتور را اینجا بچسبانید. یارمک فقط پیشنهاد می‌دهد و هیچ چیز را خودکار عوض نمی‌کند. اعمال تغییرات
          فقط توسط مالک و از طریق فایل به‌روزرسانی انجام می‌شود.
        </p>
        <div className="mt-3">
          <TextArea
            value={smsText}
            onChange={(e) => setSmsText(e.target.value)}
            rows={3}
            placeholder="متن پیامک اپراتور را اینجا بچسبانید…"
          />
        </div>
        {numbers.length > 0 && (
          <div className="mt-3 rounded-[13px] border border-warning/30 bg-warning/[0.07] px-3 py-2.5">
            <p className="text-[13px] font-medium text-warning">اعداد یافت‌شده (پیشنهاد):</p>
            <p className="ltr mt-1 text-[13px] leading-6 text-muted">{numbers.join(' ، ')}</p>
            <p className="mt-1 text-[13px] leading-5 text-muted">
              این موارد فقط پیشنهاد هستند و به‌صورت خودکار اعمال نمی‌شوند.
            </p>
          </div>
        )}
      </Card>

      <Card className="relative mt-4 overflow-hidden p-4">
        <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-tools/70" aria-hidden />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-tools-soft text-tools" aria-hidden>
              <Ban size={17} />
            </span>
            <p className="text-[15px] font-semibold">فهرست سراسری عدم ارسال</p>
          </div>
          <Badge tone="neutral">{suppression.length.toLocaleString('fa-IR')} شماره</Badge>
        </div>
        <p className="mt-2 text-[13px] leading-6 text-muted">
          شماره‌های این فهرست در هیچ کمپینی ارسال نمی‌شوند. لغو عضویت مخاطب هم به‌صورت خودکار اینجا ثبت می‌شود. تحویل ناموفق به‌معنای لغو عضویت نیست.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1.2fr_auto]">
          <Input value={suppressPhone} onChange={(e) => setSuppressPhone(e.target.value)} placeholder="09xxxxxxxxx" className="ltr text-left !h-10 !text-[14px]" inputMode="tel" />
          <Input value={suppressReason} onChange={(e) => setSuppressReason(e.target.value)} placeholder="دلیل (اختیاری)" className="!h-10 !text-[14px]" />
          <Button
            size="sm"
            variant="outline"
            icon={<Plus size={14} />}
            disabled={!suppressPhone.trim()}
            onClick={() => {
              const normalized = normalizePhone(suppressPhone);
              if (!normalized) {
                notify('شماره موبایل معتبر نیست.', 'error');
                return;
              }
              if (suppression.some((e) => e.phoneNormalized === normalized)) {
                notify('این شماره از قبل در فهرست است.', 'info');
                return;
              }
              addSuppression(suppressPhone, suppressReason);
              notify('شماره به فهرست عدم ارسال اضافه شد.');
              setSuppressPhone('');
              setSuppressReason('');
            }}
          >
            افزودن
          </Button>
        </div>
        {suppression.length > 0 ? (
          <ul className="list-rise mt-3 max-h-56 space-y-1.5 overflow-y-auto">
            {suppression.slice(0, 50).map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 rounded-[12px] border border-line-soft px-3 py-2 transition hover:border-tools/35">
                <div className="min-w-0">
                  <p className="ltr text-[14px] font-medium">{formatPhone(entry.phoneNormalized)}</p>
                  <p className="truncate text-[12px] text-muted">{entry.reason} • {entry.source === 'contact' ? 'از پرونده مخاطب' : entry.source === 'manual' ? 'افزودن دستی' : 'لغو عضویت'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => removeSuppression(entry.id)}
                  className="shrink-0 text-[13px] text-error hover:underline"
                >
                  حذف از فهرست
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            tone="tools"
            icon={<Ban size={22} />}
            title="فهرست عدم ارسال خالی است"
            description="شماره‌هایی که نباید در کمپین‌ها پیام بگیرند را اینجا اضافه کنید."
          />
        )}
      </Card>

      <Card className="relative mt-4 overflow-hidden p-4">
        <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-tools/70" aria-hidden />
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-tools-soft text-tools" aria-hidden>
            <Clock size={17} />
          </span>
          <p className="text-[15px] font-semibold">اصل غیرقابل مذاکره</p>
        </div>
        <p className="mt-2 text-[14px] leading-7 text-muted">
          بدون سقف روزانه معتبر، ارسال انبوه شروع نمی‌شود. یارمک هیچ سازوکاری برای دور زدن محدودیت اپراتور یا شناسایی اسپم
          ارائه نمی‌دهد و سیم‌کارت را خودکار عوض نمی‌کند.
        </p>
      </Card>
    </div>
  );
}

function WindowBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[14px] border border-tools/20 bg-tools-soft/50 px-3 py-2.5 text-center transition hover:border-tools/40">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="mt-0.5 text-[14px] font-semibold text-tools">{value}</p>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium leading-5">{value}</dd>
    </div>
  );
}
