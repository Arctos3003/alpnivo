// Kleine 3D-Modelle für die Karte. Maße in Metern, z zeigt nach oben, y in Fahrtrichtung des Lifts.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Paint = string | ((x: number, y: number, z: number) => string);
function paint(g: BufferGeometry, c: Paint) {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  flat.computeVertexNormals(); // flache Flächen: wirkt aus der Ferne klarer
  const p = flat.getAttribute('position'), out = new Float32Array(p.count * 3), col = new Color();
  for (let i = 0; i < p.count; i++) {
    col.set(typeof c === 'string' ? c : c(p.getX(i), p.getY(i), p.getZ(i)));
    out.set([col.r, col.g, col.b], i * 3);
  }
  flat.setAttribute('color', new BufferAttribute(out, 3));
  return flat;
}
const box = (w: number, d: number, h: number, x: number, y: number, z: number, c: Paint) =>
  paint(new BoxGeometry(w, d, h).translate(x, y, z), c);
const join = (list: BufferGeometry[]) => mergeGeometries(list)!;
const cone = (r: number, h: number, z: number, sides: number) => new ConeGeometry(r, h, sides, 1, true).rotateX(Math.PI / 2).translate(0, 0, z + h / 2);

/** Nadelbaum, 1 m hoch, wird beim Setzen skaliert. Oben liegt Schnee. */
export const tree = () => join([
  paint(cone(0.25, 0.62, 0.06, 6), (_x, _y, z) => (z > 0.5 ? '#54776A' : '#23463C')),
  paint(cone(0.17, 0.56, 0.44, 6), (_x, _y, z) => (z > 0.8 ? '#F4F8FB' : '#2F584B')),
]);

/** Mast mit Höhe 1, wird auf die nötige Länge gestreckt. */
export const pole = () => paint(new CylinderGeometry(0.42, 0.75, 1, 7).rotateX(Math.PI / 2).translate(0, 0, 0.5), '#6E7C8E');
/** Querträger mit Rollenbatterien, Ursprung auf Seilhöhe. */
export const arm = () => join([
  box(7.4, 0.55, 0.55, 0, 0, 0.75, '#4E5B6D'),
  box(0.5, 3.4, 0.55, 3.2, 0, 0.3, '#2A3546'), box(0.5, 3.4, 0.55, -3.2, 0, 0.3, '#2A3546'),
]);
/** Stationsgebäude mit verschneitem Dach und offener Einfahrt. */
export const station = () => {
  const roof = new CylinderGeometry(7.6, 7.6, 18, 12, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 0.42).translate(0, 0, 0);
  return join([
    box(13, 17, 5.4, 0, 0, 2.2, (_x, _y, z) => (z > 0 ? '#C9D3DE' : '#8C99A9')),
    box(13.3, 17.3, 1.3, 0, 0, 3.4, '#0B4F9E'),
    box(9, 17.8, 3.2, 0, 0, 1.4, '#1B2B44'),
    paint(roof.translate(0, 0, 4.9), '#FFFFFF'),
  ]);
};
/** Kabine, hängt vom Seil (Ursprung) nach unten. Die weißen Teile bekommen die Farbe der Bahn. */
export const cabin = () => join([
  box(0.24, 0.24, 1.1, 0, 0, -0.45, '#3B4656'),
  box(2.0, 2.4, 0.35, 0, 0, -1.0, '#FFFFFF'),
  box(2.4, 2.8, 1.1, 0, 0, -1.7, '#1C2C46'),
  box(2.4, 2.8, 1.1, 0, 0, -2.75, '#FFFFFF'),
]);
export const chair = () => join([
  box(0.2, 0.2, 1.6, 0, 0, -0.75, '#3B4656'),
  box(3.6, 0.28, 1.2, 0, -0.45, -1.75, '#FFFFFF'),
  box(3.6, 1.2, 0.28, 0, 0.1, -2.4, '#22304A'),
]);
export const hanger = () => join([box(0.18, 0.18, 2.4, 0, 0, -1.15, '#3B4656'), box(1.7, 0.26, 0.26, 0, 0, -2.4, '#E8A21C')]);
export const railcar = () => join([
  box(3, 12, 0.9, 0, 0, 0.9, '#FFFFFF'), box(3.05, 12.05, 1.2, 0, 0, 1.9, '#16243A'), box(3, 12, 0.7, 0, 0, 2.8, '#FFFFFF'),
]);
