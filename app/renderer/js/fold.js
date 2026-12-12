// Fold of the side pages over the top and bottom faces. A template has only side pages (L, R), so a face that looks up or down
// used to read the silhouette's edge row stretched across it, and patterns smeared into streaks there. Such a face now reads the band
// just inside the edge, mirrored, as if the side page were folded over the edge: v moves into the page by the distance from the face's
// own outer edge, and the half of the gun the point is on (x against the centre) picks the page. Shared by the 3D preview (the same
// formula in its shader), 3D painting and the Roblox export, so what the preview shows is what the game shows.
// foldWeight: 1 on faces that look up / down / along the barrel, 0 on side faces (the preview's old top-face weight)
export const foldWeight = (nx) => { const t = Math.min(1, Math.max(0, (Math.abs(nx) - 0.22) / 0.33)); return 1 - t * t * (3 - 2 * t); };
// change of v (fraction of the page height): ax = |x - cx| interpolated from the face's corners (the face's own half width there),
// x the point, ny its normal's y (up: into the page from the top edge, down: from the bottom edge), k its fold weight, hy the page height in model units
export const foldDv = (ax, x, cx, ny, k, hy) => Math.sign(ny) * k * Math.max(0, ax - Math.abs(x - cx)) / hy;
// The gun's half width at every vertex: max |x - cx| of the surface around the vertex's (z, y), from a side-view grid where every
// triangle writes its widest corner into the cells it covers (and the cells of its corners and edges, so flat top faces count too).
// A vertex in the middle of a top face thus gets the width of the face's outer edge, not its own |x|. P: positions, I: triangle indices.
export function halfWidths(P, I, cx) {
  const nv = P.length / 3; let z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < nv; i++) { const y = P[i * 3 + 1], z = P[i * 3 + 2]; if (z < z0) z0 = z; if (z > z1) z1 = z; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const GZ = 768, GY = Math.max(48, Math.min(768, Math.round(GZ * (y1 - y0) / Math.max(1e-6, z1 - z0)))), sz = (GZ - 1) / Math.max(1e-6, z1 - z0), sy = (GY - 1) / Math.max(1e-6, y1 - y0);
  const grid = new Float32Array(GZ * GY), out = new Float32Array(nv);
  const put = (gz, gy, w) => { gz = Math.round(gz); gy = Math.round(gy); if (gz >= 0 && gy >= 0 && gz < GZ && gy < GY) { const i = gy * GZ + gz; if (w > grid[i]) grid[i] = w; } };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], w = Math.max(Math.abs(P[a * 3] - cx), Math.abs(P[b * 3] - cx), Math.abs(P[c * 3] - cx));
    const az = (P[a * 3 + 2] - z0) * sz, ay = (P[a * 3 + 1] - y0) * sy, bz = (P[b * 3 + 2] - z0) * sz, by = (P[b * 3 + 1] - y0) * sy, cz = (P[c * 3 + 2] - z0) * sz, cy = (P[c * 3 + 1] - y0) * sy;
    for (const [pz, py, qz, qy] of [[az, ay, bz, by], [bz, by, cz, cy], [cz, cy, az, ay]]) { const steps = Math.ceil(Math.hypot(qz - pz, qy - py)); for (let s = 0; s <= steps; s++) { const f = steps ? s / steps : 0; put(pz + (qz - pz) * f, py + (qy - py) * f, w); } }
    const area = (bz - az) * (cy - ay) - (by - ay) * (cz - az); if (Math.abs(area) < 1) continue;
    for (let gy = Math.max(0, Math.ceil(Math.min(ay, by, cy))); gy <= Math.min(GY - 1, Math.floor(Math.max(ay, by, cy))); gy++) for (let gz = Math.max(0, Math.ceil(Math.min(az, bz, cz))); gz <= Math.min(GZ - 1, Math.floor(Math.max(az, bz, cz))); gz++) {
      const w0 = ((bz - gz) * (cy - gy) - (by - gy) * (cz - gz)) / area, w1 = ((cz - gz) * (ay - gy) - (cy - gy) * (az - gz)) / area; if (w0 >= 0 && w1 >= 0 && w0 + w1 <= 1) { const i = gy * GZ + gz; if (w > grid[i]) grid[i] = w; } }
  }
  for (let i = 0; i < nv; i++) { const gz = Math.round((P[i * 3 + 2] - z0) * sz), gy = Math.round((P[i * 3 + 1] - y0) * sy); let m = Math.abs(P[i * 3] - cx);
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const z = gz + dz, y = gy + dy; if (z >= 0 && y >= 0 && z < GZ && y < GY && grid[y * GZ + z] > m) m = grid[y * GZ + z]; }
    out[i] = m; }
  return out;
}
// Where the two halves meet on the folded faces: every top / bottom face (the same test as the Roblox export) is cut at x = cx, and
// the cut becomes a line on page L, in page fractions [u0, v0, u1, v1] (page R holds the same line mirrored, at 1 - u). Dikişleri
// Eşitle evens out the two pages along these lines, because there the left half's colour meets the right half's.
// buf: the template's model.bin (nv, ni, positions, normals, indices), meta: its meta.json
export function foldSeams(buf, meta) {
  const dv = new DataView(buf), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true); let o = 12;
  const P = new Float32Array(buf, o, nv * 3); o += nv * 12; const N = new Int8Array(buf, o, nv * 3); o += nv * 3; o += (4 - (nv * 3) % 4) % 4; const I = new Uint32Array(buf.slice(o, o + ni * 4));
  let xmin = Infinity, xmax = -Infinity; for (let i = 0; i < nv; i++) { const x = P[i * 3]; if (x < xmin) xmin = x; if (x > xmax) xmax = x; }
  const cx = (xmin + xmax) / 2, XS = halfWidths(P, I, cx), [z0, z1] = meta.z, [y0, y1] = meta.y, hy = y1 - y0, out = [];
  const rec = (k) => { const nx = N[k * 3] / 127; return { x: P[k * 3], y: P[k * 3 + 1], z: P[k * 3 + 2], ny: N[k * 3 + 1] / 127, ax: XS[k], k: foldWeight(nx) }; };
  for (let t = 0; t < ni; t += 3) {
    const V = [rec(I[t]), rec(I[t + 1]), rec(I[t + 2])], kAvg = (V[0].k + V[1].k + V[2].k) / 3, nyAvg = (V[0].ny + V[1].ny + V[2].ny) / 3; if (kAvg < 0.5 || Math.abs(nyAvg) < 0.05) continue;
    const pts = []; for (let i = 0; i < 3; i++) { const p = V[i], q = V[(i + 1) % 3], dp = p.x - cx, dq = q.x - cx; if ((dp < 0) === (dq < 0) || dp === dq) continue; const f = dp / (dp - dq), m = {}; for (const key in p) m[key] = p[key] + (q[key] - p[key]) * f;
      pts.push([(z0 - m.z) / (z0 - z1), (y1 - m.y) / hy + foldDv(m.ax, cx, cx, m.ny, m.k, hy)]); }
    if (pts.length === 2) out.push([...pts[0], ...pts[1]]);
  }
  return out;
}
