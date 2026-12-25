// Blender export: the weapon as OBJ with UVs in page space and two materials, SOL (page L, skin_SOL.png ...) and SAG (page R, skin_SAG.png ...).
// The mapping is the preview's (fold.js), done in the mesh like the Roblox export (roblox.js robloxObj): side faces take the page the
// vertex normals look towards; faces that look up / down are cut at the centre x = cx, the +x half reads page L, the -x half page R, and
// v gets the fold offset. Positions and normals are the model's own, written exactly like the old plain export (same units and axes, the
// original vertices first in their own order); the points where a top / bottom face is cut are appended after them, shared by the faces
// on both sides of a cut edge. u from z: (z0 - z) / (z0 - z1) (page R: 1 - u); v from y: (y1 - y) / (y1 - y0), OBJ v = 1 - v.
// Pure (no DOM): the self-test and the Node test load it directly.
import { foldDv, foldWeight, foldData, glassSet } from './fold.js';

// Blender's OBJ import makes a material for every usemtl name without an .mtl file; blender_uygula.py replaces both by name.
// buf: the model binary (nv, ni, pad, positions Float32, normals Int8, indices Uint32); meta: the gun's meta.json
// tops (🧵 Dikiş): the halves of the folded faces get the materials UST_SOL / UST_SAG (skin_ust_SOL.png ...), same UVs
export function foldedObj(buf, meta, tops = false) {
  const dv = new DataView(buf), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true); let o = 12;
  const P = new Float32Array(buf, o, nv * 3); o += nv * 12; const N = new Int8Array(buf, o, nv * 3); o += nv * 3; o += (4 - (nv * 3) % 4) % 4; const I = new Uint32Array(buf.slice(o, o + ni * 4));
  let xmin = Infinity, xmax = -Infinity; for (let i = 0; i < nv; i++) { const x = P[i * 3]; if (x < xmin) xmin = x; if (x > xmax) xmax = x; }
  const [z0, z1] = meta.z, [y0, y1] = meta.y, hy = y1 - y0, bcx = (xmin + xmax) / 2, { XS, RB } = foldData(P, I, bcx);
  const vLines = [], nLines = [], tLines = [], faces = { L: [], R: [], LT: [], RT: [], G: [] }, gl = glassSet(meta), tIndex = new Map(), cuts = new Map();
  // the original vertices and normals, exactly as the plain export wrote them (v index == vn index throughout)
  for (let i = 0; i < nv; i++) vLines.push(`v ${P[i * 3].toFixed(5)} ${P[i * 3 + 1].toFixed(5)} ${P[i * 3 + 2].toFixed(5)}`);
  for (let i = 0; i < nv; i++) nLines.push(`vn ${(N[i * 3] / 127).toFixed(4)} ${(N[i * 3 + 1] / 127).toFixed(4)} ${(N[i * 3 + 2] / 127).toFixed(4)}`);
  const rec = (k) => { const nx = N[k * 3] / 127; return { id: k, x: P[k * 3], y: P[k * 3 + 1], z: P[k * 3 + 2], nx, ny: N[k * 3 + 1] / 127, nz: N[k * 3 + 2] / 127, ax: XS[k], k: foldWeight(nx), ra: RB[k * 2], rb: RB[k * 2 + 1] }; };
  const KEYS = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'ax', 'k', 'ra', 'rb'];
  // the point where the edge p-q crosses x = bcx; computed from the lower vertex index so both faces of the edge get the very same point
  const cut = (p, q) => { const [a, b] = p.id < q.id ? [p, q] : [q, p], da = a.x - bcx, db = b.x - bcx, t = da / (da - db);
    if (!(t > 0)) return a; if (t >= 1) return b;
    const key = a.id + '_' + b.id; let c = cuts.get(key); if (c) return c;
    c = { id: nv + cuts.size }; for (const k of KEYS) c[k] = a[k] + (b[k] - a[k]) * t; cuts.set(key, c);
    const l = Math.hypot(c.nx, c.ny, c.nz) || 1;
    vLines.push(`v ${c.x.toFixed(5)} ${c.y.toFixed(5)} ${c.z.toFixed(5)}`); nLines.push(`vn ${(c.nx / l).toFixed(4)} ${(c.ny / l).toFixed(4)} ${(c.nz / l).toFixed(4)}`);
    return c; };
  // the part of a triangle on one side of the plane x = bcx (s = 1: x >= bcx)
  const clip = (V, s) => { const out = []; for (let i = 0; i < V.length; i++) { const p = V[i], q = V[(i + 1) % V.length], dp = (p.x - bcx) * s, dq = (q.x - bcx) * s;
    if (dp >= 0) out.push(p); if ((dp >= 0) !== (dq >= 0)) out.push(cut(p, q)); } return out; };
  const vt = (q, side) => { let u = (z0 - q.z) / (z0 - z1); if (side[0] === 'R') u = 1 - u; const v = (y1 - q.y) / hy + foldDv(q.ax, q.x, bcx, q.ny, q.k, hy, q.y, q.ra, q.rb);
    const key = `vt ${Math.min(1, Math.max(0, u)).toFixed(6)} ${(1 - Math.min(1, Math.max(0, v))).toFixed(6)}`; let i = tIndex.get(key);
    if (i === undefined) { i = tLines.length + 1; tIndex.set(key, i); tLines.push(key); } return i; };
  const corner = (q, side) => `${q.id + 1}/${vt(q, side)}/${q.id + 1}`;
  const tri = (A, B, C, side) => { if (A.id === B.id || B.id === C.id || A.id === C.id) return; faces[side].push(`f ${corner(A, side)} ${corner(B, side)} ${corner(C, side)}`); };
  for (let t = 0; t < ni; t += 3) {
    const V = [rec(I[t]), rec(I[t + 1]), rec(I[t + 2])];
    if (gl && gl.has(t / 3)) { tri(V[0], V[1], V[2], 'G'); continue; }   /* a scope's lens: the material CAM */
    const kAvg = (V[0].k + V[1].k + V[2].k) / 3, nyAvg = (V[0].ny + V[1].ny + V[2].ny) / 3;
    if (kAvg >= 0.5 && Math.abs(nyAvg) >= 0.05) { for (const [s, side] of [[1, tops ? 'LT' : 'L'], [-1, tops ? 'RT' : 'R']]) { const poly = clip(V, s); for (let i = 1; i + 1 < poly.length; i++) tri(poly[0], poly[i], poly[i + 1], side); } }
    else tri(V[0], V[1], V[2], V[0].nx + V[1].nx + V[2].nx >= 0 ? 'L' : 'R');
  }
  const head = ['# Iris export (Valve CS2 weapon geometry)', `# ${meta.name}: UVs in page space, usemtl SOL = skin_SOL.png (page L), usemtl SAG = skin_SAG.png (page R); top / bottom faces folded`];
  return head.concat(vLines, nLines, tLines, ['usemtl SOL'], faces.L, ['usemtl SAG'], faces.R, ...(faces.LT.length ? ['usemtl UST_SOL', ...faces.LT, 'usemtl UST_SAG', ...faces.RT] : []), ...(faces.G.length ? ['usemtl CAM', ...faces.G] : [])).join('\n') + '\n';
}
