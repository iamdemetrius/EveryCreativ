// Pure helpers for passwordless sign-in. No database access here, so they are easy to test.
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const CODE_TTL_MIN = 10;          // an email code works for 10 minutes
export const CODE_MAX_ATTEMPTS = 5;      // wrong guesses allowed per code
export const RESEND_WAIT_SEC = 30;       // gap between two codes for the same email
export const CODES_PER_HOUR = 5;         // codes per email per hour
export const IP_LIMIT_PER_HOUR = 30;     // failed attempts per IP per hour, for each kind
export const SESSION_DAYS = 180;         // how long a device stays signed in
export const MAX_DEVICES = 5;            // signed-in devices per buyer; the oldest is signed out first
export const COOKIE = 'ec_session';

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, so keys are easy to read

export const normEmail = (v) => String(v || '').trim().toLowerCase();
export const isEmail = (v) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(v) && v.length <= 254;

export function makeLicenseKey() {
  const pick = () => Array.from({ length: 4 }, () => KEY_ALPHABET[randomInt(KEY_ALPHABET.length)]).join('');
  return `EC-${pick()}-${pick()}-${pick()}`;
}

// Accepts any case, spaces or missing dashes; returns the canonical key or null.
export function normKey(v) {
  let raw = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.startsWith('EC') && raw.length === 14) raw = raw.slice(2);
  if (raw.length !== 12) return null;
  return `EC-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}

export const makeCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const makeToken = () => randomBytes(32).toString('base64url');

export function hash(value, secret = process.env.AUTH_SECRET || '') {
  return createHash('sha256').update(`${secret}:${value}`).digest('hex');
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function sessionCookie(token, { clear = false } = {}) {
  const base = `${COOKIE}=${clear ? '' : token}; Path=/; HttpOnly; Secure; SameSite=Lax`;
  return clear ? `${base}; Max-Age=0` : `${base}; Max-Age=${SESSION_DAYS * 86400}`;
}

export function readCookie(header, name = COOKIE) {
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

// Stripe webhook signature check (the "Stripe-Signature" header), without the Stripe SDK.
export function verifyStripe(payload, header, secret, toleranceSec = 300, now = Date.now()) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')).filter((p) => p.length === 2));
  const t = Number(parts.t);
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || !sigs.length || Math.abs(now / 1000 - t) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  return sigs.some((s) => safeEqual(s, expected));
}
