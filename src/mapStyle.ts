import type { StyleSpecification } from 'maplibre-gl';
import { color, grade } from './theme';

const font = ['Noto Sans Regular'];
const bold = ['Noto Sans Bold'];
const halo = { 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 };
const isRun: any = ['==', ['get', 'k'], 'r'];
const isLift: any = ['==', ['get', 'k'], 'l'];
const isLine: any = ['!=', ['geometry-type'], 'Polygon'];
const runColor: any = ['match', ['get', 't'], ...Object.entries(grade).flatMap(([k, v]) => [k, v.color]), grade.offen.color];
const width = (a: number, b: number, c: number): any => ['interpolate', ['exponential', 1.5], ['zoom'], 10, a, 14, b, 17, c];

export const attribution =
  'Pisten: <a href="https://openskidata.org">OpenSkiData / OpenSkiMap.org</a>, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> (ODbL), Skimap.org, Who\'s On First, © Mapterhorn' +
  ' | Gelände: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Tilezen Joerd</a>';

const dem = {
  type: 'raster-dem' as const, encoding: 'terrarium' as const, tileSize: 256, maxzoom: 14,
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
};

export const style: StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    base: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    terrain: dem,
    shade: dem, // getrennt vom 3D-Gelände, sonst leidet die Schattierung
    track: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    ski: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
  },
  terrain: { source: 'terrain', exaggeration: 1.2 },
  sky: { 'sky-color': '#8FBCE6', 'horizon-color': '#E9F2FA', 'fog-color': '#EEF3F8', 'fog-ground-blend': 0.8 },
  layers: [
    { id: 'snow', type: 'background', paint: { 'background-color': '#F7FAFD' } },
    { id: 'wood', type: 'fill', source: 'base', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': '#C3D6CC', 'fill-opacity': 0.8 } },
    { id: 'ice', type: 'fill', source: 'base', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'ice'], paint: { 'fill-color': '#DDEFFB' } },
    { id: 'shade', type: 'hillshade', source: 'shade', paint: { 'hillshade-exaggeration': 0.45, 'hillshade-shadow-color': '#4B6484', 'hillshade-highlight-color': '#FFFFFF', 'hillshade-accent-color': '#7C93AF' } },
    { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', paint: { 'fill-color': '#A9CBE6' } },
    { id: 'stream', type: 'line', source: 'base', 'source-layer': 'waterway', minzoom: 11, paint: { 'line-color': '#A9CBE6', 'line-width': 1 } },
    { id: 'road', type: 'line', source: 'base', 'source-layer': 'transportation', filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'], true, false], paint: { 'line-color': '#B4BFCC', 'line-width': width(0.5, 1.5, 6) } },
    { id: 'house', type: 'fill', source: 'base', 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': '#CDD5DE' } },
    { id: 'border', type: 'line', source: 'base', 'source-layer': 'boundary', filter: ['==', ['get', 'admin_level'], 2], paint: { 'line-color': '#8A99AD', 'line-width': 1.2, 'line-dasharray': [4, 2] } },

    { id: 'run-area', type: 'fill', source: 'ski', minzoom: 11, filter: ['all', isRun, ['!', isLine]], paint: { 'fill-color': runColor, 'fill-opacity': 0.22 } },
    { id: 'marked', type: 'line', source: 'ski', filter: ['==', ['get', 'id'], ''], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color.mark, 'line-width': width(7, 13, 24) } },
    { id: 'run-edge', type: 'line', source: 'ski', minzoom: 11, filter: ['all', isRun, isLine], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': width(2, 5.5, 14) } },
    { id: 'run', type: 'line', source: 'ski', filter: ['all', isRun, isLine], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': runColor, 'line-width': width(1, 3, 9) } },
    { id: 'lift', type: 'line', source: 'ski', minzoom: 10, filter: isLift, paint: { 'line-color': '#6B3FA0', 'line-width': width(0.8, 2, 4), 'line-dasharray': [3, 1.2] } },
    { id: 'hit', type: 'line', source: 'ski', minzoom: 11, paint: { 'line-color': '#000', 'line-opacity': 0.001, 'line-width': 22 } },

    { id: 'track-edge', type: 'line', source: 'track', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', ['get', 'on'], color.mark, '#ffffff'], 'line-width': ['case', ['get', 'on'], 13, 7] } },
    { id: 'track', type: 'line', source: 'track', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 't'], 'lift', '#6B3FA0', 'run', grade.rot.color, color.soft], 'line-width': 4 } },
    { id: 'me', type: 'circle', source: 'track', filter: ['==', ['get', 't'], 'me'], paint: { 'circle-radius': 8, 'circle-color': '#1677FF', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } },

    { id: 'run-name', type: 'symbol', source: 'ski', minzoom: 13, filter: ['all', isRun, isLine], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': bold, 'text-size': 12 }, paint: { 'text-color': runColor, ...halo } },
    { id: 'lift-name', type: 'symbol', source: 'ski', minzoom: 13, filter: isLift, layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'n'], 'text-font': font, 'text-size': 12 }, paint: { 'text-color': '#4E2A7C', ...halo } },
    { id: 'peak', type: 'symbol', source: 'base', 'source-layer': 'mountain_peak', minzoom: 10, layout: { 'text-field': ['concat', '▲\n', ['get', 'name'], ['case', ['has', 'ele'], ['concat', '\n', ['to-string', ['get', 'ele']], ' m'], '']], 'text-font': font, 'text-size': 11, 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': color.soft, ...halo } },
    { id: 'place', type: 'symbol', source: 'base', 'source-layer': 'place', filter: ['match', ['get', 'class'], ['city', 'town', 'village'], true, false], layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': ['match', ['get', 'class'], 'city', 16, 'town', 14, 12], 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': color.ink, ...halo } },
  ],
};
