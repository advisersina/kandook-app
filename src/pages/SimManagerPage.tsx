import { Link } from 'react-router-dom';
import { Check, ShieldCheck, Smartphone } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Button, Callout, Card, PageHeader, useToast } from '../components/ui';
import { digitsFa, formatJalali } from '../lib/format';
import { evaluatePolicy, findPolicy } from '../lib/campaign';

export default function SimManagerPage() {
  const { sims, selectSim, campaigns, policies } = useApp();
  const { notify } = useToast();

  return (
    <div className="animate-fade">
      <PageHeader
        title="مدیریت سیم‌کارت"
        subtitle="سیم‌کارت‌های نمایشی برای تمرین جریان کمپین"
        actions={
          <Link to="/compliance">
            <Button size="sm" variant="outline" icon={<ShieldCheck size={15} />}>قواعد اپراتور</Button>
          </Link>
        }
      />

      <Callout tone="warning" title="این اطلاعات شبیه‌سازی است">
        کندوک به سخت‌افزار گوشی متصل نیست. اپراتور، نوع خط و وضعیت زیر داده نمونه هستند و خواندن سیم‌کارت‌های واقعی انجام
        نمی‌شود.
      </Callout>

      <div className="mt-4 space-y-3">
        {sims.map((sim) => {
          const policy = findPolicy(sim);
          const gate = evaluatePolicy(policy, 0);
          const assignment = campaigns.find(
            (c) => c.simId === sim.id && ['scheduled', 'running', 'paused'].includes(c.status),
          );
          return (
            <Card key={sim.id} className={`p-4 ${sim.selected ? 'ring-1 ring-forest/25 border-forest/40' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className={`grid h-12 w-12 place-items-center rounded-[13px] ${sim.selected ? 'bg-forest text-softgold' : 'bg-warm text-evergreen'}`}>
                    <Smartphone size={21} strokeWidth={1.8} />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-[14px] font-semibold">سیم {digitsFa(sim.slot)}</p>
                      <span className="text-[12px] text-muted">{sim.operator}</span>
                      {sim.selected && <Badge tone="forest" icon={<Check size={11} />}>انتخاب‌شده</Badge>}
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-muted">{sim.label}</p>
                  </div>
                </div>
                <Badge tone={sim.connection === 'active' ? 'success' : 'error'}>
                  {sim.connection === 'active' ? 'فعال (شبیه‌سازی)' : 'غیرفعال'}
                </Badge>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11.5px] sm:grid-cols-3">
                <Detail label="اسلات" value={digitsFa(sim.slot)} />
                <Detail label="نوع اشتراک" value={sim.lineType} />
                <Detail label="اپراتور" value={sim.operator} />
                <Detail label="وضعیت اتصال" value={sim.connection === 'active' ? 'فعال' : 'غیرفعال'} />
                <Detail
                  label="سطح تأیید سیم"
                  value={sim.check.level === 'device' ? 'تشخیص دستگاه' : 'اعلامی'}
                />
                <Detail label="آخرین وضعیت" value={formatJalali(sim.lastStatusAt)} />
                <Detail
                  label="کمپین جاری"
                  value={
                    assignment ? (
                      <Link to={`/campaigns/${assignment.id}`} className="text-evergreen underline decoration-dotted">
                        {assignment.title || 'بدون عنوان'}
                      </Link>
                    ) : (
                      'بدون تخصیص'
                    )
                  }
                />
              </dl>

              <div className="mt-3 rounded-[11px] border border-gold/30 bg-gold/[0.06] px-3 py-2">
                <p className="text-[11px] font-medium text-[#8A6B2C]">
                  تأیید شماره خط: تأیید اپراتور در این نسخه انجام نمی‌شود (بدون سرور).
                </p>
                <p className="mt-0.5 text-[10.5px] leading-5 text-muted">
                  این خط فقط در سطح «تشخیص دستگاه» شناخته شده است: اسلات {digitsFa(sim.slot)}، شناسه اشتراک{' '}
                  <span className="ltr">{sim.check.subscriptionId ?? '—'}</span> به‌عنوان دستگیرهٔ ارسال. این اطلاعات
                  فقط روی همین دستگاه معنا دارد و ثابت نمی‌کند شماره خط متعلق به شماست.
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between rounded-[11px] border border-[#EDE9DC] px-3 py-2">
                <span className="text-[11px] text-muted">قاعده ارسال این خط</span>
                <Badge tone={gate.allowed ? 'success' : 'error'}>
                  {gate.allowed ? 'تأییدشده' : policy?.status === 'needs_verification' ? 'نیازمند بررسی' : policy ? 'نامشخص' : 'ثبت نشده'}
                </Badge>
              </div>

              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  variant={sim.selected ? 'secondary' : 'primary'}
                  onClick={() => {
                    selectSim(sim.id);
                    notify(`سیم ${sim.slot} به‌عنوان خط پیش‌فرض انتخاب شد.`);
                  }}
                  disabled={sim.selected}
                >
                  {sim.selected ? 'خط انتخاب‌شده' : 'انتخاب این سیم‌کارت'}
                </Button>
                <Link to="/compliance">
                  <Button size="sm" variant="outline">مدیریت قاعده</Button>
                </Link>
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="mt-4 p-4">
        <p className="text-[12.5px] font-semibold">محدودیت نسخه نمایشی</p>
        <ul className="mt-2 space-y-1.5 text-[11.5px] leading-6 text-muted">
          <li>• انتخاب سیم‌کارت فقط برای شبیه‌سازی جریان کمپین است.</li>
          <li>• وضعیت شبکه، اعتبار حساب و سقف اپراتور به‌صورت واقعی خوانده نمی‌شود.</li>
          <li>• هیچ سقف یا اعتبار اپراتوری در این صفحه ساخته یا حدس زده نمی‌شود.</li>
          <li>• سطح «تشخیص دستگاه» فقط اسلات و شناسه اشتراک را می‌خواند؛ مالکیت شماره را اثبات نمی‌کند.</li>
        </ul>
      </Card>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium text-ink/90">{value}</dd>
    </div>
  );
}
