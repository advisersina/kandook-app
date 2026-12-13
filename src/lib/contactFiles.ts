import type { Contact, ContactGroup, ConsentStatus } from './types';
import { formatJalali, formatPhone } from './format';
import { toCsv } from './csv';

/** One shared column schema for export, sample file and import. */
export const CONTACT_COLUMNS = [
  'نام',
  'نام خانوادگی',
  'موبایل',
  'شهر',
  'کسب‌وکار',
  'گروه',
  'رضایت',
  'لغو عضویت',
  'تاریخ ثبت',
];

export const CONSENT_TEXT: Record<ConsentStatus, string> = {
  granted: 'رضایت داده',
  pending: 'بدون رضایت',
  denied: 'رضایت نداده',
};

export function parseConsentText(value: string): ConsentStatus | null {
  const text = value.trim();
  if (!text) return null;
  if (text.includes('نداده') || text.includes('خیر')) return 'denied';
  if (text.includes('بدون') || text.includes('نامشخص')) return 'pending';
  if (text.includes('رضایت') || text.includes('بله')) return 'granted';
  return null;
}

export function parseYesNo(value: string): boolean | null {
  const text = value.trim();
  if (!text) return null;
  if (['بله', 'آری', 'yes', 'true', '1'].includes(text)) return true;
  if (['خیر', 'نه', 'no', 'false', '0'].includes(text)) return false;
  return null;
}

export function contactRows(contacts: Contact[], groups: ContactGroup[], groupedPhone = true): string[][] {
  return contacts.map((c) => [
    c.firstName,
    c.lastName,
    groupedPhone ? formatPhone(c.phone) : c.phone,
    c.city,
    c.business,
    groups.find((g) => g.id === c.groupId)?.name ?? '',
    CONSENT_TEXT[c.consent],
    c.unsubscribed ? 'بله' : 'خیر',
    formatJalali(c.createdAt),
  ]);
}

/** UTF-8 CSV with BOM and CRLF so Excel shows Persian text correctly. */
export function contactsCsv(contacts: Contact[], groups: ContactGroup[]): string {
  return toCsv(CONTACT_COLUMNS, contactRows(contacts, groups));
}

export function sampleContactsCsv(): string {
  return toCsv(CONTACT_COLUMNS, [
    ['سارا', 'احمدی', '0912 000 0901', 'اصفهان', 'گالری آفتاب', 'فروشگاه‌ها', 'رضایت داده', 'خیر', ''],
    ['رضا', 'امینی', '0912 000 0902', 'تهران', 'شرکت صنعتی', 'صاحبان کسب‌وکار', 'بدون رضایت', 'خیر', ''],
  ]);
}

type WorkbookModule = typeof import('xlsx');

async function buildWorkbook(rows: string[][], sheetName: string) {
  const XLSX: WorkbookModule = await import('xlsx');
  const aoa = [CONTACT_COLUMNS, ...rows];
  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet['!cols'] = [
    { wch: 12 },
    { wch: 14 },
    { wch: 15 },
    { wch: 12 },
    { wch: 22 },
    { wch: 18 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
  ];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName);
  // Right-to-left sheet view for Persian readers.
  book.Workbook = { Views: [{ RTL: true }] };
  const buffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function downloadContactsXlsx(contacts: Contact[], groups: ContactGroup[], filename: string): Promise<void> {
  const blob = await buildWorkbook(contactRows(contacts, groups, false), 'مخاطبان');
  downloadBlob(filename, blob);
}

export async function downloadSampleXlsx(): Promise<void> {
  const blob = await buildWorkbook(
    [
      ['سارا', 'احمدی', '09120000901', 'اصفهان', 'گالری آفتاب', 'فروشگاه‌ها', 'رضایت داده', 'خیر', ''],
      ['رضا', 'امینی', '09120000902', 'تهران', 'شرکت صنعتی', 'صاحبان کسب‌وکار', 'بدون رضایت', 'خیر', ''],
    ],
    'نمونه ورود',
  );
  downloadBlob('kandook-import-sample.xlsx', blob);
}
