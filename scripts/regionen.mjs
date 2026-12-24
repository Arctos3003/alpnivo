// Ordnet Skigebiete, Pisten, Lifte und Skitouren den Bezirken zu. Läuft nach import-openskidata.mjs (npm run data).
// data/bezirke.json enthält die Grenzen. Aufgeführt sind nur Bezirke, in denen es Pisten oder Lifte gibt.
import { readFileSync, writeFileSync } from 'node:fs';

const { bezirke } = JSON.parse(readFileSync('data/bezirke.json', 'utf8'));
const index = JSON.parse(readFileSync('data/index.json', 'utf8')), tours = JSON.parse(readFileSync('data/touren.json', 'utf8'));
const boxes = bezirke.map((b) => b.rings.flat().reduce((o, [x, y]) => [Math.min(o[0], x), Math.min(o[1], y), Math.max(o[2], x), Math.max(o[3], y)], [180, 90, -180, -90]));
const inside = (ring, x, y) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};
const exact = ([x, y]) => bezirke.findIndex((b, i) => x >= boxes[i][0] && x <= boxes[i][2] && y >= boxes[i][1] && y <= boxes[i][3] && b.rings.some((r) => inside(r, x, y)));
const nearest = ([x, y]) => {
  let best = 0, least = Infinity;
  bezirke.forEach((b, i) => { for (const [a, c] of b.rings.flat()) { const d = Math.hypot((a - x) * 0.68, c - y); if (d < least) { least = d; best = i; } } });
  return best;
};
const mid = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];

// Ein Skigebiet zählt zu jedem Bezirk, in dem mindestens ein Siebtel seiner Pisten und Lifte liegt.
const ways = [...index.runs, ...index.lifts], votes = new Map(), own = new Map();
for (const w of ways) {
  const at = mid(w.box), i = exact(at);
  own.set(w, i);
  if (w.area && i >= 0) { const v = votes.get(w.area) ?? new Map(); v.set(i, (v.get(i) ?? 0) + 1); votes.set(w.area, v); }
}
const home = new Map();
for (const a of index.areas) {
  let found = votes.get(a.id);
  if (!found) { // Teilgebiete eines Verbunds haben keine eigenen Pisten, dann zählt, was in ihrem Rahmen liegt
    found = new Map();
    for (const w of ways) { const [x, y] = mid(w.box), i = own.get(w); if (i >= 0 && x >= a.box[0] && x <= a.box[2] && y >= a.box[1] && y <= a.box[3]) found.set(i, (found.get(i) ?? 0) + 1); }
  }
  const v = [...found].sort((p, q) => q[1] - p[1]), sum = v.reduce((n, p) => n + p[1], 0), at = mid(a.box);
  a.b = v.length ? v.filter((p, i) => !i || p[1] >= sum / 7).map((p) => p[0]) : [exact(at) >= 0 ? exact(at) : nearest(at)];
  home.set(a.id, a.b);
}
// Pisten jenseits der Staatsgrenze gehören zum Bezirk ihres Skigebiets, sonst zum nächstgelegenen.
for (const w of ways) w.b = own.get(w) >= 0 ? own.get(w) : home.get(w.area)?.[0] ?? nearest(mid(w.box));
for (const f of tours.features) {
  const line = (f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.coordinates.flat()), p = line[line.length >> 1], i = exact(p);
  f.properties.b = i >= 0 ? i : nearest(p);
}
index.bezirke = bezirke.map((b) => ({ n: b.name, l: b.land }));
writeFileSync('data/index.json', JSON.stringify(index));
writeFileSync('data/touren.json', JSON.stringify(tours));
const used = new Set([...ways, ...index.areas].flatMap((x) => x.b));
console.log(`${bezirke.length} Bezirke, davon ohne Pisten: ${bezirke.filter((_, i) => !used.has(i)).map((b) => b.name).join(', ') || 'keiner'}`);
