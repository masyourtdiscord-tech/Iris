// Image adjustments and filters with live preview, plus the layer style / material / brush / fill dialogs and the help.
import { HELP } from './help.js';
import { currentLang, tr } from './i18n.js';
import { canvas, release, dialog, h, hex2rgb, toast } from './util.js';
import { beginPixels, endPixels } from './history.js';
import { MATERIALS, descendantIds } from './doc.js';
import { adjPixels, adjFilter } from './adjcore.js';

// apply fn(srcCanvas) -> canvas to the active layer, only inside the selection. The result is always a new canvas that only the caller
// holds (the preview in S.live, or a copy drawn into the layer): runAdjust releases it once it is drawn or replaced.
// With a selection the filter output and the masked copy are temporaries of this function and are released here.
function processed(layer, sel, fn) {
  const W = layer.canvas.width, H = layer.canvas.height; const out = fn(layer.canvas);
  if (!sel) return out; const r = canvas(W, H, 'tmp'), g = r.getContext('2d'); g.drawImage(layer.canvas, 0, 0); g.globalCompositeOperation = 'destination-out'; g.drawImage(sel, 0, 0);
  const t = canvas(W, H, 'tmp'), tg = t.getContext('2d'); tg.drawImage(out, 0, 0); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(sel, 0, 0);
  g.globalCompositeOperation = 'source-over'; g.drawImage(t, 0, 0); release(t); if (out !== layer.canvas) release(out); return r;
}
const viaFilter = (f) => (src) => { const c = canvas(src.width, src.height, 'tmp'), g = c.getContext('2d'); g.filter = f; g.drawImage(src, 0, 0); return c; };
function viaPixels(fn) { return (src) => { const W = src.width, H = src.height, c = canvas(W, H, 'tmp'), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0); const id = g.getImageData(0, 0, W, H); fn(id.data, W, H); g.putImageData(id, 0, 0); return c; }; }
// Hafif documents are half size (S.doc.res 0.5): a default that is a pixel size follows the document, so it covers the same part of the weapon.
// Only the initial value of a dialog changes; a value the user enters or a value stored in a layer is never scaled.
const docRes = (S) => (S && S.doc && S.doc.res) || 1;
const pxDef = (x, S, step = 1, min = 1) => { const r = docRes(S); return r === 1 ? x : Math.max(min, 1, Math.round(x * r / step) * step); };
const pxStyle = (o, S) => { const c = { ...o }; for (const k of ['size', 'dist', 'scale']) if (typeof c[k] === 'number') c[k] = pxDef(c[k], S); return c; };
// big read-only arrays (blurred template lines, value noise) kept while one filter dialog previews: dragging the amount slider
// does not rebuild them. One entry per slot; runAdjust clears it when the dialog closes.
const memo = new Map();
function memoize(slot, key, make) { const m = memo.get(slot); if (m && m.key === key) return m.val; memo.delete(slot); const val = make(); memo.set(slot, { key, val }); return val; }

const ADJ = {
  bc: { title: 'Parlaklık / kontrast', fields: [{ key: 'b', label: 'Parlaklık', type: 'range', min: -100, max: 100, value: 0 }, { key: 'c', label: 'Kontrast', type: 'range', min: -100, max: 100, value: 0 }],
    fn: (v) => viaFilter(adjFilter('bc', v)) },
  hs: { title: 'Ton / doygunluk', fields: [{ key: 'h', label: 'Ton', type: 'range', min: -180, max: 180, value: 0 }, { key: 's', label: 'Doygunluk', type: 'range', min: -100, max: 100, value: 0 }, { key: 'l', label: 'Açıklık', type: 'range', min: -100, max: 100, value: 0 }],
    fn: (v) => viaFilter(adjFilter('hs', v)) },
  levels: { title: 'Düzeyler', fields: [{ key: 'lo', label: 'Siyah nokta', type: 'range', min: 0, max: 253, value: 0 }, { key: 'gm', label: 'Orta ton (gama)', type: 'range', min: 10, max: 300, value: 100 }, { key: 'hi', label: 'Beyaz nokta', type: 'range', min: 2, max: 255, value: 255 }],
    fn: (v) => viaPixels(d => adjPixels('levels', v, d)) },
  balance: { title: 'Renk dengesi', fields: [{ key: 'r', label: 'Camgöbeği ↔ Kırmızı', type: 'range', min: -100, max: 100, value: 0 }, { key: 'g', label: 'Macenta ↔ Yeşil', type: 'range', min: -100, max: 100, value: 0 }, { key: 'b', label: 'Sarı ↔ Mavi', type: 'range', min: -100, max: 100, value: 0 }],
    fn: (v) => viaPixels(d => adjPixels('balance', v, d)) },
  bw: { title: 'Siyah beyaz', instant: true, fn: () => viaFilter(adjFilter('bw', {})) },
  invert: { title: 'Negatif', instant: true, fn: () => viaFilter(adjFilter('invert', {})) },
  tint: { title: 'Renk tonu (Tint)', fields: [{ key: 'c', label: 'Renk', type: 'color', value: '#c9a456' }, { key: 'a', label: 'Güç', type: 'range', min: 0, max: 100, value: 100 }],
    fn: (v) => viaPixels(d => adjPixels('tint', v, d)) },
  blur: { title: 'Gauss Bulanıklığı', fields: [{ key: 'r', label: 'Yarıçap (px)', type: 'range', min: 0, max: 100, step: 0.5, value: 4, px: true }], fn: (v) => viaFilter(`blur(${v.r}px)`) },
  sharpen: { title: 'Keskinleştir', fields: [{ key: 'a', label: 'Miktar', type: 'range', min: 0, max: 300, value: 80 }, { key: 'r', label: 'Yarıçap (px)', type: 'range', min: 0.5, max: 10, step: 0.5, value: 1.5, px: true }],
    fn: (v) => (src) => { const W = src.width, H = src.height, bl = canvas(W, H, 'tmp'), bg = bl.getContext('2d', { willReadFrequently: true }); bg.filter = `blur(${v.r}px)`; bg.drawImage(src, 0, 0); const B = bg.getImageData(0, 0, W, H).data; release(bl); const c = canvas(W, H, 'tmp'), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0); const id = g.getImageData(0, 0, W, H), d = id.data, k = v.a / 100; for (let i = 0; i < d.length; i += 4) { d[i] += (d[i] - B[i]) * k; d[i + 1] += (d[i + 1] - B[i + 1]) * k; d[i + 2] += (d[i + 2] - B[i + 2]) * k; } g.putImageData(id, 0, 0); return c; } },
  noise: { title: 'Gürültü Ekle', fields: [{ key: 'a', label: 'Miktar', type: 'range', min: 0, max: 100, value: 12 }, { key: 'mono', label: 'Tek renkli', type: 'check', value: true }],
    fn: (v) => viaPixels(d => { let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; }; for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const n = r() * v.a * 2.55; d[i] += n; d[i + 1] += v.mono ? n : r() * v.a * 2.55; d[i + 2] += v.mono ? n : r() * v.a * 2.55; } }) },
  emboss: { title: 'Kabartma', instant: true, fn: () => viaPixels((d, W, H) => { const s = new Uint8ClampedArray(d); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) d[i + c] = 128 + (s[i + c] - s[i - W * 4 - 4 + c]) * 2; } }) },
  pixelate: { title: 'Pikselleştir', fields: [{ key: 's', label: 'Hücre boyutu (px)', type: 'range', min: 2, max: 200, value: 16, px: true }],
    fn: (v) => (src) => { const W = src.width, H = src.height, sm = canvas(Math.max(1, Math.round(W / v.s)), Math.max(1, Math.round(H / v.s)), 'tmp'); sm.getContext('2d').drawImage(src, 0, 0, sm.width, sm.height); const c = canvas(W, H, 'tmp'), g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(sm, 0, 0, W, H); release(sm); return c; } },
};
// more filters (GPU where possible, CPU otherwise)
let nseed = 1; const nrand = () => { nseed = (nseed * 16807) % 2147483647; return nseed / 2147483647; };
function valueNoise(W, H, cell, seed) { const gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2, g = new Float32Array(gw * gh); nseed = seed; for (let i = 0; i < g.length; i++) g[i] = nrand();
  const out = new Float32Array(W * H); for (let y = 0; y < H; y++) { const fy = y / cell, iy = fy | 0, ty = fy - iy, sy = ty * ty * (3 - 2 * ty); for (let x = 0; x < W; x++) { const fx = x / cell, ix = fx | 0, tx = fx - ix, sx = tx * tx * (3 - 2 * tx); const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1]; out[y * W + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; } } return out; }
/* a bake map of the face shown (d.bakeMaps, this session's Bake) drawn at document size and blurred by r: its RGBA data, or null without a bake */
function bakeBlur(S, kind, r) { const d = S.doc, m = d.bakeMaps && d.bakeMaps[d.side] && d.bakeMaps[d.side][kind]; if (!m) return null; const c = canvas(d.W, d.H, 'tmp'), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; if (r > 0.5) g.filter = `blur(${r}px)`; g.drawImage(m, 0, 0, d.W, d.H); g.filter = 'none'; const data = g.getImageData(0, 0, d.W, d.H).data; release(c); return data; }
/* where dirt gathers after a bake: the inner corners, plus the shadowed (low AO) places, as an alpha array like linesBlur's */
function grimeCav(S) { const cv = bakeBlur(S, 'cavity', 4 * docRes(S)); if (!cv) return null; const ao = bakeBlur(S, 'ao', 2 * docRes(S)); if (ao) for (let i = 3; i < cv.length; i += 4) { const dark = ao[i] ? 255 - ao[i - 1] : 0; cv[i] = Math.min(255, Math.max(cv[i] * 1.6, dark * 1.4)); } return cv; }
function linesBlur(S, r) { const d = S.doc, t = d.tpl[d.side], c = canvas(d.W, d.H, 'tmp'), g = c.getContext('2d', { willReadFrequently: true }); g.filter = `blur(${Math.max(0.5, r)}px)`; g.drawImage(t.lines, 0, 0); g.filter = 'none'; const data = g.getImageData(0, 0, d.W, d.H).data; release(c); return data; }
Object.assign(ADJ, {
  posterize: { title: 'Posterleştir', fields: [{ key: 'n', label: 'Düzey', type: 'range', min: 2, max: 32, value: 5 }], fn: (v) => viaPixels(d => adjPixels('posterize', v, d)) },
  threshold: { title: 'Eşik', fields: [{ key: 't', label: 'Eşik düzeyi', type: 'range', min: 1, max: 254, value: 128 }], fn: (v) => viaPixels(d => adjPixels('threshold', v, d)) },
  motion: { title: 'Hareket Bulanıklığı', fields: [{ key: 'a', label: 'Açı', type: 'range', min: 0, max: 180, value: 0 }, { key: 'd', label: 'Uzaklık (px)', type: 'range', min: 1, max: 300, value: 40, px: true }],
    fn: (v) => (src) => { const c = canvas(src.width, src.height, 'tmp'), g = c.getContext('2d'), n = Math.min(48, Math.max(6, Math.round(v.d / 3))), a = v.a * Math.PI / 180; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 / n; for (let k = 0; k < n; k++) { const t = (k / (n - 1) - 0.5) * v.d; g.drawImage(src, Math.cos(a) * t, -Math.sin(a) * t); } return c; } },
  wave: { title: 'Dalga', fields: [{ key: 'amp', label: 'Genlik (px)', type: 'range', min: 1, max: 200, value: 20, px: true }, { key: 'len', label: 'Dalga boyu (px)', type: 'range', min: 10, max: 2000, value: 240, px: true }, { key: 'dir', label: 'Yön', type: 'select', value: 'h', options: [['h', 'Yatay kayma'], ['v', 'Dikey kayma']] }],
    fn: (v) => (src) => { const W = src.width, H = src.height, c = canvas(W, H, 'tmp'), g = c.getContext('2d'); if (v.dir === 'h') for (let y = 0; y < H; y += 2) g.drawImage(src, 0, y, W, 2, Math.sin(y / v.len * Math.PI * 2) * v.amp, y, W, 2); else for (let x = 0; x < W; x += 2) g.drawImage(src, x, 0, 2, H, x, Math.sin(x / v.len * Math.PI * 2) * v.amp, 2, H); return c; } },
  edges: { title: 'Kenar bul', instant: true, fn: () => viaPixels((d, W, H) => { const s = new Uint8ClampedArray(d); const L = (i) => s[i] * 0.3 + s[i + 1] * 0.59 + s[i + 2] * 0.11;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = (y * W + x) * 4, r = W * 4; const gx = -L(i - r - 4) - 2 * L(i - 4) - L(i + r - 4) + L(i - r + 4) + 2 * L(i + 4) + L(i + r + 4), gy = -L(i - r - 4) - 2 * L(i - r) - L(i - r + 4) + L(i + r - 4) + 2 * L(i + r) + L(i + r + 4); const m = 255 - Math.min(255, Math.hypot(gx, gy)); d[i] = d[i + 1] = d[i + 2] = m; } }) },
  glitch: { title: 'Glitch', fields: [{ key: 'shift', label: 'Renk kayması (px)', type: 'range', min: 0, max: 80, value: 12, px: true }, { key: 'slices', label: 'Dilim sayısı', type: 'range', min: 0, max: 80, value: 18 }, { key: 'off', label: 'Dilim kayması (px)', type: 'range', min: 0, max: 400, value: 90, px: true }, { key: 'seed', label: 'Rastgelelik', type: 'range', min: 1, max: 99, value: 7 }],
    fn: (v) => viaPixels((d, W, H) => { const s = new Uint8ClampedArray(d); nseed = v.seed * 7919; const sh = Math.round(v.shift); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, xr = Math.min(W - 1, x + sh), xb = Math.max(0, x - sh); d[i] = s[(y * W + xr) * 4]; d[i + 2] = s[(y * W + xb) * 4 + 2]; d[i + 3] = Math.max(s[i + 3], s[(y * W + xr) * 4 + 3], s[(y * W + xb) * 4 + 3]); }
      const s2 = new Uint8ClampedArray(d); for (let k = 0; k < v.slices; k++) { const y0 = Math.floor(nrand() * H), hh = 4 + Math.floor(nrand() * H / 20), dx = Math.round((nrand() - 0.5) * 2 * v.off); for (let y = y0; y < Math.min(H, y0 + hh); y++) for (let x = 0; x < W; x++) { const sx = x - dx; const i = (y * W + x) * 4; if (sx < 0 || sx >= W) { d[i + 3] = 0; continue; } const j = (y * W + sx) * 4; d[i] = s2[j]; d[i + 1] = s2[j + 1]; d[i + 2] = s2[j + 2]; d[i + 3] = s2[j + 3]; } } }) },
  wear: { title: 'Kenar Aşınması (silah kenarlarında boya dökülür)', gunOnly: true, fields: [{ key: 'w', label: 'Genişlik (px)', type: 'range', min: 2, max: 80, value: 10, px: true }, { key: 'a', label: 'Miktar', type: 'range', min: 0, max: 100, value: 45 }, { key: 'grain', label: 'Pürüz ölçeği', type: 'range', min: 2, max: 60, value: 9, px: true }, { key: 'seed', label: 'Rastgelelik', type: 'range', min: 1, max: 99, value: 3 }],
    fn: (v, S) => { const Lb = memoize('lines', S.doc.side + ':' + v.w + ':' + !!S.doc.bakeMaps, () => bakeBlur(S, 'edge', v.w / 2) || linesBlur(S, v.w / 2)); return viaPixels((d, W, H) => { const n1 = memoize('n1', `${W}x${H}:${v.grain}:${v.seed}`, () => valueNoise(W, H, v.grain, v.seed * 101)), n2 = memoize('n2', `${W}x${H}:${v.grain}:${v.seed}`, () => valueNoise(W, H, v.grain * 4, v.seed * 37 + 5)), k = v.a / 100;
      for (let i = 0, p = 0; i < d.length; i += 4, p++) { const e = Math.min(1, Lb[i + 3] / 255 * 4.5), nz = n1[p] * 0.6 + n2[p] * 0.4; const wear = Math.min(1, e) * (0.35 + k * 0.9) + (nz - 0.5) * 0.9 - 0.62; if (wear > 0) d[i + 3] *= Math.max(0, 1 - wear * 5); } }); } },
  grime: { title: 'Kir / Eskitme', fields: [{ key: 'a', label: 'Miktar', type: 'range', min: 0, max: 100, value: 45 }, { key: 'scale', label: 'Leke ölçeği', type: 'range', min: 4, max: 200, value: 40, px: true }, { key: 'col', label: 'Kir rengi', type: 'color', value: '#3a2a18' }, { key: 'seed', label: 'Rastgelelik', type: 'range', min: 1, max: 99, value: 11 }],
    fn: (v, S) => { const Lb = S.doc.meta.custom ? null : memoize('lines', S.doc.side + ':grime:' + !!S.doc.bakeMaps, () => grimeCav(S) || linesBlur(S, 10 * docRes(S))); const [cr, cg, cb] = hex2rgb(v.col); return viaPixels((d, W, H) => { const n1 = memoize('n1', `${W}x${H}:${v.scale}:${v.seed}`, () => valueNoise(W, H, v.scale, v.seed * 13)), n2 = memoize('n2', `${W}x${H}:${v.scale}:${v.seed}`, () => valueNoise(W, H, v.scale / 5 + 1, v.seed * 71)), k = v.a / 100;
      for (let i = 0, p = 0; i < d.length; i += 4, p++) { if (!d[i + 3]) continue; const cav = Lb ? Lb[i + 3] / 255 : 0, m = Math.min(1, Math.max(0, (n1[p] - 0.45) * 1.8 + (n2[p] - 0.5) * 0.5 + cav * 1.3) * k); d[i] += (cr - d[i]) * m; d[i + 1] += (cg - d[i + 1]) * m; d[i + 2] += (cb - d[i + 2]) * m; } }); } },
});
// a layer mask (white, alpha = how much shows) filtered as the grey picture the user edits: black where hidden, white where shown; the result's grey becomes the alpha again
const onMask = (fn) => (src) => { const W = src.width, H = src.height, gr = canvas(W, H, 'tmp'), gg = gr.getContext('2d'); gg.fillStyle = '#000'; gg.fillRect(0, 0, W, H); gg.drawImage(src, 0, 0);
  const out = fn(gr), c = canvas(W, H, 'tmp'), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(out, 0, 0); const id = g.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const a = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) * d[i + 3] / 255; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = a; } g.putImageData(id, 0, 0); if (out !== gr) release(out); release(gr); return c; };
// an unknown key (stale keymap, old menu) does nothing; a filter that throws leaves the layer as it was and clears the preview
export async function runAdjust(S, key) {
  if (!ADJ[key]) { console.warn('runAdjust: unknown adjustment', key); return; }
  try { await adjustLayer(S, key); } catch (e) { console.warn('runAdjust', key, e); memo.clear(); if (S.live) { S.live = null; S.view.redraw(); } toast('Bu ayarlama uygulanamadı.'); }
}
async function adjustLayer(S, key) {
  /* while the layer mask is edited (S.maskTarget) the filter changes that mask, for the preview, the commit and its undo step; the layer's own kind / text do not matter then */
  const A = ADJ[key], L = S.doc.layer; if (!L) return; const mt = S.maskTarget ? S.maskTarget() : null;
  if (!mt && (L.kind || 'pixel') !== 'pixel') { toast('Ayarlamalar boya katmanlarında çalışır; tüm görüntü için Katman → Yeni ayarlama katmanı kullan.'); return; } if (A.gunOnly && S.doc.meta.custom) { toast('Bu efekt silah şablonu gerektirir.'); return; } if (L.locked) { toast('Katman kilitli.'); return; } if (!mt && L.text) { toast('Metin katmanı: önce sağ tık → Rasterleştir.'); return; }
  const sel = S.doc.face.sel, T = mt || L, fx = (v) => mt ? onMask(A.fn(v, S)) : A.fn(v, S); memo.clear();
  if (A.instant) { const tok = beginPixels(T); const out = processed(T, sel, fx({})); T.ctx.clearRect(0, 0, out.width, out.height); T.ctx.drawImage(out, 0, 0); release(out); T.touch(); S.commit(endPixels(tok, A.title)); return; }
  /* each preview is a new canvas that only `last` and S.live hold: the one it replaces is released once S.live points at the new one (a mask preview goes in S.live.mask, as the brush's does) */
  let timer = null, last = null, lastKey = null; const preview = (v) => { clearTimeout(timer); timer = setTimeout(() => { const key = JSON.stringify(v), prev = last; last = processed(T, sel, fx(v)); lastKey = key; S.live = mt ? { layer: L, canvas: L.canvas, mask: last } : { layer: L, canvas: last }; if (prev !== last) release(prev); S.view.redraw(); }, 90); };
  const v = await dialog({ title: A.title, fields: A.fields.map(f => ({ ...f, value: f.px ? pxDef(f.value, S, f.step || 1, f.min) : f.value })), onChange: preview });
  clearTimeout(timer); S.live = null;
  if (!v) { memo.clear(); release(last); S.view.redraw(); return; }
  // the filters are deterministic: when the preview was computed with exactly these values, OK reuses it instead of filtering the whole layer again
  const out = last && lastKey === JSON.stringify(v) ? last : processed(T, sel, fx(v)); memo.clear(); const tok = beginPixels(T); T.ctx.clearRect(0, 0, out.width, out.height); T.ctx.drawImage(out, 0, 0); release(out, last); T.touch(); S.commit(endPixels(tok, A.title));
}

// ---------- layer style (Photoshop-like: effect list on the left, settings on the right, live) ----------
const BLEND_OPTS = [['source-over', 'Normal'], ['multiply', 'Çoğalt'], ['screen', 'Ekran'], ['overlay', 'Bindirme'], ['soft-light', 'Yumuşak Işık'], ['hard-light', 'Sert Işık'], ['color-dodge', 'Renk Soldurma'], ['color-burn', 'Renk Yakma'], ['lighter', 'Ekle'], ['color', 'Renk'], ['luminosity', 'Parlaklık']];
export const STYLE_DEFS = [
  { k: 'bevel', label: 'Eğim ve Kabartma', def: { size: 12, depth: 100, angle: 120, soften: 20, hiColor: '#ffffff', hiOpacity: 0.75, shColor: '#000000', shOpacity: 0.75 },
    f: [['size', 'Boyut', 1, 100], ['depth', 'Derinlik %', 1, 300], ['soften', 'Yumuşatma', 0, 100], ['angle', 'Işık açısı', 0, 360], ['hiColor', 'Vurgu rengi', 'color'], ['hiOpacity', 'Vurgu opaklığı', 0, 1, 0.01], ['shColor', 'Gölge rengi', 'color'], ['shOpacity', 'Gölge opaklığı', 0, 1, 0.01]] },
  { k: 'stroke', label: 'Kontur', def: { size: 6, color: '#000000', opacity: 1, pos: 'out' },
    f: [['size', 'Boyut', 1, 120], ['pos', 'Konum', 'select', [['out', 'Dışarıda'], ['in', 'İçeride'], ['mid', 'Ortada']]], ['color', 'Renk', 'color'], ['opacity', 'Opaklık', 0, 1, 0.01]] },
  { k: 'innerShadow', label: 'İç Gölge', def: { color: '#000000', opacity: 0.6, angle: 120, dist: 6, size: 10, blend: 'multiply' },
    f: [['blend', 'Karışım', 'select', BLEND_OPTS], ['color', 'Renk', 'color'], ['opacity', 'Opaklık', 0, 1, 0.01], ['angle', 'Açı', 0, 360], ['dist', 'Uzaklık', 0, 200], ['size', 'Boyut', 0, 200]] },
  { k: 'innerGlow', label: 'İç Parıltı', def: { color: '#fff3b0', opacity: 0.7, size: 16, blend: 'screen' },
    f: [['blend', 'Karışım', 'select', BLEND_OPTS], ['color', 'Renk', 'color'], ['opacity', 'Opaklık', 0, 1, 0.01], ['size', 'Boyut', 1, 250]] },
  { k: 'overlay', label: 'Renk Kaplama', def: { color: '#c9a456', opacity: 1, blend: 'source-over' },
    f: [['blend', 'Karışım', 'select', BLEND_OPTS], ['color', 'Renk', 'color'], ['opacity', 'Opaklık', 0, 1, 0.01]] },
  { k: 'gradOverlay', label: 'Degrade Kaplama', def: { c1: '#1f3d8a', c2: '#ff4fa3', angle: 90, opacity: 1, blend: 'source-over' },
    f: [['blend', 'Karışım', 'select', BLEND_OPTS], ['c1', 'Başlangıç rengi', 'color'], ['c2', 'Bitiş rengi', 'color'], ['angle', 'Açı', 0, 360], ['opacity', 'Opaklık', 0, 1, 0.01]] },
  { k: 'patOverlay', label: 'Desen Kaplama', def: { patId: 'carbon', scale: 100, opacity: 1, blend: 'source-over', angle: 0, ox: 0, oy: 0 },
    f: [['blend', 'Karışım', 'select', BLEND_OPTS], ['patId', 'Desen', 'pattern'], ['scale', 'Ölçek %', 10, 1000], ['angle', 'Açı', -180, 180], ['ox', 'Kaydır (yatay)', 0, 2000], ['oy', 'Kaydır (dikey)', 0, 2000], ['opacity', 'Opaklık', 0, 1, 0.01]] },
  { k: 'glow', label: 'Dış Parıltı', def: { color: '#ffd23a', opacity: 0.85, size: 30, spread: 0, blend: 'screen' },
    f: [['blend', 'Karışım', 'select', BLEND_OPTS], ['color', 'Renk', 'color'], ['opacity', 'Opaklık', 0, 1, 0.01], ['spread', 'Yayılma %', 0, 100], ['size', 'Boyut', 1, 300]] },
  { k: 'shadow', label: 'Gölge', def: { color: '#000000', opacity: 0.6, angle: 120, dist: 10, spread: 0, size: 14, blend: 'multiply' },
    f: [['blend', 'Karışım', 'select', BLEND_OPTS], ['color', 'Renk', 'color'], ['opacity', 'Opaklık', 0, 1, 0.01], ['angle', 'Açı', 0, 360], ['dist', 'Uzaklık', 0, 300], ['spread', 'Yayılma %', 0, 100], ['size', 'Boyut', 0, 250]] },
];
export const STYLE_PRESETS = [
  ['Altın kabartma', { bevel: { on: true, size: 10, depth: 140, angle: 120, soften: 10, hiColor: '#fff6d0', hiOpacity: 0.9, shColor: '#5a3a00', shOpacity: 0.8 }, gradOverlay: { on: true, c1: '#8a5a12', c2: '#ffe08a', angle: 90, opacity: 1, blend: 'source-over' }, shadow: { on: true, color: '#000', opacity: 0.45, angle: 120, dist: 4, spread: 0, size: 8, blend: 'multiply' } }],
  ['Krom', { bevel: { on: true, size: 14, depth: 180, angle: 110, soften: 0, hiColor: '#ffffff', hiOpacity: 1, shColor: '#000000', shOpacity: 0.9 }, gradOverlay: { on: true, c1: '#3d4148', c2: '#f4f6f9', angle: 90, opacity: 1, blend: 'source-over' } }],
  ['Neon', { overlay: { on: true, color: '#ffffff', opacity: 0.85, blend: 'source-over' }, innerGlow: { on: true, color: '#00e5ff', opacity: 0.9, size: 10, blend: 'screen' }, glow: { on: true, color: '#00e5ff', opacity: 1, size: 40, spread: 10, blend: 'screen' } }],
  ['Oyma (gravür)', { innerShadow: { on: true, color: '#000', opacity: 0.85, angle: 120, dist: 4, size: 5, blend: 'multiply' }, bevel: { on: true, size: 4, depth: 60, angle: 300, soften: 0, hiColor: '#ffffff', hiOpacity: 0.5, shColor: '#000', shOpacity: 0.3 } }],
  ['Çıkartma (sticker)', { stroke: { on: true, size: 10, color: '#ffffff', opacity: 1, pos: 'out' }, shadow: { on: true, color: '#000', opacity: 0.5, angle: 120, dist: 6, spread: 0, size: 10, blend: 'multiply' } }],
];
export async function layerStyleDialog(S) {
  const L = S.doc.layer; if (!L) return; if ((L.kind || 'pixel') !== 'pixel') { toast('Katman stili boya katmanlarında çalışır.'); return; } const prev = L.style, old = JSON.parse(JSON.stringify(L.style || {}));
  const st = {}; for (const d of STYLE_DEFS) st[d.k] = { on: false, ...pxStyle(d.def, S), ...(old[d.k] || {}) };
  let cur = STYLE_DEFS.find(d => st[d.k].on)?.k || 'bevel';
  const apply = () => { L.style = JSON.parse(JSON.stringify(st)); L.touch(); S.view.redraw(); };
  /* the shared dialog() (role="dialog", focus trap, Escape / Enter, stacking); Enter typed in a number box does not close it, the boxes change the style live */
  const list = h('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:200px;border-right:1px solid var(--line);padding-right:10px' }), pane = h('div', { style: 'flex:1;display:grid;gap:10px;align-content:start;min-width:340px' });
  const drawList = () => { list.innerHTML = ''; list.append(h('div', { class: 'hint', style: 'margin-bottom:4px' }, 'Hazır stiller:'), h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px' }, STYLE_PRESETS.map(([n, p]) => h('button', { class: 'btn small', onclick: () => { for (const d of STYLE_DEFS) st[d.k] = { on: false, ...pxStyle(d.def, S) }; for (const [k, v] of Object.entries(p)) st[k] = { ...st[k], ...pxStyle(v, S) }; cur = Object.keys(p)[0]; apply(); drawList(); drawPane(); } }, n))));
    for (const d of STYLE_DEFS) { const c = h('input', { type: 'checkbox', checked: st[d.k].on }); c.onclick = (e) => { e.stopPropagation(); st[d.k].on = c.checked; cur = d.k; apply(); drawList(); drawPane(); };
      list.append(h('div', { style: `display:flex;gap:8px;align-items:center;padding:5px 6px;border-radius:4px;cursor:pointer;${cur === d.k ? 'background:var(--acc2);color:#fff' : ''}`, onclick: () => { cur = d.k; drawList(); drawPane(); } }, c, d.label)); } };
  const drawPane = () => { const d = STYLE_DEFS.find(x => x.k === cur), e = st[cur]; pane.innerHTML = ''; pane.append(h('b', {}, d.label, e.on ? null : h('span', { style: 'font-weight:normal;opacity:.7;margin-left:8px' }, '(kapalı — soldan işaretle)')));
    for (const [k, label, a, b, step] of d.f) { let inp;
      if (a === 'color') { inp = h('input', { type: 'color', value: e[k] }); inp.oninput = () => { e[k] = inp.value; e.on = true; apply(); }; }
      else if (a === 'select') { inp = h('select', {}, b.map(([v, l]) => h('option', { value: v, selected: e[k] === v }, l))); inp.onchange = () => { e[k] = inp.value; e.on = true; apply(); }; }
      else if (a === 'pattern') { inp = h('select', {}, S.patterns.map(p => h('option', { value: p.id, selected: e[k] === p.id, 'data-noi18n': p.builtin ? null : '' }, p.name))); inp.onchange = () => { e[k] = inp.value; e.on = true; apply(); }; }
      else { const r = h('input', { type: 'range', min: a, max: b, step: step || 1, value: e[k] }), n = h('input', { type: 'number', min: a, max: b, step: step || 1, value: e[k], style: 'width:64px' }); r.oninput = () => { e[k] = +r.value; n.value = r.value; e.on = true; apply(); }; n.onchange = () => { e[k] = +n.value; r.value = n.value; e.on = true; apply(); }; inp = h('span', { style: 'display:flex;gap:6px;align-items:center' }, r, n); }
      pane.append(h('div', { class: 'row two' }, h('label', {}, label), inp)); }
    drawList(); };
  drawPane();
  const off = h('button', { class: 'btn', onclick: () => { for (const d of STYLE_DEFS) st[d.k].on = false; apply(); drawPane(); } }, 'Hepsini kapat');
  const v = await dialog({ title: ['Katman stili — ', h('span', L.ownName || L.text ? { 'data-noi18n': '' } : {}, L.name)], body: h('div', { style: 'display:flex;gap:14px' }, list, pane), extra: off, modalStyle: 'width:720px;max-width:none', enterFromInput: false });
  if (!v) { L.style = prev; L.touch(); S.view.redraw(); return false; }
  const neu = JSON.parse(JSON.stringify(st)); for (const k of Object.keys(neu)) if (!neu[k].on) delete neu[k]; L.style = neu; S.pushProp(L, 'style', old, neu, 'Katman stili'); return true;
}
// ---------- material ----------
export async function materialDialog(S) {
  const L0 = S.doc.layer; if (!L0) return; const f = S.doc.face;
  // a group sets the material of every paint layer inside it
  const targets = L0.kind === 'group' ? (() => { const ids = descendantIds(f.layers, L0.id); return f.layers.filter(l => ids.has(l.id) && (l.kind || 'pixel') === 'pixel'); })() : L0.kind === 'adj' ? [] : [L0];
  if (!targets.length) { toast('Bu katmanın malzemesi yok (içinde boya katmanı yok).'); return; }
  const L = { get material() { return targets[0].material; }, set material(m) { for (const t of targets) t.material = { ...m }; } };
  /* a layer from an older project may have no material (the maps then use paint): cancel / undo put back exactly that, the sliders start from paint */
  const olds = targets.map(t => (t.material ? { ...t.material } : t.material)), old = olds[0] ? { ...olds[0] } : { type: 'paint', ...MATERIALS.paint };
  const v = await dialog({ title: 'Malzeme — ' + L0.name + (targets.length > 1 ? ` (${targets.length} katman)` : ''), width: 520, fields: [
    { type: 'info', label: 'Bu katmanın boyadığı yerler 3D\'de ve dışa aktarılan haritalarda bu malzemeyle görünür. Önce bir hazır ayar seç, sonra ince ayar yap.' },
    { key: 'type', label: 'Hazır ayar', type: 'select', value: old.type || 'custom', options: Object.entries(MATERIALS).map(([k, m]) => [k, m.label]) },
    { key: 'metal', label: 'Metallik', type: 'range', min: 0, max: 100, value: Math.round(old.metal * 100) },
    { key: 'rough', label: 'Pürüzlülük (mat)', type: 'range', min: 0, max: 100, value: Math.round(old.rough * 100) },
    { key: 'coat', label: 'Vernik / cila', type: 'range', min: 0, max: 100, value: Math.round(old.coat * 100) },
    { key: 'glow', label: 'Işıma (neon)', type: 'range', min: 0, max: 100, value: Math.round(old.glow * 100) },
    { key: 'height', label: 'Kabartma (− oyma, + kabarık)', type: 'range', min: -100, max: 100, value: Math.round(old.height * 100) },
  ], onChange: (vv) => { if (vv.type !== (L.material || old).type && MATERIALS[vv.type] && vv.type !== 'custom') { const m = MATERIALS[vv.type]; L.material = { type: vv.type, ...m }; const root = document.querySelector('.modal'); const set = (i, x) => { const r = root.querySelectorAll('.row')[i]; if (!r) return; r.querySelector('input[type=range]').value = x; r.querySelector('input[type=number]').value = x; vv[['metal', 'rough', 'coat', 'glow', 'height'][i - 1]] = x; };
      set(1, Math.round(m.metal * 100)); set(2, Math.round(m.rough * 100)); set(3, Math.round(m.coat * 100)); set(4, Math.round(m.glow * 100)); set(5, Math.round(m.height * 100)); }
    L.material = { type: vv.type, label: undefined, metal: vv.metal / 100, rough: vv.rough / 100, coat: vv.coat / 100, glow: vv.glow / 100, height: vv.height / 100 }; S.faceRev[S.doc.side]++; S.schedule3d(); } });  /* faceRev: the 3D maps are rebuilt, so the material shows live */
  if (!v) { targets.forEach((t, k) => { t.material = olds[k]; }); S.faceRev[S.doc.side]++; S.schedule3d(); return; }
  const neu = { type: v.type, metal: v.metal / 100, rough: v.rough / 100, coat: v.coat / 100, glow: v.glow / 100, height: v.height / 100 };
  const preset = MATERIALS[v.type]; if (preset && v.type !== 'custom' && ['metal', 'rough', 'coat', 'glow', 'height'].some(k => Math.abs(preset[k] - neu[k]) > 0.005)) neu.type = 'custom';
  L.material = neu; S.commit({ label: 'Malzeme', bytes: 0, undo() { targets.forEach((t, k) => { t.material = olds[k]; }); }, redo() { for (const t of targets) t.material = { ...neu }; } }); S.refreshLayers();
}

// ---------- brush settings ----------
export async function brushSettingsDialog(S, toolId) {
  const b = S.brushOf(toolId), old = { ...b };
  const v = await dialog({ title: 'Fırça Ayarları — ' + b.name, width: 560, fields: [
    ...(b.kind === 'round' ? [{ key: 'hardness', label: 'Sertlik', type: 'range', min: 0, max: 100, value: Math.round((b.hardness ?? 1) * 100) }] : []),
    { key: 'spacing', label: 'Aralık', type: 'range', min: 1, max: 300, value: Math.round(b.spacing * 100) },
    { key: 'angle', label: 'Açı', type: 'range', min: -180, max: 180, value: b.angle || 0 },
    { key: 'roundness', label: 'Yuvarlaklık', type: 'range', min: 5, max: 100, value: Math.round((b.roundness || 1) * 100) },
    { key: 'sizeJitter', label: 'Boyut titreşimi', type: 'range', min: 0, max: 100, value: Math.round((b.sizeJitter || 0) * 100) },
    { key: 'angleJitter', label: 'Açı titreşimi', type: 'range', min: 0, max: 100, value: Math.round((b.angleJitter || 0) * 100) },
    { key: 'scatter', label: 'Saçılma', type: 'range', min: 0, max: 400, value: Math.round((b.scatter || 0) * 100) },
    { key: 'count', label: 'Sayı (her adımda)', type: 'range', min: 1, max: 16, value: b.count || 1 },
    { key: 'opacityJitter', label: 'Opaklık titreşimi', type: 'range', min: 0, max: 100, value: Math.round((b.opacityJitter || 0) * 100) },
    { key: 'follow', label: 'Yönü çizgiyi izlesin', type: 'check', value: !!b.follow },
    { key: 'pressureSize', label: 'Kalem basıncı → boyut', type: 'check', value: !!b.pressureSize },
    { key: 'pressureOpacity', label: 'Kalem basıncı → opaklık', type: 'check', value: !!b.pressureOpacity },
    { type: 'info', label: 'Renk dinamiği: her damlada renk biraz oynar (doğal, el yapımı görünüm)' },
    { key: 'hueJitter', label: 'Ton titreşimi', type: 'range', min: 0, max: 100, value: Math.round((b.hueJitter || 0) * 100) },
    { key: 'satJitter', label: 'Doygunluk titreşimi', type: 'range', min: 0, max: 100, value: Math.round((b.satJitter || 0) * 100) },
    { key: 'briJitter', label: 'Parlaklık titreşimi', type: 'range', min: 0, max: 100, value: Math.round((b.briJitter || 0) * 100) },
    { key: 'fgbgJitter', label: 'Ön plan ↔ arka plan', type: 'range', min: 0, max: 100, value: Math.round((b.fgbgJitter || 0) * 100) },
    { type: 'info', label: 'Doku: seçtiğin desenin koyu yerleri boyayı inceltir (kumaş, karbon, beton gibi dokulu fırça)' },
    { key: 'texture', label: 'Doku deseni', type: 'select', value: b.texture || '', options: [['', 'Yok'], ...S.patterns.map(p => [p.id, p.name])] },
    { key: 'texDepth', label: 'Doku derinliği', type: 'range', min: 0, max: 100, value: Math.round((b.texDepth ?? 0.6) * 100) },
    { key: 'texScale', label: 'Doku ölçeği %', type: 'range', min: 10, max: 400, value: b.texScale || 100 },
  ], onChange: (vv) => { Object.assign(b, { hueJitter: vv.hueJitter / 100, satJitter: vv.satJitter / 100, briJitter: vv.briJitter / 100, fgbgJitter: vv.fgbgJitter / 100, texture: vv.texture || null, texDepth: vv.texDepth / 100, texScale: vv.texScale, hardness: (vv.hardness ?? (b.hardness ?? 1) * 100) / 100, spacing: vv.spacing / 100, angle: vv.angle, roundness: vv.roundness / 100, sizeJitter: vv.sizeJitter / 100, angleJitter: vv.angleJitter / 100, scatter: vv.scatter / 100, count: vv.count, opacityJitter: vv.opacityJitter / 100, follow: vv.follow, pressureSize: vv.pressureSize, pressureOpacity: vv.pressureOpacity }); } });
  /* cancel: the live preview also added keys the brush did not have (hardness on a non-round brush, texture: null...); drop them so the brush is exactly as before */
  if (!v) { for (const k of Object.keys(b)) if (!(k in old)) delete b[k]; Object.assign(b, old); return; }
  await S.saveBrushes(); S.refreshOptions(); toast('Fırça ayarları kaydedildi.');
}

// ---------- fill ----------
// the pattern scale % is relative to the full-size texture (like the bucket and the brush texture); the caller applies doc.res where it fills
export async function fillDialog(S) {
  const v = await dialog({ title: 'Doldur', fields: [{ key: 'src', label: 'İçerik', type: 'select', value: 'fg', options: [['fg', 'Ön plan rengi'], ['bg', 'Arka plan rengi'], ['pattern', 'Seçili desen'], ['black', 'Siyah'], ['white', 'Beyaz'], ['gray', '%50 gri']] },
    { key: 'scale', label: 'Desen ölçeği %', type: 'range', min: 10, max: 800, value: 100 }, { key: 'opacity', label: 'Opaklık %', type: 'range', min: 1, max: 100, value: 100 }, { key: 'info', type: 'info', label: 'Seçim varsa sadece seçimin içi, yoksa tüm katman doldurulur.' }] });
  return v;
}

// ---------- help ----------
// default menu accelerators of the commands listed in the shortcut help (the same defaults as app.js CMD_KEYS); S.keymap.cmds overrides them
const HELP_CMD_DEF = { undo: 'CmdOrCtrl+Z', redo: 'CmdOrCtrl+Shift+Z', cut: 'CmdOrCtrl+X', copy: 'CmdOrCtrl+C', paste: 'CmdOrCtrl+V', copyMerged: 'CmdOrCtrl+Shift+C', pasteInPlace: 'CmdOrCtrl+Shift+V', transform: 'CmdOrCtrl+T', layerDup: 'CmdOrCtrl+J', layerNew: 'CmdOrCtrl+Shift+N', layerMerge: 'CmdOrCtrl+Shift+E', layerClip: 'CmdOrCtrl+Alt+G', selAll: 'CmdOrCtrl+A', selNone: 'CmdOrCtrl+D', selInvert: 'CmdOrCtrl+Shift+I',
  'adj:hs': 'CmdOrCtrl+U', 'adj:levels': 'CmdOrCtrl+L', 'adj:invert': 'CmdOrCtrl+I', zoomFit: 'CmdOrCtrl+0', zoom100: 'CmdOrCtrl+1', view3d: 'F3', save: 'CmdOrCtrl+S', export: 'CmdOrCtrl+E' };
/* S defaults to the app state (window.S): the rows show the keys in use after Customize Shortcuts (tool .key, S.keymap.cmds), not the defaults */
export function helpDialog(kind, S = window.S) {
  if (kind === 'shortcuts') {
    const tools = (S && S.tools) || {}, cmds = (S && S.keymap && S.keymap.cmds) || {};
    const tk = (...ids) => [...new Set(ids.map(id => tools[id] && tools[id].key).filter(Boolean))].join(' / ') || '—';
    const ck = (...ids) => ids.map(id => ((id in cmds ? cmds[id] : HELP_CMD_DEF[id]) || '—').replace('CmdOrCtrl', 'Ctrl')).join(' / ');
    const rows = [[tk('brush'), 'Fırça'], [tk('eraser'), 'Silgi'], [tk('clone'), 'Klonlama (Alt+tık kaynak)'], [tk('gradient', 'bucket'), 'Degrade / Boya kovası (Shift+G değiştirir)'], [tk('eyedropper'), 'Damlalık (fırçadayken Alt basılı tut)'], [tk('move'), 'Taşı'], [tk('marquee'), 'Seçim çerçevesi'], [tk('lasso'), 'Kement'], [tk('wand'), 'Parça seç / Sihirli değnek'], [tk('text'), 'Metin'], [tk('shape'), 'Şekil'], [tk('pen'), 'Kalem (yol)'], [tk('rotate'), 'Görünümü Döndür'], [tk('dodge', 'burn'), 'Soldurma / Yakma'], [tk('hand') + ' / ' + tr('Boşluk'), 'El (kaydır)'], [tk('zoom'), 'Yakınlaştır'],
      ...(tools.smudge && tools.smudge.key ? [[tk('smudge'), tools.smudge.name]] : []),
      ['[ ]', 'Fırça boyutu küçült / büyüt'], ['Shift + [ ]', 'Sertlik azalt / artır'], ['1…0', 'Opaklık %10…%100'], ['X', 'Ön plan / arka plan değiştir'], ['D', 'Siyah / beyaz'], ['Tab', 'Sol yüz ↔ Sağ yüz'],
      [ck('undo', 'redo'), 'Geri al / yinele'], [ck('cut', 'copy', 'paste'), 'Kes / kopyala / yapıştır (seçim yoksa katmanın kendisi)'], [ck('copyMerged'), 'Birleşik kopyala (görünen her şey)'], [ck('pasteInPlace'), 'Yerinde yapıştır'], ['Delete', 'Seçimin içini sil; seçim yoksa katmanı sil'],
      [tr('Ok tuşları'), 'Taşı aracında katmanı, seçim aracında seçimi 1 px kaydır (Shift: 10 px)'], [tr('Ctrl + ok tuşları'), 'Her araçta katmanı kaydır'], [tr('Alt + sürükle'), 'Taşı aracında katmanı ya da seçili yeri çoğalt'], [ck('transform'), 'Serbest dönüştür'], [ck('layerDup'), 'Katmanı çoğalt'], [ck('layerNew'), 'Yeni katman'], [ck('layerMerge'), 'Aşağı birleştir'], [ck('layerClip'), 'Kırpma maskesi'],
      [ck('selAll', 'selNone', 'selInvert'), 'Tümünü seç / seçimi kaldır / ters çevir'], ['Shift / Alt (seçimde)', 'Seçime ekle / çıkar'], [ck('adj:hs'), 'Ton / doygunluk'], [ck('adj:levels'), 'Düzeyler'], [ck('adj:invert'), 'Negatif'], [ck('zoomFit', 'zoom100'), 'Sığdır / %100'], ['Tekerlek', 'Yakınlaştır'], [ck('view3d'), '3D önizleme'], [ck('save'), 'Kaydet'], [ck('export'), 'Dokuları dışa aktar']];
    return dialog({ title: 'Klavye kısayolları', cancel: null, ok: 'Kapat', width: 620, body: h('table', {}, rows.map(([k, d]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, d)))) });
  }
  const body = h('div', { class: 'help', 'data-noi18n': '' }); body.innerHTML = HELP[currentLang()] || HELP.tr;
  return dialog({ title: 'Kılavuz', cancel: null, ok: 'Anladım', width: 720, body });
}
