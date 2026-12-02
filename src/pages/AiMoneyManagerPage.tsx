import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  Card,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
  ConfirmDialog,
  EmptyState,
  SectionHeader,
  StatusLabel,
} from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  translateAllocationLabel,
  translateApiError,
  translateCategory,
  translateCategoryType,
} from '../i18n';
import { formatDateLocalized, formatMoney } from '../shared/currencies';
import type { AllocationProposalItem, PageId, WorkspaceData } from '../types/spendguard';

const PIE_COLORS_LIGHT = ['#172B4D', '#2563EB', '#16A36A', '#20BBD6', '#E6A23C'];
const PIE_COLORS_DARK = ['#60A5FA', '#3B82F6', '#34D399', '#22D3EE', '#FBBF24'];

export const AiMoneyManagerPage: React.FC<{
  workspace: WorkspaceData;
  onNavigate: (page: PageId, subTab?: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, onNavigate, onNotify }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { isDark } = useTheme();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';

  const pieColors = isDark ? PIE_COLORS_DARK : PIE_COLORS_LIGHT;
  const cur = workspace.profile.currency;

  const pendingAlloc = workspace.salaryAllocations.find((a) => a.status === 'pending');
  const [editedItems, setEditedItems] = useState<AllocationProposalItem[]>([]);
  const [confirmDecision, setConfirmDecision] = useState<'approve' | 'reject' | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [generatingBudget, setGeneratingBudget] = useState(false);

  useEffect(() => {
    if (pendingAlloc) {
      setEditedItems(pendingAlloc.proposalItems.map((i) => ({ ...i })));
    } else {
      setEditedItems([]);
    }
  }, [pendingAlloc?.id]);

  const totalPending = pendingAlloc ? Number.parseFloat(pendingAlloc.totalAmount) : 0;
  const currentEditedSum = editedItems.reduce((s, i) => s + (Number(i.editedAmount) || 0), 0);
  const diff = Math.round((totalPending - currentEditedSum) * 100) / 100;

  const updateItemAmount = (key: string, val: string) => {
    const num = Math.max(0, Number.parseFloat(val) || 0);
    setEditedItems((prev) =>
      prev.map((item) =>
        item.key === key
          ? {
              ...item,
              editedAmount: num,
              percentage: totalPending > 0 ? Math.round((num / totalPending) * 10000) / 100 : 0,
            }
          : item
      )
    );
  };

  const handleDecision = async () => {
    if (!pendingAlloc || !confirmDecision) return;
    setDeciding(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(
        `/api/allocations/${pendingAlloc.id}/decide`,
        {
          method: 'POST',
          body: JSON.stringify({
            action: confirmDecision,
            editedItems: confirmDecision === 'approve' ? editedItems : undefined,
          }),
        }
      );
      setWorkspace(res.workspace);
      setConfirmDecision(null);
      onNotify(
        confirmDecision === 'approve' ? 'success' : 'info',
        confirmDecision === 'approve' ? dict.aiManager.toastExecuted : dict.aiManager.toastRejected
      );
    } catch (err) {
      setConfirmDecision(null);
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر تنفيذ توزيع الراتب.'
            : 'Unable to process paycheck split.'
      );
    } finally {
      setDeciding(false);
    }
  };

  const handleRegenerateAiBudget = async () => {
    setGeneratingBudget(true);
    try {
      const res = await apiFetch<{ usedAi: boolean; workspace: WorkspaceData }>(
        '/api/budgets/generate-ai',
        { method: 'POST' }
      );
      setWorkspace(res.workspace);
      onNotify('success', dict.aiManager.toastInsightsRefreshed);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر تحديث الخطة الذكية.'
            : 'Failed to refresh smart budget.'
      );
    } finally {
      setGeneratingBudget(false);
    }
  };

  const aiBudget = workspace.budgets.find((b) => b.planType === 'ai');
  const aiAllocations = aiBudget
    ? workspace.budgetAllocations.filter((a) => a.budgetId === aiBudget.id)
    : [];

  return (
    <div className="space-y-8">
      {/* Section 1: Signature Salary & Bonus Split Proposal */}
      <Card className="p-6">
        <SectionHeader
          title={dict.aiManager.paycheckTitle}
          subtitle={
            isAr
              ? 'عندما يصلك دخل جديد، يقترح ذخيرة كيفية توزيعه بين الفواتير والادخار والإنفاق اليومي — ولا يُنقل أي مبلغ قبل موافقتك'
              : 'Whenever pay arrives, THAKHIRA suggests how much to set aside for bills, savings, and everyday spending — you decide before anything moves'
          }
          action={
            <button
              type="button"
              onClick={() => onNavigate('transactions', 'income')}
              className="px-3.5 py-2 text-xs font-semibold text-[var(--sg-accent-ink)] bg-[var(--sg-accent-soft)] hover:opacity-90 rounded-lg whitespace-nowrap"
            >
              {dict.shell.addPaycheckOrBonus}
            </button>
          }
        />

        {pendingAlloc ? (
          <div className="space-y-6">
            <div className="p-4 rounded-xl bg-[var(--sg-subtle)] border border-[var(--sg-border)] flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-[var(--sg-accent-ink)]">
                  {isAr ? 'بانتظار موافقتك' : 'Waiting for Your Approval'} —{' '}
                  {pendingAlloc.allocationKind === 'bonus'
                    ? isAr
                      ? 'إيداع مكافأة'
                      : 'Bonus Deposit'
                    : isAr
                      ? 'إيداع راتب'
                      : 'Paycheck Deposit'}
                </div>
                <div className="ltr-num text-xl font-bold text-[var(--sg-ink)] tabular-nums mt-0.5">
                  {formatMoney(totalPending, pendingAlloc.currency, language)}
                </div>
                <p className="text-xs text-[var(--sg-ink-secondary)] mt-1 max-w-2xl">
                  {pendingAlloc.aiSummary}
                </p>
              </div>
              <div className="text-end shrink-0">
                <div className="text-xs text-[var(--sg-muted)]">
                  {isAr ? 'إجمالي الموزّع' : 'Total Assigned'}
                </div>
                <div
                  className={`ltr-num text-sm font-mono font-bold tabular-nums ${
                    Math.abs(diff) <= 0.05
                      ? 'text-[#16A36A] dark:text-emerald-400'
                      : 'text-[#DC4C4C] dark:text-red-400'
                  }`}
                >
                  {Math.abs(diff) <= 0.05
                    ? isAr
                      ? 'متوازن (100%)'
                      : 'Balanced (100%)'
                    : isAr
                      ? `${diff > 0 ? '+' : ''}${formatMoney(diff, pendingAlloc.currency, language)} غير موزّع`
                      : `${diff > 0 ? '+' : ''}${formatMoney(diff, pendingAlloc.currency, language)} unassigned`}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-4 h-60" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={editedItems.map((i) => ({
                        name: translateAllocationLabel(i.key, i.label, language),
                        value: i.editedAmount,
                      }))}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={84}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {editedItems.map((_, idx) => (
                        <Cell key={idx} fill={pieColors[idx % pieColors.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                      formatter={(val) => formatMoney(Number(val), pendingAlloc.currency, language)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="lg:col-span-8 space-y-3">
                {editedItems.map((item, idx) => (
                  <div
                    key={item.key}
                    className="p-3.5 rounded-lg border border-[var(--sg-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: pieColors[idx % pieColors.length] }}
                        />
                        <span className="text-sm font-semibold text-[var(--sg-ink)]">
                          {translateAllocationLabel(item.key, item.label, language)}
                        </span>
                        <span className="ltr-num text-xs text-[var(--sg-muted)] tabular-nums">
                          ({item.percentage}%)
                        </span>
                      </div>
                      <p className="text-xs text-[var(--sg-muted)] mt-1">{item.reasoning}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="ltr-num text-xs text-[var(--sg-muted)] font-mono">
                        {pendingAlloc.currency}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.editedAmount}
                        onChange={(e) => updateItemAmount(item.key, e.target.value)}
                        className="ltr-num w-28 px-2.5 py-1.5 text-sm font-mono font-semibold text-end border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                      />
                    </div>
                  </div>
                ))}

                <div className="pt-3 flex flex-wrap items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmDecision('reject')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#DC4C4C] dark:text-red-400 bg-[var(--sg-input)] border border-red-200 dark:border-red-800/60 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg"
                  >
                    <XCircle className="w-4 h-4" />
                    {dict.aiManager.rejectSplitBtn}
                  </button>
                  <button
                    type="button"
                    disabled={Math.abs(diff) > 0.05}
                    onClick={() => setConfirmDecision('approve')}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-[#16A36A] hover:bg-emerald-700 rounded-lg disabled:opacity-40"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {dict.aiManager.executeSplitBtn}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <EmptyState
            icon={<Sparkles className="w-5 h-5" />}
            title={dict.aiManager.noPendingSplits}
            description={dict.aiManager.noPendingSplitsDesc}
            actionLabel={isAr ? 'الانتقال إلى الدخل والرواتب' : 'Go to Income & Paydays'}
            onAction={() => onNavigate('transactions', 'income')}
          />
        )}

        {/* History of Paycheck Splits */}
        {workspace.salaryAllocations.filter((a) => a.status !== 'pending').length > 0 && (
          <div className="mt-8 pt-6 border-t border-[var(--sg-border)]">
            <h3 className="text-sm font-semibold text-[var(--sg-ink)] mb-3">
              {dict.aiManager.pastSplitsTitle}
            </h3>
            <div className="divide-y divide-[var(--sg-border)]">
              {workspace.salaryAllocations
                .filter((a) => a.status !== 'pending')
                .slice(0, 5)
                .map((a) => (
                  <div key={a.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-[var(--sg-ink)]">
                        {a.allocationKind === 'bonus'
                          ? isAr
                            ? 'توزيع مكافأة'
                            : 'Bonus Split'
                          : isAr
                            ? 'توزيع راتب'
                            : 'Salary Split'}
                      </span>{' '}
                      ·{' '}
                      <span className="text-[var(--sg-muted)]">
                        {formatDateLocalized(a.createdAt.slice(0, 10), language)}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusLabel
                        tone={a.status === 'executed' ? 'success' : 'neutral'}
                        label={
                          a.status === 'executed'
                            ? dict.aiManager.statusExecuted
                            : dict.aiManager.statusRejected
                        }
                      />
                      <span className="ltr-num font-mono font-semibold tabular-nums text-[var(--sg-ink)]">
                        {formatMoney(a.totalAmount, a.currency, language)}
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </Card>

      {/* Section 2: Smart Monthly Budget Suggestions */}
      <Card className="p-6">
        <SectionHeader
          title={isAr ? 'اقتراحات الميزانية الشهرية الذكية' : 'Smart Monthly Budget Suggestions'}
          subtitle={
            isAr
              ? 'حدود إنفاق مقترحة تُبنى تلقائياً من دخلك وفواتيرك وتاريخ مصروفاتك وأهدافك'
              : 'Suggested spending limits built automatically from your income, bills, spending history, and goals'
          }
          action={
            <button
              type="button"
              onClick={handleRegenerateAiBudget}
              disabled={generatingBudget}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${generatingBudget ? 'animate-spin' : ''}`} />
              {generatingBudget
                ? isAr
                  ? 'جاري التحديث...'
                  : 'Updating Plan...'
                : isAr
                  ? 'تحديث الخطة الذكية'
                  : 'Refresh Smart Plan'}
            </button>
          }
        />

        {workspace.insights[0] && (
          <div className="mb-5 p-4 rounded-xl bg-[var(--sg-accent-soft)] border border-[var(--sg-accent)]/30 text-xs text-[var(--sg-ink)] leading-relaxed">
            <strong>
              {isAr ? 'لماذا يوصي ذخيرة بهذه الخطة:' : 'Why THAKHIRA recommends this:'}
            </strong>{' '}
            {workspace.insights[0].summary}{' '}
            <span className="text-[var(--sg-ink-secondary)]">({workspace.insights[0].reasoning})</span>
          </div>
        )}

        {aiAllocations.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="w-5 h-5" />}
            title={isAr ? 'لم يتم إنشاء الميزانية الذكية بعد' : 'Smart budget not generated yet'}
            description={
              isAr
                ? 'اضغط "تحديث الخطة الذكية" لبناء حدود الفئات الشهرية بناءً على ملفك المالي.'
                : 'Click Refresh Smart Plan to build monthly category limits from your financial profile.'
            }
            actionLabel={isAr ? 'بناء الخطة الذكية' : 'Build Smart Plan'}
            onAction={handleRegenerateAiBudget}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {aiAllocations.map((al) => {
              const spent = workspace.analytics.categoryTotalsThisMonth[al.categoryName] ?? 0;
              return (
                <div
                  key={al.id}
                  className="p-4 rounded-lg border border-[var(--sg-border)] bg-[var(--sg-subtle)]/40 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--sg-ink)]">
                        {translateCategory(al.categoryName, language)}
                      </span>
                      <span className="ltr-num font-mono text-sm font-bold text-[#2563EB] dark:text-blue-400 tabular-nums">
                        {formatMoney(al.aiRecommendedAmount, cur, language)}
                        <span className="text-xs font-normal text-[var(--sg-muted)] ms-1">
                          ({al.percentage}%)
                        </span>
                      </span>
                    </div>
                    <p className="text-xs text-[var(--sg-muted)] mt-1.5 leading-relaxed">
                      {al.aiReasoning}
                    </p>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-[var(--sg-border)] flex items-center justify-between text-[11px] text-[var(--sg-muted)]">
                    <span>{translateCategoryType(al.categoryType, language)}</span>
                    <span className="ltr-num tabular-nums">
                      {isAr ? 'المنفق هذا الشهر:' : 'Spent this month:'}{' '}
                      {formatMoney(spent, cur, language)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(confirmDecision)}
        onClose={() => setConfirmDecision(null)}
        onConfirm={handleDecision}
        loading={deciding}
        title={
          confirmDecision === 'approve'
            ? dict.aiManager.executeSplitBtn
            : dict.aiManager.rejectSplitBtn
        }
        message={
          confirmDecision === 'approve'
            ? isAr
              ? 'سيتم نقل مبالغ الادخار واحتياطي الطوارئ والأهداف من حسابك الرئيسي إلى محافظها المخصصة. هل تريد المتابعة؟'
              : 'This will move the savings, emergency reserve, and goal amounts out of your main spending account into your dedicated pots. Ready to proceed?'
            : isAr
              ? 'هل أنت متأكد؟ سيبقى كامل هذا الإيداع في حساب الإنفاق اليومي الرئيسي.'
              : 'Are you sure? All of this deposit will stay in your main spending account.'
        }
        confirmLabel={
          confirmDecision === 'approve'
            ? isAr
              ? 'نعم، نفّذ التحويل'
              : 'Yes, Move Money'
            : dict.aiManager.rejectSplitBtn
        }
        confirmTone={confirmDecision === 'reject' ? 'danger' : 'primary'}
      />
    </div>
  );
};
