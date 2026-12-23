// Cleans admin input before it reaches the database. Pure functions, unit-tested.

export const slug = (s) =>
  String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

const text = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);

const numOrNull = (v) => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  let s = String(v).replace(/[$,%\s]/g, '');
  const mult = /k$/i.test(s) ? 1000 : /m$/i.test(s) ? 1e6 : 1;
  s = s.replace(/[km]$/i, '');
  const n = Number(s) * mult;
  return s && Number.isFinite(n) ? n : null;
};

// YYYY-MM-DD or null.
export const dateOrNull = (v) => {
  const s = String(v ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? s : null;
};

const urlOrNull = (v) => {
  const s = text(v, 500);
  if (!s) return null;
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
};

export function cleanCompany(c) {
  const name = text(c?.name, 120);
  if (!name) return { error: 'Company name is required' };
  const mrr = numOrNull(c.mrr);
  return {
    value: {
      id: slug(c.id || name) || null,
      name,
      category: text(c.category, 60) || 'Other',
      mrr: mrr === null ? null : Math.round(mrr),
      growth: numOrNull(c.growth),
      price: text(c.price, 40) || null,
      website: urlOrNull(c.website),
      mrr_source: urlOrNull(c.mrr_source),
      logo: /^\/logos\/[a-z0-9-]+\.(png|jpe?g|webp)$/.test(c.logo || '') ? c.logo : urlOrNull(c.logo),
    },
  };
}

export const PLATFORMS = ['facebook', 'instagram', 'messenger', 'whatsapp', 'threads', 'audience_network'];

// Accepts an array or a comma list; returns a clean comma list in a fixed order, or ''.
export const cleanPlatforms = (v) => {
  const list = (Array.isArray(v) ? v : String(v ?? '').split(','))
    .map((p) => String(p).trim().toLowerCase().replace(/[\s-]+/g, '_'));
  return PLATFORMS.filter((p) => list.includes(p)).join(',');
};

// Creative types used by the library filter. Keep in step with TYPES in public/index.html.
export const TYPES = ['comparison', 'proof', 'number', 'chart', 'product', 'offer', 'message', 'list', 'text', 'photo', 'illustration', 'meme', 'carousel', 'event'];
export const cleanTypes = (v) => {
  const list = (Array.isArray(v) ? v : String(v ?? '').split(',')).map((t) => String(t).trim().toLowerCase());
  return TYPES.filter((t) => list.includes(t)).join(',');
};
export const cleanImageNotes = (v) => text(v, 6000);

export function cleanAd(a) {
  const platforms = cleanPlatforms(a?.platforms ?? a?.platform);
  if (!platforms) return { error: `Pick at least one platform (${PLATFORMS.join(', ')})` };
  const w = Math.round(Number(a.image_w)), h = Math.round(Number(a.image_h));
  const lib = String(a.library_id ?? '').replace(/\D/g, '');
  const versions = Math.round(Number(a.versions));
  return {
    value: {
      platforms,
      library_id: lib.length >= 6 ? lib : null,
      versions: versions > 1 && versions < 10000 ? versions : null,
      description: text(a.description, 300),
      impressions: text(a.impressions, 30) || null,
      headline: text(a.headline, 300),
      body: text(a.body, 5000),
      cta: text(a.cta, 60),
      link_url: urlOrNull(a.link_url),
      start_date: dateOrNull(a.start_date),
      first_seen: dateOrNull(a.first_seen),
      end_date: dateOrNull(a.end_date),
      is_active: !(a.is_active === false || a.is_active === 'false' || a.is_active === 'off'),
      image_w: w > 0 && w < 10000 ? w : 1080,
      image_h: h > 0 && h < 20000 ? h : 1350,
      notes: text(a.notes, 2000),
      types: cleanTypes(a.types),
      image_notes: cleanImageNotes(a.image_notes),
    },
  };
}

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
