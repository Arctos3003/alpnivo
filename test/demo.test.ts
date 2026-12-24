import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { analyse, type Point } from '../src/track/analyse.ts';
import { plan, rideAt, type Ride, type Way } from '../src/track/demo.ts';

const json = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const index = json('index'), geo = json('geo');
const byId = new Map<string, any>([...index.runs, ...index.lifts].map((w: any) => [w.id, w]));
function ways(box: number[]) {
  const e = { lifts: [] as Ride[], runs: [] as Way[] };
  for (const f of geo.features) {
    const w = byId.get(f.properties.id), g = f.geometry;
    if (!w || g.type === 'Polygon') continue;
    const x = (w.box[0] + w.box[2]) / 2, y = (w.box[1] + w.box[3]) / 2;
    if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) continue;
    for (const path of g.type === 'LineString' ? [g.coordinates] : g.coordinates) if (f.properties.k === 'l') e.lifts.push({ path, lo: w.lo, hi: w.hi, name: w.name }); else e.runs.push({ path });
  }
  return e;
}

test('Testfahrt findet in großen Skigebieten eine Runde und wird als Lift und Abfahrt erkannt', () => {
  let found = 0;
  const big = index.areas.slice(0, 40);
  for (const a of big) {
    const e = ways(a.box), trip = plan(e.lifts, e.runs);
    if (!trip) continue;
    found++;
    const pts: Point[] = [];
    let s = 0;
    for (; rideAt(trip, s).lap < 1; s += 3) { const { lng, lat, alt, speed } = rideAt(trip, s); pts.push({ t: 1766563200 + s, lng, lat, alt, speed }); }
    const { stats } = analyse(pts);
    assert.equal(stats.lifts, 1, a.name);
    assert.equal(stats.runs, 1, a.name);
    assert.ok(Math.abs(stats.down - (trip.hi - trip.lo)) < (trip.hi - trip.lo) * 0.15, `${a.name}: ${stats.down} statt ${trip.hi - trip.lo}`);
    assert.ok(stats.top < 20, a.name);
  }
  assert.ok(found >= big.length * 0.9, `nur ${found} von ${big.length}`);
});
test('jedes Skigebiet und jede Piste hat einen gültigen Bezirk', () => {
  const n = index.bezirke.length;
  for (const a of index.areas) assert.ok(a.b.length && a.b.every((i: number) => i >= 0 && i < n), a.name);
  for (const w of [...index.runs, ...index.lifts]) assert.ok(w.b >= 0 && w.b < n, w.id);
  const of = (name: string) => index.areas.find((a: any) => a.name === name).b.map((i: number) => index.bezirke[i].n);
  assert.deepEqual(of('KitzSki'), ['Kitzbühel']);
  assert.ok(of('Hochkar').includes('Scheibbs'));
});
