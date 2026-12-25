// The lenses of scoped weapons. Their glass is not paint: without this the skin of the gun's sides is projected onto it, cut in the middle.
//   node tools/lens.mjs [id ...]     finds the lenses in assets/guns/<id>/model.bin.gz and writes them into meta.json (all scoped weapons without ids)
// make-templates.mjs calls the same code for new templates. meta.json gets "glass": [[first, count], ...], ranges of triangles of model.bin.gz.
// A lens is a round, flat (or gently domed) area that looks along the barrel and can be seen from outside, one at each end of the scope's axis.
// (Checked against the CS:GO 2013 OBJs, whose lenses have a material of their own.) A model whose scope is an empty tube gets two discs, added
// after its own vertices and triangles; the source model is not touched.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
/* scopes that lie askew or have a domed glass, told by hand: seeds = a point inside the empty tube at its front and back end (null: that end has its glass); pick = the glass as cylinders along the barrel */
const HAND = { cb_awp: { seeds: [[1.4, 6.4], [0.15, 6.1]] }, cb_g3sg1: { pick: [{ s: 1, x: -0.42, y: 8.2, r: 0.86, z: [0.55, 1.5] }, { s: -1, x: -1, y: 8.03, r: 0.95, z: [-14, -13.7] }], seeds: [null, [-1.14, 7.96]] } };
export const SCOPED = /(^|_)(awp|ssg08|scout|scar20|g3sg1|aug|sg556)$/;

/* distance along (dx, dy, dz) from (x, y, z) to the nearest triangle of the list, or Infinity */
function ray(P, T, list, x, y, z, dx, dy, dz) { let best = Infinity;
  for (const t of list) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], e1x = P[b] - ax, e1y = P[b + 1] - ay, e1z = P[b + 2] - az, e2x = P[c] - ax, e2y = P[c + 1] - ay, e2z = P[c + 2] - az;
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue; const i = 1 / det, tx = x - ax, ty = y - ay, tz = z - az, u = (tx * px + ty * py + tz * pz) * i; if (u < -1e-6 || u > 1 + 1e-6) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * i; if (v < -1e-6 || u + v > 1 + 1e-6) continue; const d = (e2x * qx + e2y * qy + e2z * qz) * i; if (d > 1e-4 && d < best) best = d; }
  return best; }

/* round areas that look along the barrel: { s: 1 towards the muzzle / -1 towards the shooter, x, y, z, d, tris } */
function discs(P, T) { const key = (i) => Math.round(P[i * 3] * 1000) + ',' + Math.round(P[i * 3 + 1] * 1000) + ',' + Math.round(P[i * 3 + 2] * 1000), par = new Map(), find = (x) => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; }, flat = [];
  for (let t = 0; t < T.length; t += 3) { const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3], u = [0, 1, 2].map(k => P[b + k] - P[a + k]), v = [0, 1, 2].map(k => P[c + k] - P[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n); if (l < 1e-9 || Math.abs(n[2]) / l < 0.8) continue;
    const s = Math.sign(n[2]), ks = [0, 1, 2].map(j => key(T[t + j]) + '|' + s); flat.push([t, l / 2, s, ks[0]]); for (const q of ks) if (!par.has(q)) par.set(q, q); for (const q of ks.slice(1)) { const x = find(ks[0]), y = find(q); if (x !== y) par.set(y, x); } }
  const M = new Map(); for (const [t, ar, s, q] of flat) { const r = find(q); let m = M.get(r); if (!m) M.set(r, m = { s, ar: 0, tris: [], mn: [Infinity, Infinity, Infinity], mx: [-Infinity, -Infinity, -Infinity] }); m.ar += ar; m.tris.push(t); for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) { const v = P[T[t + j] * 3 + k]; m.mn[k] = Math.min(m.mn[k], v); m.mx[k] = Math.max(m.mx[k], v); } }
  return [...M.values()].map(m => ({ s: m.s, x: (m.mn[0] + m.mx[0]) / 2, y: (m.mn[1] + m.mx[1]) / 2, z: (m.mn[2] + m.mx[2]) / 2, d: m.mx[0] - m.mn[0], h: m.mx[1] - m.mn[1], fill: m.ar / (Math.PI / 4 * (m.mx[0] - m.mn[0]) * (m.mx[1] - m.mn[1])), tris: m.tris }))
    .filter(m => m.d > 0.75 && Math.abs(m.d - m.h) < 0.05 * m.d && m.fill > 0.96 && m.fill < 1.08); }

/* the lens pair of one scope: the highest pair on one axis that is open to the outside at both ends */
function lensPair(P, T, all) { const D = discs(P, T).filter(m => ray(P, T, all, m.x + m.d * 0.13, m.y + m.d * 0.09, m.z + m.s * 0.3, 0, 0, m.s) === Infinity); let best = null;
  for (const f of D) if (f.s > 0) for (const r of D) if (r.s < 0 && f.z - r.z > 3.5 && f.z - r.z < 20 && Math.abs(f.x - r.x) < 0.12 && Math.abs(f.y - r.y) < 0.25 && (!best || f.y + r.y > best[0].y + best[1].y + 0.3 || (Math.abs(f.y + r.y - best[0].y - best[1].y) <= 0.3 && f.z - r.z > best[0].z - best[1].z))) best = [f, r];
  return best; }

/* an empty scope: the round hole one can look through, and a disc for each end where the tube is closed all round */
function emptyTube(P, T, all, seeds) { let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
  const st = 0.06, ya = y1 - (y1 - y0) * 0.45, nx = Math.ceil((x1 - x0) / st) + 2, ny = Math.ceil((y1 - ya) / st) + 2, open = new Uint8Array(nx * ny).fill(1), top = all.filter(t => Math.max(P[T[t] * 3 + 1], P[T[t + 1] * 3 + 1], P[T[t + 2] * 3 + 1]) > ya);
  for (const t of top) { const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3], X = [P[a], P[b], P[c]], Y = [P[a + 1], P[b + 1], P[c + 1]], ar = (X[1] - X[0]) * (Y[2] - Y[0]) - (Y[1] - Y[0]) * (X[2] - X[0]); if (Math.abs(ar) < 1e-9) continue;
    for (let j = Math.max(0, Math.floor((Math.min(...Y) - ya) / st)); j <= Math.min(ny - 1, Math.ceil((Math.max(...Y) - ya) / st)); j++) for (let i = Math.max(0, Math.floor((Math.min(...X) - x0) / st)); i <= Math.min(nx - 1, Math.ceil((Math.max(...X) - x0) / st)); i++) { const x = x0 + i * st, y = ya + j * st, w1 = ((x - X[0]) * (Y[2] - Y[0]) - (y - Y[0]) * (X[2] - X[0])) / ar, w2 = ((X[1] - X[0]) * (y - Y[0]) - (Y[1] - Y[0]) * (x - X[0])) / ar; if (w1 >= 0 && w2 >= 0 && w1 + w2 <= 1) open[j * nx + i] = 0; } }
  const seen = new Uint8Array(nx * ny); let hole = null; if (!seeds) for (let s = 0; s < open.length; s++) { if (!open[s] || seen[s]) continue; const q = [s]; seen[s] = 1; let n = 0, sx = 0, sy = 0, edge = false, a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; while (q.length) { const v = q.pop(), i = v % nx, j = (v - i) / nx; n++; sx += i; sy += j; a = Math.min(a, i); b = Math.max(b, i); c = Math.min(c, j); d = Math.max(d, j); if (!i || !j || i === nx - 1 || j === ny - 1) edge = true; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + di, J = j + dj; if (I < 0 || J < 0 || I >= nx || J >= ny) continue; const w = J * nx + I; if (open[w] && !seen[w]) { seen[w] = 1; q.push(w); } } }
    if (!edge && n > 12 && n > 0.55 * (b - a + 1) * (d - c + 1) && (!hole || n > hole.n)) hole = { n, x: x0 + sx / n * st, y: ya + sy / n * st }; }
  if (!hole && !seeds) return []; const from = (s) => (seeds ? seeds[s > 0 ? 0 : 1] : [hole.x, hole.y]);
  /* centre and radius of the tube at z (16 rays outwards), null where it is not closed all round */
  const at = (z, cx, cy) => { let r = 0; for (let k = 0; k < 3; k++) { const d = Array.from({ length: 16 }, (_, i) => ray(P, T, top, cx, cy, z, Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8), 0)); if (Math.max(...d) > 3.5) return null; let sx = 0, sy = 0; for (let i = 0; i < 8; i++) { sx += Math.cos(i * Math.PI / 8) * (d[i] - d[i + 8]) / 8; sy += Math.sin(i * Math.PI / 8) * (d[i] - d[i + 8]) / 8; } cx += sx; cy += sy; r = d.reduce((a, b) => a + b) / 16; } return { x: cx, y: cy, z, r }; };
  const out = []; for (const s of [1, -1]) if (from(s)) for (let z = s > 0 ? z1 : z0; s > 0 ? z > z0 : z < z1; z -= s * 0.05) { const e = at(z, ...from(s)); if (!e) continue; const m = at(z - s * Math.min(0.5, e.r * 0.45), e.x, e.y); if (m) out.push({ s, ...m }); break; }
  return seeds ? out : out.length === 2 && out[0].z > out[1].z ? out : []; }

const SEG = 48;
/* { P, N (Int8 x 127), T } of a model.bin; returns the same with "glass" ranges (and added discs), or null when there is no scope to be found */
export function findLenses({ P, N, T }, id = '') { const all = Array.from({ length: T.length / 3 }, (_, i) => i * 3), hand = HAND[id] || {};
  const inside = (c, t) => { let nz = 0; for (let j = 0; j < 3; j++) { const v = T[t + j] * 3; if (Math.hypot(P[v] - c.x, P[v + 1] - c.y) > c.r || P[v + 2] < c.z[0] || P[v + 2] > c.z[1]) return false; nz += N[v + 2]; } return nz * c.s > 0; };
  const pair = hand.pick ? hand.pick.map(c => ({ ...c, z: (c.z[0] + c.z[1]) / 2, d: c.r * 2, tris: all.filter(t => inside(c, t)) })) : hand.seeds ? null : lensPair(P, T, all);
  const ranges = (list) => { const o = []; for (const t of [...list].sort((a, b) => a - b)) { const i = t / 3, l = o[o.length - 1]; if (l && l[0] + l[1] === i) l[1]++; else o.push([i, 1]); } return o; };
  const own = pair ? ranges(pair.flatMap(m => m.tris)) : []; if (pair && !hand.seeds) return { P, N, T, glass: own, lenses: pair, added: false };
  const tube = emptyTube(P, T, all, hand.seeds); if (!tube.length) return null;
  const p = [...P], n = [...N], t = [...T]; for (const e of tube) { const c = p.length / 3; p.push(e.x, e.y, e.z); n.push(0, 0, 127 * e.s); for (let i = 0; i < SEG; i++) { const a = i / SEG * 2 * Math.PI; p.push(e.x + Math.cos(a) * e.r * 1.02, e.y + Math.sin(a) * e.r * 1.02, e.z); n.push(0, 0, 127 * e.s); } for (let i = 0; i < SEG; i++) { const a = c + 1 + i, b = c + 1 + (i + 1) % SEG; if (e.s > 0) t.push(c, a, b); else t.push(c, b, a); } }
  return { P: new Float32Array(p), N: new Int8Array(n), T: new Uint32Array(t), glass: [...own, [T.length / 3, SEG * tube.length]], lenses: (pair || []).concat(tube).map(e => ({ ...e, d: e.r * 2 })), added: true }; }

export function readModel(file) { const b = zlib.gunzipSync(fs.readFileSync(file)), a = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), h = new DataView(a), nv = h.getUint32(0, true), ni = h.getUint32(4, true), q = 12 + nv * 15; return { P: new Float32Array(a, 12, nv * 3), N: new Int8Array(a, 12 + nv * 12, nv * 3), T: new Uint32Array(a.slice(q + (4 - (nv * 3) % 4) % 4, q + (4 - (nv * 3) % 4) % 4 + ni * 4)) }; }
export function packModel({ P, N, T }) { const head = Buffer.alloc(12); head.writeUInt32LE(P.length / 3, 0); head.writeUInt32LE(T.length, 4); head.writeUInt32LE(1, 8); return zlib.gzipSync(Buffer.concat([head, Buffer.from(P.buffer, P.byteOffset, P.byteLength), Buffer.from(N.buffer, N.byteOffset, N.byteLength), Buffer.alloc((4 - (N.length % 4)) % 4), Buffer.from(T.buffer, T.byteOffset, T.byteLength)]), { level: 9 }); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dry = process.argv.includes('--dry'), dirArg = process.argv.find(a => a.startsWith('--guns=')), G = dirArg ? dirArg.slice(7) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'guns'), ids = process.argv.slice(2).filter(a => !a.startsWith('--')), list = ids.length ? ids : fs.readdirSync(G).filter(d => SCOPED.test(d) && fs.existsSync(path.join(G, d, 'model.bin.gz')));
  for (const id of list) { const mf = path.join(G, id, 'meta.json'), bf = path.join(G, id, 'model.bin.gz'), meta = JSON.parse(fs.readFileSync(mf, 'utf8')); if (meta.glass) { console.log(id.padEnd(14), 'has its lenses already'); continue; }
    const r = findLenses(readModel(bf), id); if (!r) { console.log(id.padEnd(14), 'NO LENS FOUND'); process.exitCode = 1; continue; }
    console.log(id.padEnd(14), r.added ? 'empty tube, discs added:' : 'found:', r.lenses.map(m => `${m.s > 0 ? 'front' : 'back'} z ${m.z.toFixed(2)} y ${m.y.toFixed(2)} x ${m.x.toFixed(2)} width ${m.d.toFixed(2)}`).join(', '), JSON.stringify(r.glass)); if (dry) continue;
    if (r.added) fs.writeFileSync(bf, packModel(r)); const { convention, ...rest } = meta, crlf = fs.readFileSync(mf, 'utf8').includes('\r\n'), text = JSON.stringify({ ...rest, glass: r.glass, convention }, null, 2).replace(/"glass": \[[\s\S]*?\n  \]/, () => '"glass": ' + JSON.stringify(r.glass)); fs.writeFileSync(mf, crlf ? text.replace(/\n/g, '\r\n') : text); }
}
