import { useState } from 'react';
import { CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button, Modal, useToast } from './ui';
import { checkSmsPermissions, isNativeApp } from '../services/smsGateway';
import { useApp } from '../store/AppStore';

const STEPS = [
  'درخواست مجوز را بزنید. اگر پنجره مجوز گوشی باز شد، گزینه «اجازه دادن» یا «Allow» را انتخاب کنید.',
  'اگر قبلاً اجازه را رد کرده‌اید، به تنظیمات گوشی بروید: برنامه‌ها ← یارمک ← مجوزها. سپس پیامک و تلفن را روشن کنید.',
  'به این صفحه برگردید و «بررسی دوباره دسترسی» را بزنید. سیم‌کارت‌های گوشی شناسایی می‌شوند.',
];

export function SmsPermissionGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { syncSims } = useApp();
  const { notify } = useToast();
  const [checking, setChecking] = useState(false);
  const native = isNativeApp();

  const recheck = async () => {
    setChecking(true);
    try {
      if (!native) {
        notify('در مرورگر نمی‌توان مجوز پیامک گرفت. این کار در برنامه اندروید انجام می‌شود.', 'info');
        return;
      }
      const permission = await checkSmsPermissions();
      if (!permission.sms || !permission.phone) {
        notify('مجوز پیامک و تلفن هنوز فعال نشده است.', 'error');
        return;
      }
      const result = await syncSims();
      if (result.ok) notify(`${result.count.toLocaleString('fa-IR')} سیم‌کارت شناسایی شد.`, 'success');
      else notify(result.error ?? 'خواندن سیم‌کارت ناموفق بود.', 'error');
      if (result.ok) onClose();
    } finally {
      setChecking(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="راهنمای مجوز پیامک"
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            بستن
          </Button>
          <Button className="flex-1" loading={checking} icon={<RefreshCw size={15} />} onClick={() => void recheck()}>
            بررسی دوباره دسترسی
          </Button>
        </div>
      }
    >
      <div className="flex items-start gap-2.5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-evergreen-soft text-evergreen">
          <ShieldCheck size={19} />
        </span>
        <p className="text-[14px] leading-6 text-muted">
برای ارسال پیامک با سیم‌کارت گوشی، شناسایی سیم‌کارت‌ها و خواندن صندوق ورودی (فقط وقتی یارمک اپ پیش‌فرض پیامک باشد)، برنامه به اجازه پیامک، خواندن پیامک و وضعیت تلفن نیاز دارد.
        </p>
      </div>

      <ol className="mt-4 space-y-3">
        {STEPS.map((step, index) => (
          <li key={step} className="flex gap-2.5 rounded-[16px] bg-warm px-3 py-2.5">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-forest text-[12px] font-bold text-white">
              {'۱۲۳'[index]}
            </span>
            <p className="text-[14px] leading-6 text-ink">{step}</p>
          </li>
        ))}
      </ol>

      <div className="mt-4 flex items-start gap-2 rounded-[16px] border border-evergreen/25 bg-evergreen-soft px-3 py-2.5">
        <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-evergreen" />
        <p className="text-[14px] leading-6 text-evergreen-strong">
          داده‌های شما روی همین دستگاه می‌ماند و به جایی فرستاده نمی‌شود. در مرورگر وب، ارسال واقعی پیامک انجام نمی‌شود.
        </p>
      </div>
    </Modal>
  );
}
