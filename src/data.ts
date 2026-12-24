import raw from '../data/index.json';
import type { Area, Item, Lift, Run } from './types';

const data = raw as { built: string; areas: Area[]; runs: Run[]; lifts: Lift[] };
export const built = data.built;
export const areas = data.areas;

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
  if (i.kind === 'area') return i.value.name;
  const { name, ref } = i.value;
  if (name) return ref && !name.includes(ref) ? `${ref} ${name}` : name;
  if (ref) return i.kind === 'run' ? `Piste ${ref}` : `${i.value.type} ${ref}`;
  return i.kind === 'run' ? 'Piste ohne Namen' : i.value.type;
};
export const areaOf = (i: Item) => {
  if (i.kind === 'area' || !i.value.area) return null;
  const a = byId.get(i.value.area);
  return a?.kind === 'area' ? a.value : null;
};
export const km = (a: Area) => a.km.blau + a.km.rot + a.km.schwarz + a.km.route;

const searchable = [...byId.values()]
  .filter((i) => i.kind === 'area' || i.value.name || i.value.ref)
  .map((item) => {
    const name = fold(title(item));
    return { item, name, all: `${name} ${fold(areaOf(item)?.name ?? '')}` };
  });

export function search(query: string, limit = 30): Item[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: { item: Item; score: number }[] = [];
  for (const s of searchable) {
    if (!words.every((w) => s.all.includes(w))) continue;
    let score = s.item.kind === 'area' ? 0 : 10;
    if (s.name === words.join(' ')) score -= 6;
    else if (s.name.startsWith(words[0])) score -= 3;
    else if (!s.name.includes(words[0])) score += 8;
    hits.push({ item: s.item, score });
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map((h) => h.item);
}
