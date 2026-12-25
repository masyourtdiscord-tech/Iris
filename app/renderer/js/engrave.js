// Engraving: any paint layer (drawing, text, pattern, picture) can be cut into the surface. The layer keeps its pixels; layer.engrave
// says how they are cut, so depth and edges can be changed (or the engraving taken off) at any time:
//   { depth, soft: document px, profile: 'round' | 'v' | 'bowl', src: 'alpha' | 'dark' | 'light', fill: 'own' | 'none', shade: 0..100 }
// depth: how deep; soft: how wide the walls are; src: what is deep (every painted pixel, or a picture's dark / light parts);
// fill: the groove shows the layer's own colour and material, or the surface below; shade: how dark the groove gets in the colour map.
//
// From that the layer gets two images, both only as large as the painted area (carveOf):
//   shade   black, alpha = how dark the groove is there (drawn over the layer's colour, doc.js composeNodes)
//   normal  the walls as a tangent-space normal map in page space (OpenGL: green = up), alpha 255 where there is a groove
// The walls are kept as normals and not as a grey height map: 8 bits of height give visible steps on a soft wall, and slopes stay right
// when the map is scaled (3D preview, Roblox atlas). doc.js materialMap(…, 'eng') stacks the normals of a face.
import { canvas, release } from './util.js';
import { PERF } from './perf.js';

export const ENGRAVE_DEF = { depth: 8, soft: 7, profile: 'round', src: 'alpha', fill: 'own', shade: 55 };
export const PROFILES = [['round', 'Yumuşak'], ['v', 'Düz eğimli (V)'], ['bowl', 'Çanak']];
export const engraved = (l) => !!(l && l.engrave && l.engrave.depth > 0 && (l.kind || 'pixel') === 'pixel' && !l.empty);
export const faceEngraved = (face) => face.layers.some(l => l.visible && engraved(l));
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/* settings read from a project file, k = this document's size / the file's: lengths follow it, unknown values fall back */
export function readEngrave(e, k = 1) {
  if (!e || typeof e !== 'object') return null; const D = ENGRAVE_DEF, one = (v, list, d) => (list.includes(v) ? v : d);
  return { depth: Math.max(0, num(e.depth, D.depth) * k), soft: Math.max(0.5, num(e.soft, D.soft) * k), profile: one(e.profile, ['round', 'v', 'bowl'], D.profile), src: one(e.src, ['alpha', 'dark', 'light'], D.src),
    fill: one(e.fill, ['own', 'none'], D.fill), shade: Math.max(0, Math.min(100, num(e.shade, D.shade))) }; }

const PROFILE = { round: (t) => t * t * (3 - 2 * t), v: (t) => t, bowl: (t) => Math.sqrt(1 - (1 - t) * (1 - t)) };
/* distance (px, up to cap) from each covered pixel to the edge of the covered area. a: coverage 0..1; partly covered edge pixels keep their
   sub-pixel place. Rows with two sweeps, then columns with the lower envelope of parabolas, run by run (nothing outside a run matters to it) */
function edgeDistance(a, w, h, cap) {
  const D = new Float32Array(w * h), big = cap + 2;
  for (let y = 0; y < h; y++) { let d = big; for (let i = y * w, e = i + w; i < e; i++) { const s = a[i]; d = s <= 0 ? 0 : Math.min(d + 1, s < 1 ? Math.max(0, s - 0.5) : big); D[i] = d; }
    d = big; for (let i = y * w + w - 1, e = y * w; i >= e; i--) { d = Math.min(d + 1, D[i]); D[i] = d; } }
  /* the columns are copied out 16 at a time (one cache line of the rows), worked on side by side and put back */
  const f = new Float64Array(h), v = new Int32Array(h), z = new Float64Array(h + 1), B = 16, C = new Float32Array(h * B);
  for (let bx = 0; bx < w; bx += B) { const nb = Math.min(B, w - bx); for (let y = 0; y < h; y++) for (let j = 0, i = y * w + bx; j < nb; j++) C[j * h + y] = D[i + j];
   for (let j = 0; j < nb; j++) { const o = j * h; let y = 0;
    while (y < h) { while (y < h && C[o + y] === 0) y++; if (y >= h) break;
      const y0 = Math.max(0, y - 1); let y1 = y; while (y1 < h && C[o + y1] !== 0) y1++; const n = Math.min(h, y1 + 1) - y0;
      for (let q = 0; q < n; q++) { const t = C[o + y0 + q]; f[q] = t * t; }
      let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      for (let q = 1; q < n; q++) { let s; for (;;) { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (2 * (q - r)); if (s > z[k]) break; k--; } k++; v[k] = q; z[k] = s; z[k + 1] = Infinity; }
      k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k]; C[o + y0 + q] = Math.sqrt((q - r) * (q - r) + f[r]); }
      y = y1; } }
   for (let y = 0; y < h; y++) for (let j = 0, i = y * w + bx; j < nb; j++) D[i + j] = C[j * h + y]; }
  return D;
}
/* mean over 2r + 1 px in both directions, in place (running sums) */
function boxBlur(p, w, h, r) { const n = 2 * r + 1, t = new Float32Array(Math.max(w, h));
  for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let x = -r; x < w; x++) { if (x + r < w) s += p[o + x + r]; if (x - r - 1 >= 0) s -= p[o + x - r - 1]; if (x >= 0) t[x] = s / n; } for (let x = 0; x < w; x++) p[o + x] = t[x]; }
  const sum = new Float32Array(w), q = new Float32Array(w * h); for (let y = -r; y < h; y++) { const a = (y + r) * w, b = (y - r - 1) * w; for (let x = 0; x < w; x++) { if (y + r < h) sum[x] += p[a + x]; if (y - r - 1 >= 0) sum[x] -= p[b + x]; if (y >= 0) q[y * w + x] = sum[x] / n; } }
  p.set(q); }
/* depth 0..1 of every pixel; px: RGBA bytes, soft in these pixels */
function depthField(px, w, h, e, soft) {
  const N = w * h, cov = new Float32Array(N), tone = new Float32Array(N), pic = e.src !== 'alpha'; let partial = false;
  for (let i = 0, q = 0; i < N; i++, q += 4) { const al = px[q + 3]; if (!al) continue; const a = al / 255; cov[i] = a >= 0.25 ? 1 : a * 4;
    if (pic) { const L = (px[q] * 0.299 + px[q + 1] * 0.587 + px[q + 2] * 0.114) / 255; tone[i] = a * (e.src === 'dark' ? 1 - L : L); } else { tone[i] = a; if (al < 250) partial = true; } }
  const D = edgeDistance(cov, w, h, Math.ceil(soft) + 1), prof = PROFILE[e.profile] || PROFILE.round;
  /* a picture's tones are smoothed with the edges, or its grain would be cut in too; a soft brush cuts as deep as it paints */
  if (pic) { const r = Math.max(1, Math.round(soft / 4)); boxBlur(tone, w, h, r); boxBlur(tone, w, h, r); } else if (partial) boxBlur(tone, w, h, 1);
  for (let i = 0; i < N; i++) { const d = D[i]; D[i] = d > 0 ? prof(Math.min(1, d / soft)) * (pic || partial ? tone[i] : 1) : 0; }
  return D;
}

/* the size a groove is worked out at: up to 2 Mpx on screen and for the 3D preview (1 in Hafif), full size while an export runs (carveFine) */
let fine = false; export function carveFine(on) { fine = !!on; } const areaLimit = () => (fine ? 16e6 : PERF.lightCache ? 1e6 : 2e6);
/* the area worked on last, for the sliders of the window: a new depth or shade only redoes the last step. Given back a few seconds after the last use */
let HOT = null, hotT = 0; const hot = (h) => { HOT = h; clearTimeout(hotT); hotT = setTimeout(() => { HOT = null; }, 5000); };
/* results per layer, for the layers used last within a byte budget; weak, so a closed document's layers are not kept alive */
const RECS = new WeakMap(), LRU = []; export const carveStats = { builds: 0, ms: 0 };
const bytesOf = (r) => (r.w0 ? r.w0 * r.h0 * 8 : 0), freeRec = (r) => { release(r.shade, r.normal); };
function remember(ly, rec) { const i = LRU.findIndex(r => r.deref() === ly); if (i >= 0) LRU.splice(i, 1); LRU.push(new WeakRef(ly)); RECS.set(ly, rec);
  const max = (PERF.lightCache ? 32 : 160) * 1048576; let sum = 0; for (let j = LRU.length - 1; j >= 0; j--) { const l = LRU[j].deref(), r = l && RECS.get(l); if (!r) { LRU.splice(j, 1); continue; } sum += bytesOf(r); if (sum > max && l !== ly) { freeRec(r); RECS.delete(l); LRU.splice(j, 1); } } }
/* the painted area of a layer (own mask applied): { x, y, w, h } in document px, q its scale (a very large area is worked out smaller), the pixels and a
   fingerprint of them. Reading a whole page back from the graphics card is the slow part (30 MB): the area is looked for on a quarter-size copy
   (halved twice, so even one painted pixel leaves its mark) and only that area is read */
function readArea(ly) {
  const W = ly.canvas.width, H = ly.canvas.height; let t = null, m = null, c = null;
  try { let src = ly.canvas; if (ly.mask && ly.maskOn) { t = canvas(W, H, 'tmp'); const g = t.getContext('2d'); g.drawImage(ly.canvas, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(ly.mask, 0, 0); src = t; }
    m = quarter(src); const mw = m.width, mh = m.height, d = m.getContext('2d').getImageData(0, 0, mw, mh).data; let x0 = mw, x1 = -1, y0 = -1, y1 = -1;
    for (let y = 0, i = 3; y < mh; y++) for (let x = 0; x < mw; x++, i += 4) if (d[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y0 < 0) y0 = y; y1 = y; }
    if (y0 < 0) return { none: true, hash: 0 };
    /* two empty pixels around it, also past the page's edge, so a groove that runs to the border still gets its wall */
    const x = x0 * 4 - 2, y = y0 * 4 - 2, w = Math.min(W, x1 * 4 + 4) + 2 - x, h = Math.min(H, y1 * 4 + 4) + 2 - y, q = Math.min(1, Math.sqrt(areaLimit() / (w * h))), aw = Math.max(1, Math.round(w * q)), ah = Math.max(1, Math.round(h * q));
    c = canvas(aw, ah, 'tmp'); const cg = c.getContext('2d'); cg.imageSmoothingEnabled = q < 1; cg.imageSmoothingQuality = 'high'; cg.setTransform(aw / w, 0, 0, ah / h, 0, 0); cg.drawImage(src, -x, -y);
    const px = cg.getImageData(0, 0, aw, ah).data, d32 = new Uint32Array(px.buffer); let hash = Math.imul(x * 8191 + y, 0x01000193) ^ (w * 8191 + h); for (let i = 0; i < d32.length; i++) { const v = d32[i]; if (v >>> 24) hash = Math.imul(hash ^ v ^ i, 0x01000193); }
    return { x, y, w, h, q, aw, ah, px, hash }; } finally { release(t, m, c); }
}
function quarter(src) { let c = src; for (let i = 0; i < 2; i++) { const n = canvas(Math.ceil(c.width / 2), Math.ceil(c.height / 2), 'tmp'), g = n.getContext('2d'); g.imageSmoothingQuality = 'low'; g.drawImage(c, 0, 0, c.width / 2, c.height / 2); if (c !== src) release(c); c = n; } return c; }
/* nothing painted on it (layer.empty only knows a layer that was never painted, not one undone or erased) */
export const isBlank = (ly) => ly.empty || !!readArea(ly).none;
function build(A, e) {
  const { aw: w, ah: h } = A, soft = Math.max(0.5, e.soft * A.q), dep = e.depth * A.q, hk = `${soft}|${e.profile}|${e.src}`; if (A.hk !== hk) { A.H = depthField(A.px, w, h, e, soft); A.hk = hk; } const H = A.H;
  const n = canvas(w, h, 'view'), s = canvas(w, h, 'view'), ng = n.getContext('2d'), sg = s.getContext('2d'), nd = ng.createImageData(w, h), sd = sg.createImageData(w, h), N = nd.data, Sd = sd.data, dark = e.shade / 100 * 0.9 * 255;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, a = H[i - w - 1], b = H[i - w], c = H[i - w + 1], l = H[i - 1], r = H[i + 1], u = H[i + w - 1], v = H[i + w], z = H[i + w + 1], m = H[i];
    if (m === 0 && a === 0 && b === 0 && c === 0 && l === 0 && r === 0 && u === 0 && v === 0 && z === 0) continue;
    /* the surface height is -dep * H: slope to the right and down the page (smoothed over 3 x 3) */
    const sx = -dep * (c + 2 * r + z - a - 2 * l - u) / 8, sy = -dep * (u + 2 * v + z - a - 2 * b - c) / 8, len = Math.sqrt(sx * sx + sy * sy + 1), q = i * 4;
    N[q] = Math.round(128 - sx / len * 127); N[q + 1] = Math.round(128 + sy / len * 127); N[q + 2] = Math.round(128 + 127 / len); N[q + 3] = 255;
    Sd[q + 3] = dark * (0.5 * m + 0.5 * Math.min(1, (len - 1) / 0.9)); }
  ng.putImageData(nd, 0, 0); sg.putImageData(sd, 0, 0); return { x: A.x, y: A.y, w: A.w, h: A.h, q: A.q, w0: w, h0: h, shade: s, normal: n };
}
const stateOf = (ly) => `${ly.rev}|${ly.maskOn ? 1 : 0}|${ly.cw}`;
/* layer.touch() for a change of the settings alone: the pixels need not be read back again (unless they had already changed before) */
export function touchSettings(ly) { const r = RECS.get(ly), ok = r && r.cnv === ly.canvas && r.state === stateOf(ly); ly.touch(); if (ok) r.state = stateOf(ly); }
/* the material of a merged layer: the first of the layers whose own material showed (an engraving without a colour of its own shows the surface below) */
export const shownMaterial = (list, paint) => ({ ...((list.find(l => !(l.engrave && l.engrave.fill === 'none')) || {}).material || paint) });
/* { shade, normal, x, y, w, h } of an engraved layer (its place in document px), or null when nothing is painted. The pixels are looked at again only
   after the layer changed, and the images are made again only when the pixels or the settings really did (moving the opacity slider keeps them) */
export function carveOf(ly) {
  const e = ly.engrave, key = JSON.stringify(e), state = stateOf(ly); let old = RECS.get(ly); if (old && old.q < 1 && old.fine !== fine) { freeRec(old); RECS.delete(ly); old = null; if (HOT && HOT.ref.deref() === ly) HOT = null; }
  if (old && old.state === state && old.key === key && old.cnv === ly.canvas) { if (LRU.length > 1 && LRU[LRU.length - 1].deref() !== ly) remember(ly, old); return old.none ? null : old; }
  const t0 = performance.now(), A = old && old.state === state && old.cnv === ly.canvas && HOT && HOT.ref.deref() === ly && HOT.A.hash === old.hash ? HOT.A : readArea(ly); if (!A.none) hot({ ref: new WeakRef(ly), A });
  if (old && old.key === key && old.hash === A.hash && old.cw === ly.cw) { old.state = state; old.cnv = ly.canvas; remember(ly, old); return old.none ? null : old; }
  if (old) freeRec(old); const rec = A.none ? { none: true } : build(A, e); Object.assign(rec, { state, key, fine, hash: A.hash, cnv: ly.canvas, cw: ly.cw }); remember(ly, rec);
  carveStats.builds++; carveStats.ms = performance.now() - t0; return A.none ? null : rec;
}
/* two engravings over each other: the slopes of b (alpha: how much of it, times op) are added to those of a, in place. RGBA bytes of the same area.
   Laying b over a would level a's walls under b's flat floor */
export function addNormals(a, b, op = 1) {
  for (let i = 0; i < a.length; i += 4) { const k = b[i + 3] / 255 * op; if (!k) continue; const bx = (b[i] - 128) * k, by = (b[i + 1] - 128) * k, bz = (b[i + 2] - 128) * k + 127 * (1 - k), ax = a[i] - 128, ay = a[i + 1] - 128;
    if (!ax && !ay) { a[i] = Math.round(128 + bx); a[i + 1] = Math.round(128 + by); a[i + 2] = Math.round(128 + bz); continue; }
    const az = Math.max(15, a[i + 2] - 128), cz = Math.max(15, bz), x = ax / az + bx / cz, y = ay / az + by / cz, n = 127 / Math.sqrt(x * x + y * y + 1);
    a[i] = Math.round(128 + x * n); a[i + 1] = Math.round(128 + y * n); a[i + 2] = Math.round(128 + n); } }
/* one of a layer's images at its place on the page; xf = [scale, ox, oy] or null */
export function drawCarve(g, rec, img, xf = null) { const k = xf ? xf[0] : 1; g.drawImage(img, (xf ? xf[1] : 0) + rec.x * k, (xf ? xf[2] : 0) + rec.y * k, rec.w * k, rec.h * k); }
/* a normal map brought down to w x h: halved step by step first (each step the mean of 2 x 2), or walls thinner than the step would fall between the samples. A new canvas */
export function shrinkNormals(src, w, h) { let c = src; while (c.width >= w * 2 && c.height >= h * 2) { const n = canvas(Math.ceil(c.width / 2), Math.ceil(c.height / 2), 'tmp'), g = n.getContext('2d'); g.imageSmoothingQuality = 'low'; g.drawImage(c, 0, 0, c.width / 2, c.height / 2); if (c !== src) release(c); c = n; }
  const o = canvas(w, h, 'tmp'), g = o.getContext('2d'); g.imageSmoothingQuality = 'low'; g.drawImage(c, 0, 0, w, h); if (c !== src) release(c); return o; }
/* a normal map seen in a mirror (the page flipped left / right by the caller): red is turned round, 128 stays 128. In place */
export function mirrorNormals(c) { const g = c.getContext('2d'); g.save(); g.globalCompositeOperation = 'difference'; g.fillStyle = 'rgb(255,0,0)'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgb(1,0,0)'; g.fillRect(0, 0, c.width, c.height); g.restore(); return c; }
