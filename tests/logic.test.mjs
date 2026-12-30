import test from 'node:test'; import assert from 'node:assert/strict';
import * as L from '../logic.js';
const A = () => ({ m: 0, gaps: [], first: null, last: null, seen: 0 });
const P = (lat, lon, t, acc = 8) => ({ lat, lon, t: t * 1000, acc });
test('durchgehendes GPS summiert die Strecke', () => { const a = A(); for (let i = 0; i <= 100; i++) L.addFix(a, P(50 + i * 0.0002, 8, 1 + i)); assert.ok(Math.abs(a.m - 2224) < 30); assert.equal(a.gaps.length, 0); });
test('Stehen erzeugt keine Kilometer', () => { const a = A(); for (let i = 0; i < 300; i++) L.addFix(a, P(50 + (i % 2) * 0.00005, 8, 1 + i)); assert.equal(a.m, 0); });
test('gesperrtes Handy ergibt eine Lücke', () => { const a = A(); L.addFix(a, P(50, 8, 1)); L.addFix(a, P(50.1, 8, 1800)); assert.equal(a.gaps.length, 1); assert.equal(a.m, 0); });
test('Lange Ampel ist keine Lücke', () => { const a = A(); for (let i = 0; i < 200; i++) L.addFix(a, P(50, 8, 1 + i)); L.addFix(a, P(50.0002, 8, 202)); assert.equal(a.gaps.length, 0); assert.ok(a.m > 20); });
test('GPS-Sprung wird verworfen', () => { const a = A(); L.addFix(a, P(50, 8, 1)); L.addFix(a, P(50.1, 8, 3)); assert.equal(a.m, 0); });
test('Betrag nur beim Privatauto', () => { assert.equal(L.tripAmount({ km: 42.3 }, { owner: 'privat', rate: .3 }), 12.69); assert.equal(L.tripAmount({ km: 42.3 }, { owner: 'arbeitgeber' }), 0); });
test('Monate', () => { assert.equal(L.shiftMonth('2026-12', 1), '2027-01'); assert.equal(L.shiftMonth('2027-01', -1), '2026-12'); });
test('Leasing und Aufteilung', () => {
  const s = { readings: [{ vid: 1, date: '2027-01-01', km: 10 }, { vid: 1, date: '2027-02-01', km: 2510 }], trips: [{ vid: 1, type: 'g', km: 400, start: +new Date(2027, 0, 5) }, { vid: 1, type: 'l', km: 900, start: +new Date(2027, 0, 9) }, { vid: 1, type: 'l', km: 50, start: +new Date(2027, 1, 1, 9) }] };
  const p = L.periods(s, 1)[0]; assert.deepEqual([p.total, p.biz, p.long, p.rest], [2500, 400, 900, 1200]);
  const l = L.lease(s, { id: 1, kmYear: 30000, leaseStart: '2027-01-01', leaseEnd: '2029-12-31', leaseStartKm: 10 });
  assert.ok(Math.abs(l.diff + 47.9) < 1); assert.equal(l.total, 90000);
});
test('CSV entschärft Formeln', () => { assert.match(L.csv([{ start: 0, end: 0, type: 'g', from: '=1+1', to: 'a;b', purpose: '', km: 1, vid: 1 }], []), /'=1\+1;"a;b"/); });
test('Summen getrennt nach Art', () => { assert.deepEqual(L.stats([{ type: 'g', km: 10.1, start: 0, end: 6e5 }, { type: 'l', km: 5.2, start: 0, end: 3e5 }]), { g: 10.1, p: 5.2, km: 15.3, n: 2, min: 15 }); });
