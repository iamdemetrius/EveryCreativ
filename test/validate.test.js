import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slug, dateOrNull, cleanCompany, cleanAd } from '../lib/validate.js';

test('slug', () => {
  assert.equal(slug('Explee AI'), 'explee-ai');
  assert.equal(slug('  monday.com '), 'monday-com');
  assert.equal(slug(''), '');
});

test('dates', () => {
  assert.equal(dateOrNull('2026-12-16'), '2026-12-16');
  assert.equal(dateOrNull('2026-02-30'), null);
  assert.equal(dateOrNull('16/12/2026'), null);
  assert.equal(dateOrNull(''), null);
});

test('company: MRR optional, accepts $ and k', () => {
  assert.equal(cleanCompany({}).error, 'Company name is required');
  const a = cleanCompany({ name: 'Deeplead', mrr: '$12.5k', website: 'deeplead.me' }).value;
  assert.equal(a.id, 'deeplead');
  assert.equal(a.mrr, 12500);
  assert.equal(a.website, 'https://deeplead.me/');
  assert.equal(cleanCompany({ name: 'OpenAI', mrr: '' }).value.mrr, null);
});

test('ad: platforms required, defaults, url and date cleaning', () => {
  assert.ok(cleanAd({ platforms: 'tiktok' }).error);
  assert.ok(cleanAd({}).error);
  const v = cleanAd({ platform: 'Instagram', link_url: 'go.fatjoe.com', start_date: 'soon', is_active: 'false', image_w: '936', image_h: '1628' }).value;
  assert.equal(v.platforms, 'instagram');
  assert.equal(v.link_url, 'https://go.fatjoe.com/');
  assert.equal(v.start_date, null);
  assert.equal(v.is_active, false);
  assert.equal(v.image_w, 936);
  assert.equal(cleanAd({ platform: 'facebook', link_url: 'javascript:alert(1)' }).value.link_url, null);
  assert.equal(cleanAd({ platform: 'facebook' }).value.is_active, true);
});

test('ad: multiple platforms, library id, versions', () => {
  const v = cleanAd({ platforms: ['threads', 'Facebook', 'WhatsApp', 'audience network', 'bogus'], library_id: 'Library ID: 1138935592168775', versions: '3' }).value;
  assert.equal(v.platforms, 'facebook,whatsapp,threads,audience_network');
  assert.equal(v.library_id, '1138935592168775');
  assert.equal(v.versions, 3);
  const w = cleanAd({ platforms: 'facebook,instagram', library_id: '12', versions: '1' }).value;
  assert.equal(w.platforms, 'facebook,instagram');
  assert.equal(w.library_id, null);
  assert.equal(w.versions, null);
});

test('creative types keep only known values, in a fixed order', async () => {
  const { cleanTypes, cleanAd } = await import('../lib/validate.js');
  assert.equal(cleanTypes('chart, Comparison,nope'), 'comparison,chart');
  assert.equal(cleanTypes(['photo', 'photo']), 'photo');
  assert.equal(cleanTypes(undefined), '');
  assert.equal(cleanAd({ platforms: 'facebook' }).value.types, '');
});
