// Lieblings-Skigebiete, Startgebiet und ausgeblendete Bezirke. Liegt auf dem Gerät und, mit Konto, auch dort:
// Am iPhone haben Safari und die App am Home-Bildschirm getrennte Speicher.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cloud, db, listeners } from './cloud';
import { areas, districts } from './data';
import { createStore } from './store';

type Places = {
  ready: boolean;
  stars: string[]; // Skigebiete, in der Reihenfolge der Auswahl
  start: string | null; // Skigebiet, bei dem die Karte öffnet. Sonst der Überblick über die Favoriten.
  off: string[]; // ausgeblendete Bezirke
};
const KEY = 'alpnivo:gebiete', OLD = 'alpnivo:favoriten';
const store = createStore<Places>({ ready: false, stars: [], start: null, off: [] });
export const usePlaces = store.use;
const panel = createStore<{ open: 'stars' | 'districts' | null }>({ open: null });
export const usePanel = panel.use;
export const openPlaces = (open: 'stars' | 'districts' | null) => panel.set({ open });
export const places = store.get;
let at = 0, user: string | null = null; // letzte Änderung (ms) und das Konto, mit dem dieser Stand abgeglichen ist

const known = new Set(areas.map((a) => a.id)), names = new Set(districts.map((d) => d.n));
const list = (x: unknown, ok: Set<string>) => (Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === 'string' && ok.has(v)))] : []);
const read = (x: any) => ({ stars: list(x.stars, known), start: known.has(x.start) ? (x.start as string) : null, off: list(x.off, names) });
const keep = () => { const { stars, start, off } = store.get(); AsyncStorage.setItem(KEY, JSON.stringify({ stars, start, off, at, user })).catch(() => {}); };

let wait: ReturnType<typeof setTimeout> | undefined;
function change(next: Partial<Places>) {
  store.set(next);
  at = Date.now();
  keep();
  clearTimeout(wait);
  wait = setTimeout(() => { syncPlaces(); }, 1200);
}
export const toggleStar = (id: string) => {
  const { stars, start } = store.get(), had = stars.includes(id);
  change({ stars: had ? stars.filter((x) => x !== id) : [...stars, id], ...(had && start === id ? { start: null } : {}) });
};
/** Das Startgebiet gehört immer auch zu den Favoriten. */
export const setStart = (id: string | null) => { const { stars } = store.get(); change({ start: id, ...(id && !stars.includes(id) ? { stars: [...stars, id] } : {}) }); };
export const showDistricts = (which: string[], on: boolean) => { const { off } = store.get(); change({ off: on ? off.filter((d) => !which.includes(d)) : [...new Set([...off, ...which])] }); };

/** Der neuere Stand gewinnt. Beim ersten Anmelden auf einem Gerät kommen die Favoriten von beiden Seiten zusammen. */
export async function syncPlaces() {
  const id = cloud().id;
  if (!id || !store.get().ready) return;
  try {
    const { data, error } = await db.from('prefs').select('favourites,start_area,hidden,updated_at').eq('user_id', id).maybeSingle();
    if (error || cloud().id !== id) return;
    const theirs = data && { ...read({ stars: data.favourites, start: data.start_area, off: data.hidden }), at: Date.parse(data.updated_at) }, mine = store.get();
    let push = !theirs && (mine.stars.length > 0 || mine.off.length > 0);
    if (theirs && user !== id) {
      const stars = [...new Set([...theirs.stars, ...mine.stars])];
      push = stars.length > theirs.stars.length;
      store.set({ stars, start: theirs.start ?? mine.start, off: theirs.off });
      at = push ? Date.now() : theirs.at;
    } else if (theirs && theirs.at > at) { store.set({ stars: theirs.stars, start: theirs.start, off: theirs.off }); at = theirs.at; }
    else if (theirs && theirs.at < at) push = true;
    user = id;
    keep();
    if (!push) return;
    const { stars, start, off } = store.get();
    await db.from('prefs').upsert({ user_id: id, favourites: stars, start_area: start, hidden: off, updated_at: new Date(at).toISOString() });
  } catch { /* ohne Netz: beim nächsten Öffnen */ }
}
/** Beim Abmelden. Der Stand liegt im Konto. */
export async function forgetPlaces() { clearTimeout(wait); store.set({ stars: [], start: null, off: [] }); at = 0; user = null; keep(); }
listeners.add(() => { syncPlaces(); });

(async () => {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null');
    if (saved) { at = +saved.at || 0; user = saved.user ?? null; store.set(read(saved)); }
    else store.set({ stars: list(JSON.parse((await AsyncStorage.getItem(OLD)) ?? '[]'), known) });
  } catch { /* dann eben ohne Favoriten */ }
  store.set({ ready: true });
  syncPlaces();
})();
