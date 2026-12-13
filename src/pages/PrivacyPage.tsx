import { Link } from 'react-router-dom';
import { Database, HardDrive, Lock, ShieldCheck, WifiOff } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Callout, Card, PageHeader, Progress } from '../components/ui';
import { digitsFa, formatJalali } from '../lib/format';

export default function PrivacyPage() {
  const { contacts, conversations, campaigns, audit, settings } = useApp();
  const unread = conversations.reduce((s, c) => s + c.unread, 0);

  return (
    <div className="animate-fade">
      <PageHeader title="حریم خصوصی و داده" subtitle="چه چیزی ذخیره می‌شود، کجا می‌ماند و چگونه حذف شود" />

      <Callout tone="success" icon={<Lock size={16} />} title="اطلاعات شما روی همین دستگاه می‌ماند">
        اطلاعات مخاطبان و سوابق کمپین در نسخه محلی روی دستگاه کاربر نگهداری می‌شوند. کندوک هیچ داده‌ای را به سرور خود
        نمی‌فرستد و تحلیلگر یا ابزار ردیابی ندارد.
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
              پایگاه داده محلی مرورگر (IndexedDB) با نام <span className="ltr">kandook-local</span>. اگر داده مرورگر را پاک
              کنید، اطلاعات کندوک هم حذف می‌شود؛ بنابراین پشتیبان‌گیری دوره‌ای توصیه می‌شود.
            </p>
          </div>
          <div className="flex gap-2">
            <Database size={15} className="mt-0.5 shrink-0 text-evergreen" />
            <p>
              شماره‌ها، نام‌ها، متن پیامک‌ها و سوابق کمپین فقط در همین دستگاه هستند. قواعد اپراتور از فایل به‌روزرسانی مالک اعمال می‌شود و کاربر آن‌ها را ویرایش نمی‌کند. هیچ حساب کاربری یا
              همگام‌سازی ابری وجود ندارد.
            </p>
          </div>
          <div className="flex gap-2">
            <WifiOff size={15} className="mt-0.5 shrink-0 text-evergreen" />
            <p>
              پیش‌نمایش وب برای بارگذاری اولیه به شبکه نیاز دارد. این نسخه آفلاین کامل نیست، اما داده مخاطبان در هیچ
              درخواستی ارسال نمی‌شود.
            </p>
          </div>
          <div className="flex gap-2">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-evergreen" />
            <p>
              متن پیامک از طریق شبکه اپراتور به مقصد می‌رود؛ «بدون سرور» یعنی کندوک متن را پردازش یا نگهداری نمی‌کند، نه
              اینکه اپراتور آن را نمی‌بیند. این موضوع در نسخه بومی هم شفاف اعلام می‌شود.
            </p>
          </div>
        </div>
      </Card>

      <Card className="mt-3 p-4">
        <p className="text-[13px] font-semibold">وضعیت ذخیره‌سازی محلی</p>
        <div className="mt-2 flex items-center justify-between text-[11.5px]">
          <span className="text-muted">سهم مخاطبان دارای رضایت</span>
          <span className="ltr font-medium">
            {digitsFa(contacts.filter((c) => c.consent === 'granted' && !c.unsubscribed).length)} / {digitsFa(contacts.length)}
          </span>
        </div>
        <div className="mt-2">
          <Progress value={contacts.length ? (contacts.filter((c) => c.consent === 'granted' && !c.unsubscribed).length / contacts.length) * 100 : 0} />
        </div>
        <p className="mt-2 text-[10.5px] leading-5 text-muted">
          فقط مخاطبان با رضایت معتبر و بدون لغو عضویت می‌توانند در کمپین تبلیغاتی انتخاب شوند.
        </p>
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
            <li key={a.id} className="border-b border-[#F2EFE4] pb-2 last:border-0">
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
        <Callout tone="warning" title="این نسخه چه کاری انجام نمی‌دهد">
          خواندن یا نوشتن پیامک‌های گوشی، دسترسی به SmsManager، انتخاب سیم‌کارت واقعی، دریافت گزارش تحویل واقعی و خواندن
          محدودیت واقعی اپراتور انجام نمی‌شود. این قابلیت‌ها در نسخه بومی Android با مجوزهای رسمی بررسی می‌شوند.
        </Callout>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[13px] border border-[#E7E3D6] bg-card px-3 py-2.5 text-center">
      <p className="ltr text-[18px] font-bold text-forest">{digitsFa(value)}</p>
      <p className="text-[10px] text-muted">{label}</p>
    </div>
  );
}
