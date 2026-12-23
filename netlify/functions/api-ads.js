// GET /api/ads — the full library, for members only.
import { sql, json, requireMember, adOut, companyOut } from '../../lib/server.js';

export const config = { path: '/api/ads', method: 'GET' };

export default async (req) => {
  const { user, response } = await requireMember(req);
  if (response) return response;

  const [companies, ads, saved] = await Promise.all([
    sql`SELECT * FROM companies ORDER BY name`,
    sql`SELECT id, company_id, library_id, platforms, headline, description, versions, impressions, body, cta, link_url, start_date::text AS start_date,
               first_seen::text AS first_seen, last_seen::text AS last_seen, is_active, image_key, image_w, image_h, notes, types, image_notes
        FROM ads ORDER BY created_at DESC`,
    sql`SELECT ad_id FROM saved_ads WHERE user_id = ${user.id}`,
  ]);

  return json({
    user: { email: user.email },
    companies: companies.map(companyOut),
    ads: ads.map(adOut),
    saved: saved.map((s) => s.ad_id),
  }, 200, { 'cache-control': 'private, no-store' });
};
