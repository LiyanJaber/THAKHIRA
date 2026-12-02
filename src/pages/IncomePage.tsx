import React, { useState } from 'react';
import { ArrowRight, Calendar, Edit3, Plus, Trash2, Wallet } from 'lucide-react';
import { Card, EmptyState, Modal, SectionHeader, StatusLabel } from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { translateApiError, translateFrequency, translateSourceType } from '../i18n';
import { formatDateLocalized, formatMoney } from '../shared/currencies';
import type { IncomeSource, PageId, WorkspaceData } from '../types/spendguard';

export const IncomePage: React.FC<{
  workspace: WorkspaceData;
  onNavigate: (page: PageId) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, onNavigate, onNotify }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const cur = workspace.profile.currency;

  const [sourceType, setSourceType] = useState<'salary' | 'bonus' | 'commission' | 'freelance' | 'other'>('salary');
  const [sourceName, setSourceName] = useState(isAr ? 'الراتب الشهري' : 'Monthly Salary');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [depositing, setDepositing] = useState(false);

  // Add recurring income source form
  const [newSrcName, setNewSrcName] = useState('');
  const [newSrcType, setNewSrcType] = useState<'salary' | 'bonus' | 'commission' | 'freelance' | 'other'>('salary');
  const [newSrcAmount, setNewSrcAmount] = useState('');
  const [newSrcFreq, setNewSrcFreq] = useState<'monthly' | 'biweekly' | 'weekly'>('monthly');
  const [newSrcDay, setNewSrcDay] = useState('25');
  const [addingSrc, setAddingSrc] = useState(false);

  // Edit recurring income source modal
  const [editingSrc, setEditingSrc] = useState<IncomeSource | null>(null);
  const [editSrcName, setEditSrcName] = useState('');
  const [editSrcAmt, setEditSrcAmt] = useState('');
  const [editSrcFreq, setEditSrcFreq] = useState<'monthly' | 'biweekly' | 'weekly'>('monthly');
  const [editSrcDay, setEditSrcDay] = useState('25');
  const [savingSrcEdit, setSavingSrcEdit] = useState(false);

  const defaultSourceLabel = (val: typeof sourceType) => {
    if (val === 'salary') return isAr ? 'الراتب الشهري' : 'Monthly Salary';
    if (val === 'bonus') return isAr ? 'مكافأة' : 'Bonus';
    if (val === 'commission') return isAr ? 'عمولة' : 'Commission';
    if (val === 'freelance') return isAr ? 'عمل حر' : 'Freelance Work';
    return isAr ? 'دخل إضافي' : 'Other Income';
  };

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      onNotify(
        'error',
        isAr ? 'يرجى إدخال مبلغ أكبر من الصفر.' : 'Please enter an amount greater than zero.'
      );
      return;
    }
    setDepositing(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/income/deposit', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(amount),
          sourceType,
          sourceName: sourceName.trim() || (isAr ? 'إيداع دخل' : 'Income Deposit'),
          description: description.trim(),
          transactionDate: date,
          idempotencyKey: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      setWorkspace(res.workspace);
      setAmount('');
      setDescription('');
      onNotify('success', dict.income.toastDepositRecorded);
      onNavigate('ai-manager');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر تسجيل الدخل.'
            : 'Failed to record income.'
      );
    } finally {
      setDepositing(false);
    }
  };

  const simulateRecurring = async (
    srcName: string,
    srcAmt: string,
    srcType: 'salary' | 'bonus' | 'commission' | 'freelance' | 'other'
  ) => {
    setDepositing(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/income/deposit', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(srcAmt),
          sourceType: srcType,
          sourceName: srcName,
          description: isAr ? 'إيداع راتب دوري' : 'Regular payday deposit',
          transactionDate: new Date().toISOString().slice(0, 10),
          idempotencyKey: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      setWorkspace(res.workspace);
      onNotify(
        'success',
        isAr
          ? `تمت إضافة ${formatMoney(srcAmt, cur, language)} وتجهيز اقتراح التوزيع.`
          : `Added ${formatMoney(srcAmt, cur, language)} and prepared your suggested split.`
      );
      onNavigate('ai-manager');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر تسجيل الراتب.'
            : 'Failed to record payday.'
      );
    } finally {
      setDepositing(false);
    }
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSrcName.trim() || Number(newSrcAmount) <= 0) return;
    setAddingSrc(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/income/sources', {
        method: 'POST',
        body: JSON.stringify({
          name: newSrcName.trim(),
          sourceType: newSrcType,
          expectedAmount: Number(newSrcAmount),
          currency: cur,
          frequency: newSrcFreq,
          expectedDay: Number(newSrcDay) || 25,
        }),
      });
      setWorkspace(res.workspace);
      setNewSrcName('');
      setNewSrcAmount('');
      onNotify(
        'success',
        isAr
          ? 'تم حفظ مصدر الدخل المنتظم وتحديث الميزانيات.'
          : 'Regular income saved and budgets updated.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر حفظ مصدر الدخل.'
            : 'Failed to save income source.'
      );
    } finally {
      setAddingSrc(false);
    }
  };

  const openEditSource = (src: IncomeSource) => {
    setEditingSrc(src);
    setEditSrcName(src.name);
    setEditSrcAmt(src.expectedAmount);
    setEditSrcFreq(
      src.frequency === 'weekly' || src.frequency === 'biweekly' ? src.frequency : 'monthly'
    );
    setEditSrcDay(String(src.expectedDay || 25));
  };

  const handleSaveEditSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSrc || Number(editSrcAmt) <= 0) return;
    setSavingSrcEdit(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(
        `/api/income/sources/${editingSrc.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: editSrcName.trim(),
            expectedAmount: Number(editSrcAmt),
            frequency: editSrcFreq,
            expectedDay: Number(editSrcDay) || 25,
          }),
        }
      );
      setWorkspace(res.workspace);
      setEditingSrc(null);
      onNotify(
        'success',
        isAr
          ? 'تم تحديث الدخل المنتظم وتعديل خطتك المالية تلقائياً.'
          : 'Regular income updated and your budget plan adjusted automatically.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر تحديث مصدر الدخل.'
            : 'Unable to update income.'
      );
    } finally {
      setSavingSrcEdit(false);
    }
  };

  const handleDeleteSource = async (id: number) => {
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(`/api/income/sources/${id}`, {
        method: 'DELETE',
      });
      setWorkspace(res.workspace);
      onNotify(
        'info',
        isAr
          ? 'تم حذف مصدر الدخل وإعادة احتساب الميزانيات.'
          : 'Income stream removed and budgets recalculated.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر إزالة المصدر.'
            : 'Unable to remove source.'
      );
    }
  };

  const incomeHistory = workspace.transactions.filter((t) => t.type === 'income').slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Deposit Income Form */}
        <Card className="p-6 lg:col-span-6">
          <SectionHeader
            title={isAr ? 'تسجيل راتب أو دخل إضافي' : 'Record Paycheck or Extra Income'}
            subtitle={
              isAr
                ? 'يُضاف الدخل إلى حسابك اليومي ويُجهز اقتراح توزيع ذكي للفواتير والادخار'
                : 'Adding income puts money in your everyday account and creates a suggested split for bills and savings'
            }
          />

          <form onSubmit={handleDeposit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.income.sourceType}
                </label>
                <select
                  value={sourceType}
                  onChange={(e) => {
                    const val = e.target.value as typeof sourceType;
                    setSourceType(val);
                    setSourceName(defaultSourceLabel(val));
                  }}
                  className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                >
                  <option value="salary">{translateSourceType('salary', language)}</option>
                  <option value="bonus">{translateSourceType('bonus', language)}</option>
                  <option value="commission">{translateSourceType('commission', language)}</option>
                  <option value="freelance">{translateSourceType('freelance', language)}</option>
                  <option value="other">{translateSourceType('other', language)}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.shell.amountLabel.replace('{currency}', cur)}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="2500.00"
                  className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.income.sourceName}
                </label>
                <input
                  type="text"
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.shell.dateLabel}
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.notesLabel}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={isAr ? 'مثال: صافي الراتب الشهري' : 'e.g. Monthly take-home pay'}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={depositing}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors disabled:opacity-50"
            >
              <Wallet className="w-4 h-4" />
              {depositing
                ? isAr
                  ? 'جاري الإيداع...'
                  : 'Adding Deposit...'
                : isAr
                  ? 'إيداع واقتراح التوزيع'
                  : 'Deposit & Suggest Split'}
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          </form>
        </Card>

        {/* Recurring Income Sources */}
        <Card className="p-6 lg:col-span-6 space-y-5">
          <SectionHeader
            title={isAr ? 'مصادر دخلك المنتظمة' : 'Your Regular Paydays'}
            subtitle={
              isAr
                ? 'حافظ على تحديث راتبك المتوقع — تعتمد عليه الميزانية والتوقعات تلقائياً'
                : 'Keep your expected salary up to date — budgets and forecasts use this automatically'
            }
          />

          {workspace.incomeSources.length === 0 ? (
            <EmptyState
              icon={<Calendar className="w-5 h-5" />}
              title={dict.income.noSourcesTitle}
              description={
                isAr
                  ? 'أضف راتبك أو دخلك الحر المنتظم أدناه ليخطط ذخيرة ميزانيتك الشهرية بدقة.'
                  : 'Add your salary or regular freelance pay below so THAKHIRA can plan your monthly budget.'
              }
            />
          ) : (
            <div className="divide-y divide-[var(--sg-border)]">
              {workspace.incomeSources.map((src) => (
                <div key={src.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[var(--sg-ink)]">{src.name}</div>
                    <div className="text-xs text-[var(--sg-muted)]">
                      {translateSourceType(src.sourceType, language)} ·{' '}
                      {translateFrequency(src.frequency, language)} ·{' '}
                      {dict.income.expectedDayLabel.replace('{day}', String(src.expectedDay))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="ltr-num font-mono text-sm font-semibold text-[#16A36A] dark:text-emerald-400 tabular-nums">
                      {formatMoney(src.expectedAmount, src.currency, language)}
                    </span>
                    <button
                      type="button"
                      disabled={depositing}
                      onClick={() =>
                        simulateRecurring(src.name, src.expectedAmount, src.sourceType)
                      }
                      className="px-2.5 py-1.5 text-xs font-semibold text-[var(--sg-accent-ink)] bg-[var(--sg-accent-soft)] hover:opacity-90 rounded-lg whitespace-nowrap"
                    >
                      {dict.income.recordDepositNow}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditSource(src)}
                      className="p-1.5 text-[var(--sg-muted)] hover:text-[var(--sg-accent-ink)]"
                      aria-label={isAr ? 'تعديل مصدر الدخل' : 'Edit income source'}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSource(src.id)}
                      className="p-1.5 text-[var(--sg-muted)] hover:text-[#DC4C4C]"
                      aria-label={isAr ? 'حذف مصدر الدخل' : 'Remove income source'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddSource} className="pt-4 border-t border-[var(--sg-border)] space-y-3">
            <div className="text-xs font-semibold text-[var(--sg-ink)]">
              {isAr ? 'إضافة مصدر دخل منتظم آخر' : 'Add another regular income'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={newSrcName}
                onChange={(e) => setNewSrcName(e.target.value)}
                placeholder={isAr ? 'جهة العمل أو العميل' : 'Employer or client'}
                className="sm:col-span-2 px-3 py-1.5 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                required
              />
              <input
                type="number"
                step="0.01"
                min="1"
                value={newSrcAmount}
                onChange={(e) => setNewSrcAmount(e.target.value)}
                placeholder={dict.shell.amountLabel.replace('{currency}', cur)}
                className="ltr-num px-3 py-1.5 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                required
              />
              <select
                value={newSrcType}
                onChange={(e) => setNewSrcType(e.target.value as typeof newSrcType)}
                className="px-2.5 py-1.5 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              >
                <option value="salary">{translateSourceType('salary', language)}</option>
                <option value="freelance">{translateSourceType('freelance', language)}</option>
                <option value="commission">{translateSourceType('commission', language)}</option>
                <option value="bonus">{translateSourceType('bonus', language)}</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[var(--sg-muted)]">
                <select
                  value={newSrcFreq}
                  onChange={(e) => setNewSrcFreq(e.target.value as typeof newSrcFreq)}
                  className="px-2.5 py-1.5 border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] text-xs"
                >
                  <option value="monthly">{dict.frequencies.monthly}</option>
                  <option value="biweekly">{dict.frequencies.biweekly}</option>
                  <option value="weekly">{dict.frequencies.weekly}</option>
                </select>
                <span>{isAr ? 'يوم الصرف:' : 'Payday:'}</span>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={newSrcDay}
                  onChange={(e) => setNewSrcDay(e.target.value)}
                  className="ltr-num w-16 px-2 py-1 border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                />
              </div>
              <button
                type="submit"
                disabled={addingSrc}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[var(--sg-brand-navy)] hover:bg-[var(--sg-brand-navy-hover)] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {dict.common.save}
              </button>
            </div>
          </form>
        </Card>
      </div>

      {/* Income History */}
      <Card className="p-6">
        <SectionHeader
          title={isAr ? 'سجل إيداعات الدخل السابقة' : 'Past Income Deposits'}
          subtitle={isAr ? 'الأموال المستلمة في حساباتك' : 'Money received into your accounts'}
        />
        {incomeHistory.length === 0 ? (
          <div className="py-8 text-center text-sm text-[var(--sg-muted)]">
            {isAr
              ? 'لا توجد إيداعات دخل مسجلة بعد. استخدم النموذج أعلاه عند استلام دخلك.'
              : 'No income deposits recorded yet. Use the form above when you get paid.'}
          </div>
        ) : (
          <div className="divide-y divide-[var(--sg-border)]">
            {incomeHistory.map((tx) => (
              <div key={tx.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <div className="font-medium text-[var(--sg-ink)]">{tx.merchantOrSource}</div>
                  <div className="text-xs text-[var(--sg-muted)]">
                    {formatDateLocalized(tx.transactionDate, language)} ·{' '}
                    {tx.description || (isAr ? 'إيداع' : 'Deposit')}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <StatusLabel tone="success" label={isAr ? 'مضاف' : 'Added'} />
                  <span className="ltr-num font-mono font-semibold text-[#16A36A] dark:text-emerald-400 tabular-nums">
                    +{formatMoney(tx.amount, tx.currency, language)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(editingSrc)}
        onClose={() => setEditingSrc(null)}
        title={isAr ? 'تعديل الدخل المنتظم' : 'Edit Regular Income'}
      >
        <form onSubmit={handleSaveEditSource} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
              {dict.income.sourceName}
            </label>
            <input
              type="text"
              value={editSrcName}
              onChange={(e) => setEditSrcName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
              required
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.amountLabel.replace('{currency}', cur)}
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={editSrcAmt}
                onChange={(e) => setEditSrcAmt(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.income.frequency}
              </label>
              <select
                value={editSrcFreq}
                onChange={(e) => setEditSrcFreq(e.target.value as typeof editSrcFreq)}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              >
                <option value="monthly">{dict.frequencies.monthly}</option>
                <option value="biweekly">{dict.frequencies.biweekly}</option>
                <option value="weekly">{dict.frequencies.weekly}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {isAr ? 'يوم الصرف' : 'Payday'}
              </label>
              <input
                type="number"
                min="1"
                max="31"
                value={editSrcDay}
                onChange={(e) => setEditSrcDay(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingSrc(null)}
              className="px-4 py-2 text-sm text-[var(--sg-ink-secondary)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={savingSrcEdit}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              {savingSrcEdit
                ? dict.common.saving
                : isAr
                  ? 'حفظ وإعادة الاحتساب'
                  : 'Save & Recalculate'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
