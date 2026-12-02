import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { AppShell } from './components/Layout/AppShell';
import { Modal, ToastBanner } from './components/ui/Primitives';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { AiMoneyManagerPage } from './pages/AiMoneyManagerPage';
import { AskSpendGuardPage } from './pages/AskSpendGuardPage';
import { AuthPages } from './pages/AuthPages';
import { BankingPage } from './pages/BankingPage';
import { BudgetPlannerPage, type BudgetsTab } from './pages/BudgetPages';
import { DashboardPage } from './pages/DashboardPage';
import { GoalsPage } from './pages/GoalsPage';
import { BillsAndSubscriptionsPage, type ObligationsTab } from './pages/ObligationsPages';
import { OnboardingPage } from './pages/OnboardingPage';
import { SettingsPage } from './pages/SettingsPage';
import { SimulatorPage, type FutureSavingsTab } from './pages/SimulatorPage';
import { TransactionsPage, type TransactionsTab } from './pages/TransactionsPage';
import { TRANSACTION_CATEGORIES } from './shared/currencies';
import { translateAccountName, translateApiError, translateCategory, translateSourceType } from './i18n';
import type { PageId, WorkspaceData } from './types/spendguard';

interface ToastState {
  type: 'success' | 'error' | 'info';
  message: string;
}

class WorkspaceErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('Unhandled workspace UI error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--sg-bg)] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[var(--sg-card)] border border-[var(--sg-border)] rounded-xl p-6 text-center space-y-3">
            <h2 className="text-base font-semibold text-[var(--sg-ink)]">Something went wrong</h2>
            <p className="text-sm text-[var(--sg-muted)]">
              An unexpected error interrupted this view. Reload to continue safely.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              <RefreshCw className="w-4 h-4" />
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ThakhiraWorkspace: React.FC = () => {
  const {
    user,
    authLoading,
    workspace,
    workspaceLoading,
    workspaceError,
    refreshWorkspace,
    setWorkspace,
    apiFetch,
    logout,
  } = useAuth();
  const { language, dict, t } = useLanguage();

  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [activeSubTab, setActiveSubTab] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<ToastState | null>(null);

  const navigateTo = useCallback((page: PageId, subTab?: string) => {
    setActivePage(page);
    setActiveSubTab(subTab);
  }, []);

  // Quick Add Expense / Income Modal state
  const [quickTxOpen, setQuickTxOpen] = useState(false);
  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [txAccountId, setTxAccountId] = useState<string>('');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState<string>('Groceries');
  const [txMerchant, setTxMerchant] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [txDesc, setTxDesc] = useState('');
  const [txCardSpend, setTxCardSpend] = useState(true);
  const [txSubmitting, setTxSubmitting] = useState(false);

  // Quick Add Paycheck / Bonus Modal state
  const [depositOpen, setDepositOpen] = useState(false);
  const [depSourceType, setDepSourceType] = useState<
    'salary' | 'bonus' | 'commission' | 'freelance' | 'other'
  >('salary');
  const [depAccountId, setDepAccountId] = useState<string>('');
  const [depAmount, setDepAmount] = useState('');
  const [depSourceName, setDepSourceName] = useState('');
  const [depDate, setDepDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [depDesc, setDepDesc] = useState('');
  const [depSubmitting, setDepSubmitting] = useState(false);

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', message: string) => {
      setToast({
        type,
        message: type === 'error' ? translateApiError(message, language) : message,
      });
    },
    [language]
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Keep default account IDs synchronized when workspace loads
  useEffect(() => {
    if (!workspace?.accounts.length) return;
    const primary = workspace.accounts.find((a) => a.isPrimary) ?? workspace.accounts[0];
    if (!txAccountId && primary) setTxAccountId(String(primary.id));
    if (!depAccountId && primary) setDepAccountId(String(primary.id));
  }, [workspace, txAccountId, depAccountId]);

  const handleOpenQuickTx = () => {
    const primary = workspace?.accounts.find((a) => a.isPrimary) ?? workspace?.accounts[0];
    if (primary) setTxAccountId(String(primary.id));
    setTxType('expense');
    setTxCategory('Groceries');
    setTxCardSpend(true);
    setTxDate(new Date().toISOString().slice(0, 10));
    setQuickTxOpen(true);
  };

  const handleOpenDepositIncome = () => {
    const primary = workspace?.accounts.find((a) => a.isPrimary) ?? workspace?.accounts[0];
    if (primary) setDepAccountId(String(primary.id));
    setDepSourceType('salary');
    if (!depSourceName) {
      setDepSourceName(language === 'ar' ? 'الراتب الشهري' : 'Monthly Salary');
    }
    setDepDate(new Date().toISOString().slice(0, 10));
    setDepositOpen(true);
  };

  const handleSubmitQuickTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(txAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      notify('error', dict.banking.errorValidAmount);
      return;
    }
    if (!txMerchant.trim()) {
      notify(
        'error',
        txType === 'income' ? dict.shell.sourcePlaceholder : dict.shell.merchantPlaceholder
      );
      return;
    }

    setTxSubmitting(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          accountId: txAccountId ? Number(txAccountId) : undefined,
          type: txType,
          amount: numericAmount,
          category: txType === 'income' && txCategory === 'Groceries' ? 'Salary & Income' : txCategory,
          merchantOrSource: txMerchant.trim(),
          description: txDesc.trim(),
          transactionDate: txDate,
          isCardTransaction: txType === 'expense' ? txCardSpend : false,
        }),
      });
      setWorkspace(res.workspace);
      setQuickTxOpen(false);
      setTxAmount('');
      setTxMerchant('');
      setTxDesc('');
      notify(
        'success',
        t('shell.toastTransactionSaved', {
          type: txType === 'income' ? dict.dashboard.incomeLabel : dict.transactions.expenses,
        })
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : dict.shell.errorPrefix);
    } finally {
      setTxSubmitting(false);
    }
  };

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(depAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      notify('error', dict.banking.errorValidAmount);
      return;
    }
    const sourceLabel =
      depSourceName.trim() || (language === 'ar' ? 'الراتب الشهري' : 'Monthly Salary');

    setDepSubmitting(true);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `dep-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/income/deposit', {
        method: 'POST',
        body: JSON.stringify({
          accountId: depAccountId ? Number(depAccountId) : undefined,
          amount: numericAmount,
          sourceType: depSourceType,
          sourceName: sourceLabel,
          description: depDesc.trim(),
          transactionDate: depDate,
          idempotencyKey,
        }),
      });
      setWorkspace(res.workspace);
      setDepositOpen(false);
      setDepAmount('');
      setDepDesc('');
      navigateTo('ai-manager');
      notify('success', dict.shell.toastIncomeRecorded);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : dict.shell.errorPrefix);
    } finally {
      setDepSubmitting(false);
    }
  };

  if (authLoading || (user && workspaceLoading && !workspace)) {
    return (
      <div className="min-h-screen bg-[var(--sg-bg)] flex flex-col items-center justify-center p-6">
        <div className="w-11 h-11 rounded-xl bg-[#172B4D] dark:bg-[#1E3358] text-white flex items-center justify-center mb-4">
          <ShieldCheck className="w-6 h-6 text-[#20BBD6]" />
        </div>
        <h1 className="text-base font-semibold text-[var(--sg-ink)]">{dict.common.loadingApp}</h1>
        <p className="text-sm text-[var(--sg-muted)] mt-1">{dict.brand.tagline}</p>
      </div>
    );
  }

  if (!user) {
    return <AuthPages />;
  }

  if (workspaceError && !workspace) {
    return (
      <div className="min-h-screen bg-[var(--sg-bg)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[var(--sg-card)] border border-[var(--sg-border)] rounded-xl p-6 text-center">
          <div className="w-10 h-10 rounded-lg bg-red-50 dark:bg-red-950/50 text-[#DC4C4C] dark:text-red-400 flex items-center justify-center mx-auto mb-3">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-[var(--sg-ink)]">
            {dict.common.couldNotLoad}
          </h2>
          <p className="text-sm text-[var(--sg-muted)] mt-1.5">
            {translateApiError(workspaceError, language)}
          </p>
          <div className="flex items-center justify-center gap-3 mt-5">
            <button
              type="button"
              onClick={() => refreshWorkspace()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              <RefreshCw className="w-4 h-4" />
              {dict.common.retry}
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="px-4 py-2 text-sm font-medium text-[var(--sg-ink-secondary)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg"
            >
              {dict.shell.signOut}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!workspace) {
    return null;
  }

  if (!workspace.profile.onboardingCompleted) {
    return (
      <>
        <OnboardingPage onComplete={() => navigateTo('dashboard')} />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return (
          <DashboardPage
            workspace={workspace}
            onNavigate={navigateTo}
            onOpenQuickTransaction={handleOpenQuickTx}
            onOpenDepositIncome={handleOpenDepositIncome}
          />
        );
      case 'banking':
        return <BankingPage workspace={workspace} onNotify={notify} />;
      case 'transactions': {
        const txTab: TransactionsTab =
          activeSubTab === 'income' || activeSubTab === 'calendar' ? activeSubTab : 'ledger';
        return (
          <TransactionsPage
            workspace={workspace}
            initialTab={txTab}
            onNavigate={navigateTo}
            onOpenQuickTransaction={handleOpenQuickTx}
            onNotify={notify}
          />
        );
      }
      case 'budgets': {
        const budgetTab: BudgetsTab = activeSubTab === 'compare' ? 'compare' : 'custom';
        return (
          <BudgetPlannerPage
            workspace={workspace}
            initialTab={budgetTab}
            onNotify={notify}
          />
        );
      }
      case 'ai-manager':
        return (
          <AiMoneyManagerPage workspace={workspace} onNavigate={navigateTo} onNotify={notify} />
        );
      case 'goals':
        return <GoalsPage workspace={workspace} onNotify={notify} />;
      case 'simulator': {
        const simTab: FutureSavingsTab = activeSubTab === 'reports' ? 'reports' : 'forecast';
        return (
          <SimulatorPage workspace={workspace} initialTab={simTab} onNotify={notify} />
        );
      }
      case 'bills-subs': {
        const obTab: ObligationsTab =
          activeSubTab === 'subscriptions' || activeSubTab === 'loans' ? activeSubTab : 'bills';
        return (
          <BillsAndSubscriptionsPage
            workspace={workspace}
            initialTab={obTab}
            onNotify={notify}
          />
        );
      }
      case 'ask-spendguard':
        return <AskSpendGuardPage workspace={workspace} onNotify={notify} />;
      case 'settings':
        return <SettingsPage workspace={workspace} onNotify={notify} />;
      default:
        return (
          <DashboardPage
            workspace={workspace}
            onNavigate={navigateTo}
            onOpenQuickTransaction={handleOpenQuickTx}
            onOpenDepositIncome={handleOpenDepositIncome}
          />
        );
    }
  };

  return (
    <>
      <AppShell
        activePage={activePage}
        onNavigate={(page) => navigateTo(page)}
        onOpenQuickTransaction={handleOpenQuickTx}
        workspace={workspace}
      >
        {renderPage()}
      </AppShell>

      {/* Quick Add Expense or Income Modal */}
      <Modal
        open={quickTxOpen}
        onClose={() => setQuickTxOpen(false)}
        title={dict.shell.quickAddTitle}
        subtitle={dict.shell.quickAddSubtitle}
      >
        <form onSubmit={handleSubmitQuickTx} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['expense', 'income'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => {
                  setTxType(kind);
                  if (kind === 'income') setTxCategory('Salary & Income');
                  else if (txCategory === 'Salary & Income') setTxCategory('Groceries');
                }}
                className={`py-2 text-sm font-semibold rounded-lg border transition-colors ${
                  txType === kind
                    ? kind === 'expense'
                      ? 'bg-red-50 border-[#DC4C4C] text-[#DC4C4C] dark:bg-red-950/45 dark:border-red-500/70 dark:text-red-300'
                      : 'bg-emerald-50 border-[#16A36A] text-[#16A36A] dark:bg-emerald-950/45 dark:border-emerald-500/70 dark:text-emerald-300'
                    : 'bg-[var(--sg-input)] border-[var(--sg-border)] text-[var(--sg-ink-secondary)] hover:bg-[var(--sg-hover)]'
                }`}
              >
                {kind === 'expense' ? dict.shell.expenseOption : dict.shell.incomeOption}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {t('shell.amountLabel', { currency: workspace.profile.currency })}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="45.50"
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums ltr-num"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.accountLabel}
              </label>
              <select
                value={txAccountId}
                onChange={(e) => setTxAccountId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              >
                {workspace.accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {translateAccountName(acc.accountName, language)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {txType === 'income' ? dict.shell.sourceLabel : dict.shell.merchantLabel}
              </label>
              <input
                type="text"
                value={txMerchant}
                onChange={(e) => setTxMerchant(e.target.value)}
                placeholder={
                  txType === 'income' ? dict.shell.sourcePlaceholder : dict.shell.merchantPlaceholder
                }
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.categoryLabel}
              </label>
              <select
                value={txCategory}
                onChange={(e) => setTxCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              >
                {TRANSACTION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {translateCategory(cat, language)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.dateLabel}
              </label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg ltr-num"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.notesLabel}
              </label>
              <input
                type="text"
                value={txDesc}
                onChange={(e) => setTxDesc(e.target.value)}
                placeholder={dict.shell.notesPlaceholder}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
              />
            </div>
          </div>

          {txType === 'expense' && (
            <label className="flex items-center gap-2 text-xs text-[var(--sg-ink-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={txCardSpend}
                onChange={(e) => setTxCardSpend(e.target.checked)}
                className="rounded border-[var(--sg-border-strong)] text-[#2563EB]"
              />
              <span>
                {language === 'ar'
                  ? 'مدفوعة ببطاقة ذخيرة الافتراضية (للتحقق من التجميد والحد اليومي)'
                  : 'Paid with your THAKHIRA debit card (checks card freeze & daily limits)'}
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setQuickTxOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[var(--sg-ink-secondary)] border border-[var(--sg-border)] rounded-lg hover:bg-[var(--sg-hover)]"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={txSubmitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50"
            >
              {txSubmitting ? dict.common.saving : dict.shell.saveTransaction}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Add Paycheck / Bonus Modal */}
      <Modal
        open={depositOpen}
        onClose={() => setDepositOpen(false)}
        title={dict.shell.addIncomeTitle}
        subtitle={dict.shell.addIncomeSubtitle}
      >
        <form onSubmit={handleSubmitDeposit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.incomeKind}
              </label>
              <select
                value={depSourceType}
                onChange={(e) =>
                  setDepSourceType(
                    e.target.value as 'salary' | 'bonus' | 'commission' | 'freelance' | 'other'
                  )
                }
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              >
                {(['salary', 'bonus', 'commission', 'freelance', 'other'] as const).map((st) => (
                  <option key={st} value={st}>
                    {translateSourceType(st, language)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {t('shell.amountLabel', { currency: workspace.profile.currency })}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={depAmount}
                onChange={(e) => setDepAmount(e.target.value)}
                placeholder="2800.00"
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums ltr-num"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.sourceName}
              </label>
              <input
                type="text"
                value={depSourceName}
                onChange={(e) => setDepSourceName(e.target.value)}
                placeholder={dict.shell.sourceNamePlaceholder}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.depositTo}
              </label>
              <select
                value={depAccountId}
                onChange={(e) => setDepAccountId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              >
                {workspace.accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {translateAccountName(acc.accountName, language)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.dateLabel}
              </label>
              <input
                type="date"
                value={depDate}
                onChange={(e) => setDepDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg ltr-num"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.notesLabel}
              </label>
              <input
                type="text"
                value={depDesc}
                onChange={(e) => setDepDesc(e.target.value)}
                placeholder={dict.shell.notesPlaceholder}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setDepositOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[var(--sg-ink-secondary)] border border-[var(--sg-border)] rounded-lg hover:bg-[var(--sg-hover)]"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={depSubmitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#16A36A] hover:bg-emerald-700 rounded-lg disabled:opacity-50"
            >
              {depSubmitting ? dict.common.saving : dict.shell.recordIncome}
            </button>
          </div>
        </form>
      </Modal>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <LanguageProvider>
          <WorkspaceErrorBoundary>
            <ThakhiraWorkspace />
          </WorkspaceErrorBoundary>
        </LanguageProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
