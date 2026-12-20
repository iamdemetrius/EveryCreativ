// POST /api/stripe/webhook — Stripe tells us about purchases and refunds.
// In Stripe: Developers → Webhooks → Add endpoint → https://YOUR-SITE/api/stripe/webhook, with the events
//   checkout.session.completed, checkout.session.async_payment_succeeded, charge.refunded, charge.dispute.created
// and put its signing secret in STRIPE_WEBHOOK_SECRET.
import { sql, json, siteUrl } from '../../lib/server.js';
import { verifyStripe, normEmail, isEmail } from '../../lib/auth.js';
import { grantAccess } from '../../lib/buyers.js';
import { sendReceipt } from '../../lib/mail.js';

export const config = { path: '/api/stripe/webhook', method: 'POST' };

export default async (req) => {
  const payload = await req.text();
  if (!verifyStripe(payload, req.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET)) {
    return json({ error: 'Bad signature' }, 400);
  }
  const event = JSON.parse(payload);
  const obj = event.data?.object || {};

  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    if (obj.payment_status !== 'paid') return json({ ok: true, skipped: 'not paid yet' });
    const email = normEmail(obj.customer_details?.email || obj.customer_email);
    if (!isEmail(email)) { console.error('Stripe checkout without an email', obj.id); return json({ ok: true, skipped: 'no email' }); }
    const { key, created } = await grantAccess({
      email, source: 'stripe', stripeId: obj.id, paymentIntent: obj.payment_intent || null,
      amount: obj.amount_total ?? null, currency: obj.currency || null,
    });
    // Send the receipt for new buyers. A failure is logged, not retried, so Stripe doesn't create duplicates.
    if (created && key) {
      try { await sendReceipt(email, key, siteUrl()); } catch (err) { console.error('receipt email', email, err); }
    }
    return json({ ok: true });
  }

  if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
    const pi = obj.payment_intent;
    if (pi) await sql`UPDATE buyers SET revoked = true WHERE stripe_payment_intent = ${pi}`;
    if (pi) await sql`DELETE FROM sessions WHERE email IN (SELECT email FROM buyers WHERE stripe_payment_intent = ${pi})`;
    return json({ ok: true });
  }

  return json({ ok: true, ignored: event.type });
};
