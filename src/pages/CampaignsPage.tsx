import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Plus, Send, Users } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Button, Card, DateTile, EmptyState, PageHeader, Progress, SearchInput, SegmentedTabs } from '../components/ui';
import { CampaignStatusBadge } from '../components/status';
import { digitsFa, formatJalali, smsEstimate } from '../lib/format';
import { buildAudience, campaignProgress, evaluatePolicy, findPolicy } from '../lib/campaign';

const TABS = [
  { key: 'all', label: 'همه' },
  { key: 'draft', label: 'پیش‌نویس' },
  { key: 'scheduled', label: 'زمان‌بندی‌شده' },
  { key: 'running', label: 'در حال اجرا' },
  { key: 'completed', label: 'تکمیل‌شده' },
];

export default function CampaignsPage() {
  const { campaigns, contacts, sims, suppression } = useApp();
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    const base: Record<string, number> = { all: campaigns.length };
    ['draft', 'scheduled', 'running', 'completed'].forEach((k) => {
      base[k] = campaigns.filter((c) => (k === 'running' ? c.status === 'running' || c.status === 'paused' : c.status === k)).length;
    });
    return base;
  }, [campaigns]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return campaigns
      .filter((c) => {
        if (tab === 'all') return true;
        if (tab === 'running') return c.status === 'running' || c.status === 'paused';
        return c.status === tab;
      })
      .filter((c) => !q || `${c.title} ${c.purpose}`.toLowerCase().includes(q))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [campaigns, tab, query]);

  return (
    <div className="animate-fade">
      <PageHeader
        tone="campaigns"
        icon={<Send size={22} />}
        title="کمپین‌ها"
        subtitle="ساخت مرحله‌ای، بازبینی، تأیید نهایی و صف ارسال"
        actions={
          <>
            <Link to="/archive" className="hidden sm:block">
              <Button size="sm" variant="outline">بایگانی ناموفق</Button>
            </Link>
            <Link to="/campaigns/new">
              <Button size="sm" icon={<Plus size={16} />}>کمپین جدید</Button>
            </Link>
          </>
        }
      />

      <div className="space-y-3">
        <SearchInput value={query} onChange={setQuery} placeholder="جستجوی عنوان یا هدف کمپین…" />
        <SegmentedTabs
          tabs={TABS.map((t) => ({ ...t, count: counts[t.key], activeClass: 'bg-campaigns text-white' }))}
          value={tab}
          onChange={setTab}
        />
      </div>

      <div className="mt-4 space-y-2.5">
        {list.length === 0 ? (
          <Card>
            <EmptyState
              tone="campaigns"
              icon={<Send size={22} />}
              title="کمپینی در این وضعیت نیست"
              description="کمپین جدید را در هشت مرحله بسازید. هر مرحله ذخیره می‌شود و می‌توانید بعداً ادامه دهید."
              action={
                <Link to="/campaigns/new">
                  <Button size="sm" icon={<Plus size={15} />}>ساخت کمپین</Button>
                </Link>
              }
            />
          </Card>
        ) : (
          <div className="list-rise space-y-2.5">
            {list.map((c) => {
              const sim = sims.find((s) => s.id === c.simId) ?? null;
              const analysis = buildAudience(c, contacts, suppression);
              const gate = evaluatePolicy(findPolicy(sim), analysis.eligible.length);
              return (
                <Link key={c.id} to={`/campaigns/${c.id}`} className="block">
                  <Card className="relative overflow-hidden p-4 transition hover:border-campaigns/40 hover:shadow-card active:scale-[0.995]">
                    <span className="absolute inset-y-3 right-0 w-1 rounded-l-full bg-campaigns/70" aria-hidden />
                    <div className="flex items-start gap-3">
                      <DateTile date={c.schedule.startDate} tone="campaigns" size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-[16px] font-semibold">{c.title || 'بدون عنوان'}</p>
                            <p className="mt-0.5 line-clamp-1 text-[14px] text-muted">{c.purpose || 'بدون هدف ثبت‌شده'}</p>
                          </div>
                          <CampaignStatusBadge status={c.status} />
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted">
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock size={12} /> {formatJalali(`${c.schedule.startDate}T${c.schedule.startTime}:00`)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users size={12} /> {digitsFa(analysis.eligible.length)} مخاطب واجد شرایط
                          </span>
                          <span className="ltr">{smsEstimate(c.messageText).segments} SMS</span>
                          <span>{sim ? `سیم ${sim.slot} — ${sim.operator}` : 'بدون سیم‌کارت'}</span>
                        </div>

                        {(c.status === 'running' || c.status === 'paused' || c.status === 'completed') && (
                          <div className="mt-3">
                            <div className="mb-1 flex items-center justify-between text-[14px] text-muted">
                              <span>پیشرفت صف</span>
                              <span className="ltr">
                                {digitsFa(c.stats.sent + c.stats.failed)} / {digitsFa(c.stats.eligible)}
                              </span>
                            </div>
                            <Progress
                              value={campaignProgress(c)}
                              tone="campaigns"
                              label={`پیشرفت ارسال کمپین «${c.title}»`}
                            />
                          </div>
                        )}

                        {!gate.allowed && c.status !== 'completed' && c.status !== 'cancelled' && (
                          <p className="mt-2.5 rounded-[12px] bg-warning/[0.08] px-2.5 py-1.5 text-[14px] leading-5 text-warning">
                            قاعده اپراتور: {gate.title}
                          </p>
                        )}
                      </div>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
