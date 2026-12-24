import type { Point } from '../src/track/analyse.ts';

/** Künstlicher Skitag mit GPS-Rauschen. Reproduzierbar, weil der Zufall fest ist. */
export function fakeDay(t0 = 1766563200, withAltitude = true) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const pts: Point[] = [];
  let t = t0, d = 0, h = 1300; // d = Meter bergwärts
  const go = (seconds: number, dist: number, vert: number, wave = 0) => {
    const n = Math.round(seconds / 3), d0 = d, h0 = h;
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      d = d0 + dist * k; h = h0 + vert * k;
      t += 3;
      const side = wave * Math.sin(k * 40);
      pts.push({
        t, lat: 47.42 + (d + rnd() * 3) / 111195, lng: 12.37 + (side + rnd() * 3) / 75200,
        alt: withAltitude ? h + rnd() * 5 : null, speed: Math.abs(dist / seconds) + Math.abs(rnd()) * 0.5,
      });
    }
  };
  for (let r = 0; r < 3; r++) {
    go(300, 0, 0); // anstehen
    go(420, 1600, 500); // Lift
    go(120, 0, 0); // oben stehen
    go(120, -800, -250, 20); // Abfahrt
    go(20, -60, 10); // kleiner Gegenhang, zählt nicht als Lift
    go(130, -740, -260, 20);
  }
  return pts;
}
