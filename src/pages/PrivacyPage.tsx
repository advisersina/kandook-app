import { Link } from 'react-router-dom';
import { Database, HardDrive, History, Lock, ShieldCheck, WifiOff } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Callout, Card, EmptyState, PageHeader, Progress } from '../components/ui';
import { digitsFa, formatJalali } from '../lib/format';
import { DB_VERSION } from '../lib/db';

export default function PrivacyPage() {
  const { contacts, conversations, campaigns, audit, settings, campaignRecipients, sendAttempts, archiveEvents, sendJobs, followUps } = useApp();
  const unread = conversations.reduce((s, c) => s + c.unread, 0);
  const granted = contacts.filter((c) => c.consent === 'granted' && !c.unsubscribed).length;

  return (
    <div className="animate-fade">
      <PageHeader
        tone="tools"
        icon={<Lock size={22} />}
        title="حریم خصوصی و داده"
        subtitle="چه چیزی ذخیره می‌شود، کجا می‌ماند و چگونه حذف شود"
      />

      <Callout tone="success" icon={<Lock size={16} />} title="اطلاعات شما روی همین دستگاه می‌ماند">
        یارمک داده مخاطبان، پیام‌ها و کمپین‌ها را به سرور خود نمی‌فرستد و تحلیلگر یا ابزار ردیابی ندارد. بررسی به‌روزرسانی
        اختیاری است و هیچ داده کاربری ارسال نمی‌کند.
      </Callout>

      <div className="list-rise mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric label="مخاطب" value={contacts.length} />
        <Metric label="گفتگو" value={conversations.length} />
        <Metric label="کمپین" value={campaigns.length} />
        <Metric label="پیام خوانده‌نشده" value={unread} />
      </div>

      <Card className="relative mt-4 overflow-hidden p-4">
        <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-tools/70" aria-hidden />
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-tools-soft text-tools" aria-hidden>
            <HardDrive size={17} />
          </span>
          <p className="text-[16px] font-semibold">داده‌ها کجا ذخیره می‌شوند؟</p>
        </div>
        <div className="mt-3 space-y-2.5 text-[14px] leading-7 text-muted">
          <div className="flex gap-2">
            <HardDrive size={16} className="mt-1.5 shrink-0 text-tools" />
            <p>
              مخاطبان، پیام‌ها، کمپین‌ها، صف ارسال، پیگیری‌ها و یادداشت‌ها فقط در حافظه محلی همین دستگاه ذخیره می‌شوند. هیچ حساب
              کاربری یا همگام‌سازی ابری وجود ندارد. پشتیبان‌گیری دوره‌ای توصیه می‌شود.
            </p>
          </div>
          <div className="flex gap-2">
            <WifiOff size={16} className="mt-1.5 shrink-0 text-tools" />
            <p>
              ارسال پیامک در نسخه اندروید از سیم‌کارت دستگاه انجام می‌شود. متن پیام از شبکه اپراتور به مقصد می‌رود؛ «بدون سرور»
              یعنی یارمک متن را پردازش یا نگهداری نمی‌کند، نه اینکه اپراتور آن را نمی‌بیند.
            </p>
          </div>
          <div className="flex gap-2">
            <ShieldCheck size={16} className="mt-1.5 shrink-0 text-tools" />
            <p>
              پشتیبان رمزگذاری‌شده با گذرواژه شما محافظت می‌شود. گذرواژه را فراموش نکنید؛ بدون آن بازیابی ممکن نیست.
            </p>
          </div>
        </div>
      </Card>

      <Card className="relative mt-3 overflow-hidden p-4">
        <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-tools/70" aria-hidden />
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-tools-soft text-tools" aria-hidden>
            <Database size={17} />
          </span>
          <p className="text-[16px] font-semibold">وضعیت ذخیره‌سازی محلی</p>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 text-[14px]">
          <span className="text-muted">مخاطبان دارای رضایت و بدون لغو عضویت</span>
          <span className="ltr font-medium">{digitsFa(granted)} / {digitsFa(contacts.length)}</span>
        </div>
        <div className="mt-2">
          <Progress
            value={contacts.length ? (Math.round((granted / contacts.length) * 100)) : 0}
            label="درصد مخاطبان دارای رضایت و بدون لغو عضویت"
          />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-center text-[14px] text-muted sm:grid-cols-4">
          <span className="rounded-[12px] bg-tools-soft/60 px-2 py-2">گیرندگان صف<br /><strong className="ltr text-ink">{digitsFa(campaignRecipients.length)}</strong></span>
          <span className="rounded-[12px] bg-tools-soft/60 px-2 py-2">تلاش‌های ارسال<br /><strong className="ltr text-ink">{digitsFa(sendAttempts.length)}</strong></span>
          <span className="rounded-[12px] bg-tools-soft/60 px-2 py-2">رویداد بایگانی<br /><strong className="ltr text-ink">{digitsFa(archiveEvents.length)}</strong></span>
          <span className="rounded-[12px] bg-tools-soft/60 px-2 py-2">صف و پیگیری<br /><strong className="ltr text-ink">{digitsFa(sendJobs.length)} / {digitsFa(followUps.length)}</strong></span>
        </div>
        <p className="mt-2.5 text-[14px] text-muted">
          آخرین پشتیبان‌گیری: {settings.lastBackupAt ? formatJalali(settings.lastBackupAt, true) : 'انجام نشده'} •{' '}
          <Link to="/settings" className="inline-flex min-h-[44px] items-center text-tools underline decoration-dotted">مدیریت پشتیبان</Link>
        </p>
      </Card>

      <Card className="relative mt-3 overflow-hidden p-4">
        <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-tools/70" aria-hidden />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-tools-soft text-tools" aria-hidden>
              <History size={17} />
            </span>
            <p className="text-[16px] font-semibold">تاریخچه فعالیت محلی</p>
          </div>
          <Badge tone="neutral">{digitsFa(audit.length)} رویداد</Badge>
        </div>
        <p className="mt-2 text-[14px] leading-6 text-muted">این تاریخچه فقط روی دستگاه ذخیره می‌شود.</p>
        {audit.length === 0 ? (
          <EmptyState
            tone="tools"
            icon={<History size={22} />}
            title="رویدادی ثبت نشده است"
            description="فعالیت‌های مهم برنامه، مثل ارسال و پشتیبان‌گیری، اینجا ثبت می‌شوند."
          />
        ) : (
          <ul className="list-rise mt-2 max-h-64 space-y-2 overflow-y-auto">
            {audit.slice(0, 40).map((a) => (
              <li key={a.id} className="border-b border-line-soft pb-2 last:border-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] font-medium">{a.action}</span>
                  <span className="ltr shrink-0 text-[12px] text-muted">{formatJalali(a.at, true)}</span>
                </div>
                <p className="mt-0.5 text-[14px] leading-6 text-muted">{a.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <details className="mt-3 rounded-[16px] border border-line bg-card px-4 py-3 transition hover:border-tools/35">
        <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[14px] font-medium text-tools">
          <Database size={15} /> جزئیات فنی ذخیره‌سازی
        </summary>
        <div className="mt-2 space-y-2 text-[14px] leading-6 text-muted">
          <p>
            داده‌ها در پایگاه داده محلی <span className="ltr">kandook-local</span> نسخه {digitsFa(DB_VERSION)} در IndexedDB مرورگر یا WebView نگهداری
            می‌شوند؛ نام پایگاه داده برای سازگاری با نسخه‌های قبلی ثابت مانده است. به‌روزرسانی نسخه فقط انبارهای جدید را اضافه
            می‌کند و داده قبلی را حذف نمی‌کند.
          </p>
          <p>
            پشتیبان ساده JSON است و پشتیبان رمزدار با AES-GCM و PBKDF2 محافظت می‌شود. فایل‌های پشتیبان قدیمی نیز برای بازیابی
            پذیرفته می‌شوند.
          </p>
          <p>
            در اندروید، ارسال با <span className="ltr">SmsManager</span> و <span className="ltr">SubscriptionManager</span> دستگاه
            انجام می‌شود. یارمک مجوز خواندن صندوق پیامک (<span className="ltr">READ_SMS</span>) را درخواست نمی‌کند؛ برای اضافه کردن پیام دریافتی،
            متن آن را از برنامه پیام‌رسان کپی کنید و از دکمه «افزودن پیام» در صندوق استفاده کنید.
            گزارش تحویل فقط وقتی ثبت می‌شود که گوشی یا اپراتور آن را برگرداند؛ در غیر این صورت وضعیت «در انتظار تحویل» یا
            «نامشخص» می‌ماند.
          </p>
        </div>
      </details>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[14px] border border-tools/20 bg-tools-soft/60 px-3 py-2.5 text-center transition hover:border-tools/40">
      <p className="ltr text-[18px] font-bold text-tools">{digitsFa(value)}</p>
      <p className="text-[12px] text-muted">{label}</p>
    </div>
  );
}
