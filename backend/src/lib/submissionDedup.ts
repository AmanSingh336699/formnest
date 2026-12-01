import crypto from 'node:crypto';
import type { CookieOptions } from 'express';
import { env, isProd } from '../config/env';

export const VISITOR_COOKIE_NAME = 'fn_vid';
export const DEDUP_CACHE_TTL_SEC = 30 * 24 * 60 * 60; // 30 days

function computeHmac(payload: string): string {
  return crypto.createHmac('sha256', env.JWT_SECRET).update(payload).digest('hex');
}

export function createVisitorCookie(): { visitorId: string; signedValue: string } {
  const visitorId = crypto.randomUUID();
  const sig = computeHmac(`vid:${visitorId}`);
  return {
    visitorId,
    signedValue: `${visitorId}.${sig}`,
  };
}

export function verifySignedVisitorCookie(rawCookie: string | undefined): string | null {
  if (!rawCookie || typeof rawCookie !== 'string') return null;
  const dotIdx = rawCookie.lastIndexOf('.');
  if (dotIdx <= 0) return null;

  const visitorId = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  if (!visitorId || !sig || visitorId.length > 64) return null;

  const expected = computeHmac(`vid:${visitorId}`);
  if (sig.length !== expected.length) return null;

  try {
    const valid = crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
    return valid ? visitorId : null;
  } catch {
    return null;
  }
}

export function getVisitorCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/v1/public',
    maxAge: 365 * 24 * 60 * 60 * 1000, // 1 year
  };
}

export function normalizeIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const cleaned = ip.replace(/^::ffff:/, '').trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function normalizeEmailForDedup(email: string): string {
  return email.trim().toLowerCase();
}

export function hmacDedupKey(namespace: 'user' | 'visitor' | 'email' | 'ip', value: string): string {
  const digest = computeHmac(`dedup:${namespace}:${value}`);
  return `${namespace}:${digest}`;
}

export function dedupCacheKey(formId: string, dedupKey: string): string {
  return `sub:dedup:${formId}:${dedupKey}`;
}

export function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; cause?: { code?: unknown } };
  return record.code === '23505' || record.cause?.code === '23505';
}
