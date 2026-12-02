import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import type { ThemePreference, WorkspaceData } from '../types/spendguard';

const THEME_STORAGE_KEY = 'thakhira_theme';
const LEGACY_THEME_STORAGE_KEY = 'spendguard_theme';

function isValidTheme(val: unknown): val is ThemePreference {
  return val === 'light' || val === 'dark' || val === 'system';
}

function readStoredThemeHint(): ThemePreference {
  try {
    const raw =
      window.localStorage.getItem(THEME_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    if (isValidTheme(raw)) return raw;
  } catch {
    // ignore storage access issues
  }
  return 'system';
}

function writeStoredThemeHint(pref: ThemePreference) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // ignore storage access issues
  }
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

interface ThemeContextValue {
  themePreference: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  isDark: boolean;
  systemTheme: 'light' | 'dark';
  setThemePreference: (pref: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, workspace, setWorkspace, apiFetch } = useAuth();
  const [themePreference, setThemePrefState] = useState<ThemePreference>(() =>
    readStoredThemeHint()
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => getSystemPrefersDark());
  const requestSeqRef = useRef(0);

  // Listen for OS/device theme changes so System Mode updates in real time
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Sync from server-saved user preference whenever workspace loads
  const serverTheme = workspace?.preferences?.themePreference;
  useEffect(() => {
    if (isValidTheme(serverTheme)) {
      setThemePrefState(serverTheme);
      writeStoredThemeHint(serverTheme);
    }
  }, [serverTheme]);

  const resolvedTheme: 'light' | 'dark' =
    themePreference === 'system'
      ? systemPrefersDark
        ? 'dark'
        : 'light'
      : themePreference;
  const isDark = resolvedTheme === 'dark';

  // Apply .dark class and colorScheme on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = resolvedTheme;
  }, [isDark, resolvedTheme]);

  const setThemePreference = useCallback(
    async (nextPref: ThemePreference) => {
      const seq = ++requestSeqRef.current;
      setThemePrefState(nextPref);
      writeStoredThemeHint(nextPref);

      if (workspace) {
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                preferences: {
                  ...prev.preferences,
                  themePreference: nextPref,
                },
              }
            : prev
        );
      }

      if (user) {
        try {
          const updated = await apiFetch<WorkspaceData>('/api/settings', {
            method: 'PATCH',
            body: JSON.stringify({ themePreference: nextPref }),
          });
          if (requestSeqRef.current === seq) {
            setWorkspace(updated);
          }
        } catch {
          // Non-blocking fallback; local state remains responsive
        }
      }
    },
    [apiFetch, setWorkspace, user, workspace]
  );

  return (
    <ThemeContext.Provider
      value={{
        themePreference,
        resolvedTheme,
        isDark,
        systemTheme: systemPrefersDark ? 'dark' : 'light',
        setThemePreference,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
