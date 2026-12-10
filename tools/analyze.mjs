// Prints each weapon's bounding box and part count, to choose the projection axes.
import fs from 'node:fs'; import path from 'node:path';
import { readObj, bbox, parts } from './obj.mjs';
const dir = process.argv[2];
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.obj')).sort()) {
  const m = readObj(path.join(dir, f)), b = bbox(m.P), p = parts(m.P, m.tri);
  const ext = b.mn.map((v, k) => +(b.mx[k] - v).toFixed(1));
  console.log(f.padEnd(34), 'tris', String(m.tri.length / 3).padStart(6), 'parts', String(p.count).padStart(4), 'ext', ext.join(' / '), 'min', b.mn.map(v => v.toFixed(1)).join(','));
}
