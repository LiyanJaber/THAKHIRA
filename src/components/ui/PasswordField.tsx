import React, { useState } from 'react';
import { CheckCircle2, Circle, Eye, EyeOff, Lock } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { evaluatePasswordRules, isPasswordStrong } from '../../shared/passwordPolicy';

interface PasswordInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  autoComplete?: string;
  showLeadingIcon?: boolean;
  ariaDescribedBy?: string;
}

export const PasswordInput: React.FC<PasswordInputProps> = ({
  id,
  value,
  onChange,
  placeholder,
  required,
  disabled,
  autoComplete,
  showLeadingIcon = true,
  ariaDescribedBy,
}) => {
  const [visible, setVisible] = useState(false);
  const { dict } = useLanguage();

  return (
    <div className="relative">
      {showLeadingIcon && (
        <Lock
          className="w-4 h-4 text-[var(--sg-muted)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
      )}
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        autoComplete={autoComplete}
        aria-describedby={ariaDescribedBy}
        className={`w-full ${
          showLeadingIcon ? 'ps-9' : 'ps-3'
        } pe-10 py-2 text-sm border border-[var(--sg-border-strong)] bg-[var(--sg-input)] text-[var(--sg-ink)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB] disabled:opacity-60`}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        disabled={disabled}
        aria-label={visible ? dict.auth.hidePassword : dict.auth.showPassword}
        aria-pressed={visible}
        title={visible ? dict.auth.hidePassword : dict.auth.showPassword}
        className="absolute end-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-[var(--sg-muted)] hover:text-[var(--sg-ink)] hover:bg-[var(--sg-hover)] transition-colors disabled:opacity-50"
      >
        {visible ? (
          <EyeOff className="w-4 h-4" aria-hidden="true" />
        ) : (
          <Eye className="w-4 h-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
};

interface PasswordRequirementsProps {
  id?: string;
  password: string;
  showMismatchWarning?: boolean;
  mismatchMessage?: string;
}

export const PasswordRequirements: React.FC<PasswordRequirementsProps> = ({
  id,
  password,
  showMismatchWarning = false,
  mismatchMessage,
}) => {
  const { dict } = useLanguage();
  const rules = evaluatePasswordRules(password);
  const allSatisfied = isPasswordStrong(password);
  const hasTyped = password.length > 0;

  return (
    <div
      id={id}
      className="mt-2 p-3 rounded-lg border border-[var(--sg-border)] bg-[var(--sg-bg)] text-xs space-y-2"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-[var(--sg-ink)]">
          {dict.auth.passwordRulesTitle}
        </span>
        {allSatisfied && (
          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            {dict.auth.passwordRulesMet}
          </span>
        )}
      </div>

      <ul className="space-y-1.5">
        {rules.map((rule) => (
          <li
            key={rule.key}
            className={`flex items-center gap-2 transition-colors ${
              rule.satisfied
                ? 'text-emerald-700 dark:text-emerald-300 font-medium'
                : 'text-[var(--sg-muted)]'
            }`}
          >
            {rule.satisfied ? (
              <CheckCircle2
                className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                aria-hidden="true"
              />
            ) : (
              <Circle
                className="w-3.5 h-3.5 text-[var(--sg-muted)] opacity-75 shrink-0"
                aria-hidden="true"
              />
            )}
            <span>{dict.auth.passwordRules[rule.key]}</span>
          </li>
        ))}
      </ul>

      {hasTyped && !allSatisfied && (
        <p className="pt-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 leading-relaxed">
          {dict.auth.passwordRulesHint}
        </p>
      )}

      {showMismatchWarning && mismatchMessage && (
        <p className="pt-1 text-[11px] font-medium text-red-700 dark:text-red-300 leading-relaxed">
          {mismatchMessage}
        </p>
      )}
    </div>
  );
};
