import React, { useEffect, useState } from 'react';
import { Check, Pause, Play, Plus, Receipt, Repeat, Trash2 } from 'lucide-react';
import { Card, EmptyState, Modal, SectionHeader, StatusLabel } from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { translateApiError, translateCategory, translateFrequency } from '../i18n';
import { convertCurrency, formatDateLocalized, formatMoney } from '../shared/currencies';
import type { WorkspaceData } from '../types/spendguard';

export type ObligationsTab = 'bills' | 'subscriptions' | 'loans';

export const BillsAndSubscriptionsPage: React.FC<{
  workspace: WorkspaceData;
  initialTab?: ObligationsTab;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, initialTab = 'bills', onNotify }) => {
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const [activeTab, setActiveTab] = useState<ObligationsTab>(initialTab);
  const cur = workspace.profile.currency;

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const unpaidBillsTotal = workspace.bills
    .filter((b) => !b.isPaid)
    .reduce((s, b) => s + convertCurrency(Number.parseFloat(b.amount) || 0, b.currency, cur), 0);
  const unpaidCount = workspace.bills.filter((b) => !b.isPaid).length;
  const activeDebtsCount = workspace.debts.filter((d) => d.remainingInstallments > 0).length;

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5">
          <div className="text-xs text-[var(--sg-muted)]">{dict.obligations.upcomingBillsTotal}</div>
          <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-1">
            {formatMoney(unpaidBillsTotal, cur, language)}
          </div>
          <p className="text-xs text-[var(--sg-muted)] mt-1">
            {isAr
              ? `${unpaidCount} فواتير بانتظار السداد`
              : `${unpaidCount} bills waiting to be paid`}
          </p>
        </Card>
        <Card className="p-5">
          <div className="text-xs text-[var(--sg-muted)]">{dict.obligations.monthlySubsTotal}</div>
          <div className="ltr-num text-2xl font-bold text-[#2563EB] dark:text-blue-400 tabular-nums mt-1">
            {formatMoney(workspace.analytics.monthlySubscriptionsCost, cur, language)}
          </div>
          <p className="text-xs text-[var(--sg-muted)] mt-1">
            {isAr
              ? `حوالي ${formatMoney(workspace.analytics.annualSubscriptionsCost, cur, language)} سنوياً`
              : `About ${formatMoney(workspace.analytics.annualSubscriptionsCost, cur, language)} per year`}
          </p>
        </Card>
        <Card className="p-5">
          <div className="text-xs text-[var(--sg-muted)]">
            {isAr ? 'أقساط القروض الشهرية' : 'Monthly Loan Payments'}
          </div>
          <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-1">
            {formatMoney(workspace.analytics.monthlyDebtInstallments, cur, language)}
          </div>
          <p className="text-xs text-[var(--sg-muted)] mt-1">
            {isAr
              ? `${activeDebtsCount} خطط سداد نشطة`
              : `${activeDebtsCount} active payment plans`}
          </p>
        </Card>
      </div>

      {/* Unified Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[var(--sg-card)] border border-[var(--sg-border)] rounded-xl">
        {[
          { id: 'bills' as const, label: dict.obligations.tabs.bills },
          { id: 'subscriptions' as const, label: dict.obligations.tabs.subscriptions },
          { id: 'loans' as const, label: dict.obligations.tabs.debts },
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

      {activeTab === 'subscriptions' ? (
        <SubscriptionsPage workspace={workspace} onNotify={onNotify} hideSummaryCards />
      ) : activeTab === 'loans' ? (
        <BillsDebtsPage workspace={workspace} onNotify={onNotify} section="loans" />
      ) : (
        <BillsDebtsPage workspace={workspace} onNotify={onNotify} section="bills" />
      )}
    </div>
  );
};

export const SubscriptionsPage: React.FC<{
  workspace: WorkspaceData;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  hideSummaryCards?: boolean;
}> = ({ workspace, onNotify, hideSummaryCards = false }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const cur = workspace.profile.currency;

  const [openAdd, setOpenAdd] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [freq, setFreq] = useState<'weekly' | 'monthly' | 'quarterly' | 'yearly'>('monthly');
  const [nextDate, setNextDate] = useState(new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState('Subscriptions');
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || Number(amount) <= 0) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/subscriptions', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          amount: Number(amount),
          currency: cur,
          billingFrequency: freq,
          nextPaymentDate: nextDate,
          category,
        }),
      });
      setWorkspace(res.workspace);
      setOpenAdd(false);
      setName('');
      setAmount('');
      onNotify('success', dict.obligations.toastSubAdded);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر إضافة الاشتراك.'
            : 'Unable to add subscription.'
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (id: number, isActive: boolean) => {
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(`/api/subscriptions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !isActive }),
      });
      setWorkspace(res.workspace);
      onNotify(
        'info',
        isActive
          ? isAr
            ? 'تم إيقاف الاشتراك مؤقتاً.'
            : 'Subscription paused.'
          : isAr
            ? 'تم استئناف الاشتراك.'
            : 'Subscription resumed.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر تحديث الاشتراك.'
            : 'Unable to update.'
      );
    }
  };

  const removeSub = async (id: number) => {
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(`/api/subscriptions/${id}`, {
        method: 'DELETE',
      });
      setWorkspace(res.workspace);
      onNotify('info', dict.obligations.toastSubDeleted);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر حذف الاشتراك.'
            : 'Unable to remove.'
      );
    }
  };

  return (
    <div className="space-y-6">
      {!hideSummaryCards && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="p-5">
            <div className="text-xs text-[var(--sg-muted)]">{dict.obligations.monthlySubsTotal}</div>
            <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-1">
              {formatMoney(workspace.analytics.monthlySubscriptionsCost, cur, language)}
            </div>
          </Card>
          <Card className="p-5">
            <div className="text-xs text-[var(--sg-muted)]">
              {isAr ? 'الاشتراكات السنوية' : 'Yearly Subscriptions'}
            </div>
            <div className="ltr-num text-2xl font-bold text-[#2563EB] dark:text-blue-400 tabular-nums mt-1">
              {formatMoney(workspace.analytics.annualSubscriptionsCost, cur, language)}
            </div>
          </Card>
          <Card className="p-5">
            <div className="text-xs text-[var(--sg-muted)]">
              {isAr ? 'الاشتراكات النشطة' : 'Active Memberships'}
            </div>
            <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-1">
              {workspace.subscriptions.filter((s) => s.isActive).length}
            </div>
          </Card>
        </div>
      )}

      <Card className="p-6">
        <SectionHeader
          title={isAr ? 'الاشتراكات والعضويات' : 'Subscriptions & Memberships'}
          subtitle={
            isAr
              ? 'تابع اشتراكات البث والتطبيقات والنوادي والمدفوعات المتكررة'
              : 'Keep track of streaming, software, gym, and other repeating charges'
          }
          action={
            <button
              type="button"
              onClick={() => setOpenAdd(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {dict.obligations.addSubBtn}
            </button>
          }
        />

        {workspace.subscriptions.length === 0 ? (
          <EmptyState
            icon={<Repeat className="w-5 h-5" />}
            title={dict.obligations.noSubsTitle}
            description={dict.obligations.noSubsDesc}
            actionLabel={dict.obligations.addSubBtn}
            onAction={() => setOpenAdd(true)}
          />
        ) : (
          <div className="divide-y divide-[var(--sg-border)]">
            {workspace.subscriptions.map((sub) => (
              <div
                key={sub.id}
                className={`py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  sub.isActive ? '' : 'opacity-60'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-semibold text-[var(--sg-ink)]">{sub.name}</span>
                    {sub.isFlaggedExpensive && (
                      <StatusLabel tone="warning" label={dict.obligations.flaggedExpensive} />
                    )}
                    {!sub.isActive && <StatusLabel tone="neutral" label={dict.common.paused} />}
                  </div>
                  <div className="text-xs text-[var(--sg-muted)] mt-0.5">
                    {translateCategory(sub.category, language)} ·{' '}
                    {translateFrequency(sub.billingFrequency, language)} ·{' '}
                    {dict.obligations.nextCharge.replace(
                      '{date}',
                      formatDateLocalized(sub.nextPaymentDate, language)
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="ltr-num font-mono text-sm font-bold text-[var(--sg-ink)] tabular-nums">
                    {formatMoney(sub.amount, sub.currency, language)}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleActive(sub.id, sub.isActive)}
                    className="p-1.5 text-[var(--sg-muted)] hover:text-[#2563EB] dark:hover:text-blue-400 rounded border border-[var(--sg-border)] bg-[var(--sg-input)]"
                    aria-label={sub.isActive ? dict.obligations.pauseBtn : dict.obligations.resumeBtn}
                  >
                    {sub.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSub(sub.id)}
                    className="p-1.5 text-[var(--sg-muted)] hover:text-[#DC4C4C] dark:hover:text-red-400"
                    aria-label={dict.common.delete}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={openAdd} onClose={() => setOpenAdd(false)} title={dict.obligations.subModalTitle}>
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
              {dict.obligations.subName}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={dict.obligations.subNamePlaceholder}
              className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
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
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] tabular-nums"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.income.frequency}
              </label>
              <select
                value={freq}
                onChange={(e) => setFreq(e.target.value as typeof freq)}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              >
                <option value="weekly">{dict.frequencies.weekly}</option>
                <option value="monthly">{dict.frequencies.monthly}</option>
                <option value="quarterly">{dict.frequencies.quarterly}</option>
                <option value="yearly">{dict.frequencies.yearly}</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {isAr ? 'تاريخ التجديد القادم' : 'Next renewal date'}
              </label>
              <input
                type="date"
                value={nextDate}
                onChange={(e) => setNextDate(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.categoryLabel}
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOpenAdd(false)}
              className="px-4 py-2 text-sm text-[var(--sg-ink)] bg-[var(--sg-input)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              {saving ? dict.common.saving : dict.obligations.addSubBtn}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const BillsDebtsPage: React.FC<{
  workspace: WorkspaceData;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  section?: 'all' | 'bills' | 'loans';
}> = ({ workspace, onNotify, section = 'all' }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const cur = workspace.profile.currency;

  const [billModal, setBillModal] = useState(false);
  const [billTitle, setBillTitle] = useState('');
  const [billCategory, setBillCategory] = useState('Utilities');
  const [billAmount, setBillAmount] = useState('');
  const [billDue, setBillDue] = useState(new Date().toISOString().slice(0, 10));

  const [debtModal, setDebtModal] = useState(false);
  const [debtName, setDebtName] = useState('');
  const [lender, setLender] = useState('');
  const [principal, setPrincipal] = useState('');
  const [outstanding, setOutstanding] = useState('');
  const [installment, setInstallment] = useState('');
  const [apr, setApr] = useState('0');
  const [remainingCount, setRemainingCount] = useState('12');
  const [debtDue, setDebtDue] = useState(new Date().toISOString().slice(0, 10));
  const [terms, setTerms] = useState(isAr ? 'قسط شهري ثابت' : 'Fixed monthly payment');
  const [busy, setBusy] = useState(false);

  const handleAddBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/bills', {
        method: 'POST',
        body: JSON.stringify({
          title: billTitle.trim(),
          category: billCategory,
          amount: Number(billAmount),
          currency: cur,
          dueDate: billDue,
        }),
      });
      setWorkspace(res.workspace);
      setBillModal(false);
      setBillTitle('');
      setBillAmount('');
      onNotify('success', dict.obligations.toastBillAdded);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر حفظ الفاتورة.'
            : 'Unable to save bill.'
      );
    } finally {
      setBusy(false);
    }
  };

  const payBill = async (id: number) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(`/api/bills/${id}/pay`, {
        method: 'POST',
      });
      setWorkspace(res.workspace);
      onNotify(
        'success',
        isAr
          ? 'تم سداد الفاتورة وإضافتها إلى سجل المعاملات.'
          : 'Bill paid and added to your activity history.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'فشل سداد الفاتورة.'
            : 'Bill payment failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const deleteBill = async (id: number) => {
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(`/api/bills/${id}`, {
        method: 'DELETE',
      });
      setWorkspace(res.workspace);
      onNotify('info', dict.obligations.toastBillDeleted);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر حذف الفاتورة.'
            : 'Unable to remove bill.'
      );
    }
  };

  const handleAddDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/debts', {
        method: 'POST',
        body: JSON.stringify({
          name: debtName.trim(),
          lender: lender.trim(),
          totalPrincipal: Number(principal),
          outstandingBalance: Number(outstanding),
          monthlyInstallment: Number(installment),
          interestRate: Number(apr) || 0,
          nextDueDate: debtDue,
          remainingInstallments: Number(remainingCount) || 1,
          repaymentTerms: terms.trim(),
        }),
      });
      setWorkspace(res.workspace);
      setDebtModal(false);
      setDebtName('');
      onNotify('success', dict.obligations.toastDebtAdded);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر حفظ القرض.'
            : 'Unable to save loan.'
      );
    } finally {
      setBusy(false);
    }
  };

  const payInstallment = async (id: number) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(
        `/api/debts/${id}/pay-installment`,
        { method: 'POST' }
      );
      setWorkspace(res.workspace);
      onNotify('success', dict.obligations.toastDebtPaid);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'فشل تسجيل الدفعة.'
            : 'Payment failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const deleteDebt = async (id: number) => {
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(`/api/debts/${id}`, {
        method: 'DELETE',
      });
      setWorkspace(res.workspace);
      onNotify('info', dict.obligations.toastDebtDeleted);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر حذف القرض.'
            : 'Unable to remove loan.'
      );
    }
  };

  return (
    <div className="space-y-6">
      {(section === 'all' || section === 'bills') && (
        <Card className="p-6">
          <SectionHeader
            title={isAr ? 'الفواتير القادمة والدورية' : 'Upcoming & Regular Bills'}
            subtitle={
              isAr
                ? 'يحجز ذخيرة مبالغ الفواتير غير المدفوعة تلقائياً. اضغط "دفع الآن" عند سدادها.'
                : 'THAKHIRA sets money aside for unpaid bills automatically. Click Pay Now when you pay one.'
            }
            action={
              <button
                type="button"
                onClick={() => setBillModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {dict.obligations.addBillBtn}
              </button>
            }
          />

          {workspace.bills.length === 0 ? (
            <EmptyState
              icon={<Receipt className="w-5 h-5" />}
              title={dict.obligations.noBillsTitle}
              description={dict.obligations.noBillsDesc}
              actionLabel={dict.obligations.addBillBtn}
              onAction={() => setBillModal(true)}
            />
          ) : (
            <div className="divide-y divide-[var(--sg-border)]">
              {workspace.bills.map((b) => (
                <div
                  key={b.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-[var(--sg-ink)]">{b.title}</div>
                    <div className="text-xs text-[var(--sg-muted)]">
                      {translateCategory(b.category, language)} ·{' '}
                      {dict.obligations.dueDateLabel.replace(
                        '{date}',
                        formatDateLocalized(b.dueDate, language)
                      )}{' '}
                      · {b.isEssential ? dict.common.essential : dict.common.optional}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="ltr-num font-mono text-sm font-bold text-[var(--sg-ink)] tabular-nums">
                      {formatMoney(b.amount, b.currency, language)}
                    </span>
                    {b.isPaid ? (
                      <StatusLabel tone="success" label={dict.common.paid} />
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => payBill(b.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[var(--sg-brand-navy)] hover:bg-[var(--sg-brand-navy-hover)] rounded-lg whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isAr ? 'دفع الآن' : 'Pay Now'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteBill(b.id)}
                      className="p-1.5 text-[var(--sg-muted)] hover:text-[#DC4C4C] dark:hover:text-red-400"
                      aria-label={dict.common.delete}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {(section === 'all' || section === 'loans') && (
        <Card className="p-6">
          <SectionHeader
            title={isAr ? 'القروض وخطط السداد الشهرية' : 'Loans & Monthly Payment Plans'}
            subtitle={
              isAr
                ? 'تابع المتبقي للسداد وسجّل الأقساط الشهرية بسهولة'
                : 'Track how much is left to pay off and record monthly installments'
            }
            action={
              <button
                type="button"
                onClick={() => setDebtModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--sg-ink)] bg-[var(--sg-subtle)] hover:bg-[var(--sg-hover)] border border-[var(--sg-border)] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {dict.obligations.addDebtBtn}
              </button>
            }
          />

          {workspace.debts.length === 0 ? (
            <EmptyState
              icon={<Receipt className="w-5 h-5" />}
              title={dict.obligations.noDebtsTitle}
              description={dict.obligations.noDebtsDesc}
              actionLabel={dict.obligations.addDebtBtn}
              onAction={() => setDebtModal(true)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {workspace.debts.map((d) => {
                const principalNum = Math.max(1, Number(d.totalPrincipal));
                const outNum = Number(d.outstandingBalance);
                const repaidPct = Math.min(
                  100,
                  Math.max(0, Math.round(((principalNum - outNum) / principalNum) * 100))
                );
                return (
                  <div
                    key={d.id}
                    className="p-4 rounded-xl border border-[var(--sg-border)] bg-[var(--sg-subtle)]/30 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[var(--sg-ink)]">{d.name}</div>
                        <div className="text-xs text-[var(--sg-muted)]">
                          {d.lender || (isAr ? 'الجهة الممولة' : 'Provider')} ·{' '}
                          <span className="ltr-num">{d.interestRate}%</span>{' '}
                          {isAr ? 'سنوياً' : 'APR'} ·{' '}
                          {dict.obligations.remainingLabel.replace(
                            '{count}',
                            String(d.remainingInstallments)
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="ltr-num font-mono text-sm font-bold text-[var(--sg-ink)] tabular-nums">
                          {formatMoney(d.outstandingBalance, cur, language)}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteDebt(d.id)}
                          className="p-1 text-[var(--sg-muted)] hover:text-[#DC4C4C] dark:hover:text-red-400"
                          aria-label={dict.common.delete}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-[var(--sg-muted)] mb-1">
                        <span>
                          {isAr
                            ? `تم سداد ${repaidPct}% حتى الآن`
                            : `Paid off so far (${repaidPct}%)`}
                        </span>
                        <span className="ltr-num tabular-nums">
                          {formatMoney(d.monthlyInstallment, cur, language)}
                          {isAr ? '/شهر' : '/mo'} · {isAr ? 'التالي' : 'Next'}{' '}
                          {formatDateLocalized(d.nextDueDate, language)}
                        </span>
                      </div>
                      <div className="h-1.5 bg-[var(--sg-subtle)] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#16A36A] rounded-full"
                          style={{ width: `${repaidPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[var(--sg-border)] text-xs">
                      <span className="text-[var(--sg-muted)] truncate max-w-[60%]">
                        {d.repaymentTerms}
                      </span>
                      {outNum > 0 && d.remainingInstallments > 0 ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => payInstallment(d.id)}
                          className="px-3 py-1.5 font-semibold text-[var(--sg-accent-ink)] bg-[var(--sg-accent-soft)] hover:opacity-90 rounded-lg whitespace-nowrap"
                        >
                          {dict.obligations.recordPaymentBtn}
                        </button>
                      ) : (
                        <StatusLabel
                          tone="success"
                          label={isAr ? 'مسدد بالكامل' : 'Paid off'}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      <Modal open={billModal} onClose={() => setBillModal(false)} title={dict.obligations.billModalTitle}>
        <form onSubmit={handleAddBill} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
              {dict.obligations.billTitle}
            </label>
            <input
              type="text"
              value={billTitle}
              onChange={(e) => setBillTitle(e.target.value)}
              placeholder={dict.obligations.billTitlePlaceholder}
              className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.shell.amountLabel.replace('{currency}', cur)}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={billAmount}
                onChange={(e) => setBillAmount(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] tabular-nums"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {isAr ? 'تاريخ الاستحقاق' : 'Due date'}
              </label>
              <input
                type="date"
                value={billDue}
                onChange={(e) => setBillDue(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
              {dict.shell.categoryLabel}
            </label>
            <select
              value={billCategory}
              onChange={(e) => setBillCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
            >
              <option value="Housing">{translateCategory('Housing', language)}</option>
              <option value="Utilities">{translateCategory('Utilities', language)}</option>
              <option value="Transportation">{translateCategory('Transportation', language)}</option>
              <option value="Healthcare">{translateCategory('Healthcare', language)}</option>
              <option value="Other">{translateCategory('Other', language)}</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBillModal(false)}
              className="px-4 py-2 text-sm text-[var(--sg-ink)] bg-[var(--sg-input)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              {dict.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={debtModal} onClose={() => setDebtModal(false)} title={dict.obligations.debtModalTitle}>
        <form onSubmit={handleAddDebt} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.obligations.debtName}
              </label>
              <input
                type="text"
                value={debtName}
                onChange={(e) => setDebtName(e.target.value)}
                placeholder={dict.obligations.debtNamePlaceholder}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.obligations.lenderField}
              </label>
              <input
                type="text"
                value={lender}
                onChange={(e) => setLender(e.target.value)}
                placeholder={dict.obligations.lenderPlaceholder}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.obligations.totalPrincipal.replace('{currency}', cur)}
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] tabular-nums"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.obligations.outstandingBalance.replace('{currency}', cur)}
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                value={outstanding}
                onChange={(e) => setOutstanding(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] tabular-nums"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.obligations.monthlyInstallment.replace('{currency}', cur)}
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                value={installment}
                onChange={(e) => setInstallment(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] tabular-nums"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.obligations.interestRate}
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={apr}
                onChange={(e) => setApr(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.obligations.remainingPayments}
              </label>
              <input
                type="number"
                min="1"
                value={remainingCount}
                onChange={(e) => setRemainingCount(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] tabular-nums"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {isAr ? 'تاريخ الدفعة القادمة' : 'Next payment date'}
              </label>
              <input
                type="date"
                value={debtDue}
                onChange={(e) => setDebtDue(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.obligations.repaymentTerms}
              </label>
              <input
                type="text"
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDebtModal(false)}
              className="px-4 py-2 text-sm text-[var(--sg-ink)] bg-[var(--sg-input)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              {dict.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
