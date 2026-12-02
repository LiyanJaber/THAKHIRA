import React, { useEffect, useState } from 'react';
import { Check, GitCompare, Plus, Save, Sparkles } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Card,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
  SectionHeader,
  StatusLabel,
} from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { translateApiError, translateCategory, translateCategoryType } from '../i18n';
import { formatMoney, TRANSACTION_CATEGORIES } from '../shared/currencies';
import type { WorkspaceData } from '../types/spendguard';

interface EditableCategory {
  categoryName: string;
  categoryType: 'essential' | 'discretionary' | 'savings' | 'debt';
  allocatedAmount: number;
  priority: number;
}

export type BudgetsTab = 'custom' | 'compare';

export const BudgetPlannerPage: React.FC<{
  workspace: WorkspaceData;
  initialTab?: BudgetsTab;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, initialTab = 'custom', onNotify }) => {
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const [activeTab, setActiveTab] = useState<BudgetsTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const activeMode = workspace.preferences?.activeBudgetMode;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[var(--sg-card)] border border-[var(--sg-border)] rounded-xl">
          {[
            { id: 'custom' as const, label: isAr ? 'حدود الإنفاق الخاصة بي' : 'My Spending Limits' },
            { id: 'compare' as const, label: isAr ? 'مقارنة ومزج الخطط' : 'Compare & Blend Plans' },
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

        <span className="text-xs text-[var(--sg-muted)]">
          {dict.budgets.modeLabel}{' '}
          <strong className="text-[var(--sg-ink)]">
            {activeMode === 'ai'
              ? dict.budgets.modes.ai
              : activeMode === 'hybrid'
                ? dict.budgets.modes.hybrid
                : dict.budgets.modes.custom}
          </strong>
        </span>
      </div>

      {activeTab === 'compare' ? (
        <BudgetComparisonPage workspace={workspace} onNotify={onNotify} />
      ) : (
        <CustomBudgetPlannerPage workspace={workspace} onNotify={onNotify} />
      )}
    </div>
  );
};

export const CustomBudgetPlannerPage: React.FC<{
  workspace: WorkspaceData;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, onNotify }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const cur = workspace.profile.currency;

  const customBudget = workspace.budgets.find((b) => b.planType === 'custom');
  const aiBudget = workspace.budgets.find((b) => b.planType === 'ai');
  const sourceBudget = customBudget ?? aiBudget;

  const [period, setPeriod] = useState<'monthly' | 'weekly'>(
    sourceBudget?.period || workspace.profile.budgetingFrequency || 'monthly'
  );
  const [items, setItems] = useState<EditableCategory[]>([]);
  const [newCategory, setNewCategory] = useState<string>(TRANSACTION_CATEGORIES[0]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (sourceBudget) {
      const allocs = workspace.budgetAllocations
        .filter((a) => a.budgetId === sourceBudget.id)
        .map((a) => ({
          categoryName: a.categoryName,
          categoryType: a.categoryType,
          allocatedAmount: Number.parseFloat(a.allocatedAmount),
          priority: a.priority,
        }));
      setItems(allocs);
    }
  }, [sourceBudget?.id, workspace.budgetAllocations]);

  const factor = period === 'weekly' ? 1 / 4.33 : 1;
  const totalSpending = items
    .filter((i) => i.categoryType !== 'savings')
    .reduce((s, i) => s + i.allocatedAmount, 0);
  const totalSavings = items
    .filter((i) => i.categoryType === 'savings')
    .reduce((s, i) => s + i.allocatedAmount, 0);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/budgets/save', {
        method: 'POST',
        body: JSON.stringify({
          planType: 'custom',
          period,
          items,
          activatePlan: true,
        }),
      });
      setWorkspace(res.workspace);
      onNotify('success', dict.budgets.toastCustomSaved);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر حفظ الميزانية المخصصة.'
            : 'Unable to save custom budget.'
      );
    } finally {
      setSaving(false);
    }
  };

  const addCategoryRow = () => {
    if (items.some((i) => i.categoryName === newCategory)) {
      const catLabel = translateCategory(newCategory, language);
      onNotify(
        'info',
        isAr ? `فئة "${catLabel}" موجودة بالفعل في ميزانيتك.` : `${catLabel} is already in your budget.`
      );
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        categoryName: newCategory,
        categoryType: newCategory === 'Savings & Goals' ? 'savings' : 'discretionary',
        allocatedAmount: 100,
        priority: prev.length + 1,
      },
    ]);
  };

  const periodLabel = period === 'weekly' ? dict.common.weekly : dict.common.monthly;

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <SectionHeader
          title={isAr ? 'حدّد سقوف الإنفاق الخاصة بك' : 'Set Your Spending Limits'}
          subtitle={
            isAr
              ? 'حدّد المبلغ المناسب لكل فئة. تتحدّث لوحة المعلومات والحد الآمن للإنفاق تلقائياً.'
              : 'Decide how much to spend in each category. Everything updates your Dashboard and Safe-to-Spend automatically.'
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-[var(--sg-subtle)] border border-[var(--sg-border)] rounded-lg">
                {(['monthly', 'weekly'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`px-3 py-1 text-xs font-medium rounded-md ${
                      period === p
                        ? 'bg-[var(--sg-card)] text-[var(--sg-ink)] shadow-sm'
                        : 'text-[var(--sg-muted)]'
                    }`}
                  >
                    {p === 'monthly' ? dict.common.monthly : dict.common.weekly}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {saving
                  ? dict.common.saving
                  : isAr
                    ? 'حفظ واعتماد هذه الميزانية'
                    : 'Save & Use This Budget'}
              </button>
            </div>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="p-4 rounded-lg bg-[var(--sg-subtle)] border border-[var(--sg-border)]">
            <div className="text-xs text-[var(--sg-muted)]">
              {isAr ? `الإنفاق المخطط (${periodLabel})` : `Planned spending (${periodLabel})`}
            </div>
            <div className="ltr-num text-xl font-bold text-[var(--sg-ink)] tabular-nums mt-1">
              {formatMoney(totalSpending * factor, cur, language)}
            </div>
          </div>
          <div className="p-4 rounded-lg bg-[var(--sg-subtle)] border border-[var(--sg-border)]">
            <div className="text-xs text-[var(--sg-muted)]">
              {isAr ? `الادخار المخطط (${periodLabel})` : `Planned savings (${periodLabel})`}
            </div>
            <div className="ltr-num text-xl font-bold text-[#16A36A] dark:text-emerald-400 tabular-nums mt-1">
              {formatMoney(totalSavings * factor, cur, language)}
            </div>
          </div>
          <div className="p-4 rounded-lg bg-[var(--sg-subtle)] border border-[var(--sg-border)]">
            <div className="text-xs text-[var(--sg-muted)]">
              {isAr ? 'الادخار السنوي بهذه الوتيرة' : 'Yearly savings at this pace'}
            </div>
            <div className="ltr-num text-xl font-bold text-[#2563EB] dark:text-blue-400 tabular-nums mt-1">
              {formatMoney(totalSavings * 12, cur, language)}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {items.map((item, idx) => {
            const spent = workspace.analytics.categoryTotalsThisMonth[item.categoryName] ?? 0;
            const limit = Math.max(0, item.allocatedAmount);
            const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
            const remaining = Math.max(0, limit - spent);
            return (
              <div
                key={item.categoryName}
                className="p-4 rounded-lg border border-[var(--sg-border)] grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
              >
                <div className="md:col-span-4">
                  <div className="text-sm font-semibold text-[var(--sg-ink)]">
                    {translateCategory(item.categoryName, language)}
                  </div>
                  <div className="text-xs text-[var(--sg-muted)]">
                    {translateCategoryType(item.categoryType, language)}
                  </div>
                </div>

                <div className="md:col-span-4">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--sg-muted)]">
                      {item.categoryType === 'savings'
                        ? isAr
                          ? 'المدخر هذا الشهر'
                          : 'Saved this month'
                        : isAr
                          ? 'المنفق هذا الشهر'
                          : 'Spent this month'}
                    </span>
                    <span className="ltr-num font-mono tabular-nums text-[var(--sg-ink)]">
                      {formatMoney(spent, cur, language)} (
                      {isAr
                        ? `متبقٍ ${formatMoney(remaining, cur, language)}`
                        : `${formatMoney(remaining, cur, language)} left`}
                      )
                    </span>
                  </div>
                  <div className="h-1.5 bg-[var(--sg-subtle)] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        pct >= 100 ? 'bg-[#DC4C4C]' : pct >= 80 ? 'bg-[#E6A23C]' : 'bg-[#2563EB]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="md:col-span-4 flex items-center justify-end gap-3">
                  <div className="text-end">
                    <label className="block text-[11px] text-[var(--sg-muted)]">
                      {isAr ? `الحد الشهري (${cur})` : `Monthly limit (${cur})`}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="10"
                      value={item.allocatedAmount}
                      onChange={(e) => {
                        const v = Math.max(0, Number.parseFloat(e.target.value) || 0);
                        setItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, allocatedAmount: v } : r))
                        );
                      }}
                      className="ltr-num w-28 px-2.5 py-1.5 text-sm font-mono font-semibold text-end border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--sg-muted)]">
                      {isAr ? 'الأولوية' : 'Importance'}
                    </label>
                    <select
                      value={item.priority}
                      onChange={(e) => {
                        const p = Number.parseInt(e.target.value, 10);
                        setItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, priority: p } : r))
                        );
                      }}
                      className="ltr-num px-2 py-1.5 text-xs border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                        <option key={n} value={n}>
                          #{n}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 pt-4 border-t border-[var(--sg-border)] flex flex-wrap items-center gap-3">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            className="px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
          >
            {TRANSACTION_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {translateCategory(c, language)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addCategoryRow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--sg-ink)] bg-[var(--sg-subtle)] hover:bg-[var(--sg-hover)] border border-[var(--sg-border)] rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            {isAr ? 'إضافة فئة' : 'Add Category'}
          </button>
        </div>
      </Card>
    </div>
  );
};

export const BudgetComparisonPage: React.FC<{
  workspace: WorkspaceData;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, onNotify }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { isDark } = useTheme();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const cur = workspace.profile.currency;

  const aiBudget = workspace.budgets.find((b) => b.planType === 'ai');
  const customBudget = workspace.budgets.find((b) => b.planType === 'custom');
  const aiAllocs = aiBudget
    ? workspace.budgetAllocations.filter((a) => a.budgetId === aiBudget.id)
    : [];
  const customAllocs = customBudget
    ? workspace.budgetAllocations.filter((a) => a.budgetId === customBudget.id)
    : [];

  const [hybridDraft, setHybridDraft] = useState<Record<string, number>>({});
  const [applying, setApplying] = useState(false);

  const categories = Array.from(
    new Set([
      ...aiAllocs.map((a) => a.categoryName),
      ...customAllocs.map((a) => a.categoryName),
    ])
  );

  const rows = categories.map((cat) => {
    const aiRow = aiAllocs.find((a) => a.categoryName === cat);
    const custRow = customAllocs.find((a) => a.categoryName === cat);
    const aiAmt = aiRow ? Number.parseFloat(aiRow.aiRecommendedAmount) : 0;
    const custAmt = custRow ? Number.parseFloat(custRow.allocatedAmount) : aiAmt;
    const blendedAmt =
      hybridDraft[cat] !== undefined ? hybridDraft[cat] : Math.round(((aiAmt + custAmt) / 2) * 100) / 100;
    return {
      categoryName: cat,
      categoryLabel: translateCategory(cat, language),
      categoryType: aiRow?.categoryType || custRow?.categoryType || 'discretionary',
      aiAmt,
      custAmt,
      blendedAmt,
      diff: Math.round((custAmt - aiAmt) * 100) / 100,
    };
  });

  const aiMonthlySave = rows
    .filter((r) => r.categoryType === 'savings')
    .reduce((s, r) => s + r.aiAmt, 0);
  const custMonthlySave = rows
    .filter((r) => r.categoryType === 'savings')
    .reduce((s, r) => s + r.custAmt, 0);
  const hybridMonthlySave = rows
    .filter((r) => r.categoryType === 'savings')
    .reduce((s, r) => s + r.blendedAmt, 0);

  const switchMode = async (mode: 'ai' | 'custom') => {
    setApplying(true);
    try {
      const res = await apiFetch<WorkspaceData>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ activeBudgetMode: mode }),
      });
      setWorkspace(res);
      onNotify('success', dict.budgets.toastModeSwitched);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر تبديل الخطة.'
            : 'Unable to switch plan.'
      );
    } finally {
      setApplying(false);
    }
  };

  const saveHybridPlan = async () => {
    setApplying(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/budgets/save', {
        method: 'POST',
        body: JSON.stringify({
          planType: 'hybrid',
          period: 'monthly',
          items: rows.map((r, idx) => ({
            categoryName: r.categoryName,
            categoryType: r.categoryType,
            allocatedAmount: r.blendedAmt,
            priority: idx + 1,
          })),
          activatePlan: true,
        }),
      });
      setWorkspace(res.workspace);
      onNotify(
        'success',
        isAr
          ? 'تم حفظ وتفعيل الميزانية المدمجة بنجاح.'
          : 'Blended budget plan saved and activated.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'فشل حفظ الخطة المدمجة.'
            : 'Failed to save blended plan.'
      );
    } finally {
      setApplying(false);
    }
  };

  const activeMode = workspace.preferences?.activeBudgetMode || 'ai';

  return (
    <div className="space-y-6">
      {/* Plan Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              {dict.budgets.modes.ai}
            </span>
            {activeMode === 'ai' && <StatusLabel tone="success" label={dict.common.active} />}
          </div>
          <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-2">
            {formatMoney(aiMonthlySave, cur, language)}
            <span className="text-xs font-normal text-[var(--sg-muted)]">
              {' '}
              {isAr ? '/ شهرياً مدخر' : '/ month saved'}
            </span>
          </div>
          <div className="text-xs text-[var(--sg-muted)] mt-1">
            {isAr ? 'الادخار السنوي:' : 'Yearly savings:'}{' '}
            <span className="ltr-num">{formatMoney(aiMonthlySave * 12, cur, language)}</span>
          </div>
          <button
            type="button"
            disabled={applying || activeMode === 'ai'}
            onClick={() => switchMode('ai')}
            className="mt-4 w-full py-2 text-xs font-semibold text-[var(--sg-ink)] rounded-lg border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] disabled:opacity-50"
          >
            {activeMode === 'ai'
              ? isAr
                ? 'الخطة المفعّلة حالياً'
                : 'Currently Using'
              : isAr
                ? 'اعتماد الخطة الذكية'
                : 'Use Smart Plan'}
          </button>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--sg-ink)]">
              {dict.budgets.modes.custom}
            </span>
            {activeMode === 'custom' && <StatusLabel tone="success" label={dict.common.active} />}
          </div>
          <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-2">
            {formatMoney(custMonthlySave, cur, language)}
            <span className="text-xs font-normal text-[var(--sg-muted)]">
              {' '}
              {isAr ? '/ شهرياً مدخر' : '/ month saved'}
            </span>
          </div>
          <div className="text-xs text-[var(--sg-muted)] mt-1">
            {isAr ? 'الادخار السنوي:' : 'Yearly savings:'}{' '}
            <span className="ltr-num">{formatMoney(custMonthlySave * 12, cur, language)}</span>
          </div>
          <button
            type="button"
            disabled={applying || activeMode === 'custom'}
            onClick={() => switchMode('custom')}
            className="mt-4 w-full py-2 text-xs font-semibold text-[var(--sg-ink)] rounded-lg border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] disabled:opacity-50"
          >
            {activeMode === 'custom'
              ? isAr
                ? 'الخطة المفعّلة حالياً'
                : 'Currently Using'
              : isAr
                ? 'اعتماد خطتي الشخصية'
                : 'Use Personal Plan'}
          </button>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#16A36A] dark:text-emerald-400">
              {dict.budgets.modes.hybrid}
            </span>
            {activeMode === 'hybrid' && <StatusLabel tone="success" label={dict.common.active} />}
          </div>
          <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-2">
            {formatMoney(hybridMonthlySave, cur, language)}
            <span className="text-xs font-normal text-[var(--sg-muted)]">
              {' '}
              {isAr ? '/ شهرياً مدخر' : '/ month saved'}
            </span>
          </div>
          <div className="text-xs text-[var(--sg-muted)] mt-1">
            {isAr ? 'الادخار السنوي:' : 'Yearly savings:'}{' '}
            <span className="ltr-num">{formatMoney(hybridMonthlySave * 12, cur, language)}</span>
          </div>
          <button
            type="button"
            disabled={applying}
            onClick={saveHybridPlan}
            className="mt-4 w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            {isAr ? 'حفظ واعتماد الخطة المدمجة' : 'Save & Use Blended Plan'}
          </button>
        </Card>
      </div>

      {/* Visual Comparison Chart */}
      <Card className="p-6">
        <SectionHeader
          title={dict.budgets.comparisonChartTitle}
          subtitle={
            isAr
              ? 'قارن حدود ذخيرة المقترحة مع أرقامك الخاصة، أو عدّل عمود الخطة المدمجة للوصول إلى حل وسط مريح.'
              : 'Compare THAKHIRA’s suggested limits with your own numbers, or adjust the Blended column to find a comfortable middle ground.'
          }
          action={
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--sg-muted)]">
              <GitCompare className="w-4 h-4" />
              {isAr ? 'يتحدّث فورياً' : 'Updates live'}
            </span>
          }
        />

        <div className="h-64 w-full mb-6" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows.slice(0, 8)} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--sg-chart-grid)" vertical={false} />
              <XAxis dataKey="categoryLabel" tick={{ fontSize: 11, fill: 'var(--sg-chart-tick)' }} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--sg-chart-tick)' }} />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                formatter={(v) => formatMoney(Number(v), cur, language)}
              />
              <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--sg-ink)' }} />
              <Bar
                dataKey="aiAmt"
                name={dict.budgets.modes.ai}
                fill="#2563EB"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="custAmt"
                name={dict.budgets.modes.custom}
                fill={isDark ? '#7DD3FC' : '#172B4D'}
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="blendedAmt"
                name={dict.budgets.modes.hybrid}
                fill="#20BBD6"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-[var(--sg-border)] text-xs font-semibold text-[var(--sg-muted)]">
                <th className="py-2.5 pe-4 text-start">{dict.budgets.colCategory}</th>
                <th className="py-2.5 pe-4 text-end">{dict.budgets.colAiSuggested}</th>
                <th className="py-2.5 pe-4 text-end">{dict.budgets.colMyCustom}</th>
                <th className="py-2.5 pe-4 text-end">{isAr ? 'الفرق' : 'Difference'}</th>
                <th className="py-2.5 text-end">
                  {isAr ? `الحد المدمج (${cur})` : `Blended Limit (${cur})`}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sg-border)] text-sm">
              {rows.map((r) => (
                <tr key={r.categoryName}>
                  <td className="py-2.5 pe-4 font-medium text-[var(--sg-ink)]">{r.categoryLabel}</td>
                  <td className="py-2.5 pe-4 text-end ltr-num font-mono tabular-nums text-[var(--sg-ink)]">
                    {formatMoney(r.aiAmt, cur, language)}
                  </td>
                  <td className="py-2.5 pe-4 text-end ltr-num font-mono tabular-nums text-[var(--sg-ink)]">
                    {formatMoney(r.custAmt, cur, language)}
                  </td>
                  <td
                    className={`py-2.5 pe-4 text-end ltr-num font-mono tabular-nums text-xs font-semibold ${
                      r.diff === 0
                        ? 'text-[var(--sg-muted)]'
                        : r.diff > 0
                          ? 'text-[#E6A23C] dark:text-amber-400'
                          : 'text-[#16A36A] dark:text-emerald-400'
                    }`}
                  >
                    {r.diff > 0 ? '+' : ''}
                    {formatMoney(r.diff, cur, language)}
                  </td>
                  <td className="py-2.5 text-end">
                    <input
                      type="number"
                      min="0"
                      step="10"
                      value={r.blendedAmt}
                      onChange={(e) =>
                        setHybridDraft((prev) => ({
                          ...prev,
                          [r.categoryName]: Math.max(0, Number.parseFloat(e.target.value) || 0),
                        }))
                      }
                      className="ltr-num w-28 px-2.5 py-1 text-sm font-mono font-semibold text-end border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
