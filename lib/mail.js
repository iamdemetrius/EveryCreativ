// Sends email through Resend (resend.com). Set RESEND_API_KEY and MAIL_FROM, e.g. "EveryCreativ <hello@everycreativ.com>".
const SUPPORT = process.env.SUPPORT_EMAIL || 'hello@everycreativ.com';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function send({ to, subject, text, html }) {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
  if (!key || !from) throw new Error('Email is not set up: add RESEND_API_KEY and MAIL_FROM.');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
  });
  if (!r.ok) throw new Error(`Email failed (${r.status}): ${(await r.text()).slice(0, 200)}`);
}

const wrap = (inner) => `<div style="font:16px/1.5 -apple-system,Segoe UI,sans-serif;color:#161618;max-width:520px">${inner}</div>`;

export const sendCode = (to, code) => send({
  to,
  subject: `${code} is your EveryCreativ.com sign-in code`,
  text: `Your sign-in code is ${code}\n\nIt expires in 10 minutes. If you didn't ask for it, you can ignore this email.`,
  html: wrap(`<p>Your sign-in code is</p><p style="font:600 32px/1 ui-monospace,Menlo,monospace;letter-spacing:6px">${esc(code)}</p><p style="color:#6b6a66">It expires in 10 minutes. If you didn't ask for it, you can ignore this email.</p>`),
});

export const sendReceipt = (to, key, site) => send({
  to,
  subject: 'Your EveryCreativ.com receipt and sign-in details',
  text: `Thanks for buying EveryCreativ.com.\n\nSign in at ${site}/#signin with this email address. We'll send you a 6-digit code, so there's no password.\n\nYour license key (keep it as a backup): ${key}\n\nAll sales are final. If you were charged twice or can't get in, reply to this email or write to ${SUPPORT}.`,
  html: wrap(`<p>Thanks for buying EveryCreativ.com.</p><p><a href="${esc(site)}/#signin">Sign in</a> with this email address. We'll send you a 6-digit code, so there's no password.</p><p>Your license key, as a backup:</p><p style="font:600 20px/1 ui-monospace,Menlo,monospace;letter-spacing:2px">${esc(key)}</p><p style="color:#6b6a66">All sales are final. If you were charged twice or can't get in, reply to this email or write to <a href="mailto:${SUPPORT}">${SUPPORT}</a>.</p>`),
});
