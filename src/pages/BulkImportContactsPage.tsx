import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Users } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Button, Card, Field, Select, TextArea, useToast } from '../components/ui';
import { isoNow, normalizePhone, uid } from '../lib/format';
import type { Contact } from '../lib/types';

export default function BulkImportContactsPage() {
  const { contacts, groups, importContacts, log } = useApp();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [bulkText, setBulkText] = useState('');
  const [bulkGroup, setBulkGroup] = useState('');
  const [bulkConsent, setBulkConsent] = useState<'pending' | 'granted'>('pending');

  const preview = useMemo(() => {
    const existing = new Set(contacts.map((c) => normalizePhone(c.phone) ?? c.phone));
    const seen = new Set<string>();
    let duplicates = 0;
    let invalid = 0;
    const fresh: string[] = [];
    bulkText
      .split(/[\n,;]+/)
      .map((value) => value.trim())
      .filter(Boolean)
      .forEach((raw) => {
        const phone = normalizePhone(raw);
        if (!phone) {
          invalid += 1;
          return;
        }
        if (seen.has(phone) || existing.has(phone)) {
          duplicates += 1;
          return;
        }
        seen.add(phone);
        fresh.push(phone);
      });
    return { fresh, duplicates, invalid };
  }, [bulkText, contacts]);

  const doBulkImport = () => {
    const created: Contact[] = preview.fresh.map((phone) => ({
      id: uid('ct'),
      firstName: 'مخاطب',
      lastName: '',
      phone,
      city: '',
      business: '',
      groupId: bulkGroup || null,
      groupIds: bulkGroup ? [bulkGroup] : [],
      tags: [],
      favorite: false,
      customFields: [],
      createdAt: isoNow(),
      source: 'manual',
      consent: bulkConsent,
      consentDate: bulkConsent === 'granted' ? isoNow() : null,
      unsubscribed: false,
      unsubscribedAt: null,
      notes: 'ورود گروهی',
    }));
    if (created.length === 0) {
      notify('شماره معتبر جدیدی پیدا نشد.', 'info');
      return;
    }
    importContacts(created);
    log({ area: 'contacts', action: 'ورود گروهی مخاطب', detail: `${created.length} مخاطب به‌صورت گروهی وارد شد.` });
    notify(`${created.length.toLocaleString('fa-IR')} مخاطب اضافه شد.`);
    navigate('/contacts');
  };

  return (
    <div className="animate-fade">
      <Link
        to="/contacts"
        className="mb-3 inline-flex h-11 items-center gap-1.5 rounded-[14px] pl-2 pr-3 text-[14px] text-ink/75 hover:bg-forest/5"
      >
        <ArrowRight size={17} /> مخاطبان
      </Link>

      <div className="mb-4">
        <div className="flex items-center gap-2">
          <span className="grid h-10 w-10 place-items-center rounded-[12px] bg-evergreen-soft text-evergreen">
            <Users size={20} />
          </span>
          <div>
            <h1 className="text-[20px] font-bold">ورود گروهی مخاطب</h1>
            <p className="mt-0.5 text-[14px] leading-6 text-muted">
              افزودن گروهی شماره‌ها جدا از «ورود فایل» پایه است و برای فهرست‌های بزرگ و کارهای کمپین استفاده می‌شود.
            </p>
          </div>
        </div>
      </div>

      <Card className="p-4 sm:p-5">
        <div className="space-y-3">
          <Field label="شماره‌ها" hint="هر شماره در یک خط یا با کاما. شماره‌های تکراری و نامعتبر نادیده گرفته می‌شوند.">
            <TextArea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              rows={8}
              placeholder={'09120000101\n09120000102'}
              className="ltr text-left"
            />
          </Field>
          <Field label="گروه (اختیاری)">
            <Select value={bulkGroup} onChange={(e) => setBulkGroup(e.target.value)}>
              <option value="">بدون گروه</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="وضعیت رضایت">
            <Select value={bulkConsent} onChange={(e) => setBulkConsent(e.target.value as 'pending' | 'granted')}>
              <option value="pending">بدون رضایت ثبت‌شده</option>
              <option value="granted">رضایت داده</option>
            </Select>
          </Field>
        </div>

        {bulkText.trim().length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 text-[13px]">
            <span className="rounded-full bg-evergreen-soft px-3 py-1 text-evergreen-strong">
              {preview.fresh.length.toLocaleString('fa-IR')} شماره جدید
            </span>
            {preview.duplicates > 0 && (
              <span className="rounded-full bg-warning/10 px-3 py-1 text-warning">
                {preview.duplicates.toLocaleString('fa-IR')} تکراری
              </span>
            )}
            {preview.invalid > 0 && (
              <span className="rounded-full bg-error/[0.07] px-3 py-1 text-error">
                {preview.invalid.toLocaleString('fa-IR')} نامعتبر
              </span>
            )}
          </div>
        )}

        <div className="mt-4 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => navigate('/contacts')}>
            انصراف
          </Button>
          <Button className="flex-1" onClick={doBulkImport} disabled={preview.fresh.length === 0}>
            افزودن {preview.fresh.length > 0 ? preview.fresh.length.toLocaleString('fa-IR') : ''} مخاطب
          </Button>
        </div>
      </Card>
    </div>
  );
}
