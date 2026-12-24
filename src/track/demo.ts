// Testfahrt für daheim: sucht in einem Skigebiet einen Lift und den Weg über echte Pisten zurück zu seiner Talstation.
// Reine Rechnung ohne React, damit sie testbar bleibt.
import type { Point } from './analyse';

export type Way = { path: [number, number][] };
export type Ride = Way & { lo: number; hi: number; name: string | null };
export type Trip = { path: [number, number][]; at: number[]; top: number; lo: number; hi: number }; // at: Meter ab Start, top: Meter an der Bergstation

const gap = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]) * 111195;

/** Kürzester Weg bergab von a nach b. Pisten sind in den Daten von oben nach unten gezeichnet, Übergänge dürfen bis 45 m weit sein. */
function descend(runs: Way[], a: [number, number], b: [number, number]): [number, number][] | null {
  const node: [number, number][] = [], next: number[] = [], CELL = 0.0006, grid = new Map<string, number[]>();
  const key = (p: [number, number], x = 0, y = 0) => `${Math.floor(p[0] / CELL) + x}:${Math.floor(p[1] / CELL) + y}`;
  for (const { path } of runs) path.forEach((p, i) => {
    // lange gerade Stücke teilen, sonst fehlen Punkte zum Abbiegen
    const q = path[i + 1], n = q ? Math.max(1, Math.ceil(gap(p, q) / 40)) : 1;
    for (let k = 0; k < n; k++) {
      const v: [number, number] = q ? [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n] : p, id = node.push(v) - 1;
      next.push(q ? id + 1 : -1);
      const c = key(v), list = grid.get(c); if (list) list.push(id); else grid.set(c, [id]);
    }
  });
  const near = (p: [number, number], reach: number) => {
    const out: number[] = [], r = Math.ceil(reach / 45);
    for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (const i of grid.get(key(p, x, y)) ?? []) if (gap(p, node[i]) <= reach) out.push(i);
    return out;
  };
  const cost = new Float64Array(node.length).fill(Infinity), from = new Int32Array(node.length).fill(-1), goal = new Set(near(b, 160));
  const heap: [number, number][] = [];
  const push = (c: number, i: number) => { heap.push([c, i]); let k = heap.length - 1; while (k) { const u = (k - 1) >> 1; if (heap[u][0] <= heap[k][0]) break; [heap[u], heap[k]] = [heap[k], heap[u]]; k = u; } };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) { heap[0] = last; for (let k = 0; ;) { const l = 2 * k + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } }
    return top;
  };
  for (const i of near(a, 160)) { cost[i] = gap(a, node[i]) * 2; push(cost[i], i); }
  while (heap.length) {
    const [c, i] = pop();
    if (c > cost[i]) continue;
    if (goal.has(i)) { const out = [b]; for (let k = i; k >= 0; k = from[k]) out.push(node[k]); out.push(a); return out.reverse(); }
    const go = (j: number, w: number) => { if (c + w < cost[j]) { cost[j] = c + w; from[j] = i; push(cost[j], j); } };
    if (next[i] >= 0) go(next[i], gap(node[i], node[next[i]]));
    for (const j of near(node[i], 45)) if (j !== i) go(j, 15 + gap(node[i], node[j]) * 3);
  }
  return null;
}

/** Lift hinauf und Piste hinunter. null, wenn sich im Gebiet keine passende Runde findet. */
export function plan(lifts: Ride[], runs: Way[]): Trip | null {
  const long = (p: [number, number][]) => p.reduce((n, x, i) => (i ? n + gap(p[i - 1], x) : 0), 0);
  const list = lifts.filter((l) => l.hi - l.lo >= 200).map((l) => ({ ...l, len: long(l.path) })).filter((l) => l.len > 700 && l.len < 3800).sort((a, b) => b.hi - b.lo - (a.hi - a.lo));
  for (const l of list.slice(0, 12)) {
    const down = descend(runs, l.path[l.path.length - 1], l.path[0]), far = down && long(down);
    if (!down || !far || far > l.len * 3.2 || far < l.len * 0.9) continue;
    const path = [...l.path, ...down.slice(1)], at = [0];
    for (let i = 1; i < path.length; i++) at.push(at[i - 1] + gap(path[i - 1], path[i]));
    return { path, at, top: at[l.path.length - 1], lo: l.lo, hi: l.hi };
  }
  return null;
}

const WAIT = 40, LIFT = 5, SKI = 11; // s Pause oben und unten, m/s im Lift und auf der Piste
/** Wo man nach „s“ Sekunden der Testfahrt ist. Nach jeder Runde geht es wieder zum Lift. */
export function rideAt(trip: Trip, s: number): Omit<Point, 't'> & { heading: number; lap: number } {
  const total = trip.at[trip.at.length - 1], up = trip.top / LIFT, down = (total - trip.top) / SKI, lap = 2 * WAIT + up + down;
  const n = Math.floor(s / lap), r = s - n * lap;
  let d = 0, speed = 0;
  if (r < WAIT) d = 0;
  else if (r < WAIT + up) { d = (r - WAIT) * LIFT; speed = LIFT; }
  else if (r < 2 * WAIT + up) d = trip.top;
  else { const f = r - 2 * WAIT - up; d = trip.top + f * SKI; speed = SKI + 3 * Math.sin(f / 7); }
  let i = 1;
  while (i < trip.at.length - 1 && trip.at[i] < d) i++;
  const a = trip.path[i - 1], b = trip.path[i], u = Math.min(1, Math.max(0, (d - trip.at[i - 1]) / Math.max(1e-6, trip.at[i] - trip.at[i - 1])));
  const h = d <= trip.top ? d / trip.top : 1 - (d - trip.top) / (total - trip.top);
  return {
    lng: a[0] + (b[0] - a[0]) * u, lat: a[1] + (b[1] - a[1]) * u, alt: trip.lo + (trip.hi - trip.lo) * h, speed, lap: n,
    heading: ((Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI + 360) % 360,
  };
}
