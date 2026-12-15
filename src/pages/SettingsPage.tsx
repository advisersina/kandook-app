import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  DatabaseBackup,
  Download,
  Lock,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  Field,
  Input,
  PageHeader,
  Select,
  useToast,
} from '../components/ui';
import { digitsFa, downloadFile, isoNow } from '../lib/format';
import { encryptBackup, decryptBackup } from '../lib/encryptedBackup';
import { UpdateModal } from '../components/UpdateModal';
import { checkForUpdate, DEFAULT_UPDATE_URL } from '../services/updateService';
import type { RemoteVersion } from '../services/updateService';

export default function SettingsPage() {
  const { settings, sims, updateSettings, selectSim, exportBackup, importBackup, resetAll, deleteAllData, contacts, campaigns } = useApp();
  const { notify } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const encFileRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [encExportPass, setEncExportPass] = useState('');
  const [encImportPass, setEncImportPass] = useState('');
  const [encBusy, setEncBusy] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<RemoteVersion | null>(null);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const doCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const url = settings.updateUrl || DEFAULT_UPDATE_URL;
      const r = await checkForUpdate(url);
      if (r.available && r.info) {
        setUpdateInfo(r.info);
        setUpdateOpen(true);
        notify('نسخه جدید موجود است.');
      } else {
        notify('شما از آخرین نسخه استفاده می‌کنید.');
      }
    } catch {
      notify('بررسی به‌روزرسانی ناموفق بود.', 'error');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const doExport = () => {
    const json = exportBackup();
    downloadFile(`makdan-backup-${new Date().toISOString().slice(0, 10)}.json`, json);
    updateSettings({ lastBackupAt: isoNow() });
    notify('نسخه پشتیبان روی دستگاه ذخیره شد.');
  };

  const doImport = async (file: File) => {
    setBusy(true);
    try {
      await importBackup(await file.text());
      notify('داده محلی از فایل پشتیبان بازیابی شد.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'بازیابی ناموفق بود.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const doEncryptedExport = async () => {
    if (!encExportPass) {
      notify('رمز عبور را وارد کنید.', 'error');
      return;
    }
    setEncBusy(true);
    try {
      const plain = exportBackup();
      const blob = await encryptBackup(plain, encExportPass);
      downloadFile(`makdan-backup-enc-${new Date().toISOString().slice(0, 10)}.knd`, blob, 'text/plain');
      updateSettings({ lastBackupAt: isoNow() });
      notify('پشتیبان رمزگذاری‌شده روی دستگاه ذخیره شد.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'رمزگذاری ناموفق بود.', 'error');
    } finally {
      setEncBusy(false);
    }
  };

  const doEncryptedImport = async (file: File) => {
    if (!encImportPass) {
      notify('رمز عبور را وارد کنید.', 'error');
      return;
    }
    setEncBusy(true);
    try {
      const plain = await decryptBackup(await file.text(), encImportPass);
      await importBackup(plain);
      notify('داده محلی از پشتیبان رمزگذاری‌شده بازیابی شد.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'بازیابی ناموفق بود.', 'error');
    } finally {
      setEncBusy(false);
    }
  };

  return (
    <div className="animate-fade">
      <PageHeader title="تنظیمات" subtitle="حریم خصوصی، داده محلی و ترجیحات" />

      <div className="space-y-3">
        <Card className="p-4">
          <p className="mb-3 text-[13px] font-semibold">هویت محلی</p>
          <Field label="نام نمایشی مالک" hint="فقط برای سلام و نمایش در خانه. هیچ‌جا ارسال نمی‌شود.">
            <Input value={settings.ownerName} onChange={(e) => updateSettings({ ownerName: e.target.value })} placeholder="نام شما" />
          </Field>
          <Field label="امضای پیش‌فرض پیام" hint="در نسخه کامل، به انتهای متن کمپین اضافه می‌شود.">
            <Input value={settings.signature} onChange={(e) => updateSettings({ signature: e.target.value })} />
          </Field>
          <Field label="منطقه زمانی">
            <Select value={settings.timezone} onChange={(e) => updateSettings({ timezone: e.target.value })} className="ltr">
              <option value="Asia/Tehran">Asia/Tehran</option>
            </Select>
          </Field>
          <Field label="سیم‌کارت پیش‌فرض">
            <Select
              value={settings.defaultSimId ?? ''}
              onChange={(e) => e.target.value && selectSim(e.target.value)}
            >
              {sims.map((s) => (
                <option key={s.id} value={s.id}>
                  سیم {s.slot} — {s.operator} ({s.lineType})
                </option>
              ))}
            </Select>
          </Field>
        </Card>

        <Card className="divide-y divide-[#F0EDE1] overflow-hidden">
          {[
            { to: '/privacy', label: 'مرکز حریم خصوصی', desc: 'چه چیزی ذخیره می‌شود و چه چیزی نمی‌شود', icon: Lock },
            { to: '/sims', label: 'مدیریت سیم‌کارت', desc: 'سیم‌کارت‌های دستگاه، سهم روزانه و خط پیش‌فرض', icon: Smartphone },
            { to: '/compliance', label: 'قواعد اپراتور', desc: 'سقف روزانه و بازه ارسال (فقط مشاهده)', icon: ShieldCheck },
          ].map(({ to, label, desc, icon: Icon }) => (
            <Link key={to} to={to} className="flex items-center gap-3 px-4 py-3 hover:bg-warm/60">
              <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-forest/[0.06] text-evergreen">
                <Icon size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">{label}</span>
                <span className="block text-[10.5px] text-muted">{desc}</span>
              </span>
              <ChevronLeft size={16} className="text-muted" />
            </Link>
          ))}
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-semibold">پشتیبان‌گیری و بازیابی</p>
            <Badge tone="neutral">
              {contacts.length.toLocaleString('fa-IR')} مخاطب • {campaigns.length.toLocaleString('fa-IR')} کمپین
            </Badge>
          </div>
          <p className="mt-1 text-[11px] leading-6 text-muted">
            فایل پشتیبان شامل مخاطبان، گفتگوها و کمپین‌ها است و فقط روی دستگاه شما ساخته می‌شود. قواعد اپراتور از فایل به‌روزرسانی مالک اعمال می‌شود (بدون سرور).
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" icon={<Download size={14} />} onClick={doExport}>
              دریافت پشتیبان JSON
            </Button>
            <Button size="sm" variant="outline" icon={<Upload size={14} />} loading={busy} onClick={() => fileRef.current?.click()}>
              بازیابی از فایل
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void doImport(f);
                e.target.value = '';
              }}
            />
          </div>
          <p className="mt-2 text-[10.5px] text-muted">
            آخرین پشتیبان‌گیری: {settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleString('fa-IR') : 'انجام نشده'}
          </p>
          <p className="mt-1 text-[10px] leading-5 text-muted">
            توجه: فایل پشتیبان رمزگذاری نشده است. آن را در جای امن نگه دارید.
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-semibold">پشتیبان رمزگذاری‌شده (برای همگام‌سازی دو گوشی)</p>
            <Badge tone="neutral">AES-GCM</Badge>
          </div>
          <p className="mt-1 text-[11px] leading-6 text-muted">
            فایل پشتیبان با رمز عبور شما رمزگذاری می‌شود. برای بازیابی روی گوشی دیگر، همین فایل و رمز عبور را استفاده کنید.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Field label="رمز عبور (خروجی)">
              <Input type="password" value={encExportPass} onChange={(e) => setEncExportPass(e.target.value)} placeholder="رمز عبور" />
            </Field>
            <div className="flex items-end">
              <Button size="sm" variant="outline" icon={<Download size={14} />} loading={encBusy} onClick={() => void doEncryptedExport()} className="w-full">
                دریافت پشتیبان رمزگذاری‌شده
              </Button>
            </div>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Field label="رمز عبور (ورودی)">
              <Input type="password" value={encImportPass} onChange={(e) => setEncImportPass(e.target.value)} placeholder="رمز عبور" />
            </Field>
            <div className="flex items-end">
              <Button size="sm" variant="outline" icon={<Upload size={14} />} loading={encBusy} onClick={() => encFileRef.current?.click()} className="w-full">
                بازیابی از پشتیبان رمزگذاری‌شده
              </Button>
              <input
                ref={encFileRef}
                type="file"
                accept=".knd,.txt,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void doEncryptedImport(f);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <p className="text-[13px] font-semibold">داده و بازنشانی</p>
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between gap-3 rounded-[11px] border border-[#EDE9DC] p-3">
              <div className="min-w-0">
                <p className="text-[12px] font-medium">پاکسازی و شروع تازه</p>
                <p className="text-[10.5px] leading-5 text-muted">همه مخاطبان، گفتگوها و کمپین‌ها حذف می‌شوند و برنامه خالی می‌شود.</p>
              </div>
              <Button size="sm" variant="outline" icon={<RotateCcw size={13} />} onClick={() => setConfirmReset(true)}>
                بازنشانی
              </Button>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-[11px] border border-error/25 bg-error/[0.03] p-3">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-error">حذف همه داده‌های محلی</p>
                <p className="text-[10.5px] leading-5 text-muted">همه مخاطبان، گفتگوها و کمپین‌ها برای همیشه حذف می‌شوند.</p>
              </div>
              <Button size="sm" variant="danger" icon={<Trash2 size={13} />} onClick={() => setConfirmDelete(true)}>
                حذف
              </Button>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <p className="text-[13px] font-semibold">درباره این نسخه</p>
          <div className="mt-2 space-y-1.5 text-[11px] leading-6 text-muted">
            <p>MAKDAN • نسخه ۲.۰.۰-beta.1 • Android {typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent) ? '(اندروید)' : '(مرورگر)'}</p>
            <p>ذخیره‌سازی: IndexedDB محلی با نسخه‌بندی و مهاجرت غیرمخرب (نسخه ۳)</p>
            <p>پل بومی ارسال: SmsManager و SubscriptionManager در برنامه اندروید</p>
            <p>بدون سرور، بدون حساب کاربری، بدون تحلیلگر و بدون ارسال داده به بیرون</p>
            <p>پایگاه داده فعلی IndexedDB است. مهاجرت کامل به SQLite در نقشه راه نسخه بعد قرار دارد.</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge tone="success">ارسال واقعی فعال</Badge>
            <Badge tone="neutral">سیم‌کارت دستگاه</Badge>
          </div>
        </Card>

        <Callout tone="warning" title="محدودیت نسخه وب">
          پیش‌نمایش وب برای بارگذاری اولیه به شبکه نیاز دارد و ارسال پیامک در آن انجام نمی‌شود. در برنامه اندروید، خواندن صندوق پیامک به مجوز READ_SMS و سیاست‌های گوگل‌پلی وابسته است و برنامه هنوز نقش پیش‌فرض پیامک را درخواست نمی‌کند.
        </Callout>

        <div className="pt-1 text-center">
          <p className="text-[10.5px] text-muted">MAKDAN — در پیامک، همه‌چیزدان</p>
        </div>

      <Card className="p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[13px] font-semibold">به‌روزرسانی اپلیکیشن</p>
            <p className="text-[11px] leading-5 text-muted">بررسی نسخه جدید و دانلود مستقیم فایل APK</p>
          </div>
          <Button size="sm" variant="outline" icon={<Download size={14} />} loading={checkingUpdate} onClick={() => void doCheckUpdate()}>
            بررسی به‌روزرسانی
          </Button>
        </div>
      </Card>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={async () => {
          await resetAll();
          notify('برنامه پاکسازی شد.');
        }}
        title="پاکسازی و شروع تازه"
        description="همه مخاطبان، گفتگوها و کمپین‌ها حذف می‌شوند. این عمل قابل بازگشت نیست."
        confirmLabel="پاکسازی کن"
        tone="primary"
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteAllData();
          notify('همه داده‌های محلی حذف شد.', 'info');
        }}
        title="حذف همه داده‌ها"
        description="مخاطبان، شماره‌ها، گفتگوها، کمپین‌ها و قواعد ثبت‌شده از این مرورگر حذف می‌شوند. پیش از ادامه، در صورت نیاز پشتیبان بگیرید."
        confirmLabel="همه را حذف کن"
      />
      <UpdateModal open={updateOpen} info={updateInfo} onClose={() => setUpdateOpen(false)} />
    </div>
  );
}
