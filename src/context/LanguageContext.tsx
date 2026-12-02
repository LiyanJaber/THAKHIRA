import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  getDictionary,
  LANG_STORAGE_KEY,
  normalizeLanguage,
  t as translateKey,
  type AppLanguage,
} from '../i18n';
import type { TranslationDict } from '../i18n/en';
import type { WorkspaceData } from '../types/spendguard';

function readStoredLanguage(): AppLanguage {
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (raw === 'ar' || raw === 'en') return raw;
  } catch {
    // ignore storage access issues
  }
  return 'en';
}

function writeStoredLanguage(lang: AppLanguage) {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore storage access issues
  }
}

interface LanguageContextValue {
  language: AppLanguage;
  isRtl: boolean;
  dict: TranslationDict;
  t: (path: string, vars?: Record<string, string | number>) => string;
  setLanguage: (nextLang: AppLanguage) => Promise<void>;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, workspace, setWorkspace, apiFetch } = useAuth();
  const [language, setLangState] = useState<AppLanguage>(() => readStoredLanguage());
  const requestSeqRef = useRef(0);

  // Sync from user's saved profile language when workspace loads
  const serverLanguage = workspace?.profile?.language;
  useEffect(() => {
    if (serverLanguage !== undefined) {
      const normalized = normalizeLanguage(serverLanguage);
      setLangState(normalized);
      writeStoredLanguage(normalized);
    }
  }, [serverLanguage]);

  const isRtl = language === 'ar';

  // Apply lang, dir, and document title immediately on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    root.dir = isRtl ? 'rtl' : 'ltr';
    document.title = isRtl
      ? 'ذخيرة · THAKHIRA — إدارة مالية شخصية ذكية'
      : 'THAKHIRA (ذخيرة) — Personal Finance & Smart Money Management';
  }, [language, isRtl]);

  const setLanguage = useCallback(
    async (nextLang: AppLanguage) => {
      const normalized = normalizeLanguage(nextLang);
      const seq = ++requestSeqRef.current;
      setLangState(normalized);
      writeStoredLanguage(normalized);

      if (workspace) {
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                profile: {
                  ...prev.profile,
                  language: normalized,
                },
              }
            : prev
        );
      }

      if (user) {
        try {
          const updated = await apiFetch<WorkspaceData>('/api/settings', {
            method: 'PATCH',
            body: JSON.stringify({ language: normalized }),
          });
          if (requestSeqRef.current === seq) {
            setWorkspace(updated);
          }
        } catch {
          // Keep responsive client state if offline/non-blocking
        }
      }
    },
    [apiFetch, setWorkspace, user, workspace]
  );

  const t = useCallback(
    (path: string, vars?: Record<string, string | number>) => translateKey(language, path, vars),
    [language]
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        isRtl,
        dict: getDictionary(language),
        t,
        setLanguage,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
