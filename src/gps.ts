// Standort des Geräts. Im Browser direkt statt über expo-location: Die Bibliothek fragt dort beim Mitverfolgen nur den
// groben Standort ab, verschluckt Fehler und hält einen Zeitablauf, wie er drinnen vorkommt, für „nicht erlaubt“.
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export type Fix = Location.LocationObject;
const web = Platform.OS === 'web';
const convert = (p: GeolocationPosition): Fix => {
  const { latitude, longitude, altitude, accuracy, altitudeAccuracy, heading, speed } = p.coords;
  return { coords: { latitude, longitude, altitude, accuracy, altitudeAccuracy, heading, speed }, timestamp: p.timestamp };
};

/** Fragt bei Bedarf nach der Erlaubnis. Nur eine echte Ablehnung zählt als Nein. */
export async function allow(): Promise<boolean> {
  if (!web) return (await Location.requestForegroundPermissionsAsync()).granted;
  if (!('geolocation' in navigator)) return false;
  return new Promise((done) => navigator.geolocation.getCurrentPosition(() => done(true), (e) => done(e.code !== e.PERMISSION_DENIED), { enableHighAccuracy: false, maximumAge: 600_000, timeout: 12_000 }));
}
export const allowed = async () => (await Location.getForegroundPermissionsAsync().catch(() => null))?.granted ?? false;

/**
 * Verfolgt den Standort. precise: nur GPS, für die Aufzeichnung. Sonst kommt der grobe Standort aus WLAN und Mobilfunk dazu,
 * damit auch drinnen schnell etwas erscheint.
 */
export async function follow(precise: boolean, on: (l: Fix) => void, fail: () => void): Promise<() => void> {
  if (web) {
    const start = (enableHighAccuracy: boolean) => navigator.geolocation.watchPosition((p) => on(convert(p)), fail, { enableHighAccuracy, maximumAge: enableHighAccuracy ? 0 : 60_000, timeout: 30_000 });
    const ids = precise ? [start(true)] : [start(false), start(true)];
    return () => ids.forEach((id) => navigator.geolocation.clearWatch(id));
  }
  const start = (options: Location.LocationOptions) => Location.watchPositionAsync(options, on, fail);
  const list = [await start(precise ? { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 3000, distanceInterval: 0 } : { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 3 })];
  if (!precise) list.push(await start({ accuracy: Location.Accuracy.Low, timeInterval: 20_000, distanceInterval: 0 }));
  return () => list.forEach((s) => s.remove());
}
