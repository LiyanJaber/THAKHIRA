import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Edit3, Plus, Search, Trash2 } from 'lucide-react';
import { Card, ConfirmDialog, EmptyState, Modal, SectionHeader } from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { translateApiError, translateCategory, translateTxType } from '../i18n';
import { formatDateLocalized, formatMoney, TRANSACTION_CATEGORIES } from '../shared/currencies';
import type { PageId, Transaction, WorkspaceData } from '../types/spendguard';
import { IncomePage } from './IncomePage';
import { SpendingCalendarPage } from './ReportsAndCalendarPage';

export type TransactionsTab = 'ledger' | 'income' | 'calendar';

export const TransactionsPage: React.FC<{
  workspace: WorkspaceData;
  initialTab?: TransactionsTab;
  onNavigate: (page: PageId, subTab?: string) => void;
  onOpenQuickTransaction: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, initialTab = 'ledger', onNavigate, onOpenQuickTransaction, onNotify }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const [activeTab, setActiveTab] = useState<TransactionsTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  const [editTx, setEditTx] = useState<Transaction | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editMerchant, setEditMerchant] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    return workspace.transactions.filter((t) => {
      if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (dateFrom && t.transactionDate < dateFrom) return false;
      if (dateTo && t.transactionDate > dateTo) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const catLocalized = translateCategory(t.category, language).toLowerCase();
        const hay = `${t.merchantOrSource} ${t.category} ${catLocalized} ${t.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [workspace.transactions, categoryFilter, typeFilter, dateFrom, dateTo, search, language]);

  const openEdit = (tx: Transaction) => {
    setEditTx(tx);
    setEditAmount(tx.amount);
    setEditCategory(tx.category);
    setEditMerchant(tx.merchantOrSource);
    setEditDate(tx.transactionDate);
    setEditDesc(tx.description);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTx) return;
    setSavingEdit(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(`/api/transactions/${editTx.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          amount: Number(editAmount),
          category: editCategory,
          merchantOrSource: editMerchant.trim(),
          transactionDate: editDate,
          description: editDesc.trim(),
        }),
      });
      setWorkspace(res.workspace);
      setEditTx(null);
      onNotify(
        'success',
        isAr
          ? 'تم تحديث المعاملة وإعادة احتساب رصيد الحساب.'
          : 'Entry updated and account balance recalculated.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر تحديث العملية.'
            : 'Unable to update entry.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>(
        `/api/transactions/${deleteTarget.id}`,
        { method: 'DELETE' }
      );
      setWorkspace(res.workspace);
      setDeleteTarget(null);
      onNotify('success', dict.transactions.toastDeleted);
    } catch (err) {
      setDeleteTarget(null);
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر حذف العملية.'
            : 'Unable to delete entry.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Unified Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[var(--sg-card)] border border-[var(--sg-border)] rounded-xl">
          {[
            { id: 'ledger' as const, label: isAr ? 'سجل المعاملات' : 'Activity History' },
            { id: 'income' as const, label: isAr ? 'الدخل والرواتب' : 'Income & Paydays' },
            { id: 'calendar' as const, label: isAr ? 'تقويم المدفوعات' : 'Payment Calendar' },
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

        <button
          type="button"
          onClick={onOpenQuickTransaction}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {dict.shell.recordExpenseOrIncome}
        </button>
      </div>

      {activeTab === 'income' ? (
        <IncomePage workspace={workspace} onNavigate={(p) => onNavigate(p)} onNotify={onNotify} />
      ) : activeTab === 'calendar' ? (
        <SpendingCalendarPage workspace={workspace} />
      ) : (
        <Card className="p-5">
          <SectionHeader
            title={isAr ? 'جميع الأموال الواردة والصادرة' : 'All Money In & Out'}
            subtitle={
              isAr
                ? `عرض ${filtered.length} معاملة مسجلة`
                : `Showing ${filtered.length} recorded ${filtered.length === 1 ? 'item' : 'items'}`
            }
          />

          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-[var(--sg-muted)] absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={dict.transactions.searchPlaceholder}
                className="w-full ps-9 pe-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
            >
              <option value="All">{dict.transactions.allCategories}</option>
              {TRANSACTION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {translateCategory(c, language)}
                </option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
            >
              <option value="all">{dict.transactions.allTypes}</option>
              <option value="income">{translateTxType('income', language)}</option>
              <option value="expense">{translateTxType('expense', language)}</option>
              <option value="allocation">{translateTxType('allocation', language)}</option>
              <option value="transfer_out">{translateTxType('transfer_out', language)}</option>
              <option value="transfer_in">{translateTxType('transfer_in', language)}</option>
              <option value="savings_contribution">
                {translateTxType('savings_contribution', language)}
              </option>
            </select>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label={isAr ? 'من تاريخ' : 'From date'}
                className="ltr-num w-full px-2.5 py-2 text-xs border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label={isAr ? 'إلى تاريخ' : 'To date'}
                className="ltr-num w-full px-2.5 py-2 text-xs border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Search className="w-5 h-5" />}
              title={dict.transactions.noMatchTitle}
              description={dict.transactions.noMatchDesc}
              actionLabel={dict.shell.recordExpenseOrIncome}
              onAction={onOpenQuickTransaction}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="border-b border-[var(--sg-border)] text-xs font-semibold text-[var(--sg-muted)]">
                    <th className="py-2.5 pe-4 text-start">{dict.transactions.colDate}</th>
                    <th className="py-2.5 pe-4 text-start">{dict.transactions.colMerchant}</th>
                    <th className="py-2.5 pe-4 text-start">{dict.transactions.colCategory}</th>
                    <th className="py-2.5 pe-4 text-start">{dict.transactions.colType}</th>
                    <th className="py-2.5 pe-4 text-end">{dict.transactions.colAmount}</th>
                    <th className="py-2.5 text-end">{dict.transactions.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sg-border)] text-sm">
                  {filtered.map((t) => {
                    const isIn = t.type === 'income' || t.type === 'transfer_in';
                    const editable = t.type === 'income' || t.type === 'expense';
                    return (
                      <tr key={t.id} className="hover:bg-[var(--sg-hover)]/70 transition-colors">
                        <td className="py-3 pe-4 ltr-num font-mono text-xs text-[var(--sg-muted)] tabular-nums whitespace-nowrap">
                          {formatDateLocalized(t.transactionDate, language)}
                        </td>
                        <td className="py-3 pe-4">
                          <button
                            type="button"
                            onClick={() => setDetailTx(t)}
                            className="text-start font-medium text-[var(--sg-ink)] hover:text-[var(--sg-accent-ink)]"
                          >
                            {t.merchantOrSource}
                          </button>
                          {t.description && (
                            <div className="text-xs text-[var(--sg-muted)] truncate max-w-xs">
                              {t.description}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pe-4 text-xs text-[var(--sg-ink-secondary)]">
                          {translateCategory(t.category, language)}
                        </td>
                        <td className="py-3 pe-4 text-xs text-[var(--sg-muted)] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            {isIn ? (
                              <ArrowDownLeft className="w-3.5 h-3.5 text-[#16A36A] dark:text-emerald-400" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--sg-muted)]" />
                            )}
                            {translateTxType(t.type, language)}
                          </span>
                        </td>
                        <td
                          className={`ltr-num py-3 pe-4 text-end font-mono font-semibold tabular-nums whitespace-nowrap ${
                            isIn ? 'text-[#16A36A] dark:text-emerald-400' : 'text-[var(--sg-ink)]'
                          }`}
                        >
                          {isIn ? '+' : '−'}
                          {formatMoney(t.amount, t.currency, language)}
                        </td>
                        <td className="py-3 text-end whitespace-nowrap">
                          {editable ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEdit(t)}
                                className="p-1.5 text-[var(--sg-muted)] hover:text-[var(--sg-accent-ink)] rounded"
                                aria-label={dict.transactions.editAria}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(t)}
                                className="p-1.5 text-[var(--sg-muted)] hover:text-[#DC4C4C] rounded"
                                aria-label={dict.transactions.deleteAria}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDetailTx(t)}
                              className="text-xs text-[var(--sg-accent-ink)] hover:underline"
                            >
                              {isAr ? 'عرض' : 'View'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailTx)}
        onClose={() => setDetailTx(null)}
        title={isAr ? 'تفاصيل العملية' : 'Entry Details'}
      >
        {detailTx && (
          <div className="space-y-3 text-sm">
            <div className="flex justify-between py-2 border-b border-[var(--sg-border)]">
              <span className="text-[var(--sg-muted)]">{dict.transactions.colMerchant}</span>
              <span className="font-semibold text-[var(--sg-ink)]">{detailTx.merchantOrSource}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[var(--sg-border)]">
              <span className="text-[var(--sg-muted)]">{dict.transactions.colAmount}</span>
              <span className="ltr-num font-mono font-bold tabular-nums text-[var(--sg-ink)]">
                {formatMoney(detailTx.amount, detailTx.currency, language)}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-[var(--sg-border)]">
              <span className="text-[var(--sg-muted)]">{dict.transactions.colCategory}</span>
              <span className="text-[var(--sg-ink)]">
                {translateCategory(detailTx.category, language)}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-[var(--sg-border)]">
              <span className="text-[var(--sg-muted)]">{dict.transactions.colDate}</span>
              <span className="ltr-num font-mono text-[var(--sg-ink)]">
                {formatDateLocalized(detailTx.transactionDate, language)}
              </span>
            </div>
            {detailTx.description && (
              <div className="pt-2">
                <div className="text-xs text-[var(--sg-muted)] mb-1">
                  {dict.transactions.notesLabel}
                </div>
                <p className="text-[var(--sg-ink)] bg-[var(--sg-subtle)] p-3 rounded-lg border border-[var(--sg-border)]">
                  {detailTx.description}
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editTx)}
        onClose={() => setEditTx(null)}
        title={dict.transactions.editTitle}
        subtitle={dict.transactions.editSubtitle}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
              {dict.transactions.merchantOrSource}
            </label>
            <input
              type="text"
              value={editMerchant}
              onChange={(e) => setEditMerchant(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.transactions.colAmount}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.transactions.colDate}
              </label>
              <input
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
              {dict.transactions.colCategory}
            </label>
            <select
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
            >
              {TRANSACTION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {translateCategory(c, language)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
              {dict.transactions.notesLabel}
            </label>
            <input
              type="text"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTx(null)}
              className="px-4 py-2 text-sm font-medium text-[var(--sg-ink-secondary)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              {savingEdit ? dict.common.saving : dict.common.saveChanges}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title={dict.transactions.deleteTitle}
        message={dict.transactions.deleteMsg.replace(
          '{name}',
          `${deleteTarget?.merchantOrSource || ''} (${formatMoney(
            deleteTarget?.amount || 0,
            deleteTarget?.currency,
            language
          )})`
        )}
        confirmLabel={dict.common.delete}
        confirmTone="danger"
      />
    </div>
  );
};
