// Malt das Gelände selbst: Schnee, blaue Schatten und Fels an steilen Stellen, oder die Hangneigung.
// Rechnet in einem Worker aus den Höhendaten, damit die Karte dabei nicht ruckelt.
import maplibregl from 'maplibre-gl';

const DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

// Als Text, weil Metro keine Worker-Dateien baut. Deshalb einfaches JavaScript ohne Importe.
const worker = `
const S = 256, O = 512;
let noise = null, sound = null;
function makeNoise() { // kachelbar, damit an den Kachelgrenzen keine Naht entsteht
  noise = new Float32Array(O * O);
  let amp = 0.5;
  for (const n of [8, 16, 32, 64, 128]) {
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; g[i] = v - Math.floor(v); }
    for (let y = 0; y < O; y++) for (let x = 0; x < O; x++) {
      const u = x / O * n, w = y / O * n, a = Math.floor(u), b = Math.floor(w), fu = u - a, fw = w - b;
      const a1 = (a + 1) % n, b1 = (b + 1) % n;
      noise[y * O + x] += amp * ((g[b * n + a] * (1 - fu) + g[b * n + a1] * fu) * (1 - fw) + (g[b1 * n + a] * (1 - fu) + g[b1 * n + a1] * fu) * fw);
    }
    amp *= 0.62;
  }
  let lo = 9, hi = -9;
  for (const v of noise) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < noise.length; i++) noise[i] = (noise[i] - lo) / (hi - lo) * 2 - 1;
}
// Manche Browser verfälschen im Privatmodus ausgelesene Pixel. Dann wären die Höhen Unsinn.
function honest() {
  const c = new OffscreenCanvas(8, 8), x = c.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < 64; i++) { x.fillStyle = 'rgb(' + (i * 3) + ',' + (i * 2 + 40) + ',' + (200 - i) + ')'; x.fillRect(i % 8, i >> 3, 1, 1); }
  const d = x.getImageData(0, 0, 8, 8).data;
  for (let i = 0; i < 64; i++) if (d[i * 4] !== i * 3 || d[i * 4 + 1] !== i * 2 + 40 || d[i * 4 + 2] !== 200 - i) return false;
  return true;
}
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// In den Höhendaten stecken Messfehler von mehreren Kilometern (z. B. bei Ischgl). Die wären sonst als Nadeln zu sehen.
function mend(a, limit) {
  let hits = 0;
  for (let round = 0; round < 3; round++) {
    let found = 0;
    const from = a.slice();
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const k = j * S + i, v = from[k];
      const edge = Math.max(i ? Math.abs(v - from[k - 1]) : 0, i < S - 1 ? Math.abs(v - from[k + 1]) : 0, j ? Math.abs(v - from[k - S]) : 0, j < S - 1 ? Math.abs(v - from[k + S]) : 0);
      if (edge < limit && v > -200 && v < 5000) continue;
      const near = [];
      for (let y = Math.max(0, j - 4); y <= Math.min(S - 1, j + 4); y++) for (let x = Math.max(0, i - 4); x <= Math.min(S - 1, i + 4); x++) near.push(from[y * S + x]);
      near.sort((p, q) => p - q);
      const m = near[near.length >> 1];
      if (Math.abs(v - m) > limit * 0.8 || v <= -200 || v >= 5000) { a[k] = m; found++; }
    }
    hits += found;
    if (!found) break;
  }
  return hits;
}
async function draw(job) {
  const img = await createImageBitmap(job.blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = new OffscreenCanvas(S, S), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  const pixels = x.getImageData(0, 0, S, S), p = pixels.data, a = new Float32Array(S * S);
  for (let k = 0; k < a.length; k++) a[k] = p[k * 4] * 256 + p[k * 4 + 1] + p[k * 4 + 2] / 256 - 32768;
  const fixed = mend(a, Math.max(45, 40075016.7 * 0.68 / 2 ** job.z / S * 3.2));
  if (job.mode === 'dem') {
    if (!fixed) return img;
    for (let k = 0; k < a.length; k++) { const v = a[k] + 32768; p[k * 4] = v >> 8; p[k * 4 + 1] = v & 255; p[k * 4 + 2] = (v % 1) * 256; }
    x.putImageData(pixels, 0, 0);
    return c.transferToImageBitmap();
  }
  const W = S + 4, h = new Float32Array(W * W);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) h[(j + 2) * W + i + 2] = a[j * S + i];
  // Rand linear fortsetzen, sonst sieht man die Kachelgrenzen
  for (let j = 2; j < S + 2; j++) { const r = j * W; for (const [e, s] of [[1, 1], [S + 2, -1]]) { h[r + e] = 2 * h[r + e + s] - h[r + e + 2 * s]; h[r + e - s] = 3 * h[r + e + s] - 2 * h[r + e + 2 * s]; } }
  for (let i = 0; i < W; i++) for (const [e, s] of [[1, 1], [S + 2, -1]]) { h[e * W + i] = 2 * h[(e + s) * W + i] - h[(e + 2 * s) * W + i]; h[(e - s) * W + i] = 3 * h[(e + s) * W + i] - 2 * h[(e + 2 * s) * W + i]; }
  const H = new Float32Array((O + 2) * (O + 2));
  for (let j = 0; j < O + 2; j++) for (let i = 0; i < O + 2; i++) {
    const u = (i - 0.5) / 2 + 1.5, w = (j - 0.5) / 2 + 1.5, a = Math.floor(u), b = Math.floor(w), fu = u - a, fw = w - b, k = b * W + a;
    H[j * (O + 2) + i] = (h[k] * (1 - fu) + h[k + 1] * fu) * (1 - fw) + (h[k + W] * (1 - fu) + h[k + W + 1] * fu) * fw;
  }
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (job.y + 0.5) / 2 ** job.z)));
  const cell = 40075016.7 * Math.cos(lat) / 2 ** job.z / O;
  const steepen = job.z >= 12 ? 1 : 1 + (12 - job.z) * 0.28; // von weit weg sind die Höhendaten geglättet
  const out = new ImageData(O, O), q = out.data, Lx = -0.56, Ly = 0.53, Lz = 0.64;
  for (let j = 0; j < O; j++) for (let i = 0; i < O; i++) {
    const k = (j + 1) * (O + 2) + i + 1, n = noise[j * O + i];
    const dx = (H[k + 1] - H[k - 1]) / (2 * cell) * steepen, dy = (H[k - O - 2] - H[k + O + 2]) / (2 * cell) * steepen;
    const g = Math.sqrt(dx * dx + dy * dy), len = Math.sqrt(g * g + 1), deg = Math.atan(g) * 57.29578;
    const light = (-dx * Lx - dy * Ly + Lz) / len;
    const t = Math.min(1, Math.max(0, 0.62 + (light - 0.64) * 1.05));
    let r, G, b;
    if (t > 0.62) { const s = (t - 0.62) / 0.38; r = mix(238, 255, s); G = mix(243, 253, s); b = mix(249, 248, s); }
    else { const s = t / 0.62; r = mix(112, 238, s); G = mix(141, 243, s); b = mix(184, 249, s); }
    const rock = step(38, 53, deg + n * 13) * 0.9;
    if (rock > 0) { const s = Math.min(1, Math.max(0, t * 0.95 + n * 0.16)); r = mix(r, mix(58, 176, s), rock); G = mix(G, mix(68, 177, s), rock); b = mix(b, mix(88, 180, s), rock); }
    if (job.mode === 'steil') {
      const d = job.z >= 12 ? deg : 0;
      const col = d >= 45 ? [126, 58, 172] : d >= 40 ? [219, 40, 48] : d >= 35 ? [245, 130, 32] : d >= 30 ? [250, 214, 50] : null;
      if (col) { r = mix(r, col[0], 0.68); G = mix(G, col[1], 0.68); b = mix(b, col[2], 0.68); }
    }
    const m = (j * O + i) * 4; q[m] = r; q[m + 1] = G; q[m + 2] = b; q[m + 3] = 255;
  }
  const o = new OffscreenCanvas(O, O); o.getContext('2d').putImageData(out, 0, 0);
  return o.transferToImageBitmap();
}
const jobs = new Map(); let busy = 0;
async function next() {
  if (busy >= 4 || !jobs.size) return;
  const id = [...jobs.keys()].pop(), job = jobs.get(id); jobs.delete(id); busy++; // zuletzt angefragt zuerst: das ist der aktuelle Ausschnitt
  try { const image = await draw(job); postMessage({ id, image }, [image]); } catch (e) { postMessage({ id, error: String(e && e.message || e) }); }
  busy--; next();
}
onmessage = (e) => {
  const d = e.data;
  if (d.check) { try { sound = honest(); makeNoise(); } catch (_) { sound = false; } postMessage({ check: true, ok: sound }); return; }
  if (d.cancel) { jobs.delete(d.id); return; }
  jobs.set(d.id, d); next();
};
`;

type Waiting = { resolve: (r: { data: ImageBitmap }) => void; reject: (e: Error) => void };
let setup: Promise<boolean> | null = null;

/** Meldet die Kacheln „relief://“ (gemaltes Gelände) und „dem://“ (bereinigte Höhen) an. false heißt: Dieses Gerät kann es nicht, dann nimmt die Karte ihre eigene Schattierung. */
export function prepareRelief(): Promise<boolean> {
  return (setup ??= new Promise((done) => {
    if (typeof OffscreenCanvas === 'undefined') return done(false);
    let w: Worker;
    try { w = new Worker(URL.createObjectURL(new Blob([worker], { type: 'text/javascript' }))); } catch { return done(false); }
    const waiting = new Map<number, Waiting>();
    let n = 0;
    const late = setTimeout(() => done(false), 4000);
    w.onerror = () => done(false);
    w.onmessage = ({ data }) => {
      if (data.check) { clearTimeout(late); return done(data.ok); }
      const job = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.image) job?.resolve({ data: data.image });
      else job?.reject(new Error(data.error));
    };
    const serve: maplibregl.AddProtocolAction = async (req, abort) => {
      const [mode, z, x, y] = req.url.split('://')[1].split('/');
      // Hier laden statt im Worker, damit der Offline-Speicher der App greift.
      const res = await fetch(`${DEM}/${z}/${x}/${y}.png`, { signal: abort.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob(), id = ++n;
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        abort.signal.addEventListener('abort', () => { waiting.delete(id); w.postMessage({ id, cancel: true }); reject(new DOMException('abgebrochen', 'AbortError')); });
        w.postMessage({ id, mode, z: +z, y: +y, blob });
      });
    };
    maplibregl.addProtocol('relief', serve);
    maplibregl.addProtocol('dem', serve);
    w.postMessage({ check: true });
  }));
}
