import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Archive,
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  CalendarHeart,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Home,
  Inbox,
  Landmark,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { BrandLockup, YarmakMark } from './Brand';
import { MobileBrandHeader, mobileHeaderActionClass } from './MobileBrandHeader';
import { Modal } from './ui';
import { useApp } from '../store/AppStore';
import { TONE_STYLE, sectionToneFor, type SectionTone } from './tones';
import { businessToolsEnabled, proToolsVisible } from '../lib/plan';
import { canProcessPlusQueue } from '../lib/sendQueue';
import { countDueFollowUps } from '../lib/followUps';

/** Fixed five-tab navigation required across all main screens. */
const primary = [
  { to: '/', label: 'خانه', icon: Home, end: true },
  { to: '/contacts', label: 'مخاطبان', icon: Users },
  { to: '/campaigns', label: 'کمپین‌ها', icon: Send },
  { to: '/reports', label: 'گزارش‌ها', icon: BarChart3 },
  { to: '/settings', label: 'تنظیمات', icon: Settings },
];

/** Simple Yarmak view: personal inbox, contacts, occasions and settings stay in the five tabs. */
const simplePrimary = [
  { to: '/', label: 'خانه', icon: Home, end: true },
  { to: '/inbox', label: 'پیام‌ها', icon: Inbox },
  { to: '/contacts', label: 'مخاطبان', icon: Users },
  { to: '/occasions', label: 'مناسبت‌ها', icon: CalendarHeart },
  { to: '/settings', label: 'تنظیمات', icon: Settings },
];

type NavItem = { to: string; label: string; icon: typeof Home; proOnly?: boolean };

/** One accent per section, used for nav, tabs and highlights. */
const SECTION_STYLE = TONE_STYLE;

const proSecondary: NavItem[] = [
  { to: '/followups', label: 'پیگیری‌های شخصی', icon: Bell, proOnly: true },
  { to: '/my-report', label: 'گزارش ساده', icon: BarChart3, proOnly: true },
];

/** Shared tool list for both modes, so the app keeps one navigation model. */
const commonTools: NavItem[] = [
  { to: '/queue', label: 'صف ارسال', icon: CalendarClock },
  ...proSecondary,
  { to: '/outbox', label: 'صندوق خروجی', icon: MessageSquare },
  { to: '/sims', label: 'مدیریت سیم‌کارت', icon: Smartphone },
];

/** Business-only tools live in a collapsed section instead of a separate app layout. */
const businessAdvanced: NavItem[] = [
  { to: '/inbox', label: 'صندوق پیامک', icon: Inbox },
  { to: '/archive', label: 'بایگانی ناموفق', icon: Archive },
  { to: '/occasions', label: 'مناسبت‌ها و سررسید', icon: CalendarHeart },
  { to: '/compliance', label: 'قواعد اپراتور', icon: ShieldCheck },
  { to: '/costs', label: 'تعرفه و هزینه', icon: Landmark },
];

const supportLinks: NavItem[] = [
  { to: '/guide', label: 'راهنما', icon: BookOpen },
  { to: '/privacy', label: 'حریم خصوصی و داده', icon: Lock },
];

export function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const { settings, conversations, inboxOf, followUps } = useApp();
  const now = new Date();
  const simpleMode = !businessToolsEnabled(settings, now);
  const primaryNav = simpleMode ? simplePrimary : primary;
  const showProTools = proToolsVisible(settings, now);
  const toolsNav = commonTools.filter((item) => !item.proOnly || showProTools);
  const dueFollowUps = countDueFollowUps(followUps, canProcessPlusQueue(settings, now), now);
  const activeConversations = conversations.filter((c) => !c.archived);
  const unread = activeConversations.reduce((sum, c) => sum + c.unread, 0);
  const priorityUnread = activeConversations.reduce(
    (sum, c) => sum + (inboxOf(c).priority ? c.unread : 0),
    0,
  );
  const isHome = location.pathname === '/';
  const isBrandedPage = isHome;
  const priorityBadge = priorityUnread > 99 ? '۹۹+' : priorityUnread.toLocaleString('fa-IR');

  useEffect(() => {
    window.scrollTo({ top: 0 });
    setMoreOpen(false);
  }, [location.pathname]);

  const badgeFor = (to: string) => {
    if (to === '/followups' && dueFollowUps > 0) return dueFollowUps.toLocaleString('fa-IR');
    if (to === '/inbox' && unread > 0) return unread.toLocaleString('fa-IR');
    return null;
  };

  const renderSideLink = (item: NavItem, compact = false) => {
    const { to, label, icon: Icon } = item;
    const badge = badgeFor(to);
    const tone: (typeof SECTION_STYLE)[SectionTone] = SECTION_STYLE[sectionToneFor(to)];
    return (
      <li key={to}>
        <NavLink
          to={to}
          className={({ isActive }) =>
            `relative flex min-h-[44px] items-center gap-3 rounded-[12px] px-3 py-2 text-[14px] transition
             ${collapsed ? 'justify-center' : ''}
             ${isActive ? `${tone.soft} font-semibold ${tone.text}` : 'text-ink hover:bg-forest/5'}`
          }
          title={label}
        >
          {({ isActive }) => (
            <>
              {isActive && <span aria-hidden className={`absolute inset-y-1.5 right-0 w-1 rounded-full ${tone.rail}`} />}
              <Icon size={20} strokeWidth={1.8} className={`shrink-0 ${isActive ? '' : tone.icon}`} />
              {!collapsed && !compact && <span className="min-w-0 flex-1 leading-6">{label}</span>}
              {!collapsed && badge && (
                <span
                  className={`ltr rounded-full px-2 py-0.5 text-[12px] font-semibold leading-5 ${
                    to === '/followups' ? 'bg-occasions-soft text-occasions' : 'bg-inbox-personal-soft text-inbox-personal'
                  }`}
                >
                  {badge}
                </span>
              )}
            </>
          )}
        </NavLink>
      </li>
    );
  };

  return (
    <div className="min-h-dvh bg-warm lg:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:right-4 focus:top-4 focus:z-50 focus:rounded-[10px] focus:bg-forest focus:px-4 focus:py-2 focus:text-[14px] focus:text-white"
      >
        پرش به محتوای اصلی
      </a>

      {/* desktop / tablet sidebar (right side in RTL) */}
      <aside
        className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-l border-line bg-card/90 backdrop-blur lg:flex
          ${collapsed ? 'w-[84px]' : 'w-[276px]'} transition-[width] duration-200`}
      >
        <div className={`flex h-[78px] items-center border-b border-line ${collapsed ? 'justify-center' : 'px-5'}`}>
          {collapsed ? <YarmakMark size={36} /> : <BrandLockup />}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="ناوبری اصلی">
          <ul className="space-y-1">
            {primaryNav.map(({ to, label, icon: Icon, end }) => {
              const tone = SECTION_STYLE[sectionToneFor(to)];
              return (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      `relative flex min-h-[46px] items-center gap-3 rounded-[12px] px-3 py-2 text-[15px] transition
                       ${collapsed ? 'justify-center' : ''}
                       ${isActive ? `${tone.soft} font-semibold ${tone.text}` : 'text-ink hover:bg-forest/5'}`
                    }
                    title={label}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span aria-hidden className={`absolute inset-y-1.5 right-0 w-1 rounded-full ${tone.rail}`} />}
                        <Icon size={20} strokeWidth={1.8} className={`shrink-0 ${isActive ? '' : tone.icon}`} />
                        {!collapsed && <span>{label}</span>}
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>

          <div className="my-4 border-t border-line" />
          {!collapsed && (
            <p className="px-3 pb-2 text-[12px] font-medium text-muted">ابزارها</p>
          )}
          <ul className="space-y-1">{toolsNav.map((item) => renderSideLink(item))}</ul>

          {!simpleMode && !collapsed && (
            <>
              <div className="my-3 border-t border-line-soft" />
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                aria-expanded={advancedOpen}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-[13px] font-medium text-muted hover:bg-forest/5 hover:text-ink"
              >
                <span>ابزارهای پیشرفته</span>
                <ChevronDown size={17} className={`transition ${advancedOpen ? 'rotate-180' : ''}`} />
              </button>
              {advancedOpen && <ul className="mt-1 space-y-1">{businessAdvanced.map((item) => renderSideLink(item))}</ul>}
            </>
          )}

          <div className="my-4 border-t border-line" />
          {!collapsed && (
            <p className="px-3 pb-2 text-[12px] font-medium text-muted">راهنما و داده</p>
          )}
          <ul className="space-y-1">{supportLinks.map((item) => renderSideLink(item))}</ul>
        </nav>

        <div className="border-t border-line p-3">
          {!collapsed && (
            <div className="mb-2 rounded-[12px] bg-warm px-3 py-3">
              <div className="flex items-center gap-1.5 text-[13px] font-medium text-evergreen-strong">
                <Lock size={14} /> داده محلی
              </div>
              <p className="mt-1 text-[12px] leading-6 text-muted">
                اطلاعات مخاطبان و پیام‌ها فقط روی این دستگاه ذخیره می‌شود.
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-line text-[13px] text-muted hover:border-evergreen/50 hover:text-evergreen"
          >
            {collapsed ? <ChevronLeft size={17} /> : <><ChevronRight size={17} /> جمع کردن</>}
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* mobile top bar */}
        {isHome ? (
          <MobileBrandHeader
            right={
              <Link to="/inbox?view=priority" aria-label="پیام‌های مهم" className={mobileHeaderActionClass}>
                <Bell size={21} strokeWidth={1.9} />
                {priorityUnread > 0 && (
                  <span className="ltr absolute -right-1 -top-1 inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-full bg-warning px-1 text-[12px] font-bold leading-none text-white">
                    {priorityBadge}
                  </span>
                )}
              </Link>
            }
            left={
              <div className="flex items-center gap-1.5">
                <Link to="/inbox/new" aria-label="پیام جدید" className={mobileHeaderActionClass}>
                  <Send size={20} strokeWidth={1.9} />
                </Link>
                <button
                  type="button"
                  aria-label="بیشتر"
                  onClick={() => setMoreOpen(true)}
                  className={mobileHeaderActionClass}
                >
                  <MoreHorizontal size={22} />
                </button>
              </div>
            }
          />
        ) : (
          <header className="sticky top-0 z-30 border-b border-line bg-warm/95 backdrop-blur-md lg:hidden">
            <div className="flex h-16 items-center justify-between gap-2 px-3">
              <BrandLockup />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="بیشتر"
                  onClick={() => setMoreOpen(true)}
                  className="relative grid h-11 w-11 place-items-center rounded-[12px] border border-line bg-card text-evergreen"
                >
                  <MoreHorizontal size={22} />
                </button>
                <Link
                  to="/inbox"
                  aria-label="صندوق پیامک"
                  className="relative grid h-11 w-11 place-items-center rounded-[12px] border border-line bg-card text-evergreen"
                >
                  <Inbox size={20} />
                  {unread > 0 && (
                    <span className="ltr absolute -left-1 -top-1 min-w-[18px] rounded-full bg-warning px-1 text-center text-[12px] font-bold leading-5 text-white">
                      {unread.toLocaleString('fa-IR')}
                    </span>
                  )}
                </Link>
              </div>
            </div>
          </header>
        )}

        <main
          id="main-content"
          className={`mx-auto w-full max-w-[1120px] ${
            isBrandedPage
              ? 'bg-forest px-0 pb-0 pt-0 lg:bg-transparent lg:px-8 lg:pb-14 lg:pt-8'
              : 'px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-14 lg:pt-8'
          }`}
          tabIndex={-1}
        >
          <Outlet />
        </main>

        {/* fixed mobile bottom nav: still five tabs; More lives in the header */}
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/97 backdrop-blur-md lg:hidden" aria-label="ناوبری موبایل">
          <ul className="mx-auto grid max-w-lg grid-cols-5">
            {primaryNav.map(({ to, label, icon: Icon, end }) => {
              const tone = SECTION_STYLE[sectionToneFor(to)];
              return (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      `relative flex min-h-[66px] flex-col items-center justify-center gap-0.5 px-1 py-1 text-[12px] leading-5 transition
                       ${isActive ? `font-semibold ${tone.text}` : 'text-muted'}`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={`grid h-9 w-9 place-items-center rounded-[11px] transition ${
                            isActive ? tone.tile : 'text-current'
                          }`}
                        >
                          <Icon size={22} strokeWidth={isActive ? 2.1 : 1.7} />
                        </span>
                        <span className="max-w-full truncate">{label}</span>
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="بیشتر" size="md">
        <div className="space-y-5 pb-2">
          <section aria-label="ابزارها">
            <h3 className="mb-2 text-[14px] font-semibold text-muted">ابزارها</h3>
            <ul className="space-y-1">
              {toolsNav.map(({ to, label, icon: Icon }) => {
                const badge = badgeFor(to);
                const active = location.pathname === to;
                const tone = SECTION_STYLE[sectionToneFor(to)];
                return (
                  <li key={to}>
                    <Link
                      to={to}
                      onClick={() => setMoreOpen(false)}
                      className={`flex min-h-[48px] items-center gap-3 rounded-[12px] px-3 py-2.5 text-[15px] transition ${
                        active ? `${tone.soft} font-semibold ${tone.text}` : 'text-ink hover:bg-warm'
                      }`}
                    >
                      <Icon size={21} strokeWidth={1.8} className={`shrink-0 ${tone.icon}`} />
                      <span className="min-w-0 flex-1">{label}</span>
                      {badge && (
                        <span
                          className={`ltr rounded-full px-2 py-0.5 text-[12px] font-semibold ${
                            to === '/followups' ? 'bg-occasions-soft text-occasions' : 'bg-inbox-personal-soft text-inbox-personal'
                          }`}
                        >
                          {badge}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          {!simpleMode && (
            <section aria-label="ابزارهای پیشرفته">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                aria-expanded={advancedOpen}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[12px] py-2 text-[14px] font-semibold text-muted hover:text-ink"
              >
                <span>ابزارهای پیشرفته</span>
                <ChevronDown size={18} className={`transition ${advancedOpen ? 'rotate-180' : ''}`} />
              </button>
              {advancedOpen && (
                <ul className="mt-1 space-y-1">
                  {businessAdvanced.map(({ to, label, icon: Icon }) => {
                    const tone = SECTION_STYLE[sectionToneFor(to)];
                    return (
                      <li key={to}>
                        <Link
                          to={to}
                          onClick={() => setMoreOpen(false)}
                          className={`flex min-h-[48px] items-center gap-3 rounded-[12px] px-3 py-2.5 text-[15px] transition ${
                            location.pathname === to ? `${tone.soft} font-semibold ${tone.text}` : 'text-ink hover:bg-warm'
                          }`}
                        >
                          <Icon size={21} strokeWidth={1.8} className={`shrink-0 ${tone.icon}`} />
                          <span className="min-w-0 flex-1">{label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          <section aria-label="راهنما و داده">
            <h3 className="mb-2 text-[14px] font-semibold text-muted">راهنما و داده</h3>
            <ul className="space-y-1">
              {supportLinks.map(({ to, label, icon: Icon }) => {
                const tone = SECTION_STYLE[sectionToneFor(to)];
                return (
                  <li key={to}>
                    <Link
                      to={to}
                      onClick={() => setMoreOpen(false)}
                      className="flex min-h-[48px] items-center gap-3 rounded-[12px] px-3 py-2.5 text-[15px] text-ink transition hover:bg-warm"
                    >
                      <Icon size={21} strokeWidth={1.8} className={`shrink-0 ${tone.icon}`} />
                      <span className="min-w-0 flex-1">{label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </Modal>
    </div>
  );
}

export function SimulationNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[12px] border border-warning/30 bg-warning/[0.07] px-3.5 py-3">
      <Landmark size={18} className="mt-1 shrink-0 text-warning" />
      <p className="text-[14px] leading-7 text-ink">{children}</p>
    </div>
  );
}
