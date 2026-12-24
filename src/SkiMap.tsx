'use dom';

import 'maplibre-gl/dist/maplibre-gl.css';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { attribution, style } from './mapStyle';
import type { Box, Track } from './types';

type Props = {
  dom?: import('expo/dom').DOMProps;
  target: { id: string; box: Box; pad: { left: number; bottom: number } } | null;
  wide: boolean;
  track: Track | null;
  covered: number; // px am unteren Rand, die von der App verdeckt sind
  onPick: (id: string | null) => Promise<void>;
};

const austria: Box = [9.5, 46.35, 17.2, 49.05];

export default function SkiMap({ target, wide, track, covered, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const untouched = useRef(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let m: maplibregl.Map;
    const start = { padding: { top: 70, right: 20, bottom: 40, left: wide ? 400 : 20 } };
    try {
      m = new maplibregl.Map({
        container: box.current!, style, bounds: austria, maxPitch: 75, maxZoom: 18, minZoom: 5,
        attributionControl: false, fitBoundsOptions: start,
      });
    } catch {
      setError('Dieses Gerät kann die 3D-Karte nicht anzeigen (WebGL fehlt).');
      return;
    }
    map.current = m;
    (box.current as any).map = m; // für automatische Tests
    m.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: attribution }), 'bottom-right');
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    // Hat das Fenster beim Start noch keine richtige Größe, landet die Karte am Äquator.
    // Deshalb neu auf Österreich ausrichten, bis jemand sie bewegt oder etwas auswählt.
    m.on('resize', () => { if (untouched.current) m.fitBounds(austria, { ...start, duration: 0 }); });
    m.on('movestart', (e) => { if (e.originalEvent) untouched.current = false; });
    for (const b of m.getContainer().querySelectorAll('.maplibregl-ctrl-group button')) b.addEventListener('click', () => { untouched.current = false; });
    m.on('load', async () => {
      try {
        const geo = await import('../data/geo.json');
        (m.getSource('ski') as maplibregl.GeoJSONSource).setData(geo.default);
        setReady(true);
      } catch {
        setError('Die Pistendaten konnten nicht geladen werden.');
      }
    });
    m.on('click', (e) => {
      const hit = m.queryRenderedFeatures(e.point, { layers: ['hit'] })[0];
      pick.current(hit ? String(hit.properties.id) : null);
    });
    m.on('mousemove', (e) => {
      m.getCanvas().style.cursor = m.queryRenderedFeatures(e.point, { layers: ['hit'] }).length ? 'pointer' : '';
    });
    return () => m.remove();
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    m.setFilter('marked', ['==', ['get', 'id'], target?.id ?? '']);
    if (!target) return;
    untouched.current = false;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Ausschnitt selbst berechnen: cameraForBounds trifft mit 3D-Gelände daneben.
    const pad = { top: 100, right: 60, left: 40 + target.pad.left, bottom: 40 + target.pad.bottom };
    const [w, south, e, north] = target.box;
    const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
    const { clientWidth, clientHeight } = m.getContainer();
    const fit = Math.min(
      Math.max(80, clientWidth - pad.left - pad.right) / Math.max((e - w) / 360, 1e-6),
      Math.max(80, clientHeight - pad.top - pad.bottom) / Math.max(y(north) - y(south), 1e-6),
    );
    // 512 px Kachelgröße; etwas Luft, weil die gekippte Ansicht mehr Platz braucht.
    const zoom = Math.min(14.5, Math.log2(fit / 512) - 0.3);
    const center: [number, number] = [(w + e) / 2, (south + north) / 2];
    // Erst flach anfliegen, dann kippen: Vorher sind die Höhendaten am Ziel nicht geladen
    // und die Kamera würde im Berg landen. freezeElevation, weil MapLibre die Höhe des
    // Kartenzentrums sonst nach dem Flug nicht mehr nachführt.
    const view = { center, zoom, bearing: 0, padding: pad, freezeElevation: true };
    if (!wide) {
      const credit = m.getContainer().querySelector('.maplibregl-ctrl-attrib');
      credit?.classList.remove('maplibregl-compact-show'); // bleibt über das ⓘ erreichbar
      credit?.removeAttribute('open');
    }
    let active = true;
    const stop = () => { active = false; };
    const tilt = () => { if (active) m.easeTo({ ...view, pitch: 55, duration: calm ? 0 : 1000 }); };
    m.flyTo({ ...view, pitch: 0, duration: calm ? 0 : 1800 });
    m.once('idle', tilt);
    m.on('dragstart', stop); m.on('wheel', stop); m.on('touchstart', stop);
    return () => { stop(); m.off('idle', tilt); m.off('dragstart', stop); m.off('wheel', stop); m.off('touchstart', stop); };
  }, [target, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource('track') as maplibregl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: [
        ...(track?.lines ?? []).filter((l) => l.path.length > 1).map((l) => ({
          type: 'Feature' as const, properties: { t: l.kind, on: l.on }, geometry: { type: 'LineString' as const, coordinates: l.path },
        })),
        ...(track?.me ? [{ type: 'Feature' as const, properties: { t: 'me' }, geometry: { type: 'Point' as const, coordinates: track.me } }] : []),
      ],
    });
    // Beim Ansehen eines Tages treten die Pisten zurück, damit die eigene Spur lesbar bleibt.
    for (const l of ['run', 'run-edge', 'lift']) m.setPaintProperty(l, 'line-opacity', track?.dim ? 0.3 : 1);
  }, [track, ready]);

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#EEF3F8' }}>
      <style>{`
        .maplibregl-ctrl-bottom-right { bottom: ${covered}px; }
        .maplibregl-ctrl-attrib { max-width: min(620px, calc(100vw - ${wide ? 410 : 24}px)); }
      `}</style>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} data-ready={ready} />
      {error && <p role="alert" style={{ position: 'absolute', inset: '45% 24px auto', textAlign: 'center', font: '16px system-ui', color: '#011E45' }}>{error}</p>}
    </div>
  );
}
