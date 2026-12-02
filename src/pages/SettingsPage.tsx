import React, { useEffect, useState } from 'react';
import { KeyRound, Monitor, Moon, Save, Sparkles, Sun } from 'lucide-react';
import { PasswordInput, PasswordRequirements } from '../components/ui/PasswordField';
import { Card, SectionHeader } from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { translateApiError, translateCountry, translateCurrencyName } from '../i18n';
import {
  EXCHANGE_RATE_SOURCE,
  SUPPORTED_COUNTRIES,
  SUPPORTED_CURRENCIES,
} from '../shared/currencies';
import { isPasswordStrong } from '../shared/passwordPolicy';
import type { ThemePreference, WorkspaceData } from '../types/spendguard';

export const SettingsPage: React.FC<{
  workspace: WorkspaceData;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, onNotify }) => {
  const { apiFetch, setWorkspace, changeUserPassword } = useAuth();
  const { themePreference, systemTheme, setThemePreference } = useTheme();
  const { language: appLanguage, setLanguage: setAppLanguage, dict } = useLanguage();
  const isAr = appLanguage === 'ar';

  const p = workspace.profile;
  const pref = workspace.preferences;
  const primarySalary =
    workspace.incomeSources.find((s) => s.sourceType === 'salary') ??
    workspace.incomeSources[0];

  const [fullName, setFullName] = useState(p.fullName);
  const [country, setCountry] = useState(p.country);
  const [currency, setCurrency] = useState(p.currency);
  const [language, setLanguage] = useState<'en' | 'ar'>(p.language === 'ar' ? 'ar' : 'en');
  const [budgetingFrequency, setBudgetingFrequency] = useState<'monthly' | 'weekly'>(
    p.budgetingFrequency
  );

  // Connected financial profile fields
  const [monthlySalary, setMonthlySalary] = useState(
    primarySalary ? String(Number.parseFloat(primarySalary.expectedAmount) || 0) : ''
  );
  const [salaryFrequency, setSalaryFrequency] = useState<'monthly' | 'biweekly' | 'weekly'>(
    (primarySalary?.frequency as 'monthly' | 'biweekly' | 'weekly') || 'monthly'
  );
  const [expectedSalaryDay, setExpectedSalaryDay] = useState(
    String(primarySalary?.expectedDay || 25)
  );

  const [aiRecommendationStyle, setAiRecommendationStyle] = useState<
    'conservative' | 'balanced' | 'growth'
  >(pref?.aiRecommendationStyle || 'balanced');
  const [aiEnabled, setAiEnabled] = useState(pref?.aiEnabled ?? true);
  const [minBalanceBuffer, setMinBalanceBuffer] = useState(pref?.minBalanceBuffer || '250');
  const [notifyBudgetAlerts, setNotifyBudgetAlerts] = useState(pref?.notifyBudgetAlerts ?? true);
  const [notifyBillReminders, setNotifyBillReminders] = useState(pref?.notifyBillReminders ?? true);
  const [notifySalaryArrivals, setNotifySalaryArrivals] = useState(
    pref?.notifySalaryArrivals ?? true
  );
  const [notifyGoalUpdates, setNotifyGoalUpdates] = useState(pref?.notifyGoalUpdates ?? true);
  const [priorities, setPriorities] = useState<string[]>(
    pref?.financialPriorities || ['emergency_fund', 'savings', 'bills']
  );

  const [saving, setSaving] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Keep form aligned when workspace updates from another page or header toggle
  useEffect(() => {
    setFullName(workspace.profile.fullName);
    setCountry(workspace.profile.country);
    setCurrency(workspace.profile.currency);
    setLanguage(workspace.profile.language === 'ar' ? 'ar' : 'en');
    setBudgetingFrequency(workspace.profile.budgetingFrequency);

    const sal =
      workspace.incomeSources.find((s) => s.sourceType === 'salary') ??
      workspace.incomeSources[0];
    setMonthlySalary(sal ? String(Number.parseFloat(sal.expectedAmount) || 0) : '');
    setSalaryFrequency(
      (sal?.frequency as 'monthly' | 'biweekly' | 'weekly') || 'monthly'
    );
    setExpectedSalaryDay(String(sal?.expectedDay || 25));

    if (workspace.preferences) {
      setAiRecommendationStyle(workspace.preferences.aiRecommendationStyle);
      setAiEnabled(workspace.preferences.aiEnabled);
      setMinBalanceBuffer(workspace.preferences.minBalanceBuffer || '250');
      setNotifyBudgetAlerts(workspace.preferences.notifyBudgetAlerts);
      setNotifyBillReminders(workspace.preferences.notifyBillReminders);
      setNotifySalaryArrivals(workspace.preferences.notifySalaryArrivals);
      setNotifyGoalUpdates(workspace.preferences.notifyGoalUpdates);
      setPriorities(
        workspace.preferences.financialPriorities || ['emergency_fund', 'savings', 'bills']
      );
    }
  }, [workspace.profile, workspace.preferences, workspace.incomeSources]);

  const togglePriority = (key: string) => {
    setPriorities((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedSalary =
        monthlySalary.trim() === '' ? undefined : Math.max(0, Number(monthlySalary) || 0);
      const parsedPayday = Math.min(31, Math.max(1, Number(expectedSalaryDay) || 25));

      const ws = await apiFetch<WorkspaceData>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          country,
          currency,
          language,
          budgetingFrequency,
          monthlySalary: parsedSalary,
          salaryFrequency,
          expectedSalaryDay: parsedPayday,
          financialPriorities: priorities,
          aiRecommendationStyle,
          aiEnabled,
          minBalanceBuffer: Math.max(0, Number(minBalanceBuffer) || 0),
          notifyBudgetAlerts,
          notifyBillReminders,
          notifySalaryArrivals,
          notifyGoalUpdates,
        }),
      });
      setWorkspace(ws);
      if (language !== appLanguage) {
        await setAppLanguage(language);
      }
      onNotify('success', dict.settings.toastSaved);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, appLanguage)
          : isAr
            ? 'تعذّر حفظ الإعدادات.'
            : 'Unable to save settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  const passwordStrong = isPasswordStrong(newPassword);
  const passwordsMatch = newPassword === confirmNewPassword;

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordStrong) {
      onNotify('error', dict.settings.errorPasswordMin);
      return;
    }
    if (!passwordsMatch) {
      onNotify('error', dict.auth.passwordsMismatch);
      return;
    }
    setChangingPass(true);
    try {
      await changeUserPassword(newPassword);
      setNewPassword('');
      setConfirmNewPassword('');
      onNotify('success', dict.settings.toastPasswordUpdated);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, appLanguage)
          : isAr
            ? 'يتطلب تغيير كلمة المرور تسجيل دخول حديث بالبريد وكلمة المرور.'
            : 'Password change requires a recent email/password sign-in.'
      );
    } finally {
      setChangingPass(false);
    }
  };

  const handleLoadDemo = async () => {
    setSeeding(true);
    try {
      const ws = await apiFetch<WorkspaceData>('/api/demo/seed', { method: 'POST' });
      setWorkspace(ws);
      onNotify('success', dict.settings.toastDemoLoaded);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, appLanguage)
          : isAr
            ? 'تعذّر تحميل البيانات التجريبية.'
            : 'Unable to load demo data.'
      );
    } finally {
      setSeeding(false);
    }
  };

  const themeOptions: Array<{
    value: ThemePreference;
    label: string;
    description: string;
    icon: React.ReactNode;
  }> = [
    {
      value: 'system',
      label: dict.settings.themeOptions.system.label,
      description: `${dict.settings.themeOptions.system.desc} (${
        systemTheme === 'dark' ? dict.theme.darkMode : dict.theme.lightMode
      })`,
      icon: <Monitor className="w-4 h-4" />,
    },
    {
      value: 'light',
      label: dict.settings.themeOptions.light.label,
      description: dict.settings.themeOptions.light.desc,
      icon: <Sun className="w-4 h-4" />,
    },
    {
      value: 'dark',
      label: dict.settings.themeOptions.dark.label,
      description: dict.settings.themeOptions.dark.desc,
      icon: <Moon className="w-4 h-4" />,
    },
  ];

  const priorityOptions = isAr
    ? [
        { key: 'emergency_fund', label: 'بناء احتياطي الطوارئ' },
        { key: 'savings', label: 'تنمية المدخرات طويلة الأجل' },
        { key: 'bills', label: 'تغطية الفواتير الشهرية أولاً' },
        { key: 'debt_repayment', label: 'سداد القروض بشكل أسرع' },
        { key: 'lifestyle', label: 'إبقاء الإنفاق اليومي مرناً' },
      ]
    : [
        { key: 'emergency_fund', label: 'Build Emergency Reserve' },
        { key: 'savings', label: 'Grow Long-Term Savings' },
        { key: 'bills', label: 'Cover Monthly Bills First' },
        { key: 'debt_repayment', label: 'Pay Off Loans Faster' },
        { key: 'lifestyle', label: 'Keep Everyday Spending Flexible' },
      ];

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Appearance & Theme Selector */}
      <Card className="p-6">
        <SectionHeader
          title={dict.settings.appearanceTitle}
          subtitle={
            isAr
              ? 'اختر مظهر ذخيرة المفضل. يُحفظ اختيارك في حسابك عبر جميع أجهزتك.'
              : 'Choose how THAKHIRA looks. Your preference is saved to your account across devices.'
          }
        />
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          role="radiogroup"
          aria-label={dict.theme.groupLabel}
        >
          {themeOptions.map((opt) => {
            const active = themePreference === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  void setThemePreference(opt.value);
                  onNotify(
                    'success',
                    isAr
                      ? `تم تحديث المظهر إلى: ${opt.label}.`
                      : `Theme updated to ${opt.label}.`
                  );
                }}
                className={`text-start p-4 rounded-xl border transition-colors ${
                  active
                    ? 'bg-[var(--sg-accent-soft)] border-[var(--sg-accent)]'
                    : 'bg-[var(--sg-subtle)]/55 border-[var(--sg-border)] hover:bg-[var(--sg-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                        active
                          ? 'bg-[var(--sg-accent)] text-white'
                          : 'bg-[var(--sg-card)] text-[var(--sg-ink-secondary)] border border-[var(--sg-border)]'
                      }`}
                    >
                      {opt.icon}
                    </span>
                    <span
                      className={`text-sm font-semibold ${
                        active ? 'text-[var(--sg-accent-ink)]' : 'text-[var(--sg-ink)]'
                      }`}
                    >
                      {opt.label}
                    </span>
                  </div>
                  {active && (
                    <span className="text-[11px] font-semibold text-[var(--sg-accent-ink)]">
                      {dict.common.active}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--sg-muted)] mt-2 leading-relaxed">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="p-6">
        <SectionHeader
          title={dict.settings.profileTitle}
          subtitle={dict.settings.profileSubtitle}
        />

        <form onSubmit={handleSaveSettings} className="space-y-6">
          {/* Personal Details */}
          <div>
            <div className="text-xs font-semibold text-[var(--sg-ink)] mb-3">
              {isAr ? 'البيانات الشخصية' : 'Personal Details'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.settings.fullName}
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.settings.country}
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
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
                  {dict.settings.currency}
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
                <p className="text-[11px] text-[var(--sg-muted)] mt-1">
                  {isAr
                    ? `تُستخدم أسعار مرجعية (${EXCHANGE_RATE_SOURCE}). السجلات المحفوظة لا تتغير.`
                    : `Rates via ${EXCHANGE_RATE_SOURCE}. Stored transaction records stay untouched.`}
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.settings.language}
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value === 'ar' ? 'ar' : 'en')}
                  className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                >
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                </select>
              </div>
            </div>
          </div>

          {/* Connected Income & Safety Cushion */}
          <div className="pt-5 border-t border-[var(--sg-border)]">
            <div className="text-xs font-semibold text-[var(--sg-ink)] mb-1">
              {isAr ? 'الدخل المتوقع واحتياطي الأمان' : 'Connected Income & Safety Cushion'}
            </div>
            <p className="text-xs text-[var(--sg-muted)] mb-3">
              {isAr
                ? 'تحديث راتبك المنتظم أو احتياطي الأمان يعيد احتساب ميزانياتك الشهرية والحد الآمن للإنفاق تلقائياً.'
                : 'Updating your regular pay or safety buffer automatically recalculates your monthly budgets and how much you can safely spend.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {isAr
                    ? `صافي الدخل الشهري (${currency})`
                    : `Regular take-home pay (${currency})`}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={monthlySalary}
                  onChange={(e) => setMonthlySalary(e.target.value)}
                  placeholder="2800"
                  className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                />
                <p className="text-[11px] text-[var(--sg-muted)] mt-1">
                  {isAr
                    ? 'يُستخدم في الميزانية والتوقعات والتحليلات'
                    : 'Used across Budgets, Future Savings, and Insights'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {isAr ? 'دورية استلام الدخل' : 'How often are you paid?'}
                </label>
                <select
                  value={salaryFrequency}
                  onChange={(e) =>
                    setSalaryFrequency(e.target.value as 'monthly' | 'biweekly' | 'weekly')
                  }
                  className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                >
                  <option value="monthly">{dict.frequencies.monthly}</option>
                  <option value="biweekly">{dict.frequencies.biweekly}</option>
                  <option value="weekly">{dict.frequencies.weekly}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {isAr ? 'يوم نزول الراتب المعتاد' : 'Usual payday (day of month)'}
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
                  {dict.settings.minBuffer.replace('{currency}', currency)}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={minBalanceBuffer}
                  onChange={(e) => setMinBalanceBuffer(e.target.value)}
                  className="ltr-num w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg tabular-nums"
                />
                <p className="text-[11px] text-[var(--sg-muted)] mt-1">
                  {isAr
                    ? 'يُخصم من الحد الآمن للإنفاق للحفاظ على أمان رصيدك'
                    : 'Held back from Safe-to-Spend so your balance stays comfortable'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                  {dict.settings.cycle}
                </label>
                <select
                  value={budgetingFrequency}
                  onChange={(e) =>
                    setBudgetingFrequency(e.target.value as 'monthly' | 'weekly')
                  }
                  className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
                >
                  <option value="monthly">{dict.common.monthly}</option>
                  <option value="weekly">{dict.common.weekly}</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-[var(--sg-border)]">
            <div className="text-xs font-semibold text-[var(--sg-ink)] mb-2">
              {dict.onboarding.step3Title}
            </div>
            <div className="flex flex-wrap gap-2">
              {priorityOptions.map((item) => {
                const active = priorities.includes(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => togglePriority(item.key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      active
                        ? 'bg-[var(--sg-accent-soft)] border-[var(--sg-accent)] text-[var(--sg-accent-ink)]'
                        : 'bg-[var(--sg-input)] border-[var(--sg-border)] text-[var(--sg-ink-secondary)] hover:bg-[var(--sg-hover)]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-5 border-t border-[var(--sg-border)] grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.settings.aiStyle}
              </label>
              <select
                value={aiRecommendationStyle}
                onChange={(e) =>
                  setAiRecommendationStyle(
                    e.target.value as 'conservative' | 'balanced' | 'growth'
                  )
                }
                className="w-full px-3 py-2 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)]"
              >
                <option value="conservative">
                  {dict.onboarding.styles.conservative.label} —{' '}
                  {dict.onboarding.styles.conservative.desc}
                </option>
                <option value="balanced">
                  {dict.onboarding.styles.balanced.label} — {dict.onboarding.styles.balanced.desc}
                </option>
                <option value="growth">
                  {dict.onboarding.styles.growth.label} — {dict.onboarding.styles.growth.desc}
                </option>
              </select>
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input
                id="aiEnabled"
                type="checkbox"
                checked={aiEnabled}
                onChange={(e) => setAiEnabled(e.target.checked)}
                className="rounded border-[var(--sg-border-strong)] text-[#2563EB]"
              />
              <label htmlFor="aiEnabled" className="text-sm text-[var(--sg-ink)]">
                {isAr
                  ? 'تفعيل النصائح الذكية وشروحات الميزانية المخصصة'
                  : 'Enable smart AI tips & personalized budget explanations'}
              </label>
            </div>
          </div>

          <div className="pt-5 border-t border-[var(--sg-border)]">
            <div className="text-xs font-semibold text-[var(--sg-ink)] mb-2">
              {dict.settings.notificationsTitle}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-[var(--sg-ink-secondary)]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={notifyBudgetAlerts}
                  onChange={(e) => setNotifyBudgetAlerts(e.target.checked)}
                />
                {dict.settings.notifyBudgetAlerts}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={notifyBillReminders}
                  onChange={(e) => setNotifyBillReminders(e.target.checked)}
                />
                {dict.settings.notifyBillReminders}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={notifySalaryArrivals}
                  onChange={(e) => setNotifySalaryArrivals(e.target.checked)}
                />
                {dict.settings.notifySalaryArrivals}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={notifyGoalUpdates}
                  onChange={(e) => setNotifyGoalUpdates(e.target.checked)}
                />
                {dict.settings.notifyGoalUpdates}
              </label>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {saving ? dict.common.saving : dict.settings.saveProfileBtn}
            </button>
          </div>
        </form>
      </Card>

      {/* Password Change + Demo Data */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="p-6">
          <SectionHeader
            title={dict.settings.securityTitle}
            subtitle={dict.settings.securitySubtitle}
          />
          <form onSubmit={handlePasswordChange} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.settings.newPassword}
              </label>
              <PasswordInput
                value={newPassword}
                onChange={setNewPassword}
                placeholder={dict.auth.passwordPlaceholder}
                autoComplete="new-password"
                showLeadingIcon={false}
                required
              />
              <PasswordRequirements
                password={newPassword}
                showMismatchWarning={confirmNewPassword.length > 0 && !passwordsMatch}
                mismatchMessage={dict.auth.passwordsMismatch}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                {dict.settings.confirmNewPassword}
              </label>
              <PasswordInput
                value={confirmNewPassword}
                onChange={setConfirmNewPassword}
                placeholder="••••••••"
                autoComplete="new-password"
                showLeadingIcon={false}
                required
              />
            </div>
            <button
              type="submit"
              disabled={changingPass || !passwordStrong || !passwordsMatch}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {changingPass ? dict.common.processing : dict.settings.updatePasswordBtn}
            </button>
          </form>
        </Card>

        <Card className="p-6 flex flex-col justify-between">
          <div>
            <SectionHeader
              title={dict.settings.demoDataTitle}
              subtitle={dict.settings.demoDataSubtitle}
            />
          </div>
          <div>
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--sg-accent-ink)] bg-[var(--sg-accent-soft)] hover:opacity-90 rounded-lg"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {seeding ? dict.common.processing : dict.settings.loadDemoBtn}
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
};
