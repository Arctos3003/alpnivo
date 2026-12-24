// Eigener Standort auf der Karte, auch ohne laufende Aufzeichnung.
import { Platform } from 'react-native';
import { allow, allowed, follow, type Fix } from './gps';
import { createStore } from './store';

export type Here = { at: [number, number]; acc: number; alt: number | null; heading: number | null; t: number };
type State = { on: boolean; follow: boolean; here: Here | null; problem: string | null };
const store = createStore<State>({ on: false, follow: false, here: null, problem: null });
export const useLocate = store.use;
export const pickLocate = store.pick;
export const where = () => store.get().here;

const ROUGH = 60; // m, ab hier ist es kein GPS mehr, sondern WLAN oder Mobilfunk
let stop: (() => void) | null = null, pretending = false, compass: ((e: Event) => void) | null = null, turn = 0;

/** Blickrichtung aus dem Kompass. iPhones verlangen dafür eine eigene Erlaubnis, die nur nach einem Tippen erscheint. */
async function startCompass() {
  if (Platform.OS !== 'web' || compass || typeof DeviceOrientationEvent === 'undefined') return;
  const ask = (DeviceOrientationEvent as any).requestPermission as undefined | (() => Promise<string>);
  if (ask && (await ask().catch(() => 'denied')) !== 'granted') return;
  compass = (e) => {
    const o = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
    const raw = o.webkitCompassHeading ?? (o.absolute && o.alpha !== null ? 360 - o.alpha : null);
    const now = Date.now(), here = store.get().here;
    if (raw === null || !here || pretending || now - turn < 150) return;
    turn = now;
    const heading = (raw + (window.screen.orientation?.angle ?? 0)) % 360;
    if (here.heading === null || Math.abs(((heading - here.heading + 540) % 360) - 180) > 2) store.set({ here: { ...here, heading } });
  };
  window.addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', compass);
}

export async function locate(quiet = false) {
  if (store.get().on) { startCompass(); store.set({ follow: !store.get().follow }); return; } // nach autoLocate fehlt am iPhone noch der Kompass
  store.set({ on: true, follow: true, problem: null });
  const compassReady = startCompass(); // muss vor dem ersten await laufen, sonst zählt es am iPhone nicht als Tippen
  try {
    if (!(await allow())) throw new Error('denied');
    await compassReady;
    const end = await follow(false, accept, () => { if (!store.get().here) store.set({ problem: 'Noch kein Standort gefunden. Drinnen hilft es, WLAN einzuschalten oder ans Fenster zu gehen.' }); });
    if (!store.get().on) return end();
    stop = end;
    if (!quiet) setTimeout(() => { const h = store.get().here; if (h && !pretending && h.acc > ROUGH) store.set({ problem: `Dein Standort ist gerade nur auf etwa ${Math.round(h.acc / 10) * 10} m genau. Draußen wird er genauer.` }); }, 6000);
  } catch {
    halt();
    store.set({ on: false, follow: false, problem: 'Ohne Standortfreigabe geht es nicht. Erlaube sie in den Einstellungen für diese App oder Website.' });
  }
}
function accept({ coords: c, timestamp }: Fix) {
  if (pretending) return;
  const old = store.get().here, acc = c.accuracy ?? 30;
  // Ein grober Standort aus dem WLAN soll einen frischen genauen nicht verdrängen.
  if (old && acc > ROUGH && old.acc < acc * 0.7 && timestamp - old.t < 20_000) return;
  const moving = (c.speed ?? 0) > 1.2 && c.heading !== null && c.heading >= 0;
  store.set({ problem: null, here: { at: [c.longitude, c.latitude], acc, alt: c.altitude, t: timestamp, heading: compass ? old?.heading ?? null : moving ? c.heading : old?.heading ?? null } });
}
/** Für die Testfahrt: setzt den blauen Punkt an eine erfundene Stelle. null beendet das. */
export function pretend(at: [number, number] | null, heading: number | null = null) {
  if (at) { store.set({ here: { at, acc: 5, alt: null, heading, t: Date.now() }, ...(pretending ? {} : { follow: true }) }); pretending = true; return; }
  if (!pretending) return;
  pretending = false;
  store.set({ here: null, follow: false });
  if (stop) { stop(); stop = null; store.set({ on: false }); autoLocate(); } // sonst käme der echte Standort erst nach der nächsten Bewegung
}
/** Beim Öffnen: Ist der Standort schon erlaubt, erscheint der blaue Punkt von selbst. Ohne Erlaubnis wird nicht gefragt. */
export async function autoLocate() {
  if ((await allowed()) && !store.get().on) { await locate(true); store.set({ follow: false, problem: null }); }
}
function halt() {
  stop?.();
  stop = null;
  if (compass) { window.removeEventListener('deviceorientationabsolute', compass); window.removeEventListener('deviceorientation', compass); compass = null; }
}
export const stopLocate = () => { halt(); store.set({ on: false, follow: false, here: null }); };
export const unfollow = () => { if (store.get().follow) store.set({ follow: false }); };
export const clearProblem = () => store.set({ problem: null });
