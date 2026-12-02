import crypto from 'crypto';

declare global {
  var _spendguardSessionSecret: Buffer | undefined;
}

function getSigningSecret(): Buffer {
  const envSecret = process.env.SESSION_SIGNING_KEY;
  if (envSecret && envSecret.trim().length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  if (!globalThis._spendguardSessionSecret) {
    globalThis._spendguardSessionSecret = crypto.randomBytes(32);
  }
  return globalThis._spendguardSessionSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = crypto.scryptSync(password, salt, 64);
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    return false;
  }
}

export interface LocalSessionPayload {
  uid: string;
  email: string;
  name: string;
  iat: number;
  exp: number;
}

export function signSessionToken(input: { uid: string; email: string; name: string }): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: LocalSessionPayload = {
    uid: input.uid,
    email: input.email,
    name: input.name,
    iat: nowSec,
    exp: nowSec + 60 * 60 * 24 * 7, // 7 days
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `sg1.${payloadB64}.${sigB64}`;
}

export function verifySessionToken(token: string): LocalSessionPayload | null {
  if (!token.startsWith('sg1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payloadB64)
      .digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as LocalSessionPayload;

    const nowSec = Math.floor(Date.now() / 1000);
    if (!decoded.uid || !decoded.exp || decoded.exp <= nowSec) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
