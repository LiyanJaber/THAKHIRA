import React from 'react';
import { Globe } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const LanguageSwitcher: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { language, setLanguage, dict } = useLanguage();
  const isEn = language === 'en';
  const isAr = language === 'ar';

  return (
    <div
      className={`inline-flex items-center p-0.5 rounded-lg border border-[var(--sg-border)] bg-[var(--sg-subtle)] shrink-0 ${className}`}
      role="group"
      aria-label={dict.language.groupLabel}
    >
      <Globe className="w-3.5 h-3.5 text-[var(--sg-muted)] ms-1.5 me-1 hidden sm:block shrink-0" />
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-label={dict.language.switchToEnglish}
        aria-pressed={isEn}
        className={`inline-flex items-center justify-center px-2 sm:px-2.5 h-7 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
          isEn
            ? 'bg-[var(--sg-card)] text-[var(--sg-ink)] shadow-xs'
            : 'text-[var(--sg-muted)] hover:text-[var(--sg-ink)]'
        }`}
      >
        English
      </button>
      <button
        type="button"
        onClick={() => setLanguage('ar')}
        aria-label={dict.language.switchToArabic}
        aria-pressed={isAr}
        className={`inline-flex items-center justify-center px-2 sm:px-2.5 h-7 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
          isAr
            ? 'bg-[var(--sg-card)] text-[var(--sg-ink)] shadow-xs'
            : 'text-[var(--sg-muted)] hover:text-[var(--sg-ink)]'
        }`}
      >
        العربية
      </button>
    </div>
  );
};
