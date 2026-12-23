// Admin API, protected by ADMIN_TOKEN ("Authorization: Bearer <token>").
// Used by /admin.html and by scripts/seed.js.
//
//   GET    /api/admin/data          every company and ad
//   POST   /api/admin/companies     add or update one company (JSON)
//   POST   /api/admin/ads           add an ad: multipart form with "image" file + fields (see README)
//   POST   /api/admin/details       { items: [{ id, types, image_notes }] } set creative types and image notes on up to 200 ads
//   PATCH  /api/admin/ads/:id       update fields, e.g. { "is_active": false } when an ad stops
//   DELETE /api/admin/ads/:id       delete an ad and its screenshot
//   GET    /api/admin/buyers        everyone who bought, newest first
//   POST   /api/admin/buyers        { email, sendEmail } give someone access by hand; returns their license key
//   PATCH  /api/admin/buyers/:email { revoked: true|false } remove or restore access
import { getStore } from '@netlify/blobs';
import { randomUUID } from 'node:crypto';
import { sql, json, requireAdmin, adOut, companyOut, siteUrl } from '../../lib/server.js';
import { grantAccess } from '../../lib/buyers.js';
import { normEmail, isEmail } from '../../lib/auth.js';
import { sendReceipt } from '../../lib/mail.js';
import { cleanCompany, cleanAd, cleanTypes, cleanImageNotes, slug, IMAGE_TYPES, MAX_IMAGE_BYTES } from '../../lib/validate.js';

export const config = { path: ['/api/admin/:resource', '/api/admin/:resource/:id'] };

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

async function upsertCompany(c) {
  const { value, error } = cleanCompany(c);
  if (error) return { error };
  const v = value;
  const [row] = await sql`
    INSERT INTO companies (id, name, category, mrr, growth, price, website, mrr_source, logo)
    VALUES (${v.id}, ${v.name}, ${v.category}, ${v.mrr}, ${v.growth}, ${v.price}, ${v.website}, ${v.mrr_source}, ${v.logo})
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, mrr = EXCLUDED.mrr,
      growth = EXCLUDED.growth, price = EXCLUDED.price, website = EXCLUDED.website,
      mrr_source = EXCLUDED.mrr_source, logo = COALESCE(EXCLUDED.logo, companies.logo), updated_at = now()
    RETURNING *`;
  return { company: companyOut(row) };
}

const selectAd = (id) => sql`
  SELECT id, company_id, library_id, platforms, headline, description, versions, impressions, body, cta, link_url, start_date::text AS start_date,
         first_seen::text AS first_seen, last_seen::text AS last_seen, is_active, image_key, image_w, image_h, notes, types, image_notes
  FROM ads WHERE id = ${id}`;

export default async (req, context) => {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { resource, id } = context.params;
  const method = req.method;

  if (resource === 'data' && method === 'GET') {
    const [companies, ads] = await Promise.all([
      sql`SELECT * FROM companies ORDER BY name`,
      sql`SELECT id, company_id, library_id, platforms, headline, description, versions, impressions, body, cta, link_url, start_date::text AS start_date,
                 first_seen::text AS first_seen, last_seen::text AS last_seen, is_active, image_key, image_w, image_h, notes, types, image_notes
          FROM ads ORDER BY created_at DESC`,
    ]);
    return json({ companies: companies.map(companyOut), ads: ads.map(adOut) });
  }

  if (resource === 'companies' && method === 'POST') {
    const r = await upsertCompany(await req.json().catch(() => ({})));
    return r.error ? json(r, 400) : json(r);
  }

  if (resource === 'ads' && method === 'POST' && !id) {
    let form;
    try { form = await req.formData(); } catch { return json({ error: 'Send multipart form data' }, 400); }
    const file = form.get('image');
    if (!file || typeof file === 'string') return json({ error: 'A screenshot is required' }, 400);
    if (!IMAGE_TYPES.includes(file.type)) return json({ error: 'Screenshot must be JPEG, PNG or WebP' }, 400);
    if (file.size > MAX_IMAGE_BYTES) return json({ error: 'Screenshot is over 4 MB' }, 400);

    const fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
    let companyId = slug(fields.company_id);
    if (fields.company_name) {
      const r = await upsertCompany({
        name: fields.company_name, category: fields.company_category, mrr: fields.company_mrr,
        growth: fields.company_growth, price: fields.company_price, website: fields.company_website,
        mrr_source: fields.company_mrr_source,
      });
      if (r.error) return json(r, 400);
      companyId = r.company.id;
    }
    const [company] = companyId ? await sql`SELECT id FROM companies WHERE id = ${companyId}` : [];
    if (!company) return json({ error: 'Pick a company or add a new one' }, 400);

    const { value: a, error } = cleanAd(fields);
    if (error) return json({ error }, 400);

    const adId = slug(fields.id) || (a.library_id ? `${companyId}-${a.library_id}` : `${companyId}-${randomUUID().slice(0, 8)}`);
    const key = `${adId}-${randomUUID().slice(0, 12)}.${EXT[file.type]}`; // random part so image URLs can't be guessed
    await getStore('ad-media').set(key, await file.arrayBuffer(), { metadata: { type: file.type } });
    try {
      await sql`
        INSERT INTO ads (id, company_id, library_id, platforms, headline, description, versions, impressions, body, cta, link_url,
                         start_date, first_seen, last_seen, is_active, image_key, image_w, image_h, notes, types, image_notes)
        VALUES (${adId}, ${companyId}, ${a.library_id}, ${a.platforms}, ${a.headline}, ${a.description}, ${a.versions}, ${a.impressions},
                ${a.body}, ${a.cta}, ${a.link_url}, ${a.start_date},
                COALESCE(${a.first_seen}::date, CURRENT_DATE), COALESCE(${a.end_date}::date, ${a.first_seen}::date, CURRENT_DATE),
                ${a.is_active}, ${key}, ${a.image_w}, ${a.image_h}, ${a.notes}, ${a.types}, ${a.image_notes})`;
    } catch (err) {
      await getStore('ad-media').delete(key);
      const dup = /duplicate key/i.test(String(err.message));
      const which = /library_id/i.test(String(err.message)) ? 'That Library ID is already in the library' : 'An ad with that ID already exists';
      return json({ error: dup ? which : 'Could not save the ad' }, dup ? 409 : 500);
    }
    const [row] = await selectAd(adId);
    return json({ ad: adOut(row) }, 201);
  }

  if (resource === 'details' && method === 'POST') {
    const body = await req.json().catch(() => ({}));
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 200)
      .map((i) => ({ id: String(i?.id || ''), types: cleanTypes(i?.types), image_notes: cleanImageNotes(i?.image_notes) }));
    const rows = await sql`
      UPDATE ads SET types = d.types, image_notes = d.image_notes
      FROM jsonb_to_recordset(${JSON.stringify(items)}::text::jsonb) AS d(id text, types text, image_notes text)
      WHERE ads.id = d.id RETURNING ads.id`;
    return json({ updated: rows.length });
  }

  if (resource === 'ads' && id && method === 'PATCH') {
    const [cur] = await selectAd(id);
    if (!cur) return json({ error: 'Not found' }, 404);
    const body = await req.json().catch(() => ({}));
    const merged = { ...adOut(cur), ...body };
    const { value: a, error } = cleanAd({
      ...merged, link_url: merged.link_url ?? merged.link, start_date: merged.start_date ?? merged.start,
      first_seen: merged.first_seen ?? merged.firstSeen, end_date: merged.end_date ?? (body.end_date === undefined ? null : body.end_date), is_active: merged.is_active ?? merged.active,
      library_id: merged.library_id ?? merged.libraryId, image_w: cur.image_w, image_h: cur.image_h,
      image_notes: body.image_notes ?? cur.image_notes,
    });
    if (error) return json({ error }, 400);
    const companyId = body.company_id ? slug(body.company_id) : cur.company_id;
    await sql`
      UPDATE ads SET company_id = ${companyId}, platforms = ${a.platforms}, library_id = ${a.library_id},
        headline = ${a.headline}, description = ${a.description}, versions = ${a.versions}, impressions = ${a.impressions}, body = ${a.body},
        cta = ${a.cta}, link_url = ${a.link_url}, start_date = ${a.start_date},
        first_seen = COALESCE(${a.first_seen}::date, first_seen), is_active = ${a.is_active},
        last_seen = CASE WHEN ${a.is_active} THEN CURRENT_DATE ELSE COALESCE(${a.end_date}::date, last_seen) END, notes = ${a.notes}, types = ${a.types}, image_notes = ${a.image_notes}
      WHERE id = ${id}`;
    const [row] = await selectAd(id);
    return json({ ad: adOut(row) });
  }

  if (resource === 'ads' && id && method === 'DELETE') {
    const [cur] = await selectAd(id);
    if (!cur) return json({ error: 'Not found' }, 404);
    await sql`DELETE FROM ads WHERE id = ${id}`;
    await getStore('ad-media').delete(cur.image_key);
    return json({ deleted: id });
  }

  if (resource === 'buyers' && method === 'GET') {
    const rows = await sql`SELECT email, license_key, source, amount_cents, currency, revoked, created_at::text AS created_at,
                                  (SELECT count(*)::int FROM sessions s WHERE s.email = b.email AND s.expires_at > now()) AS devices
                           FROM buyers b ORDER BY created_at DESC`;
    return json({ buyers: rows });
  }

  if (resource === 'buyers' && method === 'POST') {
    const body = await req.json().catch(() => ({}));
    const email = normEmail(body.email);
    if (!isEmail(email)) return json({ error: 'Enter a valid email' }, 400);
    const { key } = await grantAccess({ email, source: 'manual' });
    if (body.sendEmail) {
      try { await sendReceipt(email, key, siteUrl()); } catch (err) { return json({ email, license_key: key, warning: String(err.message) }); }
    }
    return json({ email, license_key: key }, 201);
  }

  if (resource === 'buyers' && id && method === 'PATCH') {
    const email = normEmail(decodeURIComponent(id));
    const body = await req.json().catch(() => ({}));
    const [row] = await sql`UPDATE buyers SET revoked = ${Boolean(body.revoked)} WHERE email = ${email} RETURNING email, revoked`;
    if (!row) return json({ error: 'Not found' }, 404);
    if (row.revoked) await sql`DELETE FROM sessions WHERE email = ${email}`;
    return json(row);
  }

  return json({ error: 'Unknown admin action' }, 404);
};
