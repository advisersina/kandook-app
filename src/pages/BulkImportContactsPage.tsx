import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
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

  const doBulkImport = () => {
    const existing = new Set(contacts.map((c) => normalizePhone(c.phone) ?? c.phone));
    const seen = new Set<string>();
    const phones = bulkText
      .split(/[\n,;]+/)
      .map((value) => normalizePhone(value.trim()))
      .filter((phone): phone is string => Boolean(phone))
      .filter((phone) => {
        if (seen.has(phone) || existing.has(phone)) return false;
        seen.add(phone);
        return true;
      });
    const created: Contact[] = phones.map((phone) => ({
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

      <h1 className="text-[22px] font-bold leading-8 sm:text-[24px]">ورود گروهی مخاطب</h1>
      <p className="mt-1 text-[14px] leading-6 text-ink/65 sm:text-[15px]">
        برای فهرست شماره‌های بزرگ. برای فایل CSV یا Excel از «ورود فایل» در صفحه مخاطبان استفاده کنید.
      </p>

      <Card className="mt-4 p-4 sm:p-5">
        <div className="space-y-3">
          <Field label="شماره‌ها" hint="هر شماره در یک خط یا با کاما. شماره‌های تکراری و نامعتبر نادیده گرفته می‌شوند.">
            <TextArea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              rows={6}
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

        <Button className="mt-4 w-full" onClick={doBulkImport} disabled={!bulkText.trim()}>
          افزودن مخاطبان
        </Button>
      </Card>
    </div>
  );
}
