// Eigener Standort auf der Karte, auch ohne laufende Aufzeichnung.
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { createStore } from './store';

export type Here = { at: [number, number]; acc: number; alt: number | null; heading: number | null; t: number };
type State = { on: boolean; follow: boolean; here: Here | null; problem: string | null };
const store = createStore<State>({ on: false, follow: false, here: null, problem: null });
export const useLocate = store.use;
export const where = () => store.get().here;

let watch: Location.LocationSubscription | null = null, compass: ((e: Event) => void) | null = null, turn = 0;

/** Blickrichtung aus dem Kompass. iPhones verlangen dafür eine eigene Erlaubnis, die nur nach einem Tippen erscheint. */
async function startCompass() {
  if (Platform.OS !== 'web' || compass || typeof DeviceOrientationEvent === 'undefined') return;
  const ask = (DeviceOrientationEvent as any).requestPermission as undefined | (() => Promise<string>);
  if (ask && (await ask().catch(() => 'denied')) !== 'granted') return;
  compass = (e) => {
    const o = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
    const raw = o.webkitCompassHeading ?? (o.absolute && o.alpha !== null ? 360 - o.alpha : null);
    const now = Date.now(), here = store.get().here;
    if (raw === null || !here || now - turn < 150) return;
    turn = now;
    const heading = (raw + (window.screen.orientation?.angle ?? 0)) % 360;
    if (here.heading === null || Math.abs(((heading - here.heading + 540) % 360) - 180) > 2) store.set({ here: { ...here, heading } });
  };
  window.addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', compass);
}

export async function locate() {
  if (store.get().on) { startCompass(); store.set({ follow: !store.get().follow }); return; } // nach autoLocate fehlt am iPhone noch der Kompass
  store.set({ on: true, follow: true, problem: null });
  const compassReady = startCompass(); // muss vor dem ersten await laufen, sonst zählt es am iPhone nicht als Tippen
  try {
    const p = await Location.requestForegroundPermissionsAsync();
    if (!p.granted) throw new Error('denied');
    await compassReady;
    watch = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 3 },
      ({ coords: c, timestamp }) => {
        const old = store.get().here, moving = (c.speed ?? 0) > 1.2 && c.heading !== null && c.heading >= 0;
        store.set({ problem: null, here: { at: [c.longitude, c.latitude], acc: c.accuracy ?? 30, alt: c.altitude, t: timestamp, heading: compass ? old?.heading ?? null : moving ? c.heading : old?.heading ?? null } });
      },
      () => store.set({ problem: 'Gerade kein GPS-Signal.' }),
    );
    if (!store.get().on) halt();
  } catch {
    halt();
    store.set({ on: false, follow: false, problem: 'Ohne Standortfreigabe geht es nicht. Erlaube sie in den Einstellungen für diese App oder Website.' });
  }
}
/** Beim Öffnen: Ist der Standort schon erlaubt, erscheint der blaue Punkt von selbst. Ohne Erlaubnis wird nicht gefragt. */
export async function autoLocate() {
  const p = await Location.getForegroundPermissionsAsync().catch(() => null);
  if (p?.granted && !store.get().on) { await locate(); store.set({ follow: false, problem: null }); }
}
function halt() {
  watch?.remove();
  watch = null;
  if (compass) { window.removeEventListener('deviceorientationabsolute', compass); window.removeEventListener('deviceorientation', compass); compass = null; }
}
export const stopLocate = () => { halt(); store.set({ on: false, follow: false, here: null }); };
export const unfollow = () => { if (store.get().follow) store.set({ follow: false }); };
export const clearProblem = () => store.set({ problem: null });
