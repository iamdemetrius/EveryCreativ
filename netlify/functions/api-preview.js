// GET /api/preview — public data for the home page.
// "ads": 20 ads anyone can open: the hand-picked FREE_PICKS below, in rank order.
// "locked": every other ad, without image or text, so the home page can show how big the library is and
// draw a locked tile for each. Members get the full ads from /api/ads.
import { sql, json, adOut, companyOut, mediaUrl } from '../../lib/server.js';

export const config = { path: '/api/preview', method: 'GET' };
export const FREE_ADS = 20;
// Hand-picked "best-looking" ads shown free on the home page (ranked 1-20). Ad ids = seed file names.
export const FREE_PICKS = ["zapier-ai-under-control", "ahrefs-discoverable-curtain", "macro-2701968300274312", "notion-find-answers", "clickup-1467739508826440", "superscale-2075131589865622", "coderabbit-last-line-of-defense", "weglot-1000170769829578", "macro-967780932882112", "kittl-1511911400855824", "clickup-2334788643942698", "kit-1004288092274260", "notion-automate-busywork", "deeplead-1178616291182869", "zapier-remote-500k-saved", "hercules-3443961859107093", "canny-1775142760249912", "jenni-2501073437045781", "beehiiv-2292520971678594", "viktor-1903841130480095"];
export const SHOWCASE_PER_COMPANY = 7;

export default async () => {
  const [stats] = await sql`
    SELECT (SELECT count(*) FROM ads)::int AS ads,
           (SELECT count(DISTINCT company_id) FROM ads)::int AS companies,
           (SELECT count(*) FROM ads WHERE created_at > now() - interval '7 days')::int AS this_week`;
  // The free ads: the hand-picked top 20, in this order. If any is missing from the database (deleted, renamed),
  // the gap is filled with each other company's longest-running ad, as before.
  const pickedRows = await sql`
    SELECT id, company_id, library_id, platforms, headline, description, versions, impressions, body, cta, link_url,
           start_date::text AS start_date, first_seen::text AS first_seen, last_seen::text AS last_seen, is_active,
           image_key, image_w, image_h, notes, types
    FROM ads WHERE id = ANY(${FREE_PICKS})`;
  const picked = FREE_PICKS.map((id) => pickedRows.find((a) => a.id === id)).filter(Boolean);
  const fill = picked.length >= FREE_ADS ? [] : await sql`
    SELECT * FROM (
      SELECT DISTINCT ON (company_id)
             id, company_id, library_id, platforms, headline, description, versions, impressions, body, cta, link_url,
             start_date::text AS start_date, first_seen::text AS first_seen, last_seen::text AS last_seen, is_active,
             image_key, image_w, image_h, notes, types, COALESCE(start_date, first_seen) AS since
      FROM ads WHERE is_active = true AND NOT (id = ANY(${picked.map((a) => a.id)}))
      ORDER BY company_id, (image_h > image_w) DESC, COALESCE(start_date, first_seen) ASC, created_at DESC
    ) one_per_company
    ORDER BY since ASC
    LIMIT ${FREE_ADS - picked.length}`;
  const free = [...picked, ...fill];
  // "featured": each company's longest-running ad (portrait first), as before the hand-picked list. The home page's
  // drifting ad wall, scrolling ad row and longest-running cards are built from these.
  const featured = await sql`
    SELECT * FROM (
      SELECT DISTINCT ON (company_id)
             id, company_id, library_id, platforms, headline, description, versions, impressions, body, cta, link_url,
             start_date::text AS start_date, first_seen::text AS first_seen, last_seen::text AS last_seen, is_active,
             image_key, image_w, image_h, notes, types, COALESCE(start_date, first_seen) AS since
      FROM ads WHERE is_active = true
      ORDER BY company_id, (image_h > image_w) DESC, COALESCE(start_date, first_seen) ASC, created_at DESC
    ) one_per_company
    ORDER BY since ASC
    LIMIT ${FREE_ADS}`;
  const freeIds = free.map((a) => a.id);
  const locked = await sql`
    SELECT company_id, platforms, start_date::text AS start_date, first_seen::text AS first_seen,
           last_seen::text AS last_seen, is_active, image_w, image_h, impressions, types
    FROM ads WHERE NOT (id = ANY(${freeIds}))
    ORDER BY COALESCE(start_date, first_seen) ASC`;
  // "showcase": a few more images per company (picture only: no copy, no Library ID) for the company browser.
  const showcase = await sql`
    SELECT id, company_id, image_key, image_w, image_h, start_date::text AS start_date, first_seen::text AS first_seen,
           last_seen::text AS last_seen, is_active, types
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
    featured: featured.map(adOut),
    showcase: showcase.map((a) => ({
      id: a.id, company: a.company_id, image: mediaUrl(a.image_key),
      w: a.image_w, h: a.image_h, start: a.start_date, firstSeen: a.first_seen, lastSeen: a.last_seen, active: a.is_active, types: (a.types || '').split(',').filter(Boolean),
    })),
    locked: locked.map((a) => ({
      company: a.company_id,
      platforms: (a.platforms || '').split(',').filter(Boolean),
      start: a.start_date, firstSeen: a.first_seen, lastSeen: a.last_seen,
      active: a.is_active, w: a.image_w, h: a.image_h,
      lowImpressions: /^(<|low)/i.test(a.impressions || ''),
      types: (a.types || '').split(',').filter(Boolean),
    })),
  }, 200, { 'cache-control': 'public, max-age=300' });
};
