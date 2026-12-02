import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Monitor,
  Moon,
  PiggyBank,
  Plus,
  Receipt,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import type { PageId, ThemePreference, WorkspaceData } from '../../types/spendguard';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatMoney } from '../../shared/currencies';
import { translateCountry } from '../../i18n';
import { ThemeToggle } from '../ui/ThemeToggle';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';

interface NavGroup {
  label: string;
  items: Array<{ id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

export const AppShell: React.FC<{
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  onOpenQuickTransaction: () => void;
  workspace: WorkspaceData;
  children: React.ReactNode;
}> = ({ activePage, onNavigate, onOpenQuickTransaction, workspace, children }) => {
  const { logout, apiFetch, setWorkspace } = useAuth();
  const { themePreference, resolvedTheme, setThemePreference } = useTheme();
  const { language, dict, t } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const headerPopoversRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!notifOpen && !profileOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (headerPopoversRef.current && !headerPopoversRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [notifOpen, profileOpen]);

  const navGroups: NavGroup[] = [
    {
      label: dict.nav.groups.overview,
      items: [{ id: 'dashboard', label: dict.nav.items.dashboard, icon: LayoutDashboard }],
    },
    {
      label: dict.nav.groups.accountsActivity,
      items: [
        { id: 'banking', label: dict.nav.items.banking, icon: CreditCard },
        { id: 'transactions', label: dict.nav.items.transactions, icon: ArrowLeftRight },
      ],
    },
    {
      label: dict.nav.groups.planning,
      items: [
        { id: 'budgets', label: dict.nav.items.budgets, icon: Sliders },
        { id: 'ai-manager', label: dict.nav.items.aiManager, icon: Sparkles },
        { id: 'goals', label: dict.nav.items.goals, icon: PiggyBank },
      ],
    },
    {
      label: dict.nav.groups.insightsTools,
      items: [
        { id: 'simulator', label: dict.nav.items.simulator, icon: TrendingUp },
        { id: 'bills-subs', label: dict.nav.items.billsSubs, icon: Receipt },
        { id: 'ask-spendguard', label: dict.nav.items.askAssistant, icon: MessageSquareText },
      ],
    },
    {
      label: language === 'ar' ? 'الحساب' : 'Account',
      items: [{ id: 'settings', label: dict.nav.items.settings, icon: Settings }],
    },
  ];

  const pageTitles: Record<PageId, { title: string; subtitle: string }> = {
    dashboard: { title: dict.nav.items.dashboard, subtitle: dict.nav.pageSubtitles.dashboard },
    banking: { title: dict.nav.items.banking, subtitle: dict.nav.pageSubtitles.banking },
    transactions: {
      title: dict.nav.items.transactions,
      subtitle: dict.nav.pageSubtitles.transactions,
    },
    budgets: { title: dict.nav.items.budgets, subtitle: dict.nav.pageSubtitles.budgets },
    'ai-manager': {
      title: dict.nav.items.aiManager,
      subtitle: dict.nav.pageSubtitles.aiManager,
    },
    goals: { title: dict.nav.items.goals, subtitle: dict.nav.pageSubtitles.goals },
    simulator: { title: dict.nav.items.simulator, subtitle: dict.nav.pageSubtitles.simulator },
    'bills-subs': { title: dict.nav.items.billsSubs, subtitle: dict.nav.pageSubtitles.billsSubs },
    'ask-spendguard': {
      title: dict.nav.items.askAssistant,
      subtitle: dict.nav.pageSubtitles.askAssistant,
    },
    settings: { title: dict.nav.items.settings, subtitle: dict.nav.pageSubtitles.settings },
  };

  const themeOptions: Array<{
    id: ThemePreference;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'light', label: dict.theme.lightMode, icon: Sun },
    { id: 'dark', label: dict.theme.darkMode, icon: Moon },
    { id: 'system', label: dict.theme.systemMode, icon: Monitor },
  ];

  const unreadAlerts = workspace.alerts.filter((a) => !a.isRead);
  const unreadNotifs = workspace.notifications.filter((n) => !n.isRead);
  const totalUnread = unreadAlerts.length + unreadNotifs.length;
  const pendingAllocCount = workspace.salaryAllocations.filter((a) => a.status === 'pending').length;

  const markAllRead = async () => {
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/notifications/read-all', {
        method: 'POST',
      });
      setWorkspace(res.workspace);
    } catch {
      // handled silently
    }
  };

  const pageMeta = pageTitles[activePage];
  const initials = (workspace.profile.fullName || workspace.profile.email || 'TH')
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderNavContent = () => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center gap-2.5 border-b border-[var(--sg-border)] shrink-0">
        <div className="w-8 h-8 rounded-lg bg-[#172B4D] dark:bg-[#1E3358] text-white flex items-center justify-center shrink-0">
          <ShieldCheck className="w-4 h-4 text-[#20BBD6]" />
        </div>
        <div className="flex items-baseline gap-1.5 min-w-0">
          <span className="text-[17px] font-bold tracking-tight text-[#172B4D] dark:text-[var(--sg-ink)] whitespace-nowrap">
            {language === 'ar' ? dict.brand.ar : dict.brand.en}
          </span>
          <span className="text-xs font-medium text-[var(--sg-muted)] whitespace-nowrap">
            {language === 'ar' ? dict.brand.en : dict.brand.ar}
          </span>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label={dict.nav.groups.overview}>
        {navGroups.map((group) => (
          <div key={group.label}>
            <div className="px-3 mb-1.5 text-[11px] font-semibold text-[var(--sg-muted)] tracking-wide">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-[13.5px] font-medium rounded-lg transition-colors text-start ${
                      isActive
                        ? 'bg-[var(--sg-accent-soft)] text-[var(--sg-accent-ink)]'
                        : 'text-[var(--sg-ink-secondary)] hover:text-[var(--sg-ink)] hover:bg-[var(--sg-hover)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[var(--sg-accent-ink)]' : 'text-[var(--sg-muted)]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'ai-manager' && pendingAllocCount > 0 && (
                      <span className="text-[11px] font-semibold text-[var(--sg-accent-ink)] tabular-nums shrink-0 whitespace-nowrap ltr-num">
                        {pendingAllocCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-[var(--sg-border)] shrink-0">
        <div className="p-3 rounded-lg bg-[var(--sg-subtle)] border border-[var(--sg-border)]">
          <div className="flex items-center justify-between text-xs text-[var(--sg-muted)]">
            <span>{dict.shell.totalBalance}</span>
            <span className="font-mono ltr-num">{workspace.profile.currency}</span>
          </div>
          <div className="text-base font-bold text-[var(--sg-ink)] tabular-nums mt-0.5 ltr-num">
            {formatMoney(workspace.analytics.totalAccountBalance, workspace.profile.currency, language)}
          </div>
          <div className="text-[11px] text-[var(--sg-muted)] mt-1">
            {dict.shell.safeTodayPrefix}{' '}
            <span className="font-semibold text-[var(--sg-ink)] tabular-nums ltr-num">
              {formatMoney(
                workspace.analytics.safeToSpend.remainingMonthlyDiscretionary,
                workspace.profile.currency,
                language
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--sg-bg)] text-[var(--sg-ink)] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:start-0 bg-[var(--sg-nav)] border-e border-[var(--sg-border)] z-30">
        {renderNavContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[var(--sg-nav)] h-full border-e border-[var(--sg-border)] z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 end-4 p-1.5 rounded-lg text-[var(--sg-muted)] hover:text-[var(--sg-ink)]"
              aria-label={dict.nav.closeMenu}
            >
              <X className="w-5 h-5" />
            </button>
            {renderNavContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:ps-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-[var(--sg-nav)] border-b border-[var(--sg-border)] px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ms-2 rounded-lg text-[var(--sg-ink-secondary)] hover:bg-[var(--sg-hover)]"
              aria-label={dict.nav.openMenu}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-semibold text-[var(--sg-ink)] truncate">
                {pageMeta.title}
              </h1>
              <p className="hidden md:block text-xs text-[var(--sg-muted)] truncate">
                {pageMeta.subtitle}
              </p>
            </div>
          </div>

          <div ref={headerPopoversRef} className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenQuickTransaction}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline">{dict.shell.recordExpenseOrIncome}</span>
              <span className="xl:hidden">{dict.common.add}</span>
            </button>

            <LanguageSwitcher />
            <ThemeToggle />

            {/* Notifications Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-lg border border-[var(--sg-border)] text-[var(--sg-ink-secondary)] hover:bg-[var(--sg-hover)] transition-colors"
                aria-label={
                  totalUnread > 0
                    ? t('shell.notificationsCount', { count: totalUnread })
                    : dict.shell.notifications
                }
              >
                <Bell className="w-4 h-4" />
                {totalUnread > 0 && (
                  <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC4C4C] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums ltr-num">
                    {totalUnread}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute end-0 mt-2 w-80 sm:w-96 bg-[var(--sg-card)] border border-[var(--sg-border)] rounded-xl shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--sg-border)] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[var(--sg-ink)]">
                      {dict.shell.notifications}
                    </span>
                    {totalUnread > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-xs font-medium text-[#2563EB] dark:text-blue-400 hover:underline"
                      >
                        {dict.shell.markAllRead}
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[var(--sg-border)]">
                    {workspace.alerts.length === 0 && workspace.notifications.length === 0 ? (
                      <div className="p-6 text-center text-sm text-[var(--sg-muted)]">
                        {dict.shell.noNotifications}
                      </div>
                    ) : (
                      <>
                        {workspace.alerts.slice(0, 6).map((alert) => (
                          <div
                            key={`alert-${alert.id}`}
                            className={`px-4 py-3 text-sm ${
                              alert.isRead ? 'opacity-60' : 'bg-[var(--sg-subtle)]/70'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--sg-ink)]">
                                {alert.title}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--sg-muted)] mt-0.5">{alert.message}</p>
                          </div>
                        ))}
                        {workspace.notifications.slice(0, 4).map((n) => (
                          <div
                            key={`notif-${n.id}`}
                            className={`px-4 py-3 text-sm ${n.isRead ? 'opacity-60' : ''}`}
                          >
                            <div className="font-medium text-[var(--sg-ink)]">{n.title}</div>
                            <p className="text-xs text-[var(--sg-muted)] mt-0.5">{n.body}</p>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 ps-1.5 pe-2.5 py-1.5 rounded-lg border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] transition-colors"
              >
                <span className="w-7 h-7 rounded-md bg-[#172B4D] dark:bg-[#1E3358] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {initials}
                </span>
                <span className="hidden md:inline text-xs font-medium text-[var(--sg-ink)] max-w-[120px] truncate">
                  {workspace.profile.fullName || workspace.profile.email}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--sg-muted)] shrink-0" />
              </button>

              {profileOpen && (
                <div className="absolute end-0 mt-2 w-64 bg-[var(--sg-card)] border border-[var(--sg-border)] rounded-xl shadow-xl py-1.5 z-40">
                  <div className="px-3.5 py-2.5 border-b border-[var(--sg-border)]">
                    <div className="text-xs font-semibold text-[var(--sg-ink)] truncate">
                      {workspace.profile.fullName}
                    </div>
                    <div className="text-[11px] text-[var(--sg-muted)] truncate ltr-num text-start">
                      {workspace.profile.email}
                    </div>
                    <div className="text-[11px] text-[var(--sg-ink-secondary)] mt-1">
                      {translateCountry(workspace.profile.country, language)} ·{' '}
                      <span className="ltr-num">{workspace.profile.currency}</span>
                    </div>
                  </div>

                  {/* Quick Theme Switcher */}
                  <div className="px-3.5 py-2.5 border-b border-[var(--sg-border)]">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--sg-muted)] mb-2">
                      <span>{dict.shell.themeLabel}</span>
                      <span>
                        {themePreference === 'system'
                          ? `${dict.theme.systemMode} (${
                              resolvedTheme === 'dark' ? dict.theme.darkMode : dict.theme.lightMode
                            })`
                          : themePreference === 'dark'
                            ? dict.theme.darkMode
                            : dict.theme.lightMode}
                      </span>
                    </div>
                    <div
                      className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--sg-subtle)]"
                      role="group"
                      aria-label={dict.theme.groupLabel}
                    >
                      {themeOptions.map((opt) => {
                        const Icon = opt.icon;
                        const active = themePreference === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setThemePreference(opt.id)}
                            className={`flex items-center justify-center gap-1 py-1.5 px-1.5 text-[10.5px] font-medium rounded-md transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-[var(--sg-card)] text-[var(--sg-ink)] shadow-sm'
                                : 'text-[var(--sg-muted)] hover:text-[var(--sg-ink)]'
                            }`}
                          >
                            <Icon className="w-3 h-3 shrink-0" />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('settings');
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[var(--sg-ink-secondary)] hover:text-[var(--sg-ink)] hover:bg-[var(--sg-hover)]"
                  >
                    <Settings className="w-3.5 h-3.5 shrink-0" />
                    <span>{dict.shell.settingsAndProfile}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#DC4C4C] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    <span>{dict.shell.signOut}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
