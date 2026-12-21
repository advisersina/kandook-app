import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FolderPlus,
  SlidersHorizontal,
  Star,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  useToast,
} from '../components/ui';
import { CONSENT_LABELS, SOURCE_LABELS } from '../components/status';
import { digitsFa, downloadFile, formatJalali, formatPhone, isoNow, normalizePhone, uid } from '../lib/format';
import { paginateContacts } from '../lib/contactPagination';
import { contactsCsv, downloadContactsXlsx } from '../lib/contactFiles';
import { contactGroupIds } from '../lib/inboxClassifier';
import type { Contact, ContactGroup } from '../lib/types';

type ContactFiltersDraft = {
  groupFilter: string;
  tagFilter: string;
  consentFilter: string;
  favoriteOnly: boolean;
  duplicatesOnly: boolean;
  sort: string;
};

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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<ContactFiltersDraft>({
    groupFilter: 'all',
    tagFilter: 'all',
    consentFilter: 'all',
    favoriteOnly: false,
    duplicatesOnly: false,
    sort: 'newest',
  });
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [groupModal, setGroupModal] = useState(false);
  const [newGroup, setNewGroup] = useState({ name: '', description: '' });
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSelections, setMergeSelections] = useState<Record<string, string>>({});
  const [exportOpen, setExportOpen] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!exportOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exportOpen]);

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

  useEffect(() => {
    setPage(1);
  }, [query, groupFilter, tagFilter, consentFilter, favoriteOnly, duplicatesOnly, sort]);

  const paged = useMemo(() => paginateContacts(list, page), [list, page]);

  const allTags = useMemo(() => [...new Set(contacts.flatMap((c) => c.tags ?? []))].sort((a, b) => a.localeCompare(b, 'fa')), [contacts]);

  const eligible = contacts.filter((c) => c.consent === 'granted' && !c.unsubscribed).length;
  const unsub = contacts.filter((c) => c.unsubscribed).length;
  const activeFilterCount = [
    groupFilter !== 'all',
    tagFilter !== 'all',
    consentFilter !== 'all',
    favoriteOnly,
    duplicatesOnly,
  ].filter(Boolean).length;

  const openFilters = () => {
    setDraftFilters({ groupFilter, tagFilter, consentFilter, favoriteOnly, duplicatesOnly, sort });
    setFiltersOpen(true);
  };
  const applyFilters = () => {
    setGroupFilter(draftFilters.groupFilter);
    setTagFilter(draftFilters.tagFilter);
    setConsentFilter(draftFilters.consentFilter);
    setFavoriteOnly(draftFilters.favoriteOnly);
    setDuplicatesOnly(draftFilters.duplicatesOnly);
    setSort(draftFilters.sort);
    setFiltersOpen(false);
  };
  const clearFilters = () => {
    setDraftFilters((d) => ({ ...d, groupFilter: 'all', tagFilter: 'all', consentFilter: 'all', favoriteOnly: false, duplicatesOnly: false }));
    setGroupFilter('all');
    setTagFilter('all');
    setConsentFilter('all');
    setFavoriteOnly(false);
    setDuplicatesOnly(false);
  };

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
      const first = group.contacts[0];
      if (first) selections[group.phone] = first.id;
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
    setMergeOpen(false);
    setMergeSelections({});
    notify(`${duplicateIdsInGroup.length.toLocaleString('fa-IR')} پرونده تکراری ادغام شد.`);
  };

  return (
    <div className="animate-fade">
      <PageHeader
        title="مخاطبان"
        tone="contacts"
        icon={<Users size={22} />}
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
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            icon={<SlidersHorizontal size={15} />}
            onClick={openFilters}
            className="grow whitespace-nowrap sm:grow-0"
            aria-label={activeFilterCount > 0 ? `فیلترها، ${activeFilterCount.toLocaleString('fa-IR')} فیلتر فعال` : 'فیلترها'}
          >
            <span className="inline-flex items-center gap-1.5">
              فیلترها
              {activeFilterCount > 0 && (
                <span className="ltr inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-forest px-1.5 text-[12px] font-semibold text-white">
                  {activeFilterCount.toLocaleString('fa-IR')}
                </span>
              )}
            </span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            icon={<FolderPlus size={15} />}
            onClick={() => setGroupModal(true)}
            className="grow whitespace-nowrap sm:grow-0"
          >
            گروه‌ها
          </Button>
          <span className="mr-auto whitespace-nowrap text-[14px] text-muted">{list.length.toLocaleString('fa-IR')} نتیجه</span>
        </div>
        {duplicateIds.size > 0 && (
          <div className="mt-2.5">
            <Button size="sm" variant="outline" onClick={openMerge} className="w-full whitespace-normal sm:w-auto">
              ادغام دستی تکراری‌ها
            </Button>
          </div>
        )}
      </Card>

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Checkbox
          checked={list.length > 0 && selected.length === list.length}
          onChange={(v) => setSelected(v ? list.map((c) => c.id) : [])}
          label="انتخاب همه نتایج"
        />
        <div className="relative">
          <Button
            size="sm"
            variant="outline"
            icon={<Download size={14} />}
            aria-haspopup="menu"
            aria-expanded={exportOpen}
            onClick={() => setExportOpen((v) => !v)}
            className="whitespace-nowrap"
          >
            خروجی
            <ChevronDown size={14} className={`transition ${exportOpen ? 'rotate-180' : ''}`} />
          </Button>
          {exportOpen && (
            <>
              <button
                type="button"
                aria-label="بستن منو"
                tabIndex={-1}
                className="fixed inset-0 z-20 cursor-default"
                onClick={() => setExportOpen(false)}
              />
              <div
                role="menu"
                className="absolute right-0 top-full z-30 mt-1 w-44 rounded-[16px] border border-line bg-card p-1.5 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-[12px] px-3 py-2 text-right text-[14px] text-ink transition hover:bg-contacts-soft/60"
                  onClick={() => {
                    setExportOpen(false);
                    exportCsv();
                  }}
                >
                  <Download size={15} className="shrink-0" /> CSV
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-[12px] px-3 py-2 text-right text-[14px] text-ink transition hover:bg-contacts-soft/60"
                  onClick={() => {
                    setExportOpen(false);
                    void exportXlsx();
                  }}
                >
                  <Download size={15} className="shrink-0" /> Excel
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-[12px] px-3 py-2 text-right text-[14px] text-ink transition hover:bg-contacts-soft/60"
                  onClick={() => {
                    setExportOpen(false);
                    exportJson();
                  }}
                >
                  <Download size={15} className="shrink-0" /> JSON
                </button>
              </div>
            </>
          )}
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
          {paged.items.map((c) => (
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

      {paged.total > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-line-soft bg-card px-3 py-2.5">
          <p className="text-[14px] leading-6 text-muted" aria-live="polite">
            نمایش {digitsFa(paged.start)} تا {digitsFa(paged.end)} از {digitsFa(paged.total)} • صفحه {digitsFa(paged.page)} از {digitsFa(paged.pageCount)}
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!paged.hasPrev}
              onClick={() => {
                setPage(paged.page - 1);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              قبلی
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!paged.hasNext}
              onClick={() => {
                setPage(paged.page + 1);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              بعدی
            </Button>
          </div>
        </div>
      )}

      {/* bulk bar */}
      {selected.length > 0 && (
        <div className="fixed inset-x-3 bottom-[74px] z-40 mx-auto flex max-w-lg flex-wrap items-center gap-2 rounded-[15px] border border-forest/20 bg-night px-3 py-2.5 text-white shadow-lg lg:bottom-6 lg:left-6 lg:right-auto">
          <div className="flex min-w-0 items-center gap-2">
            <span className="ltr rounded-full bg-white/15 px-2 py-0.5 text-[14px]">{selected.length.toLocaleString('fa-IR')}</span>
            <span className="whitespace-nowrap text-[14px]">مخاطب انتخاب شد</span>
          </div>
          <div className="mr-auto flex flex-wrap items-center justify-end gap-1">
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] px-3 py-2 text-[14px] text-white hover:bg-white/10"
            >
              خروجی CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setSelected([]);
                notify('انتخاب پاک شد.', 'info');
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] px-3 py-2 text-[14px] text-white/70 hover:bg-white/10"
            >
              لغو
            </button>
            <button
              type="button"
              aria-label="حذف انتخاب‌شده‌ها"
              title="حذف انتخاب‌شده‌ها"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] text-white hover:bg-white/10"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      )}

      <BottomSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="فیلترهای مخاطبان"
        footer={
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1 !px-2" onClick={clearFilters}>
              پاک کردن
            </Button>
            <Button variant="ghost" className="flex-1 !px-2" onClick={() => setFiltersOpen(false)}>
              بستن
            </Button>
            <Button className="flex-1 !px-2" onClick={applyFilters}>
              اعمال
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Field label="گروه">
            <Select
              value={draftFilters.groupFilter}
              onChange={(e) => setDraftFilters((d) => ({ ...d, groupFilter: e.target.value }))}
              className="!h-11 !text-[14px]"
              aria-label="گروه"
            >
              <option value="all">همه گروه‌ها</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="برچسب">
            <Select
              value={draftFilters.tagFilter}
              onChange={(e) => setDraftFilters((d) => ({ ...d, tagFilter: e.target.value }))}
              className="!h-11 !text-[14px]"
              aria-label="برچسب"
            >
              <option value="all">همه برچسب‌ها</option>
              {allTags.map((tag) => (
                <option key={tag} value={tag}>{tag}</option>
              ))}
            </Select>
          </Field>
          <Field label="وضعیت رضایت">
            <Select
              value={draftFilters.consentFilter}
              onChange={(e) => setDraftFilters((d) => ({ ...d, consentFilter: e.target.value }))}
              className="!h-11 !text-[14px]"
              aria-label="رضایت"
            >
              <option value="all">همه وضعیت‌ها</option>
              <option value="granted">رضایت داده</option>
              <option value="pending">بدون رضایت</option>
              <option value="unsub">لغو عضویت</option>
            </Select>
          </Field>
          <Field label="ترتیب نمایش">
            <Select
              value={draftFilters.sort}
              onChange={(e) => setDraftFilters((d) => ({ ...d, sort: e.target.value }))}
              className="!h-11 !text-[14px]"
              aria-label="مرتب‌سازی"
            >
              <option value="newest">جدیدترین</option>
              <option value="oldest">قدیمی‌ترین</option>
              <option value="name">الفبایی</option>
            </Select>
          </Field>
          <div className="space-y-1">
            <Checkbox
              checked={draftFilters.favoriteOnly}
              onChange={(v) => setDraftFilters((d) => ({ ...d, favoriteOnly: v }))}
              label="فقط موردعلاقه‌ها"
            />
            <Checkbox
              checked={draftFilters.duplicatesOnly}
              onChange={(v) => setDraftFilters((d) => ({ ...d, duplicatesOnly: v }))}
              label={`فقط شماره‌های تکراری (${duplicateIds.size.toLocaleString('fa-IR')})`}
            />
          </div>
        </div>
      </BottomSheet>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          const count = selected.length;
          const result = await deleteContacts(selected);
          if (!result.ok) {
            notify(result.error ?? 'حذف مخاطبان ناموفق بود.', 'error');
            return;
          }
          notify(`${count.toLocaleString('fa-IR')} مخاطب حذف شد.`);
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
        <p className="mb-3 text-[14px] leading-6 text-muted">
          پرونده اصلی را انتخاب کنید. اطلاعات پرونده‌های دیگر با آن یکی می‌شود و لغو عضویت حفظ می‌شود. این کار قابل بازگشت نیست.
        </p>
        <div className="space-y-4">
          {duplicateGroups.map((group) => {
            const primaryId = mergeSelections[group.phone] ?? group.contacts[0]?.id ?? '';
            const primary = group.contacts.find((c) => c.id === primaryId) ?? group.contacts[0];
            if (!primary) return null;
            return (
              <div key={group.phone} className="rounded-[15px] border border-line p-3">
                <p className="ltr mb-2 text-right text-[14px] font-semibold text-ink">{formatPhone(group.phone)}</p>
                <div className="space-y-2">
                  {group.contacts.map((c) => {
                    const checked = c.id === primaryId;
                    return (
                      <label
                        key={c.id}
                        className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[12px] border p-2.5 transition ${
                          checked ? 'border-forest bg-forest/[0.05]' : 'border-line-soft hover:bg-warm/60'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`merge-${group.phone}`}
                          checked={checked}
                          onChange={() => setMergeSelections((prev) => ({ ...prev, [group.phone]: c.id }))}
                          className="h-4 w-4 accent-evergreen"
                        />
                        <span className="min-w-0 flex-1 text-[14px] font-medium text-ink">
                          {c.firstName} {c.lastName}
                        </span>
                        <span className="shrink-0 text-[12px] text-muted">
                          {c.unsubscribed ? 'لغو عضویت' : CONSENT_LABELS[c.consent].label}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <Button size="sm" className="mt-2.5 w-full" onClick={() => mergeGroup(group.phone)}>
                  ادغام در «{primary.firstName} {primary.lastName}»
                </Button>
              </div>
            );
          })}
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
                color: '#4353A8',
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
                  <p className="text-[14px] text-muted">
                    {contacts.filter((c) => contactGroupIds(c).includes(g.id)).length.toLocaleString('fa-IR')} مخاطب • {g.description || 'بدون توضیح'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    deleteGroup(g.id);
                    notify('گروه حذف شد؛ مخاطبانش بدون گروه شدند.', 'info');
                  }}
                  className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[12px] px-2 text-[14px] text-error hover:bg-error/5"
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

function StatBox({ label, value, tone = 'contacts' }: { label: string; value: number; tone?: 'contacts' | 'success' | 'warning' }) {
  const map = {
    contacts: 'border-contacts/20 bg-contacts-soft text-contacts',
    success: 'border-success/20 bg-success/[0.07] text-success',
    warning: 'border-warning/25 bg-warning/[0.07] text-warning',
  };
  return (
    <div className={`rounded-[18px] border px-3 py-3 ${map[tone]}`}>
      <p className="text-[12px] font-medium leading-5 opacity-90">{label}</p>
      <p className="mt-0.5 text-[22px] font-extrabold leading-8">{value.toLocaleString('fa-IR')}</p>
    </div>
  );
}

const AVATAR_TONES = [
  'bg-contacts-soft text-contacts',
  'bg-inbox-personal-soft text-inbox-personal',
  'bg-occasions-soft text-occasions',
  'bg-campaigns-soft text-campaigns',
  'bg-reports-soft text-reports',
  'bg-inbox-org-soft text-inbox-org',
  'bg-inbox-ads-soft text-inbox-ads',
];

function avatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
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
  const fullName = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
  const initials =
    `${(c.firstName ?? '').trim().charAt(0)}${(c.lastName ?? '').trim().charAt(0)}` || (c.phone ?? '؟').slice(-2);
  return (
    <div className={`flex items-start gap-3 px-3.5 py-3 transition ${checked ? 'bg-contacts-soft/50' : 'hover:bg-warm/50'}`}>
      <Checkbox
        checked={checked}
        onChange={onCheck}
        label={<span className="sr-only">انتخاب</span>}
        className="!min-h-[44px] min-w-[44px] shrink-0 items-center justify-center !py-0"
      />
      <Link to={`/contacts/${c.id}`} className="flex min-h-[44px] min-w-0 flex-1 items-start gap-3">
        <span
          aria-hidden
          className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-[14px] font-bold ${avatarTone(`${fullName}${c.phone}`)}`}
        >
          {initials}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[16px] font-semibold leading-6 text-ink">
              {c.favorite && <Star size={12} className="ml-1 inline fill-warning text-warning" aria-label="موردعلاقه" />}
              {fullName || 'بدون نام'}
            </span>
            <span className="ltr text-[12px] leading-5 text-muted">{formatPhone(c.phone)}</span>
            {contactGroups.slice(0, 2).map((group) => (
              <span
                key={group.id}
                className="inline-flex items-center gap-1 rounded-full bg-contacts-soft px-2 py-0.5 text-[12px] font-medium leading-5 text-contacts"
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: group.color }} />
                {group.name}
              </span>
            ))}
            {contactGroups.length > 2 && <span className="text-[12px] text-muted">+{contactGroups.length - 2}</span>}
            {(c.tags ?? []).map((tag) => (
              <span key={tag} className="rounded-full bg-warm px-2 py-0.5 text-[12px] leading-5 text-muted">#{tag}</span>
            ))}
            {duplicate && <Badge tone="warning" className="!py-0 !text-[12px]">شماره تکراری</Badge>}
          </span>
          <span className="mt-0.5 block truncate text-[12px] leading-5 text-muted">
            {c.city || 'بدون شهر'} • {c.business || 'بدون کسب‌وکار'} • {SOURCE_LABELS[c.source]} • {formatJalali(c.createdAt)}
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge tone={CONSENT_LABELS[c.consent].tone} className="!py-0 !text-[12px]">{CONSENT_LABELS[c.consent].label}</Badge>
            {c.unsubscribed && <Badge tone="error" className="!py-0 !text-[12px]">لغو عضویت</Badge>}
            {!c.unsubscribed && c.consent === 'pending' && <Badge tone="neutral" className="!py-0 !text-[12px]">غیرقابل استفاده در کمپین</Badge>}
          </span>
        </span>
      </Link>
    </div>
  );
}
