import raw from '../data/index.json';
import type { Area, Box, Item, Lift, Run } from './types';

const data = raw as { built: string; areas: Area[]; runs: Run[]; lifts: Lift[] };
export const built = data.built;
export const areas = data.areas;
export const runs = data.runs;
export const lifts = data.lifts;

// "Zürs", "zurs" und "zuers" sollen dasselbe finden.
export const fold = (s: string) =>
  s.toLowerCase().replace(/ß/g, 'ss').replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const byId = new Map<string, Item>();
for (const value of data.areas) byId.set(value.id, { kind: 'area', value });
for (const value of data.runs) byId.set(value.id, { kind: 'run', value });
for (const value of data.lifts) byId.set(value.id, { kind: 'lift', value });
export const find = (id: string) => byId.get(id) ?? null;

export const title = (i: Item) => {
  if (i.kind === 'area' || i.kind === 'tour') return i.value.name;
  const { name, ref } = i.value;
  if (name) return ref && !name.includes(ref) ? `${ref} ${name}` : name;
  if (ref) return i.kind === 'run' ? `Piste ${ref}` : `${i.value.type} ${ref}`;
  return i.kind === 'run' ? 'Piste ohne Namen' : i.value.type;
};
export const areaOf = (i: Item) => {
  if (i.kind === 'area' || i.kind === 'tour' || !i.value.area) return null;
  const a = byId.get(i.value.area);
  return a?.kind === 'area' ? a.value : null;
};
export const km = (a: Area) => a.km.blau + a.km.rot + a.km.schwarz + a.km.route;

const entry = (item: Item) => {
  const name = fold(title(item));
  return { item, name, all: `${name} ${fold(areaOf(item)?.name ?? '')}` };
};
const searchable = [...byId.values()].filter((i) => i.kind === 'area' || i.kind === 'tour' || i.value.name || i.value.ref).map(entry);

let tours: Promise<void> | null = null;
/** Skitouren kommen erst dazu, wenn sie in den Einstellungen eingeschaltet werden. */
export const loadTours = () => (tours ??= import('../data/touren.json').then((m) => {
  for (const f of (m.default as any).features) {
    const p = f.properties, box: Box = [180, 90, -180, -90];
    for (const [x, y] of f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.coordinates.flat()) {
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    }
    const item: Item = { kind: 'tour', value: { id: p.id, name: p.n, len: p.len, lo: p.lo, hi: p.hi, steep: p.steep, effort: p.d, box } };
    byId.set(p.id, item);
    if (p.n !== 'Skitour') searchable.push(entry(item));
  }
}).catch((e) => { tours = null; throw e; }));

export function search(query: string, withTours = false, limit = 30): Item[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: { item: Item; score: number }[] = [];
  for (const s of searchable) {
    if (!words.every((w) => s.all.includes(w)) || (s.item.kind === 'tour' && !withTours)) continue;
    let score = s.item.kind === 'area' ? 0 : 10;
    if (s.name === words.join(' ')) score -= 6;
    else if (s.name.startsWith(words[0])) score -= 3;
    else if (!s.name.includes(words[0])) score += 8;
    hits.push({ item: s.item, score });
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map((h) => h.item);
}
