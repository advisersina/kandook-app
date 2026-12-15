import { Link } from 'react-router-dom';
import { Database, HardDrive, Lock, ShieldCheck, WifiOff } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Callout, Card, PageHeader, Progress } from '../components/ui';
import { digitsFa, formatJalali } from '../lib/format';
import { isNativeApp } from '../services/smsGateway';

export default function PrivacyPage() {
  const { contacts, conversations, campaigns, audit, settings, campaignRecipients, sendAttempts, archiveEvents } = useApp();
  const unread = conversations.reduce((s, c) => s + c.unread, 0);
  const granted = contacts.filter((c) => c.consent === 'granted' && !c.unsubscribed).length;

  return (
    <div className="animate-fade">
      <PageHeader title="حریم خصوصی و داده" subtitle="چه چیزی ذخیره می‌شود، کجا می‌ماند و چگونه حذف شود" />

      <Callout tone="success" icon={<Lock size={16} />} title="اطلاعات شما روی همین دستگاه می‌ماند">
        مکدان داده مخاطبان، پیام‌ها و کمپین‌ها را به سرور خود نمی‌فرستد و تحلیلگر یا ابزار ردیابی ندارد. تنها درخواست شبکه،
        بررسی اختیاری فایل نسخه در <span className="ltr">kandook.ir/app/version.json</span> است که هیچ داده کاربری را ارسال نمی‌کند.
      </Callout>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric label="مخاطب" value={contacts.length} />
        <Metric label="گفتگو" value={conversations.length} />
        <Metric label="کمپین" value={campaigns.length} />
        <Metric label="پیام خوانده‌نشده" value={unread} />
      </div>

      <Card className="mt-4 p-4">
        <p className="text-[13px] font-semibold">داده‌ها کجا ذخیره می‌شوند؟</p>
        <div className="mt-2 space-y-2 text-[11.5px] leading-6 text-muted">
          <div className="flex gap-2">
            <HardDrive size={15} className="mt-0.5 shrink-0 text-evergreen" />
            <p>
              پایگاه داده محلی <span className="ltr">kandook-local</span> (نسخه ۳) در IndexedDB مرورگر یا WebView. نسخه ۳ فقط
              انبارهای جدید را اضافه می‌کند و داده نسخه ۲ را حذف نمی‌کند. پشتیبان‌گیری دوره‌ای توصیه می‌شود.
            </p>
          </div>
          <div className="flex gap-2">
            <Database size={15} className="mt-0.5 shrink-0 text-evergreen" />
            <p>
              مخاطبان، گروه‌ها و برچسب‌ها، شماره‌ها، متن پیام‌ها، صف گیرندگان، هر تلاش ارسال، بایگانی نتایج ناموفق، فهرست عدم ارسال
              و دفتر سهم روزانه سیم‌کارت فقط در همین دستگاه هستند. هیچ حساب کاربری یا همگام‌سازی ابری وجود ندارد.
            </p>
          </div>
          <div className="flex gap-2">
            <WifiOff size={15} className="mt-0.5 shrink-0 text-evergreen" />
            <p>
              پیش‌نمایش وب برای بارگذاری اولیه به شبکه نیاز دارد و ارسال پیامک در آن انجام نمی‌شود. در برنامه اندروید، ارسال از
              سیم‌کارت با <span className="ltr">SmsManager</span> و <span className="ltr">SubscriptionManager</span> دستگاه است.
            </p>
          </div>
          <div className="flex gap-2">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-evergreen" />
            <p>
              متن پیام از شبکه اپراتور به مقصد می‌رود؛ «بدون سرور» یعنی مکدان متن را پردازش یا نگهداری نمی‌کند، نه اینکه اپراتور
              آن را نمی‌بیند. پشتیبان رمزگذاری‌شده با AES-GCM و PBKDF2 محافظت می‌شود.
            </p>
          </div>
        </div>
      </Card>

      <Card className="mt-3 p-4">
        <p className="text-[13px] font-semibold">وضعیت ذخیره‌سازی محلی</p>
        <div className="mt-2 flex items-center justify-between text-[11.5px]">
          <span className="text-muted">سهم مخاطبان دارای رضایت و بدون لغو عضویت</span>
          <span className="ltr font-medium">{digitsFa(granted)} / {digitsFa(contacts.length)}</span>
        </div>
        <div className="mt-2">
          <Progress value={contacts.length ? (granted / contacts.length) * 100 : 0} />
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[10.5px] text-muted">
          <span className="rounded-[10px] bg-warm px-2 py-1.5">گیرندگان صف<br /><strong className="ltr text-ink">{digitsFa(campaignRecipients.length)}</strong></span>
          <span className="rounded-[10px] bg-warm px-2 py-1.5">تلاش‌های ارسال<br /><strong className="ltr text-ink">{digitsFa(sendAttempts.length)}</strong></span>
          <span className="rounded-[10px] bg-warm px-2 py-1.5">رویداد بایگانی<br /><strong className="ltr text-ink">{digitsFa(archiveEvents.length)}</strong></span>
        </div>
        <p className="mt-2 text-[10.5px] text-muted">
          آخرین پشتیبان‌گیری: {settings.lastBackupAt ? formatJalali(settings.lastBackupAt, true) : 'انجام نشده'} •{' '}
          <Link to="/settings" className="text-evergreen underline decoration-dotted">مدیریت پشتیبان</Link>
        </p>
      </Card>

      <Card className="mt-3 p-4">
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-semibold">تاریخچه فعالیت محلی</p>
          <Badge tone="neutral">{digitsFa(audit.length)} رویداد</Badge>
        </div>
        <p className="mt-1 text-[10.5px] leading-5 text-muted">این تاریخچه فقط روی دستگاه ذخیره می‌شود و برای حسابرسی داخلی است.</p>
        <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto">
          {audit.slice(0, 40).map((a) => (
            <li key={a.id} className="border-b border-line pb-2 last:border-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium">{a.action}</span>
                <span className="ltr shrink-0 text-[10px] text-muted">{formatJalali(a.at, true)}</span>
              </div>
              <p className="mt-0.5 text-[10.5px] leading-5 text-muted">{a.detail}</p>
            </li>
          ))}
          {audit.length === 0 && <li className="py-3 text-center text-[11px] text-muted">رویدادی ثبت نشده است.</li>}
        </ul>
      </Card>

      <div className="mt-3">
        <Callout tone={isNativeApp() ? 'info' : 'warning'} title="محدودیت‌های شفاف">
          برنامه در حالت فعلی نقش «اپلیکیشن پیش‌فرض پیامک» را درخواست نمی‌کند. خواندن صندوق پیامک به مجوز READ_SMS و
          سیاست‌های گوگل‌پلی وابسته است. گزارش تحویل فقط وقتی ثبت می‌شود که گوشی یا اپراتور آن را برگرداند؛ در غیر این صورت
          وضعیت «در انتظار تحویل» یا «نامشخص» می‌ماند. جزئیات بیشتر در گزارش مهندسی پروژه آمده است.
        </Callout>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[13px] border border-line bg-card px-3 py-2.5 text-center">
      <p className="ltr text-[18px] font-bold text-forest">{digitsFa(value)}</p>
      <p className="text-[10px] text-muted">{label}</p>
    </div>
  );
}
