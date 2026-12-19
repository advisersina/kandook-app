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
  const { contacts, groups, deleteContacts, mergeContacts, saveGroup, deleteGroup } = useApp();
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
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSelections, setMergeSelections] = useState<Record<string, string>>({});

  const duplicateGroups = useMemo(() => {
    const map = new Map<string, Contact[]>();
    contacts.forEach((c) => {
      const key = normalizePhone(c.phone) ?? c.phone;
      map.set(key, [...(map.get(key) ?? []), c]);
    });
    return [...map.entries()]
      .filter(([, members]) => members.length > 1)
      .map(([phone, members]) => ({ phone, contacts: members }));
  }, [contacts]);

  const duplicateIds = useMemo(
    () => new Set(duplicateGroups.flatMap((group) => group.contacts.map((c) => c.id))),
    [duplicateGroups],
  );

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
    downloadFile(`yarmak-contacts-${Date.now()}.csv`, contactsCsv(rows, groups), 'text/csv');
    notify(`${rows.length.toLocaleString('fa-IR')} مخاطب به فایل CSV خروجی منتقل شد.`);
  };

  const exportXlsx = async () => {
    const rows = exportTargets();
    await downloadContactsXlsx(rows, groups, `yarmak-contacts-${Date.now()}.xlsx`);
    notify(`${rows.length.toLocaleString('fa-IR')} مخاطب به فایل Excel خروجی منتقل شد.`);
  };

  const exportJson = () => {
    const data = selected.length > 0 ? contacts.filter((c) => selected.includes(c.id)) : contacts;
    downloadFile(`yarmak-contacts-${Date.now()}.json`, JSON.stringify({ app: 'YARMAK', kind: 'contacts', exportedAt: isoNow(), contacts: data }, null, 2));
    notify('فایل JSON روی دستگاه ذخیره شد.');
  };

  const openMerge = () => {
    const selections: Record<string, string> = {};
    duplicateGroups.forEach((group) => {
      const oldest = [...group.contacts].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      )[0];
      if (oldest) selections[group.phone] = oldest.id;
    });
    setMergeSelections(selections);
    setMergeOpen(true);
  };

  const mergeGroup = (phone: string) => {
    const group = duplicateGroups.find((item) => item.phone === phone);
    if (!group) return;
    const primaryId = mergeSelections[phone] ?? group.contacts[0]?.id;
    if (!primaryId) return;
    const duplicateIdsInGroup = group.contacts.filter((c) => c.id !== primaryId).map((c) => c.id);
    const result = mergeContacts(primaryId, duplicateIdsInGroup);
    if (!result.ok) {
      notify(result.error ?? 'ادغام ناموفق بود.', 'error');
      return;
    }
    setSelected((prev) => prev.filter((id) => !duplicateIdsInGroup.includes(id)));
    notify(`${duplicateIdsInGroup.length.toLocaleString('fa-IR')} پرونده تکراری ادغام شد.`);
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
          <Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="!h-10 !text-[14px]" aria-label="گروه">
            <option value="all">همه گروه‌ها</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </Select>
          <Select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="!h-10 !text-[14px]" aria-label="برچسب">
            <option value="all">همه برچسب‌ها</option>
            {allTags.map((tag) => (
              <option key={tag} value={tag}>{tag}</option>
            ))}
          </Select>
          <Select value={consentFilter} onChange={(e) => setConsentFilter(e.target.value)} className="!h-10 !text-[14px]" aria-label="رضایت">
            <option value="all">همه وضعیت‌ها</option>
            <option value="granted">رضایت داده</option>
            <option value="pending">بدون رضایت</option>
            <option value="unsub">لغو عضویت</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} className="!h-10 !text-[14px]" aria-label="مرتب‌سازی">
            <option value="newest">جدیدترین</option>
            <option value="oldest">قدیمی‌ترین</option>
            <option value="name">الفبایی</option>
          </Select>
          <button
            onClick={() => setGroupModal(true)}
            className="flex h-10 items-center justify-center gap-1.5 rounded-field border border-line-strong bg-card text-[14px] text-evergreen hover:border-evergreen/40"
          >
            <FolderPlus size={14} /> گروه‌ها
          </button>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setFavoriteOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[13px] transition ${
              favoriteOnly ? 'border-warning bg-warning/10 text-warning' : 'border-line text-ink/70 hover:border-evergreen/40'
            }`}
          >
            <Star size={12} className={favoriteOnly ? 'fill-warning text-warning' : ''} /> موردعلاقه‌ها
          </button>
          <button
            onClick={() => setDuplicatesOnly((v) => !v)}
            className={`rounded-full border px-3 py-1 text-[13px] transition ${
              duplicatesOnly ? 'border-warning bg-warning/10 text-warning' : 'border-line text-ink/70 hover:border-evergreen/40'
            }`}
          >
            فقط شماره‌های تکراری ({duplicateIds.size.toLocaleString('fa-IR')})
          </button>
          {duplicateIds.size > 0 && (
            <button
              onClick={openMerge}
              className="rounded-full border border-evergreen/35 bg-evergreen-soft px-3 py-1 text-[13px] font-medium text-evergreen-strong hover:border-evergreen/60"
            >
              ادغام دستی تکراری‌ها
            </button>
          )}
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
              className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[13px] text-muted"
            >
              <X size={12} /> پاک کردن فیلترها
            </button>
          )}
          <span className="mr-auto text-[13px] text-muted">{list.length.toLocaleString('fa-IR')} نتیجه</span>
        </div>
      </Card>

      <div className="mb-2 flex items-center justify-between gap-2">
        <Checkbox
          checked={list.length > 0 && selected.length === list.length}
          onChange={(v) => setSelected(v ? list.map((c) => c.id) : [])}
          label="انتخاب همه نتایج"
        />
        <div className="flex items-center gap-1">
          <button onClick={exportCsv} className="flex items-center gap-1 rounded-[12px] px-2 py-1 text-[13px] text-evergreen hover:bg-forest/5">
            <Download size={13} /> CSV
          </button>
          <button onClick={() => void exportXlsx()} className="flex items-center gap-1 rounded-[12px] px-2 py-1 text-[13px] text-evergreen hover:bg-forest/5">
            <Download size={13} /> Excel
          </button>
          <button onClick={exportJson} className="flex items-center gap-1 rounded-[12px] px-2 py-1 text-[13px] text-evergreen hover:bg-forest/5">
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
        <Card className="divide-y divide-line-soft overflow-hidden">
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
        <div className="fixed inset-x-3 bottom-[74px] z-40 mx-auto flex max-w-lg items-center gap-2 rounded-[15px] border border-forest/20 bg-night px-3 py-2.5 text-white shadow-lg lg:bottom-6 lg:left-6 lg:right-auto">
          <span className="ltr rounded-full bg-white/15 px-2 py-0.5 text-[13px]">{selected.length.toLocaleString('fa-IR')}</span>
          <span className="text-[14px]">مخاطب انتخاب شد</span>
          <div className="mr-auto flex items-center gap-1">
            <button onClick={exportCsv} className="rounded-[12px] px-2 py-1 text-[13px] text-white hover:bg-white/10">خروجی CSV</button>
            <button
              onClick={() => {
                setSelected([]);
                notify('انتخاب پاک شد.', 'info');
              }}
              className="rounded-[12px] px-2 py-1 text-[13px] text-white/70 hover:bg-white/10"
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
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title="ادغام دستی مخاطبان تکراری"
        footer={
          <Button variant="outline" className="w-full" onClick={() => setMergeOpen(false)}>
            بستن
          </Button>
        }
      >
        <p className="mb-3 text-[13px] leading-6 text-muted">
          برای هر شماره یک مخاطب را به‌عنوان پرونده اصلی انتخاب کنید. نام‌های خالی پر می‌شوند، گروه‌ها و برچسب‌ها یکی می‌شوند و اگر یکی از پرونده‌ها لغو عضویت یا خاموش‌بودن ارسال خودکار داشته باشد، آن وضعیت حفظ می‌شود. این کار قابل بازگشت نیست.
        </p>
        {duplicateGroups.length === 0 ? (
          <p className="rounded-[14px] border border-line bg-warm/60 p-3 text-[14px] text-muted">
            مخاطب تکراری وجود ندارد.
          </p>
        ) : (
          <div className="space-y-4">
            {duplicateGroups.map((group) => {
              const primaryId = mergeSelections[group.phone] ?? group.contacts[0]?.id ?? '';
              const primary = group.contacts.find((c) => c.id === primaryId) ?? group.contacts[0];
              return (
                <div key={group.phone} className="rounded-[15px] border border-line p-3">
                  <p className="ltr mb-2 text-right text-[14px] font-semibold text-ink">{formatPhone(group.phone)}</p>
                  <div className="space-y-2">
                    {group.contacts.map((c) => {
                      const checked = c.id === primaryId;
                      return (
                        <label
                          key={c.id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-[12px] border p-2.5 transition ${
                            checked ? 'border-forest bg-forest/[0.05]' : 'border-line-soft hover:bg-warm/60'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`merge-${group.phone}`}
                            checked={checked}
                            onChange={() => setMergeSelections((prev) => ({ ...prev, [group.phone]: c.id }))}
                            className="mt-1 h-4 w-4 accent-evergreen"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[14px] font-medium text-ink">
                              {c.firstName} {c.lastName}
                              {checked && <span className="mr-2 text-[12px] font-normal text-evergreen">پرونده اصلی</span>}
                            </span>
                            <span className="mt-0.5 block text-[12px] leading-5 text-muted">
                              {c.city || 'بدون شهر'} • {c.business || 'بدون کسب‌وکار'} • {CONSENT_LABELS[c.consent].label}
                              {c.unsubscribed ? ' • لغو عضویت' : ''} • {formatJalali(c.createdAt)}
                            </span>
                            {(c.notes || (c.tags ?? []).length > 0) && (
                              <span className="mt-0.5 block truncate text-[12px] text-muted">
                                {(c.tags ?? []).map((tag) => `#${tag}`).join(' ')} {c.notes}
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <Button
                    size="sm"
                    className="mt-2.5 w-full"
                    disabled={!primary}
                    onClick={() => mergeGroup(group.phone)}
                  >
                    ادغام در «{primary?.firstName} {primary?.lastName}»
                  </Button>
                </div>
              );
            })}
          </div>
        )}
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
              <li key={g.id} className="flex items-center gap-2 rounded-[13px] border border-line-soft px-3 py-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{g.name}</p>
                  <p className="text-[13px] text-muted">
                    {contacts.filter((c) => contactGroupIds(c).includes(g.id)).length.toLocaleString('fa-IR')} مخاطب • {g.description || 'بدون توضیح'}
                  </p>
                </div>
                <button
                  onClick={() => {
                    deleteGroup(g.id);
                    notify('گروه حذف شد؛ مخاطبانش بدون گروه شدند.', 'info');
                  }}
                  className="text-[13px] text-error"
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
    <div className="rounded-[14px] border border-line bg-card px-3 py-2.5">
      <p className="text-[13px] text-muted">{label}</p>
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
          <p className="text-[15px] font-medium">
            {c.favorite && <Star size={12} className="ml-1 inline fill-warning text-warning" aria-label="موردعلاقه" />}
            {c.firstName} {c.lastName}
          </p>
          <span className="ltr text-[13px] text-muted">{formatPhone(c.phone)}</span>
          {contactGroups.slice(0, 2).map((group) => (
            <span key={group.id} className="inline-flex items-center gap-1 rounded-full bg-evergreen/[0.07] px-1.5 py-0 text-[12px] text-evergreen">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: group.color }} />
              {group.name}
            </span>
          ))}
          {contactGroups.length > 2 && <span className="text-[12px] text-muted">+{contactGroups.length - 2}</span>}
          {(c.tags ?? []).map((tag) => (
            <span key={tag} className="rounded-full bg-warm px-1.5 py-0 text-[12px] text-muted">#{tag}</span>
          ))}
          {duplicate && <Badge tone="warning" className="!py-0 !text-[12px]">شماره تکراری</Badge>}
        </div>
        <p className="mt-0.5 truncate text-[13px] text-muted">
          {c.city || 'بدون شهر'} • {c.business || 'بدون کسب‌وکار'} • {SOURCE_LABELS[c.source]} • {formatJalali(c.createdAt)}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Badge tone={CONSENT_LABELS[c.consent].tone} className="!py-0 !text-[12px]">{CONSENT_LABELS[c.consent].label}</Badge>
          {c.unsubscribed && <Badge tone="error" className="!py-0 !text-[12px]">لغو عضویت</Badge>}
          {!c.unsubscribed && c.consent === 'pending' && <Badge tone="neutral" className="!py-0 !text-[12px]">غیرقابل استفاده در کمپین</Badge>}
        </div>
      </Link>
    </div>
  );
}
