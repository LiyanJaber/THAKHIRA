import React, { useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, PiggyBank, Plus, Trash2 } from 'lucide-react';
import { Card, EmptyState, Modal, SectionHeader, StatusLabel } from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { translateApiError, translateCategory } from '../i18n';
import { formatDateLocalized, formatMoney } from '../shared/currencies';
import type { SavingsGoal, WorkspaceData } from '../types/spendguard';

export const GoalsPage: React.FC<{
  workspace: WorkspaceData;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, onNotify }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const cur = workspace.profile.currency;

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Travel');
  const [targetAmount, setTargetAmount] = useState('');
  const [targetDate, setTargetDate] = useState(
    new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10)
  );
  const [monthlyContribution, setMonthlyContribution] = useState('150');
  const [saving, setSaving] = useState(false);

  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribType, setContribType] = useState<'deposit' | 'withdrawal'>('deposit');
  const [contribAmount, setContribAmount] = useState('');
  const [contribNote, setContribNote] = useState('');
  const [contributing, setContributing] = useState(false);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || Number(targetAmount) <= 0) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/goals', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          category,
          targetAmount: Number(targetAmount),
          targetDate,
          monthlyContribution: Number(monthlyContribution) || 100,
        }),
      });
      setWorkspace(res.workspace);
      setCreateOpen(false);
      setTitle('');
      setTargetAmount('');
      onNotify('success', dict.goals.toastGoalCreated);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر إنشاء الهدف.'
            : 'Unable to create goal.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal || Number(contribAmount) <= 0) return;
    setContributing(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(
        `/api/goals/${contribGoal.id}/contribute`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: Number(contribAmount),
            contributionType: contribType,
            note: contribNote.trim(),
          }),
        }
      );
      setWorkspace(res.workspace);
      setContribGoal(null);
      setContribAmount('');
      setContribNote('');
      onNotify(
        'success',
        contribType === 'deposit'
          ? isAr
            ? 'تم تحويل المساهمة من حسابك الرئيسي إلى هدف الادخار.'
            : 'Contribution transferred from main account to your goal.'
          : isAr
            ? 'تم استرداد المبلغ إلى حسابك الرئيسي.'
            : 'Withdrawal transferred back to your main account.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر تنفيذ التحويل.'
            : 'Goal transfer failed.'
      );
    } finally {
      setContributing(false);
    }
  };

  const handleDeleteGoal = async (id: number) => {
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(`/api/goals/${id}`, {
        method: 'DELETE',
      });
      setWorkspace(res.workspace);
      onNotify('info', dict.goals.toastGoalDeleted);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر حذف الهدف.'
            : 'Failed to delete goal.'
      );
    }
  };

  const computeEstimatedCompletion = (g: SavingsGoal) => {
    const remaining = Math.max(0, Number(g.targetAmount) - Number(g.currentAmount));
    if (remaining <= 0) return dict.common.completed;
    const monthly = Math.max(1, Number(g.monthlyContribution));
    const monthsNeeded = Math.ceil(remaining / monthly);
    const est = new Date();
    est.setMonth(est.getMonth() + monthsNeeded);
    return formatDateLocalized(est.toISOString().slice(0, 10), language);
  };

  const computeRequiredMonthly = (g: SavingsGoal) => {
    const remaining = Math.max(0, Number(g.targetAmount) - Number(g.currentAmount));
    if (remaining <= 0) return 0;
    const now = new Date();
    const tgt = new Date(g.targetDate);
    const months = Math.max(
      1,
      (tgt.getFullYear() - now.getFullYear()) * 12 + (tgt.getMonth() - now.getMonth())
    );
    return Math.round((remaining / months) * 100) / 100;
  };

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <SectionHeader
          title={dict.goals.title}
          subtitle={dict.goals.subtitle}
          action={
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {dict.goals.addGoalBtn}
            </button>
          }
        />

        {workspace.savingsGoals.length === 0 ? (
          <EmptyState
            icon={<PiggyBank className="w-5 h-5" />}
            title={dict.goals.noGoalsTitle}
            description={dict.goals.noGoalsDesc}
            actionLabel={dict.goals.addGoalBtn}
            onAction={() => setCreateOpen(true)}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {workspace.savingsGoals.map((g) => {
              const curr = Number(g.currentAmount);
              const tgt = Math.max(1, Number(g.targetAmount));
              const pct = Math.min(100, Math.round((curr / tgt) * 100));
              const reqMonthly = computeRequiredMonthly(g);
              const estDate = computeEstimatedCompletion(g);

              return (
                <div
                  key={g.id}
                  className="p-5 rounded-xl border border-[var(--sg-border)] bg-[var(--sg-card)] flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs text-[var(--sg-muted)]">
                          {translateCategory(g.category, language)}
                        </span>
                        <h3 className="text-base font-semibold text-[var(--sg-ink)]">{g.title}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteGoal(g.id)}
                        className="p-1 text-[var(--sg-muted)] hover:text-[#DC4C4C] dark:hover:text-red-400 transition-colors"
                        aria-label={dict.common.delete}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-4">
                      <div className="text-xs text-[var(--sg-muted)] mb-1">
                        {isAr ? 'المدخر حتى الآن' : 'Money saved so far'}
                      </div>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span className="ltr-num font-mono font-bold text-[var(--sg-ink)] tabular-nums">
                          {formatMoney(curr, cur, language)} / {formatMoney(tgt, cur, language)}
                        </span>
                        <StatusLabel
                          tone={pct >= 100 ? 'success' : 'info'}
                          label={`${pct}%`}
                        />
                      </div>
                      <div className="h-2 bg-[var(--sg-subtle)] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            pct >= 100 ? 'bg-[#16A36A]' : 'bg-[#2563EB]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="mt-4 space-y-1.5 text-xs text-[var(--sg-muted)]">
                      <div className="flex justify-between">
                        <span>{dict.goals.targetDateLabel}</span>
                        <span className="ltr-num font-mono text-[var(--sg-ink)]">
                          {formatDateLocalized(g.targetDate, language)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>
                          {isAr ? 'الادخار الشهري المطلوب' : 'Save each month to stay on time'}
                        </span>
                        <span className="ltr-num font-mono text-[var(--sg-ink)] tabular-nums">
                          {formatMoney(reqMonthly, cur, language)}
                          {isAr ? '/شهر' : '/mo'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>{isAr ? 'تاريخ الإنجاز المتوقع' : 'Estimated finish date'}</span>
                        <span className="ltr-num font-mono text-[#16A36A] dark:text-emerald-400">
                          {estDate}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-[var(--sg-border)] grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setContribGoal(g);
                        setContribType('deposit');
                        setContribAmount('100');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
                    >
                      <ArrowUpCircle className="w-3.5 h-3.5" />
                      {dict.goals.contributeBtn}
                    </button>
                    <button
                      type="button"
                      disabled={curr <= 0}
                      onClick={() => {
                        setContribGoal(g);
                        setContribType('withdrawal');
                        setContribAmount('50');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[var(--sg-ink-secondary)] bg-[var(--sg-input)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg disabled:opacity-40"
                    >
                      <ArrowDownCircle className="w-3.5 h-3.5" />
                      {isAr ? 'سحب مبلغ' : 'Take Out'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={dict.goals.createModalTitle}>
        <form onSubmit={handleCreateGoal} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
              {dict.goals.goalTitle}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={dict.goals.goalTitlePlaceholder}
              className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.goals.goalCategory}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              >
                <option value="Emergency Fund">{translateCategory('Emergency Fund', language)}</option>
                <option value="Travel">{translateCategory('Travel', language)}</option>
                <option value="Car">{translateCategory('Car', language)}</option>
                <option value="Technology">{translateCategory('Technology', language)}</option>
                <option value="Education">{translateCategory('Education', language)}</option>
                <option value="Custom">{translateCategory('Custom', language)}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.goals.targetAmount.replace('{currency}', cur)}
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] tabular-nums"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.goals.targetDateLabel}
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.goals.monthlyContribution.replace('{currency}', cur)}
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                value={monthlyContribution}
                onChange={(e) => setMonthlyContribution(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] tabular-nums"
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm text-[var(--sg-ink)] bg-[var(--sg-input)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              {saving ? dict.common.saving : dict.goals.addGoalBtn}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(contribGoal)}
        onClose={() => setContribGoal(null)}
        title={
          contribType === 'deposit'
            ? isAr
              ? `إيداع في "${contribGoal?.title}"`
              : `Contribute to ${contribGoal?.title}`
            : isAr
              ? `سحب من "${contribGoal?.title}"`
              : `Withdraw from ${contribGoal?.title}`
        }
      >
        <form onSubmit={handleContribution} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
              {dict.shell.amountLabel.replace('{currency}', cur)}
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={contribAmount}
              onChange={(e) => setContribAmount(e.target.value)}
              className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] tabular-nums"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
              {dict.shell.notesLabel}
            </label>
            <input
              type="text"
              value={contribNote}
              onChange={(e) => setContribNote(e.target.value)}
              placeholder={isAr ? 'مثال: إيداع شهري للهدف' : 'Monthly top-up'}
              className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setContribGoal(null)}
              className="px-4 py-2 text-sm text-[var(--sg-ink)] bg-[var(--sg-input)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={contributing}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              {contributing
                ? dict.common.processing
                : contribType === 'deposit'
                  ? isAr
                    ? 'تأكيد الإيداع'
                    : 'Confirm Deposit'
                  : isAr
                    ? 'تأكيد السحب'
                    : 'Confirm Withdrawal'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
