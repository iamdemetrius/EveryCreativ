// POST /api/saved { adId, saved } — save or unsave an ad for the signed-in member.
import { sql, json, requireMember } from '../../lib/server.js';

export const config = { path: '/api/saved', method: 'POST' };

export default async (req) => {
  const { user, response } = await requireMember(req);
  if (response) return response;
  const { adId, saved } = await req.json().catch(() => ({}));
  if (!adId || typeof adId !== 'string') return json({ error: 'adId required' }, 400);
  if (saved) {
    await sql`INSERT INTO saved_ads (user_id, ad_id) VALUES (${user.id}, ${adId}) ON CONFLICT DO NOTHING`;
  } else {
    await sql`DELETE FROM saved_ads WHERE user_id = ${user.id} AND ad_id = ${adId}`;
  }
  return json({ ok: true, adId, saved: Boolean(saved) });
};
