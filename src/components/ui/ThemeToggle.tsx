import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';

export const ThemeToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { resolvedTheme, setThemePreference } = useTheme();
  const { dict } = useLanguage();
  const isLight = resolvedTheme === 'light';
  const isDark = resolvedTheme === 'dark';

  return (
    <div
      className={`inline-flex items-center p-0.5 rounded-lg border border-[var(--sg-border)] bg-[var(--sg-subtle)] shrink-0 ${className}`}
      role="group"
      aria-label={dict.theme.groupLabel}
    >
      <button
        type="button"
        onClick={() => setThemePreference('light')}
        aria-label={dict.theme.switchToLight}
        aria-pressed={isLight}
        title={dict.theme.lightMode}
        className={`inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-7 rounded-md transition-colors ${
          isLight
            ? 'bg-[var(--sg-card)] text-amber-600 shadow-xs'
            : 'text-[var(--sg-muted)] hover:text-[var(--sg-ink)]'
        }`}
      >
        <Sun className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => setThemePreference('dark')}
        aria-label={dict.theme.switchToDark}
        aria-pressed={isDark}
        title={dict.theme.darkMode}
        className={`inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-7 rounded-md transition-colors ${
          isDark
            ? 'bg-[var(--sg-card)] text-blue-300 shadow-xs'
            : 'text-[var(--sg-muted)] hover:text-[var(--sg-ink)]'
        }`}
      >
        <Moon className="w-4 h-4" />
      </button>
    </div>
  );
};
