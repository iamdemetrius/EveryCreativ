// Buyers: creating access after a purchase (Stripe webhook) or by hand (admin).
import { sql } from './server.js';
import { makeLicenseKey } from './auth.js';

// Creates the buyer and their license key. Returns { key, created }.
export async function grantAccess({ email, source, stripeId = null, paymentIntent = null, amount = null, currency = null }) {
  for (let i = 0; i < 5; i++) {
    const key = makeLicenseKey();
    try {
      const rows = await sql`
        INSERT INTO buyers (email, license_key, source, stripe_id, stripe_payment_intent, amount_cents, currency)
        VALUES (${email}, ${key}, ${source}, ${stripeId}, ${paymentIntent}, ${amount}, ${currency})
        ON CONFLICT (email) DO UPDATE SET revoked = false
        RETURNING license_key, (xmax = 0) AS created`;
      return { key: rows[0].license_key, created: rows[0].created };
    } catch (err) {
      if (/stripe_id|stripe_payment_intent/.test(String(err.message))) return { key: null, created: false }; // webhook retry
      if (!/license_key/.test(String(err.message))) throw err; // otherwise a key collision: try another
    }
  }
  throw new Error('Could not create a unique license key');
}
