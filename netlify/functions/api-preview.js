// GET /api/preview — public data for the home page.
// "ads": up to 20 ads anyone can open: each company's longest-running ad (portrait first), longest-running first.
// "locked": every other ad, without image or text, so the home page can show how big the library is and
// draw a locked tile for each. Members get the full ads from /api/ads.
import { sql, json, adOut, companyOut, mediaUrl } from '../../lib/server.js';

export const config = { path: '/api/preview', method: 'GET' };
export const FREE_ADS = 20;
export const SHOWCASE_PER_COMPANY = 7;

export default async () => {
  const [stats] = await sql`
    SELECT (SELECT count(*) FROM ads)::int AS ads,
           (SELECT count(DISTINCT company_id) FROM ads)::int AS companies,
           (SELECT count(*) FROM ads WHERE created_at > now() - interval '7 days')::int AS this_week`;
  const free = await sql`
    SELECT * FROM (
      SELECT DISTINCT ON (company_id)
             id, company_id, library_id, platforms, headline, description, versions, impressions, body, cta, link_url,
             start_date::text AS start_date, first_seen::text AS first_seen, last_seen::text AS last_seen, is_active,
             image_key, image_w, image_h, notes, COALESCE(start_date, first_seen) AS since
      FROM ads WHERE is_active = true
      ORDER BY company_id, (image_h > image_w) DESC, COALESCE(start_date, first_seen) ASC, created_at DESC
    ) one_per_company
    ORDER BY since ASC
    LIMIT ${FREE_ADS}`;
  const freeIds = free.map((a) => a.id);
  const locked = await sql`
    SELECT company_id, platforms, start_date::text AS start_date, first_seen::text AS first_seen,
           last_seen::text AS last_seen, is_active, image_w, image_h, impressions
    FROM ads WHERE NOT (id = ANY(${freeIds}))
    ORDER BY COALESCE(start_date, first_seen) ASC`;
  // "showcase": a few more images per company (picture only: no copy, no Library ID) for the company browser.
  const showcase = await sql`
    SELECT id, company_id, image_key, image_w, image_h, start_date::text AS start_date, first_seen::text AS first_seen,
           last_seen::text AS last_seen, is_active
    FROM (
      SELECT a.*, row_number() OVER (PARTITION BY company_id
               ORDER BY is_active DESC, COALESCE(start_date, first_seen) ASC, created_at DESC) AS n
      FROM ads a WHERE NOT (id = ANY(${freeIds})) AND image_h * 100 >= image_w * 95
    ) ranked WHERE n <= ${SHOWCASE_PER_COMPANY}`;
  const companies = await sql`SELECT * FROM companies ORDER BY name`;
  return json({
    stats: { ads: stats.ads, companies: stats.companies, thisWeek: stats.this_week, free: free.length },
    companies: companies.map(companyOut),
    ads: free.map(adOut),
    showcase: showcase.map((a) => ({
      id: a.id, company: a.company_id, image: mediaUrl(a.image_key),
      w: a.image_w, h: a.image_h, start: a.start_date, firstSeen: a.first_seen, lastSeen: a.last_seen, active: a.is_active,
    })),
    locked: locked.map((a) => ({
      company: a.company_id,
      platforms: (a.platforms || '').split(',').filter(Boolean),
      start: a.start_date, firstSeen: a.first_seen, lastSeen: a.last_seen,
      active: a.is_active, w: a.image_w, h: a.image_h,
      lowImpressions: /^(<|low)/i.test(a.impressions || ''),
    })),
  }, 200, { 'cache-control': 'public, max-age=300' });
};
