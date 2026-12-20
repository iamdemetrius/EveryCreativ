import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { normEmail, isEmail, makeLicenseKey, normKey, makeCode, hash, safeEqual, readCookie, sessionCookie, verifyStripe } from '../lib/auth.js';

test('emails', () => {
  assert.equal(normEmail('  Me@Example.COM '), 'me@example.com');
  assert.ok(isEmail('me@example.com'));
  assert.ok(!isEmail('bad'));
  assert.ok(!isEmail('a@b'));
});

test('license keys: format, no look-alike characters, forgiving input', () => {
  for (let i = 0; i < 200; i++) {
    const k = makeLicenseKey();
    assert.match(k, /^EC-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.equal(normKey(k), k);
  }
  assert.equal(normKey('ec-12ab-34cd-56ef'), 'EC-12AB-34CD-56EF');
  assert.equal(normKey(' 12ab 34cd 56ef '), 'EC-12AB-34CD-56EF');
  assert.equal(normKey('EC12AB34CD56EF'), 'EC-12AB-34CD-56EF');
  assert.equal(normKey('EC-12AB-34CD'), null);
  assert.equal(normKey(''), null);
});

test('codes are 6 digits', () => {
  for (let i = 0; i < 200; i++) assert.match(makeCode(), /^\d{6}$/);
});

test('hashing uses the secret', () => {
  assert.notEqual(hash('x', 'a'), hash('x', 'b'));
  assert.equal(hash('x', 'a'), hash('x', 'a'));
  assert.ok(safeEqual('abc', 'abc'));
  assert.ok(!safeEqual('abc', 'abd'));
  assert.ok(!safeEqual('abc', 'ab'));
});

test('cookies', () => {
  assert.equal(readCookie('a=1; ec_session=tok; c=3'), 'tok');
  assert.equal(readCookie('a=1'), null);
  assert.equal(readCookie(''), null);
  assert.match(sessionCookie('tok'), /^ec_session=tok; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=\d+$/);
  assert.match(sessionCookie('', { clear: true }), /Max-Age=0$/);
});

test('stripe signature', () => {
  const secret = 'whsec_test', body = '{"id":"evt_1"}', t = 1_800_000_000;
  const sig = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  const now = t * 1000;
  assert.ok(verifyStripe(body, `t=${t},v1=${sig}`, secret, 300, now));
  assert.ok(verifyStripe(body, `t=${t},v1=bad,v1=${sig}`, secret, 300, now));
  assert.ok(!verifyStripe(body + ' ', `t=${t},v1=${sig}`, secret, 300, now));
  assert.ok(!verifyStripe(body, `t=${t},v1=${sig}`, 'other', 300, now));
  assert.ok(!verifyStripe(body, `t=${t},v1=${sig}`, secret, 300, now + 600_000));
  assert.ok(!verifyStripe(body, '', secret));
});
