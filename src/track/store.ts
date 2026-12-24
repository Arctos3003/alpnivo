// Laufende Aufzeichnung und gespeicherte Skitage. Außerhalb von React, damit der Hintergrunddienst schreiben kann.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import type { LocationObject } from 'expo-location';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { analyse, pack, parseGpx, unpack, type Day, type Point, type Stats } from './analyse';
import { allow, follow } from '../gps';
import { pretend } from '../locate';
import { demoTrip, describe } from '../nearby';
import * as background from './background';
import { rideAt } from './demo';

export type Saved = { id: string; start: number; end: number; stats: Stats; area?: string | null; cloud?: string; test?: boolean };
type State = {
  status: 'loading' | 'idle' | 'starting' | 'recording' | 'interrupted';
  day: Day | null; since: number; background: boolean; saved: Saved[]; problem: string | null;
  weak: number | null; // m, solange das GPS für die Aufzeichnung zu ungenau ist
  test: boolean; // Testfahrt: nichts davon wird gespeichert oder geteilt
};

// Mit Vorsilbe, weil unter arctos3003.github.io auch andere Apps denselben Speicher benutzen.
const LIVE = 'alpnivo:lauf', LIST = 'alpnivo:tage', DAY = 'alpnivo:tag:';
const CHUNK = 20; // Punkte pro Schreibvorgang. Bei einem Absturz fehlt höchstens eine Minute.
const STEP = 3; // s zwischen zwei Punkten
const SHARP = 40; // m, ungenauere Punkte würden Höhenmeter und Tempo verfälschen
const FAST = 10; // so viel schneller als in echt läuft die Testfahrt

let state: State = { status: 'loading', day: null, since: 0, background: false, saved: [], problem: null, weak: null, test: false };
let points: Point[] = [], written = 0, chunks = 0;
let watch: (() => void) | null = null;
let demo: ReturnType<typeof setInterval> | null = null, testDay: Day | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const subs = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; subs.forEach((f) => f()); };

export const useTrack = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);

export const current = () => state;
/** Verbindung zum Konto. sync.ts trägt hier ein, was nach Änderungen passieren soll. */
export const bridge = {
  changed: () => {},
  removed: (_cloud: string) => {},
  fetch: async (_cloud: string): Promise<string | null> => null,
};

let queue: Promise<unknown> = Promise.resolve();
/** Schreibvorgänge nacheinander ausführen, sonst überholen sie sich. */
const serial = <T,>(job: () => Promise<T>) => {
  const p = queue.then(job);
  queue = p.catch(() => {});
  return p;
};
const FULL = 'Der Speicher ist voll. Lösche alte Skitage, sonst geht dieser Tag verloren.';

function flush() {
  if (state.test || points.length === written) return Promise.resolve();
  const part = points.slice(written), n = chunks++;
  written = points.length;
  return serial(async () => {
    await AsyncStorage.setItem(`${LIVE}:${n}`, pack(part));
    await AsyncStorage.setItem(LIVE, JSON.stringify({ since: state.since, chunks: n + 1 }));
  }).catch(() => set({ problem: FULL }));
}

function receive(list: LocationObject[]) {
  if (state.status !== 'recording' || state.test) return;
  for (const { coords: c, timestamp } of list) {
    const t = timestamp / 1000, last = points.at(-1);
    if ((c.accuracy ?? 0) > SHARP) { const weak = Math.round(c.accuracy! / 10) * 10; if ((!last || t - last.t > 60) && weak !== state.weak) set({ weak }); continue; }
    if (state.weak !== null) set({ weak: null });
    if (last && t - last.t < STEP - 0.5) continue;
    points.push({
      t, lng: c.longitude, lat: c.latitude,
      alt: c.altitude !== null && (c.altitudeAccuracy ?? 0) <= 40 ? c.altitude : null,
      speed: c.speed !== null && c.speed >= 0 ? c.speed : null,
    });
  }
  if (points.length - written >= CHUNK) flush();
  digest();
}
function digest() {
  timer ??= setTimeout(() => { timer = null; if (state.status === 'recording') set({ day: analyse(points) }); }, 2000);
}

async function run(before: State['status']) {
  set({ status: 'starting', problem: null, weak: null });
  try {
    if (!(await allow())) {
      set({ status: before, problem: 'Ohne Standortfreigabe geht es nicht. Erlaube sie in den Einstellungen für diese App oder Website.' });
      return;
    }
    const inBackground = await background.available();
    set({ status: 'recording', background: inBackground, since: state.since || Date.now() / 1000 });
    if (inBackground) {
      background.listen(receive);
      await background.start();
    } else {
      watch = await follow(
        true,
        (l) => { if (state.problem !== FULL && state.problem) set({ problem: null }); receive([l]); },
        () => set({ problem: 'Gerade kein GPS-Signal.' }),
      );
      await activateKeepAwakeAsync('skitag').catch(() => set({ problem: 'Der Bildschirm lässt sich nicht wach halten. Stell die automatische Sperre aus.' }));
    }
  } catch {
    await halt();
    set({ status: before, problem: 'Die Aufzeichnung konnte nicht starten.' });
  }
}
async function halt() {
  watch?.();
  watch = null;
  background.listen(null);
  await background.stop().catch(() => {});
  await deactivateKeepAwake('skitag').catch(() => {});
}

export const start = async () => {
  if (state.status !== 'idle') return;
  points = []; written = chunks = 0;
  set({ day: null, since: 0 });
  await run('idle');
};
/** Spielt im Lieblingsgebiet eine Fahrt nach, damit man alles auch daheim ausprobieren kann. */
export async function startTest(prefer: string[]) {
  if (state.status !== 'idle') return;
  set({ status: 'starting', problem: null, weak: null });
  const trip = await demoTrip(prefer).catch(() => null);
  if (!trip) { set({ status: 'idle', problem: 'Die Testfahrt konnte nicht laden. Prüf deine Internetverbindung.' }); return; }
  points = []; written = chunks = 0; testDay = null;
  const since = Math.round(Date.now() / 1000), real = Date.now();
  set({ status: 'recording', test: true, background: false, day: null, since });
  const tick = () => {
    const s = ((Date.now() - real) / 1000) * FAST, p = rideAt(trip, s);
    if (p.lap >= 3) { if (demo) clearInterval(demo); demo = null; return; }
    pretend([p.lng, p.lat], p.heading);
    for (let x = (points.at(-1)?.t ?? since - STEP) - since + STEP; x <= s; x += STEP) { const { lng, lat, alt, speed } = rideAt(trip, x); points.push({ t: since + x, lng, lat, alt, speed }); }
    digest();
  };
  tick();
  demo = setInterval(tick, 250);
}
export const resume = () => (state.status === 'interrupted' ? run('interrupted') : undefined);
export const dismiss = () => set({ problem: null });

async function store(raw: Point[]): Promise<Saved | null> {
  const day = analyse(raw), { stats, points: kept } = day;
  const area = await describe(day).then((d) => d.area).catch(() => null);
  const id = String(Math.round(kept[0].t));
  const entry: Saved = { id, start: Math.round(kept[0].t), end: kept.at(-1)!.t, stats, area, cloud: state.saved.find((s) => s.id === id)?.cloud };
  const saved = [entry, ...state.saved.filter((s) => s.id !== entry.id)].sort((a, b) => b.start - a.start);
  try {
    await serial(async () => {
      await AsyncStorage.setItem(DAY + entry.id, pack(kept));
      await AsyncStorage.setItem(LIST, JSON.stringify(saved));
    });
  } catch { return null; }
  set({ saved });
  bridge.changed();
  return entry;
}
/** Übernimmt einen Skitag aus einer GPX-Datei. Wirft eine lesbare Meldung, wenn das nicht geht. */
export async function importGpx(text: string): Promise<Saved> {
  const list = parseGpx(text);
  if (list.length < 10) throw new Error('In dieser Datei ist keine Aufzeichnung mit Uhrzeiten. Exportiere sie in der anderen App als GPX.');
  const entry = await store(list);
  if (!entry) throw new Error(FULL);
  return entry;
}

/** Beendet den Tag. Gibt den gespeicherten Tag zurück oder null, wenn nichts Brauchbares aufgezeichnet wurde. */
export async function finish(): Promise<Saved | null> {
  if (state.test) {
    if (demo) clearInterval(demo);
    demo = null;
    pretend(null);
    const day = points.length >= 10 ? analyse(points) : null, area = day && (await describe(day).then((d) => d.area).catch(() => null));
    points = []; testDay = day;
    set({ status: 'idle', test: false, day: null, since: 0 });
    return day && { id: 'test', test: true, start: Math.round(day.points[0].t), end: day.points.at(-1)!.t, stats: day.stats, area };
  }
  await halt();
  await flush();
  if (points.length < 10) { await clear(); set({ status: 'idle', day: null, since: 0 }); return null; }
  const entry = await store(points);
  if (!entry) { set({ status: 'interrupted', problem: FULL }); return null; } // die laufenden Stücke bleiben erhalten
  await clear();
  set({ status: 'idle', day: null, since: 0 });
  return entry;
}
const clear = () => serial(async () => {
  await AsyncStorage.multiRemove([LIVE, ...Array.from({ length: chunks }, (_, i) => `${LIVE}:${i}`)]);
  points = []; written = chunks = 0;
});

export async function load(id: string): Promise<Day> {
  if (id === 'test' && testDay) return testDay;
  let text = await AsyncStorage.getItem(DAY + id);
  const cloud = state.saved.find((s) => s.id === id)?.cloud;
  if (text === null && cloud) {
    text = await bridge.fetch(cloud);
    if (text) AsyncStorage.setItem(DAY + id, text).catch(() => {}); // nächstes Mal auch ohne Netz
  }
  if (text === null) throw new Error('missing');
  return analyse(unpack(text));
}
export const pointsOf = (id: string) => AsyncStorage.getItem(DAY + id);
/** Ersetzt die Liste nach dem Abgleich und räumt Spuren gelöschter Tage weg. */
export function replace(saved: Saved[]) {
  const gone = state.saved.filter((s) => !saved.some((n) => n.id === s.id)).map((s) => DAY + s.id);
  saved = [...saved].sort((a, b) => b.start - a.start);
  set({ saved });
  return serial(async () => { await AsyncStorage.setItem(LIST, JSON.stringify(saved)); if (gone.length) await AsyncStorage.multiRemove(gone); }).catch(() => set({ problem: FULL }));
}
export async function remove(id: string) {
  const cloud = state.saved.find((s) => s.id === id)?.cloud;
  await replace(state.saved.filter((s) => s.id !== id));
  if (cloud) bridge.removed(cloud);
}

(async () => {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(LIST)) ?? '[]');
    const live = JSON.parse((await AsyncStorage.getItem(LIVE)) ?? 'null');
    if (live) {
      chunks = live.chunks;
      const parts = await Promise.all(Array.from({ length: chunks }, (_, i) => AsyncStorage.getItem(`${LIVE}:${i}`)));
      points = parts.flatMap((s) => unpack(s ?? ''));
      written = points.length;
      set({ status: 'interrupted', saved, since: live.since, day: analyse(points) });
    } else set({ status: 'idle', saved });
    bridge.changed();
  } catch {
    set({ status: 'idle', problem: 'Gespeicherte Skitage konnten nicht gelesen werden.' });
  }
})();

AppState.addEventListener('change', (s) => {
  if (state.status !== 'recording') return;
  if (s !== 'active') flush();
  // Browser geben die Bildschirmsperre frei, sobald die Seite in den Hintergrund geht.
  else if (!state.background) activateKeepAwakeAsync('skitag').catch(() => {});
});
