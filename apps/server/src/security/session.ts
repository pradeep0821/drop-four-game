import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { EnvConfig } from '../config/env.js';

export const SESSION_COOKIE_NAME = 'arcade_sid';
export const CSRF_COOKIE_NAME = 'arcade_csrf';

export interface SessionSigningConfig {
  currentKid: string;
  currentSecret: string;
  previousKid?: string;
  previousSecret?: string;
}

export function buildSigningConfig(env: EnvConfig): SessionSigningConfig {
  return {
    currentKid: env.SESSION_SECRET_KID,
    currentSecret: env.SESSION_SECRET_CURRENT ?? randomBytes(32).toString('hex'),
    previousKid: env.SESSION_SECRET_PREVIOUS_KID,
    previousSecret: env.SESSION_SECRET_PREVIOUS,
  };
}

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function generateRecoveryToken(): string {
  return `R-${randomBytes(16).toString('hex').toUpperCase()}`;
}

export function generateCsrfToken(): string {
  return randomBytes(24).toString('base64url');
}

export function signSessionToken(sessionId: string, config: SessionSigningConfig): string {
  const payload = `${config.currentKid}.${sessionId}`;
  const sig = createHmac('sha256', config.currentSecret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string,
  config: SessionSigningConfig,
): { sessionId: string; kid: string } | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [kid, sessionId, providedSig] = parts;
  if (!kid || !sessionId || !providedSig) return null;

  let secret: string | undefined;
  if (kid === config.currentKid) {
    secret = config.currentSecret;
  } else if (
    config.previousSecret &&
    (!config.previousKid || kid === config.previousKid)
  ) {
    secret = config.previousSecret;
  }
  if (!secret) return null;

  const expectedSig = createHmac('sha256', secret)
    .update(`${kid}.${sessionId}`)
    .digest('base64url');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }
  return { sessionId, kid };
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

export function serializeCookie(
  name: string,
  value: string,
  opts: {
    httpOnly?: boolean;
    secure?: boolean;
    maxAgeSec?: number;
  } = {},
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'SameSite=Lax'];
  if (opts.httpOnly) parts.push('HttpOnly');
  if (opts.secure) parts.push('Secure');
  if (typeof opts.maxAgeSec === 'number') parts.push(`Max-Age=${Math.max(0, Math.trunc(opts.maxAgeSec))}`);
  return parts.join('; ');
}

export function isAllowedOrigin(
  originHeader: string | undefined,
  fetchSiteHeader: string | undefined,
  corsOrigin: string,
): boolean {
  if (fetchSiteHeader && fetchSiteHeader === 'cross-site') {
    return false;
  }
  if (!originHeader) {
    // Non-browser API/test clients or same-origin requests without Origin header
    return !fetchSiteHeader || fetchSiteHeader === 'same-origin' || fetchSiteHeader === 'same-site' || fetchSiteHeader === 'none';
  }
  if (corsOrigin === '*') {
    return true;
  }
  const allowed = corsOrigin
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return allowed.includes(originHeader);
}
