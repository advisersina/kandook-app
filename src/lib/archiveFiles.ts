import type { ArchiveEvent, Campaign } from './types';
import { toCsv } from './csv';
import { downloadBlob } from './contactFiles';

export const ARCHIVE_COLUMNS = [
  'شماره اصلی',
  'شماره نرمال‌شده',
  'شناسه مخاطب',
  'شناسه کمپین',
  'شناسه گیرنده',
  'شناسه تلاش',
  'ردیف اصلی',
  'سیم‌کارت',
  'اپراتور',
  'دلیل',
  'کد خطا',
  'تاریخ و زمان',
  'تاریخچه تلاش دوباره',
  'وضعیت بررسی',
];

const RESOLUTION_LABELS: Record<ArchiveEvent['resolutionStatus'], string> = {
  OPEN: 'باز',
  RETRIED: 'تلاش دوباره شده',
  RESOLVED: 'بررسی‌شده',
  IGNORED: 'نادیده گرفته‌شده',
};

export function archiveRows(events: ArchiveEvent[], campaigns: Campaign[]): string[][] {
  return events.map((e) => {
    const campaign = campaigns.find((c) => c.id === e.campaignId);
    return [
      e.phoneOriginal,
      e.phoneNormalized ?? '',
      e.contactId ?? '',
      campaign ? `${campaign.title} (${e.campaignId})` : e.campaignId ?? '',
      e.recipientId ?? '',
      e.attemptId ?? '',
      e.rowNumber != null ? String(e.rowNumber) : '',
      e.simId ?? '',
      e.carrier ?? '',
      e.reason,
      e.errorCode ?? '',
      e.at,
      e.retryHistory.map((r) => `${r.at}: ${r.note}`).join(' | '),
      RESOLUTION_LABELS[e.resolutionStatus],
    ];
  });
}

export function archiveCsv(events: ArchiveEvent[], campaigns: Campaign[]): string {
  return toCsv(ARCHIVE_COLUMNS, archiveRows(events, campaigns));
}

export function archiveTxt(events: ArchiveEvent[], campaigns: Campaign[]): string {
  const header = ARCHIVE_COLUMNS.join('\t');
  const lines = archiveRows(events, campaigns).map((row) => row.map((v) => v.replace(/[\t\r\n]+/g, ' ')).join('\t'));
  return `\uFEFF${[header, ...lines].join('\r\n')}\r\n`;
}

export async function downloadArchiveXlsx(events: ArchiveEvent[], campaigns: Campaign[], filename: string): Promise<void> {
  const XLSX = await import('xlsx');
  const rows = archiveRows(events, campaigns);
  const sheet = XLSX.utils.aoa_to_sheet([ARCHIVE_COLUMNS, ...rows]);
  sheet['!cols'] = ARCHIVE_COLUMNS.map((_column, i) => ({ wch: i === 13 ? 30 : i === 9 ? 34 : 16 }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'بایگانی نتایج');
  book.Workbook = { Views: [{ RTL: true }] };
  const buffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  downloadBlob(filename, new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
