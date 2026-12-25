// Fold of the side pages over the top and bottom faces. A template has only side pages (L, R), so a face that looks up or down
// used to read the silhouette's edge row stretched across it, and patterns smeared into streaks there. Such a face now reads the band
// just inside the edge, mirrored, as if the side page were folded over the edge: v moves into the page by the distance from the face's
// own outer edge, and the half of the gun the point is on (x against the centre) picks the page. Shared by the 3D preview (the same
// formula in its shader), 3D painting and the Roblox export, so what the preview shows is what the game shows.
// foldWeight: 1 on faces that look up / down / along the barrel, 0 on side faces (the preview's old top-face weight)
export const foldWeight = (nx) => { const t = Math.min(1, Math.max(0, (Math.abs(nx) - 0.22) / 0.33)); return 1 - t * t * (3 - 2 * t); };
// change of v (fraction of the page height): ax = |x - cx| interpolated from the face's corners (the face's own half width there),
// x the point, ny its normal's y (up: into the page from the top edge, down: from the bottom edge), k its fold weight, hy the page height
// in model units; y, a, b (optional): the point's y and its part's band [a, b] in the side view (foldRuns): a fold that would leave the
// band is folded back at its edge, like paper, so it never reads the paint of another part
export const foldDv = (ax, x, cx, ny, k, hy, y, a, b) => { const d = Math.sign(ny) * k * Math.max(0, ax - Math.abs(x - cx)); return y === undefined ? d / hy : (y - reflectIn(y - d, a, b)) / hy; };
// t folded back into [a, b] at its edges (a triangle wave); unchanged inside or without a band. The preview's shader has the same (kRefl).
export const reflectIn = (t, a, b) => { if (!(b > a) || (t >= a && t <= b)) return t; const h = b - a, q = (((t - a) % (2 * h)) + 2 * h) % (2 * h); return a + (q <= h ? q : 2 * h - q); };
// Side-view grid of the model (z across, y up): every triangle writes its widest corner (max |x - cx|) into the cells it covers and
// the cells of its corners and edges, so flat top faces count too; cov marks every cell the model covers.
function sideGrid(P, I, cx) {
  const nv = P.length / 3; let z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < nv; i++) { const y = P[i * 3 + 1], z = P[i * 3 + 2]; if (z < z0) z0 = z; if (z > z1) z1 = z; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const GZ = 768, GY = Math.max(48, Math.min(768, Math.round(GZ * (y1 - y0) / Math.max(1e-6, z1 - z0)))), sz = (GZ - 1) / Math.max(1e-6, z1 - z0), sy = (GY - 1) / Math.max(1e-6, y1 - y0);
  const grid = new Float32Array(GZ * GY), cov = new Uint8Array(GZ * GY);
  const put = (gz, gy, w) => { gz = Math.round(gz); gy = Math.round(gy); if (gz >= 0 && gy >= 0 && gz < GZ && gy < GY) { const i = gy * GZ + gz; cov[i] = 1; if (w > grid[i]) grid[i] = w; } };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], w = Math.max(Math.abs(P[a * 3] - cx), Math.abs(P[b * 3] - cx), Math.abs(P[c * 3] - cx));
    const az = (P[a * 3 + 2] - z0) * sz, ay = (P[a * 3 + 1] - y0) * sy, bz = (P[b * 3 + 2] - z0) * sz, by = (P[b * 3 + 1] - y0) * sy, cz = (P[c * 3 + 2] - z0) * sz, cy = (P[c * 3 + 1] - y0) * sy;
    for (const [pz, py, qz, qy] of [[az, ay, bz, by], [bz, by, cz, cy], [cz, cy, az, ay]]) { const steps = Math.ceil(Math.hypot(qz - pz, qy - py)); for (let s = 0; s <= steps; s++) { const f = steps ? s / steps : 0; put(pz + (qz - pz) * f, py + (qy - py) * f, w); } }
    const area = (bz - az) * (cy - ay) - (by - ay) * (cz - az); if (Math.abs(area) < 1) continue;
    for (let gy = Math.max(0, Math.ceil(Math.min(ay, by, cy))); gy <= Math.min(GY - 1, Math.floor(Math.max(ay, by, cy))); gy++) for (let gz = Math.max(0, Math.ceil(Math.min(az, bz, cz))); gz <= Math.min(GZ - 1, Math.floor(Math.max(az, bz, cz))); gz++) {
      const w0 = ((bz - gz) * (cy - gy) - (by - gy) * (cz - gz)) / area, w1 = ((cz - gz) * (ay - gy) - (cy - gy) * (az - gz)) / area; if (w0 >= 0 && w1 >= 0 && w0 + w1 <= 1) { const i = gy * GZ + gz; cov[i] = 1; if (w > grid[i]) grid[i] = w; } }
  }
  return { GZ, GY, z0, y0, sz, sy, grid, cov };
}
// The gun's half width at every vertex: max |x - cx| of the surface around the vertex's (z, y) in the side-view grid.
// A vertex in the middle of a top face thus gets the width of the face's outer edge, not its own |x|. P: positions, I: triangle indices.
export function halfWidths(P, I, cx, G = sideGrid(P, I, cx)) {
  const nv = P.length / 3, out = new Float32Array(nv), { GZ, GY, z0, y0, sz, sy, grid } = G;
  for (let i = 0; i < nv; i++) { const gz = Math.round((P[i * 3 + 2] - z0) * sz), gy = Math.round((P[i * 3 + 1] - y0) * sy); let m = Math.abs(P[i * 3] - cx);
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const z = gz + dz, y = gy + dy; if (z >= 0 && y >= 0 && z < GZ && y < GY && grid[y * GZ + z] > m) m = grid[y * GZ + z]; }
    out[i] = m; }
  return out;
}
// The band of the part at every vertex: [bottom, top] in y of the solid run around the vertex in its side-view column (the covered cells
// above and below it), [-1e9, 1e9] where none is found. A face that looks up but sits low in its part, like the inner floor of a scope
// tube, folded down out of the part and read whatever lies below it on the page (the AWP's scope read its barrel); folded back at the
// band's edge it stays on its own part. RB: [bottom0, top0, bottom1, top1, ...]
export function foldRuns(P, I, cx, G = sideGrid(P, I, cx)) {
  const nv = P.length / 3, out = new Float32Array(nv * 2), { GZ, GY, z0, y0, sz, sy, cov } = G;
  const at = (gz, gy) => gz >= 0 && gy >= 0 && gz < GZ && gy < GY && cov[gy * GZ + gz] === 1;
  for (let i = 0; i < nv; i++) {
    out[i * 2] = -1e9; out[i * 2 + 1] = 1e9;
    let gz = Math.round((P[i * 3 + 2] - z0) * sz), gy = Math.round((P[i * 3 + 1] - y0) * sy);
    if (!at(gz, gy)) { let f = null; for (let r = 1; r <= 2 && !f; r++) for (let dz = -r; dz <= r && !f; dz++) for (let dy = -r; dy <= r && !f; dy++) if (at(gz + dz, gy + dy)) f = [gz + dz, gy + dy]; if (!f) continue; [gz, gy] = f; }
    let t = gy, b = gy; while (at(gz, t + 1)) t++; while (at(gz, b - 1)) b--;
    out[i * 2] = y0 + (b - 0.5) / sy; out[i * 2 + 1] = y0 + (t + 0.5) / sy;
  }
  return out;
}
// halfWidths and foldRuns from one side-view grid
export function foldData(P, I, cx) { const G = sideGrid(P, I, cx); return { XS: halfWidths(P, I, cx, G), RB: foldRuns(P, I, cx, G) }; }
// Where the two halves meet on the folded faces: every top / bottom face (the same test as the Roblox export) is cut at x = cx, and
// the cut becomes a line on page L, in page fractions [u0, v0, u1, v1] (page R holds the same line mirrored, at 1 - u). Dikişleri
// Eşitle evens out the two pages along these lines, because there the left half's colour meets the right half's.
// buf: the template's model.bin (nv, ni, positions, normals, indices), meta: its meta.json
/* The model's half thickness (max |x - cx| of its outer surface) at every pixel of page L, W x H: every triangle is drawn into the page with
   |x - cx| interpolated across it, the largest value wins. Unlike sideGrid (one value per triangle, its widest corner) this follows a blade's
   bevel down to its cutting edge, where the thickness goes to 0. Page R is the same mirrored (R[x] = L[W - 1 - x]). 0 = no model there. */
export function thicknessPage(buf, meta, W, H) {
  const dv = new DataView(buf), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true); let o = 12;
  const P = new Float32Array(buf, o, nv * 3); o += nv * 12; o += nv * 3; o += (4 - (nv * 3) % 4) % 4; const I = new Uint32Array(buf.slice(o, o + ni * 4));
  let xmin = Infinity, xmax = -Infinity; for (let i = 0; i < nv; i++) { const x = P[i * 3]; if (x < xmin) xmin = x; if (x > xmax) xmax = x; }
  const cx = (xmin + xmax) / 2, [z0, z1] = meta.z, [y0, y1] = meta.y, ku = W / (z1 - z0), kv = H / (y1 - y0), out = new Float32Array(W * H);
  const U = new Float32Array(nv), V = new Float32Array(nv), T = new Float32Array(nv);
  for (let i = 0; i < nv; i++) { U[i] = (P[i * 3 + 2] - z0) * ku; V[i] = (y1 - P[i * 3 + 1]) * kv; T[i] = Math.abs(P[i * 3] - cx); }
  for (let t = 0; t < ni; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2], ax = U[a], ay = V[a], bx = U[b], by = V[b], cx2 = U[c], cy = V[c];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx2 - ax); if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx2))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx2))), yA = Math.max(0, Math.floor(Math.min(ay, by, cy))), yB = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = yA; y <= yB; y++) { const py = y + 0.5; for (let x = x0; x <= x1; x++) { const px = x + 0.5;
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx2 - px)) / area, w1 = ((cx2 - px) * (ay - py) - (cy - py) * (ax - px)) / area, w2 = 1 - w0 - w1;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue; const v = w0 * T[a] + w1 * T[b] + w2 * T[c], i = y * W + x; if (v > out[i]) out[i] = v; } } }
  return out;
}
export function foldSeams(buf, meta) {
  const dv = new DataView(buf), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true); let o = 12;
  const P = new Float32Array(buf, o, nv * 3); o += nv * 12; const N = new Int8Array(buf, o, nv * 3); o += nv * 3; o += (4 - (nv * 3) % 4) % 4; const I = new Uint32Array(buf.slice(o, o + ni * 4));
  let xmin = Infinity, xmax = -Infinity; for (let i = 0; i < nv; i++) { const x = P[i * 3]; if (x < xmin) xmin = x; if (x > xmax) xmax = x; }
  const cx = (xmin + xmax) / 2, { XS, RB } = foldData(P, I, cx), [z0, z1] = meta.z, [y0, y1] = meta.y, hy = y1 - y0, out = [];
  const rec = (k) => { const nx = N[k * 3] / 127; return { x: P[k * 3], y: P[k * 3 + 1], z: P[k * 3 + 2], nx, ny: N[k * 3 + 1] / 127, ax: XS[k], k: foldWeight(nx), ra: RB[k * 2], rb: RB[k * 2 + 1] }; };
  /* the cut of a triangle where key (x - cx, or the normal's x) changes sign, as a line on page L */
  const cutAt = (V, val) => { const pts = []; for (let i = 0; i < 3; i++) { const p = V[i], q = V[(i + 1) % 3], dp = val(p), dq = val(q); if ((dp < 0) === (dq < 0) || dp === dq) continue; const f = dp / (dp - dq), m = {}; for (const key in p) m[key] = p[key] + (q[key] - p[key]) * f;
    pts.push([(z0 - m.z) / (z0 - z1), (y1 - m.y) / hy + foldDv(m.ax, m.x, cx, m.ny, m.k, hy, m.y, m.ra, m.rb)]); } if (pts.length === 2) out.push([...pts[0], ...pts[1]]); };
  for (let t = 0; t < ni; t += 3) {
    /* top / bottom faces only: the halves meet at x = cx. Faces that look along the barrel are left out: they mix both pages evenly
       (no hard seam), and their lines would fall on the side view's part edges, where a seam band would show on the side faces */
    const V = [rec(I[t]), rec(I[t + 1]), rec(I[t + 2])], kAvg = (V[0].k + V[1].k + V[2].k) / 3, nyAvg = (V[0].ny + V[1].ny + V[2].ny) / 3; if (kAvg < 0.5 || Math.abs(nyAvg) < 0.05) continue;
    cutAt(V, (p) => p.x - cx);
  }
  return out;
}

/* the triangles that are the glass of a scope (meta.glass: [[first, count], ...]); null when the weapon has none */
export function glassSet(meta) { if (!meta || !Array.isArray(meta.glass) || !meta.glass.length) return null; const s = new Set(); for (const [a, n] of meta.glass) for (let i = 0; i < n; i++) s.add(a + i); return s; }
