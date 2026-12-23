// Uploads the ads in seed/ads.json to your live site through the admin API.
// Usage:  SITE_URL=https://your-site.netlify.app ADMIN_TOKEN=... npm run seed
import { readFile } from 'node:fs/promises';
import { imageSize } from './image-size.js';

const site = (process.env.SITE_URL || '').replace(/\/$/, '');
const token = process.env.ADMIN_TOKEN;
if (!site || !token) {
  console.error('Set SITE_URL and ADMIN_TOKEN, e.g.\n  SITE_URL=https://your-site.netlify.app ADMIN_TOKEN=xxxx npm run seed');
  process.exit(1);
}
const auth = { authorization: `Bearer ${token}` };

async function call(path, opts) {
  const r = await fetch(site + path, { ...opts, headers: { ...auth, ...(opts?.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path}: ${j.error || r.status}`);
  return j;
}

const seed = JSON.parse(await readFile(new URL('../seed/ads.json', import.meta.url)));
const ids = {};
for (const c of seed.companies) {
  const { company } = await call('/api/admin/companies', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c),
  });
  ids[c.name] = company.id;
  console.log('company', company.id);
}
const existing = new Set((await call('/api/admin/data')).ads.map((a) => a.id));
const details = seed.ads.map((a) => ({ id: a.file.replace(/\.\w+$/, ''), types: a.types || [], image_notes: a.image_notes || '' })).filter((d) => existing.has(d.id));
for (let i = 0; i < details.length; i += 100) {
  await call('/api/admin/details', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: details.slice(i, i + 100) }) });
}
for (const ad of seed.ads) {
  const id = ad.file.replace(/\.\w+$/, '');
  if (existing.has(id)) { console.log('skip (already there)', id); continue; }
  const buf = await readFile(new URL(`../seed/${ad.file}`, import.meta.url));
  const { width, height } = imageSize(buf);
  const fd = new FormData();
  fd.append('image', new Blob([buf], { type: 'image/jpeg' }), ad.file);
  fd.append('id', id);
  fd.append('company_id', ids[ad.company]);
  fd.append('image_w', String(width));
  fd.append('image_h', String(height));
  fd.append('platforms', [].concat(ad.platforms || ad.platform || 'facebook').join(','));
  for (const k of ['library_id', 'headline', 'description', 'body', 'cta', 'link_url', 'start_date', 'first_seen', 'end_date', 'versions', 'impressions', 'notes', 'types', 'image_notes']) {
    if (ad[k] !== undefined && ad[k] !== null && ad[k] !== '') fd.append(k, String(ad[k]));
  }
  fd.append('is_active', ad.is_active === false ? 'false' : 'true');
  await call('/api/admin/ads', { method: 'POST', body: fd });
  console.log('ad', id);
}
console.log('Done.');
