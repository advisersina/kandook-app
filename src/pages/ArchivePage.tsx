import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive, CheckCircle2, Download, FileSpreadsheet, FileText, RefreshCw, RotateCcw } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Badge, Button, Callout, Card, DateTile, EmptyState, PageHeader, SegmentedTabs, useToast } from '../components/ui';
import { digitsFa, formatJalali, formatPhone } from '../lib/format';
import { ARCHIVE_CATEGORIES, ARCHIVE_TYPE_LABELS } from '../lib/campaignEngine';
import { archiveCsv, archiveTxt, downloadArchiveXlsx } from '../lib/archiveFiles';
import { downloadFile } from '../lib/format';
import type { ArchiveEvent } from '../lib/types';

const STATUS_LABELS: Record<ArchiveEvent['resolutionStatus'], { label: string; tone: 'neutral' | 'warning' | 'success' | 'error' }> = {
  OPEN: { label: 'باز', tone: 'warning' },
  RETRIED: { label: 'تلاش دوباره شده', tone: 'neutral' },
  RESOLVED: { label: 'بررسی‌شده', tone: 'success' },
  IGNORED: { label: 'نادیده گرفته‌شده', tone: 'neutral' },
};

const PAGE_SIZE = 40;

export default function ArchivePage() {
  const { archiveEvents, campaigns, campaignRecipients, retryRecipient, resolveArchiveEvent } = useApp();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<string>(searchParams.get('type') ?? 'SEND_FAILED');
  const [page, setPage] = useState(0);
  const campaignFilter = searchParams.get('campaign');

  useEffect(() => {
    setPage(0);
  }, [tab, campaignFilter]);

  const counts = useMemo(() => {
    const base = archiveEvents.filter((e) => e.type !== 'RESOLVED' && (!campaignFilter || e.campaignId === campaignFilter));
    const result: Record<string, number> = {};
    ARCHIVE_CATEGORIES.forEach((c) => {
      result[c.key] = base.filter((e) => e.type === c.key).length;
    });
    return result;
  }, [archiveEvents, campaignFilter]);

  const list = useMemo(() => {
    return archiveEvents
      .filter((e) => e.type === tab)
      .filter((e) => !campaignFilter || e.campaignId === campaignFilter)
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }, [archiveEvents, tab, campaignFilter]);

  const category = ARCHIVE_CATEGORIES.find((c) => c.key === tab) ?? ARCHIVE_CATEGORIES[0];
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageItems = list.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  const doExport = async (format: 'xlsx' | 'csv' | 'txt') => {
    if (list.length === 0) {
      notify('موردی برای خروجی در این دسته نیست.', 'info');
      return;
    }
    const suffix = campaignFilter ? `${category.file}_${campaignFilter}` : category.file;
    if (format === 'xlsx') {
      await downloadArchiveXlsx(list, campaigns, `${suffix}.xlsx`);
    } else if (format === 'csv') {
      downloadFile(`${suffix}.csv`, archiveCsv(list, campaigns), 'text/csv');
    } else {
      downloadFile(`${suffix}.txt`, archiveTxt(list, campaigns), 'text/plain');
    }
    notify(`${digitsFa(list.length)} مورد در فایل ${format.toUpperCase()} ذخیره شد.`);
  };

  const linkedCampaign = campaignFilter ? campaigns.find((c) => c.id === campaignFilter) : null;

  return (
    <div className="animate-fade">
      <PageHeader
        tone="tools"
        icon={<Archive size={22} />}
        title="بایگانی نتایج ناموفق"
        subtitle="ثبت رویدادی ارسال ناموفق، تحویل‌نشده، وضعیت نامشخص و تحویل بخشی"
      />

      <Callout tone="info" icon={<Archive size={16} />} title="بایگانی، منبع داده جدا نمی‌سازد">
        هر رویداد به گیرنده، تلاش و کمپین اصلی وصل است. بایگانی فقط رویدادها را نگه می‌دارد و مخاطب را از پایگاه اصلی جدا یا حذف نمی‌کند. نتیجه نامشخص هرگز به‌صورت خودکار دوباره ارسال نمی‌شود.
      </Callout>

      {campaignFilter && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-[14px] border border-tools/20 bg-tools-soft/60 px-3 py-2 text-[14px]">
          <span>
            فیلتر کمپین: <strong>{linkedCampaign?.title || campaignFilter}</strong>
          </span>
          <button
            type="button"
            className="text-tools underline"
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              next.delete('campaign');
              setSearchParams(next, { replace: true });
            }}
          >
            حذف فیلتر
          </button>
        </div>
      )}

      <div className="mt-3">
        <SegmentedTabs
          tabs={ARCHIVE_CATEGORIES.map((c) => ({ key: c.key, label: c.label, count: counts[c.key] ?? 0, activeClass: 'bg-tools text-white' }))}
          value={tab}
          onChange={(next) => {
            setTab(next);
            const params = new URLSearchParams(searchParams);
            if (next === 'SEND_FAILED') params.delete('type');
            else params.set('type', next);
            setSearchParams(params, { replace: true });
          }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[14px] text-muted">{digitsFa(list.length)} رویداد در «{category.label}»</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" icon={<FileSpreadsheet size={14} />} onClick={() => void doExport('xlsx')}>Excel</Button>
          <Button size="sm" variant="outline" icon={<Download size={14} />} onClick={() => void doExport('csv')}>CSV</Button>
          <Button size="sm" variant="outline" icon={<FileText size={14} />} onClick={() => void doExport('txt')}>TXT</Button>
        </div>
      </div>

      <div className="mt-3">
        {list.length === 0 ? (
          <Card>
            <EmptyState
              tone="tools"
              icon={<Archive size={22} />}
              title="در این دسته رویدادی ثبت نشده است"
              description="وقتی ارسال یا تحویل پیامکی ناموفق یا نامشخص شود، نتیجه همان‌جا ثبت و در این بایگانی دیده می‌شود."
            />
          </Card>
        ) : (
          <>
            <Card className="list-rise divide-y divide-line-soft overflow-hidden">
              {pageItems.map((event) => {
                const campaign = campaigns.find((c) => c.id === event.campaignId);
                const recipient = campaignRecipients.find((r) => r.id === event.recipientId);
                const status = STATUS_LABELS[event.resolutionStatus];
                const canRetry = event.type === 'SEND_FAILED' && event.recipientId && recipient?.submissionState === 'SEND_FAILED' && event.resolutionStatus === 'OPEN';
                return (
                  <div key={event.id} className="px-4 py-3.5">
                    <div className="flex items-start gap-3">
                      <DateTile date={event.at.slice(0, 10)} tone="tools" size="sm" className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="ltr text-[14px] font-semibold">{formatPhone(event.phoneNormalized ?? event.phoneOriginal)}</p>
                              <Badge tone={event.type === 'DELIVERY_FAILED' || event.type === 'SEND_FAILED' ? 'error' : 'warning'}>
                                {ARCHIVE_TYPE_LABELS[event.type]}
                              </Badge>
                              <Badge tone={status.tone}>{status.label}</Badge>
                            </div>
                            <p className="mt-1 text-[14px] leading-6 text-muted">
                              {event.rowNumber != null ? `ردیف ${digitsFa(event.rowNumber)} • ` : ''}
                              {event.carrier || 'سیم‌کارت نامشخص'} • {formatJalali(event.at, true)}
                            </p>
                          </div>
                          {campaign && (
                            <Link to={`/campaigns/${campaign.id}`} className="max-w-[180px] truncate text-[14px] text-tools hover:underline">
                              {campaign.title || 'کمپین بدون عنوان'}
                            </Link>
                          )}
                        </div>
                        <p className="mt-2 rounded-[12px] bg-tools-soft/50 px-3 py-2 text-[14px] leading-6 text-ink/80">{event.reason}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                          {event.errorCode && <span className="ltr rounded-full bg-tools-soft px-2 py-0.5 text-tools">{event.errorCode}</span>}
                          {event.attemptId && <span className="ltr">تلاش: {event.attemptId.slice(-8)}</span>}
                          {event.retryHistory.length > 0 && <span>{digitsFa(event.retryHistory.length)} تلاش دوباره ثبت‌شده</span>}
                          <div className="mr-auto flex flex-wrap gap-1.5">
                            {canRetry && (
                              <button
                                type="button"
                                onClick={() => {
                                  const result = retryRecipient(event.recipientId!);
                                  if (result.ok) notify('گیرنده دوباره در صف قرار گرفت؛ تلاش تازه با شناسه جدید ثبت می‌شود.', 'success');
                                  else notify(result.error ?? 'تلاش دوباره ممکن نیست.', 'error');
                                }}
                                className="inline-flex min-h-[44px] items-center gap-1 rounded-[12px] border border-tools/30 px-2.5 text-[14px] font-medium text-tools transition hover:bg-tools-soft"
                              >
                                <RotateCcw size={12} /> تلاش دوباره کنترل‌شده
                              </button>
                            )}
                            {event.resolutionStatus === 'OPEN' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => resolveArchiveEvent(event.id, 'RESOLVED')}
                                  className="inline-flex min-h-[44px] items-center gap-1 rounded-[12px] border border-line px-2.5 text-[14px] text-ink/75 transition hover:border-tools/40"
                                >
                                  <CheckCircle2 size={12} /> بررسی شد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => resolveArchiveEvent(event.id, 'IGNORED')}
                                  className="inline-flex min-h-[44px] items-center rounded-[12px] border border-line px-2.5 text-[14px] text-muted transition hover:border-tools/40"
                                >
                                  نادیده گرفتن
                                </button>
                              </>
                            )}
                            {event.resolutionStatus !== 'OPEN' && event.resolutionStatus !== 'RETRIED' && (
                              <button
                                type="button"
                                onClick={() => resolveArchiveEvent(event.id, 'OPEN')}
                                className="inline-flex min-h-[44px] items-center gap-1 rounded-[12px] border border-line px-2.5 text-[14px] text-muted transition hover:border-tools/40"
                              >
                                <RefreshCw size={12} /> بازکردن دوباره
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </Card>
            {pageCount > 1 && (
              <div className="mt-3 flex items-center justify-between text-[14px] text-muted">
                <span>صفحه {digitsFa(currentPage + 1)} از {digitsFa(pageCount)}</span>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" disabled={currentPage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>قبلی</Button>
                  <Button size="sm" variant="outline" disabled={currentPage >= pageCount - 1} onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}>بعدی</Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
