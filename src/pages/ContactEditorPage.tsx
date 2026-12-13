import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Trash2 } from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  Field,
  Input,
  Select,
  Switch,
  TextArea,
  useToast,
} from '../components/ui';
import { CONSENT_LABELS, SOURCE_LABELS } from '../components/status';
import { formatJalali, isoNow, isValidMobile, normalizePhone, uid } from '../lib/format';
import type { Contact, ConsentStatus } from '../lib/types';

const empty: Contact = {
  id: '',
  firstName: '',
  lastName: '',
  phone: '',
  city: '',
  business: '',
  groupId: null,
  createdAt: '',
  source: 'manual',
  consent: 'pending',
  consentDate: null,
  unsubscribed: false,
  unsubscribedAt: null,
  notes: '',
};

export default function ContactEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { contacts, groups, saveContact, deleteContacts, log } = useApp();
  const { notify } = useToast();
  const existing = contacts.find((c) => c.id === id);
  const [form, setForm] = useState<Contact>(existing ?? { ...empty, createdAt: isoNow() });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  const duplicate = useMemo(() => {
    const normalized = normalizePhone(form.phone);
    if (!normalized) return undefined;
    return contacts.find((c) => c.id !== form.id && normalizePhone(c.phone) === normalized);
  }, [contacts, form.phone, form.id]);

  const update = (patch: Partial<Contact>) => setForm((f) => ({ ...f, ...patch }));

  const save = () => {
    const next: Record<string, string> = {};
    if (!form.firstName.trim()) next.firstName = 'نام را وارد کنید.';
    if (!form.phone.trim()) next.phone = 'شماره موبایل لازم است.';
    else if (!isValidMobile(form.phone)) next.phone = 'شماره معتبر نیست. قالب: 09xxxxxxxxx';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const contact: Contact = {
      ...form,
      id: form.id || uid('ct'),
      phone: normalizePhone(form.phone)!,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      createdAt: form.createdAt || isoNow(),
      consentDate: form.consent === 'granted' ? form.consentDate ?? isoNow() : null,
      unsubscribedAt: form.unsubscribed ? form.unsubscribedAt ?? isoNow() : null,
    };
    saveContact(contact);
    log({
      area: 'contacts',
      action: existing ? 'ویرایش مخاطب' : 'افزودن مخاطب',
      detail: `${contact.firstName} ${contact.lastName} (${contact.phone}) ثبت شد.`,
    });
    notify(existing ? 'تغییرات مخاطب ذخیره شد.' : 'مخاطب جدید ذخیره شد.');
    navigate('/contacts');
  };

  return (
    <div className="animate-fade">
      <Link to="/contacts" className="mb-3 inline-flex h-11 items-center gap-1.5 rounded-[12px] pl-2 pr-3 text-[12.5px] text-ink/75 hover:bg-forest/5">
        <ArrowRight size={17} /> مخاطبان
      </Link>

      <Card className="p-4 sm:p-5">
        <h1 className="text-[17px] font-bold">{existing ? 'ویرایش مخاطب' : 'افزودن مخاطب'}</h1>
        <p className="mt-1 text-[12px] text-muted">
          {existing ? 'اطلاعات این مخاطب در حافظه محلی به‌روزرسانی می‌شود.' : 'اطلاعات فقط روی این دستگاه ذخیره می‌شود.'}
        </p>

        {duplicate && (
          <div className="mt-3">
            <Callout tone="warning" title="شماره تکراری">
              این شماره برای «{duplicate.firstName} {duplicate.lastName}» ثبت شده است. برای جلوگیری از ارسال دوباره، پرونده
              تکراری نسازید.
            </Callout>
          </div>
        )}

        <div className="mt-4 grid gap-x-3 sm:grid-cols-2">
          <Field label="نام" required error={errors.firstName}>
            <Input value={form.firstName} onChange={(e) => update({ firstName: e.target.value })} placeholder="نام" />
          </Field>
          <Field label="نام خانوادگی">
            <Input value={form.lastName} onChange={(e) => update({ lastName: e.target.value })} placeholder="نام خانوادگی" />
          </Field>
          <Field label="شماره موبایل" required error={errors.phone} hint="فقط قالب موبایل ایران پذیرفته می‌شود.">
            <Input
              value={form.phone}
              onChange={(e) => update({ phone: e.target.value })}
              placeholder="09xxxxxxxxx"
              className="ltr text-left"
              inputMode="tel"
              invalid={Boolean(errors.phone)}
            />
          </Field>
          <Field label="شهر">
            <Input value={form.city} onChange={(e) => update({ city: e.target.value })} placeholder="شهر" />
          </Field>
          <Field label="کسب‌وکار / حوزه فعالیت">
            <Input value={form.business} onChange={(e) => update({ business: e.target.value })} placeholder="مثلاً فروشگاه پوشاک" />
          </Field>
          <Field label="گروه مخاطب">
            <Select value={form.groupId ?? ''} onChange={(e) => update({ groupId: e.target.value || null })}>
              <option value="">بدون گروه</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="mt-1 rounded-[13px] border border-[#EDE9DC] bg-warm/50 p-3.5">
          <p className="mb-2 text-[12.5px] font-semibold">رضایت و لغو عضویت</p>
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="وضعیت رضایت تبلیغاتی" hint="بدون رضایت معتبر، مخاطب در کمپین تبلیغاتی انتخاب نمی‌شود.">
              <Select value={form.consent} onChange={(e) => update({ consent: e.target.value as ConsentStatus })}>
                <option value="granted">رضایت داده</option>
                <option value="pending">بدون رضایت ثبت‌شده</option>
                <option value="denied">رضایت نداده</option>
              </Select>
            </Field>
            <Field label="تاریخ رضایت" hint={form.consentDate ? formatJalali(form.consentDate) : 'ثبت نشده'}>
              <div className="flex h-12 items-center rounded-field border border-[#DDD8C9] bg-card px-3">
                <Badge tone={CONSENT_LABELS[form.consent].tone}>{CONSENT_LABELS[form.consent].label}</Badge>
                <button
                  className="mr-auto text-[11px] text-evergreen"
                  onClick={() => update({ consentDate: isoNow() })}
                  type="button"
                >
                  ثبت تاریخ امروز
                </button>
              </div>
            </Field>
          </div>

          <div className="mt-1 border-t border-[#EAE6D9] pt-2">
            <Switch
              checked={form.unsubscribed}
              onChange={(v) => update({ unsubscribed: v, unsubscribedAt: v ? isoNow() : null })}
              label="در فهرست عدم ارسال (لغو عضویت)"
              description="مخاطب لغو عضویت‌شده در هیچ کمپینی قابل انتخاب نیست."
            />
            {form.unsubscribed && form.unsubscribedAt && (
              <p className="mt-1 text-[11px] text-muted">تاریخ لغو عضویت: {formatJalali(form.unsubscribedAt)}</p>
            )}
          </div>
        </div>

        <div className="mt-4">
          <Field label="یادداشت داخلی" hint="یادداشت فقط روی دستگاه شما می‌ماند.">
            <TextArea value={form.notes} onChange={(e) => update({ notes: e.target.value })} rows={3} placeholder="یادداشت اختیاری…" />
          </Field>
        </div>

        {existing && (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <Badge tone="neutral">منبع: {SOURCE_LABELS[existing.source]}</Badge>
            <span>تاریخ ثبت: {formatJalali(existing.createdAt)}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={save}>{existing ? 'ذخیره تغییرات' : 'ذخیره مخاطب'}</Button>
          <Button variant="outline" onClick={() => navigate('/contacts')}>انصراف</Button>
          {existing && (
            <Button variant="ghost" className="mr-auto !text-error" icon={<Trash2 size={15} />} onClick={() => setConfirmDelete(true)}>
              حذف
            </Button>
          )}
        </div>
      </Card>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          deleteContacts([form.id]);
          notify('مخاطب حذف شد.');
          navigate('/contacts');
        }}
        title="حذف مخاطب"
        description="این مخاطب از دفترچه محلی حذف می‌شود. این عمل قابل بازگشت نیست."
        confirmLabel="حذف کن"
      />
    </div>
  );
}
