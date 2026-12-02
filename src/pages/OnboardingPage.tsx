import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Plus, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  translateApiError,
  translateCategory,
  translateCountry,
  translateCurrencyName,
} from '../i18n';
import { SUPPORTED_COUNTRIES, SUPPORTED_CURRENCIES } from '../shared/currencies';
import type { WorkspaceData } from '../types/spendguard';

export const OnboardingPage: React.FC<{
  onComplete: () => void;
}> = ({ onComplete }) => {
  const { workspace, apiFetch, setWorkspace } = useAuth();
  const { language: appLanguage, setLanguage: setAppLanguage, dict } = useLanguage();
  const isAr = appLanguage === 'ar';

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1
  const [fullName, setFullName] = useState(workspace?.profile.fullName || '');
  const [country, setCountry] = useState(workspace?.profile.country || 'United Kingdom');
  const [currency, setCurrency] = useState(workspace?.profile.currency || 'GBP');
  const [language, setLanguage] = useState<'en' | 'ar'>(appLanguage);
  const [budgetingFrequency, setBudgetingFrequency] = useState<'monthly' | 'weekly'>('monthly');

  useEffect(() => {
    setLanguage(appLanguage);
  }, [appLanguage]);

  // Step 2
  const [monthlySalary, setMonthlySalary] = useState('2800');
  const [salaryFrequency, setSalaryFrequency] = useState('monthly');
  const [expectedSalaryDay, setExpectedSalaryDay] = useState('25');
  const [additionalIncome, setAdditionalIncome] = useState('0');
  const [bonusExpected, setBonusExpected] = useState('0');

  // Step 3
  const [rent, setRent] = useState('950');
  const [utilities, setUtilities] = useState('120');
  const [internetPhone, setInternetPhone] = useState('45');
  const [transportation, setTransportation] = useState('90');
  const [installments, setInstallments] = useState('0');
  const [otherRecurring, setOtherRecurring] = useState('0');

  // Step 4
  const [goals, setGoals] = useState([
    {
      title: isAr ? 'احتياطي الطوارئ' : 'Emergency Cushion',
      category: 'Emergency Fund',
      targetAmount: '5000',
      targetDate: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
      monthlyContribution: '250',
    },
  ]);

  // Step 5
  const [currentSavings, setCurrentSavings] = useState('1500');
  const [existingAccountBalance, setExistingAccountBalance] = useState('1200');
  const [existingDebtBalance, setExistingDebtBalance] = useState('0');
  const [existingDebtInstallment, setExistingDebtInstallment] = useState('0');

  const steps = isAr
    ? [
        { id: 1, title: 'التفضيلات', description: 'الدولة والعملة والدورة' },
        { id: 2, title: 'الدخل', description: 'الراتب والإيداعات المتوقعة' },
        { id: 3, title: 'الالتزامات', description: 'المصروفات الثابتة' },
        { id: 4, title: 'الأهداف', description: 'الأهداف التي تسعى لها' },
        { id: 5, title: 'الوضع الحالي', description: 'الأرصدة والديون الحالية' },
      ]
    : [
        { id: 1, title: 'Preferences', description: 'Country, currency & cadence' },
        { id: 2, title: 'Income', description: 'Salary & expected deposits' },
        { id: 3, title: 'Obligations', description: 'Fixed recurring costs' },
        { id: 4, title: 'Goals', description: 'Targets you want to reach' },
        { id: 5, title: 'Current Position', description: 'Starting balances & debt' },
      ];

  const handleCountryChange = (newCountry: string) => {
    setCountry(newCountry);
    const match = SUPPORTED_COUNTRIES.find((c) => c.name === newCountry);
    if (match) setCurrency(match.defaultCurrency);
  };

  const handleLanguageSelect = (nextLang: 'en' | 'ar') => {
    setLanguage(nextLang);
    void setAppLanguage(nextLang);
  };

  const handleLoadSampleDemo = async () => {
    setError(null);
    setSeedingDemo(true);
    try {
      const ws = await apiFetch<WorkspaceData>('/api/demo/seed', { method: 'POST' });
      setWorkspace(ws);
      onComplete();
    } catch (err) {
      setError(
        err instanceof Error
          ? translateApiError(err.message, appLanguage)
          : isAr
            ? 'تعذّر تحميل بيانات العينة.'
            : 'Unable to load sample profile.'
      );
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleFinish = async () => {
    setError(null);
    if (!fullName.trim()) {
      setError(
        isAr ? 'يرجى إدخال اسمك الكامل في الخطوة 1.' : 'Please enter your full name in Step 1.'
      );
      setStep(1);
      return;
    }

    setSubmitting(true);
    try {
      const ws = await apiFetch<WorkspaceData>('/api/onboarding/complete', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          country,
          currency,
          language,
          budgetingFrequency,
          monthlySalary: Number(monthlySalary) || 0,
          salaryFrequency,
          expectedSalaryDay: Number(expectedSalaryDay) || 25,
          additionalIncome: Number(additionalIncome) || 0,
          bonusExpected: Number(bonusExpected) || 0,
          obligations: {
            rent: Number(rent) || 0,
            utilities: Number(utilities) || 0,
            internetPhone: Number(internetPhone) || 0,
            transportation: Number(transportation) || 0,
            installments: Number(installments) || 0,
            otherRecurring: Number(otherRecurring) || 0,
          },
          goals: goals
            .filter((g) => g.title.trim() && Number(g.targetAmount) > 0)
            .map((g) => ({
              title: g.title.trim(),
              category: g.category,
              targetAmount: Number(g.targetAmount),
              targetDate: g.targetDate,
              monthlyContribution: Number(g.monthlyContribution) || 50,
            })),
          currentSavings: Number(currentSavings) || 0,
          existingAccountBalance: Number(existingAccountBalance) || 0,
          existingDebtBalance: Number(existingDebtBalance) || 0,
          existingDebtInstallment: Number(existingDebtInstallment) || 0,
        }),
      });
      setWorkspace(ws);
      onComplete();
    } catch (err) {
      setError(
        err instanceof Error
          ? translateApiError(err.message, appLanguage)
          : dict.onboarding.errorCompleteFailed
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--sg-bg)] py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#172B4D] dark:bg-[#1E3358] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-[#20BBD6]" />
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-base font-bold text-[var(--sg-ink)]">
                  {isAr ? 'إعداد ذخيرة' : 'THAKHIRA Setup'}
                </span>
                <span className="text-xs font-semibold text-[#20BBD6]">
                  {isAr ? 'THAKHIRA' : 'ذخيرة'}
                </span>
              </div>
              <p className="text-xs text-[var(--sg-muted)]">
                {isAr
                  ? 'اضبط حساباتك المحاكاة وخطتك المالية الأساسية'
                  : 'Tailor your simulated banking & smart budget baseline'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 sm:order-3">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>

          <button
            type="button"
            onClick={handleLoadSampleDemo}
            disabled={seedingDemo}
            className="w-full sm:w-auto sm:ms-auto sm:order-2 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--sg-accent-ink)] bg-[var(--sg-accent-soft)] hover:opacity-90 rounded-lg transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {seedingDemo
              ? isAr
                ? 'جاري تحميل البيانات التجريبية...'
                : 'Loading Sample Data...'
              : isAr
                ? 'استكشف ببيانات تجريبية'
                : 'Explore with Sample Demo Data'}
          </button>
        </div>

        {/* Stepper Progress */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-6">
          {steps.map((s) => {
            const done = step > s.id;
            const active = step === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`text-start p-2.5 rounded-lg border transition-colors ${
                  active
                    ? 'bg-[var(--sg-card)] border-[var(--sg-accent)]'
                    : done
                      ? 'bg-[var(--sg-card)] border-emerald-200 dark:border-emerald-800/70'
                      : 'bg-[var(--sg-subtle)] border-[var(--sg-border)] opacity-75'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span
                    className={
                      active
                        ? 'text-[var(--sg-accent-ink)]'
                        : done
                          ? 'text-[#16A36A] dark:text-emerald-400'
                          : 'text-[var(--sg-muted)]'
                    }
                  >
                    {isAr ? `الخطوة ${s.id}` : `Step ${s.id}`}
                  </span>
                  {done && <Check className="w-3.5 h-3.5 text-[#16A36A] dark:text-emerald-400" />}
                </div>
                <div className="text-xs font-semibold text-[var(--sg-ink)] mt-1 truncate">
                  {s.title}
                </div>
              </button>
            );
          })}
        </div>

        <div className="bg-[var(--sg-card)] border border-[var(--sg-border)] rounded-xl p-6 sm:p-8">
          {error && (
            <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 dark:bg-red-950/45 dark:border-red-800/70 dark:text-red-200">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-[var(--sg-ink)]">
                  {isAr ? 'التفضيلات الشخصية' : 'Personal preferences'}
                </h2>
                <p className="text-sm text-[var(--sg-muted)] mt-0.5">
                  {isAr
                    ? 'اختر عملتك الأساسية ودورة الميزانية. تحتفظ السجلات المحفوظة بعملتها الأصلية عند تغيير عملة العرض لاحقاً.'
                    : 'Choose your primary currency and budgeting cadence. Stored records keep their original currency if you change display currency later.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {dict.onboarding.fullName}
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={dict.auth.fullNamePlaceholder}
                    className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {dict.onboarding.country}
                  </label>
                  <select
                    value={country}
                    onChange={(e) => handleCountryChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                  >
                    {SUPPORTED_COUNTRIES.map((c) => (
                      <option key={c.name} value={c.name}>
                        {translateCountry(c.name, appLanguage)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {dict.onboarding.currency}
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} ({c.symbol}) — {translateCurrencyName(c.code, appLanguage)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {dict.onboarding.language}
                  </label>
                  <select
                    value={language}
                    onChange={(e) => handleLanguageSelect(e.target.value as 'en' | 'ar')}
                    className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                  >
                    <option value="en">English</option>
                    <option value="ar">العربية</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {dict.onboarding.budgetCycle}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['monthly', 'weekly'] as const).map((freq) => (
                      <button
                        key={freq}
                        type="button"
                        onClick={() => setBudgetingFrequency(freq)}
                        className={`py-2 px-3 text-sm font-medium rounded-lg border transition-colors ${
                          budgetingFrequency === freq
                            ? 'bg-[var(--sg-accent-soft)] border-[var(--sg-accent)] text-[var(--sg-accent-ink)]'
                            : 'bg-[var(--sg-input)] border-[var(--sg-border-strong)] text-[var(--sg-ink-secondary)] hover:bg-[var(--sg-hover)]'
                        }`}
                      >
                        {freq === 'monthly'
                          ? dict.onboarding.monthlyCycle
                          : dict.onboarding.weeklyCycle}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-[var(--sg-ink)]">
                  {isAr ? 'معلومات الدخل' : 'Income information'}
                </h2>
                <p className="text-sm text-[var(--sg-muted)] mt-0.5">
                  {isAr
                    ? 'يستخدم ذخيرة راتبك المتوقع ودخلك الإضافي لحساب حدود الميزانية الأولية واقتراحات توزيع الدخل.'
                    : 'THAKHIRA uses your expected salary and additional income to calibrate initial budget limits and allocation proposals.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr
                      ? `صافي الراتب الشهري (${currency})`
                      : `Monthly net salary (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={monthlySalary}
                    onChange={(e) => setMonthlySalary(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr ? 'دورية استلام الدخل' : 'Payment frequency'}
                  </label>
                  <select
                    value={salaryFrequency}
                    onChange={(e) => setSalaryFrequency(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                  >
                    <option value="monthly">{dict.frequencies.monthly}</option>
                    <option value="biweekly">{dict.frequencies.biweekly}</option>
                    <option value="weekly">{dict.frequencies.weekly}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr ? 'يوم نزول الراتب المتوقع' : 'Expected payday (day of month)'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={expectedSalaryDay}
                    onChange={(e) => setExpectedSalaryDay(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr
                      ? 'دخل إضافي / عمل حر شهرياً (اختياري)'
                      : 'Freelance / additional monthly income (optional)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={additionalIncome}
                    onChange={(e) => setAdditionalIncome(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr ? 'المكافأة السنوية المتوقعة (اختياري)' : 'Expected annual bonus (optional)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={bonusExpected}
                    onChange={(e) => setBonusExpected(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-[var(--sg-ink)]">
                  {isAr ? 'الالتزامات المالية الشهرية' : 'Monthly financial obligations'}
                </h2>
                <p className="text-sm text-[var(--sg-muted)] mt-0.5">
                  {isAr
                    ? 'تُحجز الالتزامات الأساسية تلقائياً قبل أن يقترح ذخيرة مبالغ الادخار أو الإنفاق الترفيهي.'
                    : 'Essential obligations are protected automatically before THAKHIRA suggests discretionary or savings allocations.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr ? `الإيجار أو السكن (${currency})` : `Rent or housing (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={rent}
                    onChange={(e) => setRent(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr ? `الكهرباء والمياه (${currency})` : `Electricity & water (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={utilities}
                    onChange={(e) => setUtilities(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr ? `الإنترنت والجوال (${currency})` : `Internet & mobile (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={internetPhone}
                    onChange={(e) => setInternetPhone(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr ? `المواصلات (${currency})` : `Transportation (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={transportation}
                    onChange={(e) => setTransportation(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr
                      ? `الأقساط الشهرية / القروض (${currency})`
                      : `Monthly installments / loans (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={installments}
                    onChange={(e) => setInstallments(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr ? `فواتير متكررة أخرى (${currency})` : `Other recurring bills (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={otherRecurring}
                    onChange={(e) => setOtherRecurring(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-[var(--sg-ink)]">
                    {isAr ? 'الأهداف المالية' : 'Financial goals'}
                  </h2>
                  <p className="text-sm text-[var(--sg-muted)] mt-0.5">
                    {isAr
                      ? 'أضف الأهداف التي ترغب في أن يموّلها ذخيرة تلقائياً عند وصول دخلك.'
                      : 'Add goals you want THAKHIRA to fund automatically when income arrives.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setGoals((prev) => [
                      ...prev,
                      {
                        title: isAr ? 'صندوق السفر' : 'Travel Fund',
                        category: 'Travel',
                        targetAmount: '2000',
                        targetDate: new Date(Date.now() + 240 * 86400000)
                          .toISOString()
                          .slice(0, 10),
                        monthlyContribution: '150',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[var(--sg-accent-ink)] bg-[var(--sg-accent-soft)] rounded-lg hover:opacity-90 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {isAr ? 'إضافة هدف' : 'Add goal'}
                </button>
              </div>

              <div className="space-y-3">
                {goals.map((g, idx) => (
                  <div
                    key={idx}
                    className="p-4 border border-[var(--sg-border)] bg-[var(--sg-subtle)]/40 rounded-lg grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                  >
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                        {isAr ? 'اسم الهدف' : 'Goal name'}
                      </label>
                      <input
                        type="text"
                        value={g.title}
                        onChange={(e) =>
                          setGoals((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                          )
                        }
                        className="w-full px-3 py-1.5 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                        {dict.goals.goalCategory}
                      </label>
                      <select
                        value={g.category}
                        onChange={(e) =>
                          setGoals((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, category: e.target.value } : row
                            )
                          )
                        }
                        className="w-full px-3 py-1.5 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                      >
                        <option value="Emergency Fund">{translateCategory('Emergency Fund', appLanguage)}</option>
                        <option value="Travel">{translateCategory('Travel', appLanguage)}</option>
                        <option value="Car">{translateCategory('Car', appLanguage)}</option>
                        <option value="Education">{translateCategory('Education', appLanguage)}</option>
                        <option value="Technology">{translateCategory('Technology', appLanguage)}</option>
                        <option value="Debt Repayment">{translateCategory('Debt Repayment', appLanguage)}</option>
                        <option value="Custom">{translateCategory('Custom', appLanguage)}</option>
                      </select>
                    </div>
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                          {isAr ? `المستهدف (${currency})` : `Target (${currency})`}
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={g.targetAmount}
                          onChange={(e) =>
                            setGoals((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, targetAmount: e.target.value } : row
                              )
                            )
                          }
                          className="ltr-num w-full px-3 py-1.5 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                        />
                      </div>
                      {goals.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setGoals((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 text-[var(--sg-muted)] hover:text-[#DC4C4C]"
                          aria-label={isAr ? 'حذف الهدف' : 'Remove goal'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-[var(--sg-ink)]">
                  {isAr ? 'الوضع المالي الحالي (اختياري)' : 'Current financial position (optional)'}
                </h2>
                <p className="text-sm text-[var(--sg-muted)] mt-0.5">
                  {isAr
                    ? 'هيّئ حسابات ذخيرة المحاكاة بأرصدتك المبدئية لتبدأ حسابات الحد الآمن والتوقعات الخمسية بدقة.'
                    : 'Initialize your simulated THAKHIRA accounts with your starting balances so Safe-to-Spend and 5-year forecasts start accurately.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr
                      ? `رصيد الحساب الرئيسي الحالي (${currency})`
                      : `Existing main account balance (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={existingAccountBalance}
                    onChange={(e) => setExistingAccountBalance(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr
                      ? `إجمالي المدخرات الحالية (${currency})`
                      : `Current total savings (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={currentSavings}
                    onChange={(e) => setCurrentSavings(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr
                      ? `رصيد القروض أو الديون الحالية (${currency})`
                      : `Existing debt / loan balance (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={existingDebtBalance}
                    onChange={(e) => setExistingDebtBalance(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                    {isAr
                      ? `القسط الشهري للدين (${currency})`
                      : `Monthly debt installment (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={existingDebtInstallment}
                    onChange={(e) => setExistingDebtInstallment(e.target.value)}
                    className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="mt-8 pt-5 border-t border-[var(--sg-border)] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1 || submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[var(--sg-ink-secondary)] bg-[var(--sg-input)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg disabled:opacity-40"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
              {dict.onboarding.back}
            </button>

            <div className="flex items-center gap-2.5">
              {step > 1 && step < 5 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => s + 1)}
                  className="px-4 py-2 text-sm font-medium text-[var(--sg-muted)] hover:text-[var(--sg-ink)]"
                >
                  {isAr ? 'تخطي الخطوة' : 'Skip step'}
                </button>
              )}
              {step < 5 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => s + 1)}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
                >
                  {dict.onboarding.continue}
                  <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinish}
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-[#16A36A] hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  {submitting
                    ? isAr
                      ? 'جاري تجهيز خطتك...'
                      : 'Generating Your Plan...'
                    : isAr
                      ? 'إكمال الإعداد'
                      : 'Complete Setup'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
