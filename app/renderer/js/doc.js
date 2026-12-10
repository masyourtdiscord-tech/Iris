// Document model: a skin has two faces (L = left, R = right), each with its own layer stack and selection.
// Every layer carries a material, so the exporter can write the colour, metal/roughness/coat, height and glow maps
// the Kontra Blender kits read (skin_SOL.png, mtl_SOL.png, yukseklik_SOL.png, isima_SOL.png and the SAG versions).
import { canvas, cloneCanvas, loadImage, fileUrl, imageFromBytes, canvasToPngBytes, clamp } from './util.js';
import { adjFilter, adjPixels } from './adjcore.js';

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
export class Layer {
  constructor(name, w, h, kind = 'pixel') {
    this.id = ++UID; this.name = name; this.kind = kind; this.parent = null; this.collapsed = false;
    this.canvas = kind === 'pixel' ? canvas(w, h) : canvas(1, 1); this.ctx = this.canvas.getContext('2d'); this.w = w; this.h = h;
    this.visible = true; this.opacity = 1; this.blend = 'source-over'; this.locked = false; this.lockAlpha = false; this.clip = false;
    this.material = { type: 'paint', ...MATERIALS.paint }; this.style = {}; this.text = null; this.rev = 0; this.mask = null; this.maskOn = true; this.adj = null;
  }
  touch() { this.rev++; }
  addMask(fill = true, from = null) { const m = canvas(this.w, this.h), g = m.getContext('2d'); if (from) g.drawImage(from, 0, 0); else if (fill) { g.fillStyle = '#fff'; g.fillRect(0, 0, this.w, this.h); } this.mask = m; this.maskOn = true; this.touch(); return m; }
}
export const isGroup = (l) => l.kind === 'group', isAdj = (l) => l.kind === 'adj', isPixel = (l) => !l.kind || l.kind === 'pixel';
export const childrenOf = (layers, pid) => layers.filter(l => (l.parent ?? null) === pid);
export function ancestorsVisible(layers, l) { let p = l.parent; while (p != null) { const g = layers.find(x => x.id === p); if (!g) break; if (!g.visible) return false; p = g.parent; } return true; }
export function descendantIds(layers, gid) { const out = new Set([gid]); let grew = true; while (grew) { grew = false; for (const l of layers) if (l.parent != null && out.has(l.parent) && !out.has(l.id)) { out.add(l.id); grew = true; } } out.delete(gid); return out; }
export function depthOf(layers, l) { let d = 0, p = l.parent; while (p != null) { d++; const g = layers.find(x => x.id === p); p = g ? g.parent : null; } return d; }
export class Face {
  constructor(w, h) { this.layers = []; this.active = 0; this.sel = null; this.selRev = 0; this.w = w; this.h = h; }
  get layer() { return this.layers[this.active]; }
}

export class Doc {
  constructor(meta, gunDir) {
    this.meta = meta; this.W = meta.W; this.H = meta.H; this.gunDir = gunDir; this.side = 'L';
    this.faces = { L: new Face(this.W, this.H), R: new Face(this.W, this.H) }; this.tpl = {}; this.path = null; this.dirty = false; this.rev = 0;
    this.edits = { L: 0, R: 0 }; this.mirrorAsked = false; // how many changes each face got (to offer mirroring a single painted face)
  }
  get face() { return this.faces[this.side]; }
  get layer() { return this.face.layer; }
  newLayer(name, face = this.face) { return new Layer(name, this.W, this.H); }

  async loadTemplates() {
    if (this.meta.custom) { this.blankTemplates(); return; }
    for (const s of ['L', 'R']) {
      const t = {}; const base = this.gunDir + '/' + this.meta.id + '/';
      [t.id, t.lines, t.shade] = await Promise.all(['id', 'lines', 'shade'].map(k => loadImage(fileUrl(base + `${k}_${s}.png`))));
      const c = canvas(this.W, this.H), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(t.id, 0, 0);
      t.idData = new Uint32Array(g.getImageData(0, 0, this.W, this.H).data.buffer);
      // gun silhouette as an alpha mask canvas, and its inverse for dimming the outside
      const m = canvas(this.W, this.H), mg = m.getContext('2d'); mg.drawImage(t.id, 0, 0); t.mask = m;
      const inv = canvas(this.W, this.H), ig = inv.getContext('2d'); ig.fillStyle = '#000'; ig.fillRect(0, 0, this.W, this.H); ig.globalCompositeOperation = 'destination-out'; ig.drawImage(t.id, 0, 0); t.outside = inv;
      this.tpl[s] = t;
    }
  }
  // a plain image document (no weapon): empty template layers, the whole canvas counts as "the gun"
  blankTemplates() {
    const W = this.W, H = this.H, empty = canvas(1, 1), full = canvas(W, H), fg = full.getContext('2d'); fg.fillStyle = '#fff'; fg.fillRect(0, 0, W, H);
    const t = { id: empty, lines: empty, shade: empty, outside: empty, mask: full, idData: new Uint32Array(0), blank: true }; this.tpl = { L: t, R: t };
  }
  // a fresh plain image: background (colour or transparent) + an empty layer, one face only
  initImage(bgColor) {
    const f = this.faces.L; const layers = [];
    if (bgColor) { const bg = new Layer('Arka Plan', this.W, this.H); bg.ctx.fillStyle = bgColor; bg.ctx.fillRect(0, 0, this.W, this.H); layers.push(bg); }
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
const tmpCache = new Map();
function tmp(key, w, h) { if (tmpCache.size > 48) tmpCache.clear(); let c = tmpCache.get(key); if (!c || c.width !== w || c.height !== h) { c = canvas(w, h); tmpCache.set(key, c); } const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.shadowColor = 'transparent'; g.filter = 'none'; g.clearRect(0, 0, w, h); return c; }

function drawLayerImage(g, layer, src, xf, W, H) {
  if (xf) g.drawImage(src, xf[1], xf[2], W * xf[0], H * xf[0]); else g.drawImage(src, 0, 0);
}
// ---------- layer styles (Photoshop "Layer Style") ----------
// st.shadow, st.glow (outer), st.innerShadow, st.innerGlow, st.bevel, st.overlay (colour), st.gradOverlay, st.patOverlay, st.stroke
let patternResolver = () => null; export function setPatternResolver(fn) { patternResolver = fn; }
export const hasStyle = (l) => !!(l.style && Object.values(l.style).some(s => s && s.on));
function stampDilate(dst, srcShape, r, tw, th) { const g = dst.getContext('2d'); if (r < 0.5) { g.drawImage(srcShape, 0, 0); return; } const n = Math.max(8, Math.min(28, Math.ceil(r * 1.5))); g.drawImage(srcShape, 0, 0);
  for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; g.drawImage(srcShape, Math.cos(a) * r, Math.sin(a) * r); } for (let k = 0; k < n; k++) { const a = (k + 0.5) / n * Math.PI * 2; g.drawImage(srcShape, Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); } }
function stampErode(dst, srcShape, r) { const g = dst.getContext('2d'); g.drawImage(srcShape, 0, 0); if (r < 0.5) return; const n = Math.max(8, Math.min(28, Math.ceil(r * 1.5))); g.globalCompositeOperation = 'destination-in';
  for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; g.drawImage(srcShape, Math.cos(a) * r, Math.sin(a) * r); } g.globalCompositeOperation = 'source-over'; }
const colorize = (c, col) => { const g = c.getContext('2d'); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; return c; };
const offsetOf = (e, sc) => { const a = (e.angle ?? 120) * Math.PI / 180, d = (e.dist ?? 0) * sc; return [-Math.cos(a) * d, Math.sin(a) * d]; };
function drawStyled(g, layer, src, xf, W, H, tw, th, key) {
  const st = layer.style || {}; if (!hasStyle(layer)) { drawLayerImage(g, layer, src, xf, W, H); return; }
  const sc = xf ? xf[0] : 1, on = (k) => st[k] && st[k].on;
  const shape = tmp(key + '0', tw, th); drawLayerImage(shape.getContext('2d'), layer, src, xf, W, H);
  const fx = (e, fn) => { g.save(); g.globalAlpha *= e.opacity ?? 1; g.globalCompositeOperation = e.blend || 'source-over'; fn(); g.restore(); };
  // --- behind the layer: drop shadow, outer glow
  if (on('shadow')) { const e = st.shadow, t = tmp(key + 'd', tw, th), sz = (e.size ?? 10) * sc, sp = (e.spread ?? 0) / 100; stampDilate(t, shape, sz * sp, tw, th); colorize(t, e.color || '#000');
    const [dx, dy] = offsetOf(e, sc); fx({ opacity: e.opacity ?? 0.6, blend: e.blend || 'multiply' }, () => { g.filter = `blur(${Math.max(0, sz * (1 - sp) / 2)}px)`; g.drawImage(t, dx, dy); }); }
  if (on('glow')) { const e = st.glow, t = tmp(key + 'g', tw, th), sz = (e.size ?? 20) * sc, sp = (e.spread ?? 0) / 100; stampDilate(t, shape, sz * sp, tw, th); colorize(t, e.color || '#ffd23a');
    fx({ opacity: e.opacity ?? 0.8, blend: e.blend || 'screen' }, () => { g.filter = `blur(${Math.max(0.5, sz * (1 - sp) / 2)}px)`; g.drawImage(t, 0, 0); g.drawImage(t, 0, 0); }); }
  // --- the layer itself with overlays and inner effects
  const C = tmp(key + 'c', tw, th), cg = C.getContext('2d'); cg.drawImage(shape, 0, 0);
  const overlayWith = (paint, e) => { const o = tmp(key + 'o', tw, th), og = o.getContext('2d'); paint(og); og.globalCompositeOperation = 'destination-in'; og.drawImage(shape, 0, 0); cg.save(); cg.globalAlpha = e.opacity ?? 1; cg.globalCompositeOperation = e.blend || 'source-over'; cg.drawImage(o, 0, 0); cg.restore(); };
  const dr = xf ? [xf[1], xf[2], W * xf[0], H * xf[0]] : [0, 0, W, H];
  if (on('overlay')) overlayWith((og) => { og.fillStyle = st.overlay.color || '#c9a456'; og.fillRect(0, 0, tw, th); }, st.overlay);
  if (on('gradOverlay')) { const e = st.gradOverlay; overlayWith((og) => { const a = (e.angle ?? 90) * Math.PI / 180, cx = dr[0] + dr[2] / 2, cy = dr[1] + dr[3] / 2, L = Math.abs(dr[2] * Math.cos(a)) / 2 + Math.abs(dr[3] * Math.sin(a)) / 2;
    const gr = og.createLinearGradient(cx - Math.cos(a) * L, cy + Math.sin(a) * L, cx + Math.cos(a) * L, cy - Math.sin(a) * L); gr.addColorStop(0, e.c1 || '#000'); gr.addColorStop(1, e.c2 || '#fff'); og.fillStyle = gr; og.fillRect(0, 0, tw, th); }, e); }
  if (on('patOverlay')) { const e = st.patOverlay, tile = patternResolver(e.patId); if (tile) overlayWith((og) => { const p = og.createPattern(tile, 'repeat'); p.setTransform(new DOMMatrix().translate(dr[0], dr[1]).scale((e.scale ?? 100) / 100 * sc)); og.fillStyle = p; og.fillRect(0, 0, tw, th); }, e); }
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
  g.drawImage(C, 0, 0);
}
// a pixel layer's content with its mask applied (cached per layer revision while it is not being painted)
function maskedSrc(ly, src, mOverride = null) {
  const mask = mOverride || ly.mask; if (!(mask && ly.maskOn)) return src; const cacheable = src === ly.canvas && !mOverride; let c = ly._masked;
  if (cacheable && c && c.rev === ly.rev && c.cnv.width === src.width && c.cnv.height === src.height) return c.cnv;
  const cnv = c && c.cnv.width === src.width && c.cnv.height === src.height ? c.cnv : canvas(src.width, src.height), g = cnv.getContext('2d');
  g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, cnv.width, cnv.height); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-over';
  ly._masked = { rev: cacheable ? ly.rev : -1, cnv }; return cnv;
}
// adjustment layers read pixels of the stack below them: a dedicated canvas that is allowed to live on the CPU
const rfCache = {}; function rfCanvas(k, w, h) { let c = rfCache[k]; if (!c || c.width !== w || c.height !== h) { c = canvas(w, h); rfCache[k] = c; } const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); return c; }
function applyAdjLayer(ctx, acc, ly, xf, W, H, tw, th, depth) {
  const a = ly.adj || {}, f = adjFilter(a.type, a.v || {}); let t;
  if (f) { t = tmp('adj' + depth, tw, th); const tg = t.getContext('2d'); tg.filter = f; tg.drawImage(acc, 0, 0); tg.filter = 'none'; }
  else { t = rfCanvas('adj' + depth, tw, th); const tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(acc, 0, 0); const id = tg.getImageData(0, 0, tw, th); adjPixels(a.type, a.v || {}, id.data); tg.putImageData(id, 0, 0); }
  if (ly.mask && ly.maskOn) { const tg = t.getContext('2d'); tg.globalCompositeOperation = 'destination-in'; drawLayerImage(tg, ly, ly.mask, xf, W, H); tg.globalCompositeOperation = 'source-over'; }
  ctx.save(); ctx.globalAlpha = ly.opacity; ctx.globalCompositeOperation = 'source-atop'; ctx.drawImage(t, 0, 0); ctx.restore();
}
function composeNodes(ctx, acc, L, nodes, W, H, xf, live, tw, th, depth) {
  const srcOf = (ly) => (live && live.layer === ly ? maskedSrc(ly, live.canvas || ly.canvas, live.mask || null) : maskedSrc(ly, ly.canvas));
  // draws one node (pixel layer with style + mask, or a whole group) onto g at the caller's alpha / blend
  const render = (g, ly, key) => {
    if (isGroup(ly)) { const sub = tmp('grp' + (depth + 1) + key, tw, th); composeNodes(sub.getContext('2d'), sub, L, childrenOf(L, ly.id), W, H, xf, live, tw, th, depth + 1);
      if (ly.mask && ly.maskOn) { const sg = sub.getContext('2d'); sg.globalCompositeOperation = 'destination-in'; drawLayerImage(sg, ly, ly.mask, xf, W, H); sg.globalCompositeOperation = 'source-over'; }
      g.drawImage(sub, 0, 0); return; }
    drawStyled(g, ly, srcOf(ly), xf, W, H, tw, th, key);
  };
  let i = 0;
  while (i < nodes.length) {
    const base = nodes[i]; let j = i + 1; while (j < nodes.length && nodes[j].clip && !isAdj(nodes[j])) j++;
    if (!base.visible) { i = j; continue; }
    if (isAdj(base)) { applyAdjLayer(ctx, acc, base, xf, W, H, tw, th, depth); i = j; continue; }
    if (j === i + 1) { ctx.save(); ctx.globalAlpha = base.opacity; ctx.globalCompositeOperation = base.blend; render(ctx, base, 'a' + depth); ctx.restore(); }
    else { // clipping group: clipped layers only show where the base layer has pixels
      const grp = tmp('clip' + depth, tw, th), gg = grp.getContext('2d'); render(gg, base, 'b' + depth);
      for (let k = i + 1; k < j; k++) { const ly = nodes[k]; if (!ly.visible) continue;
        const one = tmp('one' + depth, tw, th), og = one.getContext('2d'); render(og, ly, 'c' + depth);
        og.globalCompositeOperation = 'destination-in'; og.drawImage(grp, 0, 0);
        gg.save(); gg.globalAlpha = ly.opacity; gg.globalCompositeOperation = ly.blend === 'source-over' ? 'source-atop' : ly.blend; gg.drawImage(one, 0, 0); gg.restore(); }
      ctx.save(); ctx.globalAlpha = base.opacity; ctx.globalCompositeOperation = base.blend; ctx.drawImage(grp, 0, 0); ctx.restore();
    }
    i = j;
  }
}
// Draws a face (or any {layers}) onto g. Layers form a tree through `parent`; everything is composed in an accumulator
// so adjustment layers can work on what is below them.
export function composeFace(g, face, W, H, xf, live, tw, th) {
  const L = face.layers, simple = !(live && live.mask) && L.every(l => isPixel(l) && l.parent == null && !(l.mask && l.maskOn));
  if (simple && !L.some(l => l.clip)) { // fast path: plain stack straight onto g
    for (const ly of L) { if (!ly.visible) continue; g.save(); g.globalAlpha = ly.opacity; g.globalCompositeOperation = ly.blend; drawStyled(g, ly, live && live.layer === ly ? live.canvas : ly.canvas, xf, W, H, tw, th, 'f'); g.restore(); }
    return; }
  const acc = tmp('acc0', tw, th); composeNodes(acc.getContext('2d'), acc, L, childrenOf(L, null), W, H, xf, live, tw, th, 0); g.drawImage(acc, 0, 0);
}
// full resolution colour of one face (opaque; transparent pixels get `under`)
export function flattenFace(doc, s, under = '#5b606a', k = 1, live = null) {
  const w = Math.max(1, Math.round(doc.W * k)), h = Math.max(1, Math.round(doc.H * k)), c = canvas(w, h), g = c.getContext('2d'); g.fillStyle = under; g.fillRect(0, 0, w, h);
  composeFace(g, doc.faces[s], doc.W, doc.H, k === 1 ? null : [k, 0, 0], live, w, h); return c;
}
export function flattenFaceAlpha(doc, s) { const c = canvas(doc.W, doc.H); composeFace(c.getContext('2d'), doc.faces[s], doc.W, doc.H, null, null, doc.W, doc.H); return c; }

// material maps: each visible layer paints its material where it has pixels (alpha x opacity), bottom to top
export function materialMaps(doc, s, k = 1) {
  const W = Math.max(1, Math.round(doc.W * k)), H = Math.max(1, Math.round(doc.H * k)), face = doc.faces[s];
  const mtl = canvas(W, H), mg = mtl.getContext('2d'); mg.fillStyle = 'rgb(0,140,51)'; mg.fillRect(0, 0, W, H);
  const hei = canvas(W, H), hg = hei.getContext('2d'); hg.fillStyle = 'rgb(128,128,128)'; hg.fillRect(0, 0, W, H);
  const emi = canvas(W, H), eg = emi.getContext('2d'); eg.fillStyle = '#000'; eg.fillRect(0, 0, W, H);
  const t = canvas(W, H), tg = t.getContext('2d');
  // every visible pixel layer in stacking order, with its group opacities and masks; clipped layers keep their base
  const flat = []; const walk = (pid, op, masks) => { let base = null; for (const ly of childrenOf(face.layers, pid)) { if (!ly.visible) { if (!ly.clip) base = null; continue; }
    const m2 = ly.mask && ly.maskOn ? [...masks, ly.mask] : masks;
    if (isGroup(ly)) { walk(ly.id, op * ly.opacity, m2); base = null; continue; } if (isAdj(ly)) continue;
    if (ly.clip && base) flat.push({ ly, op: op * ly.opacity, masks: m2, base }); else { flat.push({ ly, op: op * ly.opacity, masks: m2, base: null }); base = { ly, masks: m2 }; } } };
  walk(null, 1, []);
  const content = (e) => { tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, W, H); tg.drawImage(e.ly.canvas, 0, 0, W, H); tg.globalCompositeOperation = 'destination-in';
    for (const mk of e.masks) tg.drawImage(mk, 0, 0, W, H); if (e.base) { tg.drawImage(e.base.ly.canvas, 0, 0, W, H); for (const mk of e.base.masks) tg.drawImage(mk, 0, 0, W, H); } tg.globalCompositeOperation = 'source-over'; };
  for (const e of flat) {
    const m = e.ly.material || MATERIALS.paint;
    const paintSolid = (g2, col) => { content(e); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, W, H); tg.globalCompositeOperation = 'source-over'; g2.save(); g2.globalAlpha = e.op; g2.drawImage(t, 0, 0); g2.restore(); };
    paintSolid(mg, `rgb(${Math.round(m.metal * 255)},${Math.round(m.rough * 255)},${Math.round(m.coat * 255)})`);
    const hv = Math.round(128 + clamp(m.height, -1, 1) * 100); paintSolid(hg, `rgb(${hv},${hv},${hv})`);
    content(e); eg.save(); if (m.glow > 0) { eg.globalAlpha = e.op * m.glow; } else { eg.globalAlpha = e.op; eg.globalCompositeOperation = 'destination-out'; } eg.drawImage(t, 0, 0); eg.restore();
  }
  return { mtl, hei, emi };
}

// ---------- project file (.kskin = gzip JSON with PNG layers) ----------
export async function serialize(doc, extra = {}) {
  const faces = {};
  for (const s of ['L', 'R']) { const f = doc.faces[s]; const layers = [];
    for (const ly of f.layers) {
      // unchanged layers reuse their last PNG (saves and autosaves only encode what changed)
      if (ly._pngRev !== ly.rev || ly._pngW !== ly.canvas.width) { ly._png = isPixel(ly) ? bytesToB64(await canvasToPngBytes(ly.canvas)) : null; ly._maskPng = ly.mask ? bytesToB64(await canvasToPngBytes(ly.mask)) : null; ly._pngRev = ly.rev; ly._pngW = ly.canvas.width; }
      const png = ly._png, mask = ly._maskPng;
      layers.push({ id: ly.id, parent: ly.parent, kind: ly.kind || 'pixel', collapsed: ly.collapsed, name: ly.name, visible: ly.visible, opacity: ly.opacity, blend: ly.blend, locked: ly.locked, lockAlpha: ly.lockAlpha, clip: ly.clip, material: ly.material, style: ly.style, text: ly.text, adj: ly.adj, mask, maskOn: ly.maskOn, png }); }
    faces[s] = { active: f.active, layers }; }
  return JSON.stringify({ app: 'kontra-skin-studio', version: 1, gun: doc.meta.id, meta: doc.meta.custom ? doc.meta : undefined, faces, ...extra });
}
export async function deserialize(json, meta, gunDir) {
  const o = JSON.parse(json); if (o.app !== 'kontra-skin-studio') throw new Error('Bu bir Iris projesi değil.');
  if (o.gun === 'custom' && o.meta) meta = o.meta; const doc = new Doc(meta, gunDir); await doc.loadTemplates();
  for (const s of ['L', 'R']) { const f = doc.faces[s], src = o.faces[s]; f.layers = [];
    const idMap = new Map();
    for (const l of src.layers) { const ly = new Layer(l.name, doc.W, doc.H, l.kind || 'pixel'); Object.assign(ly, { visible: l.visible, opacity: l.opacity, blend: l.blend, locked: l.locked, lockAlpha: l.lockAlpha, clip: l.clip, material: l.material, style: l.style || {}, text: l.text || null, adj: l.adj || null, collapsed: !!l.collapsed, maskOn: l.maskOn !== false });
      if (l.id != null) idMap.set(l.id, ly.id); ly._oldParent = l.parent ?? null;
      if (l.png) { const img = await imageFromBytes(b64ToBytes(l.png)); ly.ctx.drawImage(img, 0, 0); }
      if (l.mask) { const img = await imageFromBytes(b64ToBytes(l.mask)); ly.addMask(false); ly.mask.getContext('2d').drawImage(img, 0, 0); ly.maskOn = l.maskOn !== false; }
      f.layers.push(ly); }
    for (const ly of f.layers) { ly.parent = ly._oldParent != null ? (idMap.get(ly._oldParent) ?? null) : null; delete ly._oldParent; }
    f.active = Math.min(src.active, f.layers.length - 1); }
  return { doc, extra: o };
}
export function bytesToB64(buf) { const u = new Uint8Array(buf); let s = ''; const CH = 0x8000; for (let i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH)); return btoa(s); }
export function b64ToBytes(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
export { cloneCanvas };
