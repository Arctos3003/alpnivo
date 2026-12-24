'use dom';

import 'maplibre-gl/dist/maplibre-gl.css';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { areas, districts, find, km, visible } from './data';
import { prepareRelief } from './map/relief';
import { SkiScene, type LiftLine } from './map/scene';
import { attribution, relief, style } from './mapStyle';
import { color, grade } from './theme';
import type { Box, Look, Pin, Target, Track } from './types';

type Props = {
  dom?: import('expo/dom').DOMProps;
  stars: string[]; // Lieblings-Skigebiete
  off: string[]; // ausgeblendete Bezirke
  first: { box: Box; near: boolean } | null; // Ausschnitt beim Öffnen: Startgebiet (near) oder alle Favoriten
  target: Target | null;
  wide: boolean;
  look: Look;
  tours: boolean;
  track: Track | null;
  pins: Pin[];
  follow: boolean; // Karte folgt dem eigenen Standort
  replay: number; // jede neue Zahl startet die Wiedergabe, 0 heißt aus
  tour: boolean; // langsame Runde als Hintergrund der Anmeldung
  still: boolean; // Bewegungen anhalten, spart Akku
  covered: number; // px am unteren Rand, die von der App verdeckt sind
  onPick: (id: string | null) => Promise<void>;
  onMoved: () => Promise<void>; // jemand hat die Karte selbst verschoben
  onReady: () => Promise<void>;
  onReplayEnd: () => Promise<void>;
};

const TOUR = { center: [12.352, 47.418] as [number, number], zoom: 13.1, pitch: 66, bearing: 205 };
const over = (wide: boolean) => ({ center: [12.35, 47.02] as [number, number], zoom: wide ? 8.7 : 8, pitch: 56, bearing: 0, padding: { left: wide ? 400 : 0, top: 0, right: 0, bottom: 0 } });
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Kleine Bilder für Pistennummern und Skigebiete, einmal gezeichnet statt geladen. */
function icons(m: maplibregl.Map) {
  const draw = (w: number, h: number, fn: (c: CanvasRenderingContext2D) => void) => {
    const e = document.createElement('canvas');
    e.width = w * 2; e.height = h * 2;
    const c = e.getContext('2d')!;
    c.scale(2, 2); fn(c);
    return c.getImageData(0, 0, w * 2, h * 2);
  };
  for (const [k, v] of Object.entries(grade)) {
    m.addImage(`badge-${k}`, draw(22, 18, (c) => {
      c.beginPath(); c.roundRect(1, 1, 20, 16, 8); c.fillStyle = v.color; c.fill(); c.lineWidth = 1.6; c.strokeStyle = '#fff'; c.stroke();
    }), { pixelRatio: 2, stretchX: [[18, 26]], stretchY: [[16, 20]], content: [10, 4, 34, 32] });
  }
  m.addImage('star', draw(38, 38, (c) => {
    c.beginPath(); c.arc(19, 19, 16, 0, 7); c.fillStyle = '#FFB400'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke();
    c.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 4.4 : 10, a = (i * Math.PI) / 5 - Math.PI / 2; c.lineTo(19 + r * Math.cos(a), 19.6 + r * Math.sin(a)); }
    c.closePath(); c.fillStyle = '#fff'; c.lineJoin = 'round'; c.lineWidth = 1.6; c.fill(); c.stroke();
  }), { pixelRatio: 2 });
  m.addImage('area', draw(28, 28, (c) => {
    c.beginPath(); c.arc(14, 14, 11.5, 0, 7); c.fillStyle = color.brand; c.fill(); c.lineWidth = 2.4; c.strokeStyle = '#fff'; c.stroke();
    c.beginPath(); c.moveTo(6.5, 18.5); c.lineTo(12.2, 9.5); c.lineTo(15, 13.6); c.lineTo(16.8, 11.4); c.lineTo(21.5, 18.5); c.closePath(); c.fillStyle = '#fff'; c.fill();
  }), { pixelRatio: 2 });
}

/** Blickrichtung bergauf: Lifte sind in OSM von unten nach oben gezeichnet, Pisten von oben nach unten. */
function uphill(box: Box, lifts: LiftLine[], lanes: [number, number][][]) {
  let x = 0, y = 0;
  const cos = Math.cos((box[1] * Math.PI) / 180), inside = ([a, b]: [number, number]) => a >= box[0] - 1e-3 && a <= box[2] + 1e-3 && b >= box[1] - 1e-3 && b <= box[3] + 1e-3;
  const sum = (a: [number, number], b: [number, number]) => { if (inside(a) && inside(b)) { x += (b[0] - a[0]) * cos; y += b[1] - a[1]; } };
  for (const l of lifts) sum(l.path[0], l.path[l.path.length - 1]);
  for (const l of lanes) sum(l[l.length - 1], l[0]);
  return x || y ? (Math.atan2(x, y) * 180) / Math.PI : 0;
}
const y01 = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
/** Ausschnitt selbst berechnen: cameraForBounds trifft mit 3D-Gelände daneben. */
function frame([w, south, e, north]: Box, width: number, height: number, bearing: number): { center: [number, number]; zoom: number } {
  const turn = (bearing * Math.PI) / 180, dx = (e - w) / 360, dy = y01(north) - y01(south);
  const across = Math.abs(dx * Math.cos(turn)) + Math.abs(dy * Math.sin(turn)), along = Math.abs(dx * Math.sin(turn)) + Math.abs(dy * Math.cos(turn));
  return { center: [(w + e) / 2, (south + north) / 2], zoom: Math.log2(Math.min(Math.max(80, width) / Math.max(across, 1e-6), Math.max(80, height) / Math.max(along * 0.7, 1e-6)) / 512) - 0.25 };
}
const FLAT = 10.3; // größter Zoom im Überblick über mehrere Gebiete, damit ihre Sterne sichtbar bleiben

/** Mitte eines Skigebiets: der Lift, der allen anderen am nächsten liegt. Die Mitte des Rahmens wäre oft ein leeres Tal. */
function heart(box: Box, lifts: LiftLine[]): [number, number] {
  const mid = lifts.map((l) => { const a = l.path[0], b = l.path[l.path.length - 1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as [number, number]; })
    .filter(([x, y]) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]);
  let best = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] as [number, number], least = Infinity;
  for (const p of mid) { const sum = mid.reduce((n, q) => n + Math.hypot((p[0] - q[0]) * 0.68, p[1] - q[1]), 0); if (sum < least) { least = sum; best = p; } }
  return best;
}

/** Erster Ausschnitt nach dem Öffnen */
function opening(p: Props, e: HTMLElement) {
  if (p.tour) return TOUR;
  if (!p.first) return over(p.wide);
  const padding = { left: p.wide ? 440 : 40, right: 50, top: 90, bottom: p.wide ? 40 : p.covered + 30 };
  const f = frame(p.first.box, e.clientWidth - padding.left - padding.right, e.clientHeight - padding.top - padding.bottom, 0);
  return { center: f.center, zoom: p.first.near ? Math.min(13, Math.max(11.8, f.zoom)) : Math.min(FLAT, f.zoom), pitch: 46, bearing: 0, padding };
}
/** Pisten, Lifte und Skigebiete in die Karte legen, ohne ausgeblendete Bezirke. Was fehlt, muss das Handy auch nicht berechnen. */
function fill(m: maplibregl.Map, s: SkiScene, all: any[], { off, stars }: Props) {
  const seen = new Map<string, boolean>();
  const on = (id: string) => { let v = seen.get(id); if (v === undefined) { const i = find(id); seen.set(id, (v = !i || visible(i, off, stars))); } return v; };
  const features = off.length ? all.filter((f) => on(f.properties.id)) : all;
  s.lifts = []; s.lanes = [];
  for (const { properties: p, geometry: g } of features) {
    const paths: [number, number][][] = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    if (p.k === 'l') for (const path of paths) s.lifts.push({ id: p.id, t: p.t, path }); else s.lanes.push(...paths);
  }
  (m.getSource('ski') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features });
  (m.getSource('areas') as maplibregl.GeoJSONSource).setData({
    type: 'FeatureCollection',
    features: areas.filter((a) => on(a.id)).map((a) => ({ type: 'Feature', properties: { id: a.id, n: a.name, km: km(a), s: stars.includes(a.id) }, geometry: { type: 'Point', coordinates: [(a.box[0] + a.box[2]) / 2, (a.box[1] + a.box[3]) / 2] } })),
  });
}

const EMPTY = { type: 'FeatureCollection' as const, features: [] };
function ring([lng, lat]: [number, number], r: number) {
  const dy = r / 111195, dx = dy / Math.cos((lat * Math.PI) / 180);
  const coordinates = [Array.from({ length: 49 }, (_, i) => [lng + dx * Math.cos((i * Math.PI) / 24), lat + dy * Math.sin((i * Math.PI) / 24)])];
  return { type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates } };
}

function pinElement(p: Pin) {
  const e = document.createElement('div');
  e.className = p.me ? 'pin me' : 'pin';
  e.style.setProperty('--c', p.color);
  if (p.me) e.append(document.createElement('em'), document.createElement('u'));
  else {
    const i = document.createElement('i'), b = document.createElement('b'), t = document.createElement('span');
    b.textContent = p.name.slice(0, 1).toUpperCase();
    i.append(b);
    t.textContent = p.name; // textContent: Namen anderer Leute nie als HTML einsetzen
    e.append(i, t);
  }
  return e;
}

export default function SkiMap(props: Props) {
  const { target, wide, look, tours, track, pins, follow, replay, tour, still, covered, stars, off } = props;
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const scene = useRef<SkiScene | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const untouched = useRef(true);
  const geo = useRef<any[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let m: maplibregl.Map | undefined, gone = false;
    const home = () => opening(latest.current, box.current!);
    (async () => {
      const painted = await prepareRelief();
      if (gone) return;
      try {
        m = new maplibregl.Map({
          container: box.current!, style: style(painted), ...home(), maxPitch: 78, maxZoom: 17.5, minZoom: 5.5,
          attributionControl: false, canvasContextAttributes: { antialias: true, powerPreference: 'high-performance' }, maxTileCacheSize: 120,
          pixelRatio: Math.min(window.devicePixelRatio || 1, 2), // iPhones hätten 3: mehr als doppelt so viel Arbeit, kaum zu sehen
        });
      } catch {
        setError('Dieses Gerät kann die 3D-Karte nicht anzeigen (WebGL fehlt).');
        return;
      }
      const live = m;
      map.current = live;
      (box.current as any).map = live; // für automatische Tests
      live.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: attribution }), 'bottom-left');
      live.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
      live.touchZoomRotate.enableRotation();
      // Hat das Fenster beim Start noch keine richtige Größe, landet die Karte am Äquator.
      // Deshalb neu ausrichten, bis jemand sie bewegt oder etwas auswählt.
      live.on('resize', () => { if (untouched.current) live.jumpTo(home()); });
      live.on('movestart', (e) => { if (e.originalEvent) untouched.current = false; });
      live.on('dragstart', () => { latest.current.onMoved(); });
      for (const b of live.getContainer().querySelectorAll('.maplibregl-ctrl-group button')) b.addEventListener('click', () => { untouched.current = false; });
      live.once('style.load', async () => { // nicht erst bei „load“: Das wartet auf alle Kacheln, und bei schwachem Netz kämen die Pisten sehr spät
        icons(live);
        const credit = live.getContainer().querySelector('.maplibregl-ctrl-attrib');
        if (!latest.current.wide) { credit?.classList.remove('maplibregl-compact-show'); credit?.removeAttribute('open'); }
        try {
          geo.current = ((await import('../data/geo.json')).default as any).features;
          for (const { properties: p } of geo.current) if (p.k === 'r') { const ref = /^(?:Piste )?(\d+[a-z]?)\b/.exec(p.n ?? '')?.[1]; if (ref) p.ref = ref; }
          const s = new SkiScene();
          fill(live, s, geo.current, latest.current);
          s.still = calm() || latest.current.still;
          scene.current = s;
          (box.current as any).scene = s;
          live.addLayer(s, 'run-way');
          setReady(true);
          // Die Startanimation soll erst weichen, wenn Gelände und Pisten zu sehen sind, bei langsamem Netz aber nicht ewig warten.
          const began = Date.now();
          const wait = setInterval(() => {
            if (!gone && Date.now() - began < 3500 && !(live.isSourceLoaded('ski') && live.areTilesLoaded())) return;
            clearInterval(wait);
            if (!gone) latest.current.onReady();
          }, 120);
        } catch {
          setError('Die Pistendaten konnten nicht geladen werden. Prüf deine Internetverbindung und lade neu.');
        }
      });
      live.on('click', (e) => {
        const r = 14, area = live.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['star', 'area'] })[0];
        const hit = area ?? live.queryRenderedFeatures(e.point, { layers: ['hit', 'tour-hit'] })[0];
        latest.current.onPick(hit ? String(hit.properties.id) : null);
      });
      live.on('mousemove', (e) => { if (live.isMoving()) return; live.getCanvas().style.cursor = live.queryRenderedFeatures(e.point, { layers: ['hit', 'tour-hit', 'area', 'star'] }).length ? 'pointer' : ''; });
    })();
    return () => { gone = true; m?.remove(); };
  }, []);

  useEffect(() => { if (scene.current) { scene.current.still = calm() || still; map.current?.triggerRepaint(); } }, [still, ready]);
  // Favoriten und ausgeblendete Bezirke. Kurz warten, falls jemand mehrere Schalter nacheinander antippt.
  const filled = useRef(false);
  useEffect(() => {
    if (!ready) return;
    if (!filled.current) { filled.current = true; return; } // beim Laden schon geschehen
    const t = setTimeout(() => { if (map.current && scene.current) { fill(map.current, scene.current, geo.current, latest.current); scene.current.refresh(); } }, 250);
    return () => clearTimeout(t);
  }, [stars, off, ready]);
  const shown = useRef<Look>('winter');
  useEffect(() => {
    if (!ready || shown.current === look) return;
    shown.current = look;
    (map.current?.getSource('relief') as maplibregl.RasterTileSource | undefined)?.setTiles(relief(look));
  }, [look, ready]);

  const loaded = useRef<string[] | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    for (const l of ['tour', 'tour-edge', 'tour-hit', 'tour-name']) m.setLayoutProperty(l, 'visibility', tours ? 'visible' : 'none');
    if (!tours || loaded.current === off) return;
    loaded.current = off;
    import('../data/touren.json').then((d) => (m.getSource('tours') as maplibregl.GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection', features: (d.default as any).features.filter((f: any) => !off.includes(districts[f.properties.b].n)),
    })).catch(() => { loaded.current = null; });
  }, [tours, off, ready]);

  // Kamerafahrt zum ausgewählten Ziel, mit Blick bergauf
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    m.setFilter('marked', ['==', ['get', 'id'], target?.id ?? '']);
    m.setGlobalStateProperty('marked', target?.id ?? '');
    if (!target) return;
    untouched.current = false;
    const pad = { top: 90, right: 50, left: 40 + target.pad.left, bottom: 40 + target.pad.bottom };
    const { clientWidth, clientHeight } = m.getContainer(), wideness = clientWidth - pad.left - pad.right, tallness = clientHeight - pad.top - pad.bottom;
    if (target.flat) {
      const f = frame(target.box, wideness, tallness, 0);
      m.flyTo({ center: f.center, zoom: Math.min(FLAT, f.zoom), bearing: 0, pitch: 46, padding: pad, freezeElevation: true, duration: calm() ? 0 : 2000, curve: 1.3 });
      return;
    }
    const bearing = uphill(target.box, scene.current!.lifts, scene.current!.lanes), f = frame(target.box, wideness, tallness, bearing);
    let zoom = Math.min(15.3, f.zoom), center = f.center;
    if (target.id.startsWith('a:') && zoom < 13) { zoom = 13; center = heart(target.box, scene.current!.lifts); } // ab hier wirken Lifte und Bäume
    const view = { center, zoom, bearing, padding: pad, freezeElevation: true };
    if (!wide) {
      const credit = m.getContainer().querySelector('.maplibregl-ctrl-attrib');
      credit?.classList.remove('maplibregl-compact-show'); // bleibt über das ⓘ erreichbar
      credit?.removeAttribute('open');
    }
    let active = true;
    const stop = () => { active = false; };
    // Erst flacher anfliegen, dann ganz kippen: Vorher fehlen am Ziel die Höhendaten,
    // und die Kamera würde im Berg landen.
    const tilt = () => { if (active) m.easeTo({ ...view, pitch: 67, duration: calm() ? 0 : 1400 }); };
    m.flyTo({ ...view, pitch: 35, duration: calm() ? 0 : 2400, curve: 1.3 });
    m.once('idle', tilt);
    m.on('dragstart', stop); m.on('wheel', stop); m.on('touchstart', stop);
    return () => { stop(); m.off('idle', tilt); m.off('dragstart', stop); m.off('wheel', stop); m.off('touchstart', stop); };
  }, [target?.key, target?.pad.bottom, target?.pad.left, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource('track') as maplibregl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: (track?.lines ?? []).filter((l) => l.path.length > 1).map((l) => ({
        type: 'Feature', properties: { t: l.kind, on: l.on }, geometry: { type: 'LineString', coordinates: l.path },
      })),
    });
    // Beim Ansehen eines Tages treten die Pisten zurück, damit die eigene Spur lesbar bleibt.
    for (const l of ['run', 'route', 'run-edge']) m.setPaintProperty(l, 'line-opacity', track?.dim ? 0.35 : 1);
  }, [track, ready]);

  // Eigener Standort und Freunde
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const seen = useRef(false);
  const landing = useRef(false); // Anflug auf den Standort läuft noch
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const old = markers.current, now = new Set(pins.map((p) => p.id));
    for (const [id, mk] of old) if (!now.has(id)) { mk.remove(); old.delete(id); }
    for (const p of pins) {
      const mk = old.get(p.id);
      if (mk) mk.setLngLat(p.at);
      else old.set(p.id, new maplibregl.Marker({ element: pinElement(p), anchor: p.me ? 'center' : 'bottom', opacityWhenCovered: p.me ? '1' : '0.45' }).setLngLat(p.at).addTo(m));
    }
    const me = pins.find((p) => p.me);
    (m.getSource('me') as maplibregl.GeoJSONSource).setData(me?.acc && me.acc > 8 ? ring(me.at, Math.min(me.acc, 2000)) : EMPTY);
    if (!me) { seen.current = false; return; }
    const view = old.get(me.id)!.getElement(), turned = me.heading !== null && me.heading !== undefined;
    view.classList.toggle('aim', turned);
    if (turned) view.style.setProperty('--h', `${me.heading! - m.getBearing()}deg`);
    if (!follow) return;
    untouched.current = false;
    const first = !seen.current;
    seen.current = true;
    if (!first && (m.isMoving() || landing.current)) return;
    const p = m.project(me.at), { clientWidth: w, clientHeight: h } = m.getContainer(), left = latest.current.wide ? 390 : 0, low = h - latest.current.covered;
    if (first || p.x < left + (w - left) * 0.3 || p.x > left + (w - left) * 0.7 || p.y < low * 0.3 || p.y > low * 0.75) {
      const padding = { left, right: 0, top: 60, bottom: latest.current.covered };
      if (!first) { m.easeTo({ center: me.at, padding, duration: calm() ? 0 : 900 }); return; }
      // Ein grober Standort braucht Abstand, damit der ganze Kreis zu sehen ist.
      const room = Math.log2((78271.5 * Math.cos((me.at[1] * Math.PI) / 180) * Math.min(w - left, low - 60) * 0.4) / (me.acc || 5));
      const zoom = Math.min(Math.max(m.getZoom(), 14.4), room);
      // Beim Flug fehlen am Ziel noch die Höhendaten. Erst danach trifft die Kamera den Punkt genau, im Gebirge sonst oft kilometerweit daneben.
      landing.current = true;
      m.flyTo({ center: me.at, zoom, pitch: 35, padding, duration: calm() ? 0 : 2200, freezeElevation: true });
      m.once('idle', () => {
        landing.current = false;
        const now = latest.current, spot = now.pins.find((p) => p.me);
        if (now.follow && spot) m.easeTo({ center: spot.at, zoom, pitch: 55, padding: { ...padding, bottom: now.covered }, duration: calm() ? 0 : 900 });
      });
    }
  }, [pins, follow, ready]);
  useEffect(() => { if (!follow) seen.current = false; }, [follow]);
  // Beim Drehen der Karte zeigt der Blickkegel weiter in die echte Richtung.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const turn = () => {
      const me = latest.current.pins.find((p) => p.me);
      if (me && me.heading !== null && me.heading !== undefined) markers.current.get(me.id)?.getElement().style.setProperty('--h', `${me.heading - m.getBearing()}deg`);
    };
    m.on('rotate', turn);
    return () => { m.off('rotate', turn); };
  }, [ready]);

  // Wiedergabe: Die Kamera fährt den ganzen Tag in gut 25 Sekunden ab.
  useEffect(() => {
    const m = map.current, path = track?.lines[0]?.path;
    if (!m || !ready || !replay || !path || path.length < 5) return;
    const at = [0], cos = Math.cos((path[0][1] * Math.PI) / 180);
    for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot((path[i][0] - path[i - 1][0]) * cos, path[i][1] - path[i - 1][1]) * 111195);
    const total = at[at.length - 1], time = calm() ? 1 : Math.min(45000, 14000 + total * 0.9), src = m.getSource('replay') as maplibregl.GeoJSONSource;
    const mark = new maplibregl.Marker({ element: pinElement({ id: 'r', name: '', color: color.mark, at: path[0], me: true }) }).setLngLat(path[0]).addTo(m);
    const bearing = m.getBearing();
    let frame = 0, begin = 0, eye = path[0], drawn = 0;
    const end = () => { cancelAnimationFrame(frame); mark.remove(); src.setData({ type: 'FeatureCollection', features: [] }); m.off('dragstart', stop); };
    const stop = () => { end(); latest.current.onReplayEnd(); };
    const run = (now: number) => {
      begin ||= now;
      const f = Math.min(1, (now - begin) / time), d = f * total;
      let i = 1;
      while (i < at.length - 1 && at[i] < d) i++;
      const u = (d - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1]), p: [number, number] = [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * u, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * u];
      mark.setLngLat(p);
      eye = [eye[0] + (p[0] - eye[0]) * 0.05, eye[1] + (p[1] - eye[1]) * 0.05];
      if (now - drawn > 90) { drawn = now; src.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...path.slice(0, i), p] } }); }
      m.jumpTo({ center: eye, bearing: bearing + Math.sin(f * Math.PI * 2) * 28, pitch: 62, zoom: 14 });
      if (f < 1) frame = requestAnimationFrame(run); else stop();
    };
    m.easeTo({ center: path[0], zoom: 14, pitch: 62, duration: calm() ? 0 : 1200 });
    const wait = setTimeout(() => { frame = requestAnimationFrame(run); }, calm() ? 0 : 1300);
    m.on('dragstart', stop);
    return () => { clearTimeout(wait); end(); };
  }, [replay, ready]);

  // Ruhige Kreisfahrt hinter der Anmeldung, danach zurück zur Übersicht
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (!tour) { if (untouched.current) m.flyTo({ ...opening(latest.current, box.current!), duration: calm() ? 0 : 2600 }); return; }
    m.jumpTo(TOUR);
    if (calm()) return;
    let frame = 0, last = 0, started = false, pace = 16, begin = 0;
    const spin = (now: number) => {
      if (last && !document.hidden) { m.setBearing(m.getBearing() + Math.min(60, now - last) * 0.0016); pace += (Math.min(now - last, 1000) - pace) * 0.12; }
      last = now; begin ||= now;
      if (pace < 130 && now - begin < 120_000) frame = requestAnimationFrame(spin); // schwache Geräte und Akku schonen
    };
    const go = () => { if (!started) { started = true; frame = requestAnimationFrame(spin); } };
    m.once('idle', go);
    return () => { m.off('idle', go); cancelAnimationFrame(frame); };
  }, [tour, ready]);

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'linear-gradient(#8FC1EE, #EDF3F9 45%)' }}>
      <style>{`
        .maplibregl-ctrl-bottom-right, .maplibregl-ctrl-bottom-left { bottom: ${covered}px; transition: bottom .25s; }
        .maplibregl-ctrl-bottom-left { left: ${wide ? 390 : 0}px; }
        .maplibregl-ctrl-attrib { max-width: min(620px, calc(100vw - ${wide ? 480 : 80}px)); }
        .maplibregl-ctrl-group { border-radius: 14px !important; overflow: hidden; box-shadow: 0 4px 18px rgba(1,30,69,.16) !important; }
        .maplibregl-ctrl-group button { width: 42px !important; height: 42px !important; }
        ${tour ? '.maplibregl-ctrl-group { display: none; }' : ''}
        .pin { display: flex; flex-direction: column; align-items: center; pointer-events: none; }
        .pin i { width: 36px; height: 36px; border-radius: 50% 50% 50% 6px; rotate: -45deg; background: var(--c); border: 3px solid #fff; box-shadow: 0 4px 12px rgba(1,30,69,.35); display: grid; place-items: center; order: 2; }
        .pin i b { rotate: 45deg; color: #fff; font: 700 15px/1 system-ui; }
        .pin span { order: 1; background: #011E45; color: #fff; font: 600 12px/1 system-ui; padding: 5px 8px; border-radius: 9px; margin-bottom: 5px; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .pin.me { width: 22px; height: 22px; border-radius: 50%; background: var(--c); border: 3.5px solid #fff; box-shadow: 0 2px 10px rgba(1,30,69,.4); }
        .pin.me::after { content: ''; position: absolute; inset: -4px; z-index: -1; border-radius: 50%; border: 3px solid var(--c); animation: pulse 2s ease-out infinite; }
        .pin.me em { display: none; position: absolute; left: 50%; bottom: 50%; width: 58px; height: 62px; margin-left: -29px; transform-origin: 50% 100%; transform: rotate(var(--h, 0deg)); background: radial-gradient(circle at 50% 100%, var(--c) 0, transparent 72%); clip-path: polygon(50% 100%, 0 0, 100% 0); opacity: .55; z-index: -1; }
        .pin.me.aim em { display: block; }
        .pin.me u { position: absolute; inset: -3.5px; border-radius: 50%; background: var(--c); border: 3.5px solid #fff; }
        @keyframes pulse { from { transform: scale(1); opacity: .8 } to { transform: scale(2.4); opacity: 0 } }
        @media (prefers-reduced-motion: reduce) { .pin.me::after { animation: none } }
      `}</style>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} data-ready={ready} />
      {error && <p role="alert" style={{ position: 'absolute', inset: '45% 24px auto', textAlign: 'center', font: '16px system-ui', color: color.ink }}>{error}</p>}
    </div>
  );
}
