import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, MessageSquareText, Plus, Star, Trash2 } from 'lucide-react';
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
import { formatJalali, formatPhone, isoNow, isValidMobile, normalizePhone, uid } from '../lib/format';
import { contactGroupIds } from '../lib/inboxClassifier';
import type { Contact, ConsentStatus } from '../lib/types';

const empty: Contact = {
  id: '',
  firstName: '',
  lastName: '',
  phone: '',
  city: '',
  business: '',
  groupId: null,
  groupIds: [],
  tags: [],
  favorite: false,
  customFields: [],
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
  const { contacts, groups, conversations, saveContact, deleteContacts, log } = useApp();
  const { notify } = useToast();
  const existing = contacts.find((c) => c.id === id);
  const [form, setForm] = useState<Contact>(() => {
    if (!existing) return { ...empty, createdAt: isoNow() };
    return {
      ...empty,
      ...existing,
      groupIds: contactGroupIds(existing),
      tags: existing.tags ?? [],
      favorite: Boolean(existing.favorite),
      customFields: existing.customFields ?? [],
    };
  });
  const [tagsText, setTagsText] = useState((existing?.tags ?? []).join('، '));
  const [newField, setNewField] = useState({ label: '', value: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  const duplicate = useMemo(() => {
    const normalized = normalizePhone(form.phone);
    if (!normalized) return undefined;
    return contacts.find((c) => c.id !== form.id && normalizePhone(c.phone) === normalized);
  }, [contacts, form.phone, form.id]);

  const history = useMemo(() => {
    const phone = normalizePhone(form.phone);
    if (!phone) return [];
    return conversations
      .filter((c) => normalizePhone(c.phone) === phone)
      .flatMap((c) => c.messages.map((m) => ({ ...m, conversationId: c.id })))
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 8);
  }, [conversations, form.phone]);

  const update = (patch: Partial<Contact>) => setForm((f) => ({ ...f, ...patch }));

  const toggleGroup = (groupId: string) => {
    const current = form.groupIds ?? [];
    const next = current.includes(groupId) ? current.filter((g) => g !== groupId) : [...current, groupId];
    update({ groupIds: next, groupId: next[0] ?? null });
  };

  const save = async () => {
    const next: Record<string, string> = {};
    if (!form.firstName.trim()) next.firstName = 'نام را وارد کنید.';
    if (!form.phone.trim()) next.phone = 'شماره موبایل لازم است.';
    else if (!isValidMobile(form.phone)) next.phone = 'شماره معتبر نیست. قالب: 09xxxxxxxxx';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const groupIds = [...new Set([...(form.groupId ? [form.groupId] : []), ...(form.groupIds ?? [])])];
    const tags = [...new Set(tagsText.split(/[،,]+/).map((t) => t.trim()).filter(Boolean))];
    const contact: Contact = {
      ...form,
      id: form.id || uid('ct'),
      phone: normalizePhone(form.phone)!,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      groupId: groupIds[0] ?? null,
      groupIds,
      tags,
      favorite: Boolean(form.favorite),
      customFields: (form.customFields ?? []).filter((f) => f.label.trim() && f.value.trim()),
      createdAt: form.createdAt || isoNow(),
      consentDate: form.consent === 'granted' ? form.consentDate ?? isoNow() : null,
      unsubscribedAt: form.unsubscribed ? form.unsubscribedAt ?? isoNow() : null,
    };
    const saved = await saveContact(contact);
    if (!saved.ok) {
      notify(saved.error ?? 'ذخیره مخاطب ناموفق بود.', 'error');
      return;
    }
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
      <Link to="/contacts" className="mb-3 inline-flex h-11 items-center gap-1.5 rounded-[14px] pl-2 pr-3 text-[14px] text-ink/75 hover:bg-forest/5">
        <ArrowRight size={17} /> مخاطبان
      </Link>

      <Card className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-bold leading-8 sm:text-[22px]">{existing ? 'ویرایش مخاطب' : 'افزودن مخاطب'}</h1>
            <p className="mt-1 text-[14px] leading-6 text-ink/80 sm:text-[16px]">
              {existing ? 'پرونده مخاطب فقط در حافظه محلی این دستگاه به‌روزرسانی می‌شود.' : 'اطلاعات فقط روی این دستگاه ذخیره می‌شود.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => update({ favorite: !form.favorite })}
            aria-label="مخاطب موردعلاقه"
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] border transition ${
              form.favorite ? 'border-warning bg-warning/15 text-warning' : 'border-line text-muted hover:border-evergreen/40'
            }`}
          >
            <Star size={19} className={form.favorite ? 'fill-warning' : ''} />
          </button>
        </div>

        {duplicate && (
          <div className="mt-3">
            <Callout tone="warning" title="شماره تکراری">
              این شماره برای «{duplicate.firstName} {duplicate.lastName}» ثبت شده است. یارمک پرونده‌ها را خودکار ادغام نمی‌کند؛ برای جلوگیری از ارسال دوباره، پرونده تکراری نسازید. برای ادغام دستی، از دکمه «ادغام دستی تکراری‌ها» در صفحه مخاطبان استفاده کنید.
              <Link to={`/contacts/${duplicate.id}`} className="mr-1 font-medium text-evergreen underline">مشاهده پرونده موجود</Link>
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
          <Field label="برچسب‌ها" hint="چند برچسب را با کاما جدا کنید: VIP، تهران، پیگیری">
            <Input value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="VIP، تهران" />
          </Field>
        </div>

        <div className="mb-4">
          <p className="label">گروه‌های مخاطب</p>
          <p className="hint mb-2">یک مخاطب می‌تواند در چند گروه باشد.</p>
          <div className="flex flex-wrap gap-1.5">
            {groups.map((g) => {
              const active = (form.groupIds ?? []).includes(g.id);
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => toggleGroup(g.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[14px] transition ${
                    active ? 'border-forest bg-forest text-white' : 'border-line bg-card text-ink/75 hover:border-evergreen/40'
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: active ? '#EAD28A' : g.color }} />
                  {g.name}
                </button>
              );
            })}
            {groups.length === 0 && <span className="text-[14px] text-muted">هنوز گروهی نساخته‌اید. از صفحه مخاطبان گروه بسازید.</span>}
          </div>
        </div>

        <div className="mb-4 rounded-[14px] border border-line bg-warm/50 p-3.5">
          <p className="mb-2 text-[14px] font-semibold">اطلاعات تکمیلی</p>
          {(form.customFields ?? []).length > 0 && (
            <div className="mb-2 space-y-1.5">
              {(form.customFields ?? []).map((field, index) => (
                <div key={`${field.label}-${index}`} className="flex items-center gap-2 rounded-[12px] border border-line bg-card px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] text-muted">{field.label}</p>
                    <p className="truncate text-[14px]">{field.value}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="حذف فیلد"
                    onClick={() => update({ customFields: (form.customFields ?? []).filter((_, i) => i !== index) })}
                    className="text-muted hover:text-error"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
            <Input value={newField.label} onChange={(e) => setNewField((s) => ({ ...s, label: e.target.value }))} placeholder="عنوان فیلد" className="!text-[14px]" />
            <Input value={newField.value} onChange={(e) => setNewField((s) => ({ ...s, value: e.target.value }))} placeholder="مقدار" className="!text-[14px]" />
            <Button
              size="sm"
              variant="outline"
              icon={<Plus size={14} />}
              disabled={!newField.label.trim() || !newField.value.trim()}
              onClick={() => {
                update({ customFields: [...(form.customFields ?? []), { label: newField.label.trim(), value: newField.value.trim() }] });
                setNewField({ label: '', value: '' });
              }}
            >
              افزودن
            </Button>
          </div>
        </div>

        <div className="mb-4 rounded-[14px] border border-line bg-warm/50 p-3.5">
          <p className="mb-2 text-[14px] font-semibold">رضایت و لغو عضویت</p>
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="وضعیت رضایت تبلیغاتی" hint="بدون رضایت معتبر، مخاطب در کمپین تبلیغاتی انتخاب نمی‌شود.">
              <Select value={form.consent} onChange={(e) => update({ consent: e.target.value as ConsentStatus })}>
                <option value="granted">رضایت داده</option>
                <option value="pending">بدون رضایت ثبت‌شده</option>
                <option value="denied">رضایت نداده</option>
              </Select>
            </Field>
            <Field label="تاریخ رضایت" hint={form.consentDate ? formatJalali(form.consentDate) : 'ثبت نشده'}>
              <div className="flex h-12 items-center rounded-field border border-line bg-card px-3">
                <Badge tone={CONSENT_LABELS[form.consent].tone}>{CONSENT_LABELS[form.consent].label}</Badge>
                <button
                  className="mr-auto text-[14px] text-evergreen"
                  onClick={() => update({ consentDate: isoNow() })}
                  type="button"
                >
                  ثبت تاریخ امروز
                </button>
              </div>
            </Field>
          </div>

          <div className="mt-1 border-t border-line pt-2">
            <Switch
              checked={form.unsubscribed}
              onChange={(v) => update({ unsubscribed: v, unsubscribedAt: v ? isoNow() : null })}
              label="در فهرست عدم ارسال (لغو عضویت)"
              description="مخاطب در فهرست سراسری عدم ارسال قرار می‌گیرد و در هیچ کمپینی قابل انتخاب نیست."
            />
            {form.unsubscribed && form.unsubscribedAt && (
              <p className="mt-1 text-[14px] text-muted">تاریخ لغو عضویت: {formatJalali(form.unsubscribedAt)}</p>
            )}
          </div>

          <div className="mt-2 border-t border-line pt-2">
            <Switch
              checked={Boolean(form.occasionAutoOptOut)}
              onChange={(v) => update({ occasionAutoOptOut: v })}
              label="عدم ارسال خودکار مناسبت‌ها به این مخاطب"
              description="تبریک تولد و یادآوری سررسید خودکار برای این مخاطب ارسال نمی‌شود؛ ارسال دستی همچنان ممکن است."
            />
          </div>
        </div>

        <div className="mt-4">
          <Field label="یادداشت داخلی" hint="یادداشت فقط روی دستگاه شما می‌ماند.">
            <TextArea value={form.notes} onChange={(e) => update({ notes: e.target.value })} rows={3} placeholder="یادداشت اختیاری…" />
          </Field>
        </div>

        {existing && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[14px] text-muted">
            <Badge tone="neutral">منبع: {SOURCE_LABELS[existing.source]}</Badge>
            <span>تاریخ ثبت: {formatJalali(existing.createdAt)}</span>
            <span className="ltr">{formatPhone(existing.phone)}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void save()}>{existing ? 'ذخیره تغییرات' : 'ذخیره مخاطب'}</Button>
          <Button variant="outline" onClick={() => navigate('/contacts')}>انصراف</Button>
          {existing && (
            <Button variant="ghost" className="mr-auto !text-error" icon={<Trash2 size={15} />} onClick={() => setConfirmDelete(true)}>
              حذف
            </Button>
          )}
        </div>
      </Card>

      {existing && (
        <Card className="mt-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[14px] font-semibold">
              <MessageSquareText size={15} className="text-evergreen" /> تاریخچه پیامک این مخاطب
            </p>
            <Badge tone="neutral">{history.length.toLocaleString('fa-IR')} پیام</Badge>
          </div>
          {history.length === 0 ? (
            <p className="mt-2 text-[14px] leading-6 text-muted">پیامی با این شماره در صندوق محلی ثبت نشده است.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {history.map((m) => (
                <li key={`${m.conversationId}-${m.id}`} className="rounded-[13px] border border-line bg-warm/40 px-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-[12px] text-muted">
                    <span>{m.direction === 'in' ? 'دریافتی' : 'ارسالی'} • {m.status === 'delivered' ? 'تحویل تأییدشده' : m.status === 'failed' ? 'ناموفق' : m.status === 'received' ? 'دریافت‌شده' : 'در حال ارسال'}</span>
                    <span className="ltr">{formatJalali(m.at, true)}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[14px] leading-6 text-ink/80">{m.body}</p>
                  <Link to={`/inbox/${m.conversationId}`} className="mt-1 inline-block text-[14px] text-evergreen hover:underline">مشاهده گفتگو</Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          const result = await deleteContacts([form.id]);
          if (!result.ok) {
            notify(result.error ?? 'حذف مخاطب ناموفق بود.', 'error');
            return;
          }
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
