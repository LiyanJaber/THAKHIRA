import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, CreditCard, Lock, ShieldCheck, Unlock } from 'lucide-react';
import { Card, ConfirmDialog, SectionHeader, StatusLabel } from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  translateAccountName,
  translateAccountType,
  translateApiError,
  translateCardBrand,
  translateCategory,
} from '../i18n';
import { formatDateLocalized, formatMoney } from '../shared/currencies';
import type { WorkspaceData } from '../types/spendguard';

export const BankingPage: React.FC<{
  workspace: WorkspaceData;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, onNotify }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';

  const card = workspace.cards[0];
  const cur = workspace.profile.currency;

  const [dailyLimit, setDailyLimit] = useState(card?.dailyLimit || '500');
  const [monthlyLimit, setMonthlyLimit] = useState(card?.monthlyLimit || '3000');
  const [savingCard, setSavingCard] = useState(false);

  // Transfer state
  const [transferMode, setTransferMode] = useState<'internal' | 'external'>('internal');
  const [fromAccountId, setFromAccountId] = useState(
    String(workspace.accounts[0]?.id || '')
  );
  const [toAccountId, setToAccountId] = useState(
    String(workspace.accounts[1]?.id || workspace.accounts[0]?.id || '')
  );
  const [externalBeneficiary, setExternalBeneficiary] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [transferring, setTransferring] = useState(false);

  useEffect(() => {
    if (card) {
      setDailyLimit(card.dailyLimit);
      setMonthlyLimit(card.monthlyLimit);
    }
  }, [card?.id, card?.dailyLimit, card?.monthlyLimit]);

  useEffect(() => {
    if (!workspace.accounts.length) return;
    if (!workspace.accounts.some((a) => String(a.id) === fromAccountId)) {
      setFromAccountId(String(workspace.accounts[0].id));
    }
    if (!workspace.accounts.some((a) => String(a.id) === toAccountId)) {
      setToAccountId(String(workspace.accounts[1]?.id || workspace.accounts[0].id));
    }
  }, [workspace.accounts, fromAccountId, toAccountId]);

  const toggleFreeze = async () => {
    if (!card) return;
    setSavingCard(true);
    try {
      await apiFetch(`/api/cards/${card.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isFrozen: !card.isFrozen }),
      });
      const ws = await apiFetch<WorkspaceData>('/api/workspace');
      setWorkspace(ws);
      onNotify(
        'success',
        card.isFrozen
          ? dict.banking.toastCardUnfrozen
          : dict.banking.toastCardFrozen
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر تحديث البطاقة.'
            : 'Unable to update card.'
      );
    } finally {
      setSavingCard(false);
    }
  };

  const saveCardLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!card) return;
    setSavingCard(true);
    try {
      await apiFetch(`/api/cards/${card.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          dailyLimit: Number(dailyLimit),
          monthlyLimit: Number(monthlyLimit),
        }),
      });
      const ws = await apiFetch<WorkspaceData>('/api/workspace');
      setWorkspace(ws);
      onNotify('success', dict.banking.toastLimitsUpdated);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'حدود البطاقة غير صالحة.'
            : 'Invalid card limits.'
      );
    } finally {
      setSavingCard(false);
    }
  };

  const executeTransfer = async () => {
    setTransferring(true);
    try {
      const res = await apiFetch<{ workspace: WorkspaceData }>('/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          fromAccountId: Number(fromAccountId),
          toAccountId: transferMode === 'internal' ? Number(toAccountId) : undefined,
          externalBeneficiary: transferMode === 'external' ? externalBeneficiary.trim() : undefined,
          amount: Number(transferAmount),
          note: transferNote.trim(),
          idempotencyKey: `txf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      setWorkspace(res.workspace);
      setTransferAmount('');
      setTransferNote('');
      setExternalBeneficiary('');
      setConfirmOpen(false);
      onNotify(
        'success',
        isAr
          ? 'تم تنفيذ التحويل وتحديث أرصدة حساباتك.'
          : 'Transfer completed and your account balances are updated.'
      );
    } catch (err) {
      setConfirmOpen(false);
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'فشل تنفيذ التحويل.'
            : 'Transfer failed.'
      );
    } finally {
      setTransferring(false);
    }
  };

  const cardTransactions = workspace.transactions.filter((t) => t.isCardTransaction).slice(0, 6);
  const targetAcc = workspace.accounts.find((a) => String(a.id) === toAccountId);
  const targetAccLabel = targetAcc
    ? translateAccountName(targetAcc.accountName, language)
    : isAr
      ? 'الحساب المستلم'
      : 'destination account';

  return (
    <div className="space-y-6">
      {/* Accounts Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {workspace.accounts.map((acc) => (
          <Card key={acc.id} className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--sg-muted)]">
                {translateAccountType(acc.accountType, language)}
              </span>
              <span className="ltr-num text-xs font-mono text-[var(--sg-muted)]">{acc.currency}</span>
            </div>
            <div className="text-base font-semibold text-[var(--sg-ink)] mt-1">
              {translateAccountName(acc.accountName, language)}
            </div>
            <div className="ltr-num text-2xl font-bold text-[var(--sg-ink)] tabular-nums mt-3">
              {formatMoney(acc.availableBalance, acc.currency, language)}
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--sg-muted)] mt-3 pt-3 border-t border-[var(--sg-border)]">
              <span className="ltr-num font-mono">{acc.accountIdentifier}</span>
              <span>{dict.banking.available}</span>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Virtual Debit Card */}
        <Card className="p-6 lg:col-span-5 space-y-5">
          <SectionHeader
            title={dict.banking.cardsTitle}
            subtitle={dict.banking.cardsSubtitle}
          />

          {card && (
            <>
              <div
                className={`rounded-xl p-6 text-white flex flex-col justify-between min-h-[190px] transition-opacity ${
                  card.isFrozen
                    ? 'bg-slate-600 dark:bg-slate-800 opacity-85'
                    : 'bg-[#172B4D] dark:bg-[#1E3358]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#20BBD6]" />
                    <span className="text-sm font-semibold">
                      {translateCardBrand(card.brand, language)}
                    </span>
                  </div>
                  <span className="text-xs font-semibold">
                    {card.isFrozen
                      ? dict.banking.cardFrozen
                      : dict.banking.cardActive}
                  </span>
                </div>

                <div className="ltr-num my-5 font-mono text-lg tracking-widest tabular-nums">
                  •••• •••• •••• {card.last4}
                </div>

                <div className="flex items-end justify-between text-xs">
                  <div>
                    <div className="text-slate-300">{isAr ? 'حامل البطاقة' : 'Cardholder'}</div>
                    <div className="font-semibold mt-0.5">
                      {workspace.profile.fullName || (isAr ? 'عضو ذخيرة' : 'THAKHIRA Member')}
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="text-slate-300">{isAr ? 'صالحة حتى' : 'Expires'}</div>
                    <div className="ltr-num font-mono font-semibold mt-0.5">
                      {card.expiryDisplay}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between p-3.5 rounded-lg bg-[var(--sg-subtle)] border border-[var(--sg-border)] gap-3">
                <div>
                  <div className="text-sm font-semibold text-[var(--sg-ink)]">
                    {isAr ? 'حالة البطاقة' : 'Card Status'}
                  </div>
                  <StatusLabel
                    tone={card.isFrozen ? 'error' : 'success'}
                    label={
                      card.isFrozen
                        ? isAr
                          ? 'مجمدة — مدفوعات البطاقة متوقفة'
                          : 'Frozen — card expenses paused'
                        : isAr
                          ? 'نشطة — جاهزة للاستخدام'
                          : 'Active — ready for spending'
                    }
                  />
                </div>
                <button
                  type="button"
                  onClick={toggleFreeze}
                  disabled={savingCard}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    card.isFrozen
                      ? 'bg-[#16A36A] text-white hover:bg-emerald-700'
                      : 'bg-[var(--sg-input)] border border-[var(--sg-border-strong)] text-[var(--sg-ink)] hover:bg-[var(--sg-hover)]'
                  }`}
                >
                  {card.isFrozen ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {card.isFrozen ? dict.banking.unfreezeCard : dict.banking.freezeCard}
                </button>
              </div>

              <form onSubmit={saveCardLimits} className="space-y-3 pt-2">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                      {dict.banking.dailyLimitField.replace('{currency}', cur)}
                    </label>
                    <input
                      type="number"
                      min="10"
                      value={dailyLimit}
                      onChange={(e) => setDailyLimit(e.target.value)}
                      className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                      {dict.banking.monthlyLimitField.replace('{currency}', cur)}
                    </label>
                    <input
                      type="number"
                      min="50"
                      value={monthlyLimit}
                      onChange={(e) => setMonthlyLimit(e.target.value)}
                      className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingCard}
                  className="w-full py-2 text-xs font-semibold text-[var(--sg-ink)] bg-[var(--sg-input)] border border-[var(--sg-border-strong)] hover:bg-[var(--sg-hover)] rounded-lg"
                >
                  {dict.banking.saveLimits}
                </button>
              </form>
            </>
          )}
        </Card>

        {/* Transfer + Card Activity */}
        <div className="lg:col-span-7 space-y-6">
          <Card className="p-6">
            <SectionHeader
              title={isAr ? 'تحويل الأموال' : 'Move Money'}
              subtitle={
                isAr
                  ? 'حوّل الأموال بين حساباتك داخل ذخيرة أو أرسل دفعة لجهة خارجية'
                  : 'Move funds between your own THAKHIRA accounts or send a payment'
              }
            />

            <div className="flex items-center gap-1 p-1 bg-[var(--sg-subtle)] border border-[var(--sg-border)] rounded-lg w-fit mb-5">
              <button
                type="button"
                onClick={() => setTransferMode('internal')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  transferMode === 'internal'
                    ? 'bg-[var(--sg-card)] text-[var(--sg-ink)] shadow-sm'
                    : 'text-[var(--sg-muted)] hover:text-[var(--sg-ink)]'
                }`}
              >
                {isAr ? 'بين حساباتي' : 'Between My Accounts'}
              </button>
              <button
                type="button"
                onClick={() => setTransferMode('external')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  transferMode === 'external'
                    ? 'bg-[var(--sg-card)] text-[var(--sg-ink)] shadow-sm'
                    : 'text-[var(--sg-muted)] hover:text-[var(--sg-ink)]'
                }`}
              >
                {isAr ? 'تحويل لطرف خارجي' : 'Send to Someone Else'}
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!transferAmount || Number(transferAmount) <= 0) {
                  onNotify('error', dict.banking.errorValidAmount);
                  return;
                }
                if (transferMode === 'internal' && fromAccountId === toAccountId) {
                  onNotify('error', dict.banking.errorSameAccount);
                  return;
                }
                if (transferMode === 'external' && !externalBeneficiary.trim()) {
                  onNotify(
                    'error',
                    isAr ? 'أدخل اسم الجهة المستلمة.' : 'Enter who is receiving this payment.'
                  );
                  return;
                }
                setConfirmOpen(true);
              }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.banking.fromAccount}
                </label>
                <select
                  value={fromAccountId}
                  onChange={(e) => setFromAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                >
                  {workspace.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {translateAccountName(a.accountName, language)} (
                      {formatMoney(a.availableBalance, a.currency, language)})
                    </option>
                  ))}
                </select>
              </div>

              {transferMode === 'internal' ? (
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {dict.banking.toAccount}
                  </label>
                  <select
                    value={toAccountId}
                    onChange={(e) => setToAccountId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                  >
                    {workspace.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {translateAccountName(a.accountName, language)} (
                        {formatMoney(a.availableBalance, a.currency, language)})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr ? 'اسم المستفيد' : 'Recipient name'}
                  </label>
                  <input
                    type="text"
                    value={externalBeneficiary}
                    onChange={(e) => setExternalBeneficiary(e.target.value)}
                    placeholder={isAr ? 'مثال: شركة إدارة العقار' : 'e.g. Landlord Property Co.'}
                    className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.banking.amount.replace('{currency}', cur)}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="150.00"
                  className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.banking.noteOptional}
                </label>
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder={dict.banking.notePlaceholder}
                  className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  {isAr ? 'مراجعة التحويل' : 'Review Transfer'}
                </button>
              </div>
            </form>
          </Card>

          <Card className="p-6">
            <SectionHeader
              title={isAr ? 'أحدث عمليات البطاقة' : 'Recent Card Purchases'}
              subtitle={
                isAr
                  ? 'المدفوعات المنفذة عبر بطاقة خصم ذخيرة الافتراضية'
                  : 'Payments charged to your THAKHIRA debit card'
              }
            />
            {cardTransactions.length === 0 ? (
              <div className="py-8 text-center text-sm text-[var(--sg-muted)]">
                {isAr
                  ? 'لا توجد مشتريات مسجلة بالبطاقة بعد. أضف مصروفاً بالبطاقة لعرضه هنا.'
                  : 'No card purchases recorded yet. Add an expense charged to your card to see it here.'}
              </div>
            ) : (
              <div className="divide-y divide-[var(--sg-border)]">
                {cardTransactions.map((t) => (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <CreditCard className="w-4 h-4 text-[var(--sg-muted)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--sg-ink)] truncate">
                          {t.merchantOrSource}
                        </div>
                        <div className="text-xs text-[var(--sg-muted)]">
                          {translateCategory(t.category, language)} ·{' '}
                          {formatDateLocalized(t.transactionDate, language)}
                        </div>
                      </div>
                    </div>
                    <div className="ltr-num font-mono text-sm font-semibold text-[var(--sg-ink)] tabular-nums shrink-0">
                      −{formatMoney(t.amount, t.currency, language)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={executeTransfer}
        loading={transferring}
        title={isAr ? 'تأكيد التحويل' : 'Confirm Transfer'}
        message={
          isAr
            ? `هل تريد تحويل ${formatMoney(Number(transferAmount) || 0, cur, language)} ${
                transferMode === 'internal'
                  ? `إلى ${targetAccLabel}`
                  : `إلى "${externalBeneficiary}"`
              }؟ سيتم تحديث أرصدة حساباتك فوراً.`
            : `Move ${formatMoney(Number(transferAmount) || 0, cur, language)} ${
                transferMode === 'internal'
                  ? `to ${targetAccLabel}`
                  : `to "${externalBeneficiary}"`
              }? Your account balances update right away.`
        }
        confirmLabel={isAr ? 'تأكيد التحويل' : 'Confirm Transfer'}
      />
    </div>
  );
};
