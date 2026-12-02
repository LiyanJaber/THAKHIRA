import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  confirmPasswordReset,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { validatePasswordServer } from '../shared/passwordPolicy';
import type { WorkspaceData } from '../types/spendguard';

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  provider: 'google' | 'password';
}

export class AuthActionError extends Error {
  code?: string;
  email?: string;
  retryAfterSeconds?: number;

  constructor(
    message: string,
    opts?: { code?: string; email?: string; retryAfterSeconds?: number }
  ) {
    super(message);
    this.name = 'AuthActionError';
    this.code = opts?.code;
    this.email = opts?.email;
    this.retryAfterSeconds = opts?.retryAfterSeconds;
  }
}

export interface RegisterResult {
  verificationRequired: boolean;
  email: string;
  emailSent: boolean;
  deliveryError?: string;
}

export interface ResetConfirmResult {
  ok: boolean;
  confirmationEmailSent: boolean;
  confirmationError?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  workspace: WorkspaceData | null;
  workspaceLoading: boolean;
  workspaceError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    fullName: string,
    email: string,
    password: string,
    language?: 'en' | 'ar'
  ) => Promise<RegisterResult>;
  resendVerificationEmail: (email: string, language?: 'en' | 'ar') => Promise<void>;
  verifyEmail: (params: { token?: string; email?: string; code?: string }) => Promise<void>;
  resetPassword: (email: string, language?: 'en' | 'ar') => Promise<void>;
  verifyResetToken: (token: string) => Promise<string>;
  confirmEmailPasswordReset: (params: {
    token?: string;
    email?: string;
    code?: string;
    newPassword: string;
    language?: 'en' | 'ar';
  }) => Promise<ResetConfirmResult>;
  verifyResetCode: (oobCode: string) => Promise<string>;
  confirmResetPassword: (oobCode: string, newPassword: string) => Promise<void>;
  changeUserPassword: (newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  setWorkspace: React.Dispatch<React.SetStateAction<WorkspaceData | null>>;
  apiFetch: <T = unknown>(path: string, init?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Hold session token strictly in memory (never localStorage or sessionStorage)
  const tokenRef = useRef<string | null>(null);
  const userRef = useRef<AuthUser | null>(null);

  const getActiveToken = useCallback(async () => {
    if (auth?.currentUser) {
      const fbToken = await auth.currentUser.getIdToken();
      tokenRef.current = fbToken;
      return fbToken;
    }
    return tokenRef.current;
  }, []);

  const apiFetch = useCallback(
    async <T = unknown>(path: string, init?: RequestInit): Promise<T> => {
      const token = await getActiveToken();
      if (!token) {
        throw new Error('Authentication required. Please sign in again.');
      }

      const headers = new Headers(init?.headers || {});
      headers.set('Authorization', `Bearer ${token}`);
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      const res = await fetch(path, { ...init, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          tokenRef.current = null;
        }
        throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [getActiveToken]
  );

  const refreshWorkspace = useCallback(async () => {
    const token = await getActiveToken();
    if (!token) {
      setWorkspace(null);
      return;
    }
    setWorkspaceLoading(true);
    setWorkspaceError(null);
    try {
      const data = await apiFetch<WorkspaceData>('/api/workspace');
      setWorkspace(data);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Unable to load workspace.');
    } finally {
      setWorkspaceLoading(false);
    }
  }, [apiFetch, getActiveToken]);

  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        const nextUser: AuthUser = {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          provider: 'google',
        };
        userRef.current = nextUser;
        setUser(nextUser);
        await getActiveToken();
        await refreshWorkspace();
      } else if (userRef.current?.provider !== 'password') {
        tokenRef.current = null;
        userRef.current = null;
        setUser(null);
        setWorkspace(null);
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, [getActiveToken, refreshWorkspace]);

  const signInWithGoogle = async () => {
    if (!auth || !googleAuthProvider) {
      throw new Error('Google Sign-In is unavailable until Firebase is configured.');
    }
    await signInWithPopup(auth, googleAuthProvider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      user?: { uid: string; email: string; displayName: string };
      error?: string;
      code?: string;
      email?: string;
    };
    if (!res.ok || !data.token || !data.user) {
      throw new AuthActionError(data.error || 'Incorrect email or password.', {
        code: data.code,
        email: data.email,
      });
    }

    tokenRef.current = data.token;
    const nextUser: AuthUser = {
      uid: data.user.uid,
      email: data.user.email,
      displayName: data.user.displayName,
      provider: 'password',
    };
    userRef.current = nextUser;
    setUser(nextUser);
    await refreshWorkspace();
  };

  const registerWithEmail = async (
    fullName: string,
    email: string,
    password: string,
    language: 'en' | 'ar' = 'en'
  ): Promise<RegisterResult> => {
    const check = validatePasswordServer(password);
    if (!check.valid) {
      throw new Error(
        check.error ||
          'Password must be at least 8 characters and include an uppercase English letter (A–Z), a lowercase English letter (a–z), and a number (0–9).'
      );
    }

    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, password, language }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      verificationRequired?: boolean;
      email?: string;
      emailSent?: boolean;
      deliveryError?: string;
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      throw new AuthActionError(data.error || 'Unable to create account.', {
        code: data.code,
        email: data.email,
      });
    }

    return {
      verificationRequired: data.verificationRequired ?? true,
      email: data.email || email.trim().toLowerCase(),
      emailSent: Boolean(data.emailSent),
      deliveryError: data.deliveryError,
    };
  };

  const resendVerificationEmail = async (email: string, language: 'en' | 'ar' = 'en') => {
    const res = await fetch('/api/auth/resend-verification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, language }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      retryAfterSeconds?: number;
    };
    if (!res.ok) {
      throw new AuthActionError(data.error || 'Unable to send verification email.', {
        retryAfterSeconds: data.retryAfterSeconds,
      });
    }
  };

  const verifyEmail = useCallback(
    async (params: { token?: string; email?: string; code?: string }) => {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: { uid: string; email: string; displayName: string };
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Unable to verify email.');
      }

      tokenRef.current = data.token;
      const nextUser: AuthUser = {
        uid: data.user.uid,
        email: data.user.email,
        displayName: data.user.displayName,
        provider: 'password',
      };
      userRef.current = nextUser;
      setUser(nextUser);
      await refreshWorkspace();
    },
    [refreshWorkspace]
  );

  const resetPassword = async (email: string, language: 'en' | 'ar' = 'en') => {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, language }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      retryAfterSeconds?: number;
    };
    if (!res.ok) {
      throw new AuthActionError(data.error || 'Unable to send password reset email.', {
        retryAfterSeconds: data.retryAfterSeconds,
      });
    }
  };

  const verifyResetToken = useCallback(async (token: string): Promise<string> => {
    const res = await fetch('/api/auth/verify-reset-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      email?: string;
      error?: string;
    };
    if (!res.ok || !data.email) {
      throw new Error(data.error || 'This password reset link is invalid or has expired.');
    }
    return data.email;
  }, []);

  const confirmEmailPasswordReset = async (params: {
    token?: string;
    email?: string;
    code?: string;
    newPassword: string;
    language?: 'en' | 'ar';
  }): Promise<ResetConfirmResult> => {
    const check = validatePasswordServer(params.newPassword);
    if (!check.valid) {
      throw new Error(
        check.error ||
          'Password must be at least 8 characters and include an uppercase English letter (A–Z), a lowercase English letter (a–z), and a number (0–9).'
      );
    }

    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      confirmationEmailSent?: boolean;
      confirmationError?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Unable to reset password.');
    }

    return {
      ok: true,
      confirmationEmailSent: Boolean(data.confirmationEmailSent),
      confirmationError: data.confirmationError,
    };
  };

  const verifyResetCode = useCallback(async (oobCode: string) => {
    if (!auth) {
      throw new Error('Password reset verification is unavailable right now.');
    }
    return verifyPasswordResetCode(auth, oobCode);
  }, []);

  const confirmResetPassword = async (oobCode: string, newPassword: string) => {
    const check = validatePasswordServer(newPassword);
    if (!check.valid) {
      throw new Error(
        check.error ||
          'Password must be at least 8 characters and include an uppercase English letter (A–Z), a lowercase English letter (a–z), and a number (0–9).'
      );
    }
    if (!auth) {
      throw new Error('Password reset is unavailable right now.');
    }
    await confirmPasswordReset(auth, oobCode, newPassword);
  };

  const changeUserPassword = async (newPassword: string) => {
    const check = validatePasswordServer(newPassword);
    if (!check.valid) {
      throw new Error(
        check.error ||
          'Password must be at least 8 characters and include an uppercase English letter (A–Z), a lowercase English letter (a–z), and a number (0–9).'
      );
    }
    const activeToken = await getActiveToken();
    if (!activeToken) throw new Error('Not signed in.');
    await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
  };

  const logout = async () => {
    tokenRef.current = null;
    userRef.current = null;
    setUser(null);
    setWorkspace(null);
    setWorkspaceError(null);
    if (auth?.currentUser) {
      await signOut(auth);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        workspace,
        workspaceLoading,
        workspaceError,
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
        changeUserPassword,
        logout,
        refreshWorkspace,
        setWorkspace,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
