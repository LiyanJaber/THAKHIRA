import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Card,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
  SectionHeader,
  StatusLabel,
} from '../components/ui/Primitives';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { translateCategory } from '../i18n';
import { formatMoney, formatMonthYearLocalized } from '../shared/currencies';
import type { WorkspaceData } from '../types/spendguard';

export const FinancialReportsPage: React.FC<{
  workspace: WorkspaceData;
}> = ({ workspace }) => {
  const { isDark } = useTheme();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const cur = workspace.profile.currency;
  const a = workspace.analytics;

  const categories = Array.from(
    new Set([
      ...Object.keys(a.categoryTotalsThisMonth),
      ...Object.keys(a.categoryTotalsLastMonth),
    ])
  );

  const comparisonData = categories.map((cat) => {
    const currAmt = a.categoryTotalsThisMonth[cat] ?? 0;
    const prevAmt = a.categoryTotalsLastMonth[cat] ?? 0;
    const delta = Math.round((currAmt - prevAmt) * 100) / 100;
    return {
      category: cat,
      categoryLabel: translateCategory(cat, language),
      currentMonth: currAmt,
      previousMonth: prevAmt,
      delta,
    };
  });

  const currSavings = Math.max(0, a.effectiveMonthlyIncome - a.monthlyExpensesThisMonth);
  const prevSavings = Math.max(0, a.monthlyIncomeLastMonth - a.monthlyExpensesLastMonth);

  return (
    <div className="space-y-6">
      {/* Plain-Language Takeaways */}
      {a.plainLanguageConclusions.length > 0 && (
        <Card className="p-6">
          <SectionHeader
            title={isAr ? 'أبرز الاستنتاجات من أرقامك' : 'Key Takeaways From Your Numbers'}
            subtitle={
              isAr
                ? 'ملخصات واضحة ومباشرة مستندة إلى دخلك وفواتيرك ومصروفاتك الفعلية'
                : 'Simple, honest summaries based on your real income, bills, and spending'
            }
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {a.plainLanguageConclusions.map((c, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl bg-[var(--sg-subtle)] border border-[var(--sg-border)] text-xs"
              >
                <div
                  className={`font-semibold text-sm ${
                    c.tone === 'warning'
                      ? 'text-[#B45309] dark:text-amber-400'
                      : c.tone === 'success'
                        ? 'text-[#16A36A] dark:text-emerald-400'
                        : 'text-[var(--sg-ink)]'
                  }`}
                >
                  {c.title}
                </div>
                <p className="text-[var(--sg-ink-secondary)] mt-1 leading-relaxed">{c.detail}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Month-over-Month KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5">
          <div className="text-xs text-[var(--sg-muted)]">
            {isAr ? 'الدخل الوارد هذا الشهر' : 'Money coming in this month'}
          </div>
          <div className="ltr-num text-xl font-bold text-[#16A36A] dark:text-emerald-400 tabular-nums mt-1">
            {formatMoney(a.effectiveMonthlyIncome, cur, language)}
          </div>
          <div className="text-xs text-[var(--sg-muted)] mt-1">
            {dict.dashboard.lastMonth}:{' '}
            <span className="ltr-num">{formatMoney(a.monthlyIncomeLastMonth, cur, language)}</span>
          </div>
        </Card>
        <Card className="p-5">
          <div className="text-xs text-[var(--sg-muted)]">
            {isAr ? 'المصروف هذا الشهر' : 'Money spent this month'}
          </div>
          <div className="ltr-num text-xl font-bold text-[var(--sg-ink)] tabular-nums mt-1">
            {formatMoney(a.monthlyExpensesThisMonth, cur, language)}
          </div>
          <div className="text-xs text-[var(--sg-muted)] mt-1">
            {dict.dashboard.lastMonth}:{' '}
            <span className="ltr-num">{formatMoney(a.monthlyExpensesLastMonth, cur, language)}</span>
          </div>
        </Card>
        <Card className="p-5">
          <div className="text-xs text-[var(--sg-muted)]">
            {isAr ? 'المتبقي / المدخر هذا الشهر' : 'Money kept / saved this month'}
          </div>
          <div className="ltr-num text-xl font-bold text-[#2563EB] dark:text-blue-400 tabular-nums mt-1">
            {formatMoney(currSavings, cur, language)}
          </div>
          <div className="text-xs text-[var(--sg-muted)] mt-1">
            {dict.dashboard.lastMonth}:{' '}
            <span className="ltr-num">{formatMoney(prevSavings, cur, language)}</span>
          </div>
        </Card>
      </div>

      {/* Category Comparison Chart & Table */}
      <Card className="p-6">
        <SectionHeader
          title={
            isAr
              ? 'مقارنة هذا الشهر بالشهر الماضي حسب الفئة'
              : 'This Month vs. Last Month by Category'
          }
          subtitle={
            isAr
              ? 'اطّلع بسرعة على الفئات التي زاد أو انخفض إنفاقك فيها مقارنة بالشهر السابق'
              : 'See at a glance where you spent more or less compared with last month'
          }
        />

        {comparisonData.length === 0 ? (
          <div className="py-10 text-center text-sm text-[var(--sg-muted)]">
            {isAr
              ? 'أضف بعض المصروفات لمقارنة تغير إنفاقك شهراً بعد شهر.'
              : 'Add a few expenses to compare how your spending changes month by month.'}
          </div>
        ) : (
          <>
            <div className="h-64 w-full mb-6" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--sg-chart-grid)" vertical={false} />
                  <XAxis dataKey="categoryLabel" tick={{ fontSize: 11, fill: 'var(--sg-chart-tick)' }} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--sg-chart-tick)' }} />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                    formatter={(v) => formatMoney(Number(v), cur, language)}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--sg-ink-secondary)' }} />
                  <Bar
                    dataKey="previousMonth"
                    name={dict.dashboard.lastMonth}
                    fill={isDark ? '#64748B' : '#94A3B8'}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="currentMonth"
                    name={dict.dashboard.thisMonth}
                    fill={isDark ? '#60A5FA' : '#2563EB'}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--sg-border)] text-xs font-semibold text-[var(--sg-muted)]">
                    <th className="py-2 pe-4 text-start">{dict.budgets.colCategory}</th>
                    <th className="py-2 pe-4 text-end">{dict.dashboard.lastMonth}</th>
                    <th className="py-2 pe-4 text-end">{dict.dashboard.thisMonth}</th>
                    <th className="py-2 text-end">{isAr ? 'التغيير' : 'Change'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sg-border)]">
                  {comparisonData.map((r) => (
                    <tr key={r.category}>
                      <td className="py-2.5 pe-4 font-medium text-[var(--sg-ink)]">
                        {r.categoryLabel}
                      </td>
                      <td className="py-2.5 pe-4 text-end ltr-num font-mono tabular-nums text-[var(--sg-ink)]">
                        {formatMoney(r.previousMonth, cur, language)}
                      </td>
                      <td className="py-2.5 pe-4 text-end ltr-num font-mono tabular-nums text-[var(--sg-ink)]">
                        {formatMoney(r.currentMonth, cur, language)}
                      </td>
                      <td
                        className={`py-2.5 text-end ltr-num font-mono tabular-nums text-xs font-semibold ${
                          r.delta > 0
                            ? 'text-[#DC4C4C] dark:text-red-400'
                            : r.delta < 0
                              ? 'text-[#16A36A] dark:text-emerald-400'
                              : 'text-[var(--sg-muted)]'
                        }`}
                      >
                        {r.delta > 0 ? '+' : ''}
                        {formatMoney(r.delta, cur, language)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Financial Health Score Breakdown */}
      <Card className="p-6">
        <SectionHeader
          title={isAr ? 'كيف يُحتسب مؤشر صحتك المالية' : 'How Your Money Health Score Works'}
          subtitle={
            isAr
              ? 'تقييم مبسط من 0 إلى 100 يعتمد على الادخار والالتزام بالميزانية واحتياطي الطوارئ والفواتير'
              : 'A simple 0–100 checkup based on savings, staying within budget, rainy-day cushion, and bills'
          }
          action={
            <div className="ltr-num text-end">
              <span className="text-2xl font-bold text-[var(--sg-ink)] tabular-nums">
                {a.healthScore.score}
              </span>
              <span className="text-sm text-[var(--sg-muted)]"> / 100</span>
            </div>
          }
        />

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {a.healthScore.factors.map((f) => {
            const pct = Math.round((f.score / f.max) * 100);
            return (
              <div key={f.name} className="p-4 rounded-lg border border-[var(--sg-border)] bg-[var(--sg-subtle)]/35">
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-[var(--sg-ink)]">{f.name}</span>
                  <span className="ltr-num font-mono tabular-nums text-[#2563EB] dark:text-blue-400">
                    {f.score} / {f.max}
                  </span>
                </div>
                <div className="h-1.5 bg-[var(--sg-subtle)] rounded-full overflow-hidden">
                  <div className="h-full bg-[#2563EB] rounded-full" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-xs text-[var(--sg-muted)] mt-2">{f.detail}</p>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};

export const SpendingCalendarPage: React.FC<{
  workspace: WorkspaceData;
}> = ({ workspace }) => {
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';

  const [viewDate, setViewDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

  const eventsByDay = useMemo(() => {
    const map: Record<number, Array<{ label: string; kind: 'salary' | 'bill' | 'sub' | 'debt' | 'tx' }>> = {};
    const add = (day: number, label: string, kind: 'salary' | 'bill' | 'sub' | 'debt' | 'tx') => {
      if (day < 1 || day > daysInMonth) return;
      map[day] = map[day] || [];
      map[day].push({ label, kind });
    };

    for (const src of workspace.incomeSources) {
      if (src.expectedDay >= 1) {
        add(
          Math.min(src.expectedDay, daysInMonth),
          `${isAr ? 'راتب' : 'Payday'}: ${src.name} (${formatMoney(src.expectedAmount, src.currency, language)})`,
          'salary'
        );
      }
    }
    for (const b of workspace.bills) {
      if (b.dueDate.startsWith(monthPrefix)) {
        add(
          Number(b.dueDate.slice(8, 10)),
          `${isAr ? 'فاتورة' : 'Bill'}: ${b.title} (${formatMoney(b.amount, b.currency, language)})`,
          'bill'
        );
      }
    }
    for (const sub of workspace.subscriptions) {
      if (sub.isActive && sub.nextPaymentDate.startsWith(monthPrefix)) {
        add(
          Number(sub.nextPaymentDate.slice(8, 10)),
          `${isAr ? 'تجديد' : 'Renewal'}: ${sub.name}`,
          'sub'
        );
      }
    }
    for (const d of workspace.debts) {
      if (d.remainingInstallments > 0 && d.dueDay >= 1) {
        add(Math.min(d.dueDay, daysInMonth), `${isAr ? 'قسط' : 'Payment'}: ${d.name}`, 'debt');
      }
    }
    for (const t of workspace.transactions) {
      if (t.transactionDate.startsWith(monthPrefix)) {
        add(
          Number(t.transactionDate.slice(8, 10)),
          `${t.type === 'income' ? '+' : '−'}${formatMoney(t.amount, t.currency, language)} ${t.merchantOrSource}`,
          'tx'
        );
      }
    }
    return map;
  }, [workspace, monthPrefix, daysInMonth, isAr, language]);

  const monthTitle = formatMonthYearLocalized(viewDate, language);

  return (
    <Card className="p-6">
      <SectionHeader
        title={dict.reports.calendarTitle}
        subtitle={dict.reports.calendarSubtitle}
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewDate(new Date(year, month - 1, 1))}
              className="p-2 rounded-lg border border-[var(--sg-border)] bg-[var(--sg-input)] text-[var(--sg-ink)] hover:bg-[var(--sg-hover)]"
              aria-label={dict.reports.prevMonth}
            >
              <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
            </button>
            <span className="text-sm font-semibold text-[var(--sg-ink)] min-w-[140px] text-center">
              {monthTitle}
            </span>
            <button
              type="button"
              onClick={() => setViewDate(new Date(year, month + 1, 1))}
              className="p-2 rounded-lg border border-[var(--sg-border)] bg-[var(--sg-input)] text-[var(--sg-ink)] hover:bg-[var(--sg-hover)]"
              aria-label={dict.reports.nextMonth}
            >
              <ChevronRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          </div>
        }
      />

      <div className="flex flex-wrap gap-4 text-xs text-[var(--sg-muted)] mb-4">
        <StatusLabel tone="success" label={dict.reports.legendIncome} />
        <StatusLabel tone="error" label={dict.reports.legendBill} />
        <StatusLabel tone="warning" label={dict.reports.legendSub} />
        <StatusLabel tone="info" label={dict.reports.legendExpense} />
      </div>

      <div className="grid grid-cols-7 gap-px bg-[var(--sg-border)] border border-[var(--sg-border)] rounded-xl overflow-hidden">
        {dict.reports.weekdays.map((d) => (
          <div key={d} className="bg-[var(--sg-subtle)] py-2 px-2 text-xs font-semibold text-[var(--sg-muted)] text-center">
            {d}
          </div>
        ))}
        {Array.from({ length: firstWeekday }).map((_, idx) => (
          <div key={`empty-${idx}`} className="bg-[var(--sg-subtle)]/50 min-h-[92px]" />
        ))}
        {Array.from({ length: daysInMonth }).map((_, idx) => {
          const day = idx + 1;
          const evs = eventsByDay[day] || [];
          return (
            <div key={day} className="bg-[var(--sg-card)] min-h-[92px] p-1.5 flex flex-col gap-1">
              <div className="ltr-num text-[11px] font-mono font-semibold text-[var(--sg-muted)]">
                {day}
              </div>
              <div className="space-y-1 overflow-y-auto max-h-[70px]">
                {evs.map((ev, i) => (
                  <div
                    key={i}
                    className={`text-[10px] leading-tight px-1.5 py-0.5 rounded truncate ${
                      ev.kind === 'salary'
                        ? 'bg-emerald-50 text-[#16A36A] dark:bg-emerald-950/60 dark:text-emerald-300 font-medium'
                        : ev.kind === 'bill' || ev.kind === 'debt'
                          ? 'bg-red-50 text-[#DC4C4C] dark:bg-red-950/60 dark:text-red-300 font-medium'
                          : ev.kind === 'sub'
                            ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-[#EAF3FF] text-[#172B4D] dark:bg-[#1A2F55] dark:text-blue-200'
                    }`}
                    title={ev.label}
                  >
                    {ev.label}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
};
