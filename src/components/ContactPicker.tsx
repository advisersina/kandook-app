import { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { Input } from './ui';
import { formatPhone } from '../lib/format';
import { CONTACT_PICKER_LIMIT, contactDisplayName, searchContactsForPicker } from '../lib/contactPicker';
import type { Contact } from '../lib/types';

export function ContactPicker({
  id,
  contacts,
  selectedId,
  onSelect,
  placeholder = 'جستجوی نام یا شماره مخاطب…',
  clearLabel,
}: {
  id?: string;
  contacts: Contact[];
  selectedId: string | null;
  onSelect: (contact: Contact | null) => void;
  placeholder?: string;
  /** When set, a clear option with this label is shown. */
  clearLabel?: string;
}) {
  const [query, setQuery] = useState('');
  const selected = selectedId ? contacts.find((c) => c.id === selectedId) ?? null : null;
  const { items, totalMatches } = useMemo(
    () => searchContactsForPicker(contacts, query, CONTACT_PICKER_LIMIT),
    [contacts, query],
  );
  const searching = query.trim().length > 0;

  return (
    <div>
      {selected && (
        <div className="mb-2 flex min-h-[44px] items-center justify-between gap-2 rounded-[12px] border border-evergreen/30 bg-evergreen-soft/60 px-3 py-1.5">
          <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
            <span className="font-medium">{contactDisplayName(selected)}</span>
            <span dir="ltr" className="mr-1.5 text-[12px] text-muted">{formatPhone(selected.phone)}</span>
          </span>
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-[12px] px-2 text-[14px] text-evergreen hover:bg-evergreen/10"
          >
            <X size={14} />
            تغییر
          </button>
        </div>
      )}

      <div className="relative">
        <Search size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
        <Input
          id={id}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="pr-9 text-[14px]"
          autoComplete="off"
        />
      </div>

      {clearLabel && (
        <button
          type="button"
          onClick={() => onSelect(null)}
          className={`mt-1.5 flex min-h-[44px] w-full items-center gap-2 rounded-[12px] border px-2.5 py-1.5 text-right text-[14px] transition ${
            selectedId === null ? 'border-forest bg-forest/[0.05] text-forest' : 'border-line-soft text-muted hover:bg-warm/60'
          }`}
          aria-pressed={selectedId === null}
        >
          {clearLabel}
        </button>
      )}

      <p className="mt-1.5 text-[12px] leading-5 text-muted">
        {searching
          ? totalMatches > 0
            ? `${totalMatches.toLocaleString('fa-IR')} نتیجه — ${items.length.toLocaleString('fa-IR')} مورد اول`
            : 'مخاطبی پیدا نشد.'
          : `پیشنهادی (${items.length.toLocaleString('fa-IR')} از ${contacts.length.toLocaleString('fa-IR')} مخاطب) — برای دیدن بقیه جستجو کنید.`}
      </p>

      {items.length > 0 && (
        <div
          role="listbox"
          aria-label="فهرست مخاطبان"
          className="mt-1.5 max-h-56 space-y-1 overflow-y-auto rounded-[12px] border border-line-soft bg-card p-1"
        >
          {items.map((c) => {
            const active = c.id === selectedId;
            return (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onSelect(c);
                  setQuery('');
                }}
                className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-1.5 text-right text-[14px] transition ${
                  active ? 'bg-evergreen-soft text-forest' : 'text-ink hover:bg-warm/60'
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{contactDisplayName(c)}</span>
                <span dir="ltr" className="shrink-0 text-[12px] text-muted">{formatPhone(c.phone)}</span>
                {active && <Check size={14} className="shrink-0 text-evergreen" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
