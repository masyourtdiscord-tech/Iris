// Minimal OBJ reader for Valve's CS2 weapon geometry: positions, normals and triangles (polygons are fanned).
// Seams split vertices (v = vt = vn counts), so `weld()` merges equal positions before finding the physical parts.
import fs from 'node:fs';

export function readObj(file) {
  const txt = fs.readFileSync(file, 'utf8');
  const P = [], N = [], tri = [], triN = [];
  for (const line of txt.split('\n')) {
    if (line.startsWith('v ')) { const a = line.trim().split(/\s+/); P.push(+a[1], +a[2], +a[3]); }
    else if (line.startsWith('vn ')) { const a = line.trim().split(/\s+/); N.push(+a[1], +a[2], +a[3]); }
    else if (line.startsWith('f ')) {
      const a = line.trim().split(/\s+/).slice(1).map(s => s.split('/'));
      const vi = a.map(x => +x[0] - 1), ni = a.map(x => (x[2] ? +x[2] : +x[0]) - 1);
      for (let k = 1; k + 1 < vi.length; k++) { tri.push(vi[0], vi[k], vi[k + 1]); triN.push(ni[0], ni[k], ni[k + 1]); }
    }
  }
  return { P: new Float32Array(P), N: new Float32Array(N), tri: new Uint32Array(tri), triN: new Uint32Array(triN) };
}

export function bbox(P) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
  return { mn, mx };
}

// connected parts after welding equal positions (quantised to 1e-3)
export function parts(P, tri) {
  const nv = P.length / 3, key = new Map(), weld = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    const k = Math.round(P[i * 3] * 1000) + ',' + Math.round(P[i * 3 + 1] * 1000) + ',' + Math.round(P[i * 3 + 2] * 1000);
    let w = key.get(k); if (w === undefined) { w = key.size; key.set(k, w); } weld[i] = w;
  }
  const par = new Int32Array(key.size).map((_, i) => i);
  const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  for (let t = 0; t < tri.length; t += 3) { uni(weld[tri[t]], weld[tri[t + 1]]); uni(weld[tri[t]], weld[tri[t + 2]]); }
  const id = new Map(), triPart = new Int32Array(tri.length / 3);
  for (let t = 0; t < tri.length; t += 3) { const r = find(weld[tri[t]]); let p = id.get(r); if (p === undefined) { p = id.size; id.set(r, p); } triPart[t / 3] = p; }
  return { triPart, count: id.size };
}
