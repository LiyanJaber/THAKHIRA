import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Save, Sliders, TrendingUp } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Card,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
  SectionHeader,
} from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { translateApiError } from '../i18n';
import { formatMoney } from '../shared/currencies';
import type { WorkspaceData } from '../types/spendguard';
import { FinancialReportsPage } from './ReportsAndCalendarPage';

export type FutureSavingsTab = 'forecast' | 'reports';

export const SimulatorPage: React.FC<{
  workspace: WorkspaceData;
  initialTab?: FutureSavingsTab;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, initialTab = 'forecast', onNotify }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { isDark } = useTheme();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';

  const [activeTab, setActiveTab] = useState<FutureSavingsTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const cur = workspace.profile.currency;
  const a = workspace.analytics;

  // What-If controls (purely hypothetical — NEVER modifies actual records)
  const [scenarioName, setScenarioName] = useState(
    isAr ? 'زيادة راتب + تقليل المطاعم' : 'Raise + Lower Dining'
  );
  const [salaryChangePct, setSalaryChangePct] = useState(0);
  const [expenseDeltaMonthly, setExpenseDeltaMonthly] = useState(0);
  const [rentDeltaMonthly, setRentDeltaMonthly] = useState(0);
  const [oneTimeBonus, setOneTimeBonus] = useState(0);
  const [extraSavingsPct, setExtraSavingsPct] = useState(0);
  const [saving, setSaving] = useState(false);

  const hasWhatIfChanges =
    salaryChangePct !== 0 ||
    expenseDeltaMonthly !== 0 ||
    rentDeltaMonthly !== 0 ||
    oneTimeBonus !== 0 ||
    extraSavingsPct !== 0;

  const whatIfMonthlySavings = useMemo(() => {
    const simIncome = a.effectiveMonthlyIncome * (1 + salaryChangePct / 100);
    const simExpenses = Math.max(
      0,
      a.monthlyExpensesThisMonth + expenseDeltaMonthly + rentDeltaMonthly
    );
    const baseNet = Math.max(0, simIncome - simExpenses);
    const extraSave = simIncome * (extraSavingsPct / 100);
    return Math.round(Math.max(0, baseNet + extraSave) * 100) / 100;
  }, [
    a.effectiveMonthlyIncome,
    a.monthlyExpensesThisMonth,
    salaryChangePct,
    expenseDeltaMonthly,
    rentDeltaMonthly,
    extraSavingsPct,
  ]);

  const series = useMemo(() => {
    const horizons = [
      { key: 'Now', label: isAr ? 'الآن' : 'Now', months: 0 },
      { key: '3M', label: isAr ? '3 أشهر' : '3M', months: 3 },
      { key: '6M', label: isAr ? '6 أشهر' : '6M', months: 6 },
      { key: '1Y', label: isAr ? 'سنة' : '1Y', months: 12 },
      { key: '3Y', label: isAr ? '3 سنوات' : '3Y', months: 36 },
      { key: '5Y', label: isAr ? '5 سنوات' : '5Y', months: 60 },
    ];
    return horizons.map((h) => ({
      key: h.key,
      label: h.label,
      months: h.months,
      currentHabits: Math.round(
        Math.max(0, a.totalSavingsBalance + a.currentMonthlySavings * h.months)
      ),
      aiPlan: Math.round(
        Math.max(0, a.totalSavingsBalance + a.aiRecommendedMonthlySavings * h.months)
      ),
      whatIfPlan: Math.round(
        Math.max(0, a.totalSavingsBalance + oneTimeBonus + whatIfMonthlySavings * h.months)
      ),
    }));
  }, [
    a.totalSavingsBalance,
    a.currentMonthlySavings,
    a.aiRecommendedMonthlySavings,
    oneTimeBonus,
    whatIfMonthlySavings,
    isAr,
  ]);

  const resetControls = () => {
    setSalaryChangePct(0);
    setExpenseDeltaMonthly(0);
    setRentDeltaMonthly(0);
    setOneTimeBonus(0);
    setExtraSavingsPct(0);
  };

  const saveScenario = async () => {
    if (!scenarioName.trim()) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/scenarios', {
        method: 'POST',
        body: JSON.stringify({
          name: scenarioName.trim(),
          salaryChangePct,
          expenseDeltaMonthly,
          rentDeltaMonthly,
          oneTimeBonus,
          extraSavingsPct,
        }),
      });
      setWorkspace(res.workspace);
      onNotify('success', dict.simulator.toastScenarioSaved);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر حفظ السيناريو.'
            : 'Unable to save scenario.'
      );
    } finally {
      setSaving(false);
    }
  };

  const p1yCur = series.find((s) => s.key === '1Y')?.currentHabits ?? 0;
  const p1yAi = series.find((s) => s.key === '1Y')?.aiPlan ?? 0;
  const p1yWhatIf = series.find((s) => s.key === '1Y')?.whatIfPlan ?? 0;

  const fullHorizonLabel = (key: string) => {
    if (key === '3M') return isAr ? '3 أشهر' : '3 Months';
    if (key === '6M') return isAr ? '6 أشهر' : '6 Months';
    if (key === '1Y') return isAr ? 'سنة واحدة' : '1 Year';
    if (key === '3Y') return isAr ? '3 سنوات' : '3 Years';
    return isAr ? '5 سنوات' : '5 Years';
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex items-center gap-1 p-1 bg-[var(--sg-card)] border border-[var(--sg-border)] rounded-xl">
        {[
          {
            id: 'forecast' as const,
            label: isAr ? 'توقعات الادخار والسيناريوهات' : 'Savings Forecast & What-If',
          },
          {
            id: 'reports' as const,
            label: isAr ? 'تقرير الإنفاق الشهري' : 'Monthly Spending Report',
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-[#2563EB] text-white'
                : 'text-[var(--sg-ink-secondary)] hover:text-[var(--sg-ink)] hover:bg-[var(--sg-hover)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'reports' ? (
        <FinancialReportsPage workspace={workspace} />
      ) : (
        <>
          <div className="p-3.5 rounded-xl bg-[var(--sg-accent-soft)] border border-blue-200 dark:border-blue-900/60 text-xs text-[var(--sg-ink)]">
            {isAr ? (
              <>
                <strong>جرّب خططك المستقبلية بأمان:</strong> انطلاقاً من مدخراتك الحالية البالغة{' '}
                <strong className="ltr-num tabular-nums">
                  {formatMoney(a.totalSavingsBalance, cur, language)}
                </strong>
                ، حرّك المؤشرات أدناه لمعرفة أثر التغييرات البسيطة مع الوقت. لا شيء هنا يغيّر أرصدتك الحقيقية.
              </>
            ) : (
              <>
                <strong>Test future ideas safely:</strong> Starting from your current savings of{' '}
                <strong className="ltr-num tabular-nums">
                  {formatMoney(a.totalSavingsBalance, cur, language)}
                </strong>
                , move the sliders below to see how small changes add up over time. Nothing here changes your real balances.
              </>
            )}
          </div>

          {/* Top Comparison Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-5">
              <div className="text-xs text-[var(--sg-muted)]">
                {isAr ? 'بوتيرتك الحالية' : 'At your current pace'}
              </div>
              <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-1">
                {formatMoney(a.currentMonthlySavings, cur, language)}
                <span className="text-xs font-normal text-[var(--sg-muted)]">
                  {' '}
                  {isAr ? '/ شهرياً مدخر' : '/ month saved'}
                </span>
              </div>
              <div className="text-xs text-[var(--sg-muted)] mt-2">
                {isAr ? 'خلال سنة:' : 'In 1 year:'}{' '}
                <strong className="ltr-num tabular-nums text-[var(--sg-ink)]">
                  {formatMoney(p1yCur, cur, language)}
                </strong>
              </div>
            </Card>

            <Card className="p-5">
              <div className="text-xs text-[#2563EB] dark:text-blue-400 font-semibold">
                {isAr ? 'وفق الميزانية الذكية' : 'Following Smart Budget'}
              </div>
              <div className="ltr-num text-2xl font-bold text-[#2563EB] dark:text-blue-400 tabular-nums mt-1">
                {formatMoney(a.aiRecommendedMonthlySavings, cur, language)}
                <span className="text-xs font-normal text-[var(--sg-muted)]">
                  {' '}
                  {isAr ? '/ شهرياً مدخر' : '/ month saved'}
                </span>
              </div>
              <div className="text-xs text-[#16A36A] dark:text-emerald-400 font-medium mt-2">
                {isAr ? 'خلال سنة:' : 'In 1 year:'}{' '}
                <strong className="ltr-num tabular-nums">{formatMoney(p1yAi, cur, language)}</strong>{' '}
                <span className="ltr-num">
                  (+{formatMoney(Math.max(0, p1yAi - p1yCur), cur, language)})
                </span>
              </div>
            </Card>

            <Card className="p-5">
              <div className="text-xs text-[#0891B2] dark:text-[#22D3EE] font-semibold">
                {isAr ? 'مع اختبار السيناريو البديل' : 'With your What-If test'}
              </div>
              <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-1">
                {formatMoney(whatIfMonthlySavings, cur, language)}
                <span className="text-xs font-normal text-[var(--sg-muted)]">
                  {' '}
                  {isAr ? '/ شهرياً مدخر' : '/ month saved'}
                </span>
              </div>
              <div className="text-xs text-[var(--sg-muted)] mt-2">
                {isAr ? 'خلال سنة:' : 'In 1 year:'}{' '}
                <strong className="ltr-num tabular-nums text-[var(--sg-ink)]">
                  {formatMoney(p1yWhatIf, cur, language)}
                </strong>
              </div>
            </Card>
          </div>

          {/* Interactive Chart + What-If Sliders */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="p-6 lg:col-span-7">
              <SectionHeader
                title={
                  isAr
                    ? 'كيف يمكن أن تنمو مدخراتك (3 أشهر إلى 5 سنوات)'
                    : 'How Your Savings Could Grow (3 Months to 5 Years)'
                }
                subtitle={dict.simulator.chartSubtitle}
                action={
                  <span className="inline-flex items-center gap-1 text-xs text-[var(--sg-muted)]">
                    <TrendingUp className="w-3.5 h-3.5" />
                    {isAr ? 'تقديرات' : 'Estimates'}
                  </span>
                }
              />
              <div className="h-72 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--sg-chart-grid)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--sg-chart-tick)' }} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--sg-chart-tick)' }} />
                    <Tooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                      formatter={(v) => formatMoney(Number(v), cur, language)}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--sg-ink-secondary)' }} />
                    <Line
                      type="monotone"
                      dataKey="currentHabits"
                      name={dict.simulator.currentPath}
                      stroke={isDark ? '#94A3B8' : '#64748B'}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="aiPlan"
                      name={isAr ? 'الخطة الذكية' : 'Smart Budget Plan'}
                      stroke={isDark ? '#60A5FA' : '#2563EB'}
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                    {hasWhatIfChanges && (
                      <Line
                        type="monotone"
                        dataKey="whatIfPlan"
                        name={dict.simulator.simulatedPath}
                        stroke={isDark ? '#34D399' : '#16A36A'}
                        strokeWidth={2.5}
                        strokeDasharray="5 4"
                        dot={{ r: 4 }}
                      />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Horizon Table */}
              <div className="mt-6 overflow-x-auto">
                <table className="w-full text-start border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--sg-border)] text-[var(--sg-muted)]">
                      <th className="py-2 pe-3 text-start">{isAr ? 'المدة الزمنية' : 'Timeframe'}</th>
                      <th className="py-2 pe-3 text-end">{dict.simulator.currentPath}</th>
                      <th className="py-2 pe-3 text-end">{isAr ? 'الخطة الذكية' : 'Smart Plan'}</th>
                      <th className="py-2 text-end">{dict.simulator.simulatedPath}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sg-border)]">
                    {series.slice(1).map((row) => (
                      <tr key={row.key}>
                        <td className="py-2 pe-3 font-semibold text-[var(--sg-ink)]">
                          {fullHorizonLabel(row.key)}
                        </td>
                        <td className="py-2 pe-3 text-end ltr-num font-mono tabular-nums text-[var(--sg-ink)]">
                          {formatMoney(row.currentHabits, cur, language)}
                        </td>
                        <td className="py-2 pe-3 text-end ltr-num font-mono tabular-nums text-[#2563EB] dark:text-blue-400 font-semibold">
                          {formatMoney(row.aiPlan, cur, language)}
                        </td>
                        <td className="py-2 text-end ltr-num font-mono tabular-nums text-[#16A36A] dark:text-emerald-400 font-semibold">
                          {formatMoney(row.whatIfPlan, cur, language)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* What-If Simulator Controls */}
            <Card className="p-6 lg:col-span-5 space-y-5">
              <SectionHeader
                title={isAr ? 'جرّب سيناريو افتراضي' : 'Try a What-If Change'}
                subtitle={
                  isAr
                    ? 'حرّك أي مؤشر لترى الأثر المالي فوراً'
                    : 'Move any slider to see the impact right away'
                }
                action={
                  <button
                    type="button"
                    onClick={resetControls}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--sg-muted)] hover:text-[var(--sg-ink)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {dict.common.reset}
                  </button>
                }
              />

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-[var(--sg-ink)]">
                      {isAr ? 'تغيير الراتب (%)' : 'Salary change (%)'}
                    </span>
                    <span className="ltr-num font-mono font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums">
                      {salaryChangePct > 0 ? '+' : ''}
                      {salaryChangePct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="-30"
                    max="50"
                    step="5"
                    value={salaryChangePct}
                    onChange={(e) => setSalaryChangePct(Number(e.target.value))}
                    className="w-full accent-[#2563EB]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-[var(--sg-ink)]">
                      {isAr
                        ? `خفض أو زيادة الإنفاق اليومي (${cur}/شهر)`
                        : `Cut or add everyday spending (${cur}/mo)`}
                    </span>
                    <span className="ltr-num font-mono font-semibold text-[var(--sg-ink)] tabular-nums">
                      {expenseDeltaMonthly > 0 ? '+' : ''}
                      {formatMoney(expenseDeltaMonthly, cur, language)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="-500"
                    max="500"
                    step="25"
                    value={expenseDeltaMonthly}
                    onChange={(e) => setExpenseDeltaMonthly(Number(e.target.value))}
                    className="w-full accent-[#2563EB]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-[var(--sg-ink)]">
                      {isAr
                        ? `تغيير الإيجار / السكن (${cur}/شهر)`
                        : `Rent / housing change (${cur}/mo)`}
                    </span>
                    <span className="ltr-num font-mono font-semibold text-[var(--sg-ink)] tabular-nums">
                      {rentDeltaMonthly > 0 ? '+' : ''}
                      {formatMoney(rentDeltaMonthly, cur, language)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="-400"
                    max="600"
                    step="50"
                    value={rentDeltaMonthly}
                    onChange={(e) => setRentDeltaMonthly(Number(e.target.value))}
                    className="w-full accent-[#2563EB]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-[var(--sg-ink)]">
                      {isAr ? `إيداع إضافي لمرة واحدة (${cur})` : `One-time extra deposit (${cur})`}
                    </span>
                    <span className="ltr-num font-mono font-semibold text-[#16A36A] dark:text-emerald-400 tabular-nums">
                      +{formatMoney(oneTimeBonus, cur, language)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="5000"
                    step="250"
                    value={oneTimeBonus}
                    onChange={(e) => setOneTimeBonus(Number(e.target.value))}
                    className="w-full accent-[#2563EB]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-[var(--sg-ink)]">
                      {isAr ? 'ادخار نسبة إضافية من الدخل' : 'Save extra % of income'}
                    </span>
                    <span className="ltr-num font-mono font-semibold text-[#16A36A] dark:text-emerald-400 tabular-nums">
                      +{extraSavingsPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="25"
                    step="1"
                    value={extraSavingsPct}
                    onChange={(e) => setExtraSavingsPct(Number(e.target.value))}
                    className="w-full accent-[#2563EB]"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--sg-border)] space-y-2.5">
                <label className="block text-xs font-medium text-[var(--sg-ink)]">
                  {isAr
                    ? 'احفظ هذا السيناريو للمقارنة لاحقاً'
                    : 'Save this What-If idea to compare later'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={scenarioName}
                    onChange={(e) => setScenarioName(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                    placeholder={dict.simulator.scenarioNamePlaceholder}
                  />
                  <button
                    type="button"
                    onClick={saveScenario}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[var(--sg-brand-navy)] hover:bg-[var(--sg-brand-navy-hover)] rounded-lg whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {dict.common.save}
                  </button>
                </div>
              </div>

              {workspace.scenarios.length > 0 && (
                <div className="pt-3 border-t border-[var(--sg-border)]">
                  <div className="text-xs font-semibold text-[var(--sg-muted)] mb-2">
                    {dict.simulator.savedScenariosTitle}
                  </div>
                  <div className="space-y-1.5">
                    {workspace.scenarios.slice(0, 3).map((sc) => (
                      <div
                        key={sc.id}
                        className="flex items-center justify-between text-xs p-2 rounded bg-[var(--sg-subtle)] border border-[var(--sg-border)]"
                      >
                        <span className="font-medium text-[var(--sg-ink)] flex items-center gap-1.5">
                          <Sliders className="w-3 h-3 text-[#2563EB] dark:text-blue-400" />
                          {sc.name}
                        </span>
                        <span className="ltr-num font-mono tabular-nums text-[#16A36A] dark:text-emerald-400">
                          {isAr ? 'سنة:' : '1 Year:'} {formatMoney(sc.projected1y, cur, language)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
};
