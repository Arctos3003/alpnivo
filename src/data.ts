import raw from '../data/index.json';
import type { Area, Box, Item, Lift, Run } from './types';

const data = raw as { built: string; areas: Area[]; runs: Run[]; lifts: Lift[]; bezirke: { n: string; l: string }[] };
export const built = data.built;
export const areas = data.areas;
export const runs = data.runs;
export const lifts = data.lifts;
export const districts = data.bezirke;
/** Bundesländer mit ihren Bezirken und der Zahl der Skigebiete, die meisten zuerst */
const used = new Set([...data.areas.flatMap((a) => a.b), ...data.runs.map((r) => r.b), ...data.lifts.map((l) => l.b)]);
/** Bezirke, in denen es etwas zu sehen gibt */
export const skiDistricts = districts.filter((_, i) => used.has(i)).map((d) => d.n);
export const lands = [...new Set(districts.map((d) => d.l))].map((name) => ({
  name,
  list: districts.flatMap((d, i) => (d.l === name && used.has(i) ? [{ name: d.n, count: areas.filter((a) => a.b.includes(i)).length }] : [])).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de')),
  count: areas.filter((a) => a.b.some((i) => districts[i].l === name)).length,
})).sort((a, b) => b.count - a.count);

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
const within = (b: Box, a: Area) => { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2; return x >= a.box[0] && x <= a.box[2] && y >= a.box[1] && y <= a.box[3]; };
/** Pisten und Lifte eines Skigebiets. Bei Teilgebieten wie Lech/Zürs hängen sie in den Daten am großen Verbund, dann zählt die Lage. */
export function waysOf(area: Area) {
  const own = lifts.filter((l) => l.area === area.id), pick = own.length * 2 >= area.lifts ? (w: Run | Lift) => w.area === area.id : (w: Run | Lift) => within(w.box, area);
  return { runs: runs.filter(pick), lifts: lifts.filter(pick) };
}
/** Bezirke, zu denen etwas zählt. Pisten gehören auch zu den Bezirken ihres Skigebiets, sonst würden Gebiete zerschnitten. */
export const districtsOf = (i: Item) => (i.kind === 'area' ? i.value.b : [i.value.b, ...(areaOf(i)?.b ?? [])]).map((x) => districts[x].n);
/** Ist etwas sichtbar, wenn die Bezirke in „off“ ausgeblendet sind? Favoriten bleiben immer sichtbar. */
export function visible(i: Item, off: string[], stars: string[]) {
  if (!off.length) return true;
  if (districtsOf(i).some((d) => !off.includes(d))) return true;
  return stars.some((id) => { const s = byId.get(id); return s?.kind === 'area' && (i.kind === 'area' ? i.value.id === id : within(i.value.box, s.value)); });
}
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
    const item: Item = { kind: 'tour', value: { id: p.id, name: p.n, len: p.len, lo: p.lo, hi: p.hi, steep: p.steep, effort: p.d, box, b: p.b } };
    byId.set(p.id, item);
    if (p.n !== 'Skitour') searchable.push(entry(item));
  }
}).catch((e) => { tours = null; throw e; }));

/** hidden: Treffer, die nur fehlen, weil ihr Bezirk ausgeblendet ist */
export function search(query: string, { tours: withTours = false, off = [] as string[], stars = [] as string[], limit = 30 } = {}): { items: Item[]; hidden: Item[] } {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return { items: [], hidden: [] };
  const hits: { item: Item; score: number }[] = [];
  for (const s of searchable) {
    if (!words.every((w) => s.all.includes(w)) || (s.item.kind === 'tour' && !withTours)) continue;
    let score = s.item.kind === 'area' ? 0 : 10;
    if (s.name === words.join(' ')) score -= 6;
    else if (s.name.startsWith(words[0])) score -= 3;
    else if (!s.name.includes(words[0])) score += 8;
    hits.push({ item: s.item, score });
  }
  const items: Item[] = [], hidden: Item[] = [];
  for (const { item } of hits.sort((a, b) => a.score - b.score)) {
    if (!visible(item, off, stars)) hidden.push(item);
    else if (items.push(item) === limit) break;
  }
  return { items, hidden };
}
