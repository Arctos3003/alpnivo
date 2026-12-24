// Schreibt nach dem Web-Export den Service Worker mit der Liste aller Dateien.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !['metadata.json', 'sw.js', '.nojekyll'].includes(f.name))
  .map((f) => `${f.parentPath}/${f.name}`.replace(/^dist\//, '')).sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(`dist/${f}`));
const list = files.map((f) => (f === 'index.html' ? '/ski-app/' : `/ski-app/${f}`));
writeFileSync('dist/sw.js', readFileSync('scripts/sw.js', 'utf8').replace(/= __FILES__/, `= ${JSON.stringify(list)}`).replace(/ski-app-__VERSION__/, `ski-app-${hash.digest('hex').slice(0, 12)}`));
writeFileSync('dist/.nojekyll', ''); // sonst lässt GitHub Pages den Ordner _expo weg
