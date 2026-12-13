import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Plus, Send, Users } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Button, Card, EmptyState, PageHeader, Progress, SearchInput, SegmentedTabs } from '../components/ui';
import { CampaignStatusBadge } from '../components/status';
import { digitsFa, formatJalali, smsEstimate } from '../lib/format';
import { buildAudience, campaignProgress, evaluatePolicy, findPolicy } from '../lib/campaign';
import { SimulationNotice } from '../components/Layout';

const TABS = [
  { key: 'all', label: 'همه' },
  { key: 'draft', label: 'پیش‌نویس' },
  { key: 'scheduled', label: 'زمان‌بندی‌شده' },
  { key: 'running', label: 'در حال اجرا' },
  { key: 'completed', label: 'تکمیل‌شده' },
];

export default function CampaignsPage() {
  const { campaigns, contacts, sims, policies } = useApp();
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
        title="کمپین‌ها"
        subtitle="ساخت مرحله‌ای، بازبینی، تأیید نهایی و صف ارسال شبیه‌سازی‌شده"
        actions={
          <Link to="/campaigns/new">
            <Button size="sm" icon={<Plus size={16} />}>کمپین جدید</Button>
          </Link>
        }
      />

      <div className="space-y-3">
        <SimulationNotice>
          اجرای کمپین در این نسخه شبیه‌سازی است. هیچ پیامکی به شبکه اپراتور ارسال نمی‌شود.
        </SimulationNotice>
        <SearchInput value={query} onChange={setQuery} placeholder="جستجوی عنوان یا هدف کمپین…" />
        <SegmentedTabs tabs={TABS.map((t) => ({ ...t, count: counts[t.key] }))} value={tab} onChange={setTab} />
      </div>

      <div className="mt-4 space-y-2.5">
        {list.length === 0 ? (
          <Card>
            <EmptyState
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
          list.map((c) => {
            const sim = sims.find((s) => s.id === c.simId) ?? null;
            const analysis = buildAudience(c, contacts);
            const gate = evaluatePolicy(findPolicy(sim), analysis.eligible.length);
            return (
              <Link key={c.id} to={`/campaigns/${c.id}`} className="block">
                <Card className="p-4 transition hover:border-evergreen/35">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold">{c.title || 'بدون عنوان'}</p>
                      <p className="mt-0.5 line-clamp-1 text-[11.5px] text-muted">{c.purpose || 'بدون هدف ثبت‌شده'}</p>
                    </div>
                    <CampaignStatusBadge status={c.status} />
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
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
                      <div className="mb-1 flex items-center justify-between text-[10.5px] text-muted">
                        <span>پیشرفت شبیه‌سازی</span>
                        <span className="ltr">
                          {digitsFa(c.stats.sent + c.stats.failed)} / {digitsFa(c.stats.eligible)}
                        </span>
                      </div>
                      <Progress value={campaignProgress(c)} />
                    </div>
                  )}

                  {!gate.allowed && c.status !== 'completed' && c.status !== 'cancelled' && (
                    <p className="mt-2.5 rounded-[10px] bg-warning/[0.08] px-2.5 py-1.5 text-[10.5px] leading-5 text-[#8A6B2C]">
                      قاعده اپراتور: {gate.title}
                    </p>
                  )}
                </Card>
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
