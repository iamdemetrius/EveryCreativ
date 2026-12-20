// GET /api/spots — how many lifetime spots have sold, for the "N spots left" counter and price steps.
// Counts paid Stripe buyers who still have access. Access you grant by hand doesn't use up a spot.
// SPOTS_SOLD_OFFSET (optional) adds sales made before this site went live, e.g. on another checkout.
import { sql, json } from '../../lib/server.js';

export const config = { path: '/api/spots', method: 'GET' };

export default async () => {
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM buyers WHERE source = 'stripe' AND revoked = false`;
  const offset = Math.max(0, parseInt(process.env.SPOTS_SOLD_OFFSET || '0', 10) || 0);
  return json({ sold: n + offset }, 200, { 'cache-control': 'public, max-age=0, s-maxage=20' });
};
