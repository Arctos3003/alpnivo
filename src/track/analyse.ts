// Wertet einen Skitag aus. Reine Rechnung ohne React, damit sie testbar bleibt.

/** t = Sekunden seit 1970, alt und speed (m/s) fehlen auf manchen Geräten. */
export type Point = { t: number; lng: number; lat: number; alt: number | null; speed: number | null };
export type Segment = {
  kind: 'lift' | 'run'; from: number; to: number; // Indizes in der bereinigten Punktliste
  start: number; seconds: number; dist: number; vert: number; top: number;
};
export type Stats = { runs: number; lifts: number; dist: number; down: number; top: number; skiing: number; riding: number; missing: number };
export type Day = { points: Point[]; segments: Segment[]; stats: Stats };

const TURN = 25; // ab so vielen Metern gilt ein Richtungswechsel in der Höhe als echt
const EDGE = 5; // Anstehen und Herumstehen an den Enden abschneiden
const MAX_SPEED = 45; // m/s, darüber ist es ein GPS-Fehler
const GAP = 60; // s ohne Punkt gilt als Lücke

export function metres(a: Point, b: Point) {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371008.8;
}
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

export function clean(raw: Point[]): Point[] {
  const out: Point[] = [];
  let skipped = 0;
  for (const p of raw) {
    const last = out.at(-1);
    if (last) {
      const dt = p.t - last.t;
      if (dt <= 0) continue;
      // Nach mehreren „Ausreißern“ in Folge war eher der letzte gute Punkt falsch.
      if (metres(last, p) / dt > MAX_SPEED && skipped < 3) { skipped++; continue; }
    }
    skipped = 0;
    out.push(p);
  }
  return out;
}

function smoothAltitude(p: Point[]): (number | null)[] {
  return p.map((_, i) => {
    const near: number[] = [];
    for (let j = Math.max(0, i - 3); j <= Math.min(p.length - 1, i + 3); j++)
      if (p[j].alt !== null && Math.abs(p[j].t - p[i].t) <= 30) near.push(p[j].alt!);
    return near.length ? median(near) : null;
  });
}

function topSpeed(p: Point[], from: number, to: number) {
  const v: number[] = [];
  for (let i = from + 1; i <= to; i++) {
    const dt = p[i].t - p[i - 1].t;
    if (dt > GAP) continue;
    v.push(p[i].speed ?? metres(p[i - 1], p[i]) / dt);
  }
  let top = v.length && v.length < 3 ? Math.min(...v) : 0;
  // Median aus drei Werten: Ein einzelner Messfehler wird nicht zum Rekord.
  for (let i = 1; i < v.length - 1; i++) top = Math.max(top, median([v[i - 1], v[i], v[i + 1]]));
  return Math.min(top, MAX_SPEED);
}

export function analyse(raw: Point[]): Day {
  const points = clean(raw);
  const alt = smoothAltitude(points);
  const segments: Segment[] = [];

  // Wendepunkte der Höhe suchen. Jeder Anstieg dazwischen ist ein Lift, jeder Abstieg eine Abfahrt.
  const turns: number[] = [];
  let lo = -1, hi = -1, dir = 0;
  alt.forEach((h, i) => {
    if (h === null) return;
    if (lo < 0) { lo = hi = i; return; }
    if (h < alt[lo]!) lo = i;
    if (h > alt[hi]!) hi = i;
    if (dir >= 0 && alt[hi]! - h >= TURN) { turns.push(hi); dir = -1; lo = i; }
    else if (dir <= 0 && h - alt[lo]! >= TURN) { turns.push(lo); dir = 1; hi = i; }
  });
  if (dir) turns.push(dir > 0 ? hi : lo);

  for (let k = 1; k < turns.length; k++) {
    let from = turns[k - 1], to = turns[k];
    const a = alt[from]!, b = alt[to]!;
    for (let i = from; i < to; i++) if (alt[i] !== null && Math.abs(alt[i]! - a) <= EDGE) from = i; else if (alt[i] !== null && Math.abs(alt[i]! - a) > TURN) break;
    for (let i = to; i > from; i--) if (alt[i] !== null && Math.abs(alt[i]! - b) <= EDGE) to = i; else if (alt[i] !== null && Math.abs(alt[i]! - b) > TURN) break;
    let dist = 0;
    for (let i = from + 1; i <= to; i++) dist += metres(points[i - 1], points[i]);
    segments.push({
      kind: b > a ? 'lift' : 'run', from, to, start: points[from].t, seconds: points[to].t - points[from].t,
      dist, vert: Math.abs(b - a), top: topSpeed(points, from, to),
    });
  }

  const runs = segments.filter((s) => s.kind === 'run'), lifts = segments.filter((s) => s.kind === 'lift');
  const sum = (l: Segment[], k: 'dist' | 'vert' | 'seconds') => l.reduce((x, s) => x + s[k], 0);
  let missing = 0;
  for (let i = 1; i < points.length; i++) if (points[i].t - points[i - 1].t > GAP) missing += points[i].t - points[i - 1].t;
  return {
    points, segments,
    stats: {
      runs: runs.length, lifts: lifts.length, dist: sum(runs, 'dist'), down: sum(runs, 'vert'),
      top: Math.max(0, ...runs.map((s) => s.top)), skiing: sum(runs, 'seconds'), riding: sum(lifts, 'seconds'), missing,
    },
  };
}

// Kompakt speichern: Unterschiede als ganze Zahlen, sonst ist der Speicher im Browser schnell voll.
export function pack(points: Point[]): string {
  let t = 0, x = 0, y = 0;
  return points.map((p) => {
    const nt = Math.round(p.t), nx = Math.round(p.lng * 1e5), ny = Math.round(p.lat * 1e5);
    const row = [nt - t, nx - x, ny - y, p.alt === null ? '' : Math.round(p.alt), p.speed === null ? '' : Math.round(p.speed * 10)].join(',');
    t = nt; x = nx; y = ny;
    return row;
  }).join(';');
}
export function unpack(s: string): Point[] {
  if (!s) return [];
  let t = 0, x = 0, y = 0;
  return s.split(';').map((row) => {
    const [dt, dx, dy, alt, speed] = row.split(',');
    t += +dt; x += +dx; y += +dy;
    return { t, lng: x / 1e5, lat: y / 1e5, alt: alt === '' ? null : +alt, speed: speed === '' ? null : +speed / 10 };
  });
}

export function gpx(points: Point[], name: string) {
  const rows = points.map((p) =>
    `<trkpt lat="${p.lat.toFixed(5)}" lon="${p.lng.toFixed(5)}">${p.alt === null ? '' : `<ele>${Math.round(p.alt)}</ele>`}<time>${new Date(p.t * 1000).toISOString()}</time></trkpt>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="ski-app" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name><trkseg>\n${rows.join('\n')}\n</trkseg></trk></gpx>\n`;
}

/** Liest GPX aus anderen Apps. Punkte ohne Uhrzeit sind für Tempo und Dauer unbrauchbar und fallen weg. */
export function parseGpx(text: string): Point[] {
  const out: Point[] = [];
  for (const [, attrs, body] of text.matchAll(/<(?:\w+:)?trkpt\b([^>]*[^/>])>([\s\S]*?)<\/(?:\w+:)?trkpt>/g)) {
    const attr = (n: string) => Number(attrs.match(new RegExp(`\\b${n}\\s*=\\s*["']([^"']+)["']`))?.[1] ?? NaN);
    const tag = (n: string) => body.match(new RegExp(`<(?:\\w+:)?${n}>\\s*([^<]+?)\\s*<`))?.[1];
    const lat = attr('lat'), lng = attr('lon'), t = Date.parse(tag('time') ?? '') / 1000;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(t)) continue;
    const alt = Number(tag('ele') ?? NaN), speed = Number(tag('speed') ?? NaN);
    out.push({ t, lng, lat, alt: Number.isFinite(alt) ? alt : null, speed: Number.isFinite(speed) && speed >= 0 ? speed : null });
  }
  out.sort((a, b) => a.t - b.t);
  let last = -Infinity;
  return out.filter((p) => p.t - last >= 2.5 && ((last = p.t), true)); // so dicht wie die eigene Aufzeichnung
}
