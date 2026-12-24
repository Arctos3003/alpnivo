// Baut data/index.json (Suche) und data/geo.json (Karte) für Österreich aus OpenSkiData.
// Aufruf: npm run data   (höchstens einmal pro Tag, siehe Nutzungsbedingungen auf openskidata.org)
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, writeFileSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const COUNTRY = 'AT';
const CACHE = '.cache';
const BASE = 'https://tiles.openskimap.org/geojson/';
mkdirSync(CACHE, { recursive: true });
mkdirSync('data', { recursive: true });

async function download(name) {
  const file = `${CACHE}/${name}.geojson`;
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < 864e5) return file;
  const res = await fetch(`${BASE}${name}.geojson`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(`${file}.part`));
  renameSync(`${file}.part`, file);
  return file;
}

// Die Dateien enthalten ein Feature pro Zeile. Bricht laut ab, falls sich das ändert.
async function* features(file) {
  let n = 0;
  for await (const raw of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    if (!raw.startsWith('{"geometry"')) continue;
    const line = raw.replace(/(,|\]\})?\s*$/, (m) => (m.trim() === ',' ? '' : m));
    if (!line.includes(`"iso3166_1Alpha2":"${COUNTRY}"`)) { n++; continue; }
    const f = JSON.parse(line);
    n++;
    if (f.properties.places?.some((p) => p.iso3166_1Alpha2 === COUNTRY)) yield f;
  }
  if (n < 1000) throw new Error(`${file}: nur ${n} Features erkannt, Dateiformat prüfen`);
}

const R = 6371008.8, rad = Math.PI / 180;
const dist = (a, b) => {
  const x = (b[0] - a[0]) * rad * Math.cos(((a[1] + b[1]) / 2) * rad), y = (b[1] - a[1]) * rad;
  return Math.hypot(x, y) * R;
};
const lines = (g) =>
  g.type === 'LineString' ? [g.coordinates]
  : g.type === 'MultiLineString' || g.type === 'Polygon' ? g.coordinates
  : g.type === 'MultiPolygon' ? g.coordinates.flat() : [];
const bbox = (pts) => {
  const b = [180, 90, -180, -90];
  for (const [x, y] of pts) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  return b.map((v) => +v.toFixed(5));
};
const merge = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

// Länge, Höhenmeter, mittleres und steilstes Gefälle (über mindestens 100 m gemittelt).
function analyse(ls) {
  let len = 0, min = Infinity, max = -Infinity, steep = 0, fall = 0;
  for (const l of ls) {
    const d = [0];
    for (let i = 1; i < l.length; i++) d.push(d[i - 1] + dist(l[i - 1], l[i]));
    len += d.at(-1);
    for (const p of l) if (p.length > 2) { min = Math.min(min, p[2]); max = Math.max(max, p[2]); }
    if (l[0].length > 2) {
      fall += Math.abs(l[0][2] - l.at(-1)[2]);
      for (let i = 0, j = 0; i < l.length; i++) {
        while (j < l.length - 1 && d[j] - d[i] < 100) j++;
        if (d[j] - d[i] >= 100) steep = Math.max(steep, Math.abs(l[i][2] - l[j][2]) / (d[j] - d[i]));
      }
    }
  }
  const has = Number.isFinite(min);
  return {
    len: Math.round(len),
    lo: has ? Math.round(min) : null,
    hi: has ? Math.round(max) : null,
    avg: has && len ? Math.round((fall / len) * 100) : null,
    steep: steep ? Math.round(steep * 100) : null,
  };
}

// Douglas-Peucker mit rund 3 m Toleranz, damit die App klein bleibt.
function simplify(l, tol = 3) {
  if (l.length < 3) return l;
  const kx = Math.cos(l[0][1] * rad) * rad * R, ky = rad * R, keep = new Uint8Array(l.length);
  keep[0] = keep[l.length - 1] = 1;
  const stack = [[0, l.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const dx = (l[b][0] - l[a][0]) * kx, dy = (l[b][1] - l[a][1]) * ky, q = dx * dx + dy * dy;
    let best = tol, at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = (l[i][0] - l[a][0]) * kx, py = (l[i][1] - l[a][1]) * ky;
      const t = q ? Math.max(0, Math.min(1, (px * dx + py * dy) / q)) : 0;
      const e = Math.hypot(px - t * dx, py - t * dy);
      if (e > best) { best = e; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return l.filter((_, i) => keep[i]);
}
const slim = (l) => simplify(l).map((p) => [+p[0].toFixed(5), +p[1].toFixed(5)]);
const geometry = (g) => {
  const c = lines(g).map(slim).filter((l) => l.length > 1);
  if (g.type.includes('Polygon')) return { type: 'Polygon', coordinates: c.filter((l) => l.length > 3) };
  return c.length === 1 ? { type: 'LineString', coordinates: c[0] } : { type: 'MultiLineString', coordinates: c };
};

// In Österreich gibt es Blau, Rot, Schwarz und Skirouten. "novice" ist hier eine leichte blaue Piste.
const GRADE = { novice: 'blau', easy: 'blau', intermediate: 'rot', advanced: 'schwarz', expert: 'schwarz', freeride: 'route', extreme: 'route' };
const LIFT = {
  cable_car: 'Seilbahn', gondola: 'Gondelbahn', chair_lift: 'Sessellift', mixed_lift: 'Kombibahn',
  drag_lift: 'Schlepplift', 't-bar': 'Schlepplift', 'j-bar': 'Schlepplift', platter: 'Tellerlift',
  rope_tow: 'Seillift', magic_carpet: 'Förderband', funicular: 'Standseilbahn', railway: 'Bahn', rack_railway: 'Zahnradbahn',
};

const LAND = { Tyrol: 'Tirol', Styria: 'Steiermark', Carinthia: 'Kärnten', 'Upper Austria': 'Oberösterreich', 'Lower Austria': 'Niederösterreich', Vienna: 'Wien' };
// OSM hängt Namen gemeinsamer Abschnitte mit Komma aneinander. Der erste reicht.
const first = (name) => name?.split(/, |; ?/)[0].trim() || null;

const uid = (p, kind) => {
  const s = p.sources?.find((x) => x.type === 'openstreetmap') ?? p.sources?.[0];
  return `${kind}:${s ? s.id : p.id}`;
};
const [areaFile, runFile, liftFile] = await Promise.all(['ski_areas', 'runs', 'lifts'].map(download));

const areas = new Map();
for await (const f of features(areaFile)) {
  const p = f.properties;
  if (!p.name || !p.activities?.includes('downhill') || (p.status && p.status !== 'operating')) continue;
  areas.set(p.id, {
    id: uid(p, 'a'), name: first(p.name),
    region: [...new Set(p.places.filter((x) => x.iso3166_1Alpha2 === COUNTRY).map((x) => x.localized.en.region).filter(Boolean).filter((r) => r !== 'Bavaria').map((r) => LAND[r] ?? r))].sort().join(', ') || null,
    web: p.websites?.[0] ?? null, box: null, lo: null, hi: null,
    km: { blau: 0, rot: 0, schwarz: 0, route: 0 }, lifts: 0,
  });
}

const geo = [], runs = [], lifts = [], seen = new Set();
const grow = (p, box, a, fn) => {
  const own = (p.skiAreas ?? []).map((s) => areas.get(s.properties.id)).filter(Boolean);
  for (const s of own) {
    s.box = s.box ? merge(s.box, box) : box;
    if (a.lo !== null) { s.lo = Math.min(s.lo ?? a.lo, a.lo); s.hi = Math.max(s.hi ?? a.hi, a.hi); }
    fn(s);
  }
  return own[0]?.id ?? null;
};
function add(f, kind, extra, list, fn) {
  const p = f.properties, ls = lines(f.geometry), g = geometry(f.geometry);
  if (!ls.length || !g.coordinates.length) return;
  let id = uid(p, kind);
  for (let i = 2; seen.has(id); i++) id = `${uid(p, kind)}-${i}`;
  seen.add(id);
  const a = analyse(ls), area = f.geometry.type.includes('Polygon');
  if (area) Object.assign(a, { len: null, avg: null, steep: null }); // Umriss, keine Abfahrtslinie
  const box = bbox(ls.flat());
  const home = grow(p, box, a, (s) => fn(s, a));
  const item = { id, name: first(p.name), ref: p.ref ?? null, area: home, box, ...a, ...extra };
  list.push(item);
  geo.push({ type: 'Feature', geometry: g, properties: { id, k: kind, t: extra.grade ?? extra.type, n: [p.ref, first(p.name)].filter(Boolean).join(' ') } });
}

// Skitouren liegen in einer eigenen Datei, weil sie nur geladen werden, wenn man sie einschaltet.
const tours = [], tourSeen = new Set();
const EFFORT = { novice: 'leicht', easy: 'leicht', intermediate: 'mittel', advanced: 'schwer', expert: 'sehr schwer', freeride: 'schwer', extreme: 'sehr schwer' };
function addTour(f) {
  const p = f.properties, ls = lines(f.geometry), g = geometry(f.geometry), name = first(p.name), id = uid(p, 't');
  if (g.type === 'Polygon' || !g.coordinates.length || tourSeen.has(id)) return;
  tourSeen.add(id);
  const a = analyse(ls);
  if (a.len < 300) return;
  tours.push({ type: 'Feature', geometry: g, properties: { id, n: name ?? 'Skitour', len: a.len, lo: a.lo, hi: a.hi, steep: a.steep, d: EFFORT[p.difficulty] ?? null } });
}

for await (const f of features(runFile)) {
  const p = f.properties;
  if (p.uses?.includes('skitour') && !p.uses.includes('downhill') && (!p.status || p.status === 'operating')) addTour(f);
  if (!p.uses?.includes('downhill') || (p.status && p.status !== 'operating')) continue;
  const grade = GRADE[p.difficulty] ?? 'offen';
  add(f, 'r', { grade }, runs, (s, a) => { if (a.len && grade in s.km) s.km[grade] += a.len / 1000; });
}
for await (const f of features(liftFile)) {
  const p = f.properties;
  if ((p.status && p.status !== 'operating') || p.access === 'private') continue;
  add(f, 'l', { type: LIFT[p.liftType] ?? 'Lift', persons: p.occupancy ?? null, perHour: p.capacity ?? null, seconds: p.duration ?? null }, lifts, (s) => { s.lifts++; });
}

// Abschnitte derselben Piste zusammenfassen: gleiche Nummer, gleicher Name und nah beieinander.
// Ohne die Nähe würden in großen Verbünden verschiedene Pisten mit derselben Nummer verschmelzen.
function group(all) {
  const parent = all.map((_, i) => i);
  const root = (i) => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const near = (a, b) => a[0] - 0.004 < b[2] && b[0] - 0.004 < a[2] && a[1] - 0.003 < b[3] && b[1] - 0.003 < a[3];
  const keys = new Map();
  all.forEach((r, i) => {
    if (!r.name && !r.ref) return;
    const key = `${r.ref}|${r.name}`;
    keys.set(key, [...(keys.get(key) ?? []), i]);
  });
  for (const ids of keys.values())
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++)
      if (near(all[ids[a]].box, all[ids[b]].box)) parent[root(ids[b])] = root(ids[a]);
  const out = new Map(), idOf = new Map();
  all.forEach((r, i) => {
    const head = all[root(i)].id;
    idOf.set(r.id, head);
    out.set(head, [...(out.get(head) ?? []), r]);
  });
  const pick = (rs, k, fn) => { const v = rs.map((r) => r[k]).filter((x) => x !== null); return v.length ? fn(...v) : null; };
  const merged = [...out].map(([id, rs]) => {
    const len = rs.reduce((x, r) => x + (r.len ?? 0), 0), by = {};
    for (const r of rs) by[r.grade] = (by[r.grade] ?? 0) + (r.len ?? 1);
    const fall = rs.reduce((x, r) => x + (r.len ?? 0) * (r.avg ?? 0), 0);
    return {
      ...rs[0], id, area: rs.find((r) => r.area)?.area ?? null, box: rs.map((r) => r.box).reduce(merge), len: len || null,
      lo: pick(rs, 'lo', Math.min), hi: pick(rs, 'hi', Math.max), steep: pick(rs, 'steep', Math.max),
      avg: len ? Math.round(fall / len) : null, grade: Object.entries(by).sort((a, b) => b[1] - a[1])[0][0],
    };
  });
  return { merged, idOf };
}
const { merged, idOf } = group(runs);
for (const f of geo) f.properties.id = idOf.get(f.properties.id) ?? f.properties.id;

const list = [...areas.values()].filter((a) => a.box && a.lifts);
for (const a of list) for (const k in a.km) a.km[k] = +a.km[k].toFixed(1);
const total = (a) => Object.values(a.km).reduce((x, y) => x + y, 0);
list.sort((a, b) => total(b) - total(a));

const built = new Date().toISOString().slice(0, 10);
writeFileSync('data/index.json', JSON.stringify({ built, areas: list, runs: merged, lifts }));
writeFileSync('data/geo.json', JSON.stringify({ type: 'FeatureCollection', features: geo }));
writeFileSync('data/touren.json', JSON.stringify({ type: 'FeatureCollection', features: tours }));
console.log(`${tours.length} Skitouren, ${list.length} Skigebiete, ${merged.length} Pisten, ${lifts.length} Lifte (Stand ${built})`);
