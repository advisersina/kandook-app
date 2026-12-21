import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Lightbulb, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Button, Callout, Card, EmptyState, Field, Input, PageHeader, Select, useToast } from '../components/ui';
import { digitsFa, formatJalali } from '../lib/format';
import { dayKey } from '../lib/jalali';
import { evaluatePolicy, findPolicy } from '../lib/campaign';
import { defaultQuotaParts, simQuotaParts, usedPartsToday } from '../lib/campaignEngine';
import { isNativeApp } from '../services/smsGateway';
import type { LineType, Operator } from '../lib/types';

export default function SimManagerPage() {
  const { sims, selectSim, updateSim, syncSims, campaigns, quotaLedger } = useApp();
  const { notify } = useToast();
  const [syncing, setSyncing] = useState(false);

  const sync = async () => {
    setSyncing(true);
    const result = await syncSims();
    setSyncing(false);
    if (result.ok) notify(`${digitsFa(result.count)} سیم‌کارت از دستگاه شناسایی شد.`, 'success');
    else notify(result.error ?? 'خواندن سیم‌کارت‌ها ناموفق بود.', 'error');
  };

  return (
    <div className="animate-fade">
      <PageHeader
        tone="tools"
        icon={<Smartphone size={22} />}
        title="مدیریت سیم‌کارت"
        subtitle="سیم‌کارت‌های دستگاه، خط پیش‌فرض و سهم روزانه بخش‌های پیامک"
        actions={
          <Button
            size="sm"
            variant="outline"
            icon={<RefreshCw size={15} />}
            loading={syncing}
            onClick={() => void sync()}
            className="w-full whitespace-nowrap sm:w-auto"
          >
            به‌روزرسانی از گوشی
          </Button>
        }
      />

      <div className="mb-3 flex flex-wrap gap-2">
        <Link to="/compliance" className="grow sm:grow-0">
          <Button size="sm" variant="outline" icon={<ShieldCheck size={15} />} className="w-full whitespace-nowrap">
            قواعد اپراتور
          </Button>
        </Link>
      </div>

      <Callout tone="info" title="سیم‌کارت‌ها از دستگاه خوانده می‌شوند">
        یارمک اسلات و شناسه اشتراک هر سیم‌کارت را از گوشی می‌خواند و پیام را با همان خط می‌فرستد. اپراتور و نوع خط را
        خودتان بررسی کنید؛ اندروید همیشه آن‌ها را درست گزارش نمی‌کند. سهم روزانه بخش‌های پیامک یک تخمین قابل ویرایش است، نه سقف تأییدشده اپراتور.
      </Callout>

      {!isNativeApp() && (
        <div className="mt-3">
          <Callout tone="warning" title="ارسال پیامک در مرورگر ممکن نیست">
            برای خواندن سیم‌کارت و ارسال پیامک، برنامه اندروید یارمک را روی گوشی باز کنید.
          </Callout>
        </div>
      )}

      {sims.some((sim) => sim.check.subscriptionId == null) && (
        <div className="mt-3">
          <Callout tone="warning" title="سیم‌کارت‌ها نیازمند شناسایی مجدد هستند" icon={<RefreshCw size={16} />}>
            شناسه سیم‌کارت‌های بازیابی‌شده مربوط به دستگاه قبلی است. دکمه «به‌روزرسانی از گوشی» را بزنید تا سیم‌کارت‌های این گوشی شناسایی شوند. تا آن زمان ارسال ممکن نیست.
          </Callout>
        </div>
      )}

      <div className="mt-4 space-y-3">
        {sims.length === 0 && (
          <Card>
            <EmptyState
              tone="tools"
              icon={<Smartphone size={22} />}
              title="هنوز سیم‌کارتی شناسایی نشده است"
              description="دکمه «به‌روزرسانی از گوشی» را بزنید و دسترسی خواندن وضعیت تلفن و ارسال پیامک را تأیید کنید."
              action={
                <Button size="sm" icon={<RefreshCw size={15} />} loading={syncing} onClick={() => void sync()}>
                  خواندن سیم‌کارت‌های دستگاه
                </Button>
              }
            />
          </Card>
        )}

        <div className="list-rise space-y-3">
          {sims.map((sim) => {
            const policy = findPolicy(sim);
            const gate = evaluatePolicy(policy, 0);
            const quota = simQuotaParts(sim);
            const usedParts = usedPartsToday(quotaLedger, sim.id, dayKey(new Date()));
            const defaultQuota = defaultQuotaParts(sim.operator, sim.lineType);
            const assignment = campaigns.find(
              (c) => c.simId === sim.id && ['scheduled', 'running', 'paused'].includes(c.status),
            );
            return (
              <Card
                key={sim.id}
                className={`relative overflow-hidden p-4 transition hover:border-tools/40 hover:shadow-card ${sim.selected ? 'border-tools/40 ring-1 ring-tools/25' : ''}`}
              >
                <span className={`absolute inset-y-3 right-0 w-1 rounded-l-full ${sim.selected ? 'bg-tools' : 'bg-tools/35'}`} aria-hidden />
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className={`grid h-12 w-12 place-items-center rounded-[14px] ${sim.selected ? 'bg-tools text-white' : 'bg-tools-soft text-tools'}`}>
                      <Smartphone size={21} strokeWidth={1.8} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[15px] font-semibold">سیم {digitsFa(sim.slot)}</p>
                        <span className="text-[14px] text-muted">{sim.operator}</span>
                        {sim.selected && <Badge tone="forest" icon={<Check size={11} />}>خط پیش‌فرض</Badge>}
                      </div>
                      <p className="mt-0.5 text-[14px] text-muted">{sim.label}</p>
                    </div>
                  </div>
                  <Badge tone={sim.connection === 'active' ? 'success' : 'error'}>
                    {sim.connection === 'active' ? 'فعال' : 'غیرفعال'}
                  </Badge>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[13px] text-muted">اپراتور</span>
                    <Select
                      value={sim.operator}
                      onChange={(e) => updateSim({ ...sim, operator: e.target.value as Operator })}
                      className="!h-10 !text-[14px]"
                    >
                      <option value="همراه اول">همراه اول</option>
                      <option value="ایرانسل">ایرانسل</option>
                      <option value="سایر">سایر</option>
                    </Select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[13px] text-muted">نوع خط</span>
                    <Select
                      value={sim.lineType}
                      onChange={(e) => updateSim({ ...sim, lineType: e.target.value as LineType })}
                      className="!h-10 !text-[14px]"
                    >
                      <option value="دائمی">دائمی</option>
                      <option value="اعتباری">اعتباری</option>
                    </Select>
                  </label>
                </div>

                <div className="mt-3 rounded-[14px] border border-tools/15 bg-tools-soft/40 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[14px] font-medium">سهم روزانه بخش‌های پیامک</p>
                      <p className="mt-0.5 text-[12px] leading-5 text-muted">
                        امروز {digitsFa(usedParts)} بخش مصرف شده • باقی‌مانده {digitsFa(Math.max(0, quota - usedParts))} بخش
                      </p>
                    </div>
                    <Badge tone={usedParts >= quota ? 'error' : 'success'}>
                      {digitsFa(quota)} بخش / روز
                    </Badge>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                    <Field label="سهم قابل ویرایش (بخش پیامک در روز)" className="!mb-0" hint={`پیش‌فرض این نوع خط: ${digitsFa(defaultQuota)} بخش. این عدد سقف تأییدشده اپراتور نیست.`}>
                      <Input
                        type="number"
                        min={1}
                        value={quota}
                        onChange={(e) => {
                          const value = Number(e.target.value);
                          updateSim({ ...sim, dailyQuotaParts: Number.isFinite(value) && value > 0 ? Math.floor(value) : null });
                        }}
                        className="ltr text-left"
                      />
                    </Field>
                    {sim.dailyQuotaParts != null && (
                      <Button size="sm" variant="outline" onClick={() => updateSim({ ...sim, dailyQuotaParts: null })}>
                        بازگشت به پیش‌فرض
                      </Button>
                    )}
                  </div>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[14px] sm:grid-cols-3">
                  <Detail label="اسلات" value={digitsFa(sim.slot)} />
                  <Detail label="شناسه اشتراک" value={<span className="ltr">{sim.check.subscriptionId ?? '—'}</span>} />
                  <Detail label="منبع شناسایی" value="دستگاه" />
                  <Detail label="آخرین وضعیت" value={formatJalali(sim.lastStatusAt)} />
                  <Detail
                    label="کمپین جاری"
                    value={
                      assignment ? (
                        <Link to={`/campaigns/${assignment.id}`} className="text-tools underline decoration-dotted">
                          {assignment.title || 'بدون عنوان'}
                        </Link>
                      ) : (
                        'بدون تخصیص'
                      )
                    }
                  />
                </dl>

                <div className="mt-3 flex items-center justify-between rounded-[13px] border border-line-soft px-3 py-2">
                  <span className="text-[13px] text-muted">قاعده ارسال این خط</span>
                  <Badge tone={gate.allowed ? 'success' : 'error'}>
                    {gate.allowed ? `سقف ${digitsFa(policy?.dailyLimit ?? 0)} در روز` : policy ? 'نیازمند بررسی' : 'ثبت نشده'}
                  </Badge>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={sim.selected ? 'secondary' : 'primary'}
                    onClick={() => {
                      selectSim(sim.id);
                      notify(`سیم ${digitsFa(sim.slot)} به‌عنوان خط پیش‌فرض انتخاب شد.`);
                    }}
                    disabled={sim.selected}
                  >
                    {sim.selected ? 'خط پیش‌فرض' : 'انتخاب این سیم‌کارت'}
                  </Button>
                  <Link to="/compliance">
                    <Button size="sm" variant="outline">مشاهده قاعده</Button>
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      <Card className="relative mt-4 overflow-hidden p-4">
        <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-tools/70" aria-hidden />
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-tools-soft text-tools" aria-hidden>
            <Lightbulb size={17} />
          </span>
          <p className="text-[15px] font-semibold">نکته‌های ارسال</p>
        </div>
        <ul className="mt-2 space-y-1.5 text-[14px] leading-7 text-muted">
          <li className="flex gap-2"><span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-tools/70" />هر پیام با شناسه اشتراک همان سیم‌کارت ارسال می‌شود.</li>
          <li className="flex gap-2"><span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-tools/70" />ارسال فقط در بازه مجاز هر روز انجام می‌شود.</li>
          <li className="flex gap-2"><span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-tools/70" />سقف قاعده اپراتور از قاعده محلی خوانده می‌شود و قابل ویرایش نیست؛ سهم بخش‌های پیامک را کاربر تعیین می‌کند.</li>
          <li className="flex gap-2"><span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-tools/70" />وضعیت «تحویل تأییدشده» را گوشی و اپراتور گزارش می‌دهند؛ اگر گزارش نشود، پیام در وضعیت ارسال‌شده یا در انتظار تحویل می‌ماند.</li>
          <li className="flex gap-2"><span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-tools/70" />در اندروید پیش از ۱۲ فقط ارسال با سیم‌کارت پیش‌فرض پیامک پشتیبانی می‌شود؛ یارمک سیم‌کارت دیگری را بی‌صدا جایگزین نمی‌کند.</li>
        </ul>
      </Card>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium text-ink/90">{value}</dd>
    </div>
  );
}
