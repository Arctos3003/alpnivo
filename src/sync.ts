// Gleicht die Skitage auf dem Gerät mit dem Konto ab. Das Gerät ist immer zuerst dran, damit alles auch ohne Netz geht.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { cloud, db, listeners } from './cloud';
import { createStore } from './store';
import { bridge, current, pointsOf, replace, type Saved } from './track/store';

const GONE = 'alpnivo:weg'; // im Konto noch zu löschende Tage
const store = createStore<{ busy: boolean; failed: boolean; at: number }>({ busy: false, failed: false, at: 0 });
export const useSync = store.use;

type Row = { id: string; started_at: string; ended_at: string; area: string | null; runs: number; lifts: number; dist: number; down: number; top: number; skiing: number; riding: number; missing: number };
const COLUMNS = 'id,started_at,ended_at,area,runs,lifts,dist,down,top,skiing,riding,missing';
const whole = (n: number, most: number) => Math.min(most, Math.max(0, Math.round(n)));
const toRow = (d: Saved) => ({
  started_at: new Date(d.start * 1000).toISOString(), ended_at: new Date(Math.min(Math.ceil(d.end), d.start + 172_000) * 1000).toISOString(), area: d.area?.replace(/[<>]/g, '').slice(0, 120) ?? null,
  runs: whole(d.stats.runs, 300), lifts: whole(d.stats.lifts, 300), dist: whole(d.stats.dist, 600_000), down: whole(d.stats.down, 60_000),
  top: Math.min(46, Math.max(0, +d.stats.top.toFixed(2))), skiing: whole(d.stats.skiing, 172_800), riding: whole(d.stats.riding, 172_800), missing: whole(d.stats.missing, 172_800),
});
const fromRow = (r: Row): Saved => {
  const start = Math.round(Date.parse(r.started_at) / 1000);
  return { id: String(start), start, end: Date.parse(r.ended_at) / 1000, area: r.area, cloud: r.id, stats: { runs: r.runs, lifts: r.lifts, dist: r.dist, down: r.down, top: r.top, skiing: r.skiing, riding: r.riding, missing: r.missing } };
};
const ok = <T,>({ data, error }: { data: T; error: unknown }) => { if (error) throw error; return data; };

let running: Promise<void> | null = null, again = false;
export const sync = (): Promise<void> => {
  if (running) { again = true; return running; }
  return (running = run().then(() => store.set({ failed: false, at: Date.now() })).catch(() => store.set({ failed: true })).finally(() => {
    running = null;
    store.set({ busy: false });
    if (again) { again = false; sync(); }
  }));
};
async function run() {
  const user = cloud().id;
  if (!user || current().status === 'loading') return;
  store.set({ busy: true });
  const gone: string[] = JSON.parse((await AsyncStorage.getItem(GONE)) ?? '[]');
  if (gone.length) { ok(await db.from('days').delete().in('id', gone)); await AsyncStorage.removeItem(GONE); }

  const rows: Row[] = [];
  for (let from = 0; ; from += 500) {
    const part = ok(await db.from('days').select(COLUMNS).eq('user_id', user).order('started_at').range(from, from + 499)) as Row[];
    rows.push(...part);
    if (part.length < 500) break;
  }
  const byStart = new Map(rows.map((r) => [fromRow(r).id, r]));
  for (const d of current().saved.filter((x) => !x.cloud)) {
    const known = byStart.get(d.id);
    const id = known?.id ?? (ok(await db.from('days').insert(toRow(d)).select('id').single()) as { id: string }).id;
    const points = await pointsOf(d.id);
    if (points) {
      // Neu anlegen oder, wenn der Upload beim letzten Mal mittendrin abbrach, ergänzen
      const { error } = await db.from('tracks').insert({ day_id: id, points });
      if (error && error.code !== '23505') throw error;
    }
    if (cloud().id !== user) return;
    await replace(current().saved.map((x) => (x.id === d.id ? { ...x, cloud: id } : x)));
    if (!known) byStart.set(d.id, { ...toRow(d), id });
  }
  if (cloud().id !== user) return;
  // Was im Konto fehlt, wurde auf einem anderen Gerät gelöscht. Was hier fehlt, kommt dazu.
  const ids = new Set([...byStart.values()].map((r) => r.id)), here = current().saved.filter((d) => !d.cloud || ids.has(d.cloud));
  const have = new Set(here.map((d) => d.id));
  const extra = [...byStart.values()].map(fromRow).filter((d) => !have.has(d.id));
  if (extra.length || here.length !== current().saved.length) await replace([...here, ...extra]);
}

/** Beim Abmelden verschwinden gesicherte Tage vom Gerät. Sie liegen im Konto. */
export const unsynced = () => current().saved.filter((d) => !d.cloud).length;
export const forget = () => replace(current().saved.filter((d) => !d.cloud));
/** Nach dem Löschen des Kontos bleiben die Tage auf dem Gerät, gelten aber wieder als nicht gesichert. */
export const detach = async () => { await AsyncStorage.removeItem(GONE); await replace(current().saved.map(({ cloud: _, ...d }) => d)); };

bridge.changed = () => { sync(); };
bridge.removed = async (id) => {
  const list: string[] = JSON.parse((await AsyncStorage.getItem(GONE)) ?? '[]');
  await AsyncStorage.setItem(GONE, JSON.stringify([...list, id]));
  sync();
};
bridge.fetch = async (id) => (ok(await db.from('tracks').select('points').eq('day_id', id).maybeSingle()) as { points: string } | null)?.points ?? null;
listeners.add(() => { sync(); });
AppState.addEventListener('change', (s) => { if (s === 'active' && cloud().id) sync(); });
