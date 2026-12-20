// Passwordless sign-in for buyers.
//
//   POST /api/auth/send-code  { email }        emails a 6-digit code if that email bought (same reply either way)
//   POST /api/auth/verify     { email, code }  checks the code and signs this device in
//   POST /api/auth/license    { key }          signs this device in with the license key from the receipt
//   POST /api/auth/logout                      signs this device out
//   GET  /api/auth/me                          { email } when signed in, 401 otherwise
import { sql, json, requireMember, startSession, clientIp, tooManyAttempts, noteAttempt } from '../../lib/server.js';
import { normEmail, isEmail, normKey, makeCode, hash, safeEqual, readCookie, sessionCookie,
         CODE_TTL_MIN, CODE_MAX_ATTEMPTS, RESEND_WAIT_SEC, CODES_PER_HOUR } from '../../lib/auth.js';
import { sendCode } from '../../lib/mail.js';

export const config = { path: '/api/auth/:action' };

const fail = (error, status = 400, headers) => json({ error }, status, headers);
const SLOW = 'Too many tries from this network. Wait an hour and try again, or sign in with your license key.';

export default async (req, context) => {
  const { action } = context.params;
  if (!process.env.AUTH_SECRET) return fail('Sign-in is not set up yet: add AUTH_SECRET.', 503);

  if (action === 'me' && req.method === 'GET') {
    const { user, response } = await requireMember(req);
    return response || json({ email: user.email }, 200, { 'cache-control': 'private, no-store' });
  }

  if (req.method !== 'POST') return fail('Method not allowed', 405);
  // JSON only: a form on another site can't send this content type without a CORS check.
  if (!(req.headers.get('content-type') || '').includes('application/json')) return fail('Send JSON', 415);
  const body = await req.json().catch(() => ({}));
  const ip = clientIp(req, context);

  if (action === 'send-code') {
    const email = normEmail(body.email);
    if (!isEmail(email)) return fail('Enter the email you used at checkout, like you@example.com.');
    if (await tooManyAttempts(ip, 'send-code')) return fail(SLOW, 429);
    const [buyer] = await sql`SELECT email, revoked FROM buyers WHERE email = ${email}`;
    // Same answer whether or not the email bought, so nobody can use this to check who's a buyer.
    if (!buyer || buyer.revoked) {
      await noteAttempt(ip, 'send-code');
      return json({ ok: true });
    }
    const [last] = await sql`SELECT created_at, (now() - created_at) < make_interval(secs => ${RESEND_WAIT_SEC}) AS recent,
                                    (SELECT count(*)::int FROM login_codes WHERE email = ${email} AND created_at > now() - interval '1 hour') AS n
                             FROM login_codes WHERE email = ${email} ORDER BY created_at DESC LIMIT 1`;
    if (last?.recent) return fail(`We just sent a code. You can ask for a new one in ${RESEND_WAIT_SEC} seconds.`, 429);
    if (last && last.n >= CODES_PER_HOUR) return fail('Too many codes for this email. Wait an hour, or sign in with your license key.', 429);
    const code = makeCode();
    await sql`UPDATE login_codes SET used = true WHERE email = ${email} AND used = false`;
    await sql`INSERT INTO login_codes (email, code_hash, expires_at)
              VALUES (${email}, ${hash(`${email}:${code}`)}, now() + make_interval(mins => ${CODE_TTL_MIN}))`;
    try { await sendCode(email, code); }
    catch (err) { console.error('send-code email', err); return fail("We couldn't send the email. Try again in a minute.", 502); }
    return json({ ok: true });
  }

  if (action === 'verify') {
    const email = normEmail(body.email), code = String(body.code || '').replace(/\D/g, '');
    if (!isEmail(email) || code.length !== 6) return fail('Enter all 6 digits from the email.');
    if (await tooManyAttempts(ip, 'verify')) return fail(SLOW, 429);
    const [row] = await sql`SELECT id, code_hash, attempts FROM login_codes
                            WHERE email = ${email} AND used = false AND expires_at > now()
                            ORDER BY created_at DESC LIMIT 1`;
    if (!row || row.attempts >= CODE_MAX_ATTEMPTS) {
      await noteAttempt(ip, 'verify');
      return fail("That code is wrong or has expired. Check you used the email you paid with, then send a new code.");
    }
    if (!safeEqual(row.code_hash, hash(`${email}:${code}`))) {
      await sql`UPDATE login_codes SET attempts = attempts + 1 WHERE id = ${row.id}`;
      await noteAttempt(ip, 'verify');
      const left = CODE_MAX_ATTEMPTS - row.attempts - 1;
      return fail(left > 0 ? `That code is wrong. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Send a new code and try again.');
    }
    const [buyer] = await sql`SELECT revoked FROM buyers WHERE email = ${email}`;
    if (!buyer || buyer.revoked) return fail('This purchase no longer has access. Reply to your receipt email if that seems wrong.', 403);
    await sql`UPDATE login_codes SET used = true WHERE id = ${row.id}`;
    return json({ ok: true, email }, 200, { 'set-cookie': await startSession(email, 'code') });
  }

  if (action === 'license') {
    const key = normKey(body.key);
    if (!key) return fail('License keys look like EC-XXXX-XXXX-XXXX. Copy it from your receipt email.');
    if (await tooManyAttempts(ip, 'license')) return fail(SLOW, 429);
    const [buyer] = await sql`SELECT email, revoked FROM buyers WHERE license_key = ${key}`;
    if (!buyer) {
      await noteAttempt(ip, 'license');
      return fail("That key isn't valid. Check it against your receipt email, or sign in with your email instead.");
    }
    if (buyer.revoked) return fail('This purchase no longer has access. Reply to your receipt email if that seems wrong.', 403);
    return json({ ok: true, email: buyer.email }, 200, { 'set-cookie': await startSession(buyer.email, 'license') });
  }

  if (action === 'logout') {
    const token = readCookie(req.headers.get('cookie'));
    if (token) await sql`DELETE FROM sessions WHERE token_hash = ${hash(token)}`;
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', { clear: true }) });
  }

  return fail('Unknown action', 404);
};
