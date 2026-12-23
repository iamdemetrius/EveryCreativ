// Shared helpers for the Netlify Functions.
import { getDatabase } from '@netlify/database';
import { hash, makeToken, readCookie, sessionCookie, SESSION_DAYS, MAX_DEVICES, IP_LIMIT_PER_HOUR } from './auth.js';

let _db;
export const sql = (...args) => {
  _db ||= getDatabase();
  return _db.sql(...args);
};

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });

// Returns { user } for a signed-in buyer, or { response } to send back.
// The session cookie is set by /api/auth/verify or /api/auth/license.
export async function requireMember(req) {
  const token = readCookie(req?.headers.get('cookie'));
  if (!token) return { response: json({ error: 'login_required' }, 401) };
  const [row] = await sql`
    SELECT s.email, b.revoked FROM sessions s JOIN buyers b ON b.email = s.email
    WHERE s.token_hash = ${hash(token)} AND s.expires_at > now()`;
  if (!row) return { response: json({ error: 'login_required' }, 401, { 'set-cookie': sessionCookie('', { clear: true }) }) };
  if (row.revoked) return { response: json({ error: 'membership_required', email: row.email }, 403) };
  await sql`UPDATE sessions SET last_seen_at = now() WHERE token_hash = ${hash(token)} AND last_seen_at < now() - interval '1 hour'`;
  return { user: { id: row.email, email: row.email } };
}

// Signs a buyer in on this device and returns the Set-Cookie header value.
// Keeps at most MAX_DEVICES sessions per buyer, signing out the oldest.
export async function startSession(email, method) {
  const token = makeToken();
  await sql`INSERT INTO sessions (token_hash, email, method, expires_at)
            VALUES (${hash(token)}, ${email}, ${method}, now() + make_interval(days => ${SESSION_DAYS}))`;
  await sql`DELETE FROM sessions WHERE email = ${email} AND token_hash NOT IN (
              SELECT token_hash FROM sessions WHERE email = ${email} ORDER BY created_at DESC LIMIT ${MAX_DEVICES})`;
  return sessionCookie(token);
}

export const clientIp = (req, context) =>
  context?.ip || req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';

// True when this IP has failed too often in the last hour.
export async function tooManyAttempts(ip, kind) {
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM auth_attempts
                            WHERE ip = ${ip} AND kind = ${kind} AND created_at > now() - interval '1 hour'`;
  return n >= IP_LIMIT_PER_HOUR;
}
export const noteAttempt = (ip, kind) => sql`INSERT INTO auth_attempts (ip, kind) VALUES (${ip}, ${kind})`;

export const siteUrl = () => (process.env.SITE_URL || process.env.URL || '').replace(/\/$/, '');

// Admin endpoints use a shared token (ADMIN_TOKEN), sent as "Authorization: Bearer <token>".
export function requireAdmin(req) {
  const token = process.env.ADMIN_TOKEN;
  const got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token || got.length !== token.length) return json({ error: 'unauthorized' }, 401);
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0 ? null : json({ error: 'unauthorized' }, 401);
}

export const mediaUrl = (key) => `/api/media/${encodeURIComponent(key)}`;

// Shape shared by /api/ads, /api/preview and the admin list. Keep these field names stable.
export const adOut = (a) => ({
  id: a.id,
  company: a.company_id,
  libraryId: a.library_id,
  platforms: (a.platforms || '').split(',').filter(Boolean),
  headline: a.headline,
  description: a.description,
  versions: a.versions,
  impressions: a.impressions,
  lowImpressions: /^(<|low)/i.test(a.impressions || ''),
  body: a.body,
  cta: a.cta,
  link: a.link_url,
  start: a.start_date,
  firstSeen: a.first_seen,
  lastSeen: a.last_seen,
  active: a.is_active,
  image: mediaUrl(a.image_key),
  w: a.image_w,
  h: a.image_h,
  notes: a.notes,
  types: (a.types || '').split(',').filter(Boolean),
  look: a.image_notes || '',
});

export const companyOut = (c) => ({
  id: c.id,
  name: c.name,
  category: c.category,
  mrr: c.mrr === null ? null : Number(c.mrr),
  growth: c.growth === null ? null : Number(c.growth),
  price: c.price,
  website: c.website,
  mrrSource: c.mrr_source,
  logo: c.logo || null,
});
