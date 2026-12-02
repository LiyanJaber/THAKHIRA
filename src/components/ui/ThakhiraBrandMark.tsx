import React, { useId } from 'react';
import { useLanguage } from '../../context/LanguageContext';

interface ThakhiraBrandMarkProps {
  variant?: 'hero' | 'header';
}

const ThakhiraEmblem: React.FC<{ sizeClass: string }> = ({ sizeClass }) => {
  const uid = useId().replace(/:/g, '');
  const shieldGrad = `thk-shield-${uid}`;
  const facetGrad = `thk-facet-${uid}`;
  const cyanGrad = `thk-cyan-${uid}`;

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={sizeClass}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={shieldGrad} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E3A8A" />
          <stop offset="55%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id={facetGrad} x1="12" y1="10" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id={cyanGrad} x1="15" y1="14" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="100%" stopColor="#20BBD6" />
        </linearGradient>
      </defs>

      {/* Outer architectural shield frame */}
      <path
        d="M24 3.5L40.5 9.8V22.6C40.5 32.9 33.4 40.8 24 44.5C14.6 40.8 7.5 32.9 7.5 22.6V9.8L24 3.5Z"
        fill={`url(#${shieldGrad})`}
        stroke="rgba(148, 163, 184, 0.32)"
        strokeWidth="1.2"
      />

      {/* Inner faceted vault geometry */}
      <path
        d="M24 8.2L36 12.9V22.3C36 29.9 30.8 35.8 24 38.8C17.2 35.8 12 29.9 12 22.3V12.9L24 8.2Z"
        fill={`url(#${facetGrad})`}
        fillOpacity="0.28"
        stroke="rgba(147, 197, 253, 0.35)"
        strokeWidth="1"
      />

      {/* Precision ledger / T-monogram chevrons */}
      <path
        d="M16 17.5H32M24 17.5V31.5"
        stroke={`url(#${cyanGrad})`}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M17.5 23.5L24 27.2L30.5 23.5"
        stroke="#E0F2FE"
        strokeOpacity="0.9"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const ThakhiraBrandMark: React.FC<ThakhiraBrandMarkProps> = ({ variant = 'hero' }) => {
  const { dict } = useLanguage();

  if (variant === 'header') {
    return (
      <div className="inline-flex items-center gap-3 select-none whitespace-nowrap shrink-0">
        <ThakhiraEmblem sizeClass="w-8 h-8 shrink-0 drop-shadow-[0_2px_8px_rgba(37,99,235,0.28)]" />
        <div className="inline-flex items-center gap-2.5 leading-none">
          <span
            dir="ltr"
            lang="en"
            className="text-[17px] font-bold tracking-[0.11em] text-[#0F1B33] dark:text-white"
          >
            {dict.brand.en}
          </span>
          <span
            className="h-4 w-px bg-[#94A3B8]/50 dark:bg-white/20 shrink-0"
            aria-hidden="true"
          />
          <span
            dir="rtl"
            lang="ar"
            style={{
              fontFamily: '"IBM Plex Sans Arabic", sans-serif',
              letterSpacing: 0,
              fontFeatureSettings: '"liga" 1, "calt" 1',
            }}
            className="text-[17px] font-semibold text-[#1D4ED8] dark:text-[#67E8F9] leading-normal"
          >
            {dict.brand.ar}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-4 sm:gap-5 select-none">
      <div className="relative shrink-0">
        <div
          className="absolute -inset-2 rounded-2xl bg-gradient-to-br from-[#2563EB]/25 via-[#20BBD6]/15 to-[#6D28D9]/20 blur-md dark:from-[#3B82F6]/30 dark:via-[#20BBD6]/20 dark:to-[#7C3AED]/25"
          aria-hidden="true"
        />
        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/80 dark:bg-[#0D1A33]/90 border border-[#CBD5E1]/80 dark:border-white/15 shadow-[0_12px_32px_-8px_rgba(29,78,216,0.22)] dark:shadow-[0_12px_32px_-8px_rgba(32,187,214,0.28)] flex items-center justify-center backdrop-blur-md">
          <ThakhiraEmblem sizeClass="w-10 h-10 sm:w-11 sm:h-11" />
        </div>
      </div>

      <div className="flex flex-col items-start min-w-0">
        <span
          dir="ltr"
          lang="en"
          className="text-2xl sm:text-[32px] font-bold tracking-[0.14em] leading-none text-[#0F1B33] dark:text-white"
        >
          {dict.brand.en}
        </span>

        <div className="mt-2.5 flex items-center gap-3 w-full">
          <span
            className="h-[2px] w-8 rounded-full bg-gradient-to-r from-[#2563EB] via-[#20BBD6] to-[#6D28D9] dark:from-[#60A5FA] dark:via-[#22D3EE] dark:to-[#A78BFA] shrink-0"
            aria-hidden="true"
          />
          <span
            dir="rtl"
            lang="ar"
            style={{
              fontFamily: '"IBM Plex Sans Arabic", sans-serif',
              letterSpacing: 0,
              fontFeatureSettings: '"liga" 1, "calt" 1',
            }}
            className="text-xl sm:text-2xl font-semibold leading-[1.35] text-[#1E3A8A] dark:text-[#67E8F9]"
          >
            {dict.brand.ar}
          </span>
          <span
            className="h-px flex-1 min-w-[24px] bg-gradient-to-r from-[#94A3B8]/45 to-transparent dark:from-white/20 dark:to-transparent"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
};
