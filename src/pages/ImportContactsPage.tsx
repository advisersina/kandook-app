import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  Checkbox,
  Field,
  Select,
  useToast,
} from '../components/ui';
import { downloadFile, isoNow, normalizePhone, uid } from '../lib/format';
import { parseCsv } from '../lib/csv';
import { parseConsentText, parseYesNo, sampleContactsCsv, downloadSampleXlsx } from '../lib/contactFiles';
import { SimulationNotice } from '../components/Layout';
import { CONSENT_LABELS } from '../components/status';
import type { ConsentStatus, Contact } from '../lib/types';

type Stage = 'upload' | 'map' | 'preview';
type Row = Record<string, string>;

interface PreviewRow {
  index: number;
  phone: string;
  normalized: string | null;
  firstName: string;
  lastName: string;
  city: string;
  business: string;
  groupName: string;
  consent: ConsentStatus | null;
  unsubscribed: boolean | null;
  issue: string;
  duplicateInFile: boolean;
  duplicateInDb: boolean;
}

const FIELDS: { key: keyof Pick<PreviewRow, 'phone' | 'firstName' | 'lastName' | 'city' | 'business' | 'groupName' | 'consent' | 'unsubscribed'>; label: string; required?: boolean }[] = [
  { key: 'phone', label: 'شماره موبایل', required: true },
  { key: 'firstName', label: 'نام' },
  { key: 'lastName', label: 'نام خانوادگی' },
  { key: 'city', label: 'شهر' },
  { key: 'business', label: 'کسب‌وکار' },
  { key: 'groupName', label: 'گروه' },
  { key: 'consent', label: 'وضعیت رضایت' },
  { key: 'unsubscribed', label: 'لغو عضویت' },
];

export default function ImportContactsPage() {
  const { contacts, groups, importContacts, saveGroup, log } = useApp();
  const navigate = useNavigate();
  const { notify } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>('upload');
  const [fileName, setFileName] = useState('');
  const [sourceKind, setSourceKind] = useState<'csv' | 'xlsx'>('csv');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [targetGroup, setTargetGroup] = useState<string>('');
  const [consent, setConsent] = useState<ConsentStatus>('pending');
  const [error, setError] = useState('');

  const existingPhones = useMemo(() => new Set(contacts.map((c) => normalizePhone(c.phone) ?? c.phone)), [contacts]);

  const preview = useMemo<PreviewRow[]>(() => {
    const seen = new Set<string>();
    return rows.map((row, index) => {
      const phone = mapping.phone ? row[mapping.phone] ?? '' : '';
      const normalized = normalizePhone(phone);
      const dupInFile = normalized ? seen.has(normalized) : false;
      if (normalized) seen.add(normalized);
      const dupInDb = normalized ? existingPhones.has(normalized) : false;
      const issue = !phone.trim()
        ? 'شماره خالی'
        : !normalized
          ? 'شماره نامعتبر'
          : dupInFile
            ? 'تکراری در فایل'
            : dupInDb
              ? 'از قبل در دفترچه موجود است'
              : '';
      return {
        index,
        phone: phone.trim(),
        normalized,
        firstName: mapping.firstName ? row[mapping.firstName] ?? '' : '',
        lastName: mapping.lastName ? row[mapping.lastName] ?? '' : '',
        city: mapping.city ? row[mapping.city] ?? '' : '',
        business: mapping.business ? row[mapping.business] ?? '' : '',
        groupName: mapping.groupName ? row[mapping.groupName] ?? '' : '',
        consent: mapping.consent ? parseConsentText(row[mapping.consent] ?? '') : null,
        unsubscribed: mapping.unsubscribed ? parseYesNo(row[mapping.unsubscribed] ?? '') : null,
        issue,
        duplicateInFile: dupInFile,
        duplicateInDb: dupInDb,
      };
    });
  }, [rows, mapping, existingPhones]);

  const validRows = preview.filter((p) => !p.issue);

  const guessMapping = (heads: string[]) => {
    const find = (needles: string[]) =>
      heads.find((h) => needles.some((n) => h.toLowerCase().includes(n))) ?? '';
    return {
      phone: find(['موبایل', 'شماره', 'phone', 'mobile', 'tel']),
      firstName: find(['نام', 'name', 'first']),
      lastName: find(['خانوادگی', 'last', 'family']),
      city: find(['شهر', 'city']),
      business: find(['کسب', 'شغل', 'business', 'company']),
      groupName: find(['گروه', 'group', 'دسته']),
      consent: find(['رضایت', 'consent']),
      unsubscribed: find(['لغو', 'انصراف', 'unsub']),
    };
  };

  const handleFile = async (file: File) => {
    setError('');
    try {
      const lower = file.name.toLowerCase();
      let heads: string[] = [];
      let data: Row[] = [];
      let kind: 'csv' | 'xlsx' = 'csv';
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        data = XLSX.utils.sheet_to_json<Row>(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
        heads = data.length > 0 ? Object.keys(data[0]) : [];
        kind = 'xlsx';
      } else {
        const parsed = parseCsv(await file.text());
        heads = parsed.headers;
        data = parsed.rows;
      }
      if (heads.length === 0 || data.length === 0) throw new Error('ستون یا سطری در فایل پیدا نشد.');
      setHeaders(heads);
      setRows(data);
      setFileName(file.name);
      setSourceKind(kind);
      setMapping(guessMapping(heads));
      setStage('map');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خواندن فایل ناموفق بود.');
    }
  };

  const goPreview = () => {
    if (!mapping.phone) {
      setError('ستون شماره موبایل را انتخاب کنید.');
      return;
    }
    setError('');
    setSelected(validRows.map((r) => r.index));
    setStage('preview');
  };

  const doImport = () => {
    const chosen = preview.filter((p) => selected.includes(p.index) && !p.issue);
    if (chosen.length === 0) return;
    const groupMap = new Map(groups.map((g) => [g.name.trim(), g.id]));
    const newGroupIds: string[] = [];
    const created: Contact[] = chosen.map((p) => {
      let groupId = targetGroup || null;
      if (!groupId && p.groupName.trim()) {
        const name = p.groupName.trim();
        if (!groupMap.has(name)) {
          const id = uid('grp');
          groupMap.set(name, id);
          newGroupIds.push(id);
          saveGroup({ id, name, description: 'ساخته‌شده از فایل ورودی', color: '#155447' });
        }
        groupId = groupMap.get(name) ?? null;
      }
      return {
        id: uid('ct'),
        firstName: p.firstName.trim() || 'مخاطب',
        lastName: p.lastName.trim(),
        phone: p.normalized!,
        city: p.city.trim(),
        business: p.business.trim(),
        groupId,
        createdAt: isoNow(),
        source: sourceKind,
        consent: p.consent ?? consent,
        consentDate: (p.consent ?? consent) === 'granted' ? isoNow() : null,
        unsubscribed: p.unsubscribed ?? false,
        unsubscribedAt: (p.unsubscribed ?? false) ? isoNow() : null,
        notes: `ورود از فایل ${fileName}`,
      };
    });
    importContacts(created);
    log({ area: 'contacts', action: 'ورود فایل مخاطب', detail: `${created.length} مخاطب از فایل ${fileName} وارد شد.` });
    notify(`${created.length.toLocaleString('fa-IR')} مخاطب به دفترچه محلی اضافه شد.`);
    setStage('upload');
    setRows([]);
    setHeaders([]);
    setFileName('');
    setSelected([]);
    navigate('/contacts');
  };

  const sampleCsv = () => downloadFile('yarmak-import-sample.csv', sampleContactsCsv(), 'text/csv');

  return (
    <div className="animate-fade">
      <Link to="/contacts" className="mb-3 inline-flex h-11 items-center gap-1.5 rounded-[14px] pl-2 pr-3 text-[14px] text-ink/75 hover:bg-forest/5">
        <ArrowRight size={17} /> مخاطبان
      </Link>

      <h1 className="text-[22px] font-bold leading-8 sm:text-[24px]">ورود مخاطب از فایل</h1>
      <p className="mt-1 text-[14px] leading-6 text-ink/65 sm:text-[15px]">
        فایل CSV یا Excel را انتخاب کنید. خواندن، اعتبارسنجی و ذخیره‌سازی فقط در همین مرورگر انجام می‌شود و فایل به هیچ سروری
        فرستاده نمی‌شود.
      </p>

      <div className="mt-4 flex items-center gap-1.5 text-[13px]">
        {(['upload', 'map', 'preview'] as Stage[]).map((s, i) => (
          <div key={s} className="flex flex-1 items-center gap-1.5">
            <span
              className={`grid h-6 w-6 place-items-center rounded-full text-[13px] font-medium ${
                stage === s ? 'bg-forest text-white' : ['upload', 'map', 'preview'].indexOf(stage) > i ? 'bg-success text-white' : 'bg-line text-muted'
              }`}
            >
              {i + 1}
            </span>
            <span className={stage === s ? 'font-medium text-ink' : 'text-muted'}>
              {i === 0 ? 'انتخاب فایل' : i === 1 ? 'نگاشت ستون‌ها' : 'پیش‌نمایش و ورود'}
            </span>
            {i < 2 && <span className="h-px flex-1 bg-line" />}
          </div>
        ))}
      </div>

      <Card className="mt-4 p-4 sm:p-5">
        {stage === 'upload' && (
          <div>
            <button
              onClick={() => fileRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-[15px] border-2 border-dashed border-line-strong bg-warm/50 px-4 py-9 transition hover:border-evergreen/50 hover:bg-warm"
            >
              <Upload size={24} className="text-evergreen" strokeWidth={1.6} />
              <span className="text-[14px] font-medium">انتخاب فایل CSV یا Excel</span>
              <span className="text-[13px] text-muted">فرمت‌های .csv، .xlsx و .xls پشتیبانی می‌شوند</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = '';
              }}
            />
            {error && <p className="mt-2 text-[14px] text-error">{error}</p>}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" icon={<FileSpreadsheet size={15} />} onClick={sampleCsv}>
                فایل نمونه CSV
              </Button>
              <Button variant="outline" size="sm" icon={<FileSpreadsheet size={15} />} onClick={() => void downloadSampleXlsx()}>
                فایل نمونه Excel
              </Button>
              <span className="text-[13px] text-muted">حداقل ستون لازم: شماره موبایل</span>
            </div>
            <div className="mt-4">
              <SimulationNotice>
                داده ورودی هرگز آپلود نمی‌شود. پیش از ورود، اعتبار شماره‌ها و رضایت مخاطبان بررسی می‌شود.
              </SimulationNotice>
            </div>
          </div>
        )}

        {stage === 'map' && (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-[15px] font-semibold">نگاشت ستون‌ها</p>
                <p className="text-[13px] text-muted">{fileName} • {rows.length.toLocaleString('fa-IR')} سطر</p>
              </div>
              <button className="text-[13px] text-muted" onClick={() => setStage('upload')}>تغییر فایل</button>
            </div>
            <div className="grid gap-x-3 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <Field key={f.key} label={f.label} required={f.required}>
                  <Select value={mapping[f.key] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value }))}>
                    <option value="">{f.required ? 'انتخاب کنید…' : 'بدون نگاشت'}</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </Select>
                </Field>
              ))}
            </div>
            {error && <p className="mb-2 text-[14px] text-error">{error}</p>}
            <Button onClick={goPreview} className="mt-1">ادامه به پیش‌نمایش</Button>
          </div>
        )}

        {stage === 'preview' && (
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge tone="success">{validRows.length.toLocaleString('fa-IR')} معتبر</Badge>
              <Badge tone="error">{preview.filter((p) => p.issue).length.toLocaleString('fa-IR')} دارای مشکل</Badge>
              <span className="mr-auto text-[13px] text-muted">{selected.length.toLocaleString('fa-IR')} انتخاب‌شده</span>
            </div>

            <div className="mb-3 grid gap-x-3 sm:grid-cols-2">
              <Field label="گروه مقصد" hint="اگر ستون گروه نگاشت شده باشد، اولویت با آن است.">
                <Select value={targetGroup} onChange={(e) => setTargetGroup(e.target.value)}>
                  <option value="">بدون گروه / از فایل</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="وضعیت رضایت این ورودی" hint="پیش‌فرض «بدون رضایت» است تا هیچ شماره‌ای ناخواسته واجد شرایط نشود.">
                <Select value={consent} onChange={(e) => setConsent(e.target.value as ConsentStatus)}>
                  <option value="pending">بدون رضایت ثبت‌شده</option>
                  <option value="granted">رضایت داده (تأییدشده)</option>
                  <option value="denied">رضایت نداده</option>
                </Select>
              </Field>
            </div>

            <Callout tone="warning" title="شماره‌های مشکل‌دار وارد نمی‌شوند">
              سطرهای با شماره نامعتبر یا تکراری به‌صورت خودکار غیرفعال هستند. می‌توانید آن‌ها را بررسی و اصلاح کنید.
            </Callout>

            <div className="mt-3 max-h-[42vh] overflow-y-auto rounded-[14px] border border-line-soft">
              {preview.length === 0 ? (
                <p className="p-4 text-center text-[14px] text-muted">سطری برای نمایش نیست.</p>
              ) : (
                preview.map((p) => {
                  const checked = selected.includes(p.index);
                  return (
                    <div key={p.index} className={`flex items-start gap-2.5 border-b border-line-soft px-3 py-2.5 last:border-0 ${checked ? '' : 'opacity-60'}`}>
                      <Checkbox
                        checked={checked}
                        onChange={(v) =>
                          setSelected((prev) => (v ? [...prev, p.index] : prev.filter((i) => i !== p.index)))
                        }
                        label={<span className="sr-only">انتخاب سطر</span>}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-medium">
                          {p.firstName} {p.lastName} {p.city && <span className="font-normal text-muted">• {p.city}</span>}
                        </p>
                        <p className="ltr mt-0.5 text-right text-[13px] text-muted">{p.normalized ?? p.phone ?? '—'}</p>
                        {(p.consent || p.unsubscribed != null) && (
                          <p className="mt-0.5 text-[12px] text-muted">
                            {p.consent ? CONSENT_LABELS[p.consent].label : 'رضایت از انتخاب شما'} •{' '}
                            {p.unsubscribed ? 'لغو عضویت: بله' : 'لغو عضویت: خیر'}
                          </p>
                        )}
                        {p.issue && (
                          <p className={`mt-1 text-[13px] ${p.duplicateInFile || p.duplicateInDb ? 'text-warning' : 'text-error'}`}>
                            {p.issue}
                          </p>
                        )}
                      </div>
                      {p.issue ? <X size={14} className="mt-1 text-error" /> : <Check size={14} className="mt-1 text-success" />}
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button onClick={doImport} disabled={selected.filter((i) => preview[i] && !preview[i].issue).length === 0}>
                ورود {selected.length.toLocaleString('fa-IR')} مخاطب
              </Button>
              <Button variant="outline" onClick={() => setSelected(validRows.map((r) => r.index))}>
                انتخاب همه معتبرها
              </Button>
              <Button variant="ghost" onClick={() => setStage('map')}>بازگشت</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
