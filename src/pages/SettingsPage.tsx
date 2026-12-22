import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  ChevronDown,
  ChevronLeft,
  Download,
  Info,
  Lock,
  MessageSquare,
  Settings as SettingsIcon,
  ShieldCheck,
  Smartphone,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  Input,
  Modal,
  PageHeader,
  SegmentedTabs,
  Select,
  useToast,
} from '../components/ui';
import { digitsFa, downloadFile, isoNow } from '../lib/format';
import { DEFAULT_SIM_ID, getSimOptionLabel } from '../lib/simSelection';
import { encryptBackup, decryptBackup } from '../lib/encryptedBackup';
import { UpdateModal } from '../components/UpdateModal';
import { SmsPermissionGuide } from '../components/SmsPermissionGuide';
import { hashPin, isValidPin, makeSalt, normalizePin, verifyPin } from '../lib/appLock';
import { BUSINESS_TRIAL_LIMITS, PLAN_LABELS, planOf } from '../lib/plan';
import { plusEntitlement } from '../lib/sendQueue';
import { checkForUpdate, DEFAULT_UPDATE_URL, INSTALLED_VERSION } from '../services/updateService';
import { DB_VERSION } from '../lib/db';
import { validateBackup } from '../lib/backup';
import { TONE_STYLE, type SectionTone } from '../components/tones';
import type { RemoteVersion } from '../services/updateService';

type SettingsTab = 'display' | 'messages' | 'security' | 'backup' | 'about';

function CardTitle({
  icon: Icon,
  title,
  subtitle,
  tone = 'settings',
}: {
  icon: typeof Lock;
  title: string;
  subtitle?: string;
  tone?: SectionTone;
}) {
  const style = TONE_STYLE[tone];
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] ${style.soft} ${style.icon}`}
        aria-hidden
      >
        <Icon size={20} strokeWidth={1.9} />
      </span>
      <div className="min-w-0">
        <h2 className="text-[16px] font-bold leading-6 text-ink">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[14px] leading-6 text-muted">{subtitle}</p>}
      </div>
    </div>
  );
}

function PinField({
  label,
  value,
  onChange,
  placeholder,
  className = '',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <Field label={label} className={className}>
      <Input
        type="password"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(normalizePin(e.target.value))}
        className="ltr"
        placeholder={placeholder}
        maxLength={6}
      />
    </Field>
  );
}

function AppLockCard() {
  const { settings, updateSettings } = useApp();
  const { notify } = useToast();
  const enabled = Boolean(settings.appLockEnabled && settings.appLockPinHash && settings.appLockSalt);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);

  const clear = () => {
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
  };

  const verifyCurrent = () =>
    verifyPin(normalizePin(currentPin), settings.appLockSalt ?? '', settings.appLockPinHash ?? '');

  const rejectWrongCurrent = () => notify('رمز فعلی اشتباه است.', 'error');

  const savePin = async () => {
    const next = normalizePin(newPin);
    if (!isValidPin(next)) {
      notify('رمز باید ۴ تا ۶ رقم باشد.', 'error');
      return;
    }
    if (next !== normalizePin(confirmPin)) {
      notify('تکرار رمز با رمز جدید یکی نیست.', 'error');
      return;
    }
    setBusy(true);
    try {
      if (enabled && !(await verifyCurrent())) {
        rejectWrongCurrent();
        return;
      }
      const salt = makeSalt();
      updateSettings({ appLockEnabled: true, appLockSalt: salt, appLockPinHash: await hashPin(next, salt) });
      notify(enabled ? 'رمز قفل تغییر کرد.' : 'قفل برنامه فعال شد.', 'success');
      clear();
    } finally {
      setBusy(false);
    }
  };

  const disableLock = async () => {
    setBusy(true);
    try {
      if (!(await verifyCurrent())) {
        rejectWrongCurrent();
        return;
      }
      updateSettings({ appLockEnabled: false, appLockPinHash: null, appLockSalt: null });
      notify('قفل برنامه غیرفعال شد.', 'success');
      clear();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-settings-soft text-settings">
            <Lock size={20} />
          </span>
          <div>
            <h2 className="text-[16px] font-semibold">قفل برنامه</h2>
            <p className="text-[14px] text-muted">{enabled ? 'فعال است' : 'غیرفعال است'}</p>
          </div>
        </div>
        {enabled && <Badge tone="success">فعال</Badge>}
      </div>
      <p className="mt-3 text-[14px] leading-7 text-muted">
        با فعال شدن قفل، هنگام باز کردن برنامه رمز ۴ تا ۶ رقمی پرسیده می‌شود. رمز فقط روی همین دستگاه ذخیره می‌شود و قابل بازیابی نیست.
      </p>

      {enabled && (
        <PinField
          label="رمز فعلی"
          value={currentPin}
          onChange={setCurrentPin}
          placeholder="رمز فعلی"
          className="mt-4 mb-0"
        />
      )}
      <div className="mt-4 grid gap-2 sm:grid-cols-2 sm:gap-3">
        <PinField
          label={enabled ? 'رمز جدید' : 'رمز برنامه'}
          value={newPin}
          onChange={setNewPin}
          placeholder="۴ تا ۶ رقم"
          className="mb-0"
        />
        <PinField
          label="تکرار رمز"
          value={confirmPin}
          onChange={setConfirmPin}
          placeholder="تکرار رمز"
          className="mb-0"
        />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button loading={busy} onClick={() => void savePin()}>{enabled ? 'تغییر رمز' : 'فعال‌سازی قفل'}</Button>
        {enabled && (
          <Button variant="outline" disabled={busy} onClick={() => void disableLock()}>
            غیرفعال کردن قفل
          </Button>
        )}
      </div>
    </Card>
  );
}

const INTERNAL_MODE_TAPS = 5;

interface RestoreCandidate {
  json: string;
  source: string;
  summary: string;
  sims: number;
  lockNote: string;
}

function summarizeBackup(json: string): Omit<RestoreCandidate, 'json' | 'source'> {
  const backup = validateBackup(json);
  const data = backup.data as {
    contacts?: unknown;
    conversations?: unknown;
    campaigns?: unknown;
    sims?: unknown;
  };
  const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);
  const exported = backup.exportedAt ? new Date(backup.exportedAt) : null;
  const when = exported && !Number.isNaN(exported.getTime()) ? ` • ساخته‌شده در ${exported.toLocaleString('fa-IR')}` : '';
  const parts = [
    `${count(data.contacts).toLocaleString('fa-IR')} مخاطب`,
    `${count(data.conversations).toLocaleString('fa-IR')} گفتگو`,
    `${count(data.campaigns).toLocaleString('fa-IR')} کمپین`,
  ];
  const lockNote = backup.hasLockInFile ? 'قفل داخل این فایل اعمال نمی‌شود؛ قفل فعلی برنامه حفظ می‌شود.' : '';
  return {
    summary: `نسخه ${digitsFa(backup.version)} • ${parts.join(' • ')}${when}`,
    sims: count(data.sims),
    lockNote,
  };
}

export default function SettingsPage() {
  const { settings, sims, updateSettings, selectSim, exportBackup, importBackup, deleteAllData, contacts, campaigns } = useApp();
  const { notify } = useToast();
  const appMode = settings.appMode ?? 'makdan';
  const now = new Date();
  const plan = planOf(settings, now);
  const expiredPro = plan === 'free' && plusEntitlement(settings, now) === 'expired';
  const fontSize = settings.fontSize ?? 'normal';
  const [tab, setTab] = useState<SettingsTab>('display');
  const [guideOpen, setGuideOpen] = useState(false);
  const [backupMode, setBackupMode] = useState<'plain' | 'encrypted'>('plain');
  const [techOpen, setTechOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const encFileRef = useRef<HTMLInputElement>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<RestoreCandidate | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [busy, setBusy] = useState(false);
  const [encExportPass, setEncExportPass] = useState('');
  const [encImportPass, setEncImportPass] = useState('');
  const [encBusy, setEncBusy] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<RemoteVersion | null>(null);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [internalTaps, setInternalTaps] = useState(0);
  const showInternalMode = internalTaps >= INTERNAL_MODE_TAPS;
  const revealInternalMode = () => setInternalTaps((count) => Math.min(count + 1, INTERNAL_MODE_TAPS));

  const doCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const url = (settings.updateUrl ?? '').trim() || DEFAULT_UPDATE_URL;
      const r = await checkForUpdate(url);
      if (r.error) {
        notify(r.error, 'error');
      } else if (r.available && r.info) {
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
    downloadFile(`yarmak-backup-${new Date().toISOString().slice(0, 10)}.json`, json);
    updateSettings({ lastBackupAt: isoNow() });
    notify('نسخه پشتیبان روی دستگاه ذخیره شد.');
  };

  const doImport = async (file: File) => {
    setBusy(true);
    try {
      const text = await file.text();
      const info = summarizeBackup(text);
      setPendingRestore({ json: text, source: file.name, ...info });
    } catch (e) {
      notify(e instanceof Error ? e.message : 'خواندن فایل پشتیبان ناموفق بود.', 'error');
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
      downloadFile(`yarmak-backup-enc-${new Date().toISOString().slice(0, 10)}.knd`, blob, 'text/plain');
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
      const info = summarizeBackup(plain);
      setPendingRestore({ json: plain, source: file.name, ...info });
    } catch (e) {
      notify(e instanceof Error ? e.message : 'خواندن پشتیبان رمزگذاری‌شده ناموفق بود.', 'error');
    } finally {
      setEncBusy(false);
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestore || restoring) return;
    setRestoring(true);
    try {
      await importBackup(pendingRestore.json);
      const simsNote = pendingRestore.sims > 0 ? ' سیم‌کارت‌ها باید دوباره از گوشی شناسایی شوند.' : '';
      notify(`داده محلی از فایل پشتیبان بازیابی شد.${simsNote}`, 'success');
      setPendingRestore(null);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'بازیابی ناموفق بود.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const planHint =
    plan === 'business'
      ? 'ابزارهای کمپین و گزارش‌های کاری در یارمک بیزینس فعال است.'
      : plan === 'pro'
        ? 'پیگیری شخصی و گزارش ساده در یارمک پرو فعال است.'
        : expiredPro
          ? 'اشتراک پرو تمام شده است. داده‌ها مانده‌اند و بعد از تمدید ادامه پیدا می‌کنند.'
          : 'پیام‌های شخصی رایگان است. پیگیری شخصی و گزارش ساده با یارمک پرو باز می‌شود.';

  return (
    <div className="animate-fade">
      <PageHeader
        title="تنظیمات"
        tone="settings"
        icon={<SettingsIcon size={22} />}
        subtitle="نمایش، پیام‌ها، امنیت و پشتیبان‌گیری"
        actions={<Badge tone={plan === 'pro' ? 'gold' : expiredPro ? 'warning' : 'neutral'}>{PLAN_LABELS[plan]}</Badge>}
      />

      <SmsPermissionGuide open={guideOpen} onClose={() => setGuideOpen(false)} />

      <div className="mb-5">
        <SegmentedTabs
          tabs={[
            { key: 'display', label: 'نمایش' },
            { key: 'messages', label: 'پیام‌ها' },
            { key: 'security', label: 'امنیت' },
            { key: 'backup', label: 'پشتیبان' },
            { key: 'about', label: 'درباره' },
          ].map((t) => ({ ...t, activeClass: 'bg-settings text-white' }))}
          value={tab}
          onChange={(next) => setTab(next as SettingsTab)}
        />
      </div>

      {tab === 'display' && (
        <div className="space-y-4">
          <Card className="border-settings/20 p-4 sm:p-5">
            <CardTitle icon={Type} title="اندازه متن" subtitle="اندازه‌ای را انتخاب کنید که برای شما راحت‌تر است." />
            <div className="mt-4 grid grid-cols-3 gap-2">
              {([
                { value: 'normal', label: 'عادی', hint: '۱۶' },
                { value: 'large', label: 'بزرگ', hint: '۱۸' },
                { value: 'xlarge', label: 'خیلی بزرگ', hint: '۲۱' },
              ] as const).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={fontSize === option.value}
                  onClick={() => updateSettings({ fontSize: option.value })}
                  className={`min-h-[64px] rounded-[12px] border px-2 py-2 text-center transition ${
                    fontSize === option.value
                      ? 'border-settings bg-settings text-white'
                      : 'border-line-strong bg-card text-ink hover:border-settings/50'
                  }`}
                >
                  <span className="block text-[16px] font-semibold leading-6">{option.label}</span>
                  <span className={`block text-[14px] leading-5 ${fontSize === option.value ? 'text-white' : 'text-muted'}`}>
                    {option.hint} پیکسل
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-4 rounded-[16px] border border-settings/15 bg-settings-soft/50 p-4">
              <p className="text-[12px] text-muted">نمونه متن</p>
              <p className="mt-1 text-[16px] leading-8 text-ink">سلام! این پیام با اندازه انتخاب‌شده نمایش داده می‌شود.</p>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <CardTitle icon={Info} title="نسخه یارمک" subtitle={planHint} />
              <Badge tone={plan === 'pro' ? 'gold' : expiredPro ? 'warning' : 'neutral'}>
                {PLAN_LABELS[plan]}
              </Badge>
            </div>
            {plan === 'business' && (
              <p className="mt-2 text-[14px] leading-7 text-muted">
                آزمایش بیزینس: {digitsFa(BUSINESS_TRIAL_LIMITS.days)} روز، حداکثر {digitsFa(BUSINESS_TRIAL_LIMITS.maxRecipients)} گیرنده و {digitsFa(BUSINESS_TRIAL_LIMITS.maxSims)} سیم‌کارت.
              </p>
            )}
          </Card>
        </div>
      )}

      {tab === 'messages' && (
        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <div className="mb-4">
              <CardTitle icon={MessageSquare} title="پیام و امضا" tone="inbox" />
            </div>
            <Field label="نام نمایشی شما" hint="فقط برای سلام و نمایش در خانه. هیچ‌جا ارسال نمی‌شود.">
              <Input value={settings.ownerName} onChange={(e) => updateSettings({ ownerName: e.target.value })} placeholder="نام شما" />
            </Field>
            <Field label="امضای پیش‌فرض پیام" hint="اگر امضای خودکار روشن باشد، به انتهای متن پیام اضافه می‌شود.">
              <Input value={settings.signature} onChange={(e) => updateSettings({ signature: e.target.value })} placeholder="مثلاً نام کسب‌وکار شما" />
            </Field>
            <Field
              label="سیم‌کارت ارسال"
              hint="ارسال تک‌بخشی و چندبخشی با همین سیم‌کارت انجام می‌شود. انتخاب شما ذخیره می‌شود."
            >
              <Select
                value={settings.defaultSimId ?? ''}
                onChange={(e) => selectSim(e.target.value || DEFAULT_SIM_ID)}
              >
                {sims.length === 0 && <option value="">پیش‌فرض</option>}
                {sims.map((s) => (
                  <option key={s.id} value={s.id}>
                    {getSimOptionLabel(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="منطقه زمانی" className="mb-0">
              <Select value={settings.timezone} onChange={(e) => updateSettings({ timezone: e.target.value })} className="ltr">
                <option value="Asia/Tehran">Asia/Tehran</option>
              </Select>
            </Field>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle
                icon={ShieldCheck}
                title="راهنمای اجازه پیامک"
                subtitle="مراحل ساده برای فعال کردن اجازه پیامک و تلفن"
                tone="inbox"
              />
              <Button variant="outline" onClick={() => setGuideOpen(true)}>
                مشاهده راهنما
              </Button>
            </div>
          </Card>
        </div>
      )}

      {tab === 'security' && (
        <div className="space-y-4">
          <AppLockCard />
          <Card className="divide-y divide-line-soft overflow-hidden">
            {[
              { to: '/privacy', label: 'حریم خصوصی و داده', desc: 'چه چیزی ذخیره می‌شود و چه چیزی نمی‌شود', icon: ShieldCheck, tone: 'settings' as SectionTone },
              { to: '/sims', label: 'مدیریت سیم‌کارت', desc: 'سیم‌کارت‌ها، سهم روزانه و خط پیش‌فرض', icon: Smartphone, tone: 'reports' as SectionTone },
              { to: '/compliance', label: 'قواعد اپراتور', desc: 'سقف روزانه و بازه ارسال (فقط مشاهده)', icon: Info, tone: 'tools' as SectionTone },
            ].map(({ to, label, desc, icon: Icon, tone }) => (
              <Link key={to} to={to} className="flex min-h-[64px] items-center gap-3 px-4 py-3 hover:bg-settings-soft/50">
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] ${TONE_STYLE[tone].soft} ${TONE_STYLE[tone].icon}`}>
                  <Icon size={19} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-medium">{label}</span>
                  <span className="block text-[14px] leading-6 text-muted">{desc}</span>
                </span>
                <ChevronLeft size={18} className="shrink-0 text-muted" />
              </Link>
            ))}
          </Card>
        </div>
      )}

      {tab === 'backup' && (
        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <CardTitle
                icon={Archive}
                title="پشتیبان‌گیری و بازیابی"
                subtitle="یک نسخه امن از داده‌های این دستگاه بگیرید."
                tone="tools"
              />
              <Badge tone="neutral">
                {contacts.length.toLocaleString('fa-IR')} مخاطب • {campaigns.length.toLocaleString('fa-IR')} کمپین
              </Badge>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={backupMode === 'plain'}
                onClick={() => setBackupMode('plain')}
                className={`min-h-[48px] rounded-[12px] border px-3 py-2 text-[14px] font-medium transition ${
                  backupMode === 'plain' ? 'border-settings bg-settings text-white' : 'border-line-strong bg-card text-ink hover:border-settings/50'
                }`}
              >
                پشتیبان ساده
              </button>
              <button
                type="button"
                aria-pressed={backupMode === 'encrypted'}
                onClick={() => setBackupMode('encrypted')}
                className={`min-h-[48px] rounded-[12px] border px-3 py-2 text-[14px] font-medium transition ${
                  backupMode === 'encrypted' ? 'border-settings bg-settings text-white' : 'border-line-strong bg-card text-ink hover:border-settings/50'
                }`}
              >
                پشتیبان با رمز
              </button>
            </div>

            {backupMode === 'plain' ? (
              <div className="mt-4">
                <p className="text-[14px] leading-7 text-muted">
                  فایل ساده برای نگه‌داری روی همین دستگاه یا انتقال به گوشی دیگر است. این فایل رمز ندارد؛ آن را در جای امن نگه دارید.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button icon={<Download size={18} />} onClick={doExport}>
                    دریافت فایل پشتیبان
                  </Button>
                  <Button variant="outline" icon={<Upload size={18} />} loading={busy} onClick={() => fileRef.current?.click()}>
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
                <p className="mt-3 text-[14px] leading-7 text-muted">
                  آخرین پشتیبان‌گیری: {settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleString('fa-IR') : 'انجام نشده'}
                </p>
              </div>
            ) : (
              <div className="mt-4">
                <p className="text-[14px] leading-7 text-muted">
                  فایل با رمز عبور شما قفل می‌شود. برای باز کردن آن روی گوشی دیگر، همین فایل و همان رمز لازم است.
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Field label="رمز عبور برای ساختن فایل" className="mb-0">
                    <Input type="password" value={encExportPass} onChange={(e) => setEncExportPass(e.target.value)} placeholder="رمز عبور دلخواه" />
                  </Field>
                  <div className="flex items-end">
                    <Button icon={<Download size={18} />} loading={encBusy} onClick={() => void doEncryptedExport()} className="w-full">
                      دریافت پشتیبان رمزی
                    </Button>
                  </div>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Field label="رمز عبور فایل برای بازیابی" className="mb-0">
                    <Input type="password" value={encImportPass} onChange={(e) => setEncImportPass(e.target.value)} placeholder="رمز عبور فایل" />
                  </Field>
                  <div className="flex items-end">
                    <Button variant="outline" icon={<Upload size={18} />} loading={encBusy} onClick={() => encFileRef.current?.click()} className="w-full">
                      بازیابی از پشتیبان رمزی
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
                <p className="mt-3 text-[14px] leading-7 text-muted">
                  آخرین پشتیبان‌گیری: {settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleString('fa-IR') : 'انجام نشده'}
                </p>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'about' && (
        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <CardTitle
              icon={Trash2}
              title="داده‌ها و بازنشانی"
              subtitle="این کارها همه چیز را روی همین دستگاه پاک می‌کنند. اول پشتیبان بگیرید."
              tone="tools"
            />
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-error/25 bg-error/[0.03] p-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-medium text-error">پاک‌کردن همه داده‌ها</p>
                  <p className="text-[14px] leading-6 text-muted">همه مخاطبان، گفتگوها و کمپین‌ها برای همیشه پاک می‌شوند.</p>
                </div>
                <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => setConfirmDelete(true)}>
                  پاک‌کردن همه
                </Button>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle icon={Download} title="به‌روزرسانی برنامه" subtitle="بررسی نسخه جدید و دریافت فایل نصب" />
              <Button variant="outline" icon={<Download size={18} />} loading={checkingUpdate} onClick={() => void doCheckUpdate()}>
                بررسی نسخه جدید
              </Button>
            </div>
            <Field
              label="آدرس بررسی به‌روزرسانی"
              hint="اگر خالی باشد، آدرس پیش‌فرض استفاده می‌شود."
              className="mb-0 mt-4"
            >
              <Input
                value={settings.updateUrl ?? ''}
                onChange={(e) => updateSettings({ updateUrl: e.target.value })}
                placeholder={DEFAULT_UPDATE_URL}
                className="ltr text-left"
                inputMode="url"
                autoComplete="off"
                dir="ltr"
              />
            </Field>
          </Card>

          <Card className="p-4 sm:p-5">
            <button type="button" onClick={revealInternalMode} className="w-full text-right">
              <h2 className="text-[16px] font-semibold">یارمک · نسخه {INSTALLED_VERSION}</h2>
              <p className="mt-1 text-[14px] leading-7 text-muted">ساخته‌شده برای پیامک‌های شخصی و کاری، روی همین دستگاه.</p>
            </button>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge tone="success">ارسال واقعی در اندروید</Badge>
              <Badge tone="neutral">داده فقط روی این دستگاه</Badge>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <button
              type="button"
              onClick={() => setTechOpen((v) => !v)}
              aria-expanded={techOpen}
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-right sm:px-5"
            >
              <span className="text-[16px] font-semibold">جزئیات فنی</span>
              <ChevronDown size={20} className={`shrink-0 text-muted transition ${techOpen ? 'rotate-180' : ''}`} />
            </button>
            {techOpen && (
              <div className="space-y-2 border-t border-line-soft px-4 py-4 text-[14px] leading-7 text-muted sm:px-5">
                <p>ذخیره‌سازی داده‌ها: پایگاه داده محلی IndexedDB نسخه {digitsFa(DB_VERSION)} با مهاجرت غیرمخرب. مهاجرت به SQLite در نقشه راه است.</p>
                <p>ارسال در اندروید با SmsManager و SubscriptionManager دستگاه انجام می‌شود. مرورگر وب پیامک نمی‌فرستد و برای بارگذاری اولیه به شبکه نیاز دارد.</p>
                <p>خواندن صندوق ورودی گوشی فقط وقتی انجام می‌شود که یارمک در گوشی اپ پیش‌فرض پیامک باشد و مجوز خواندن پیامک (READ_SMS) داده شده باشد. در غیر این صورت می‌توانید پیام دریافتی را از برنامه پیام‌رسان کپی و با دکمه «افزودن پیام» وارد کنید.</p>
                <p>پشتیبان رمزی با AES-GCM و PBKDF2 محافظت می‌شود و بدون سرور، حساب کاربری یا ابزار تحلیلگر کار می‌کند.</p>
                <p>یارمک داده‌ای به سرور خود نمی‌فرستد. تنها درخواست شبکه، بررسی اختیاری نسخه جدید است.</p>
              </div>
            )}
          </Card>

          {showInternalMode && (
            <Card className="p-4 sm:p-5">
              <h2 className="mb-1 text-[16px] font-semibold">حالت نمایش داخلی</h2>
              <p className="text-[14px] leading-7 text-muted">این کلید فقط برای آزمون داخلی است.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button
                  variant={appMode === 'makdan' ? 'primary' : 'outline'}
                  onClick={() => updateSettings({ appMode: 'makdan' })}
                >
                  یارمک بیزینس
                </Button>
                <Button
                  variant={appMode === 'yarmak' ? 'primary' : 'outline'}
                  onClick={() => updateSettings({ appMode: 'yarmak' })}
                >
                  یارمک رایگان / پرو
                </Button>
              </div>
            </Card>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          try {
            await deleteAllData();
            notify('همه داده‌های محلی حذف شد.', 'info');
          } catch (e) {
            notify(
              `حذف داده‌ها ناموفق بود. ${e instanceof Error && e.message ? e.message : 'لطفاً دوباره تلاش کنید.'}`,
              'error',
            );
          }
        }}
        title="پاک‌کردن همه داده‌ها"
        description="مخاطبان، شماره‌ها، گفتگوها، کمپین‌ها و قواعد ثبت‌شده از این دستگاه حذف می‌شوند. پیش از ادامه، پشتیبان بگیرید."
        confirmLabel="همه را پاک کن"
      />
      <Modal
        open={pendingRestore !== null}
        onClose={() => {
          if (!restoring) setPendingRestore(null);
        }}
        title="تأیید بازیابی پشتیبان"
        footer={
          pendingRestore ? (
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" disabled={restoring} onClick={() => setPendingRestore(null)}>
                انصراف
              </Button>
              <Button variant="danger" className="flex-1" loading={restoring} onClick={() => void confirmRestore()}>
                جایگزینی و بازیابی
              </Button>
            </div>
          ) : undefined
        }
      >
        {pendingRestore && (
          <div className="space-y-3 text-[14px] leading-7">
            <div className="rounded-[14px] border border-line bg-warm/60 p-3">
              <p className="font-medium text-ink">{pendingRestore.source}</p>
              <p className="mt-1 text-[14px] leading-6 text-muted">{pendingRestore.summary}</p>
            </div>
            <p className="rounded-[14px] border border-error/25 bg-error/[0.04] p-3 text-error">
              با تأیید، همه داده‌های فعلی این دستگاه (مخاطبان، گفتگوها، کمپین‌ها و تنظیمات) با محتوای این فایل جایگزین می‌شود. این کار قابل بازگشت نیست.
            </p>
            {pendingRestore.lockNote && (
              <p className="rounded-[14px] border border-warning/25 bg-warning/[0.07] p-3 text-ink">
                {pendingRestore.lockNote}
              </p>
            )}
            {pendingRestore.sims > 0 && (
              <p className="text-[14px] leading-6 text-muted">
                شناسه سیم‌کارت‌های داخل فایل مربوط به گوشی قبلی است. بعد از بازیابی، از صفحه مدیریت سیم‌کارت دکمه «به‌روزرسانی از گوشی» را بزنید.
              </p>
            )}
            <p className="text-[14px] leading-6 text-muted">
              اگر از داده‌های فعلی نسخه پشتیبان نگرفته‌اید، ابتدا انصراف دهید و پشتیبان بگیرید.
            </p>
          </div>
        )}
      </Modal>
      <UpdateModal
        open={updateOpen}
        info={updateInfo}
        forceUpdate={Boolean(updateInfo?.forceUpdate)}
        onClose={() => setUpdateOpen(false)}
      />
    </div>
  );
}
