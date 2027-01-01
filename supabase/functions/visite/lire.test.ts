import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lire } from './lire.ts';
const l = (b: unknown, o = 'https://mvtrixrecords.fr', ua = 'Mozilla/5.0 (iPhone) Safari/604.1') => lire(o, ua, JSON.stringify(b));
test('visite simple', () => assert.deepEqual(l({ p: '/rendez-vous/?de=x', r: 'www.google.com', a: 'telephone' }), { page: '/rendez-vous', source: 'google.com', appareil: 'telephone' }));
test('lien marqué', () => assert.equal(l({ p: '/', s: 'Instagram' })?.source, 'instagram'));
test('même site', () => assert.equal(l({ p: '/', r: 'mvtrixrecords.fr' })?.source, 'interne'));
test('e-mail masqué', () => assert.equal(l({ p: '/u/a@b.fr' })?.page, '/u/:id'));
test('refusés', () => {
  assert.equal(l({ p: '/gestion/' }), null);
  assert.equal(l({ p: '/' }, 'https://releve-missions.fr'), null);
  assert.equal(l({ p: '/' }, ''), null);
  assert.equal(l({ p: '/' }, undefined, 'Googlebot/2.1'), null);
});
