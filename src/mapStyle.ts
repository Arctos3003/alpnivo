import type { StyleSpecification } from 'maplibre-gl';
import { color, grade, tour } from './theme';

const font = ['Noto Sans Regular'];
const bold = ['Noto Sans Bold'];
const halo = { 'text-halo-color': 'rgba(255,255,255,0.92)', 'text-halo-width': 1.6 };
const isRun: any = ['==', ['get', 'k'], 'r'];
const isLift: any = ['==', ['get', 'k'], 'l'];
const isLine: any = ['!=', ['geometry-type'], 'Polygon'];
const runColor: any = ['match', ['get', 't'], ...Object.entries(grade).flatMap(([k, v]) => [k, v.color]), grade.offen.color];
const width = (a: number, b: number, c: number): any => ['interpolate', ['exponential', 1.5], ['zoom'], 10, a, 14, b, 17, c];
const round = { 'line-cap': 'round' as const, 'line-join': 'round' as const };
const none = { type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features: [] } };

export const attribution =
  'Pisten: <a href="https://openskidata.org">OpenSkiData / OpenSkiMap.org</a>, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> (ODbL), Skimap.org, Who\'s On First, © Mapterhorn' +
  ' | Gelände: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Tilezen Joerd</a>';

const dem = {
  type: 'raster-dem' as const, encoding: 'terrarium' as const, tileSize: 256, maxzoom: 14,
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
};
export const relief = (look: string) => [`relief://${look}/{z}/{x}/{y}`];
export const EXAGGERATION = 1.25;

/** painted: Gelände selbst gemalt (relief.ts). Sonst die einfache Schattierung der Karte. */
export const style = (painted: boolean): StyleSpecification => ({
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    base: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    terrain: painted ? { ...dem, tiles: ['dem://dem/{z}/{x}/{y}'] } : dem,
    ...(painted ? { relief: { type: 'raster', tiles: relief('winter'), tileSize: 256, maxzoom: 14 } } : { shade: dem }),
    ski: none, tours: none, track: none, areas: none, replay: none, me: none,
  } as StyleSpecification['sources'],
  terrain: { source: 'terrain', exaggeration: EXAGGERATION },
  sky: {
    'sky-color': '#5BA3E6', 'horizon-color': '#DDEBF7', 'fog-color': '#E4EEF7',
    'sky-horizon-blend': 0.75, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.72, 'atmosphere-blend': 0,
  },
  state: { marked: { default: '' } },
  light: { anchor: 'map', position: [1.3, 315, 40], intensity: 0.28 },
  layers: [
    { id: 'snow', type: 'background', paint: { 'background-color': '#EDF3F9' } },
    painted
      ? { id: 'relief', type: 'raster', source: 'relief', paint: { 'raster-fade-duration': 250 } }
      : { id: 'shade', type: 'hillshade', source: 'shade', paint: { 'hillshade-exaggeration': 0.6, 'hillshade-shadow-color': '#4B6484', 'hillshade-highlight-color': '#FFFFFF', 'hillshade-accent-color': '#7C93AF' } },
    { id: 'wood', type: 'fill', source: 'base', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': '#456F61', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0.32, 11, 0.42, 14, 0.5], 'fill-antialias': false } },
    { id: 'ice', type: 'fill', source: 'base', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'ice'], paint: { 'fill-color': '#CFE9FA', 'fill-opacity': 0.4 } },
    { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', paint: { 'fill-color': '#7FB4DD' } },
    { id: 'stream', type: 'line', source: 'base', 'source-layer': 'waterway', minzoom: 11, paint: { 'line-color': '#8FBFE2', 'line-width': 1, 'line-opacity': 0.7 } },
    { id: 'road-edge', type: 'line', source: 'base', 'source-layer': 'transportation', minzoom: 12, filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'], true, false], layout: round, paint: { 'line-color': '#93A3B5', 'line-width': width(1, 3.4, 11), 'line-opacity': 0.6 } },
    { id: 'road', type: 'line', source: 'base', 'source-layer': 'transportation', filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'], true, false], layout: round, paint: { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], '#F3D9A0', '#F7F4EC'], 'line-width': width(0.6, 2.2, 8.5) } },
    { id: 'border', type: 'line', source: 'base', 'source-layer': 'boundary', filter: ['==', ['get', 'admin_level'], 2], paint: { 'line-color': '#4F6078', 'line-width': 1.2, 'line-dasharray': [4, 2], 'line-opacity': 0.7 } },

    { id: 'run-area', type: 'fill', source: 'ski', minzoom: 11, filter: ['all', isRun, ['!', isLine]], paint: { 'fill-color': runColor, 'fill-opacity': 0.2 } },
    { id: 'marked', type: 'line', source: 'ski', filter: ['==', ['get', 'id'], ''], layout: round, paint: { 'line-color': color.mark, 'line-width': width(8, 15, 28) } },
    { id: 'run-edge', type: 'line', source: 'ski', minzoom: 10.5, filter: ['all', isRun, isLine], layout: round, paint: { 'line-color': '#ffffff', 'line-width': width(2.4, 7, 18), 'line-opacity': 0.95 } },
    { id: 'run', type: 'line', source: 'ski', filter: ['all', isRun, isLine, ['!=', ['get', 't'], 'route']], layout: round, paint: { 'line-color': runColor, 'line-width': width(1.2, 4, 11) } },
    { id: 'route', type: 'line', source: 'ski', filter: ['all', isRun, isLine, ['==', ['get', 't'], 'route']], paint: { 'line-color': runColor, 'line-width': width(1.2, 3.4, 9), 'line-dasharray': [2, 1.2] } },
    { id: 'lift', type: 'line', source: 'ski', minzoom: 9.5, filter: isLift, paint: { 'line-color': '#16243A', 'line-width': width(0.9, 1.6, 2.4), 'line-dasharray': [4, 2], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.9, 12.7, 0] } },
    { id: 'hit', type: 'line', source: 'ski', minzoom: 11, paint: { 'line-color': '#000', 'line-opacity': 0.001, 'line-width': 24 } },

    { id: 'tour-edge', type: 'line', source: 'tours', minzoom: 9.5, layout: round, paint: { 'line-color': ['case', ['==', ['get', 'id'], ['global-state', 'marked']], color.mark, '#ffffff'], 'line-width': ['case', ['==', ['get', 'id'], ['global-state', 'marked']], 12, 5.5] } },
    { id: 'tour', type: 'line', source: 'tours', minzoom: 8.5, paint: { 'line-color': tour, 'line-width': width(1.4, 3, 7), 'line-dasharray': [1.6, 1.1] } },
    { id: 'tour-hit', type: 'line', source: 'tours', minzoom: 11, paint: { 'line-color': '#000', 'line-opacity': 0.001, 'line-width': 24 } },
    { id: 'me-acc', type: 'fill', source: 'me', paint: { 'fill-color': color.brand, 'fill-opacity': 0.18 } },
    { id: 'me-edge', type: 'line', source: 'me', paint: { 'line-color': color.brand, 'line-width': 1.5, 'line-opacity': 0.7 } },

    { id: 'track-edge', type: 'line', source: 'track', layout: round, paint: { 'line-color': ['case', ['get', 'on'], color.mark, '#ffffff'], 'line-width': ['case', ['get', 'on'], 14, 8] } },
    { id: 'track', type: 'line', source: 'track', layout: round, paint: { 'line-color': ['match', ['get', 't'], 'lift', '#6B7C93', 'run', color.brand, color.soft], 'line-width': 4.5 } },
    { id: 'replay', type: 'line', source: 'replay', layout: round, paint: { 'line-color': color.mark, 'line-width': 5 } },

    { id: 'house', type: 'fill-extrusion', source: 'base', 'source-layer': 'building', minzoom: 13.2, paint: { 'fill-extrusion-color': '#EDE6DC', 'fill-extrusion-height': ['+', 2, ['*', 1.5, ['coalesce', ['get', 'render_height'], 6]]], 'fill-extrusion-base': 0, 'fill-extrusion-vertical-gradient': true } },

    { id: 'run-way', type: 'symbol', source: 'ski', minzoom: 14.2, filter: ['all', isRun, isLine], layout: { 'symbol-placement': 'line', 'symbol-spacing': 90, 'text-field': '›', 'text-font': bold, 'text-size': 19, 'text-keep-upright': false, 'text-allow-overlap': true, 'text-ignore-placement': true, 'text-offset': [0, -0.08] }, paint: { 'text-color': '#ffffff' } },
    { id: 'run-ref', type: 'symbol', source: 'ski', minzoom: 12.3, filter: ['all', isRun, isLine, ['has', 'ref']], layout: { 'symbol-placement': 'line-center', 'icon-image': ['concat', 'badge-', ['get', 't']], 'icon-text-fit': 'both', 'icon-text-fit-padding': [2, 5, 2, 5], 'text-field': ['get', 'ref'], 'text-font': bold, 'text-size': 11, 'text-rotation-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport', 'icon-pitch-alignment': 'viewport' }, paint: { 'text-color': '#ffffff' } },
    { id: 'run-name', type: 'symbol', source: 'ski', minzoom: 13.6, filter: ['all', isRun, isLine], layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'n'], 'text-font': bold, 'text-size': 12, 'text-offset': [0, 1.1] }, paint: { 'text-color': runColor, ...halo } },
    { id: 'tour-name', type: 'symbol', source: 'tours', minzoom: 12.2, layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'n'], 'text-font': bold, 'text-size': 12, 'text-offset': [0, 1.1] }, paint: { 'text-color': tour, ...halo } },
    { id: 'lift-name', type: 'symbol', source: 'ski', minzoom: 12.6, filter: isLift, layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'n'], 'text-font': bold, 'text-size': 11.5, 'text-offset': [0, 1], 'text-max-width': 9 }, paint: { 'text-color': '#16243A', ...halo } },
    { id: 'peak', type: 'symbol', source: 'base', 'source-layer': 'mountain_peak', minzoom: 9.5, layout: { 'text-field': ['concat', '▲ ', ['get', 'name'], ['case', ['has', 'ele'], ['concat', '\n', ['to-string', ['get', 'ele']], ' m'], '']], 'text-font': font, 'text-size': 11, 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': '#3A4A60', ...halo } },
    { id: 'place', type: 'symbol', source: 'base', 'source-layer': 'place', filter: ['match', ['get', 'class'], ['city', 'town', 'village'], true, false], layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': ['match', ['get', 'class'], 'city', 15, 'town', 13, 12], 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': '#33445C', ...halo } },
    { id: 'area', type: 'symbol', source: 'areas', maxzoom: 12, filter: ['!', ['get', 's']], layout: { 'icon-image': 'area', 'icon-allow-overlap': ['step', ['zoom'], false, 9, true], 'icon-size': ['interpolate', ['linear'], ['get', 'km'], 0, 0.62, 60, 0.85, 250, 1.1], 'text-field': ['get', 'n'], 'text-font': bold, 'text-size': ['interpolate', ['linear'], ['get', 'km'], 0, 11, 200, 14], 'text-anchor': 'top', 'text-offset': [0, 0.9], 'text-optional': true, 'symbol-sort-key': ['-', 0, ['get', 'km']] }, paint: { 'text-color': color.brand, ...halo } },
    // Favoriten immer zeigen, auch wenn sie sich mit anderen Zeichen überschneiden
    { id: 'star', type: 'symbol', source: 'areas', maxzoom: 12.6, filter: ['get', 's'], layout: { 'icon-image': 'star', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'text-field': ['get', 'n'], 'text-font': bold, 'text-size': 14, 'text-anchor': 'top', 'text-offset': [0, 1.05], 'text-optional': true }, paint: { 'text-color': color.ink, ...halo } },
  ],
} as StyleSpecification);
