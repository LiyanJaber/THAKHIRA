import crypto from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { authEmailTokens, profiles } from '../db/schema.ts';
import { hashPassword, signSessionToken, verifyPassword } from '../lib/session-token.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { validatePasswordServer } from '../shared/passwordPolicy.ts';
import { getOrCreateProfile } from './db-helpers.ts';
import {
  getResendConfigStatus,
  sendPasswordResetConfirmationEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
  type EmailLanguage,
} from './email-service.ts';

export const authRouter = Router();

type TokenPurpose = 'email_verification' | 'password_reset';

const VERIFICATION_TTL_MS = 30 * 60 * 1000; // 30 minutes
const RESET_TTL_MS = 20 * 60 * 1000; // 20 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_CODE_ATTEMPTS = 5;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hashCodeForPurpose(purpose: TokenPurpose, email: string, code: string): string {
  return sha256Hex(`${purpose}:${email.toLowerCase()}:${code.trim()}`);
}

function getAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  return `${proto}://${host}`;
}

async function issueAuthEmailToken(params: {
  userId: number;
  email: string;
  purpose: TokenPurpose;
  ttlMs: number;
}): Promise<{ rawToken: string; rawCode: string }> {
  const normalizedEmail = params.email.toLowerCase();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const rawCode = String(crypto.randomInt(100000, 1000000));
  const tokenHash = sha256Hex(`${params.purpose}:${rawToken}`);
  const codeHash = hashCodeForPurpose(params.purpose, normalizedEmail, rawCode);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + params.ttlMs);

  await db.transaction(async (tx) => {
    await tx
      .update(authEmailTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(authEmailTokens.userId, params.userId),
          eq(authEmailTokens.purpose, params.purpose),
          isNull(authEmailTokens.usedAt)
        )
      );

    await tx.insert(authEmailTokens).values({
      userId: params.userId,
      purpose: params.purpose,
      email: normalizedEmail,
      tokenHash,
      codeHash,
      expiresAt,
      attempts: 0,
    });
  });

  return { rawToken, rawCode };
}

async function getCooldownRemainingSeconds(
  userId: number,
  purpose: TokenPurpose
): Promise<number> {
  const recent = await db
    .select({ createdAt: authEmailTokens.createdAt })
    .from(authEmailTokens)
    .where(and(eq(authEmailTokens.userId, userId), eq(authEmailTokens.purpose, purpose)))
    .orderBy(desc(authEmailTokens.createdAt))
    .limit(1);

  if (recent.length === 0) return 0;
  const elapsed = Date.now() - recent[0].createdAt.getTime();
  if (elapsed >= RESEND_COOLDOWN_MS) return 0;
  return Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
}

async function findActiveToken(params: {
  purpose: TokenPurpose;
  token?: string;
  email?: string;
  code?: string;
}): Promise<{ row: typeof authEmailTokens.$inferSelect | null; reason?: 'locked' | 'invalid' }> {
  const now = new Date();

  if (params.token && params.token.trim()) {
    const tokenHash = sha256Hex(`${params.purpose}:${params.token.trim()}`);
    const rows = await db
      .select()
      .from(authEmailTokens)
      .where(
        and(
          eq(authEmailTokens.purpose, params.purpose),
          eq(authEmailTokens.tokenHash, tokenHash),
          isNull(authEmailTokens.usedAt),
          gt(authEmailTokens.expiresAt, now)
        )
      )
      .limit(1);

    return { row: rows[0] ?? null, reason: rows[0] ? undefined : 'invalid' };
  }

  if (params.email && params.code) {
    const normalizedEmail = params.email.trim().toLowerCase();
    const activeForEmail = await db
      .select()
      .from(authEmailTokens)
      .where(
        and(
          eq(authEmailTokens.purpose, params.purpose),
          eq(authEmailTokens.email, normalizedEmail),
          isNull(authEmailTokens.usedAt),
          gt(authEmailTokens.expiresAt, now)
        )
      )
      .orderBy(desc(authEmailTokens.createdAt))
      .limit(1);

    if (activeForEmail.length === 0) {
      return { row: null, reason: 'invalid' };
    }

    const candidate = activeForEmail[0];
    if (candidate.attempts >= MAX_CODE_ATTEMPTS) {
      await db
        .update(authEmailTokens)
        .set({ usedAt: now })
        .where(eq(authEmailTokens.id, candidate.id));
      return { row: null, reason: 'locked' };
    }

    const expectedHash = hashCodeForPurpose(params.purpose, normalizedEmail, params.code);
    if (candidate.codeHash !== expectedHash) {
      const nextAttempts = candidate.attempts + 1;
      await db
        .update(authEmailTokens)
        .set({
          attempts: nextAttempts,
          usedAt: nextAttempts >= MAX_CODE_ATTEMPTS ? now : null,
        })
        .where(eq(authEmailTokens.id, candidate.id));

      return {
        row: null,
        reason: nextAttempts >= MAX_CODE_ATTEMPTS ? 'locked' : 'invalid',
      };
    }

    return { row: candidate };
  }

  return { row: null, reason: 'invalid' };
}

const authRateBuckets = new Map<string, number[]>();
function authRateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    if (authRateBuckets.size > 500) {
      for (const [bucketKey, timestamps] of authRateBuckets.entries()) {
        if (timestamps.every((t) => now - t >= windowMs)) {
          authRateBuckets.delete(bucketKey);
        }
      }
    }
    const hits = (authRateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= maxRequests) {
      return res.status(429).json({
        error: 'Too many authentication attempts. Please wait a minute and try again.',
      });
    }
    hits.push(now);
    authRateBuckets.set(key, hits);
    next();
  };
}

const strongPasswordSchema = z.string().superRefine((val, ctx) => {
  const check = validatePasswordServer(val);
  if (!check.valid) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        check.error ||
        'Password must be at least 8 characters and include an uppercase English letter (A–Z), a lowercase English letter (a–z), and a number (0–9).',
    });
  }
});

const registerSchema = z.object({
  fullName: z.string().trim().min(1, 'Please enter your full name.').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(200),
  password: strongPasswordSchema,
  language: z.enum(['en', 'ar']).optional(),
});

authRouter.post('/register', authRateLimit(15, 60000), async (req: Request, res: Response) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid registration details.';
      return res.status(400).json({ error: firstIssue });
    }

    const email = parsed.data.email.toLowerCase();
    const fullName = parsed.data.fullName;
    const passwordHash = hashPassword(parsed.data.password);
    const preferredLanguage: EmailLanguage = parsed.data.language === 'ar' ? 'ar' : 'en';

    const existing = await db
      .select()
      .from(profiles)
      .where(sql`lower(trim(${profiles.email})) = ${email}`)
      .limit(1);

    if (existing.length > 0) {
      if (!existing[0].passwordHash) {
        return res.status(409).json({
          error:
            'An account with this email already uses Google Sign-In. Please click Continue with Google.',
        });
      }
      if (!existing[0].emailVerified) {
        return res.status(409).json({
          error:
            'An unverified account with this email already exists. Please verify your email or request a new verification email.',
          code: 'EMAIL_NOT_VERIFIED',
          email,
        });
      }
      return res.status(409).json({
        error: 'An account with this email already exists. Switch to Sign In.',
      });
    }

    const uid = `local:${crypto.randomUUID()}`;
    const profile = await getOrCreateProfile(uid, email, fullName, {
      passwordHash,
      language: preferredLanguage,
      emailVerified: false,
      emailVerifiedAt: null,
    });

    const { rawToken, rawCode } = await issueAuthEmailToken({
      userId: profile.id,
      email,
      purpose: 'email_verification',
      ttlMs: VERIFICATION_TTL_MS,
    });

    const verifyUrl = `${getAppBaseUrl(req)}/?mode=verifyEmail&token=${encodeURIComponent(rawToken)}`;
    const emailResult = await sendVerificationEmail({
      to: email,
      fullName,
      verifyUrl,
      code: rawCode,
      language: preferredLanguage,
    });

    res.status(201).json({
      verificationRequired: true,
      email,
      emailSent: emailResult.ok,
      deliveryError: emailResult.ok ? undefined : emailResult.error,
    });
  } catch (error) {
    console.error('POST /api/auth/register failed:', error);
    res.status(500).json({ error: 'Unable to create account right now. Please try again.' });
  }
});

const resendVerificationSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(200),
  language: z.enum(['en', 'ar']).optional(),
});

authRouter.post(
  '/resend-verification',
  authRateLimit(8, 60000),
  async (req: Request, res: Response) => {
    try {
      const parsed = resendVerificationSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: parsed.error.issues[0]?.message || 'Please enter a valid email address.' });
      }

      const email = parsed.data.email.toLowerCase();
      const rows = await db
        .select()
        .from(profiles)
        .where(sql`lower(trim(${profiles.email})) = ${email}`)
        .limit(1);

      if (rows.length === 0) {
        return res.status(404).json({ error: 'No account found for this email address.' });
      }

      const profile = rows[0];
      if (!profile.passwordHash) {
        return res.status(400).json({
          error: 'This account uses Google Sign-In. Please click Continue with Google.',
        });
      }
      if (profile.emailVerified) {
        return res.status(400).json({
          error: 'This email address is already verified. You can sign in.',
        });
      }

      const waitSeconds = await getCooldownRemainingSeconds(profile.id, 'email_verification');
      if (waitSeconds > 0) {
        return res.status(429).json({
          error: `Please wait ${waitSeconds} seconds before requesting another verification email.`,
          retryAfterSeconds: waitSeconds,
        });
      }

      const lang: EmailLanguage =
        parsed.data.language === 'ar' || profile.language === 'ar' ? 'ar' : 'en';

      const { rawToken, rawCode } = await issueAuthEmailToken({
        userId: profile.id,
        email,
        purpose: 'email_verification',
        ttlMs: VERIFICATION_TTL_MS,
      });

      const verifyUrl = `${getAppBaseUrl(req)}/?mode=verifyEmail&token=${encodeURIComponent(rawToken)}`;
      const emailResult = await sendVerificationEmail({
        to: email,
        fullName: profile.fullName,
        verifyUrl,
        code: rawCode,
        language: lang,
      });

      if (!emailResult.ok) {
        return res.status(502).json({
          emailSent: false,
          error: emailResult.error || 'Failed to send verification email.',
        });
      }

      res.json({
        ok: true,
        emailSent: true,
        email,
      });
    } catch (error) {
      console.error('POST /api/auth/resend-verification failed:', error);
      res.status(500).json({ error: 'Unable to send verification email right now.' });
    }
  }
);

const verifyEmailSchema = z
  .object({
    token: z.string().trim().min(10).max(300).optional(),
    email: z.string().trim().email().max(200).optional(),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Please enter the 6-digit verification code.')
      .optional(),
  })
  .refine((data) => Boolean(data.token || (data.email && data.code)), {
    message: 'Please provide a verification link token or your email and 6-digit code.',
  });

authRouter.post('/verify-email', authRateLimit(15, 60000), async (req: Request, res: Response) => {
  try {
    const parsed = verifyEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Invalid verification input.' });
    }

    const found = await findActiveToken({
      purpose: 'email_verification',
      token: parsed.data.token,
      email: parsed.data.email,
      code: parsed.data.code,
    });

    if (!found.row) {
      return res.status(400).json({
        error:
          found.reason === 'locked'
            ? 'Too many incorrect codes. Please request a new verification email.'
            : 'This verification code or link is invalid or has expired.',
      });
    }

    const now = new Date();
    const verifiedProfile = await db.transaction(async (tx) => {
      const consumed = await tx
        .update(authEmailTokens)
        .set({ usedAt: now })
        .where(and(eq(authEmailTokens.id, found.row!.id), isNull(authEmailTokens.usedAt)))
        .returning();

      if (consumed.length === 0) {
        return null;
      }

      const [updated] = await tx
        .update(profiles)
        .set({
          emailVerified: true,
          emailVerifiedAt: now,
          updatedAt: now,
        })
        .where(eq(profiles.id, found.row!.userId))
        .returning();

      return updated ?? null;
    });

    if (!verifiedProfile) {
      return res.status(400).json({
        error: 'This verification code or link has already been used.',
      });
    }

    const sessionToken = signSessionToken({
      uid: verifiedProfile.uid,
      email: verifiedProfile.email,
      name: verifiedProfile.fullName,
    });

    res.json({
      ok: true,
      token: sessionToken,
      user: {
        uid: verifiedProfile.uid,
        email: verifiedProfile.email,
        displayName: verifiedProfile.fullName,
      },
    });
  } catch (error) {
    console.error('POST /api/auth/verify-email failed:', error);
    res.status(500).json({ error: 'Unable to verify email right now. Please try again.' });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(200),
  password: z.string().min(1, 'Please enter your password.').max(128),
});

authRouter.post('/login', authRateLimit(20, 60000), async (req: Request, res: Response) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid login details.';
      return res.status(400).json({ error: firstIssue });
    }

    const email = parsed.data.email.toLowerCase();
    const rows = await db
      .select()
      .from(profiles)
      .where(sql`lower(trim(${profiles.email})) = ${email}`)
      .limit(1);

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }

    const profile = rows[0];
    if (!profile.passwordHash) {
      return res.status(400).json({
        error: 'This account uses Google Sign-In. Please click Continue with Google.',
      });
    }

    if (!verifyPassword(parsed.data.password, profile.passwordHash)) {
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }

    if (!profile.emailVerified) {
      return res.status(403).json({
        error: 'Please verify your email address before signing in.',
        code: 'EMAIL_NOT_VERIFIED',
        email: profile.email,
      });
    }

    const token = signSessionToken({
      uid: profile.uid,
      email: profile.email,
      name: profile.fullName,
    });

    res.json({
      token,
      user: {
        uid: profile.uid,
        email: profile.email,
        displayName: profile.fullName,
      },
    });
  } catch (error) {
    console.error('POST /api/auth/login failed:', error);
    res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(200),
  language: z.enum(['en', 'ar']).optional(),
});

authRouter.post(
  '/forgot-password',
  authRateLimit(8, 60000),
  async (req: Request, res: Response) => {
    try {
      const parsed = forgotPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: parsed.error.issues[0]?.message || 'Please enter a valid email address.' });
      }

      const configStatus = getResendConfigStatus();
      if (!configStatus.configured) {
        return res.status(503).json({
          emailSent: false,
          error: `Email delivery is not configured on the server (missing: ${configStatus.missing.join(', ')}).`,
        });
      }

      const email = parsed.data.email.toLowerCase();
      const rows = await db
        .select()
        .from(profiles)
        .where(sql`lower(trim(${profiles.email})) = ${email}`)
        .limit(1);

      if (rows.length === 0) {
        // Return neutral success when Resend is configured so account existence is not disclosed
        return res.json({ ok: true, emailSent: true, email });
      }

      const profile = rows[0];
      if (!profile.passwordHash) {
        return res.status(400).json({
          error: 'This account uses Google Sign-In. Please click Continue with Google.',
        });
      }

      const waitSeconds = await getCooldownRemainingSeconds(profile.id, 'password_reset');
      if (waitSeconds > 0) {
        return res.status(429).json({
          error: `Please wait ${waitSeconds} seconds before requesting another password reset email.`,
          retryAfterSeconds: waitSeconds,
        });
      }

      const lang: EmailLanguage =
        parsed.data.language === 'ar' || profile.language === 'ar' ? 'ar' : 'en';

      const { rawToken, rawCode } = await issueAuthEmailToken({
        userId: profile.id,
        email,
        purpose: 'password_reset',
        ttlMs: RESET_TTL_MS,
      });

      const resetUrl = `${getAppBaseUrl(req)}/?mode=resetPassword&token=${encodeURIComponent(rawToken)}`;
      const emailResult = await sendPasswordResetEmail({
        to: email,
        fullName: profile.fullName,
        resetUrl,
        code: rawCode,
        language: lang,
      });

      if (!emailResult.ok) {
        return res.status(502).json({
          emailSent: false,
          error: emailResult.error || 'Failed to send password reset email.',
        });
      }

      res.json({ ok: true, emailSent: true, email });
    } catch (error) {
      console.error('POST /api/auth/forgot-password failed:', error);
      res.status(500).json({ error: 'Unable to process password reset request right now.' });
    }
  }
);

const verifyResetTokenSchema = z.object({
  token: z.string().trim().min(10).max(300),
});

authRouter.post(
  '/verify-reset-token',
  authRateLimit(15, 60000),
  async (req: Request, res: Response) => {
    try {
      const parsed = verifyResetTokenSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
      }

      const found = await findActiveToken({
        purpose: 'password_reset',
        token: parsed.data.token,
      });

      if (!found.row) {
        return res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
      }

      res.json({ ok: true, email: found.row.email });
    } catch (error) {
      console.error('POST /api/auth/verify-reset-token failed:', error);
      res.status(500).json({ error: 'Unable to validate reset link right now.' });
    }
  }
);

const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(10).max(300).optional(),
    email: z.string().trim().email().max(200).optional(),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Please enter the 6-digit recovery code.')
      .optional(),
    newPassword: strongPasswordSchema,
    language: z.enum(['en', 'ar']).optional(),
  })
  .refine((data) => Boolean(data.token || (data.email && data.code)), {
    message: 'Please provide a password reset link token or your email and 6-digit recovery code.',
  });

authRouter.post('/reset-password', authRateLimit(12, 60000), async (req: Request, res: Response) => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Invalid password reset request.' });
    }

    const found = await findActiveToken({
      purpose: 'password_reset',
      token: parsed.data.token,
      email: parsed.data.email,
      code: parsed.data.code,
    });

    if (!found.row) {
      return res.status(400).json({
        error:
          found.reason === 'locked'
            ? 'Too many incorrect recovery codes. Please request a new password reset email.'
            : 'This password reset code or link is invalid or has expired.',
      });
    }

    const now = new Date();
    const newHash = hashPassword(parsed.data.newPassword);

    const updatedProfile = await db.transaction(async (tx) => {
      const consumed = await tx
        .update(authEmailTokens)
        .set({ usedAt: now })
        .where(and(eq(authEmailTokens.id, found.row!.id), isNull(authEmailTokens.usedAt)))
        .returning();

      if (consumed.length === 0) {
        return null;
      }

      const [existingProfile] = await tx
        .select({ emailVerifiedAt: profiles.emailVerifiedAt })
        .from(profiles)
        .where(eq(profiles.id, found.row!.userId))
        .limit(1);

      const [updated] = await tx
        .update(profiles)
        .set({
          passwordHash: newHash,
          emailVerified: true,
          emailVerifiedAt: existingProfile?.emailVerifiedAt ?? now,
          updatedAt: now,
        })
        .where(eq(profiles.id, found.row!.userId))
        .returning();

      return updated ?? null;
    });

    if (!updatedProfile) {
      return res.status(400).json({
        error: 'This password reset code or link has already been used.',
      });
    }

    const lang: EmailLanguage =
      parsed.data.language === 'ar' || updatedProfile.language === 'ar' ? 'ar' : 'en';

    const confirmResult = await sendPasswordResetConfirmationEmail({
      to: updatedProfile.email,
      fullName: updatedProfile.fullName,
      language: lang,
    });

    res.json({
      ok: true,
      confirmationEmailSent: confirmResult.ok,
      confirmationError: confirmResult.ok ? undefined : confirmResult.error,
    });
  } catch (error) {
    console.error('POST /api/auth/reset-password failed:', error);
    res.status(500).json({ error: 'Unable to reset password right now. Please try again.' });
  }
});

const changePasswordSchema = z.object({
  newPassword: strongPasswordSchema,
});

authRouter.post(
  '/change-password',
  authRateLimit(10, 60000),
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: parsed.error.issues[0]?.message || 'Invalid password.' });
      }

      const newHash = hashPassword(parsed.data.newPassword);
      await db
        .update(profiles)
        .set({ passwordHash: newHash, updatedAt: new Date() })
        .where(eq(profiles.id, req.profileId!));

      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/auth/change-password failed:', error);
      res.status(500).json({ error: 'Failed to update password.' });
    }
  }
);
