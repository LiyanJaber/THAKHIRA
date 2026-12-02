import React, { useMemo } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CreditCard,
  PiggyBank,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Card,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
  EmptyState,
  SectionHeader,
  StatusLabel,
} from '../components/ui/Primitives';
import { useLanguage } from '../context/LanguageContext';
import { translateCategory } from '../i18n';
import { convertCurrency, formatDateLocalized, formatMoney } from '../shared/currencies';
import type { PageId, WorkspaceData } from '../types/spendguard';

export const DashboardPage: React.FC<{
  workspace: WorkspaceData;
  onNavigate: (page: PageId, subTab?: string) => void;
  onOpenQuickTransaction: () => void;
  onOpenDepositIncome: () => void;
}> = ({ workspace, onNavigate, onOpenQuickTransaction, onOpenDepositIncome }) => {
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const cur = workspace.profile.currency;
  const a = workspace.analytics;
  const pendingAlloc = workspace.salaryAllocations.find((x) => x.status === 'pending');

  const activeBudget =
    workspace.budgets.find((b) => b.planType === (workspace.preferences?.activeBudgetMode || 'ai')) ??
    workspace.budgets[0];
  const activeBudgetLimit = activeBudget ? Number.parseFloat(activeBudget.totalLimit) : 0;
  const remainingBudget = Math.max(0, activeBudgetLimit - a.monthlyExpensesThisMonth);
  const budgetPct =
    activeBudgetLimit > 0
      ? Math.min(100, Math.round((a.monthlyExpensesThisMonth / activeBudgetLimit) * 100))
      : 0;

  const unpaidBills = workspace.bills.filter((b) => !b.isPaid).slice(0, 4);
  const upcomingTotal = workspace.bills
    .filter((b) => !b.isPaid)
    .reduce((sum, b) => sum + convertCurrency(Number.parseFloat(b.amount) || 0, b.currency, cur), 0);
  const recentTx = workspace.transactions.slice(0, 5);
  const unreadAlerts = workspace.alerts.filter((al) => !al.isRead);

  // Simple chart 1: Income vs Expenses this month
  const incomeVsSpendData = useMemo(
    () => [
      {
        name: isAr ? 'الدخل الوارد' : 'Money coming in',
        amount: a.effectiveMonthlyIncome,
        fill: '#16A36A',
      },
      {
        name: isAr ? 'المصروفات' : 'Money spent',
        amount: a.monthlyExpensesThisMonth,
        fill: '#2563EB',
      },
      {
        name: isAr ? 'المدخرات' : 'Money saved',
        amount: a.currentMonthlySavings,
        fill: '#20BBD6',
      },
    ],
    [a.effectiveMonthlyIncome, a.monthlyExpensesThisMonth, a.currentMonthlySavings, isAr]
  );

  // Simple chart 2: Top spending categories this month
  const topCategoriesData = useMemo(() => {
    return Object.entries(a.categoryTotalsThisMonth)
      .filter(([, value]) => value > 0)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 5)
      .map(([category, amount]) => ({
        category,
        label: translateCategory(category, language),
        amount,
      }));
  }, [a.categoryTotalsThisMonth, language]);

  const firstName = (workspace.profile.fullName || (isAr ? 'بك' : 'there')).split(' ')[0];
  const savingsTargetTotal = workspace.savingsGoals.reduce(
    (sum, g) => sum + Number.parseFloat(g.targetAmount),
    0
  );
  const savingsSavedTotal = workspace.savingsGoals.reduce(
    (sum, g) => sum + Number.parseFloat(g.currentAmount),
    0
  );
  const overallGoalPct =
    savingsTargetTotal > 0 ? Math.min(100, Math.round((savingsSavedTotal / savingsTargetTotal) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Greeting + Simple Everyday Actions */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--sg-ink)] tracking-tight">
            {isAr ? `مرحباً بعودتك، ${firstName}` : `Welcome back, ${firstName}`}
          </h2>
          <p className="text-sm text-[var(--sg-muted)] mt-0.5">
            {isAr
              ? `إليك ملخص أموالك بعملة ${cur}. تتحدّث الميزانيات والتحليلات تلقائياً عند كل تعديل.`
              : `Here is your money at a glance in ${cur}. All budgets and insights update automatically when you make changes.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenDepositIncome}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[var(--sg-brand-navy)] hover:bg-[var(--sg-brand-navy-hover)] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Wallet className="w-4 h-4 text-[#20BBD6]" />
            {isAr ? 'إيداع راتب' : 'Deposit Paycheck'}
          </button>
          <button
            type="button"
            onClick={onOpenQuickTransaction}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--sg-ink)] bg-[var(--sg-card)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {isAr ? 'إضافة مصروف' : 'Add Expense'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ask-spendguard')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--sg-accent-ink)] bg-[var(--sg-accent-soft)] hover:opacity-90 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            {dict.nav.items.askAssistant}
          </button>
        </div>
      </div>

      {/* Attention Banner: Pending Paycheck Split */}
      {pendingAlloc && (
        <Card className="p-5 bg-[var(--sg-accent-soft)]/80 border-[var(--sg-accent)]/35">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sg-accent-ink)]">
                <Sparkles className="w-4 h-4" />
                <span>
                  {isAr ? 'اقتراح توزيع جاهز' : 'Suggested Split Ready'} ·{' '}
                  {pendingAlloc.allocationKind === 'bonus'
                    ? isAr
                      ? 'إيداع مكافأة'
                      : 'Bonus Deposit'
                    : isAr
                      ? 'إيداع راتب'
                      : 'Paycheck Deposit'}
                </span>
              </div>
              <p className="text-sm font-semibold text-[var(--sg-ink)]">
                {isAr ? (
                  <>
                    استلمت{' '}
                    <span className="ltr-num">
                      {formatMoney(pendingAlloc.totalAmount, pendingAlloc.currency, language)}
                    </span>
                    . راجع المبلغ المخصص للفواتير مقابل ما يُنقل إلى الادخار.
                  </>
                ) : (
                  <>
                    You received{' '}
                    <span className="ltr-num">
                      {formatMoney(pendingAlloc.totalAmount, pendingAlloc.currency, language)}
                    </span>
                    . Review how much to keep for bills vs. move into savings.
                  </>
                )}
              </p>
              <p className="text-xs text-[var(--sg-ink-secondary)]">{pendingAlloc.aiSummary}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('ai-manager')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {dict.dashboard.reviewSplit}
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          </div>
        </Card>
      )}

      {/* 4 Core Plain-Language Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-5">
          <div className="text-xs font-medium text-[var(--sg-muted)]">
            {isAr ? 'الأموال في حساباتك' : 'Money in your accounts'}
          </div>
          <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-1.5">
            {formatMoney(a.totalAccountBalance, cur, language)}
          </div>
          <p className="text-xs text-[var(--sg-muted)] mt-2">
            {isAr
              ? 'الإجمالي عبر الحساب اليومي وحسابات الادخار والطوارئ.'
              : 'Total across everyday, savings, and emergency accounts.'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="text-xs font-medium text-[var(--sg-muted)]">
            {isAr ? 'المتاح للإنفاق بأمان' : 'Money available to spend'}
          </div>
          <div className="ltr-num text-2xl font-bold text-[#2563EB] dark:text-blue-400 tabular-nums mt-1.5">
            {formatMoney(a.safeToSpend.remainingMonthlyDiscretionary, cur, language)}
          </div>
          <p className="text-xs text-[var(--sg-muted)] mt-2">
            {isAr ? (
              <>
                حوالي{' '}
                <strong className="ltr-num text-[var(--sg-ink)] tabular-nums">
                  {formatMoney(a.safeToSpend.safeToSpendToday, cur, language)}/يوم
                </strong>{' '}
                بعد الفواتير واحتياطي الأمان.
              </>
            ) : (
              <>
                About{' '}
                <strong className="ltr-num text-[var(--sg-ink)] tabular-nums">
                  {formatMoney(a.safeToSpend.safeToSpendToday, cur, language)}/day
                </strong>{' '}
                after bills and your safety buffer.
              </>
            )}
          </p>
        </Card>

        <Card className="p-5">
          <div className="text-xs font-medium text-[var(--sg-muted)]">
            {isAr ? 'المصروف هذا الشهر' : 'Money spent this month'}
          </div>
          <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-1.5">
            {formatMoney(a.monthlyExpensesThisMonth, cur, language)}
          </div>
          <p className="text-xs text-[var(--sg-muted)] mt-2">
            {activeBudgetLimit > 0
              ? isAr
                ? `متبقٍ ${formatMoney(remainingBudget, cur, language)} في ميزانيتك الشهرية.`
                : `${formatMoney(remainingBudget, cur, language)} left in your monthly budget.`
              : isAr
                ? 'حدّد سقفاً للميزانية لمتابعة المتبقي.'
                : 'Set a budget limit to track remaining room.'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="text-xs font-medium text-[var(--sg-muted)]">
            {isAr ? 'الأموال المدخرة' : 'Money saved'}
          </div>
          <div className="ltr-num text-2xl font-bold text-[#16A36A] dark:text-emerald-400 tabular-nums mt-1.5">
            {formatMoney(a.totalSavingsBalance, cur, language)}
          </div>
          <p className="text-xs text-[var(--sg-muted)] mt-2">
            {isAr
              ? `يشمل ${formatMoney(a.emergencyBalance, cur, language)} في احتياطي الطوارئ.`
              : `Includes ${formatMoney(a.emergencyBalance, cur, language)} in your rainy-day reserve.`}
          </p>
        </Card>
      </div>

      {/* Safe-to-Spend Clarity + Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="p-6 lg:col-span-5 flex flex-col justify-between">
          <div>
            <SectionHeader
              title={isAr ? 'تفاصيل الحد الآمن للإنفاق' : 'Safe to Spend Breakdown'}
              subtitle={
                isAr
                  ? 'نحجز الفواتير القادمة واحتياطي الأمان أولاً حتى لا تتجاوز حدك دون قصد'
                  : 'We set aside your upcoming bills and safety buffer first so you never overspend by accident'
              }
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('banking')}
                  className="text-xs font-semibold text-[var(--sg-accent-ink)] hover:underline whitespace-nowrap"
                >
                  {isAr ? 'حساباتي' : 'My Account'}
                </button>
              }
            />

            <div className="grid grid-cols-2 gap-3 pb-4 border-b border-[var(--sg-border)]">
              <div>
                <div className="text-xs text-[var(--sg-muted)]">
                  {isAr ? 'الإنفاق اليومي الآمن' : 'Safe daily spending'}
                </div>
                <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-0.5">
                  {formatMoney(a.safeToSpend.safeToSpendToday, cur, language)}
                </div>
                <div className="text-[11px] text-[var(--sg-muted)]">
                  {isAr
                    ? `لـ ${a.safeToSpend.remainingDaysInMonth} يوماً قادمة`
                    : `for the next ${a.safeToSpend.remainingDaysInMonth} days`}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--sg-muted)]">
                  {isAr ? 'الإنفاق الأسبوعي الآمن' : 'Safe weekly spending'}
                </div>
                <div className="ltr-num text-2xl font-bold text-[#2563EB] dark:text-blue-400 tabular-nums mt-0.5">
                  {formatMoney(a.safeToSpend.suggestedWeeklyAllowance, cur, language)}
                </div>
                <div className="text-[11px] text-[var(--sg-muted)]">
                  {isAr ? 'الوتيرة الأسبوعية المقترحة' : 'recommended weekly pace'}
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex justify-between gap-2 text-[var(--sg-ink-secondary)]">
                <span>{isAr ? 'رصيد الحساب اليومي' : 'Everyday account balance'}</span>
                <span className="ltr-num font-mono tabular-nums font-medium text-[var(--sg-ink)]">
                  {formatMoney(a.safeToSpend.mainAvailableBalance, cur, language)}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-[var(--sg-ink-secondary)]">
                <span>
                  {isAr
                    ? 'محجوز للفواتير القادمة (30 يوماً)'
                    : 'Reserved for upcoming bills (next 30 days)'}
                </span>
                <span className="ltr-num font-mono tabular-nums text-[#DC4C4C] dark:text-red-400">
                  −{formatMoney(a.safeToSpend.upcomingUnpaidBills, cur, language)}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-[var(--sg-ink-secondary)]">
                <span>
                  {isAr ? 'محجوز لأقساط القروض الشهرية' : 'Reserved for monthly loan payments'}
                </span>
                <span className="ltr-num font-mono tabular-nums text-[#DC4C4C] dark:text-red-400">
                  −{formatMoney(a.safeToSpend.monthlyDebtInstallments, cur, language)}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-[var(--sg-ink-secondary)]">
                <span>{isAr ? 'احتياطي الأمان المحمي' : 'Your chosen safety buffer'}</span>
                <span className="ltr-num font-mono tabular-nums text-[var(--sg-muted)]">
                  −{formatMoney(a.safeToSpend.minBalanceBuffer, cur, language)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[var(--sg-border)] flex items-center justify-between">
            <div>
              <div className="text-xs text-[var(--sg-muted)]">
                {dict.dashboard.financialHealthScore}
              </div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="ltr-num text-lg font-bold text-[var(--sg-ink)] tabular-nums">
                  {a.healthScore.score} / 100
                </span>
                <StatusLabel
                  tone={
                    a.healthScore.score >= 75
                      ? 'success'
                      : a.healthScore.score >= 50
                        ? 'warning'
                        : 'error'
                  }
                  label={
                    a.healthScore.score >= 75
                      ? dict.dashboard.strong
                      : a.healthScore.score >= 50
                        ? dict.dashboard.steady
                        : dict.dashboard.needsAttention
                  }
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('simulator', 'reports')}
              className="text-xs font-semibold text-[var(--sg-accent-ink)] hover:underline whitespace-nowrap"
            >
              {isAr ? 'معرفة السبب' : 'See why'}
            </button>
          </div>
        </Card>

        {/* Analytics Charts */}
        <Card className="p-6 lg:col-span-7 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Chart 1: Income vs Expenses */}
            <div>
              <h3 className="text-sm font-semibold text-[var(--sg-ink)]">
                {isAr ? 'هذا الشهر: الوارد مقابل الصادر' : 'This Month: In vs. Out'}
              </h3>
              <p className="text-xs text-[var(--sg-muted)] mt-0.5 mb-3">
                {isAr
                  ? `دخلت ${formatMoney(a.effectiveMonthlyIncome, cur, language)} وأنفقت ${formatMoney(a.monthlyExpensesThisMonth, cur, language)} حتى الآن.`
                  : `You brought in ${formatMoney(a.effectiveMonthlyIncome, cur, language)} and spent ${formatMoney(a.monthlyExpensesThisMonth, cur, language)} so far.`}
              </p>
              <div className="h-48 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={incomeVsSpendData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--sg-chart-grid)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: 'var(--sg-chart-tick)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--sg-chart-tick)' }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                    />
                    <Tooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                      formatter={(v) => formatMoney(Number(v), cur, language)}
                    />
                    <Bar dataKey="amount" radius={[6, 6, 0, 0]}>
                      {incomeVsSpendData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Top Spending Categories */}
            <div>
              <h3 className="text-sm font-semibold text-[var(--sg-ink)]">
                {isAr ? 'أين ذهبت أموالك؟' : 'Where Your Money Went'}
              </h3>
              <p className="text-xs text-[var(--sg-muted)] mt-0.5 mb-3">
                {topCategoriesData.length > 0
                  ? isAr
                    ? `أكبر بند إنفاق هذا الشهر هو ${topCategoriesData[0].label}.`
                    : `Your biggest spending area this month is ${topCategoriesData[0].label}.`
                  : isAr
                    ? 'أضف مصروفاً لعرض أعلى فئات الإنفاق.'
                    : 'Add an expense to see your top spending categories.'}
              </p>
              {topCategoriesData.length === 0 ? (
                <div className="h-48 flex items-center justify-center rounded-lg bg-[var(--sg-subtle)] border border-dashed border-[var(--sg-border-strong)] text-xs text-[var(--sg-muted)] px-4 text-center">
                  {dict.dashboard.noExpensesYet}
                </div>
              ) : (
                <div className="space-y-3 pt-1">
                  {topCategoriesData.map((item) => {
                    const maxVal = Math.max(1, topCategoriesData[0].amount);
                    const widthPct = Math.max(8, Math.round((item.amount / maxVal) * 100));
                    return (
                      <div key={item.category}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="font-medium text-[var(--sg-ink)] truncate pe-2">
                            {item.label}
                          </span>
                          <span className="ltr-num font-mono font-semibold text-[var(--sg-ink)] tabular-nums shrink-0">
                            {formatMoney(item.amount, cur, language)}
                          </span>
                        </div>
                        <div className="h-2 bg-[var(--sg-subtle)] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#2563EB] dark:bg-blue-500 rounded-full"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Plain-Language Conclusions */}
          <div className="pt-4 border-t border-[var(--sg-border)]">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-[var(--sg-ink)]">
                {isAr ? 'ماذا تعني أرقامك؟' : 'What Your Numbers Mean'}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('simulator')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sg-accent-ink)] hover:underline whitespace-nowrap"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                {isAr ? 'استعرض التوفير المستقبلي' : 'See Future Savings'}
              </button>
            </div>
            {a.plainLanguageConclusions.length === 0 ? (
              <p className="text-xs text-[var(--sg-muted)]">
                {isAr
                  ? 'واصل تسجيل الدخل والمصروفات للحصول على استنتاجات مخصصة بلغة واضحة.'
                  : 'Keep recording income and expenses to unlock personalized plain-language insights.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {a.plainLanguageConclusions.slice(0, 2).map((c, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-[var(--sg-subtle)] border border-[var(--sg-border)] text-xs"
                  >
                    <div
                      className={`font-semibold ${
                        c.tone === 'warning'
                          ? 'text-[#B45309] dark:text-amber-400'
                          : c.tone === 'success'
                            ? 'text-[#16A36A] dark:text-emerald-400'
                            : 'text-[var(--sg-ink)]'
                      }`}
                    >
                      {c.title}
                    </div>
                    <p className="text-[var(--sg-ink-secondary)] mt-0.5 leading-relaxed">{c.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Middle Row: Budget Status + Savings Goal Progress + Upcoming Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Budget Status */}
        <Card className="p-6">
          <SectionHeader
            title={dict.budgets.remainingBudget}
            subtitle={
              activeBudget
                ? isAr
                  ? `وفق خطة: ${
                      activeBudget.planType === 'ai'
                        ? dict.budgets.modes.ai
                        : activeBudget.planType === 'hybrid'
                          ? dict.budgets.modes.hybrid
                          : dict.budgets.modes.custom
                    }`
                  : `Using your ${
                      activeBudget.planType === 'ai'
                        ? 'Smart Suggested'
                        : activeBudget.planType === 'hybrid'
                          ? 'Blended'
                          : 'Personal'
                    } budget`
                : isAr
                  ? 'لا توجد ميزانية محددة'
                  : 'No budget selected'
            }
            action={
              <button
                type="button"
                onClick={() => onNavigate('budgets')}
                className="text-xs font-semibold text-[var(--sg-accent-ink)] hover:underline whitespace-nowrap"
              >
                {isAr ? 'تعديل الميزانية' : 'Edit budget'}
              </button>
            }
          />
          {activeBudget ? (
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[var(--sg-ink-secondary)]">
                    {isAr ? 'المنفق مقابل الحد الشهري' : 'Spent vs. monthly limit'}
                  </span>
                  <span className="ltr-num font-mono tabular-nums font-semibold text-[var(--sg-ink)]">
                    {formatMoney(a.monthlyExpensesThisMonth, cur, language)} /{' '}
                    {formatMoney(activeBudgetLimit, cur, language)}
                  </span>
                </div>
                <div className="h-2 bg-[var(--sg-subtle)] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      budgetPct >= 100
                        ? 'bg-[#DC4C4C]'
                        : budgetPct >= 80
                          ? 'bg-[#E6A23C]'
                          : 'bg-[#2563EB]'
                    }`}
                    style={{ width: `${Math.min(100, budgetPct)}%` }}
                  />
                </div>
                <p className="text-[11px] text-[var(--sg-muted)] mt-1.5">
                  {budgetPct >= 100
                    ? isAr
                      ? 'لقد وصلت إلى سقف الإنفاق الشهري المحدد.'
                      : 'You have reached this month’s spending limit.'
                    : isAr
                      ? `متبقٍ لك ${formatMoney(remainingBudget, cur, language)} ضمن ميزانية هذا الشهر.`
                      : `You have ${formatMoney(remainingBudget, cur, language)} left in your monthly budget.`}
                </p>
              </div>

              <div className="space-y-3 pt-1">
                {workspace.budgetAllocations
                  .filter((al) => al.budgetId === activeBudget.id && al.categoryType !== 'savings')
                  .slice(0, 4)
                  .map((al) => {
                    const spent = a.categoryTotalsThisMonth[al.categoryName] ?? 0;
                    const limit = Number.parseFloat(al.allocatedAmount);
                    const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
                    return (
                      <div key={al.id}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-[var(--sg-ink)] font-medium">
                            {translateCategory(al.categoryName, language)}
                          </span>
                          <span className="ltr-num font-mono tabular-nums text-[var(--sg-muted)]">
                            {formatMoney(spent, cur, language)} / {formatMoney(limit, cur, language)}
                          </span>
                        </div>
                        <div className="h-1.5 bg-[var(--sg-subtle)] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              pct >= 100 ? 'bg-[#DC4C4C]' : pct >= 80 ? 'bg-[#E6A23C]' : 'bg-[#20BBD6]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          ) : (
            <EmptyState
              icon={<Sparkles className="w-5 h-5" />}
              title={isAr ? 'لم يتم إنشاء ميزانية بعد' : 'No budget set yet'}
              description={
                isAr
                  ? 'دع ذخيرة يبني لك ميزانية بداية سهلة من دخلك وفواتيرك.'
                  : 'Let THAKHIRA build an easy starting budget from your income and bills.'
              }
              actionLabel={isAr ? 'فتح مخطط الميزانية' : 'Open Budget Planner'}
              onAction={() => onNavigate('budgets')}
            />
          )}
        </Card>

        {/* Savings Goal Progress */}
        <Card className="p-6">
          <SectionHeader
            title={isAr ? 'تقدم أهداف الادخار' : 'Savings Goal Progress'}
            subtitle={
              workspace.savingsGoals.length > 0
                ? isAr
                  ? `تم تحقيق ${overallGoalPct}% من إجمالي أهدافك`
                  : `${overallGoalPct}% of your combined goals reached`
                : isAr
                  ? 'تابع ما تدخر لأجله'
                  : 'Track what you are saving for'
            }
            action={
              <button
                type="button"
                onClick={() => onNavigate('goals')}
                className="text-xs font-semibold text-[var(--sg-accent-ink)] hover:underline whitespace-nowrap"
              >
                {isAr ? 'جميع الأهداف' : 'All goals'}
              </button>
            }
          />
          {workspace.savingsGoals.length === 0 ? (
            <EmptyState
              icon={<PiggyBank className="w-5 h-5" />}
              title={dict.goals.noGoalsTitle}
              description={dict.goals.noGoalsDesc}
              actionLabel={dict.goals.addGoalBtn}
              onAction={() => onNavigate('goals')}
            />
          ) : (
            <div className="space-y-4">
              {workspace.savingsGoals.slice(0, 3).map((g) => {
                const curr = Number.parseFloat(g.currentAmount);
                const tgt = Math.max(1, Number.parseFloat(g.targetAmount));
                const pct = Math.min(100, Math.round((curr / tgt) * 100));
                return (
                  <div key={g.id} className="pb-3 border-b border-[var(--sg-border)] last:border-0 last:pb-0">
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-semibold text-[var(--sg-ink)]">{g.title}</span>
                      <span className="ltr-num font-mono tabular-nums text-[#16A36A] dark:text-emerald-400 font-semibold">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 bg-[var(--sg-subtle)] rounded-full overflow-hidden">
                      <div className="h-full bg-[#16A36A] rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex justify-between text-[11px] text-[var(--sg-muted)] mt-1">
                      <span className="ltr-num tabular-nums">
                        {isAr
                          ? `${formatMoney(curr, cur, language)} من ${formatMoney(tgt, cur, language)}`
                          : `${formatMoney(curr, cur, language)} saved of ${formatMoney(tgt, cur, language)}`}
                      </span>
                      <span>
                        {dict.common.by} {formatDateLocalized(g.targetDate, language)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Upcoming Payments + Needs Attention */}
        <Card className="p-6">
          <SectionHeader
            title={isAr ? 'المدفوعات القادمة' : 'Upcoming Payments'}
            subtitle={
              unpaidBills.length > 0
                ? isAr
                  ? `${formatMoney(upcomingTotal, cur, language)} فواتير بانتظار السداد`
                  : `${formatMoney(upcomingTotal, cur, language)} in bills waiting to be paid`
                : isAr
                  ? 'لا توجد فواتير غير مدفوعة حالياً'
                  : 'No unpaid bills right now'
            }
            action={
              <button
                type="button"
                onClick={() => onNavigate('bills-subs')}
                className="text-xs font-semibold text-[var(--sg-accent-ink)] hover:underline whitespace-nowrap"
              >
                {isAr ? 'إدارة الفواتير' : 'Manage bills'}
              </button>
            }
          />
          {unreadAlerts.length > 0 && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 dark:bg-amber-950/35 dark:border-amber-800/60 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-300">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isAr ? `تنبيه: ${unreadAlerts[0].title}` : `Heads up: ${unreadAlerts[0].title}`}
                </span>
              </div>
              <p className="text-amber-800 dark:text-amber-200/90 mt-0.5">{unreadAlerts[0].message}</p>
            </div>
          )}
          {unpaidBills.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="w-5 h-5" />}
              title={isAr ? 'جميع الفواتير مسددة' : 'All bills are paid'}
              description={
                isAr
                  ? 'أضف فواتيرك المتكررة ليحجز ذخيرة مبلغها تلقائياً من رصيدك.'
                  : 'Add recurring bills so THAKHIRA protects that money automatically.'
              }
              actionLabel={dict.nav.items.billsSubs}
              onAction={() => onNavigate('bills-subs')}
            />
          ) : (
            <div className="divide-y divide-[var(--sg-border)]">
              {unpaidBills.map((b) => (
                <div key={b.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--sg-ink)] truncate">{b.title}</div>
                    <div className="text-xs text-[var(--sg-muted)]">
                      {isAr ? 'تستحق في' : 'Due'} {formatDateLocalized(b.dueDate, language)} ·{' '}
                      {translateCategory(b.category, language)}
                    </div>
                  </div>
                  <div className="ltr-num font-mono text-sm font-semibold text-[var(--sg-ink)] tabular-nums shrink-0">
                    {formatMoney(b.amount, b.currency, language)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Bottom Row: Recent Activity & Helpful Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="p-6 lg:col-span-7">
          <SectionHeader
            title={dict.dashboard.recentActivity}
            subtitle={dict.dashboard.latestEntries}
            action={
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="text-xs font-semibold text-[var(--sg-accent-ink)] hover:underline whitespace-nowrap"
              >
                {isAr ? 'عرض كل المعاملات' : 'See all transactions'}
              </button>
            }
          />
          {recentTx.length === 0 ? (
            <EmptyState
              icon={<CreditCard className="w-5 h-5" />}
              title={isAr ? 'لا توجد عمليات بعد' : 'No activity yet'}
              description={
                isAr
                  ? 'أضف أول مصروف أو دخل لتبدأ في متابعة حركة أموالك.'
                  : 'Add your first income or expense to start seeing your money flow.'
              }
              actionLabel={dict.shell.recordExpenseOrIncome}
              onAction={onOpenQuickTransaction}
            />
          ) : (
            <div className="divide-y divide-[var(--sg-border)]">
              {recentTx.map((t) => {
                const isIn = t.type === 'income' || t.type === 'transfer_in';
                return (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isIn
                            ? 'bg-emerald-50 text-[#16A36A] dark:bg-emerald-950/50 dark:text-emerald-400'
                            : 'bg-[var(--sg-subtle)] text-[var(--sg-ink-secondary)]'
                        }`}
                      >
                        {isIn ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--sg-ink)] truncate">
                          {t.merchantOrSource}
                        </div>
                        <div className="text-xs text-[var(--sg-muted)] truncate">
                          {translateCategory(t.category, language)} ·{' '}
                          {formatDateLocalized(t.transactionDate, language)}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`ltr-num text-sm font-mono font-semibold tabular-nums shrink-0 ${
                        isIn ? 'text-[#16A36A] dark:text-emerald-400' : 'text-[var(--sg-ink)]'
                      }`}
                    >
                      {isIn ? '+' : '−'}
                      {formatMoney(t.amount, t.currency, language)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-6 lg:col-span-5">
          <SectionHeader
            title={isAr ? 'توصيات مخصصة لك' : 'Personalized Suggestions'}
            subtitle={
              isAr
                ? 'نصائح واضحة مستندة إلى أرقامك الحقيقية'
                : 'Plain-language tips based on your own numbers'
            }
            action={
              <button
                type="button"
                onClick={() => onNavigate('ai-manager')}
                className="text-xs font-semibold text-[var(--sg-accent-ink)] hover:underline whitespace-nowrap"
              >
                {isAr ? 'فتح التوجيه الذكي' : 'Open Smart Guidance'}
              </button>
            }
          />
          {workspace.insights.length === 0 && a.plainLanguageConclusions.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="w-5 h-5" />}
              title={isAr ? 'تظهر النصائح تلقائياً' : 'Tips appear automatically'}
              description={
                isAr
                  ? 'حدّث خطتك الذكية أو أضف بعض المصروفات للحصول على توصيات مخصصة.'
                  : 'Refresh your smart budget or add a few expenses to unlock personalized suggestions.'
              }
              actionLabel={isAr ? 'عرض التوجيه الذكي' : 'Get Smart Tips'}
              onAction={() => onNavigate('ai-manager')}
            />
          ) : (
            <div className="space-y-4">
              {workspace.insights.slice(0, 2).map((ins) => (
                <div key={ins.id} className="pb-3.5 border-b border-[var(--sg-border)] last:border-0 last:pb-0">
                  <div className="text-sm font-semibold text-[var(--sg-ink)]">{ins.title}</div>
                  <p className="text-xs text-[var(--sg-ink-secondary)] mt-1 leading-relaxed">{ins.summary}</p>
                </div>
              ))}
              {a.plainLanguageConclusions.slice(2, 4).map((c, idx) => (
                <div key={`con-${idx}`} className="pb-3.5 border-b border-[var(--sg-border)] last:border-0 last:pb-0">
                  <div className="text-sm font-semibold text-[var(--sg-ink)]">{c.title}</div>
                  <p className="text-xs text-[var(--sg-ink-secondary)] mt-1 leading-relaxed">{c.detail}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
