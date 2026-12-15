import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  FileSpreadsheet,
  FolderPlus,
  Star,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  TextArea,
  SearchInput,
  Select,
  useToast,
} from '../components/ui';
import { CONSENT_LABELS, SOURCE_LABELS } from '../components/status';
import { downloadFile, formatJalali, formatPhone, isoNow, normalizePhone, uid } from '../lib/format';
import { contactsCsv, downloadContactsXlsx } from '../lib/contactFiles';
import { contactGroupIds } from '../lib/inboxClassifier';
import type { Contact, ContactGroup } from '../lib/types';

export default function ContactsPage() {
  const { contacts, groups, deleteContacts, saveGroup, deleteGroup, importContacts, log } = useApp();
  const { notify } = useToast();
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [consentFilter, setConsentFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [sort, setSort] = useState('newest');
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [groupModal, setGroupModal] = useState(false);
  const [newGroup, setNewGroup] = useState({ name: '', description: '' });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkGroup, setBulkGroup] = useState('');
  const [bulkConsent, setBulkConsent] = useState<'pending' | 'granted'>('pending');

  const duplicateIds = useMemo(() => {
    const map = new Map<string, string[]>();
    contacts.forEach((c) => {
      const key = normalizePhone(c.phone) ?? c.phone;
      map.set(key, [...(map.get(key) ?? []), c.id]);
    });
    return new Set([...map.values()].filter((ids) => ids.length > 1).flat());
  }, [contacts]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = contacts.filter((c) => {
      if (groupFilter !== 'all' && !contactGroupIds(c).includes(groupFilter)) return false;
      if (tagFilter !== 'all' && !(c.tags ?? []).includes(tagFilter)) return false;
      if (favoriteOnly && !c.favorite) return false;
      if (consentFilter === 'granted' && c.consent !== 'granted') return false;
      if (consentFilter === 'pending' && c.consent !== 'pending') return false;
      if (consentFilter === 'unsub' && !c.unsubscribed) return false;
      if (duplicatesOnly && !duplicateIds.has(c.id)) return false;
      if (!q) return true;
      return `${c.firstName} ${c.lastName} ${c.phone} ${c.city} ${c.business} ${(c.tags ?? []).join(' ')}`.toLowerCase().includes(q);
    });
    out = [...out].sort((a, b) => {
      if (sort === 'newest') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (sort === 'oldest') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'fa');
    });
    return out;
  }, [contacts, query, groupFilter, tagFilter, favoriteOnly, consentFilter, duplicatesOnly, sort, duplicateIds]);

  const allTags = useMemo(() => [...new Set(contacts.flatMap((c) => c.tags ?? []))].sort((a, b) => a.localeCompare(b, 'fa')), [contacts]);

  const eligible = contacts.filter((c) => c.consent === 'granted' && !c.unsubscribed).length;
  const unsub = contacts.filter((c) => c.unsubscribed).length;

  const exportTargets = () => (selected.length > 0 ? list.filter((c) => selected.includes(c.id)) : list);

  const exportCsv = () => {
    const rows = exportTargets();
    downloadFile(`makdan-contacts-${Date.now()}.csv`, contactsCsv(rows, groups), 'text/csv');
    notify(`${rows.length.toLocaleString('fa-IR')} مخاطب به فایل CSV خروجی منتقل شد.`);
  };

  const exportXlsx = async () => {
    const rows = exportTargets();
    await downloadContactsXlsx(rows, groups, `makdan-contacts-${Date.now()}.xlsx`);
    notify(`${rows.length.toLocaleString('fa-IR')} مخاطب به فایل Excel خروجی منتقل شد.`);
  };

  const exportJson = () => {
    const data = selected.length > 0 ? contacts.filter((c) => selected.includes(c.id)) : contacts;
    downloadFile(`makdan-contacts-${Date.now()}.json`, JSON.stringify({ app: 'MAKDAN', kind: 'contacts', exportedAt: isoNow(), contacts: data }, null, 2));
    notify('فایل JSON روی دستگاه ذخیره شد.');
  };

  const doBulkImport = () => {
    const lines = bulkText.split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean);
    const seen = new Set<string>();
    const created: Contact[] = [];
    lines.forEach((raw) => {
      const phone = normalizePhone(raw);
      if (!phone) return;
      if (seen.has(phone)) return;
      seen.add(phone);
      if (contacts.some((c) => (normalizePhone(c.phone) ?? c.phone) === phone)) return;
      created.push({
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
      });
    });
    if (created.length === 0) {
      notify('شماره معتبر جدیدی پیدا نشد.', 'info');
      return;
    }
    importContacts(created);
    log({ area: 'contacts', action: 'ورود گروهی مخاطب', detail: `${created.length} مخاطب به‌صورت گروهی وارد شد.` });
    notify(`${created.length.toLocaleString('fa-IR')} مخاطب اضافه شد.`);
    setBulkText('');
    setBulkOpen(false);
  };

  return (
    <div className="animate-fade">
      <PageHeader
        title="مخاطبان"
        subtitle={`${contacts.length.toLocaleString('fa-IR')} مخاطب • ${eligible.toLocaleString('fa-IR')} واجد شرایط کمپین`}
        actions={
          <>
            <Link to="/contacts/import" className="hidden sm:block">
              <Button variant="outline" size="sm" icon={<FileSpreadsheet size={15} />}>ورود فایل</Button>
            </Link>
            <Button variant="outline" size="sm" onClick={() => setBulkOpen(true)}>ورود گروهی</Button>
            <Link to="/contacts/new">
              <Button size="sm" icon={<UserPlus size={15} />}>مخاطب جدید</Button>
            </Link>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-2.5">
        <StatBox label="کل مخاطبان" value={contacts.length} />
        <StatBox label="واجد شرایط" value={eligible} tone="success" />
        <StatBox label="لغو عضویت" value={unsub} tone="warning" />
      </div>

      <Card className="mb-4 p-3">
        <SearchInput value={query} onChange={setQuery} placeholder="جستجوی نام، شماره، شهر یا کسب‌وکار…" />
        <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="!h-10 !text-[12px]" aria-label="گروه">
            <option value="all">همه گروه‌ها</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </Select>
          <Select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="!h-10 !text-[12px]" aria-label="برچسب">
            <option value="all">همه برچسب‌ها</option>
            {allTags.map((tag) => (
              <option key={tag} value={tag}>{tag}</option>
            ))}
          </Select>
          <Select value={consentFilter} onChange={(e) => setConsentFilter(e.target.value)} className="!h-10 !text-[12px]" aria-label="رضایت">
            <option value="all">همه وضعیت‌ها</option>
            <option value="granted">رضایت داده</option>
            <option value="pending">بدون رضایت</option>
            <option value="unsub">لغو عضویت</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} className="!h-10 !text-[12px]" aria-label="مرتب‌سازی">
            <option value="newest">جدیدترین</option>
            <option value="oldest">قدیمی‌ترین</option>
            <option value="name">الفبایی</option>
          </Select>
          <button
            onClick={() => setGroupModal(true)}
            className="flex h-10 items-center justify-center gap-1.5 rounded-field border border-[#DDD8C9] bg-card text-[12px] text-evergreen hover:border-evergreen/40"
          >
            <FolderPlus size={14} /> گروه‌ها
          </button>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setFavoriteOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] transition ${
              favoriteOnly ? 'border-gold bg-gold/15 text-[#7A5A11]' : 'border-line text-ink/70 hover:border-evergreen/40'
            }`}
          >
            <Star size={12} className={favoriteOnly ? 'fill-gold text-gold' : ''} /> موردعلاقه‌ها
          </button>
          <button
            onClick={() => setDuplicatesOnly((v) => !v)}
            className={`rounded-full border px-3 py-1 text-[11px] transition ${
              duplicatesOnly ? 'border-warning bg-warning/10 text-warning' : 'border-[#E4E0D2] text-ink/70 hover:border-evergreen/40'
            }`}
          >
            فقط شماره‌های تکراری ({duplicateIds.size.toLocaleString('fa-IR')})
          </button>
          {(query || groupFilter !== 'all' || tagFilter !== 'all' || favoriteOnly || consentFilter !== 'all' || duplicatesOnly) && (
            <button
              onClick={() => {
                setQuery('');
                setGroupFilter('all');
                setTagFilter('all');
                setFavoriteOnly(false);
                setConsentFilter('all');
                setDuplicatesOnly(false);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-[#E4E0D2] px-2.5 py-1 text-[11px] text-muted"
            >
              <X size={12} /> پاک کردن فیلترها
            </button>
          )}
          <span className="mr-auto text-[11px] text-muted">{list.length.toLocaleString('fa-IR')} نتیجه</span>
        </div>
      </Card>

      <div className="mb-2 flex items-center justify-between gap-2">
        <Checkbox
          checked={list.length > 0 && selected.length === list.length}
          onChange={(v) => setSelected(v ? list.map((c) => c.id) : [])}
          label="انتخاب همه نتایج"
        />
        <div className="flex items-center gap-1">
          <button onClick={exportCsv} className="flex items-center gap-1 rounded-[9px] px-2 py-1 text-[11px] text-evergreen hover:bg-forest/5">
            <Download size={13} /> CSV
          </button>
          <button onClick={() => void exportXlsx()} className="flex items-center gap-1 rounded-[9px] px-2 py-1 text-[11px] text-evergreen hover:bg-forest/5">
            <Download size={13} /> Excel
          </button>
          <button onClick={exportJson} className="flex items-center gap-1 rounded-[9px] px-2 py-1 text-[11px] text-evergreen hover:bg-forest/5">
            <Download size={13} /> JSON
          </button>
        </div>
      </div>

      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users size={22} />}
            title="مخاطبی با این شرایط نیست"
            description="فیلترها را تغییر دهید یا مخاطب تازه اضافه کنید."
            action={
              <Link to="/contacts/new">
                <Button size="sm" icon={<UserPlus size={15} />}>افزودن مخاطب</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <Card className="divide-y divide-[#F0EDE1] overflow-hidden">
          {list.map((c) => (
            <ContactRow
              key={c.id}
              contact={c}
              contactGroups={groups.filter((g) => contactGroupIds(c).includes(g.id))}
              duplicate={duplicateIds.has(c.id)}
              checked={selected.includes(c.id)}
              onCheck={(v) => setSelected((prev) => (v ? [...prev, c.id] : prev.filter((id) => id !== c.id)))}
            />
          ))}
        </Card>
      )}

      {/* bulk bar */}
      {selected.length > 0 && (
        <div className="fixed inset-x-3 bottom-[74px] z-40 mx-auto flex max-w-lg items-center gap-2 rounded-[14px] border border-forest/20 bg-night px-3 py-2.5 text-white shadow-lg lg:bottom-6 lg:left-6 lg:right-auto">
          <span className="ltr rounded-full bg-white/15 px-2 py-0.5 text-[11px]">{selected.length.toLocaleString('fa-IR')}</span>
          <span className="text-[12px]">مخاطب انتخاب شد</span>
          <div className="mr-auto flex items-center gap-1">
            <button onClick={exportCsv} className="rounded-[9px] px-2 py-1 text-[11px] text-softgold hover:bg-white/10">خروجی CSV</button>
            <button
              onClick={() => {
                setSelected([]);
                notify('انتخاب پاک شد.', 'info');
              }}
              className="rounded-[9px] px-2 py-1 text-[11px] text-white/70 hover:bg-white/10"
            >
              لغو
            </button>
            <IconButton label="حذف انتخاب‌شده‌ها" className="!h-8 !w-8" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={15} className="text-white" />
            </IconButton>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          deleteContacts(selected);
          notify(`${selected.length.toLocaleString('fa-IR')} مخاطب حذف شد.`);
          setSelected([]);
        }}
        title="حذف مخاطبان"
        description={`${selected.length.toLocaleString('fa-IR')} مخاطب از دفترچه محلی حذف می‌شود. این عمل قابل بازگشت نیست.`}
        confirmLabel="حذف کن"
      />

      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="ورود گروهی مخاطب"
        footer={
          <Button className="w-full" onClick={doBulkImport} disabled={!bulkText.trim()}>
            ورود گروهی
          </Button>
        }
      >
        <div className="space-y-3">
          <Field label="شماره‌ها" hint="هر شماره در یک خط یا با کاما.">
            <TextArea value={bulkText} onChange={(e) => setBulkText(e.target.value)} rows={6} placeholder={'09120000101\n09120000102'} className="ltr text-left" />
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
      </Modal>

      <Modal
        open={groupModal}
        onClose={() => setGroupModal(false)}
        title="گروه‌های مخاطب"
        footer={
          <Button
            className="w-full"
            onClick={() => {
              if (!newGroup.name.trim()) return;
              const group: ContactGroup = {
                id: uid('grp'),
                name: newGroup.name.trim(),
                description: newGroup.description.trim(),
                color: '#155447',
              };
              saveGroup(group);
              setNewGroup({ name: '', description: '' });
              notify('گروه ساخته شد.');
            }}
          >
            افزودن گروه
          </Button>
        }
      >
        <div className="space-y-4">
          <ul className="space-y-1.5">
            {groups.map((g) => (
              <li key={g.id} className="flex items-center gap-2 rounded-[11px] border border-[#EDE9DC] px-3 py-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium">{g.name}</p>
                  <p className="text-[10.5px] text-muted">
                    {contacts.filter((c) => contactGroupIds(c).includes(g.id)).length.toLocaleString('fa-IR')} مخاطب • {g.description || 'بدون توضیح'}
                  </p>
                </div>
                <button
                  onClick={() => {
                    deleteGroup(g.id);
                    notify('گروه حذف شد؛ مخاطبانش بدون گروه شدند.', 'info');
                  }}
                  className="text-[11px] text-error"
                >
                  حذف
                </button>
              </li>
            ))}
          </ul>
          <div>
            <Field label="نام گروه جدید">
              <Input value={newGroup.name} onChange={(e) => setNewGroup((s) => ({ ...s, name: e.target.value }))} placeholder="مثلاً مشتریان زمستان" />
            </Field>
            <Field label="توضیح">
              <Input value={newGroup.description} onChange={(e) => setNewGroup((s) => ({ ...s, description: e.target.value }))} placeholder="اختیاری" />
            </Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function StatBox({ label, value, tone = 'neutral' }: { label: string; value: number; tone?: 'neutral' | 'success' | 'warning' }) {
  const color = tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : 'text-ink';
  return (
    <div className="rounded-[13px] border border-[#E7E3D6] bg-card px-3 py-2.5">
      <p className="text-[10.5px] text-muted">{label}</p>
      <p className={`ltr mt-0.5 text-[17px] font-bold ${color}`}>{value.toLocaleString('fa-IR')}</p>
    </div>
  );
}

function ContactRow({
  contact: c,
  contactGroups,
  duplicate,
  checked,
  onCheck,
}: {
  contact: Contact;
  contactGroups: ContactGroup[];
  duplicate: boolean;
  checked: boolean;
  onCheck: (v: boolean) => void;
}) {
  return (
    <div className={`flex items-start gap-3 px-3.5 py-3 transition ${checked ? 'bg-forest/[0.035]' : 'hover:bg-warm/50'}`}>
      <div className="pt-0.5">
        <Checkbox checked={checked} onChange={onCheck} label={<span className="sr-only">انتخاب</span>} />
      </div>
      <Link to={`/contacts/${c.id}`} className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-[13.5px] font-medium">
            {c.favorite && <Star size={12} className="ml-1 inline fill-gold text-gold" aria-label="موردعلاقه" />}
            {c.firstName} {c.lastName}
          </p>
          <span className="ltr text-[10.5px] text-muted">{formatPhone(c.phone)}</span>
          {contactGroups.slice(0, 2).map((group) => (
            <span key={group.id} className="inline-flex items-center gap-1 rounded-full bg-evergreen/[0.07] px-1.5 py-0 text-[10px] text-evergreen">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: group.color }} />
              {group.name}
            </span>
          ))}
          {contactGroups.length > 2 && <span className="text-[10px] text-muted">+{contactGroups.length - 2}</span>}
          {(c.tags ?? []).map((tag) => (
            <span key={tag} className="rounded-full bg-warm px-1.5 py-0 text-[9.5px] text-muted">#{tag}</span>
          ))}
          {duplicate && <Badge tone="warning" className="!py-0 !text-[9.5px]">شماره تکراری</Badge>}
        </div>
        <p className="mt-0.5 truncate text-[11px] text-muted">
          {c.city || 'بدون شهر'} • {c.business || 'بدون کسب‌وکار'} • {SOURCE_LABELS[c.source]} • {formatJalali(c.createdAt)}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Badge tone={CONSENT_LABELS[c.consent].tone} className="!py-0 !text-[9.5px]">{CONSENT_LABELS[c.consent].label}</Badge>
          {c.unsubscribed && <Badge tone="error" className="!py-0 !text-[9.5px]">لغو عضویت</Badge>}
          {!c.unsubscribed && c.consent === 'pending' && <Badge tone="neutral" className="!py-0 !text-[9.5px]">غیرقابل استفاده در کمپین</Badge>}
        </div>
      </Link>
    </div>
  );
}
