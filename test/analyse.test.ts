import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse, gpx, pack, parseGpx, unpack } from '../src/track/analyse.ts';
import { fakeDay } from './fakeDay.ts';

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} statt etwa ${b}`);

test('erkennt Lifte und Abfahrten trotz Rauschen und Gegenhang', () => {
  const { segments, stats } = analyse(fakeDay());
  assert.deepEqual(segments.map((s) => s.kind), ['lift', 'run', 'lift', 'run', 'lift', 'run']);
  near(stats.down, 1500, 45);
  near(segments[0].vert, 500, 12);
  near(segments[0].seconds, 420, 45); // Anstehzeit zählt nicht mit
  near(segments[1].seconds, 270, 45);
  assert.equal(stats.missing, 0);
});
test('ein einzelner GPS-Sprung wird kein Rekord', () => {
  const day = fakeDay();
  const top = analyse(day).stats.top;
  near(top, 7, 1);
  day[290] = { ...day[290], lat: day[290].lat + 0.05, speed: 60 };
  day[295] = { ...day[295], speed: 44 };
  near(analyse(day).stats.top, top, 0.6);
});
test('erholt sich, wenn der erste Punkt falsch ist', () => {
  const day = fakeDay();
  day[0] = { ...day[0], lat: 48.2, lng: 16.3 };
  assert.equal(analyse(day).stats.runs, 3);
});
test('ohne Höhendaten kein Absturz und keine erfundenen Lifte', () => {
  const { segments, stats } = analyse(fakeDay(0, false));
  assert.equal(segments.length, 0);
  assert.equal(stats.top, 0);
});
test('nur stehen ergibt nichts', () => {
  assert.equal(analyse(fakeDay().slice(0, 95)).segments.length, 0);
  assert.equal(analyse([]).stats.runs, 0);
});
test('Lücken werden gemeldet', () => {
  const day = fakeDay();
  assert.ok(analyse([...day.slice(0, 100), ...day.slice(200)]).stats.missing >= 290);
});
test('Speichern verliert nichts Wesentliches', () => {
  const day = fakeDay(), back = unpack(pack(day));
  assert.equal(back.length, day.length);
  near(back.at(-1)!.lat, day.at(-1)!.lat, 1e-5);
  assert.deepEqual(analyse(back).stats.runs, 3);
  assert.deepEqual(unpack(pack([])), []);
  assert.equal(unpack(pack(fakeDay(0, false)))[5].alt, null);
  console.log('7 h bei 3 s:', Math.round((pack(day).length / day.length) * 8400 / 1024), 'KB');
});
test('GPX: eigener Export und fremde Schreibweisen', () => {
  const day = fakeDay(), back = parseGpx(gpx(day, 'Test'));
  assert.equal(back.length, day.length);
  assert.equal(analyse(back).stats.runs, 3);
  const other = `<trkpt lon='12.5' lat='47.1'>\n<ele> 1500.4 </ele><time>2026-01-02T09:00:00Z</time><extensions><gpxtpx:speed>8.5</gpxtpx:speed></extensions></trkpt>
    <trkpt lat="47.2" lon="12.5"><time>2026-01-02T09:00:01Z</time></trkpt><trkpt lat="47.2" lon="12.5"></trkpt><trkpt lat="1" lon="2"/>
    <trkpt lat="47.3" lon="12.6"><time>2026-01-02T09:00:05Z</time></trkpt>`;
  const p = parseGpx(other);
  assert.deepEqual(p.map((x) => [x.lat, x.lng, x.alt, x.speed]), [[47.1, 12.5, 1500.4, 8.5], [47.3, 12.6, null, null]]);
  assert.deepEqual(parseGpx('kein gpx'), []);
});
