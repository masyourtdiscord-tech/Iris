// Painting engine (stamped dabs into a stroke buffer, Photoshop-style opacity/flow), selection masks and flood fill.
import { canvas, release, clamp, hex2rgb, readPixels, rgb2hsv, hsv2rgb, rgb2hex } from './util.js';
import { roundTip } from './brushes.js';
import { pixelsFromBackup, endPixels } from './history.js';

// ---------- rectangles ----------
export const rectUnion = (a, b) => !a ? b : !b ? a : { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x), h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y) };
export const rectClip = (r, W, H) => { const x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y)); const x2 = Math.min(W, Math.ceil(r.x + r.w)), y2 = Math.min(H, Math.ceil(r.y + r.h)); return x2 > x && y2 > y ? { x, y, w: x2 - x, h: y2 - y } : null; };

// ---------- stroke engine ----------
const tipCache = new Map();
function tipFor(brush) { if (brush.kind === 'image') return brush.tip; const k = 'r' + Math.round((brush.hardness ?? 1) * 100); let t = tipCache.get(k); if (!t) { t = roundTip(brush.hardness ?? 1); tipCache.set(k, t); } return t; }
function tinted(tip, color) { const c = canvas(tip.width, tip.height, 'scratch'), g = c.getContext('2d'); g.drawImage(tip, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); return c; }
// the last stroke's tinted tip: consecutive strokes with the same tip and colour reuse it instead of allocating a new canvas
let lastTint = null;
function tintedCached(tip, color) { if (!lastTint || lastTint.tip !== tip || lastTint.color !== color) lastTint = { tip, color, c: tinted(tip, color) }; return lastTint.c; }

export class Stroke {
  // o: { doc, layer, brush, size, opacity, flow, color, mode: paint|erase|clone|smudge|dodge|burn|mask, mask (canvas|null), cloneOffset:[dx,dy], strength, maskLum (mode mask: the grey 0..1 the dabs move a layer mask towards) }
  constructor(o) {
    Object.assign(this, o); const W = o.doc.W, H = o.doc.H; this.W = W; this.H = H;
    /* transparency lock (Photoshop): the eraser cannot take alpha away, so it paints the background colour instead (decided per layer, so a symmetry stroke on an unlocked face still erases) */
    if (this.mode === 'erase' && o.layer.lockAlpha) { this.mode = 'paint'; this.color = o.bg || '#ffffff'; this.blendMode = 'source-over'; }
    const sl = o.slot || ''; this.sl = sl; this.buf = Stroke.shared('buf' + sl, W, H); this.live = Stroke.shared('live' + sl, W, H);
    // the layer itself is the "before" image: it is written only in end(), so a third document-size copy (backup) is not needed
    this.backup = o.layer.canvas;
    // buf holds paint only inside the rectangle the previous stroke touched (buf._used, kept per dab); a new canvas has no record and is cleared whole
    { const bg0 = this.buf.getContext('2d'), u0 = this.buf._used; if (u0 === undefined) bg0.clearRect(0, 0, W, H); else if (u0) { const u = rectClip(u0, W, H); if (u) bg0.clearRect(u.x, u.y, u.w, u.h); } this.buf._used = null; }
    // 'copy' replaces the whole live canvas in one pass (same result as clearRect + drawImage)
    { const lg0 = this.live.getContext('2d'); lg0.save(); lg0.globalCompositeOperation = 'copy'; lg0.drawImage(o.layer.canvas, 0, 0); lg0.restore(); }
    this.tip = tipFor(o.brush); this.tint = tintedCached(this.tip, this.mode === 'dodge' ? '#ffffff' : this.mode === 'burn' ? '#000000' : this.color);
    this.last = null; this.acc = 0; this.dirty = null; this.total = null; this.pending = null; this.seed = (Math.random() * 1e9) | 0; this.dabs = 0;
    this.lastDir = 0; this.tints = new Map();
    const b = o.brush; this.colorDyn = !!(b.hueJitter || b.satJitter || b.briJitter || b.fgbgJitter) && (o.mode === 'paint');
    // brush texture: a pattern whose dark areas take paint away (depth 0..1); built once per stroke
    // texScale % is relative to the full-size texture, so the tile is drawn at doc.res (0.5 in Hafif mode) in document pixels
    if (o.texTile && b.texDepth > 0) { const t = o.texTile, c = canvas(t.width, t.height, 'scratch'), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(t, 0, 0); const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
      for (let i = 0; i < d.length; i += 4) { const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255; d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = 255 * b.texDepth * (1 - l); } g.putImageData(id, 0, 0); this.texAlpha = c; this.texScale = (b.texScale || 100) / 100 * (o.doc.res || 1); }
    // pattern paint (brush "Kaynak: Desen"): the dabs only shape the paint, its colour comes from the pattern tiled from the document origin;
    // patTint multiplies the pattern with the brush colour first ("Desen + renk"), so any pattern can be painted in any colour
    if (o.patTile && o.mode === 'paint') { let t = o.patTile; if (o.patTint) { const c = canvas(t.width, t.height, 'scratch'), g = c.getContext('2d'); g.drawImage(t, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = o.color; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'destination-in'; g.drawImage(t, 0, 0); t = this.patOwn = c; }
      this.patSrc = t; this.patM = patMatrix(o.patScale || 1, o.patAngle || 0, o.patOx || 0, o.patOy || 0); }
  }
  // per-dab colour for colour dynamics (quantised so the tinted tips can be reused)
  dabTint() { if (!this.colorDyn) return this.tint; const b = this.brush; let [r, g, bl] = hex2rgb(this.color);
    if (b.fgbgJitter && this.bg) { const t = this.rnd() * b.fgbgJitter, c2 = hex2rgb(this.bg); r += (c2[0] - r) * t; g += (c2[1] - g) * t; bl += (c2[2] - bl) * t; }
    let [hh, ss, vv] = rgb2hsv(r, g, bl); hh = (hh + (this.rnd() - 0.5) * 360 * (b.hueJitter || 0) + 360) % 360; ss = clamp(ss + (this.rnd() - 0.5) * 2 * (b.satJitter || 0)); vv = clamp(vv + (this.rnd() - 0.5) * 2 * (b.briJitter || 0));
    const q = (x, n) => Math.round(x * n) / n; const key = q(hh / 360, 48) + '|' + q(ss, 16) + '|' + q(vv, 16); let t = this.tints.get(key);
    if (!t) { if (this.tints.size > Math.max(8, Math.min(160, (32e6 / (this.tip.width * this.tip.height * 4)) | 0))) this.tints.clear(); t = tinted(this.tip, rgb2hex(...hsv2rgb(q(hh / 360, 48) * 360 % 360, q(ss, 16), q(vv, 16)))); this.tints.set(key, t); } return t; }
  static shared(k, W, H) { Stroke._c = Stroke._c || {}; let c = Stroke._c[k]; if (!c || c.width !== W || c.height !== H) { c = canvas(W, H, 'scratch'); Stroke._c[k] = c; } return c; }
  // a square scratch of at least n x n (clone / smudge dabs): reused while big enough; a new one is sized for the stroke's largest dab (size + 2), so pressure growing the dabs does not reallocate per dab
  scratch(k, n) { Stroke._c = Stroke._c || {}; let c = Stroke._c[k]; if (!c || c.width < n || c.height < n) { release(c); const m = Math.max(n, Math.ceil(this.size) + 2); c = Stroke._c[k] = canvas(m, m, 'scratch'); } return c; }
  // frees every shared scratch canvas (width 0 releases the pixel memory at once); only call it when no stroke, float or fill is in progress
  static release() { for (const c of Object.values(Stroke._c || {})) { c.width = 0; c.height = 0; } Stroke._c = {}; }
  // frees and forgets only the named shared canvases (keys as given to Stroke.shared); unknown keys are ignored. The caller must know nothing still draws from them
  static releaseKeys(...keys) { const m = Stroke._c; if (!m) return; for (const k of keys) { const c = m[k]; if (!c) continue; delete m[k]; release(c); } }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }
  get liveLayer() { return { layer: this.layer, canvas: this.live }; }
  add(x, y, p = 1) {
    const b = this.brush; const sizeAt = (pp) => Math.max(0.5, this.size * (b.pressureSize ? clamp(0.15 + pp * 0.85) : 1));
    if (!this.last) { this.dab(x, y, p, 0); this.last = { x, y, p }; this.flush(); return; }
    const dx = x - this.last.x, dy = y - this.last.y, dist = Math.hypot(dx, dy); if (dist < 0.01) return;
    this.lastDir = Math.atan2(dy, dx);
    let t = 0; const lp = this.last.p;
    while (true) { const s = sizeAt(lerpN(lp, p, t)); const step = Math.max(0.5, s * (b.spacing || 0.1)); const need = step - this.acc; if (t * dist + need > dist) { this.acc += dist - t * dist; break; }
      t += need / dist; this.acc = 0; this.dab(this.last.x + dx * t, this.last.y + dy * t, lerpN(lp, p, t), this.lastDir); }
    this.last = { x, y, p }; this.flush();
  }
  dab(x, y, p, dir) {
    const b = this.brush; let s = this.size * (b.pressureSize ? clamp(0.15 + p * 0.85) : 1); if (b.sizeJitter) s *= 1 - b.sizeJitter * this.rnd(); s = Math.max(0.5, s);
    let a = (b.angle || 0) * Math.PI / 180 + (b.follow ? dir : 0) + (b.angleJitter ? (this.rnd() - 0.5) * 2 * Math.PI * b.angleJitter : 0);
    let op = this.flow * (b.flow ?? 1) * (b.pressureOpacity ? clamp(p) : 1); if (b.opacityJitter) op *= 1 - b.opacityJitter * this.rnd();
    for (let k = 0; k < (b.count || 1); k++) {
      let px = x, py = y; if (b.scatter) { const sa = this.rnd() * Math.PI * 2, sd = this.rnd() * b.scatter * s; px += Math.cos(sa) * sd; py += Math.sin(sa) * sd; }
      const rw = s, rh = s * (b.roundness || 1), R = Math.hypot(rw, rh) / 2 + 2, rect = { x: px - R, y: py - R, w: R * 2, h: R * 2 };
      const reps = this.mirrorX && this.mode !== 'smudge' && this.mode !== 'clone' ? [[px, py, a], [this.W - px, py, Math.PI - a]] : [[px, py, a]];
      for (const [qx, qy, qa] of reps) { const rc = { x: qx - R, y: qy - R, w: R * 2, h: R * 2 };
        if (this.mode === 'smudge') this.smudgeDab(qx, qy, s, qa, rc);
        else if (this.mode === 'clone') this.cloneDab(qx, qy, rw, rh, qa, op);
        else { const g = this.buf.getContext('2d'); g.save(); g.globalAlpha = op; g.translate(qx, qy); g.rotate(qa); g.drawImage(this.dabTint(), -rw / 2, -rh / 2, rw, rh); g.restore(); }
        this.dirty = rectUnion(this.dirty, rc); this.buf._used = rectUnion(this.buf._used, rc); } this.dabs++;
    }
  }
  cloneDab(px, py, rw, rh, a, op) {
    /* the scratch is at least as big as the dab (a fixed 1024 scratch clipped dabs above ~1022 px to a square; the size slider goes to 1500) */
    const [ox, oy] = this.cloneOffset, S = Math.ceil(Math.max(rw, rh)) + 2, t = this.scratch('clone', S); const tg = t.getContext('2d');
    tg.clearRect(0, 0, S, S); tg.drawImage(this.backup, px + ox - S / 2, py + oy - S / 2, S, S, 0, 0, S, S);
    // clipped to the S x S corner that is used: destination-in is unbounded and would otherwise sweep the whole scratch on every dab
    tg.save(); tg.beginPath(); tg.rect(0, 0, S, S); tg.clip(); tg.globalCompositeOperation = 'destination-in'; tg.translate(S / 2, S / 2); tg.rotate(a); tg.drawImage(this.tip, -rw / 2, -rh / 2, rw, rh); tg.restore();
    const g = this.buf.getContext('2d'); g.save(); g.globalAlpha = op; g.drawImage(t, 0, 0, S, S, px - S / 2, py - S / 2, S, S); g.restore();
  }
  smudgeDab(px, py, s, a, rect) {
    if (!this.prevSm) { this.prevSm = { x: px, y: py }; return; }
    const S = Math.ceil(s) + 2, t = this.scratch('smudge', S), tg = t.getContext('2d');
    tg.clearRect(0, 0, S, S); tg.drawImage(this.live, this.prevSm.x - S / 2, this.prevSm.y - S / 2, S, S, 0, 0, S, S);
    tg.save(); tg.beginPath(); tg.rect(0, 0, S, S); tg.clip(); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(this.tip, (S - s) / 2, (S - s) / 2, s, s); tg.restore();
    const lg = this.live.getContext('2d'); lg.save(); if (this.mask) { lg.beginPath(); lg.rect(rect.x, rect.y, rect.w, rect.h); lg.clip(); }
    lg.globalAlpha = clamp(this.strength ?? 0.6); lg.drawImage(t, 0, 0, S, S, px - S / 2, py - S / 2, S, S); lg.restore();
    this.prevSm = { x: px, y: py };
  }
  // copy backup + buffer into the live canvas over the dirty rectangle
  flush() {
    if (!this.dirty) return; const r = rectClip(this.dirty, this.W, this.H); this.total = rectUnion(this.total, this.dirty); this.dirty = null; if (!r) return;
    if (this.mode === 'smudge') { if (this.mask) this.applyMaskRegion(r); return; }
    const lg = this.live.getContext('2d'); lg.save(); lg.beginPath(); lg.rect(r.x, r.y, r.w, r.h); lg.clip();
    lg.clearRect(r.x, r.y, r.w, r.h); lg.drawImage(this.backup, 0, 0);
    let src = this.buf;
    // selection mask and brush texture share one scratch canvas: the texture is cut out of the masked copy in place (no second document-size canvas)
    if (this.mask || this.texAlpha || this.patSrc) { const t = Stroke.shared('mreg' + this.sl, this.W, this.H), tg = t.getContext('2d'); tg.save(); tg.beginPath(); tg.rect(r.x, r.y, r.w, r.h); tg.clip(); tg.clearRect(r.x, r.y, r.w, r.h); tg.drawImage(this.buf, 0, 0);
      if (this.patSrc) { if (!this.patFill) { this.patFill = tg.createPattern(this.patSrc, 'repeat'); this.patFill.setTransform(this.patM); } tg.globalCompositeOperation = 'source-in'; tg.fillStyle = this.patFill; tg.fillRect(r.x, r.y, r.w, r.h); tg.globalCompositeOperation = 'source-over'; }
      if (this.mask) { tg.globalCompositeOperation = 'destination-in'; tg.drawImage(this.mask, 0, 0); }
      if (this.texAlpha) { if (!this.texPat) { this.texPat = tg.createPattern(this.texAlpha, 'repeat'); this.texPat.setTransform(new DOMMatrix().scale(this.texScale)); } tg.globalCompositeOperation = 'destination-out'; tg.fillStyle = this.texPat; tg.fillRect(r.x, r.y, r.w, r.h); }
      tg.restore(); src = t; }
    lg.globalAlpha = this.opacity;
    const special = this.mode === 'dodge' || this.mode === 'burn';
    /* layer mask: every dab moves the mask towards the brush grey (alpha = old * (1 - a) + a * lum), so 50 % grey half-hides instead of all-or-nothing */
    if (this.mode === 'mask') { lg.globalCompositeOperation = 'destination-out'; lg.drawImage(src, 0, 0); lg.globalAlpha = this.opacity * clamp(this.maskLum ?? 1); lg.globalCompositeOperation = 'lighter'; lg.drawImage(src, 0, 0); }
    /* transparency lock keeps the chosen blend mode (source-atop alone painted Multiply / Overlay... as Normal) */
    else if (this.layer.lockAlpha && !special && this.mode !== 'erase') drawLocked(lg, this.backup, src, this.blendMode, this.opacity, r);
    else { lg.globalCompositeOperation = this.mode === 'erase' ? 'destination-out' : special ? 'soft-light' : (this.blendMode || 'source-over');
      lg.drawImage(src, 0, 0);
      if (special) { lg.globalAlpha = 1; lg.globalCompositeOperation = 'destination-in'; lg.drawImage(this.backup, 0, 0); } }
    lg.restore();
  }
  applyMaskRegion(r) { // smudge respects the selection: outside it, restore the backup
    const lg = this.live.getContext('2d'), t = Stroke.shared('mreg' + this.sl, this.W, this.H), tg = t.getContext('2d');
    // live = live inside the mask + backup outside it
    tg.save(); tg.beginPath(); tg.rect(r.x, r.y, r.w, r.h); tg.clip(); tg.clearRect(r.x, r.y, r.w, r.h); tg.drawImage(this.backup, 0, 0); tg.globalCompositeOperation = 'destination-out'; tg.drawImage(this.mask, 0, 0); tg.restore();
    lg.save(); lg.beginPath(); lg.rect(r.x, r.y, r.w, r.h); lg.clip(); lg.globalCompositeOperation = 'destination-in'; lg.drawImage(this.mask, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.drawImage(t, 0, 0); lg.restore();
  }
  // write the result into the layer and return a history item
  end(label) {
    this.flush(); const r = this.total ? rectClip(this.total, this.W, this.H) : null; let item = null;
    if (r) { const tok = pixelsFromBackup(this.layer, this.backup, r);
      const g = this.layer.ctx; g.save(); g.clearRect(r.x, r.y, r.w, r.h); g.drawImage(this.live, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h); g.restore(); this.layer.touch();
      item = endPixels(tok, label); }
    /* the mask / texture scratch is dead after the last flush (nothing outside the stroke reads it). Slot '2' (live face symmetry: buf2, live2, mreg2) is kept:
       releasing it here would make every stroke of a symmetry session allocate and clear document-size canvases again; Stroke.release() (the idle path) frees it */
    if (!this.sl) Stroke.releaseKeys('mreg');
    /* the tinted pattern tile belongs to this stroke alone */
    if (this.patOwn) { release(this.patOwn); this.patOwn = this.patSrc = this.patFill = null; }
    return item;
  }
}
const lerpN = (a, b, t) => a + (b - a) * t;
/* draws src (document-sized) into g inside rect r with blend mode `blend` and opacity, keeping the alpha of `before` (the pixels g held before) exactly: transparency lock.
   Normal is source-atop. Another mode cannot be combined with source-atop in one draw, and destination-in afterwards would thin half-transparent pixels on every stroke,
   so the blend is drawn over an opaque copy of the old pixels (their own colours, alpha 255) and the old alpha is put back with destination-in. g may draw into `before` itself */
/* src is document-sized, or a smaller canvas whose top-left lies at (sx, sy) in the document */
export function drawLocked(g, before, src, blend, opacity, r, sx = 0, sy = 0) {
  if (!blend || blend === 'source-over') { g.save(); g.globalAlpha = opacity; g.globalCompositeOperation = 'source-atop'; g.drawImage(src, sx, sy); g.restore(); return; }
  const d = readPixels(before, r.x, r.y, r.w, r.h); for (let i = 3; i < d.length; i += 4) d[i] = 255;
  const o = canvas(r.w, r.h, 'tmp'), og = o.getContext('2d'); og.putImageData(new ImageData(d, r.w, r.h), 0, 0);
  og.globalAlpha = opacity; og.globalCompositeOperation = blend; og.drawImage(src, sx - r.x, sy - r.y); og.globalAlpha = 1; og.globalCompositeOperation = 'destination-in'; og.drawImage(before, -r.x, -r.y);
  g.save(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(r.x, r.y, r.w, r.h); g.drawImage(o, r.x, r.y); g.restore(); release(o);
}

// ---------- selection masks ----------
export function newMask(W, H) { return canvas(W, H, 'sel'); }
// combine a new shape mask into the face selection. op: new | add | sub | int
/* face.sel is immutable (history holds selection canvases by reference): the result is always a canvas that has never been a selection, assigned to face.sel.
   shapeMask must be a fresh canvas the caller hands over (it becomes the selection for new / add / int); the old selection is only read and never released */
export function combineSel(face, shapeMask, op, W, H) {
  // an empty shape (a lasso along a straight line) gives no selection, not an empty one that would silently block all painting
  if (op === 'new' || !face.sel) { if (op === 'sub') return; if (op === 'int' && !face.sel) return; const bb = maskBBoxes(shapeMask); shapeMask._bb = bb.any; face.sel = bb.content ? shapeMask : null; face.selRev++; return; }
  const old = face.sel; let m;
  /* add: old source-over shape; int: shape destination-in old (same alpha products as drawing the shape into the old selection); sub: a copy of the old selection minus the shape */
  /* filter 'none': a context filter left on a mask (a feathered marquee) must not blur the combine a second time */
  if (op === 'sub') { m = canvas(old.width, old.height, 'sel'); const g = m.getContext('2d'); g.drawImage(old, 0, 0); g.globalCompositeOperation = 'destination-out'; g.drawImage(shapeMask, 0, 0); g.globalCompositeOperation = 'source-over'; }
  else { m = shapeMask; const g = m.getContext('2d'); g.save(); g.filter = 'none'; g.globalCompositeOperation = op === 'add' ? 'source-over' : 'destination-in'; g.drawImage(old, 0, 0); g.restore(); }
  face.selRev++;
  const bb = maskBBoxes(m); m._bb = bb.any;
  if (!bb.content) { face.sel = null; /* the subtract copy is a local of this call and nothing else saw it */ if (m !== shapeMask) release(m); } else face.sel = m;
}
export function maskFromPath(W, H, pathFn, feather = 0) { const m = canvas(W, H, 'sel'), g = m.getContext('2d'); if (feather > 0) g.filter = `blur(${feather}px)`; g.fillStyle = '#fff'; g.beginPath(); pathFn(g); g.fill(); g.filter = 'none'; return m; }
export function maskFromAlphaArray(W, H, a) { const m = canvas(W, H, 'sel'), g = m.getContext('2d'), id = g.createImageData(W, H); const d = new Uint32Array(id.data.buffer); let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < a.length; i++) if (a[i]) { d[i] = (a[i] << 24) | 0xffffff; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  g.putImageData(id, 0, 0); m._bb = x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; return m; }
// alpha > 8 tested on whole little-endian RGBA words (alpha is the top byte): a > ALPHA8 <=> (a >>> 24) > 8
const ALPHA8 = 0x08ffffff;
const words = (d, n) => new Uint32Array(d.buffer, d.byteOffset, n);
// rows are scanned from the top and the bottom until the first hit, then only the parts of the rows between them that can still widen the box
/* thr: ALPHA8 (alpha > 8, what counts as content) or ALPHA0 (alpha > 0, every pixel an edit can change: feathered edges) */
const ALPHA0 = 0x00ffffff;
function bboxOf(a, W, H, thr) { let y0 = -1, y1 = -1, x0 = W, x1 = -1;
  for (let y = 0; y < H && y0 < 0; y++) { const o = y * W; for (let x = 0; x < W; x++) if (a[o + x] > thr) { y0 = y; break; } }
  if (y0 < 0) return null;
  for (let y = H - 1; y >= y0 && y1 < 0; y--) { const o = y * W; for (let x = 0; x < W; x++) if (a[o + x] > thr) { y1 = y; break; } }
  for (let y = y0; y <= y1; y++) { const o = y * W; for (let x = 0; x < x0; x++) if (a[o + x] > thr) { x0 = x; break; } for (let x = W - 1; x > x1; x--) if (a[o + x] > thr) { x1 = x; break; } }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; }
export function maskBBox(mask, any = false) { const W = mask.width, H = mask.height; if (!W || !H) return null; return bboxOf(words(readPixels(mask), W * H), W, H, any ? ALPHA0 : ALPHA8); }
/* both boxes from one read-back: content (alpha > 8) and everything (alpha > 0) */
export function maskBBoxes(mask) { const W = mask.width, H = mask.height; if (!W || !H) return { content: null, any: null }; const a = words(readPixels(mask), W * H); return { content: bboxOf(a, W, H, ALPHA8), any: bboxOf(a, W, H, ALPHA0) }; }
/* the box a selection or mask canvas can affect (alpha > 0), memoized on the canvas as _bb: selections are immutable (combineSel). null = nothing.
   The makers below set _bb when they know it; any other canvas is scanned once. Memory plan step 6: undo steps and fills only cover this box */
export function selBox(m) { if (!m) return null; if (m._bb === undefined) m._bb = maskBBox(m, true); return m._bb; }
/* a box grown by p px on every side and clipped to W x H (null stays null) */
export const padBox = (b, p, W, H) => (b ? rectClip({ x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p }, W, H) : null);
// stops at the first covered pixel
export function isEmptyMask(m) { const W = m.width, H = m.height; if (!W || !H) return true; const a = words(readPixels(m), W * H); for (let i = 0; i < a.length; i++) if (a[i] > ALPHA8) return false; return true; }
export function invertMask(face, W, H) { const m = canvas(W, H, 'sel'), g = m.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); if (face.sel) { g.globalCompositeOperation = 'destination-out'; g.drawImage(face.sel, 0, 0); } m._bb = { x: 0, y: 0, w: W, h: H }; face.sel = m; face.selRev++; }
// grow (r > 0) or shrink (r < 0) by blurring and thresholding; feather = blur only
export function morphMask(mask, r, featherOnly = false) {
  const W = mask.width, H = mask.height, sb = selBox(mask), reach = (q) => padBox(sb, Math.ceil(Math.abs(q) * 3) + 2, W, H);
  if (featherOnly) { const m = canvas(W, H, 'sel'), g = m.getContext('2d'); g.filter = `blur(${Math.abs(r)}px)`; g.drawImage(mask, 0, 0); g.filter = 'none'; m._bb = reach(r); return m; }
  const src = r < 0 ? (() => { const c = canvas(W, H, 'scratch'), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'destination-out'; g.drawImage(mask, 0, 0); return c; })() : mask;
  const b = canvas(W, H, r < 0 ? 'scratch' : 'sel'), bg = b.getContext('2d', { willReadFrequently: true }); bg.filter = `blur(${Math.abs(r) / 2}px)`; bg.drawImage(src, 0, 0); bg.filter = 'none';
  const id = bg.getImageData(0, 0, W, H), d = id.data; for (let i = 3; i < d.length; i += 4) { d[i] = d[i] > 6 ? 255 : 0; d[i - 3] = d[i - 2] = d[i - 1] = 255; } bg.putImageData(id, 0, 0);
  if (r >= 0) { b._bb = reach(r); return b; } const c = canvas(W, H, 'sel'), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'destination-out'; g.drawImage(b, 0, 0);
  /* shrink: the inverted source and the thresholded copy are locals of this call (src is never the caller's mask when r < 0) */
  release(src, b); c._bb = sb; return c;
}
// select a gun part from the template part map (all pixels with the same part index; 0 = outside the weapon)
export function partMask(tpl, W, H, x, y) {
  x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= H) return null; const P = tpl && tpl.part; if (!P) return null; const k = P[y * W + x]; if (!k) return null;
  /* only the part's bounding box is scanned and written (white, alpha 255) into a box-sized ImageData put at its corner; the rest of the new canvas stays transparent */
  /* a missing box, or one that does not hold the clicked pixel, falls back to the whole frame */
  let b = tpl.pbb && tpl.pbb[k]; if (!b || x < b.x || y < b.y || x >= b.x + b.w || y >= b.y + b.h) b = { x: 0, y: 0, w: W, h: H };
  const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y), bw = Math.min(W, b.x + b.w) - x0, bh = Math.min(H, b.y + b.h) - y0;
  const m = canvas(W, H, 'sel'), g = m.getContext('2d'), im = g.createImageData(bw, bh), d = new Uint32Array(im.data.buffer);
  for (let yy = 0; yy < bh; yy++) { const o = (y0 + yy) * W + x0, q = yy * bw; for (let xx = 0; xx < bw; xx++) if (P[o + xx] === k) d[q + xx] = 0xffffffff; }
  g.putImageData(im, x0, y0); m._bb = { x: x0, y: y0, w: bw, h: bh }; return m;
}
// flood fill / magic wand on RGBA data. Returns a Uint8Array alpha (0/255, or soft with antialias)
export function floodMask(data, W, H, x, y, tol = 32, contiguous = true) {
  x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= H) return null;
  const q = (y * W + x) * 4, r0 = data[q], g0 = data[q + 1], b0 = data[q + 2], a0 = data[q + 3], t = tol * 4 * 0.75;
  const near = (i) => { const k = i * 4; return Math.abs(data[k] - r0) + Math.abs(data[k + 1] - g0) + Math.abs(data[k + 2] - b0) + Math.abs(data[k + 3] - a0) <= t; };
  const N = W * H, out = new Uint8Array(N);
  if (!contiguous) { for (let i = 0; i < N; i++) if (near(i)) out[i] = 255; return out; }
  // typed stack, no per-pixel arrays; a pixel is marked when pushed, so it is pushed at most once and N entries always suffice
  let st = new Int32Array(Math.min(N, 65536)), sp = 0; const push = (j) => { if (sp === st.length) { const s2 = new Int32Array(Math.min(N, st.length * 2)); s2.set(st); st = s2; } out[j] = 255; st[sp++] = j; };
  push(y * W + x);
  while (sp) { const i = st[--sp], xx = i % W;
    if (xx > 0 && !out[i - 1] && near(i - 1)) push(i - 1);
    if (xx < W - 1 && !out[i + 1] && near(i + 1)) push(i + 1);
    if (i >= W && !out[i - W] && near(i - W)) push(i - W);
    if (i + W < N && !out[i + W] && near(i + W)) push(i + W); }
  return out;
}
// where a pattern tile lies: offset (document px), rotation (degrees), scale; the same for the bucket, the brush and Edit > Fill
export const patMatrix = (scale = 1, angle = 0, ox = 0, oy = 0) => new DOMMatrix().translate(ox, oy).rotate(angle).scale(scale);
// fill a layer through a mask with a colour or a pattern tile
/* only the mask's box (selBox + 2 px) is filled, in a box-sized canvas drawn at the box corner; the context is shifted by the box corner, so an
   untransformed pattern stays anchored at the document origin pixel for pixel. A scaled / rotated / offset pattern is filled at full size as before:
   its resampling depends on where the canvas starts (up to 7 levels off in a box), and the fill must not change. Blend modes other than Normal and the
   transparency lock also keep the full-size fill: their half-transparent edges rounded differently from a box (up to 17 levels). With no mask the box is the whole layer */
export function fillThrough(layer, mask, { color = null, pattern = null, patScale = 1, patAngle = 0, patOx = 0, patOy = 0, opacity = 1, blend = 'source-over', tint = null, W, H }) {
  const moved = !!pattern && (patScale !== 1 || patAngle || patOx || patOy), boxed = !!mask && !moved && (!blend || blend === 'source-over') && !layer.lockAlpha;
  const r = boxed ? padBox(selBox(mask), 2, W, H) : { x: 0, y: 0, w: W, h: H }; if (!r) return;
  const t = canvas(r.w, r.h, 'scratch'), g = t.getContext('2d'); g.translate(-r.x, -r.y);
  if (pattern) { const p = g.createPattern(pattern, 'repeat'); if (moved) p.setTransform(patMatrix(patScale, patAngle, patOx, patOy)); g.fillStyle = p; } else g.fillStyle = color;
  g.fillRect(r.x, r.y, r.w, r.h);
  /* tinted pattern ('Desen + renk'): the pattern multiplied by the colour, its own transparency kept */
  if (pattern && tint) { const p = g.fillStyle; g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(r.x, r.y, r.w, r.h); g.globalCompositeOperation = 'destination-in'; g.fillStyle = p; g.fillRect(r.x, r.y, r.w, r.h); g.globalCompositeOperation = 'source-over'; } if (mask) { g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-over'; }
  const lg = layer.ctx; if (layer.lockAlpha) drawLocked(lg, layer.canvas, t, blend, opacity, r, r.x, r.y); else { lg.save(); lg.globalAlpha = opacity; lg.globalCompositeOperation = blend; lg.drawImage(t, r.x, r.y); lg.restore(); } layer.touch();
  /* the fill scratch is a local, read only by the draw above */
  release(t);
}
// mask-clipped copy of a layer (used for copy / transform of a selection)
export function cutOut(layer, mask, W, H) { const c = canvas(W, H), g = c.getContext('2d'); g.drawImage(layer.canvas, 0, 0); if (mask) { g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0); } return c; }
export function contentBBox(cnv) { return maskBBox(cnv); }
export { hex2rgb };
