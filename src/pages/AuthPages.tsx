import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, KeyRound, Mail, RefreshCw, ShieldAlert, User } from 'lucide-react';
import { AnimatedFintechBackground } from '../components/ui/AnimatedFintechBackground';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { PasswordInput, PasswordRequirements } from '../components/ui/PasswordField';
import { ThakhiraBrandMark } from '../components/ui/ThakhiraBrandMark';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { AuthActionError, useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { translateApiError } from '../i18n';
import { isPasswordStrong } from '../shared/passwordPolicy';

type AuthMode = 'login' | 'register' | 'verify_email' | 'reset' | 'reset_confirm';

export const AuthPages: React.FC = () => {
  const {
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    verifyEmail,
    resetPassword,
    verifyResetToken,
    confirmEmailPasswordReset,
    verifyResetCode,
    confirmResetPassword,
  } = useAuth();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';

  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [resetOobCode, setResetOobCode] = useState<string | null>(null);
  const [resetTargetEmail, setResetTargetEmail] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Cooldown timer for resend actions
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const handledUrlTokenRef = useRef<string | null>(null);

  // Detect email verification or password reset links (?mode=verifyEmail&token=... or ?mode=resetPassword&token=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const actionMode = params.get('mode');
    const tokenParam = params.get('token');
    const oobCode = params.get('oobCode');

    if (actionMode === 'verifyEmail' && tokenParam) {
      const actionKey = `verifyEmail:${tokenParam}`;
      if (handledUrlTokenRef.current === actionKey) return;
      handledUrlTokenRef.current = actionKey;

      let cancelled = false;
      setLoading(true);
      setError(null);
      verifyEmail({ token: tokenParam })
        .then(() => {
          if (cancelled) return;
          window.history.replaceState({}, '', window.location.pathname);
        })
        .catch((err) => {
          if (cancelled) return;
          window.history.replaceState({}, '', window.location.pathname);
          setMode('verify_email');
          const msg = err instanceof Error ? err.message : '';
          setError(msg ? translateApiError(msg, language) : dict.auth.resetInvalidCode);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    if (actionMode === 'resetPassword' && tokenParam) {
      const actionKey = `resetPassword:${tokenParam}`;
      if (handledUrlTokenRef.current === actionKey) return;
      handledUrlTokenRef.current = actionKey;

      let cancelled = false;
      setLoading(true);
      setError(null);
      verifyResetToken(tokenParam)
        .then((verifiedEmail) => {
          if (cancelled) return;
          setResetToken(tokenParam);
          setResetTargetEmail(verifiedEmail || '');
          setMode('reset_confirm');
        })
        .catch((err) => {
          if (cancelled) return;
          setMode('reset');
          const msg = err instanceof Error ? err.message : '';
          setError(msg ? translateApiError(msg, language) : dict.auth.resetInvalidCode);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    if (actionMode === 'resetPassword' && oobCode) {
      const actionKey = `resetOob:${oobCode}`;
      if (handledUrlTokenRef.current === actionKey) return;
      handledUrlTokenRef.current = actionKey;

      let cancelled = false;
      setLoading(true);
      setError(null);
      verifyResetCode(oobCode)
        .then((verifiedEmail) => {
          if (cancelled) return;
          setResetOobCode(oobCode);
          setResetTargetEmail(verifiedEmail || '');
          setMode('reset_confirm');
        })
        .catch(() => {
          if (cancelled) return;
          setMode('reset');
          setError(dict.auth.resetInvalidCode);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [verifyEmail, verifyResetToken, verifyResetCode, dict.auth.resetInvalidCode, language]);

  const passwordStrong = isPasswordStrong(password);
  const passwordsMatch = password === confirmPassword;
  const needsResetCodeInput = mode === 'reset_confirm' && !resetToken && !resetOobCode;
  const submitDisabled =
    loading ||
    (mode === 'verify_email' && (!pendingVerifyEmail || verificationCode.trim().length !== 6)) ||
    ((mode === 'register' || mode === 'reset_confirm') &&
      (!passwordStrong ||
        !passwordsMatch ||
        (needsResetCodeInput && resetCode.trim().length !== 6)));

  const switchMode = (nextMode: 'login' | 'register' | 'reset') => {
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    setVerificationCode('');
    setResetCode('');
    setResetToken(null);
    setResetOobCode(null);
    setError(null);
    setNotice(null);
  };

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('popup')) {
        setError(dict.auth.popupCancelled);
      } else {
        setError(
          msg
            ? translateApiError(msg, language)
            : isAr
              ? 'تعذّر تسجيل الدخول عبر Google.'
              : 'Google Sign-In failed.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const target = (pendingVerifyEmail || email).trim();
    if (!target) {
      setError(dict.auth.enterEmailError);
      return;
    }
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await resendVerificationEmail(target, language);
      setResendCooldown(60);
      setNotice(dict.auth.verifyEmailSentNotice.replace('{email}', target));
    } catch (err) {
      if (err instanceof AuthActionError && err.retryAfterSeconds) {
        setResendCooldown(err.retryAfterSeconds);
      }
      const msg = err instanceof Error ? err.message : '';
      setError(
        msg
          ? translateApiError(msg, language)
          : isAr
            ? 'تعذّر إرسال رسالة التحقق.'
            : 'Unable to send verification email.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === 'verify_email') {
      const targetEmail = (pendingVerifyEmail || email).trim();
      if (!targetEmail) {
        setError(dict.auth.enterEmailError);
        return;
      }
      if (!/^\d{6}$/.test(verificationCode.trim())) {
        setError(
          isAr ? 'يرجى إدخال رمز التحقق المكوّن من 6 أرقام.' : 'Please enter the 6-digit verification code.'
        );
        return;
      }
      setLoading(true);
      try {
        await verifyEmail({ email: targetEmail, code: verificationCode.trim() });
        window.history.replaceState({}, '', window.location.pathname);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        setError(
          msg
            ? translateApiError(msg, language)
            : isAr
              ? 'رمز التحقق غير صحيح أو منتهي الصلاحية.'
              : 'Invalid or expired verification code.'
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'reset_confirm') {
      if (!passwordStrong) {
        setError(dict.auth.passwordMinError);
        return;
      }
      if (!passwordsMatch) {
        setError(dict.auth.passwordsMismatch);
        return;
      }
      setLoading(true);
      try {
        if (resetOobCode) {
          await confirmResetPassword(resetOobCode, password);
          window.history.replaceState({}, '', window.location.pathname);
          setPassword('');
          setConfirmPassword('');
          setResetOobCode(null);
          setMode('login');
          setNotice(dict.auth.resetCompleteSuccess);
          return;
        }

        const result = await confirmEmailPasswordReset({
          token: resetToken || undefined,
          email: resetToken ? undefined : (resetTargetEmail || email).trim(),
          code: resetToken ? undefined : resetCode.trim(),
          newPassword: password,
          language,
        });

        window.history.replaceState({}, '', window.location.pathname);
        setPassword('');
        setConfirmPassword('');
        setResetCode('');
        setResetToken(null);
        setMode('login');
        if (result.confirmationEmailSent) {
          setNotice(dict.auth.resetCompleteSuccess);
        } else {
          setNotice(
            dict.auth.resetConfirmWithConfirmationWarning.replace(
              '{error}',
              result.confirmationError || (isAr ? 'فشل الإرسال' : 'Delivery failed')
            )
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        setError(msg ? translateApiError(msg, language) : dict.auth.resetInvalidCode);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!email.trim()) {
      setError(dict.auth.enterEmailError);
      return;
    }

    setLoading(true);
    try {
      if (mode === 'reset') {
        const target = email.trim();
        await resetPassword(target, language);
        setResetTargetEmail(target);
        setResetToken(null);
        setResetOobCode(null);
        setResetCode('');
        setPassword('');
        setConfirmPassword('');
        setResendCooldown(60);
        setMode('reset_confirm');
        setNotice(dict.auth.resetSentSuccess.replace('{email}', target));
        setLoading(false);
        return;
      }

      if (mode === 'register') {
        if (!fullName.trim()) {
          setError(dict.auth.enterFullNameError);
          setLoading(false);
          return;
        }
        if (!passwordStrong) {
          setError(dict.auth.passwordMinError);
          setLoading(false);
          return;
        }
        if (!passwordsMatch) {
          setError(dict.auth.passwordsMismatch);
          setLoading(false);
          return;
        }
        const regResult = await registerWithEmail(fullName.trim(), email.trim(), password, language);
        setPendingVerifyEmail(regResult.email);
        setEmail(regResult.email);
        setPassword('');
        setConfirmPassword('');
        setVerificationCode('');
        setMode('verify_email');
        if (regResult.emailSent) {
          setResendCooldown(60);
          setNotice(dict.auth.verifyEmailSentNotice.replace('{email}', regResult.email));
        } else {
          setError(
            regResult.deliveryError
              ? translateApiError(regResult.deliveryError, language)
              : isAr
                ? 'تم إنشاء الحساب لكن تعذّر إرسال رسالة التحقق.'
                : 'Account created, but the verification email could not be delivered.'
          );
        }
      } else {
        if (!password) {
          setError(isAr ? 'يرجى إدخال كلمة المرور.' : 'Please enter your password.');
          setLoading(false);
          return;
        }
        await signInWithEmail(email.trim(), password);
      }
    } catch (err: unknown) {
      if (err instanceof AuthActionError && err.code === 'EMAIL_NOT_VERIFIED') {
        const targetEmail = err.email || email.trim();
        setPendingVerifyEmail(targetEmail);
        setEmail(targetEmail);
        setPassword('');
        setConfirmPassword('');
        setVerificationCode('');
        setMode('verify_email');
        setNotice(dict.auth.verifyEmailRequiredNotice);
        setLoading(false);
        return;
      }

      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setError(
          isAr ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' : 'Incorrect email or password.'
        );
      } else if (code === 'auth/email-already-in-use') {
        setError(
          isAr
            ? 'يوجد حساب مسجّل بهذا البريد بالفعل. انتقل إلى تسجيل الدخول.'
            : 'An account with this email already exists. Switch to Sign In.'
        );
      } else {
        const msg = err instanceof Error ? err.message : '';
        setError(
          msg
            ? translateApiError(msg, language)
            : isAr
              ? 'تعذّر إتمام المصادقة.'
              : 'Authentication failed.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col text-[var(--sg-ink)] overflow-x-hidden">
      {/* Seamless animated fintech canvas + aurora lighting */}
      <AnimatedFintechBackground />

      {/* Clean single-row top navigation bar */}
      <header className="relative z-10 w-full border-b border-[#CBD5E1]/60 dark:border-white/10 bg-white/60 dark:bg-[#070E1C]/60 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <ThakhiraBrandMark variant="header" />
          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Balanced spacious editorial + authentication stage */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-5 sm:px-8 py-8 sm:py-12">
        <div className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Brand Identity & Editorial Value Proposition */}
          <section className="lg:col-span-7 flex flex-col justify-center">
            <ThakhiraBrandMark variant="hero" />

            <h1
              className={`mt-8 max-w-xl font-bold text-[#0F1B33] dark:text-white ${
                isAr
                  ? 'text-3xl sm:text-4xl lg:text-[42px] leading-[1.32] tracking-normal'
                  : 'text-3xl sm:text-4xl lg:text-[44px] leading-[1.14] tracking-tight'
              }`}
            >
              {dict.auth.headline}
            </h1>

            <p className="mt-4 max-w-xl text-base sm:text-[17px] text-[#334155] dark:text-slate-300 leading-relaxed">
              {dict.auth.subheadline}
            </p>

            {/* Clean editorial capability list separated by hairline dividers */}
            <div className="mt-9 max-w-xl border-t border-[#CBD5E1]/75 dark:border-white/10 divide-y divide-[#CBD5E1]/65 dark:divide-white/10">
              {dict.auth.features.map((feat, idx) => (
                <div key={idx} className="py-4 flex items-baseline gap-4">
                  <span className="font-mono tabular-nums text-xs font-semibold text-[#1D4ED8] dark:text-[#67E8F9] shrink-0">
                    0{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[#0F1B33] dark:text-white">
                      {feat.title}
                    </h2>
                    <p className="mt-1 text-[13px] text-[#475569] dark:text-slate-300 leading-relaxed">
                      {feat.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-6 max-w-xl text-xs text-[#475569] dark:text-slate-400 leading-relaxed">
              {dict.auth.trustLine}
            </p>
          </section>

          {/* Elevated Frosted Authentication Card */}
          <section className="lg:col-span-5">
            <div className="w-full max-w-md mx-auto lg:ms-auto bg-white/88 dark:bg-[#0B1528]/82 backdrop-blur-xl border border-[#CBD5E1]/80 dark:border-white/12 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.14)] dark:shadow-[0_24px_64px_-15px_rgba(0,0,0,0.68)] rounded-2xl p-6 sm:p-8">
              <div className="mb-6">
                <h2 className="text-xl font-bold text-[var(--sg-ink)]">
                  {mode === 'login'
                    ? dict.auth.welcomeBack
                    : mode === 'register'
                      ? dict.auth.createAccountTitle
                      : mode === 'verify_email'
                        ? dict.auth.verifyEmailTitle
                        : mode === 'reset_confirm'
                          ? dict.auth.setNewPasswordTitle
                          : dict.auth.resetPasswordTitle}
                </h2>
                <p className="text-xs text-[var(--sg-muted)] mt-1 leading-relaxed">
                  {mode === 'login'
                    ? dict.auth.signInSubtitle
                    : mode === 'register'
                      ? dict.auth.registerSubtitle
                      : mode === 'verify_email'
                        ? dict.auth.verifyEmailSubtitle.replace(
                            '{email}',
                            pendingVerifyEmail || email
                          )
                        : mode === 'reset_confirm'
                          ? dict.auth.setNewPasswordSubtitle.replace(
                              '{email}',
                              resetTargetEmail || email
                            )
                          : dict.auth.resetSubtitle}
                </p>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 dark:bg-red-950/55 dark:border-red-800/70 dark:text-red-200 leading-relaxed">
                  {error}
                </div>
              )}
              {notice && (
                <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 dark:bg-emerald-950/55 dark:border-emerald-800/70 dark:text-emerald-200 leading-relaxed">
                  {notice}
                </div>
              )}

              {(mode === 'login' || mode === 'register') && (
                <>
                  <button
                    type="button"
                    onClick={handleGoogle}
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-[var(--sg-ink)] bg-[var(--sg-input)] border border-[var(--sg-border-strong)] hover:bg-[var(--sg-hover)] rounded-lg transition-colors disabled:opacity-50"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    {dict.auth.continueGoogle}
                  </button>

                  <div className="my-5 flex items-center gap-3 text-xs text-[var(--sg-muted)]">
                    <div className="flex-1 h-px bg-[var(--sg-border)]" />
                    <span>{dict.auth.orContinueWith}</span>
                    <div className="flex-1 h-px bg-[var(--sg-border)]" />
                  </div>
                </>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'verify_email' && (
                  <>
                    <div className="p-3 rounded-lg border border-amber-300/70 bg-amber-50/80 dark:border-amber-700/60 dark:bg-amber-950/35 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 font-medium">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>{dict.auth.verifyStatusUnverified}</span>
                      </div>
                      <span className="ltr-num text-[11px] text-amber-700 dark:text-amber-300 truncate max-w-[170px]">
                        {pendingVerifyEmail || email}
                      </span>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                        {dict.auth.verificationCodeLabel}
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-[var(--sg-muted)] absolute start-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          dir="ltr"
                          value={verificationCode}
                          onChange={(e) =>
                            setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder={dict.auth.verificationCodePlaceholder}
                          className="w-full ps-9 pe-3 py-2 text-sm font-mono tracking-[0.25em] border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB] text-start"
                          required
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        disabled={loading || resendCooldown > 0}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sg-accent-ink)] hover:underline disabled:opacity-50 disabled:no-underline"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        {resendCooldown > 0
                          ? dict.auth.resendCooldownBtn.replace('{seconds}', String(resendCooldown))
                          : dict.auth.resendVerificationBtn}
                      </button>
                    </div>
                  </>
                )}

                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                      {dict.auth.fullName}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[var(--sg-muted)] absolute start-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={dict.auth.fullNamePlaceholder}
                        className="w-full ps-9 pe-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                        required
                      />
                    </div>
                  </div>
                )}

                {(mode === 'login' || mode === 'register' || mode === 'reset') && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                      {dict.auth.emailAddress}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[var(--sg-muted)] absolute start-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        dir="ltr"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={dict.auth.emailPlaceholder}
                        className="w-full ps-9 pe-3 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB] text-start"
                        required
                      />
                    </div>
                  </div>
                )}

                {mode === 'reset' && (
                  <div className="p-3 rounded-lg border border-[var(--sg-border)] bg-[var(--sg-bg)] text-xs text-[var(--sg-muted)] leading-relaxed">
                    {dict.auth.resetPolicyNote}
                  </div>
                )}

                {needsResetCodeInput && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-[var(--sg-ink)]">
                        {dict.auth.recoveryCodeLabel}
                      </label>
                      <button
                        type="button"
                        onClick={() => setMode('reset')}
                        className="text-xs text-[var(--sg-accent-ink)] hover:underline"
                      >
                        {dict.auth.resendVerificationBtn}
                      </button>
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[var(--sg-muted)] absolute start-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        dir="ltr"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="w-full ps-9 pe-3 py-2 text-sm font-mono tracking-[0.25em] border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB] text-start"
                        required
                      />
                    </div>
                  </div>
                )}

                {(mode === 'login' || mode === 'register' || mode === 'reset_confirm') && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-[var(--sg-ink)]">
                        {mode === 'reset_confirm'
                          ? dict.settings.newPassword
                          : dict.auth.password}
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('reset')}
                          className="text-xs text-[var(--sg-accent-ink)] hover:underline"
                        >
                          {dict.auth.forgotPassword}
                        </button>
                      )}
                    </div>
                    <PasswordInput
                      value={password}
                      onChange={setPassword}
                      placeholder={dict.auth.passwordPlaceholder}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      required
                    />
                    {(mode === 'register' || mode === 'reset_confirm') && (
                      <PasswordRequirements
                        password={password}
                        showMismatchWarning={confirmPassword.length > 0 && !passwordsMatch}
                        mismatchMessage={dict.auth.passwordsMismatch}
                      />
                    )}
                  </div>
                )}

                {(mode === 'register' || mode === 'reset_confirm') && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--sg-ink)] mb-1">
                      {dict.auth.confirmPassword}
                    </label>
                    <PasswordInput
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitDisabled}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_6px_18px_-4px_rgba(37,99,235,0.45)]"
                >
                  <span>
                    {loading
                      ? dict.common.processing
                      : mode === 'login'
                        ? dict.auth.signInBtn
                        : mode === 'register'
                          ? dict.auth.createAccountBtn
                          : mode === 'verify_email'
                            ? dict.auth.verifyEmailBtn
                            : mode === 'reset_confirm'
                              ? dict.auth.saveNewPasswordBtn
                              : dict.auth.sendResetBtn}
                  </span>
                  <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                </button>
              </form>

              <div className="mt-5 pt-4 border-t border-[var(--sg-border)] text-center text-xs text-[var(--sg-muted)]">
                {mode === 'login' ? (
                  <>
                    {dict.auth.noAccount}{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="font-semibold text-[var(--sg-accent-ink)] hover:underline"
                    >
                      {dict.auth.createOne}
                    </button>
                  </>
                ) : (
                  <>
                    {dict.auth.alreadyHaveAccount}{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold text-[var(--sg-accent-ink)] hover:underline"
                    >
                      {mode === 'reset' || mode === 'reset_confirm' || mode === 'verify_email'
                        ? dict.auth.backToSignIn
                        : dict.auth.signInLink}
                    </button>
                  </>
                )}
              </div>

              <p className="mt-4 text-[11px] text-center text-[var(--sg-muted)] leading-relaxed">
                {isAr
                  ? 'يحفظ ذخيرة (THAKHIRA) ملفك الشخصي وأرصدة الحسابات المحاكاة وسجلات الميزانية فقط لتقديم تحليلات مخصصة. لا نجمع أرقام بطاقات حقيقية أو رموز أمان بنكية.'
                  : 'THAKHIRA (ذخيرة) stores only your profile, simulated account balances, and budget records to calculate personalized insights. We never collect real card numbers, CVVs, or banking PINs.'}
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
