// Findet zu einem Standort die nächste Piste oder den nächsten Lift. Damit bekommen Abfahrten Namen.
import { areaOf, areas, find, title, waysOf } from './data';
import type { Day, Segment } from './track/analyse';
import { plan, type Ride, type Trip, type Way } from './track/demo';
import type { Area } from './types';

type Line = { id: string; kind: 'r' | 'l'; a: number[]; b: number[] };
const CELL = 0.01;
let grid: Promise<Map<string, Line[]>> | null = null;
const key = (x: number, y: number) => `${Math.floor(x / CELL)}:${Math.floor(y / CELL)}`;

const load = () => (grid ??= import('../data/geo.json').then((m) => {
  const out = new Map<string, Line[]>();
  for (const f of (m.default as any).features) {
    const g = f.geometry;
    for (const path of g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [])
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i], line: Line = { id: f.properties.id, kind: f.properties.k, a, b };
        const n = Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) / (CELL / 3)) || 1, used = new Set<string>();
        for (let j = 0; j <= n; j++) used.add(key(a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n));
        for (const k of used) { const list = out.get(k); if (list) list.push(line); else out.set(k, [line]); }
      }
  }
  return out;
}).catch((e) => { grid = null; throw e; }));

function closest(g: Map<string, Line[]>, lng: number, lat: number, kind: 'r' | 'l' | null, reach: number) {
  const kx = 111195 * Math.cos((lat * Math.PI) / 180), ky = 111195;
  let best: string | null = null, least = reach;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
    for (const l of g.get(key(lng + dx * CELL, lat + dy * CELL)) ?? []) {
      if (kind && l.kind !== kind) continue;
      const ax = (l.a[0] - lng) * kx, ay = (l.a[1] - lat) * ky, bx = (l.b[0] - lng) * kx, by = (l.b[1] - lat) * ky;
      const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / (vx * vx + vy * vy || 1)));
      const d = Math.hypot(ax + t * vx, ay + t * vy);
      if (d < least) { least = d; best = l.id; }
    }
  return best;
}
const label = (id: string) => { const i = find(id); return !i || title(i) === 'Piste ohne Namen' ? null : title(i); };

/** Eine Runde für die Testfahrt: zuerst in den Lieblingsgebieten, sonst im größten Gebiet, in dem sich eine findet */
export async function demoTrip(prefer: string[]): Promise<Trip | null> {
  const lines = new Map<string, [number, number][][]>();
  for (const f of ((await import('../data/geo.json')).default as any).features) {
    const g = f.geometry, paths = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    lines.set(f.properties.id, [...(lines.get(f.properties.id) ?? []), ...paths]);
  }
  const chosen = prefer.map((id) => areas.find((a) => a.id === id)).filter((a): a is Area => !!a);
  for (const a of [...chosen, ...areas.slice(0, 20)]) {
    const w = waysOf(a), rides: Ride[] = w.lifts.flatMap((l) => (l.lo === null || l.hi === null ? [] : (lines.get(l.id) ?? []).map((path) => ({ path, lo: l.lo!, hi: l.hi!, name: l.name }))));
    const trip = plan(rides, w.runs.flatMap((r): Way[] => (lines.get(r.id) ?? []).map((path) => ({ path }))));
    if (trip) return trip;
  }
  return null;
}

/** „Piste 21 Streif“, wenn jemand höchstens 45 m daneben steht */
export async function placeAt(lng: number, lat: number) {
  const id = closest(await load(), lng, lat, null, 45);
  return id ? label(id) : null;
}

function votes(g: Map<string, Line[]>, day: Day, s: Segment) {
  const n = new Map<string, number>(), step = Math.max(1, Math.floor((s.to - s.from) / 24));
  let total = 0;
  for (let i = s.from; i <= s.to; i += step) {
    total++;
    const id = closest(g, day.points[i].lng, day.points[i].lat, s.kind === 'lift' ? 'l' : 'r', 55);
    if (id) n.set(id, (n.get(id) ?? 0) + 1);
  }
  return { n, total };
}
/** Namen der Lifte und Pisten eines Skitags und das Skigebiet, in dem er stattfand */
export async function describe(day: Day): Promise<{ names: (string | null)[]; area: string | null }> {
  const g = await load(), regions = new Map<string, number>();
  const names = day.segments.map((s) => {
    const { n, total } = votes(g, day, s);
    let best: string | null = null, most = 0;
    for (const [id, v] of n) {
      const item = find(id), area = item && areaOf(item)?.name;
      if (area) regions.set(area, (regions.get(area) ?? 0) + v);
      if (v > most && label(id)) { most = v; best = id; }
    }
    return best && most / total >= 0.34 ? label(best) : null;
  });
  return { names, area: [...regions].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null };
}
