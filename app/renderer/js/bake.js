// Bake: maps computed once from the weapon's 3D model, for the side pages (page L is the model seen from +x, page R from -x, u along z, v down y,
// the same mapping as fold.js / roblox.js). All on the CPU, so a PC without a GPU bakes the same pixels.
//   ao     ambient occlusion: how much of the sky a surface point sees (1 = open, 0 = buried), from shadow maps in `dirs` directions
//   edge   convex edges (outer edges, ridges): where the surface normals spread apart
//   cavity concave corners (part joints, grooves, recesses): where they close in
// The page is first drawn as a position / normal map (the surface nearest to the viewer of that side wins), then every covered pixel is tested
// against every direction's shadow map (orthographic, the model's bounding sphere); AO is the cosine-weighted share of directions that see it.
// Results are Uint8 arrays at w x h (the page at most maxW wide, its aspect kept); to canvases with bakeCanvases().

const parse = (buf) => { const dv = new DataView(buf), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true); let o = 12;
  const P = new Float32Array(buf, o, nv * 3); o += nv * 12; const N = new Int8Array(buf, o, nv * 3); o += nv * 3; o += (4 - (nv * 3) % 4) % 4; const I = new Uint32Array(buf.slice(o, o + ni * 4)); return { P, N, I, nv, ni }; };

/* directions spread evenly over the sphere (Fibonacci) */
function sphereDirs(n) { const out = [], ga = Math.PI * (3 - Math.sqrt(5)); for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * ga; out.push([Math.cos(a) * r, y, Math.sin(a) * r]); } return out; }

/* draws every triangle into a w x h grid with a depth test (keep = the larger depth wins); per pixel calls put(i, triangle, w0, w1, w2) for the winner */
function raster(Px, Py, Pd, I, w, h, put) {
  const zb = new Float32Array(w * h).fill(-Infinity);
  for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2], ax = Px[a], ay = Py[a], bx = Px[b], by = Py[b], cx = Px[c], cy = Py[c];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(area) < 1e-12) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) { const py = y + 0.5; for (let x = x0; x <= x1; x++) { const px = x + 0.5;
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area, w2 = 1 - w0 - w1;
      if (w0 < -1e-5 || w1 < -1e-5 || w2 < -1e-5) continue; const dz = w0 * Pd[a] + w1 * Pd[b] + w2 * Pd[c], i = y * w + x;
      if (dz > zb[i]) { zb[i] = dz; if (put) put(i, a, b, c, w0, w1, w2); } } } }
  return zb;
}

/* buf: the template's model.bin, meta: its meta.json (z, y = the page's model bounds), W x H: the document page size.
   opts: maxW (bake width, default 1024), dirs (shadow directions, default 96), shadow (shadow map size, default 384), sides (['L','R']),
   onProgress(fraction), yieldEvery (ms between awaits, so the window stays responsive) */
export async function bakeModel(buf, meta, W, H, opts = {}) {
  const { P, N, I, nv } = parse(buf), maxW = opts.maxW || 1024, nd = opts.dirs || 96, S = opts.shadow || 384, sides = opts.sides || ['L', 'R'];
  const w = Math.max(16, Math.min(maxW, W)), h = Math.max(8, Math.round(w * H / W)), [z0, z1] = meta.z, [y0, y1] = meta.y;
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity, zmin = Infinity, zmax = -Infinity;
  for (let i = 0; i < nv; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (x < xmin) xmin = x; if (x > xmax) xmax = x; if (y < ymin) ymin = y; if (y > ymax) ymax = y; if (z < zmin) zmin = z; if (z > zmax) zmax = z; }
  const C = [(xmin + xmax) / 2, (ymin + ymax) / 2, (zmin + zmax) / 2], Rad = Math.hypot(xmax - xmin, ymax - ymin, zmax - zmin) / 2 * 1.02;
  const nrm = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i += 3) { const x = N[i] / 127, y = N[i + 1] / 127, z = N[i + 2] / 127, l = Math.hypot(x, y, z) || 1; nrm[i] = x / l; nrm[i + 1] = y / l; nrm[i + 2] = z / l; }
  const progress = opts.onProgress || (() => {}), every = opts.yieldEvery ?? 30; let tY = performance.now(); const pause = async () => { if (performance.now() - tY > every) { await new Promise(r => setTimeout(r, 0)); tY = performance.now(); } };

  /* shadow maps: for direction d, the model seen from d (orthographic over the bounding sphere): each cell keeps the largest dot(p - C, d) */
  const dirs = sphereDirs(nd), maps = [], Px = new Float32Array(nv), Py = new Float32Array(nv), Pd = new Float32Array(nv), ks = S / (2 * Rad);
  for (let k = 0; k < nd; k++) { const d = dirs[k], up = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const a = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]], la = Math.hypot(...a); a[0] /= la; a[1] /= la; a[2] /= la;
    const b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    for (let i = 0; i < nv; i++) { const x = P[i * 3] - C[0], y = P[i * 3 + 1] - C[1], z = P[i * 3 + 2] - C[2]; Px[i] = (x * a[0] + y * a[1] + z * a[2] + Rad) * ks; Py[i] = (x * b[0] + y * b[1] + z * b[2] + Rad) * ks; Pd[i] = x * d[0] + y * d[1] + z * d[2]; }
    maps.push({ d, a, b, zb: raster(Px, Py, Pd, I, S, S, null) }); progress(0.4 * (k + 1) / nd); await pause(); }

  const out = {}, texel = 2 * Rad / S, bias = texel * 1.5;
  for (let si = 0; si < sides.length; si++) { const side = sides[si], sg = side === 'L' ? 1 : -1;
    /* the page's position / normal map: u = (z - z0) / (z1 - z0) (mirrored on R), v = (y1 - y) / (y1 - y0); depth = x towards the viewer */
    for (let i = 0; i < nv; i++) { const u = (P[i * 3 + 2] - z0) / (z1 - z0); Px[i] = (side === 'L' ? u : 1 - u) * w; Py[i] = (y1 - P[i * 3 + 1]) / (y1 - y0) * h; Pd[i] = sg * P[i * 3]; }
    const pos = new Float32Array(w * h * 3), nor = new Float32Array(w * h * 3), cov = new Uint8Array(w * h);
    raster(Px, Py, Pd, I, w, h, (i, a, b, c, w0, w1, w2) => { cov[i] = 1; for (let q = 0; q < 3; q++) { pos[i * 3 + q] = w0 * P[a * 3 + q] + w1 * P[b * 3 + q] + w2 * P[c * 3 + q]; nor[i * 3 + q] = w0 * nrm[a * 3 + q] + w1 * nrm[b * 3 + q] + w2 * nrm[c * 3 + q]; }
      const l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1; nor[i * 3] /= l; nor[i * 3 + 1] /= l; nor[i * 3 + 2] /= l; });
    await pause();
    /* ambient occlusion */
    const ao = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { const i = y * w + x; if (!cov[i]) continue;
        const px = pos[i * 3] - C[0], py = pos[i * 3 + 1] - C[1], pz = pos[i * 3 + 2] - C[2], nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2];
        /* the point is lifted a little off its surface, so its own triangle never shadows it */
        const ox = px + nx * texel, oy = py + ny * texel, oz = pz + nz * texel; let sw = 0, sv = 0;
        for (const m of maps) { const d = m.d, c = nx * d[0] + ny * d[1] + nz * d[2]; if (c <= 0) continue;
          const mx = Math.floor((ox * m.a[0] + oy * m.a[1] + oz * m.a[2] + Rad) * ks), my = Math.floor((ox * m.b[0] + oy * m.b[1] + oz * m.b[2] + Rad) * ks); sw += c;
          if (mx < 0 || my < 0 || mx >= S || my >= S) { sv += c; continue; } if (ox * d[0] + oy * d[1] + oz * d[2] >= m.zb[my * S + mx] - bias) sv += c; }
        ao[i] = sw > 0 ? Math.round(255 * sv / sw) : 255; }
      if ((y & 15) === 0) { progress(0.4 + 0.6 * (si + y / h * 0.9) / sides.length); await pause(); } }
    /* curvature from the normal map: the normal's page-u part (z on L, -z on R) changing along u plus its page-v part (-y) changing along v.
       > 0 where normals spread (convex edge), < 0 where they close in (concave corner); two radii, the outline counts as convex */
    const nu = (i) => sg * nor[i * 3 + 2], nvv = (i) => -nor[i * 3 + 1], curv = new Float32Array(w * h);
    for (const r of [1, 3]) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!cov[i]) continue;
      const L = x - r >= 0 && cov[i - r] ? i - r : i, R = x + r < w && cov[i + r] ? i + r : i, U = y - r >= 0 && cov[i - r * w] ? i - r * w : i, D = y + r < h && cov[i + r * w] ? i + r * w : i;
      const gu = (nu(R) - nu(L)) / Math.max(1, (R - L) / 1), gv = (nvv(D) - nvv(U)) / Math.max(1, (D - U) / w); curv[i] += (gu + gv) * 0.5; }
    const edge = new Uint8Array(w * h), cav = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) { if (!cov[i]) continue; const c = curv[i] * 4; edge[i] = Math.min(255, Math.round(Math.max(0, c) * 255)); cav[i] = Math.min(255, Math.round(Math.max(0, -c) * 255)); }
    out[side] = { w, h, ao, edge, cav, cov };
    progress(0.4 + 0.6 * (si + 1) / sides.length); await pause(); }
  return out;
}

/* one side's bake as canvases at w x h: ao = grey (white = open) with the silhouette as alpha, edge / cavity = white with the strength as alpha */
export function bakeCanvases(r) { const { w, h } = r, mk = (fill) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), id = g.createImageData(w, h), u = new Uint32Array(id.data.buffer); for (let i = 0; i < w * h; i++) u[i] = fill(i); g.putImageData(id, 0, 0); return c; };
  return { ao: mk((i) => (r.cov[i] ? (255 << 24) | (r.ao[i] << 16) | (r.ao[i] << 8) | r.ao[i] : 0)), edge: mk((i) => (r.edge[i] << 24) | 0xffffff), cavity: mk((i) => (r.cav[i] << 24) | 0xffffff) }; }
