import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Archive,
  BarChart3,
  BookOpen,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  Home,
  Inbox,
  Landmark,
  Lock,
  MessageSquare,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { BrandLockup, MakdanMark } from './Brand';
import { InstallBanner } from './InstallBanner';
import { UpdateModal } from './UpdateModal';
import { useApp } from '../store/AppStore';
import { checkForUpdate, DEFAULT_UPDATE_URL } from '../services/updateService';
import type { RemoteVersion } from '../services/updateService';

/** Fixed five-tab navigation required across all main screens. */
const primary = [
  { to: '/', label: 'خانه', icon: Home, end: true },
  { to: '/contacts', label: 'مخاطبان', icon: Users },
  { to: '/campaigns', label: 'کمپین‌ها', icon: Send },
  { to: '/reports', label: 'گزارش‌ها', icon: BarChart3 },
  { to: '/settings', label: 'تنظیمات', icon: Settings },
];

const secondary = [
  { to: '/inbox', label: 'صندوق پیامک', icon: Inbox },
  { to: '/archive', label: 'بایگانی نتایج ناموفق', icon: Archive },
  { to: '/occasions', label: 'مناسبت‌ها و سررسید', icon: CalendarHeart },
  { to: '/sims', label: 'مدیریت سیم‌کارت', icon: Smartphone },
  { to: '/compliance', label: 'قواعد اپراتور', icon: ShieldCheck },
  { to: '/outbox', label: 'صندوق خروجی', icon: MessageSquare },
  { to: '/costs', label: 'تعرفه و هزینه', icon: Landmark },
  { to: '/guide', label: 'راهنما', icon: BookOpen },
  { to: '/privacy', label: 'حریم خصوصی و داده', icon: Lock },
];

export function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const { settings, conversations } = useApp();
  const [updateInfo, setUpdateInfo] = useState<RemoteVersion | null>(null);
  const [updateOpen, setUpdateOpen] = useState(false);
  const unread = conversations.reduce((sum, c) => sum + (c.archived ? 0 : c.unread), 0);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  useEffect(() => {
    const url = settings?.updateUrl || DEFAULT_UPDATE_URL;
    void checkForUpdate(url).then((r) => {
      if (r.available && r.info) {
        setUpdateInfo(r.info);
        setUpdateOpen(true);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-dvh bg-warm lg:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:right-4 focus:top-4 focus:z-50 focus:rounded-[10px] focus:bg-forest focus:px-3 focus:py-2 focus:text-[12px] focus:text-white"
      >
        پرش به محتوای اصلی
      </a>

      {/* desktop / tablet sidebar (right side in RTL) */}
      <aside
        className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-l border-line bg-card/85 backdrop-blur lg:flex
          ${collapsed ? 'w-[84px]' : 'w-[264px]'} transition-[width] duration-200`}
      >
        <div className={`flex h-[78px] items-center ${collapsed ? 'justify-center' : 'px-5'} border-b border-line`}>
          {collapsed ? <MakdanMark size={36} /> : <BrandLockup />}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="ناوبری اصلی">
          <ul className="space-y-1">
            {primary.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `group flex h-11 items-center gap-3 rounded-[12px] px-3 text-[13.5px] font-medium transition
                     ${collapsed ? 'justify-center' : ''}
                     ${isActive ? 'bg-forest text-white shadow-[0_6px_16px_-12px_rgba(0,77,64,0.8)]' : 'text-ink/75 hover:bg-forest/[0.06]'}`
                  }
                  title={label}
                >
                  <Icon size={19} strokeWidth={1.8} className="shrink-0" />
                  {!collapsed && <span>{label}</span>}
                </NavLink>
              </li>
            ))}
          </ul>

          <div className="my-4 border-t border-line" />
          {!collapsed && <p className="px-3 pb-2 text-[10.5px] font-medium tracking-wide text-muted">ابزارهای کنترل</p>}
          <ul className="space-y-1">
            {secondary.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  className={({ isActive }) =>
                    `flex h-11 items-center gap-3 rounded-[12px] px-3 text-[13px] transition
                     ${collapsed ? 'justify-center' : ''}
                     ${isActive ? 'bg-evergreen/10 font-medium text-evergreen' : 'text-ink/70 hover:bg-forest/[0.06]'}`
                  }
                  title={label}
                >
                  <Icon size={18} strokeWidth={1.8} className="shrink-0" />
                  {!collapsed && <span className="flex-1">{label}</span>}
                  {!collapsed && to === '/inbox' && unread > 0 && (
                    <span className="ltr rounded-full bg-gold/20 px-1.5 text-[10px] font-semibold text-[#7a5a11]">{unread.toLocaleString('fa-IR')}</span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-line p-3">
          {!collapsed && (
            <div className="mb-2 rounded-[12px] bg-warm px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-evergreen">
                <Lock size={12} /> داده محلی
              </div>
              <p className="mt-1 text-[10.5px] leading-5 text-muted">
                اطلاعات مخاطبان و کمپین‌ها فقط روی این دستگاه ذخیره می‌شود.
              </p>
            </div>
          )}
          <button
            onClick={() => setCollapsed((v) => !v)}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-[11px] border border-line text-[12px] text-muted hover:border-evergreen/40 hover:text-evergreen"
          >
            {collapsed ? <ChevronLeft size={16} /> : <><ChevronRight size={16} /> جمع کردن</>}
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* mobile top bar */}
        <header className="sticky top-0 z-30 border-b border-line bg-warm/92 backdrop-blur-md lg:hidden">
          <div className="flex h-16 items-center justify-between px-4">
            <BrandLockup />
            <Link
              to="/inbox"
              aria-label="صندوق پیامک"
              className="relative grid h-10 w-10 place-items-center rounded-[12px] border border-line bg-card text-evergreen"
            >
              <Inbox size={18} />
              {unread > 0 && (
                <span className="ltr absolute -left-1 -top-1 min-w-4 rounded-full bg-gold px-1 text-center text-[9px] font-bold text-night">
                  {unread.toLocaleString('fa-IR')}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1120px] px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-14 lg:pt-8" tabIndex={-1}>
          <InstallBanner />
          <Outlet />
        </main>

        {/* fixed mobile bottom nav */}
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/97 backdrop-blur-md lg:hidden" aria-label="ناوبری موبایل">
          <ul className="mx-auto grid max-w-lg grid-cols-5">
            {primary.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `relative flex h-[64px] flex-col items-center justify-center gap-1 text-[10.5px] transition
                     ${isActive ? 'font-semibold text-forest' : 'text-muted'}`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute top-0 h-[2.5px] w-7 rounded-b-full bg-gold" />}
                      <Icon size={20} strokeWidth={isActive ? 2.1 : 1.7} />
                      <span>{label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <UpdateModal open={updateOpen} info={updateInfo} forceUpdate={!!updateInfo?.forceUpdate} onClose={() => setUpdateOpen(false)} />
    </div>
  );
}

export function OverviewStat({
  label,
  value,
  hint,
  icon,
  accent = false,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div className={`rounded-card border p-3.5 ${accent ? 'border-forest bg-forest text-white' : 'border-line bg-card'}`}>
      <div className="flex items-center justify-between">
        <span className={`text-[11.5px] ${accent ? 'text-white/75' : 'text-muted'}`}>{label}</span>
        <span className={accent ? 'text-softgold' : 'text-evergreen/70'}>{icon}</span>
      </div>
      <div className={`mt-1.5 text-[20px] font-bold leading-7 ${accent ? 'text-white' : 'text-ink'}`}>{value}</div>
      {hint && <div className={`mt-0.5 text-[10.5px] ${accent ? 'text-white/65' : 'text-muted'}`}>{hint}</div>}
    </div>
  );
}

export function SimulationNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-[12px] border border-gold/30 bg-gold/[0.07] px-3 py-2.5">
      <Landmark size={15} className="mt-0.5 shrink-0 text-[#8A6B2C]" />
      <p className="text-[11.5px] leading-6 text-ink/80">{children}</p>
    </div>
  );
}
