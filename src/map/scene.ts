// Lifte und Bäume als 3D-Modelle über der Karte. Wird für den sichtbaren Ausschnitt neu gebaut,
// sobald die Karte stillsteht, weil sich die Geländehöhe mit der Zoomstufe leicht ändert.
import maplibregl from 'maplibre-gl';
import {
  BufferAttribute, BufferGeometry, Camera, Color, DirectionalLight, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial,
  Quaternion, Scene, Vector3, WebGLRenderer,
} from 'three';
import { arm, cabin, chair, hanger, pole, railcar, station, tree } from './models';

export type LiftLine = { id: string; t: string; path: [number, number][] };
type Kind = { every: number; high: number; car: 'cabin' | 'chair' | 'hanger' | 'railcar' | null; gap: number; speed: number; size?: number };
const KINDS: Record<string, Kind> = {
  Gondelbahn: { every: 120, high: 15, car: 'cabin', gap: 95, speed: 9 },
  Kombibahn: { every: 110, high: 14, car: 'chair', gap: 80, speed: 8 },
  Sessellift: { every: 95, high: 12, car: 'chair', gap: 62, speed: 7 },
  Seilbahn: { every: 700, high: 32, car: 'cabin', gap: 0, speed: 14, size: 1.5 },
  Schlepplift: { every: 85, high: 9, car: 'hanger', gap: 40, speed: 5 },
  Tellerlift: { every: 80, high: 8, car: 'hanger', gap: 34, speed: 5 },
  Seillift: { every: 0, high: 1.2, car: null, gap: 0, speed: 0 },
  Förderband: { every: 0, high: 1, car: null, gap: 0, speed: 0 },
  Standseilbahn: { every: 0, high: 0, car: 'railcar', gap: 0, speed: 12 },
};
const PAINT = ['#E2262F', '#0A6BE0', '#F2B705', '#12A06A', '#F07A1A', '#C2257A'];

type Cable = { pts: Float32Array; n: number; step: number; len: number; kind: Kind; color: Color; cars: number };
type Stage = {
  x: number; y: number; zoom: number; k: number; forest: number; local: Matrix4;
  meshes: Mesh[]; made: { dispose(): void }[]; cables: Cable[]; cars: Partial<Record<NonNullable<Kind['car']>, InstancedMesh>>;
};
export const MIN_ZOOM = 12.2;
const REST = 30_000;
const SLICE = 5; // ms Rechenzeit pro Bild beim Aufbau. Mehr spürt man beim Schieben als Ruckeln.

export class SkiScene implements maplibregl.CustomLayerInterface {
  id = 'ski3d';
  type = 'custom' as const;
  renderingMode = '3d' as const;
  lifts: LiftLine[] = [];
  /** Pisten als Schneisen im Wald */
  lanes: [number, number][][] = [];
  still = false; // keine Bewegung: Akku sparen oder „Bewegung reduzieren“
  private map!: maplibregl.Map;
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new Camera();
  private now: Stage | null = null; // was gerade zu sehen ist
  private job: Generator<void, Stage> | null = null; // neue Szene, die im Hintergrund entsteht
  private mat = new MeshLambertMaterial({ vertexColors: true });
  private wire = new MeshLambertMaterial({ color: '#2B3850' });
  private geo = { tree: tree(), pole: pole(), arm: arm(), station: station(), cabin: cabin(), chair: chair(), hanger: hanger(), railcar: railcar() };
  private hold = true;
  private pace = 16; // geglättete Zeit pro Bild; ist sie zu lang, ist das Gerät zu schwach für fahrende Lifte
  private seen = 0;
  private awake = 0; // bis dahin fahren die Lifte, danach ruht die Karte und spart Akku
  private gentle = false; // 30 statt 60 Bilder pro Sekunde, wenn das Gerät nicht mitkommt

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.scene.add(new HemisphereLight('#FFFFFF', '#9DB4D3', 2.1));
    const sun = new DirectionalLight('#FFF6E6', 2.2);
    sun.position.set(-0.56, 0.53, 0.64);
    this.scene.add(sun);
    if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return;
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
    map.on('movestart', this.pause);
    map.on('mousemove', this.wake);
    map.on('idle', this.settle);
  }
  onRemove() {
    this.map.off('movestart', this.pause);
    this.map.off('mousemove', this.wake);
    this.map.off('idle', this.settle);
    this.drop();
    Object.values(this.geo).forEach((g) => g.dispose());
    this.renderer?.dispose();
  }
  // „idle“ kommt nur, wenn nichts mehr neu zeichnet. Deshalb ruhen die Kabinen, bis alles geladen ist.
  private pause = () => { this.hold = true; this.job = null; this.awake = performance.now() + REST; };
  private wake = () => { const now = performance.now(), slept = now > this.awake; this.awake = now + REST; if (slept) this.map.triggerRepaint(); };
  private settle = () => {
    if (!this.hold) return;
    this.hold = false;
    this.awake = performance.now() + REST;
    this.build();
    this.map.triggerRepaint();
  };
  refresh() { if (this.now) this.now.zoom = -9; this.hold = true; this.map?.triggerRepaint(); }

  private drop() {
    if (!this.now) return;
    for (const m of this.now.meshes) this.scene.remove(m);
    this.now.made.forEach((m) => m.dispose());
    this.now = null;
  }

  private build() {
    const m = this.map, zoom = m.getZoom();
    if (!this.renderer) return;
    if (zoom < MIN_ZOOM || !this.lifts.length) { this.job = null; this.drop(); return; }
    const c = m.getCenter(), mpp = (78271.5 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** zoom;
    if (this.now) {
      const o = maplibregl.MercatorCoordinate.fromLngLat(c), moved = Math.hypot(o.x - this.now.x, o.y - this.now.y) / o.meterInMercatorCoordinateUnits();
      if (moved < 180 * mpp && Math.abs(zoom - this.now.zoom) < 0.3) return;
    }
    const job = (this.job = this.make(c, zoom, mpp));
    // In kleinen Stücken rechnen. Bis die neue Szene fertig ist, bleibt die alte stehen.
    const work = () => {
      if (this.job !== job) return;
      const end = performance.now() + SLICE;
      try {
        for (;;) {
          const r = job.next();
          if (r.done) { this.job = null; this.show(r.value); return; }
          if (performance.now() > end) break;
        }
      } catch (e) { this.job = null; console.warn('3D-Szene', e); return; }
      requestAnimationFrame(work);
    };
    requestAnimationFrame(work);
  }
  private show(next: Stage) {
    this.drop();
    this.now = next;
    for (const m of next.meshes) this.scene.add(m);
    this.move(performance.now() / 1000);
    this.pace = 16; this.seen = 0; this.gentle = false;
    this.map.triggerRepaint();
  }

  private *make(c: maplibregl.LngLat, zoom: number, mpp: number): Generator<void, Stage> {
    const m = this.map, origin = maplibregl.MercatorCoordinate.fromLngLat(c), unit = origin.meterInMercatorCoordinateUnits();
    const at = (lng: number, lat: number): [number, number] => {
      const p = maplibregl.MercatorCoordinate.fromLngLat([lng, lat]);
      return [(p.x - origin.x) / unit, (origin.y - p.y) / unit];
    };
    // queryTerrainElevation sucht bei jedem Aufruf die ganze Ansicht ab (rund 0,2 ms). Bei tausenden Bäumen ruckelt das,
    // deshalb die passende Zoomstufe einmal bestimmen und danach direkt nachschlagen.
    const land = m.terrain, top = land ? Math.max(0, ...m.coveringTiles({ tileSize: 512, minzoom: land.tileManager.minzoom, maxzoom: land.tileManager.maxzoom }).map((t) => t.canonical.z)) : 0;
    const ground = (x: number, y: number) => land?.getElevationForLngLatZoom(new maplibregl.MercatorCoordinate(origin.x + x * unit, origin.y - y * unit, 0).toLngLat(), top) ?? 0;
    // Aus der Ferne größer zeichnen als in echt, sonst wären Stützen nur einen Pixel hoch.
    const k = Math.min(3.8, Math.max(1.15, 2 ** (15.5 - zoom)));
    const next: Stage = { x: origin.x, y: origin.y, zoom, k, forest: 0, meshes: [], made: [], cables: [], cars: {}, local: new Matrix4().makeTranslation(origin.x, origin.y, 0).scale(new Vector3(unit, -unit, unit)) };
    yield;
    yield* this.buildLifts(next, at, ground, k, mpp, zoom < 13.9);
    yield* this.buildTrees(next, c, at, ground, mpp, zoom);
    return next;
  }

  private instanced(to: Stage, g: BufferGeometry, data: Matrix4[] | Float32Array, material = this.mat) {
    const n = Array.isArray(data) ? data.length : data.length / 16;
    if (!n) return null;
    const mesh = new InstancedMesh(g, material, n);
    if (Array.isArray(data)) data.forEach((x, i) => mesh.setMatrixAt(i, x)); else (mesh.instanceMatrix.array as Float32Array).set(data);
    mesh.frustumCulled = false;
    to.meshes.push(mesh); to.made.push(mesh);
    return mesh;
  }

  private *buildLifts(to: Stage, at: (a: number, b: number) => [number, number], ground: (x: number, y: number) => number, k: number, mpp: number, far: boolean): Generator<void, void> {
    const reach = Math.min(11000, 1500 * mpp), up = new Vector3(0, 0, 1);
    const poles: Matrix4[] = [], arms: Matrix4[] = [], houses: Matrix4[] = [];
    const wire: number[] = [], thick = 0.62 * mpp;
    const put = (x: number, y: number, z: number, angle: number, sx: number, sy: number, sz: number) =>
      new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(up, angle), new Vector3(sx, sy, sz));
    // Seil als dünnes dreieckiges Rohr: Linien wären auf Handys mit hoher Auflösung kaum zu sehen.
    const tube = (a: Vector3, b: Vector3) => {
      const d = b.clone().sub(a).normalize(), s = new Vector3(d.y, -d.x, 0).normalize().multiplyScalar(thick), u = s.clone().cross(d).normalize().multiplyScalar(thick);
      const ring = (p: Vector3) => [p.clone().add(u), p.clone().add(s).addScaledVector(u, -0.6), p.clone().sub(s).addScaledVector(u, -0.6)];
      const A = ring(a), B = ring(b);
      for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; for (const v of [A[i], B[i], B[j], A[i], B[j], A[j]]) wire.push(v.x, v.y, v.z); }
    };
    let seen = 0;
    for (const lift of this.lifts) {
      if (++seen % 150 === 0) yield;
      const kind = KINDS[lift.t] ?? KINDS.Sessellift;
      const path = lift.path.map(([a, b]) => at(a, b));
      if (!path.some(([x, y]) => Math.hypot(x, y) < reach)) continue;
      yield;
      // Verlauf in gleichmäßige Schritte zerlegen
      const dist = [0];
      for (let i = 1; i < path.length; i++) dist.push(dist[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
      const len = dist.at(-1)!;
      if (len < 25) continue;
      const n = Math.max(2, Math.ceil(len / 20)), step = len / n;
      const xs: number[] = [], ys: number[] = [], gs: number[] = [];
      for (let i = 0, j = 0; i <= n; i++) {
        const d = Math.min(len, i * step);
        while (j < path.length - 2 && dist[j + 1] < d) j++;
        const f = (d - dist[j]) / Math.max(1e-6, dist[j + 1] - dist[j]);
        xs.push(path[j][0] + (path[j + 1][0] - path[j][0]) * f); ys.push(path[j][1] + (path[j + 1][1] - path[j][1]) * f);
        gs.push(ground(xs[i], ys[i]));
      }
      const angle = (i: number) => { const a = Math.max(0, i - 1), b = Math.min(n, i + 1); return Math.atan2(ys[b] - ys[a], xs[b] - xs[a]) - Math.PI / 2; };
      const aerial = kind.every > 0, dock = aerial ? 6.4 * k : kind.high;
      const top = gs.map((g, i) => (i === 0 || i === n ? g + dock : 0));
      if (aerial) {
        // Stützen: erst gleichmäßig, dann überall dort, wo das Seil sonst dem Boden zu nahe käme
        const at0 = new Set([0, n]), high = kind.high * Math.max(1, k * 0.8), every = kind.every * Math.max(1, k * 0.55);
        for (let i = 1, c = Math.round(len / every); i < c; i++) at0.add(Math.round((i / c) * n));
        const level = (i: number) => (i === 0 || i === n ? gs[i] + dock : gs[i] + high);
        for (let round = 0; round < 5; round++) {
          const list = [...at0].sort((a, b) => a - b); let added = false;
          for (let j = 1; j < list.length; j++) {
            const a = list[j - 1], b = list[j]; let worst = 0, where = -1;
            for (let i = a + 1; i < b; i++) {
              const cable = level(a) + ((level(b) - level(a)) * (i - a)) / (b - a), miss = gs[i] + high * 0.42 - cable;
              if (miss > worst) { worst = miss; where = i; }
            }
            if (where > 0) { at0.add(where); added = true; }
          }
          if (!added) break;
        }
        const list = [...at0].sort((a, b) => a - b);
        for (const i of list) {
          if (i === 0 || i === n) continue;
          const a = angle(i), z = level(i);
          poles.push(put(xs[i], ys[i], gs[i] - 6 * k, a, k, k, high + 6.6 * k));
          arms.push(put(xs[i], ys[i], z, a, k, k, k));
        }
        for (let j = 1; j < list.length; j++) {
          const a = list[j - 1], b = list[j], sag = Math.min((b - a) * step * 0.018, high * 0.22);
          for (let i = a; i <= b; i++) { const f = (i - a) / (b - a); top[i] = level(a) + (level(b) - level(a)) * f - sag * 4 * f * (1 - f); }
        }
      } else for (let i = 0; i <= n; i++) top[i] = gs[i] + Math.max(kind.high, 0.8) * k;

      const wide = aerial && !far ? 3.2 * k : 0, pts = new Float32Array((n + 1) * 5);
      for (let i = 0; i <= n; i++) { const a = angle(i); pts.set([xs[i], ys[i], top[i], Math.cos(a) * wide, Math.sin(a) * wide], i * 5); }
      for (const side of wide ? [1, -1] : [0]) for (let i = 0; i < n; i++) {
        const o = i * 5;
        tube(new Vector3(pts[o] + side * pts[o + 3], pts[o + 1] + side * pts[o + 4], pts[o + 2]), new Vector3(pts[o + 5] + side * pts[o + 8], pts[o + 6] + side * pts[o + 9], pts[o + 7]));
      }
      const s = (kind.car === 'hanger' || !aerial ? 0.62 : 1.15) * k;
      if (kind.car) for (const i of [0, n]) houses.push(put(xs[i], ys[i], Math.min(gs[i], gs[i === 0 ? 1 : n - 1]) - 0.5 * k, angle(i), s, s, s));
      if (kind.car) {
        let hash = 0;
        for (const ch of lift.id) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
        const gap = kind.gap * Math.max(1.25, k * 0.95);
        to.cables.push({ pts, n, step, len, kind, color: new Color(PAINT[Math.abs(hash) % PAINT.length]), cars: gap ? Math.max(2, Math.floor((2 * len) / gap)) : 2 });
      }
    }
    yield;
    this.instanced(to, this.geo.pole, poles); this.instanced(to, this.geo.arm, arms); this.instanced(to, this.geo.station, houses);
    if (wire.length) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(wire), 3));
      g.computeVertexNormals();
      const mesh = new Mesh(g, this.wire);
      mesh.frustumCulled = false;
      to.meshes.push(mesh); to.made.push(g);
    }
    yield;
    for (const car of ['cabin', 'chair', 'hanger', 'railcar'] as const) {
      const own = to.cables.filter((c) => c.kind.car === car), total = own.reduce((s, c) => s + c.cars, 0);
      if (!total) continue;
      const mesh = this.instanced(to, this.geo[car], Array.from({ length: total }, () => new Matrix4()))!;
      let i = 0;
      for (const c of own) for (let j = 0; j < c.cars; j++) mesh.setColorAt(i++, car === 'hanger' ? WHITE : c.color);
      to.cars[car] = mesh;
    }
  }

  /** Setzt alle Kabinen und Sessel an ihre Stelle: bergauf auf der einen, bergab auf der anderen Seite. */
  private move(time: number) {
    const index = { cabin: 0, chair: 0, hanger: 0, railcar: 0 };
    if (!this.now) return;
    const { k, cables, cars } = this.now;
    for (const c of cables) {
      const mesh = cars[c.kind.car!];
      if (!mesh) continue;
      const loop = 2 * c.len, size = k * (c.kind.size ?? 1) * (c.kind.car === 'railcar' ? 1.1 : c.kind.car === 'hanger' ? 1.4 : 2.5), array = mesh.instanceMatrix.array as Float32Array;
      for (let j = 0; j < c.cars; j++) {
        let s = (((j + 0.43) / c.cars) * loop + time * c.kind.speed * Math.max(1, k * 0.7)) % loop;
        const down = s > c.len;
        if (down) s = loop - s;
        const f = Math.min(c.n - 1e-4, s / c.step), i = Math.floor(f), u = f - i, o = i * 5, p = c.pts, side = down ? -1 : 1;
        const dx = p[o + 5] - p[o], dy = p[o + 6] - p[o + 1], l = Math.hypot(dx, dy) || 1, cos = (dy / l) * size, sin = (-dx / l) * size;
        const q = index[c.kind.car!]++ * 16;
        array[q] = cos; array[q + 1] = -sin; array[q + 2] = 0; array[q + 3] = 0;
        array[q + 4] = sin; array[q + 5] = cos; array[q + 6] = 0; array[q + 7] = 0;
        array[q + 8] = 0; array[q + 9] = 0; array[q + 10] = size; array[q + 11] = 0;
        array[q + 12] = p[o] + dx * u + side * p[o + 3]; array[q + 13] = p[o + 1] + dy * u + side * p[o + 4];
        array[q + 14] = p[o + 2] + (p[o + 7] - p[o + 2]) * u; array[q + 15] = 1;
      }
    }
    for (const mesh of Object.values(cars)) mesh!.instanceMatrix.needsUpdate = true;
  }

  private *buildTrees(to: Stage, c: maplibregl.LngLat, at: (a: number, b: number) => [number, number], ground: (x: number, y: number) => number, mpp: number, zoom: number): Generator<void, void> {
    const half = Math.min(5200, 900 * mpp), px = 640, scale = px / (2 * half);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = px;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    // Für die Maske genügt die flache Umrechnung, sie ist viel schneller als Mercator.
    const o = at(c.lng + 0.01, c.lat + 0.01), sx = o[0] * 100, sy = o[1] * 100;
    const X = (lng: number) => ((lng - c.lng) * sx + half) * scale, Y = (lat: number) => (half - (lat - c.lat) * sy) * scale;
    ctx.fillStyle = '#fff';
    const woods = this.map.querySourceFeatures('base', { sourceLayer: 'landcover', filter: ['==', ['get', 'class'], 'wood'] });
    yield;
    for (const f of woods) {
      const g = f.geometry;
      for (const poly of g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) {
        ctx.beginPath();
        for (const ring of poly) { ring.forEach((p: number[], i: number) => { if (i) ctx.lineTo(X(p[0]), Y(p[1])); else ctx.moveTo(X(p[0]), Y(p[1])); }); ctx.closePath(); }
        ctx.fill('evenodd');
      }
      yield;
    }
    // Schneisen für Pisten und Lifte freihalten
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineJoin = ctx.lineCap = 'round';
    const cut = (path: [number, number][], width: number) => {
      ctx.lineWidth = width * scale;
      ctx.beginPath();
      path.forEach((p, i) => { if (i) ctx.lineTo(X(p[0]), Y(p[1])); else ctx.moveTo(X(p[0]), Y(p[1])); });
      ctx.stroke();
    };
    const near = ([a, b]: [number, number]) => Math.abs((a - c.lng) * sx) < half * 1.4 && Math.abs((b - c.lat) * sy) < half * 1.4;
    let seen = 0;
    for (const l of this.lanes) { if (++seen % 2500 === 0) yield; if (near(l[0]) || near(l[l.length - 1])) cut(l, Math.max(44, 9 * mpp)); }
    for (const l of this.lifts) if (near(l.path[0]) || near(l.path[l.path.length - 1])) cut(l.path, Math.max(20, 4 * mpp));
    yield;
    const mask = ctx.getImageData(0, 0, px, px).data;
    yield;
    let filled = 0;
    for (let i = 3; i < mask.length; i += 64) if (mask[i] > 127) filled++;
    const area = (filled / (mask.length / 64)) * (2 * half) ** 2, limit = window.innerWidth < 800 ? 7000 : 14000;
    const gap = Math.max(11, 6.2 * mpp, Math.sqrt(area / limit)), tall = 19 * Math.min(2.5, Math.max(1, 2 ** (14.4 - zoom)));
    const rand = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
    // Raster an der Erde festmachen, damit Bäume beim Verschieben an ihrem Platz bleiben
    const ox = (c.lng * 75000) % gap, oy = (c.lat * 111000) % gap, gx = Math.floor((c.lng * 75000) / gap), gy = Math.floor((c.lat * 111000) / gap);
    const cells = Math.ceil(half / gap);
    let data = new Float32Array(limit * 24), n = 0;
    for (let j = -cells; j < cells; j++) {
      for (let i = -cells; i < cells; i++) {
        const r1 = rand(gx + i, gy + j), r2 = rand(gy + j + 7, gx + i + 3), x = (i + r1 * 0.9) * gap - ox, y = (j + r2 * 0.9) * gap - oy;
        const mx = (x + half) * scale, my = (half - y) * scale;
        if (mx < 0 || my < 0 || mx >= px || my >= px || mask[((my | 0) * px + (mx | 0)) * 4 + 3] < 128) continue;
        if (x * x + y * y > half * half) continue;
        const h = tall * (0.72 + r1 * 0.55), w = h * (0.95 + r2 * 0.35), cos = Math.cos(r2 * 6.28) * w, sin = Math.sin(r2 * 6.28) * w, q = n++ * 16;
        if (q + 16 > data.length) { const more = new Float32Array(data.length * 2); more.set(data); data = more; }
        data[q] = cos; data[q + 1] = sin; data[q + 4] = -sin; data[q + 5] = cos; data[q + 10] = h;
        data[q + 12] = x; data[q + 13] = y; data[q + 14] = ground(x, y) - h * 0.04; data[q + 15] = 1;
        if (n % 60 === 0) yield;
      }
      if (j % 6 === 0) yield;
    }
    const mesh = this.instanced(to, this.geo.tree, data.subarray(0, n * 16));
    if (mesh) {
      const tint = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) tint.fill(0.8 + 0.4 * rand(i, 5), i * 3, i * 3 + 3);
      mesh.instanceColor = new InstancedBufferAttribute(tint, 3);
    }
    to.forest = n;
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: maplibregl.CustomRenderMethodInput) {
    if (!this.renderer || !this.now) return;
    const moving = !this.still && !document.hidden && performance.now() < this.awake && this.pace < 220;
    if (moving) {
      const now = performance.now(), gap = now - this.seen;
      if (gap < 3000) this.pace += (gap - this.pace) * 0.08;
      this.seen = now;
      this.move(now / 1000);
    }
    this.camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(this.now.local);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
    if (!moving || this.hold || this.map.isMoving()) return;
    if (this.pace > 26) this.gentle = true;
    if (this.gentle) setTimeout(() => this.map.triggerRepaint(), 24); else this.map.triggerRepaint();
  }
  /** Für Tests: was gerade in der Szene steht */
  get stats() { const n = this.now; return n ? { x: n.x, y: n.y, zoom: n.zoom, forest: n.forest, lifts: n.cables.length, busy: !!this.job } : { busy: !!this.job }; }
}
const WHITE = new Color('#FFFFFF');
