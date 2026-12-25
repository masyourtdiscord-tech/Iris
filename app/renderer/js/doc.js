// Document model: a skin has two faces (L = left, R = right), each with its own layer stack and selection.
// Every layer carries a material, so the exporter can write the colour, metal/roughness/coat, height and glow maps
// the Kontra Blender kits read (skin_SOL.png, mtl_SOL.png, yukseklik_SOL.png, isima_SOL.png and the SAG versions).
import { PERF } from './perf.js';
import { canvas, cloneCanvas, loadImage, fileUrl, imageFromBytes, canvasToPngBlob, blobToB64, release, clamp } from './util.js';
import { adjFilter, adjPixels } from './adjcore.js';
import { foldSeams } from './fold.js';
import { engraved, carveOf, drawCarve, readEngrave, mirrorNormals, addNormals } from './engrave.js';

export const BLENDS = [
  ['source-over', 'Normal'], ['multiply', 'Çoğalt'], ['screen', 'Ekran'], ['overlay', 'Bindirme'], ['darken', 'Koyulaştır'], ['lighten', 'Açıklaştır'],
  ['color-dodge', 'Renk Soldurma'], ['color-burn', 'Renk Yakma'], ['hard-light', 'Sert Işık'], ['soft-light', 'Yumuşak Işık'], ['lighter', 'Doğrusal Soldurma (Ekle)'],
  ['difference', 'Fark'], ['exclusion', 'Dışlama'], ['hue', 'Ton'], ['saturation', 'Doygunluk'], ['color', 'Renk'], ['luminosity', 'Parlaklık'],
];
// material presets: metal, roughness, coat (lacquer), glow, height (-1 engraved .. +1 raised)
export const MATERIALS = {
  paint: { label: 'Boya (mat)', metal: 0, rough: 0.55, coat: 0.2, glow: 0, height: 0 },
  gloss: { label: 'Parlak lake', metal: 0, rough: 0.2, coat: 1, glow: 0, height: 0 },
  metal: { label: 'Metal', metal: 0.85, rough: 0.32, coat: 0, glow: 0, height: 0 },
  gold: { label: 'Altın kakma (kabartma)', metal: 0.88, rough: 0.26, coat: 0.2, glow: 0, height: 0.5 },
  chrome: { label: 'Krom', metal: 1, rough: 0.08, coat: 0, glow: 0, height: 0 },
  rubber: { label: 'Kauçuk / plastik', metal: 0, rough: 0.85, coat: 0, glow: 0, height: 0 },
  wood: { label: 'Ahşap (yağlı)', metal: 0, rough: 0.45, coat: 0.5, glow: 0, height: 0 },
  engrave: { label: 'Gravür (oyma)', metal: 0.6, rough: 0.4, coat: 0, glow: 0, height: -0.6 },
  neon: { label: 'Neon / ışıyan', metal: 0, rough: 0.3, coat: 0.3, glow: 1, height: 0 },
  custom: { label: 'Özel', metal: 0, rough: 0.5, coat: 0.3, glow: 0, height: 0 },
};
let UID = 0;
// kind: 'pixel' (paintable), 'group' (folder: its children have parent = group id), 'adj' (adjustment layer)
// mask: optional canvas whose alpha hides the layer (white = visible); maskOn switches it
// A pixel layer has no canvas until something needs one (memory plan step 9): a new or empty layer costs nothing.
// .canvas / .ctx allocate the full-size canvas on first access, the safe default for every writer; readers that only draw or
// read a layer check .empty first and skip it. Setting .canvas = null makes the layer empty again (the old canvas is not released:
// history may still hold it). Group and adjustment layers keep their 1 x 1 placeholder canvas.
// Layer.lazyAllocs counts the allocations made through the getter (the tests read it).
export class Layer {
  constructor(name, w, h, kind = 'pixel') {
    this.id = ++UID; this.name = name; this.kind = kind; this.parent = null; this.collapsed = false;
    this.w = w; this.h = h; this._c = kind === 'pixel' ? null : canvas(1, 1, 'layer'); this._g = null;
    this.visible = true; this.opacity = 1; this.blend = 'source-over'; this.locked = false; this.lockAlpha = false; this.clip = false;
    this.material = { type: 'paint', ...MATERIALS.paint }; this.style = {}; this.text = null; this.rev = 0; this.mask = null; this.maskOn = true; this.adj = null;
    this.engrave = null;   /* cut into the surface: settings of engrave.js */
  }
  get canvas() { if (!this._c) { this._c = canvas(this.w, this.h, 'layer'); this._g = null; Layer.lazyAllocs++; if (Layer.onLazy) Layer.onLazy(this); } return this._c; }
  set canvas(c) { this._c = c || null; this._g = null; }
  get ctx() { if (!this._g) this._g = this.canvas.getContext('2d'); return this._g; }
  set ctx(g) { this._g = g || null; }
  /* no pixels at all (never painted, or emptied); a layer that was painted and then erased has a canvas and is not empty */
  get empty() { return !this._c; }
  /* the pixel size without allocating: the canvas's when there is one, else the document size the canvas would get */
  get cw() { return this._c ? this._c.width : this.w; }
  get chh() { return this._c ? this._c.height : this.h; }
  touch() { this.rev++; }
  addMask(fill = true, from = null) { const m = canvas(this.w, this.h, 'mask'), g = m.getContext('2d'); if (from) g.drawImage(from, 0, 0); else if (fill) { g.fillStyle = '#fff'; g.fillRect(0, 0, this.w, this.h); } this.mask = m; this.maskOn = true; this.touch(); return m; }
}
Layer.lazyAllocs = 0; Layer.onLazy = null;   /* tests: called with the layer on every allocation through the getter */
export const isGroup = (l) => l.kind === 'group', isAdj = (l) => l.kind === 'adj', isPixel = (l) => !l.kind || l.kind === 'pixel';
export const childrenOf = (layers, pid) => layers.filter(l => (l.parent ?? null) === pid);
export function ancestorsVisible(layers, l) { let p = l.parent; while (p != null) { const g = layers.find(x => x.id === p); if (!g) break; if (!g.visible) return false; p = g.parent; } return true; }
export function descendantIds(layers, gid) { const out = new Set([gid]); let grew = true; while (grew) { grew = false; for (const l of layers) if (l.parent != null && out.has(l.parent) && !out.has(l.id)) { out.add(l.id); grew = true; } } out.delete(gid); return out; }
export class Face {
  constructor(w, h) { this.layers = []; this.active = 0; this.sel = null; this.selRev = 0; this.w = w; this.h = h; }
  get layer() { return this.layers[this.active]; }
}

// ---------- templates ----------
// One template PNG as a W x H canvas tagged 'tpl': decoded with createImageBitmap at its full size (bytes read through the main process;
// the old Image path is the fallback), drawn exactly as before (same size, same smoothing setting) and closed at once, so no full-size
// decoded image lingers after loading.
async function tplCanvas(path, W, H, smooth) {
  const api = typeof window !== 'undefined' ? window.api : null; let src = null;
  if (api && api.fs && typeof api.fs.read === 'function' && typeof createImageBitmap === 'function') { try { src = await createImageBitmap(new Blob([await api.fs.read(path)], { type: 'image/png' })); } catch (e) { src = null; } }
  if (!src) src = await loadImage(fileUrl(path));
  /* at the image's own size the copy is drawn unfiltered, so it holds exactly the decoded pixels (as the Image used directly before did, whatever filter 'high' would pick) */
  try { const c = canvas(W, H, 'tpl'), g = c.getContext('2d'); g.imageSmoothingEnabled = smooth && (src.width !== W || src.height !== H); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, W, H); return c; }
  finally { if (typeof src.close === 'function') src.close(); }
}
// One pass over the part map's colour words (alpha 0 = outside, as before). part: 0 = outside, k >= 1 = part k (Uint8Array, widened to
// Uint16Array past 255 colours and to Uint32Array past 65535); pal[k]: the colour word of part k (pal[0] = 0); pbb[k]: { x, y, w, h, n }
// of part k (index 0 unused); bbox: the silhouette's box (null when empty). Runs of equal words are handled at once.
function partIndex(words, W, H) {
  let part = new Uint8Array(W * H), cap = 255, gx0 = W, gx1 = -1, gy0 = -1, gy1 = -1; const idx = new Map(), pal = [0], x0 = [0], y0 = [0], x1 = [0], y1 = [0], n = [0];
  for (let y = 0, i = 0; y < H; y++) { const end = i + W; let x = 0;
    while (i < end) { const w = words[i]; let j = i + 1; while (j < end && words[j] === w) j++; const len = j - i, xe = x + len - 1;
      if (w >>> 24) { let k = idx.get(w);
        if (k === undefined) { k = pal.length; if (k > cap) { const p2 = k > 65535 ? new Uint32Array(W * H) : new Uint16Array(W * H); p2.set(part); part = p2; cap = k > 65535 ? 0xffffffff : 65535; } idx.set(w, k); pal.push(w); x0.push(x); y0.push(y); x1.push(xe); y1.push(y); n.push(0); }
        part.fill(k, i, j); n[k] += len; if (x < x0[k]) x0[k] = x; if (xe > x1[k]) x1[k] = xe; y1[k] = y;
        if (gy0 < 0) gy0 = y; gy1 = y; if (x < gx0) gx0 = x; if (xe > gx1) gx1 = xe; }
      x += len; i = j; } }
  const pbb = [null]; for (let k = 1; k < pal.length; k++) pbb.push({ x: x0[k], y: y0[k], w: x1[k] - x0[k] + 1, h: y1[k] - y0[k] + 1, n: n[k] });
  return { part, pal: Uint32Array.from(pal), pbb, bbox: gy0 < 0 ? null : { x: gx0, y: gy0, w: gx1 - gx0 + 1, h: gy1 - gy0 + 1 } };
}

const idWords = (id, W, H) => { const c = canvas(W, H, 'tmp'), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(id, 0, 0, W, H); const words = new Uint32Array(g.getImageData(0, 0, W, H).data.buffer); release(c); return words; };
// a project in a background tab (tabs.js) gives its part numbers back; they are read from the part map again when it is opened
export function packParts(d) { for (const s of ['L', 'R']) { const t = d.tpl[s]; if (t && !t.blank) t.part = null; } }
export function unpackParts(d) { for (const s of ['L', 'R']) { const t = d.tpl[s]; if (t && !t.blank && !t.part) t.part = partIndex(idWords(t.id, t.id.width, t.id.height), t.id.width, t.id.height).part; } }

export class Doc {
  // weapon documents follow the performance mode's resolution (hafif: half size); plain images keep their size
  constructor(meta, gunDir, res = meta.custom ? 1 : PERF.res) {
    this.meta = meta; this.res = res; this.W = Math.round(meta.W * res); this.H = Math.round(meta.H * res); this.gunDir = gunDir; this.side = 'L';
    this.faces = { L: new Face(this.W, this.H), R: new Face(this.W, this.H) }; this.tpl = {}; this.path = null; this.dirty = false; this.rev = 0;
    this.edits = { L: 0, R: 0 }; this.mirrorAsked = false; this.seam = { on: true, w: 16 }; this.seamLines = null; // how many changes each face got (to offer mirroring a single painted face)
  }
  get face() { return this.faces[this.side]; }
  get layer() { return this.face.layer; }
  newLayer(name, face = this.face) { return new Layer(name, this.W, this.H); }

  async loadTemplates() {
    if (this.meta.custom) { this.blankTemplates(); return; }
    const W = this.W, H = this.H;
    for (const s of ['L', 'R']) {
      const base = this.gunDir + '/' + this.meta.id + '/', t = { shade: null };
      // the part map and the lines as W x H canvases, one decode at a time (the part map without smoothing, so every pixel keeps an
      // exact part colour); the shade is loaded only when shown (ensureShade)
      t.id = await tplCanvas(base + `id_${s}.png`, W, H, false); t.lines = await tplCanvas(base + `lines_${s}.png`, W, H, true);
      // the part map's colour words, read back once from a temporary copy (a read-back would move the template canvas itself to the
      // slow CPU path), become the part index; the words themselves are not kept
      Object.assign(t, partIndex(idWords(t.id, W, H), W, H));
      // gun silhouette as an alpha mask: the part map canvas itself (its alpha is the silhouette, and every user only draws it or reads its alpha)
      t.mask = t.id;
      this.tpl[s] = t;
    }
    /* where the two pages meet on the model (fold.js foldSeams), for the top pages (🧵 Dikiş); read once from the model when the template opens */
    try { if (typeof window !== 'undefined' && window.api && window.api.guns && window.api.guns.model) this.seamLines = foldSeams(await window.api.guns.model(this.meta.id), this.meta); } catch (e) { console.warn('seam lines', e); this.seamLines = null; }
  }
  // a plain image document (no weapon): empty template layers, the whole canvas counts as "the gun"
  // (an empty part array: t.part[i] is undefined, so "t.part[i] !== 0" holds for every pixel)
  blankTemplates() {
    const W = this.W, H = this.H, empty = canvas(1, 1, 'tpl'), full = canvas(W, H, 'tpl'), fg = full.getContext('2d'); fg.fillStyle = '#fff'; fg.fillRect(0, 0, W, H);
    const t = { id: empty, lines: empty, shade: empty, mask: full, part: new Uint8Array(0), pal: new Uint32Array(1), pbb: [null], bbox: null, blank: true }; this.tpl = { L: t, R: t };
  }
  // the shade of side s, loaded on first use: resolves with t.shade once it is there (null without a template); safe to call repeatedly,
  // one load per side at a time. A load overtaken by dropShade() or by a new template set is thrown away when it arrives.
  ensureShade(s) {
    const t = this.tpl[s]; if (!t) return Promise.resolve(null); if (t.shade) return Promise.resolve(t.shade);
    const P = this._shadeLoad || (this._shadeLoad = {}); if (P[s] && P[s].t === t) return P[s].p;
    const job = { t, p: null };
    job.p = tplCanvas(this.gunDir + '/' + this.meta.id + `/shade_${s}.png`, this.W, this.H, true).then(c => {
      /* c is this load's own new canvas: when the load is stale it is freed here, nothing else has seen it */
      if (P[s] !== job) { release(c); return t.shade; } P[s] = null;
      if (this.tpl[s] !== t || t.shade || c.width !== t.id.width || c.height !== t.id.height) { release(c); return t.shade; }
      t.shade = c; return c; }, e => { if (P[s] === job) P[s] = null; throw e; });
    P[s] = job; return job.p;
  }
  // releases the shade canvases of both sides (Hafif, when the option goes off); a load still running is discarded when it arrives
  dropShade() {
    if (this._shadeLoad) for (const k of Object.keys(this._shadeLoad)) this._shadeLoad[k] = null;
    for (const s of ['L', 'R']) { const t = this.tpl[s]; if (!t || t.blank || !t.shade) continue; const c = t.shade; t.shade = null; release(c); }
  }
  // a fresh plain image: background (colour or transparent) + an empty layer, one face only
  initImage(bgColor) {
    const f = this.faces.L; const layers = [];
    if (bgColor) { const bg = new Layer('Arka plan', this.W, this.H); bg.ctx.fillStyle = bgColor; bg.ctx.fillRect(0, 0, this.W, this.H); layers.push(bg); }
    layers.push(new Layer('Katman 1', this.W, this.H)); f.layers = layers; f.active = layers.length - 1;
    this.faces.R.layers = [new Layer('Katman 1', this.W, this.H)]; this.faces.R.active = 0;
  }
  // a fresh skin: a gunmetal base layer inside the silhouette on both faces
  initBlank(base = '#5b606a') {
    for (const s of ['L', 'R']) {
      const f = this.faces[s]; const bg = new Layer('Zemin', this.W, this.H); bg.ctx.fillStyle = base; bg.ctx.fillRect(0, 0, this.W, this.H);
      bg.ctx.globalCompositeOperation = 'destination-in'; bg.ctx.drawImage(this.tpl[s].mask, 0, 0); bg.ctx.globalCompositeOperation = 'source-over';
      bg.material = { type: 'metal', ...MATERIALS.metal };
      const l1 = new Layer('Katman 1', this.W, this.H);
      f.layers = [bg, l1]; f.active = 1;
    }
  }
}

// ---------- compositing ----------
// Draws a face's layers onto ctx. `xf` is [scale, ox, oy] (screen) or null (full resolution).
// live: { layer, canvas } swaps in the canvas being painted. tmp: scratch canvases sized like the target.
// The cache is keyed by name + '|' + w + 'x' + h (the view, the document and the eyedropper sizes no longer replace each other's
// canvases) and kept in LRU order: a hand-out moves the entry { c, ep } to the end and stamps it with the current epoch. Nothing is
// evicted inside tmp(): a canvas handed out during a compose is in use until that compose ends. tmpTrim() runs at the safe points
// (the start of a top-level composeFace, and releaseScratch()).
const tmpCache = new Map(); let tmpDepth = 0, tmpEpoch = 0, tmpHanded = false;
const tmpBytesOf = (c) => c.width * c.height * 4;
// safe point (no compose running): a new epoch starts if anything was handed out since the last one, then the least recently used
// entries are released until the cache fits PERF.tmpBytes and 64 entries. Entries handed out in the previous epoch (the working set
// of the last compose) are kept even over the budget, so a large view does not re-allocate its scratch on every frame
function tmpTrim() { if (tmpDepth > 0) return; if (tmpHanded) { tmpEpoch++; tmpHanded = false; }
  const max = PERF.tmpBytes || 192 * 1048576; let bytes = 0; for (const e of tmpCache.values()) bytes += tmpBytesOf(e.c);
  for (const [key, e] of tmpCache) { if (bytes <= max && tmpCache.size <= 64) break; if (e.ep >= tmpEpoch - 1) break; bytes -= tmpBytesOf(e.c); tmpCache.delete(key); release(e.c); } }
function tmp(name, w, h) { const key = name + '|' + w + 'x' + h; let e = tmpCache.get(key); if (e) tmpCache.delete(key); if (!e || e.c.width !== w || e.c.height !== h) e = { c: canvas(w, h, 'tmp'), ep: 0 };
  e.ep = tmpEpoch; tmpHanded = true; tmpCache.set(key, e); const c = e.c, g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.shadowColor = 'transparent'; g.filter = 'none'; g.clearRect(0, 0, w, h); return c; }

// xf[3] true: an export at another size (flattenFace with k != 1), so the scaled draw uses high-quality smoothing
// (the context's own quality is put back, the tmp canvases are shared with the screen view)
function drawLayerImage(g, layer, src, xf, W, H) {
  if (xf && xf[3]) { const q = g.imageSmoothingQuality; g.imageSmoothingQuality = 'high'; g.drawImage(src, xf[1], xf[2], W * xf[0], H * xf[0]); g.imageSmoothingQuality = q; return; }
  if (xf) g.drawImage(src, xf[1], xf[2], W * xf[0], H * xf[0]); else g.drawImage(src, 0, 0);
}
// ---------- layer styles (Photoshop "Layer Style") ----------
// st.shadow, st.glow (outer), st.innerShadow, st.innerGlow, st.bevel, st.overlay (colour), st.gradOverlay, st.patOverlay, st.stroke
let patternResolver = () => null; export function setPatternResolver(fn) { patternResolver = fn; }
/* a layer style seen in a mirror (the other side of the gun): directions flip left / right (angle a -> 180 - a), a pattern overlay runs mirrored */
export function mirrorStyle(st) { const o = JSON.parse(JSON.stringify(st || {})); for (const k of ['gradOverlay', 'shadow', 'innerShadow', 'bevel']) if (o[k]) o[k].angle = 180 - (o[k].angle ?? (k === 'gradOverlay' ? 90 : 120)); if (o.patOverlay) o.patOverlay.flip = !o.patOverlay.flip; return o; }
export const hasStyle = (l) => !!(l.style && Object.values(l.style).some(s => s && s.on));
function stampDilate(dst, srcShape, r, tw, th) { const g = dst.getContext('2d'); if (r < 0.5) { g.drawImage(srcShape, 0, 0); return; } const n = Math.max(8, Math.min(28, Math.ceil(r * 1.5))); g.drawImage(srcShape, 0, 0);
  for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; g.drawImage(srcShape, Math.cos(a) * r, Math.sin(a) * r); } for (let k = 0; k < n; k++) { const a = (k + 0.5) / n * Math.PI * 2; g.drawImage(srcShape, Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); } }
function stampErode(dst, srcShape, r) { const g = dst.getContext('2d'); g.drawImage(srcShape, 0, 0); if (r < 0.5) return; const n = Math.max(8, Math.min(28, Math.ceil(r * 1.5))); g.globalCompositeOperation = 'destination-in';
  for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; g.drawImage(srcShape, Math.cos(a) * r, Math.sin(a) * r); } g.globalCompositeOperation = 'source-over'; }
const colorize = (c, col) => { const g = c.getContext('2d'); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; return c; };
const offsetOf = (e, sc) => { const a = (e.angle ?? 120) * Math.PI / 180, d = (e.dist ?? 0) * sc; return [-Math.cos(a) * d, Math.sin(a) * d]; };
// Styled layers drawn scaled (screen view, 3D maps) keep their finished effect images: the drop shadow and the outer glow already
// blurred, and the layer with its overlays, inner effects and stroke. Without this every composite rebuilt them (no GPU: 143 ms per
// painted frame for one styled layer; Intel UHD: painting at 15 instead of 27 fps). Per layer at most 2 view transforms (1 with
// PERF.lightCache), for the 8 layers used last (the least recently used one is dropped and its canvases are reused). The key covers
// layer.rev, the style, the transform, the target and document size and the source canvas; live strokes, floats, previews (any other
// source), colour samples and full-size images (xf null, enlarged exports) are never kept. styMap is a WeakMap and styLRU holds weak
// references, so the layers of a closed document are not kept alive.
const styMap = new WeakMap(), styLRU = [];
const styCanvases = (E) => [E.sh, E.gl, E.c].filter(Boolean);
function styTouch(rec, spare = []) { const i = styLRU.indexOf(rec.ref); if (i >= 0) styLRU.splice(i, 1);
  else while (styLRU.length >= 8) { const o = styLRU.shift().deref(), r = o && styMap.get(o); if (r) { styMap.delete(o); for (const E of r.list) spare.push(...styCanvases(E)); } }
  styLRU.push(rec.ref); }
// the kept effect images also share a byte budget (Hafif 48 MB, otherwise 160 MB): on a 4K screen one canvas is ~33 MB, so the counts
// alone could reach well over 1 GB. The least recently used layers give theirs back first; the entry just built always stays.
function styBudget(cur) { const max = (PERF.lightCache ? 48 : 160) * 1048576, bytes = (E) => styCanvases(E).reduce((a, c) => a + c.width * c.height * 4, 0);
  const recs = styLRU.map(r => { const o = r.deref(); return o && styMap.get(o); }).filter(Boolean); let total = 0; for (const r of recs) for (const E of r.list) total += bytes(E);
  for (const r of recs) { if (total <= max) break; for (let i = r.list.length - 1; i >= 0 && total > max; i--) { const E = r.list[i]; if (E === cur) continue; total -= bytes(E); for (const c of styCanvases(E)) c.width = c.height = 0; r.list.splice(i, 1); } } }
// draws kept (or just built) effect images like the direct path: shadow and glow (twice) with their opacity and blend, then the layer
function styDraw(g, E) { if (E.sh) { g.save(); g.globalAlpha *= E.shE[0]; g.globalCompositeOperation = E.shE[1]; g.drawImage(E.sh, 0, 0); g.restore(); }
  if (E.gl) { g.save(); g.globalAlpha *= E.glE[0]; g.globalCompositeOperation = E.glE[1]; g.drawImage(E.gl, 0, 0); g.drawImage(E.gl, 0, 0); g.restore(); }
  g.drawImage(E.c, 0, 0); }
// mk (a mask canvas): src is a function that returns layer.canvas with mk applied; it is called only when no kept entry can be replayed.
// Such entries are kept like those of the bare layer canvas: their source key is the mask, and layer.rev changes with every mask edit
function drawStyled(g, layer, src, xf, W, H, tw, th, key, mk = null) {
  const st = layer.style || {}; if (!hasStyle(layer)) { drawLayerImage(g, layer, typeof src === 'function' ? src() : src, xf, W, H); return; }
  const sc = xf ? xf[0] : 1, on = (k) => st[k] && st[k].on, sid = mk || src;
  const keep = !!xf && !(xf[3] && xf[0] > 1) && tw * th >= 16384 && tw * th <= (PERF.lightCache ? 4e6 : 9e6) && (src === layer.canvas || !!mk);
  const vk = keep ? `${xf.join(',')}|${W}x${H}` : '', ck = keep ? `${layer.rev}|${JSON.stringify(st)}` : ''; let rec = keep ? styMap.get(layer) : null;
  const hit = rec && rec.list.find(e => e.v === vk && e.tw === tw && e.th === th && e.k === ck && e.src === sid && e.cnv === layer.canvas);
  if (hit) { rec.list.splice(rec.list.indexOf(hit), 1); rec.list.unshift(hit); styTouch(rec); styDraw(g, hit); return; }
  if (typeof src === 'function') src = src();
  // scaled drawing builds an entry (kept, or on scratch canvases) and replays it; full size (xf null) and enlarged exports draw straight onto g as before
  const spare = [], E = xf && !(xf[3] && xf[0] > 1) ? { v: vk, k: ck, tw, th, src: sid, cnv: layer.canvas, sh: null, shE: null, gl: null, glE: null, c: null } : null;
  if (keep) { if (!rec) { rec = { ref: new WeakRef(layer), list: [] }; styMap.set(layer, rec); styTouch(rec, spare); } else styTouch(rec);
    /* replaced: the same view (stale), else the older one of the same target size, else the least recently used */
    const Ls = rec.list, cap = PERF.lightCache ? 1 : 2; let i = Ls.findIndex(e => e.v === vk && e.tw === tw && e.th === th); if (i < 0 && Ls.length >= cap) { i = Ls.findLastIndex(e => e.tw === tw && e.th === th); if (i < 0) i = Ls.length - 1; }
    if (i >= 0) spare.push(...styCanvases(Ls.splice(i, 1)[0])); while (Ls.length >= cap) spare.push(...styCanvases(Ls.pop())); }
  const out = (k) => { if (!keep) return tmp(key + k, tw, th); const j = spare.findIndex(c => c.width === tw && c.height === th), c = j >= 0 ? spare.splice(j, 1)[0] : canvas(tw, th, 'view'), og = c.getContext('2d');
    og.setTransform(1, 0, 0, 1, 0, 0); og.globalAlpha = 1; og.globalCompositeOperation = 'source-over'; og.shadowColor = 'transparent'; og.filter = 'none'; og.clearRect(0, 0, tw, th); return c; };
  const blurOut = (k, t, r, dx, dy) => { const b = out(k), bg = b.getContext('2d'); bg.filter = `blur(${r}px)`; bg.drawImage(t, dx, dy); bg.filter = 'none'; return b; };
  const shape = tmp(key + '0', tw, th); drawLayerImage(shape.getContext('2d'), layer, src, xf, W, H);
  const fx = (e, fn) => { g.save(); g.globalAlpha *= e.opacity ?? 1; g.globalCompositeOperation = e.blend || 'source-over'; fn(); g.restore(); };
  // --- behind the layer: drop shadow, outer glow (scaled: blurred once into their own image)
  if (on('shadow')) { const e = st.shadow, t = tmp(key + 'd', tw, th), sz = (e.size ?? 10) * sc, sp = (e.spread ?? 0) / 100; stampDilate(t, shape, sz * sp, tw, th); colorize(t, e.color || '#000');
    const [dx, dy] = offsetOf(e, sc), op = e.opacity ?? 0.6, bl = e.blend || 'multiply', r = Math.max(0, sz * (1 - sp) / 2);
    if (E) { E.sh = blurOut('D', t, r, dx, dy); E.shE = [op, bl]; } else fx({ opacity: op, blend: bl }, () => { g.filter = `blur(${r}px)`; g.drawImage(t, dx, dy); }); }
  if (on('glow')) { const e = st.glow, t = tmp(key + 'g', tw, th), sz = (e.size ?? 20) * sc, sp = (e.spread ?? 0) / 100; stampDilate(t, shape, sz * sp, tw, th); colorize(t, e.color || '#ffd23a');
    const op = e.opacity ?? 0.8, bl = e.blend || 'screen', r = Math.max(0.5, sz * (1 - sp) / 2);
    if (E) { E.gl = blurOut('G', t, r, 0, 0); E.glE = [op, bl]; } else fx({ opacity: op, blend: bl }, () => { g.filter = `blur(${r}px)`; g.drawImage(t, 0, 0); g.drawImage(t, 0, 0); }); }
  // --- the layer itself with overlays and inner effects
  const C = out('c'), cg = C.getContext('2d'); cg.drawImage(shape, 0, 0);
  const overlayWith = (paint, e) => { const o = tmp(key + 'o', tw, th), og = o.getContext('2d'); paint(og); og.globalCompositeOperation = 'destination-in'; og.drawImage(shape, 0, 0); cg.save(); cg.globalAlpha = e.opacity ?? 1; cg.globalCompositeOperation = e.blend || 'source-over'; cg.drawImage(o, 0, 0); cg.restore(); };
  const dr = xf ? [xf[1], xf[2], W * xf[0], H * xf[0]] : [0, 0, W, H];
  if (on('overlay')) overlayWith((og) => { og.fillStyle = st.overlay.color || '#c9a456'; og.fillRect(0, 0, tw, th); }, st.overlay);
  if (on('gradOverlay')) { const e = st.gradOverlay; overlayWith((og) => { const a = (e.angle ?? 90) * Math.PI / 180, cx = dr[0] + dr[2] / 2, cy = dr[1] + dr[3] / 2, L = Math.abs(dr[2] * Math.cos(a)) / 2 + Math.abs(dr[3] * Math.sin(a)) / 2;
    const gr = og.createLinearGradient(cx - Math.cos(a) * L, cy + Math.sin(a) * L, cx + Math.cos(a) * L, cy - Math.sin(a) * L); gr.addColorStop(0, e.c1 || '#000'); gr.addColorStop(1, e.c2 || '#fff'); og.fillStyle = gr; og.fillRect(0, 0, tw, th); }, e); }
  if (on('patOverlay')) { const e = st.patOverlay, tile = patternResolver(e.patId); if (tile) overlayWith((og) => { const p = og.createPattern(tile, 'repeat'); const ps = (e.scale ?? 100) / 100 * sc;
    /* placement: offset (document px), then rotation; flip: the layer is the mirror of the other side's, so the whole placement is mirrored across the page */
    const M = new DOMMatrix().translate(dr[0] + (e.ox || 0) * sc, dr[1] + (e.oy || 0) * sc).rotate(e.angle || 0).scale(ps); p.setTransform(e.flip ? new DOMMatrix().translate(2 * dr[0] + dr[2], 0).scale(-1, 1).multiply(M) : M); og.fillStyle = p; const q = og.imageSmoothingQuality; if (xf && xf[3]) og.imageSmoothingQuality = 'high'; og.fillRect(0, 0, tw, th); og.imageSmoothingQuality = q; }, e); }
  const inverse = (k) => { const t = tmp(key + k, tw, th), tg = t.getContext('2d'); tg.fillStyle = '#000'; tg.fillRect(0, 0, tw, th); tg.globalCompositeOperation = 'destination-out'; tg.drawImage(shape, 0, 0); tg.globalCompositeOperation = 'source-over'; return t; };
  const blurInto = (k, srcC, r, dx = 0, dy = 0) => { const t = tmp(key + k, tw, th), tg = t.getContext('2d'); tg.filter = `blur(${Math.max(0.5, r)}px)`; tg.drawImage(srcC, dx, dy); tg.filter = 'none'; return t; };
  const inner = (t, e, def) => { const tg = t.getContext('2d'); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(shape, 0, 0); colorize(t, e.color || def.color); cg.save(); cg.globalAlpha = e.opacity ?? def.opacity; cg.globalCompositeOperation = e.blend || def.blend; cg.drawImage(t, 0, 0); cg.restore(); };
  if (on('innerShadow')) { const e = st.innerShadow, [dx, dy] = offsetOf({ angle: e.angle, dist: e.dist ?? 6 }, sc); inner(blurInto('is', inverse('iv'), (e.size ?? 8) * sc / 2, dx, dy), e, { color: '#000', opacity: 0.6, blend: 'multiply' }); }
  if (on('innerGlow')) { const e = st.innerGlow; inner(blurInto('ig', inverse('iv'), (e.size ?? 12) * sc / 2), e, { color: '#fff3b0', opacity: 0.7, blend: 'screen' }); }
  if (on('bevel')) { const e = st.bevel, sz = Math.max(1, (e.size ?? 10) * sc), dep = (e.depth ?? 100) / 100, a = (e.angle ?? 120) * Math.PI / 180, lx = Math.cos(a), ly = -Math.sin(a), d = Math.max(1, sz * 0.5);
    const B = blurInto('bb', shape, Math.max(0.5, sz / 2 * ((e.soften ?? 0) / 100 + 0.6)));
    const part = (k, sgn) => { const t = tmp(key + k, tw, th), tg = t.getContext('2d'); tg.drawImage(B, 0, 0); tg.globalCompositeOperation = 'destination-out'; tg.drawImage(B, -sgn * lx * d, -sgn * ly * d); tg.globalCompositeOperation = 'source-over'; return t; };
    inner(part('bh', 1), { color: e.hiColor || '#ffffff', opacity: Math.min(1, (e.hiOpacity ?? 0.75) * dep * 1.6), blend: 'screen' }, {});
    inner(part('bs', -1), { color: e.shColor || '#000000', opacity: Math.min(1, (e.shOpacity ?? 0.75) * dep * 1.6), blend: 'multiply' }, {}); }
  // keep the layer's own alpha (overlays never grow the shape)
  cg.globalCompositeOperation = 'destination-in'; cg.drawImage(shape, 0, 0); cg.globalCompositeOperation = 'source-over';
  if (on('stroke')) { const e = st.stroke, r = (e.size ?? 6) * sc, pos = e.pos || 'out', ring = tmp(key + 'r', tw, th), rg = ring.getContext('2d');
    if (pos === 'out') { stampDilate(ring, shape, r, tw, th); rg.globalCompositeOperation = 'destination-out'; rg.drawImage(shape, 0, 0); }
    else if (pos === 'in') { const er = tmp(key + 'e', tw, th); stampErode(er, shape, r); rg.drawImage(shape, 0, 0); rg.globalCompositeOperation = 'destination-out'; rg.drawImage(er, 0, 0); }
    else { const er = tmp(key + 'e', tw, th); stampErode(er, shape, r / 2); stampDilate(ring, shape, r / 2, tw, th); rg.globalCompositeOperation = 'destination-out'; rg.drawImage(er, 0, 0); }
    rg.globalCompositeOperation = 'source-over'; colorize(ring, e.color || '#000'); cg.save(); cg.globalAlpha = e.opacity ?? 1; cg.globalCompositeOperation = pos === 'out' ? 'destination-over' : 'source-over'; cg.drawImage(ring, 0, 0); cg.restore(); }
  /* canvases of dropped entries that were not reused are released at once */
  for (const c of spare) c.width = c.height = 0;
  if (E) { E.c = C; if (keep) { rec.list.unshift(E); styBudget(E); } styDraw(g, E); } else g.drawImage(C, 0, 0);
}
// a pixel layer's content with its mask applied, at full size, in a shared scratch canvas (nothing is kept on the layer).
// key is drawStyled's key, so nested and clipped layers never share it; the result is used at once by the caller
function maskedSrc(src, mask, key) {
  const c = tmp('m' + key, src.width, src.height), g = c.getContext('2d');
  g.drawImage(src, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-over'; return c;
}
// adjustment layers read pixels of the stack below them: a dedicated canvas that is allowed to live on the CPU
// (a canvas of another size under the same key is left from an earlier compose, so it is released when it is replaced)
const rfCache = {}; function rfCanvas(k, w, h) { let c = rfCache[k]; if (!c || c.width !== w || c.height !== h) { if (c) release(c); c = canvas(w, h, 'tmp'); rfCache[k] = c; } const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); return c; }
// frees every scratch canvas of tmp() and rfCanvas() (they are made again on the next compose). Only between operations, never during a compose
export function releaseScratch() { if (tmpDepth > 0) return; for (const e of tmpCache.values()) release(e.c); tmpCache.clear(); tmpHanded = false; for (const k of Object.keys(rfCache)) { release(rfCache[k]); delete rfCache[k]; } }
// frees the scratch canvases of one size (the enlarged export size: they would not be used again by the view); tmp keys end in '|' + w + 'x' + h
function releaseScratchOfSize(w, h) { if (tmpDepth > 0) return; const sfx = '|' + w + 'x' + h; for (const [key, e] of [...tmpCache]) if (key.endsWith(sfx)) { tmpCache.delete(key); release(e.c); } for (const key of Object.keys(rfCache)) if (rfCache[key].width === w && rfCache[key].height === h) { release(rfCache[key]); delete rfCache[key]; } }
export function scratchStats() { const st = (cs) => { let count = 0, bytes = 0; for (const c of cs) if (c.width > 0) { count++; bytes += c.width * c.height * 4; } return { count, bytes }; }; return { tmp: st([...tmpCache.values()].map(e => e.c)), rf: st(Object.values(rfCache)) }; }
function applyAdjLayer(ctx, acc, ly, xf, W, H, tw, th, depth) {
  const a = ly.adj || {}, f = adjFilter(a.type, a.v || {}); let t;
  if (f) { t = tmp('adj' + depth, tw, th); const tg = t.getContext('2d'); tg.filter = f; tg.drawImage(acc, 0, 0); tg.filter = 'none'; }
  else { t = rfCanvas('adj' + depth, tw, th); const tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(acc, 0, 0); const id = tg.getImageData(0, 0, tw, th); adjPixels(a.type, a.v || {}, id.data); tg.putImageData(id, 0, 0); }
  if (ly.mask && ly.maskOn) { const tg = t.getContext('2d'); tg.globalCompositeOperation = 'destination-in'; drawLayerImage(tg, ly, ly.mask, xf, W, H); tg.globalCompositeOperation = 'source-over'; }
  ctx.save(); ctx.globalAlpha = ly.opacity; ctx.globalCompositeOperation = 'source-atop'; ctx.drawImage(t, 0, 0); ctx.restore();
}
/* wear (wear.js): the face's wear mask while a face is composed; the bottom top-level layer (the base) and layers marked noWear keep all their paint */
let WEAR = null;
const wears = (ly) => !!WEAR && ly !== WEAR.base && !ly.noWear && !isAdj(ly) && !engraved(ly);   /* paint wears off, a groove stays */
function wearIn(g, xf, W, H) { g.save(); g.globalCompositeOperation = 'destination-in'; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; if (xf) g.drawImage(WEAR.m, xf[1], xf[2], W * xf[0], H * xf[0]); else g.drawImage(WEAR.m, 0, 0, W, H); g.restore(); }
function composeNodes(ctx, acc, L, nodes, W, H, xf, live, tw, th, depth) {
  let bare = null;   /* the engraved base of a clipping group while it is drawn without its shade */
  // draws one node (pixel layer with style + mask, or a whole group) onto g at the caller's alpha / blend
  const render = (g, ly, key) => {
    if (isGroup(ly)) { const sub = tmp('grp' + (depth + 1) + key, tw, th); composeNodes(sub.getContext('2d'), sub, L, childrenOf(L, ly.id), W, H, xf, live, tw, th, depth + 1);
      if (ly.mask && ly.maskOn) { const sg = sub.getContext('2d'); sg.globalCompositeOperation = 'destination-in'; drawLayerImage(sg, ly, ly.mask, xf, W, H); sg.globalCompositeOperation = 'source-over'; }
      g.drawImage(sub, 0, 0); return; }
    const isLive = !!live && live.layer === ly; if (ly.empty && !(isLive && live.canvas)) return;
    const src = isLive ? live.canvas || ly.canvas : ly.canvas, mo = isLive ? live.mask || null : null, mask = mo || ly.mask;
    /* engraved (engrave.js): the layer's colour (or nothing: the surface below shows) with the groove's shade on it. While the layer itself is being painted its plain pixels show */
    const cv = !isLive && engraved(ly) ? carveOf(ly) : null;
    if (cv) { const own = ly.engrave.fill !== 'none', put = (t, at) => { const tg = t.getContext('2d'); if (own) { drawLayerImage(tg, ly, src, at, W, H); if (mask && ly.maskOn) { tg.globalCompositeOperation = 'destination-in'; drawLayerImage(tg, ly, mask, at, W, H); tg.globalCompositeOperation = 'source-over'; } } if (ly !== bare) drawCarve(tg, cv, cv.shade, at); return t; };
      if (hasStyle(ly)) drawStyled(g, ly, () => put(tmp('cs' + key, src.width, src.height), null), xf, W, H, tw, th, key, ly === bare ? null : cv.shade); else g.drawImage(put(tmp('cv' + key, tw, th), xf), 0, 0); return; }
    if (!(mask && ly.maskOn)) { drawStyled(g, ly, src, xf, W, H, tw, th, key); return; }
    /* screen compose (the view and the eyedropper pass [scale, ox, oy]) of an unstyled layer: the layer and its mask are scaled into a
       target-size scratch, like group masks. Every flatten passes a 4th entry, so exports and 3D maps keep the full-size path and its exact pixels */
    if (xf && xf.length < 4 && !hasStyle(ly)) { const t = tmp('ms' + key, tw, th), tg = t.getContext('2d'); drawLayerImage(tg, ly, src, xf, W, H); tg.globalCompositeOperation = 'destination-in'; drawLayerImage(tg, ly, mask, xf, W, H); tg.globalCompositeOperation = 'source-over'; g.drawImage(t, 0, 0); return; }
    drawStyled(g, ly, () => maskedSrc(src, mask, key), xf, W, H, tw, th, key, src === ly.canvas && !mo ? mask : null);
  };
  let i = 0;
  while (i < nodes.length) {
    const base = nodes[i]; let j = i + 1; while (j < nodes.length && nodes[j].clip && !isAdj(nodes[j])) j++;
    if (!base.visible) { i = j; continue; }
    if (base.empty && isPixel(base) && !(live && live.layer === base && live.canvas)) { i = j; continue; }   /* an empty layer and everything clipped to it draw nothing */
    if (isAdj(base)) { applyAdjLayer(ctx, acc, base, xf, W, H, tw, th, depth); i = j; continue; }
    const worn = depth === 0 && wears(base);
    if (j === i + 1 && worn) { const t = tmp('wr0', tw, th), tg = t.getContext('2d'); render(tg, base, 'a' + depth); wearIn(tg, xf, W, H); ctx.save(); ctx.globalAlpha = base.opacity; ctx.globalCompositeOperation = base.blend; ctx.drawImage(t, 0, 0); ctx.restore(); }
    else if (j === i + 1) { ctx.save(); ctx.globalAlpha = base.opacity; ctx.globalCompositeOperation = base.blend; render(ctx, base, 'a' + depth); ctx.restore(); }
    else { // clipping group: clipped layers only show where the base layer has pixels
      /* an engraved base: what is clipped to it lies in the groove, so the groove's shade comes last. One that shows the surface below has no
         picture of its own: its painted pixels are the shape and the clipped layers fill it */
      const cv = engraved(base) && !(live && live.layer === base) ? carveOf(base) : null, open = !!cv && base.engrave.fill === 'none';
      const grp = tmp('clip' + depth, tw, th), gg = grp.getContext('2d'); bare = cv ? base : null; render(gg, base, 'b' + depth); bare = null; let shp = grp;
      if (open) { shp = tmp('shp' + depth, tw, th); const sg = shp.getContext('2d'); drawLayerImage(sg, base, base.canvas, xf, W, H); if (base.mask && base.maskOn) { sg.globalCompositeOperation = 'destination-in'; drawLayerImage(sg, base, base.mask, xf, W, H); sg.globalCompositeOperation = 'source-over'; } }
      for (let k = i + 1; k < j; k++) { const ly = nodes[k]; if (!ly.visible) continue;
        const one = tmp('one' + depth, tw, th), og = one.getContext('2d'); render(og, ly, 'c' + depth);
        og.globalCompositeOperation = 'destination-in'; og.drawImage(shp, 0, 0);
        gg.save(); gg.globalAlpha = ly.opacity; gg.globalCompositeOperation = ly.blend === 'source-over' && !open ? 'source-atop' : ly.blend; gg.drawImage(one, 0, 0); gg.restore(); }
      if (cv) drawCarve(gg, cv, cv.shade, xf);
      if (worn) wearIn(gg, xf, W, H); ctx.save(); ctx.globalAlpha = base.opacity; ctx.globalCompositeOperation = base.blend; ctx.drawImage(grp, 0, 0); ctx.restore();
    }
    i = j;
  }
}
// Draws a face (or any {layers}) onto g. Layers form a tree through `parent`; everything is composed in an accumulator
// so adjustment layers can work on what is below them.
// The start of a top-level compose (also every flatten) is the safe point of the tmp() budget; tmpDepth marks a compose in progress
export function composeFace(g, face, W, H, xf, live, tw, th) {
  if (!tmpDepth) tmpTrim(); tmpDepth++; try { composeFaceBody(g, face, W, H, xf, live, tw, th); } finally { tmpDepth--; }
}
function composeFaceBody(g, face, W, H, xf, live, tw, th) {
  const prevWear = WEAR; WEAR = face.wearMask ? { m: face.wearMask, base: childrenOf(face.layers, null)[0] } : null;
  try { composeFaceInner(g, face, W, H, xf, live, tw, th); } finally { WEAR = prevWear; } }
function composeFaceInner(g, face, W, H, xf, live, tw, th) {
  const L = face.layers, simple = !WEAR && !(live && live.mask) && L.every(l => isPixel(l) && l.parent == null && !(l.mask && l.maskOn) && !engraved(l));
  if (simple && !L.some(l => l.clip)) { // fast path: plain stack straight onto g
    for (const ly of L) { const isLive = !!live && live.layer === ly; if (!ly.visible || (ly.empty && !isLive)) continue; g.save(); g.globalAlpha = ly.opacity; g.globalCompositeOperation = ly.blend; drawStyled(g, ly, isLive ? live.canvas : ly.canvas, xf, W, H, tw, th, 'f'); g.restore(); }
    return; }
  const acc = tmp('acc0', tw, th); composeNodes(acc.getContext('2d'), acc, L, childrenOf(L, null), W, H, xf, live, tw, th, 0); g.drawImage(acc, 0, 0);
}
// full resolution colour of one face (opaque; transparent pixels get `under`)
// only an enlargement (k > 1: a hafif document written at full size) scales with high-quality smoothing; the reduced 3D maps
// (k < 1, rebuilt on every 3D refresh) keep the fast default, as before. An enlarged export frees its full-size scratch canvases
// out (optional): the canvas to draw into instead of a new one; it is given the size w x h, cleared and set back to the default state
function freshOut(c, w, h) { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d');
  if (g.reset) g.reset(); else { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.shadowColor = 'transparent'; g.shadowBlur = 0; g.filter = 'none'; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'low'; g.clearRect(0, 0, w, h); } return c; }
/* ---------- top pages (🧵 Dikiş: soft join on the folded faces) ----------
   The model's top and bottom faces have no texture of their own: they read the side pages folded over the edge (fold.js), the +x half
   from L, the -x half from R, so the two halves met on the centre line with a hard step wherever the faces differ. A "top page" is the
   page the folded faces read instead: the side page blended towards the other side page (mirrored) by the fold depth, 0 at the
   silhouette's edge (the face's outer edge keeps its own side) up to one half at the centre line (both halves agree there).
   The side faces keep the plain side pages, so the side view never changes. The 3D preview does the same blend exactly in its
   shader (kSeam); the Roblox atlas and the Blender export carry the top pages as their own maps. */
export const seamOn = (doc) => !!doc && !doc.meta.custom && !!doc.seam && doc.seam.on !== false && !!doc.seamLines && doc.seamLines.length > 0;
const TOPW = new WeakMap();
/* chamfer distance (3-4 weights / 3) to the pixels where seed is 1 */
function chamfer(seed, w, h) { const D = new Float32Array(w * h); for (let i = 0; i < D.length; i++) D[i] = seed[i] ? 0 : 1e9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let d = D[i]; if (x > 0 && D[i - 1] + 3 < d) d = D[i - 1] + 3; if (y > 0) { if (D[i - w] + 3 < d) d = D[i - w] + 3; if (x > 0 && D[i - w - 1] + 4 < d) d = D[i - w - 1] + 4; if (x < w - 1 && D[i - w + 1] + 4 < d) d = D[i - w + 1] + 4; } D[i] = d; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let d = D[i]; if (x < w - 1 && D[i + 1] + 3 < d) d = D[i + 1] + 3; if (y < h - 1) { if (D[i + w] + 3 < d) d = D[i + w] + 3; if (x < w - 1 && D[i + w + 1] + 4 < d) d = D[i + w + 1] + 4; if (x > 0 && D[i + w - 1] + 4 < d) d = D[i + w - 1] + 4; } D[i] = d; }
  return D; }
/* the weight of the other page on page L at w x h, as the alpha of a canvas: 0.5 * dEdge / (dEdge + dSeam) (page R: mirrored) */
export function topWeight(doc, w, h) { const key = `${w}x${h}:${doc.seamLines.length}`, e = TOPW.get(doc); if (e && e.key === key) return e.c;
  const t = canvas(w, h, 'tmp'), tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(doc.tpl.L.mask, 0, 0, w, h); const md = tg.getImageData(0, 0, w, h).data;
  tg.clearRect(0, 0, w, h); tg.strokeStyle = '#fff'; tg.lineWidth = 1.5; tg.lineCap = 'round'; tg.beginPath(); for (const [u0, v0, u1, v1] of doc.seamLines) { tg.moveTo(u0 * w, v0 * h); tg.lineTo(u1 * w, v1 * h); } tg.stroke();
  const sd = tg.getImageData(0, 0, w, h).data; release(t); const out = new Uint8Array(w * h), lines = new Uint8Array(w * h); for (let i = 0; i < out.length; i++) { out[i] = md[i * 4 + 3] < 128 ? 1 : 0; lines[i] = sd[i * 4 + 3] > 64 ? 1 : 0; }
  const dE = chamfer(out, w, h), dS = chamfer(lines, w, h), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), id = g.createImageData(w, h), a = id.data;
  for (let i = 0; i < out.length; i++) { const de = dE[i], ds = dS[i]; a[i * 4 + 3] = out[i] ? 0 : Math.round(255 * 0.5 * de / Math.max(1, de + ds)); }
  g.putImageData(id, 0, 0); TOPW.set(doc, { key, c }); return c; }
const drawMirrored = (g, src, w) => { g.save(); g.translate(w, 0); g.scale(-1, 1); g.drawImage(src, 0, 0); g.restore(); };
/* the top page of side s from that side's map (own) and the other side's map of the same kind and size: a new canvas */
export function topPage(doc, s, own, other, normals = false) { const w = own.width, h = own.height, c = canvas(w, h, 'export'), g = c.getContext('2d'); g.drawImage(own, 0, 0); if (!seamOn(doc)) return c;
  const wt = topWeight(doc, w, h), m = canvas(w, h, 'tmp'), mg = m.getContext('2d'); drawMirrored(mg, other, w); if (normals) mirrorNormals(m); mg.globalCompositeOperation = 'destination-in'; if (s === 'L') mg.drawImage(wt, 0, 0); else drawMirrored(mg, wt, w);
  g.drawImage(m, 0, 0); release(m); return c; }
export function flattenFace(doc, s, under = '#5b606a', k = 1, live = null, out = null) {
  const w = Math.max(1, Math.round(doc.W * k)), h = Math.max(1, Math.round(doc.H * k)), c = out ? freshOut(out, w, h) : canvas(w, h, 'export'), g = c.getContext('2d'); g.fillStyle = under; g.fillRect(0, 0, w, h);
  composeFace(g, doc.faces[s], doc.W, doc.H, k === 1 ? null : [k, 0, 0, k > 1 && !live], live, w, h);
  if (k > 1) releaseScratchOfSize(w, h);
  return c;
}
// transparent composite of one face; k > 1 composes layer by layer at the enlarged size (hafif image export) and frees its scratch canvases like flattenFace
export function flattenFaceAlpha(doc, s, k = 1) {
  const w = Math.max(1, Math.round(doc.W * k)), h = Math.max(1, Math.round(doc.H * k)), c = canvas(w, h, 'export'); composeFace(c.getContext('2d'), doc.faces[s], doc.W, doc.H, k === 1 ? null : [k, 0, 0, k > 1], null, w, h);
  if (k > 1) releaseScratchOfSize(w, h);
  return c;
}

// material maps: each visible layer paints its material where it has pixels (alpha x opacity), bottom to top.
// 'eng' is the normal map of the engraved layers (engrave.js; faceEngraved says whether there are any)
// materialMap builds one of them (kind 'mtl', 'hei', 'emi' or 'eng'), into out when given, so an export holds one map at a time
const MAP_BASE = { mtl: 'rgb(0,140,51)', hei: 'rgb(128,128,128)', emi: '#000', eng: 'rgb(128,128,255)' };
export function materialMaps(doc, s, k = 1) { return { mtl: materialMap(doc, s, k, 'mtl'), hei: materialMap(doc, s, k, 'hei'), emi: materialMap(doc, s, k, 'emi') }; }
export function materialMap(doc, s, k, kind, out = null) {
  if (!MAP_BASE[kind]) throw new Error('materialMap: ' + kind);
  const W = Math.max(1, Math.round(doc.W * k)), H = Math.max(1, Math.round(doc.H * k)), face = doc.faces[s];
  const map = out ? freshOut(out, W, H) : canvas(W, H, 'export'), mg = map.getContext('2d'); mg.fillStyle = MAP_BASE[kind]; mg.fillRect(0, 0, W, H);
  const t = canvas(W, H, 'tmp'), tg = t.getContext('2d'); if (k > 1) tg.imageSmoothingQuality = 'high';
  // every visible pixel layer in stacking order, with its group opacities and masks; clipped layers keep their base
  // (base false = the base layer is hidden: like composeNodes, the layers clipped to it are not drawn either)
  /* worn top-level layers (wear.js) give up their material where the paint wore off, so the metal below shows in these maps too */
  const wm = face.wearMask, wbase = childrenOf(face.layers, null)[0];
  const flat = []; const walk = (pid, op, masks) => { let base = null; for (const ly of childrenOf(face.layers, pid)) { if (!ly.visible) { if (!ly.clip) base = false; continue; }
    if (ly.clip && base === false) continue;
    if (ly.bake) continue;   /* the Bake group (bake.js) only shades the colour map; it has no material of its own */
    if (isPixel(ly) && ly.empty) { if (!ly.clip) base = false; continue; }
    let m2 = ly.mask && ly.maskOn ? [...masks, ly.mask] : masks; if (wm && pid == null && ly !== wbase && !ly.noWear && !isAdj(ly) && !ly.clip && !engraved(ly)) m2 = [...m2, wm];
    if (isGroup(ly)) { walk(ly.id, op * ly.opacity, m2); base = null; continue; } if (isAdj(ly)) continue;
    if (ly.clip && base) flat.push({ ly, op: op * ly.opacity, masks: m2, base }); else { flat.push({ ly, op: op * ly.opacity, masks: m2, base: null }); base = { ly, masks: m2 }; } } };
  walk(null, 1, []);
  if (kind === 'eng') { const kx = W / doc.W, done = []; for (const e of flat) { const cv = engraved(e.ly) && carveOf(e.ly); if (!cv) continue;
      /* the layer's own mask is already in its shape; the walls are cut off (not bent) by group masks and a clipping base. Wear does not reach them */
      tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, W, H); drawCarve(tg, cv, cv.normal, [W / doc.W, 0, 0]); tg.globalCompositeOperation = 'destination-in'; for (const mk of e.masks) if (mk !== wm && mk !== e.ly.mask) tg.drawImage(mk, 0, 0, W, H);
      if (e.base) { tg.drawImage(e.base.ly.canvas, 0, 0, W, H); for (const mk of e.base.masks) if (mk !== wm) tg.drawImage(mk, 0, 0, W, H); } tg.globalCompositeOperation = 'source-over'; 
      /* where it meets an engraving below, the slopes of the two are added (only that area is read back) */
      const r = [Math.max(0, Math.floor(cv.x * kx)), Math.max(0, Math.floor(cv.y * kx)), Math.min(W, Math.ceil((cv.x + cv.w) * kx)), Math.min(H, Math.ceil((cv.y + cv.h) * kx))]; let m = null;
      for (const q of done) { const c = [Math.max(r[0], q[0]), Math.max(r[1], q[1]), Math.min(r[2], q[2]), Math.min(r[3], q[3])]; if (c[0] < c[2] && c[1] < c[3]) m = m ? [Math.min(m[0], c[0]), Math.min(m[1], c[1]), Math.max(m[2], c[2]), Math.max(m[3], c[3])] : c; } done.push(r);
      const id = m && mg.getImageData(m[0], m[1], m[2] - m[0], m[3] - m[1]); if (id) addNormals(id.data, tg.getImageData(m[0], m[1], m[2] - m[0], m[3] - m[1]).data, e.op);
      mg.save(); mg.globalAlpha = e.op; mg.drawImage(t, 0, 0); mg.restore(); if (id) mg.putImageData(id, m[0], m[1]); }
    release(t); return map; }
  const content = (e) => { tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, W, H); tg.drawImage(e.ly.canvas, 0, 0, W, H); tg.globalCompositeOperation = 'destination-in';
    for (const mk of e.masks) tg.drawImage(mk, 0, 0, W, H); if (e.base) { tg.drawImage(e.base.ly.canvas, 0, 0, W, H); for (const mk of e.base.masks) tg.drawImage(mk, 0, 0, W, H); } tg.globalCompositeOperation = 'source-over'; };
  // the layer's coverage is rendered per layer (into t); mtl and hei get a tinted copy of it (in u), the glow map t itself
  const u = kind === 'emi' ? null : canvas(W, H, 'tmp'), ug = u && u.getContext('2d');
  for (const e of flat) {
    /* an engraved layer cuts instead of raising or lowering the grey map; without a colour of its own the material below stays */
    if (engraved(e.ly) && (kind === 'hei' || e.ly.engrave.fill === 'none')) continue;
    const m0 = e.ly.material, m = m0 && m0.metal != null ? m0 : MATERIALS.paint; content(e);
    const paintSolid = (g2, col) => { ug.globalCompositeOperation = 'copy'; ug.drawImage(t, 0, 0); ug.globalCompositeOperation = 'source-in'; ug.fillStyle = col; ug.fillRect(0, 0, W, H); ug.globalCompositeOperation = 'source-over'; g2.save(); g2.globalAlpha = e.op; g2.drawImage(u, 0, 0); g2.restore(); };
    if (kind === 'mtl') paintSolid(mg, `rgb(${Math.round(m.metal * 255)},${Math.round(m.rough * 255)},${Math.round(m.coat * 255)})`);
    else if (kind === 'hei') { const hv = Math.round(128 + clamp(m.height, -1, 1) * 100); paintSolid(mg, `rgb(${hv},${hv},${hv})`); }
    else { mg.save(); if (m.glow > 0) { mg.globalAlpha = e.op * m.glow; } else { mg.globalAlpha = e.op; mg.globalCompositeOperation = 'destination-out'; } mg.drawImage(t, 0, 0); mg.restore(); }
  }
  release(t, u);
  return map;
}

// ---------- project file (.kskin = gzip JSON with PNG layers) ----------
// counters for the tests: PNG images encoded by serialize and decoded by deserialize
export const ioStats = { pngEncodes: 0, pngDecodes: 0 };
/* default layer names older versions wrote in title case (0.4 and before): a project from then shows them with today's name, so they translate.
   A name the user typed (ownName) is never changed */
const LEGACY_NAMES = { 'Arka Plan': 'Arka plan', 'Ton / Doygunluk': 'Ton / doygunluk', 'Parlaklık / Kontrast': 'Parlaklık / kontrast', 'Renk Dengesi': 'Renk dengesi', 'Renk Tonu': 'Renk tonu', 'Siyah Beyaz': 'Siyah beyaz' };
// doc._io: saves that are reading the layers right now (a background tab is not packed meanwhile)
export async function serialize(doc, extra = {}) { doc._io = (doc._io || 0) + 1; try { return await serializeDoc(doc, extra); } finally { doc._io--; } }
async function serializeDoc(doc, extra) {
  const faces = {};
  for (const s of ['L', 'R']) { const f = doc.faces[s]; const layers = [];
    // a copy of the stack: every layer now awaits (base64), and an edit that splices f.layers meanwhile must not skip or repeat a layer
    for (const ly of [...f.layers]) {
      // unchanged layers reuse their last PNG, kept as a Blob (saves and autosaves only encode what changed)
      // rev / width are taken before encoding: a stroke made while an autosave is encoding must not be marked as saved
      let pb = ly._pngBlob, mb = ly._maskBlob;
      if (ly._pngRev !== ly.rev || ly._pngW !== ly.cw) { const rev = ly.rev, cw = ly.cw; pb = isPixel(ly) && !ly.empty ? await canvasToPngBlob(ly.canvas) : null; if (pb) ioStats.pngEncodes++;
        mb = ly.mask ? await canvasToPngBlob(ly.mask) : null; if (mb) ioStats.pngEncodes++; ly._pngBlob = pb; ly._maskBlob = mb; ly._pngRev = rev; ly._pngW = cw; }
      // the base64 text exists only while this JSON is built; both Blobs were taken together above, so a cache change during
      // the conversion (another save, or the layer leaving the document) cannot mix two versions or drop the mask
      const png = pb ? await blobToB64(pb) : null, mask = mb ? await blobToB64(mb) : null;
      layers.push({ id: ly.id, parent: ly.parent, kind: ly.kind || 'pixel', collapsed: ly.collapsed, name: ly.name, ownName: ly.ownName || undefined, visible: ly.visible, opacity: ly.opacity, blend: ly.blend, locked: ly.locked, lockAlpha: ly.lockAlpha, clip: ly.clip, material: ly.material, style: ly.style, text: ly.text, adj: ly.adj, mask, maskOn: ly.maskOn, noWear: ly.noWear || undefined, matBrush: ly.matBrush || undefined, bake: ly.bake || undefined, engrave: ly.engrave || undefined, png }); }
    faces[s] = { active: f.active, layers }; }
  return JSON.stringify({ app: 'kontra-skin-studio', version: 1, gun: doc.meta.id, meta: doc.meta.custom ? doc.meta : undefined, res: doc.res, W: doc.W, H: doc.H, wear: doc.wear || undefined, seam: doc.seam && (!doc.seam.on || doc.seam.w !== 16) ? doc.seam : undefined, faces, ...extra });
}
const num = (v) => typeof v === 'number' && Number.isFinite(v);
export const scaleText = (t, k) => t && k !== 1 ? { ...t, x: t.x * k, y: t.y * k, size: t.size * k, path: t.path ? t.path.map(([x, y]) => [x * k, y * k]) : t.path, ...(num(t.spacing) ? { spacing: t.spacing * k } : {}), ...(num(t.offset) ? { offset: t.offset * k } : {}), ...(num(t.rise) ? { rise: t.rise * k } : {}) } : t;
// layer style values in pixels follow the resolution: size (blur / stroke / bevel width) and dist (shadow offset) of every
// effect, and the pattern overlay's scale (a percentage of the tile's pixel size); spread, soften, depth, angle, opacity are ratios
// a missing value is drawn with drawStyled's default (the ?? values there), so that default is written out and scaled too
const SDEF = { shadow: 10, glow: 20, innerShadow: 8, innerGlow: 12, bevel: 10, stroke: 6 };
export const scaleStyle = (st, k) => { if (!st || k === 1) return st; const out = {};
  for (const [n, e] of Object.entries(st)) { if (!e || typeof e !== 'object') { out[n] = e; continue; } const c = { ...e };
    if (!num(c.size) && SDEF[n] != null) c.size = SDEF[n]; if (n === 'innerShadow' && !num(c.dist)) c.dist = 6; if (n === 'patOverlay' && !num(c.scale)) c.scale = 100;
    if (num(c.size)) c.size = c.size > 0 ? Math.max(0.5, c.size * k) : 0; if (num(c.dist)) c.dist = Math.max(0, c.dist * k); if (n === 'patOverlay' && num(c.scale)) c.scale = Math.max(0, c.scale * k); if (num(c.ox)) c.ox *= k; if (num(c.oy)) c.oy *= k; out[n] = c; }
  return out; };
export async function deserialize(json, meta, gunDir) {
  const o = JSON.parse(json); if (o.app !== 'kontra-skin-studio') throw new Error('Bu bir Iris projesi değil.');
  if (o.gun === 'custom' && o.meta) meta = o.meta; const doc = new Doc(meta, gunDir); await doc.loadTemplates();
  // a project saved at another resolution (normal <-> hafif mode) is resampled to this document's size
  const srcW = o.W || meta.W, k = doc.W / srcW; o._scale = k;
  const put = (g, img) => { g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, doc.W, doc.H); };
  // each PNG is decoded straight from its bytes into an ImageBitmap (closed once drawn); an <img> decode is the fallback
  const decode = async (bytes) => { ioStats.pngDecodes++; if (typeof createImageBitmap === 'function') { try { return await createImageBitmap(new Blob([bytes], { type: 'image/png' })); } catch (e) { /* decoded below like before */ } } return imageFromBytes(bytes); };
  const done = (img) => { if (img && typeof img.close === 'function') img.close(); };
  for (const s of ['L', 'R']) { const f = doc.faces[s], src = o.faces[s]; f.layers = [];
    const idMap = new Map();
    for (const l of src.layers) { const ly = new Layer(l.ownName ? l.name : (LEGACY_NAMES[l.name] || l.name), doc.W, doc.H, l.kind || 'pixel'); Object.assign(ly, { visible: l.visible, opacity: l.opacity, blend: l.blend, locked: l.locked, lockAlpha: l.lockAlpha, clip: l.clip, material: l.material || { type: 'paint', ...MATERIALS.paint }, style: scaleStyle(l.style, k) || {}, text: scaleText(l.text, k) || null, adj: l.adj || null, collapsed: !!l.collapsed, maskOn: l.maskOn !== false, ownName: !!l.ownName, noWear: !!l.noWear, matBrush: l.matBrush || undefined, bake: l.bake || undefined, engrave: readEngrave(l.engrave, k) });
      if (l.id != null) idMap.set(l.id, ly.id); ly._oldParent = l.parent ?? null;
      // each base64 string is dropped as soon as it is turned into bytes, so the parsed file shrinks layer by layer
      if (l.png) { const bytes = b64ToBytes(l.png); l.png = null; const img = await decode(bytes); put(ly.ctx, img); done(img); }
      if (l.mask) { const bytes = b64ToBytes(l.mask); l.mask = null; const img = await decode(bytes); ly.addMask(false); put(ly.mask.getContext('2d'), img); done(img); ly.maskOn = l.maskOn !== false; }
      f.layers.push(ly); }
    for (const ly of f.layers) { ly.parent = ly._oldParent != null ? (idMap.get(ly._oldParent) ?? null) : null; delete ly._oldParent; }
    f.active = Math.min(src.active, f.layers.length - 1); }
  doc.wear = typeof o.wear === 'number' && o.wear > 0 ? Math.min(1, o.wear) : 0;
  if (o.seam && typeof o.seam === 'object') doc.seam = { on: o.seam.on !== false, w: num(o.seam.w) && o.seam.w > 0 ? o.seam.w : 16 };
  return { doc, extra: o };
}
export function bytesToB64(buf) { const u = new Uint8Array(buf); let s = ''; const CH = 0x8000; for (let i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH)); return btoa(s); }
export function b64ToBytes(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
export { cloneCanvas };
