import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { profiles } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/session-token.ts';
import {
  AccountLinkingError,
  resolveOrCreateFirebaseProfile,
} from '../server/db-helpers.ts';

export interface AuthUserPayload {
  uid: string;
  email?: string;
  name?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUserPayload;
  profileId?: number;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    if (token.startsWith('sg1.')) {
      const localPayload = verifySessionToken(token);
      if (!localPayload) {
        return res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
      }
      const rows = await db
        .select()
        .from(profiles)
        .where(eq(profiles.uid, localPayload.uid))
        .limit(1);
      if (rows.length === 0) {
        return res.status(401).json({ error: 'Unauthorized: Account not found' });
      }
      if (rows[0].passwordHash && !rows[0].emailVerified) {
        return res.status(403).json({
          error: 'Please verify your email address before accessing your account.',
          code: 'EMAIL_NOT_VERIFIED',
        });
      }
      req.user = {
        uid: rows[0].uid,
        email: rows[0].email,
        name: rows[0].fullName,
      };
      req.profileId = rows[0].id;
      return next();
    }

    if (!adminAuth) {
      return res.status(401).json({ error: 'Unauthorized: Firebase Sign-In is not configured' });
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    const profile = await resolveOrCreateFirebaseProfile({
      firebaseUid: decodedToken.uid,
      email: decodedToken.email || '',
      fullName: decodedToken.name || '',
      emailVerified: decodedToken.email_verified === true,
      signInProvider: decodedToken.firebase?.sign_in_provider,
    });

    req.user = {
      uid: profile.uid,
      email: profile.email,
      name: profile.fullName,
    };
    req.profileId = profile.id;
    next();
  } catch (error) {
    if (error instanceof AccountLinkingError) {
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    console.error('Authentication error:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }
};
