// Painting engine (stamped dabs into a stroke buffer, Photoshop-style opacity/flow), selection masks and flood fill.
import { canvas, clamp, hex2rgb, readPixels, rgb2hsv, hsv2rgb, rgb2hex } from './util.js';
import { roundTip } from './brushes.js';
import { pixelsFromBackup, endPixels } from './history.js';

// ---------- rectangles ----------
export const rectUnion = (a, b) => !a ? b : !b ? a : { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x), h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y) };
export const rectClip = (r, W, H) => { const x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y)); const x2 = Math.min(W, Math.ceil(r.x + r.w)), y2 = Math.min(H, Math.ceil(r.y + r.h)); return x2 > x && y2 > y ? { x, y, w: x2 - x, h: y2 - y } : null; };

// ---------- stroke engine ----------
const tipCache = new Map();
function tipFor(brush) { if (brush.kind === 'image') return brush.tip; const k = 'r' + Math.round((brush.hardness ?? 1) * 100); let t = tipCache.get(k); if (!t) { t = roundTip(brush.hardness ?? 1); tipCache.set(k, t); } return t; }
function tinted(tip, color) { const c = canvas(tip.width, tip.height), g = c.getContext('2d'); g.drawImage(tip, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); return c; }

export class Stroke {
  // o: { doc, layer, brush, size, opacity, flow, color, mode: paint|erase|clone|smudge|dodge|burn, mask (canvas|null), cloneOffset:[dx,dy], strength }
  constructor(o) {
    Object.assign(this, o); const W = o.doc.W, H = o.doc.H; this.W = W; this.H = H;
    const sl = o.slot || ''; this.sl = sl; this.buf = Stroke.shared('buf' + sl, W, H); this.live = Stroke.shared('live' + sl, W, H); this.backup = Stroke.shared('backup' + sl, W, H);
    for (const c of [this.buf, this.live, this.backup]) c.getContext('2d').clearRect(0, 0, W, H);
    this.backup.getContext('2d').drawImage(o.layer.canvas, 0, 0); this.live.getContext('2d').drawImage(o.layer.canvas, 0, 0);
    this.tip = tipFor(o.brush); this.tint = tinted(this.tip, o.mode === 'dodge' ? '#ffffff' : o.mode === 'burn' ? '#000000' : o.color);
    this.last = null; this.acc = 0; this.dirty = null; this.total = null; this.pending = null; this.seed = (Math.random() * 1e9) | 0; this.dabs = 0;
    this.lastDir = 0; this.tints = new Map();
    const b = o.brush; this.colorDyn = !!(b.hueJitter || b.satJitter || b.briJitter || b.fgbgJitter) && (o.mode === 'paint');
    // brush texture: a pattern whose dark areas take paint away (depth 0..1); built once per stroke
    if (o.texTile && b.texDepth > 0) { const t = o.texTile, c = canvas(t.width, t.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(t, 0, 0); const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
      for (let i = 0; i < d.length; i += 4) { const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255; d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = 255 * b.texDepth * (1 - l); } g.putImageData(id, 0, 0); this.texAlpha = c; this.texScale = (b.texScale || 100) / 100; }
  }
  // per-dab colour for colour dynamics (quantised so the tinted tips can be reused)
  dabTint() { if (!this.colorDyn) return this.tint; const b = this.brush; let [r, g, bl] = hex2rgb(this.color);
    if (b.fgbgJitter && this.bg) { const t = this.rnd() * b.fgbgJitter, c2 = hex2rgb(this.bg); r += (c2[0] - r) * t; g += (c2[1] - g) * t; bl += (c2[2] - bl) * t; }
    let [hh, ss, vv] = rgb2hsv(r, g, bl); hh = (hh + (this.rnd() - 0.5) * 360 * (b.hueJitter || 0) + 360) % 360; ss = clamp(ss + (this.rnd() - 0.5) * 2 * (b.satJitter || 0)); vv = clamp(vv + (this.rnd() - 0.5) * 2 * (b.briJitter || 0));
    const q = (x, n) => Math.round(x * n) / n; const key = q(hh / 360, 48) + '|' + q(ss, 16) + '|' + q(vv, 16); let t = this.tints.get(key);
    if (!t) { if (this.tints.size > 160) this.tints.clear(); t = tinted(this.tip, rgb2hex(...hsv2rgb(q(hh / 360, 48) * 360 % 360, q(ss, 16), q(vv, 16)))); this.tints.set(key, t); } return t; }
  static shared(k, W, H) { Stroke._c = Stroke._c || {}; let c = Stroke._c[k]; if (!c || c.width !== W || c.height !== H) { c = canvas(W, H); Stroke._c[k] = c; } return c; }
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
        this.dirty = rectUnion(this.dirty, rc); } this.dabs++;
    }
  }
  cloneDab(px, py, rw, rh, a, op) {
    const [ox, oy] = this.cloneOffset, s = Math.ceil(Math.max(rw, rh)) + 2, t = Stroke.shared('clone', 1024, 1024); const tg = t.getContext('2d'); const S = Math.min(1024, s);
    tg.clearRect(0, 0, S, S); tg.drawImage(this.backup, px + ox - S / 2, py + oy - S / 2, S, S, 0, 0, S, S);
    tg.globalCompositeOperation = 'destination-in'; tg.save(); tg.translate(S / 2, S / 2); tg.rotate(a); tg.drawImage(this.tip, -rw / 2, -rh / 2, rw, rh); tg.restore(); tg.globalCompositeOperation = 'source-over';
    const g = this.buf.getContext('2d'); g.save(); g.globalAlpha = op; g.drawImage(t, 0, 0, S, S, px - S / 2, py - S / 2, S, S); g.restore();
  }
  smudgeDab(px, py, s, a, rect) {
    if (!this.prevSm) { this.prevSm = { x: px, y: py }; return; }
    const S = Math.min(1024, Math.ceil(s) + 2), t = Stroke.shared('smudge', 1024, 1024), tg = t.getContext('2d');
    tg.clearRect(0, 0, S, S); tg.drawImage(this.live, this.prevSm.x - S / 2, this.prevSm.y - S / 2, S, S, 0, 0, S, S);
    tg.globalCompositeOperation = 'destination-in'; tg.drawImage(this.tip, (S - s) / 2, (S - s) / 2, s, s); tg.globalCompositeOperation = 'source-over';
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
    if (this.mask) { const t = Stroke.shared('mreg' + this.sl, this.W, this.H), tg = t.getContext('2d'); tg.save(); tg.beginPath(); tg.rect(r.x, r.y, r.w, r.h); tg.clip(); tg.clearRect(r.x, r.y, r.w, r.h); tg.drawImage(this.buf, 0, 0); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(this.mask, 0, 0); tg.restore(); src = t; }
    if (this.texAlpha) { const t = Stroke.shared('texreg' + this.sl, this.W, this.H), tg = t.getContext('2d'); tg.save(); tg.beginPath(); tg.rect(r.x, r.y, r.w, r.h); tg.clip(); tg.clearRect(r.x, r.y, r.w, r.h); tg.drawImage(src, 0, 0);
      const p = tg.createPattern(this.texAlpha, 'repeat'); p.setTransform(new DOMMatrix().scale(this.texScale)); tg.globalCompositeOperation = 'destination-out'; tg.fillStyle = p; tg.fillRect(r.x, r.y, r.w, r.h); tg.restore(); src = t; }
    lg.globalAlpha = this.opacity;
    const special = this.mode === 'dodge' || this.mode === 'burn';
    lg.globalCompositeOperation = this.mode === 'erase' ? 'destination-out' : this.mode === 'dodge' ? 'soft-light' : this.mode === 'burn' ? 'soft-light' : (this.layer.lockAlpha ? 'source-atop' : (this.blendMode || 'source-over'));
    lg.drawImage(src, 0, 0);
    if (special) { lg.globalAlpha = 1; lg.globalCompositeOperation = 'destination-in'; lg.drawImage(this.backup, 0, 0); }
    lg.restore();
  }
  applyMaskRegion(r) { // smudge respects the selection: outside it, restore the backup
    const lg = this.live.getContext('2d'), t = Stroke.shared('mreg', this.W, this.H), tg = t.getContext('2d');
    // live = live inside the mask + backup outside it
    tg.save(); tg.beginPath(); tg.rect(r.x, r.y, r.w, r.h); tg.clip(); tg.clearRect(r.x, r.y, r.w, r.h); tg.drawImage(this.backup, 0, 0); tg.globalCompositeOperation = 'destination-out'; tg.drawImage(this.mask, 0, 0); tg.restore();
    lg.save(); lg.beginPath(); lg.rect(r.x, r.y, r.w, r.h); lg.clip(); lg.globalCompositeOperation = 'destination-in'; lg.drawImage(this.mask, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.drawImage(t, 0, 0); lg.restore();
  }
  // write the result into the layer and return a history item
  end(label) {
    this.flush(); if (!this.total) return null; const r = rectClip(this.total, this.W, this.H); if (!r) return null;
    const tok = pixelsFromBackup(this.layer, this.backup, r);
    const g = this.layer.ctx; g.save(); g.clearRect(r.x, r.y, r.w, r.h); g.drawImage(this.live, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h); g.restore(); this.layer.touch();
    return endPixels(tok, label);
  }
}
const lerpN = (a, b, t) => a + (b - a) * t;

// ---------- selection masks ----------
export function newMask(W, H) { return canvas(W, H); }
// combine a new shape mask into the face selection. op: new | add | sub | int
export function combineSel(face, shapeMask, op, W, H) {
  if (op === 'new' || !face.sel) { if (op === 'sub') return; if (op === 'int' && !face.sel) return; face.sel = shapeMask; face.selRev++; return; }
  const g = face.sel.getContext('2d'); g.save();
  g.globalCompositeOperation = op === 'add' ? 'source-over' : op === 'sub' ? 'destination-out' : 'destination-in'; g.drawImage(shapeMask, 0, 0); g.restore(); face.selRev++;
  if (isEmptyMask(face.sel)) face.sel = null;
}
export function maskFromPath(W, H, pathFn, feather = 0) { const m = canvas(W, H), g = m.getContext('2d'); if (feather > 0) g.filter = `blur(${feather}px)`; g.fillStyle = '#fff'; g.beginPath(); pathFn(g); g.fill(); return m; }
export function maskFromAlphaArray(W, H, a) { const m = canvas(W, H), g = m.getContext('2d'), id = g.createImageData(W, H); const d = new Uint32Array(id.data.buffer); for (let i = 0; i < a.length; i++) if (a[i]) d[i] = (a[i] << 24) | 0xffffff; g.putImageData(id, 0, 0); return m; }
export function maskBBox(mask) { const W = mask.width, H = mask.height, d = readPixels(mask); let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) { const row = y * W * 4; for (let x = 0; x < W; x++) if (d[row + x * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; }
export function isEmptyMask(m) { return !maskBBox(m); }
export function invertMask(face, W, H) { const m = canvas(W, H), g = m.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); if (face.sel) { g.globalCompositeOperation = 'destination-out'; g.drawImage(face.sel, 0, 0); } face.sel = m; face.selRev++; }
// grow (r > 0) or shrink (r < 0) by blurring and thresholding; feather = blur only
export function morphMask(mask, r, featherOnly = false) {
  const W = mask.width, H = mask.height; if (featherOnly) { const m = canvas(W, H), g = m.getContext('2d'); g.filter = `blur(${Math.abs(r)}px)`; g.drawImage(mask, 0, 0); return m; }
  const src = r < 0 ? (() => { const c = canvas(W, H), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'destination-out'; g.drawImage(mask, 0, 0); return c; })() : mask;
  const b = canvas(W, H), bg = b.getContext('2d', { willReadFrequently: true }); bg.filter = `blur(${Math.abs(r) / 2}px)`; bg.drawImage(src, 0, 0); bg.filter = 'none';
  const id = bg.getImageData(0, 0, W, H), d = id.data; for (let i = 3; i < d.length; i += 4) { d[i] = d[i] > 6 ? 255 : 0; d[i - 3] = d[i - 2] = d[i - 1] = 255; } bg.putImageData(id, 0, 0);
  if (r >= 0) return b; const c = canvas(W, H), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'destination-out'; g.drawImage(b, 0, 0); return c;
}
// select a gun part from the template id map (all pixels of the same part colour)
export function partMask(tpl, W, H, x, y) {
  x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= H) return null; const id = tpl.idData, c = id[y * W + x]; if (!(c >>> 24)) return null;
  const a = new Uint8Array(W * H); for (let i = 0; i < a.length; i++) if (id[i] === c) a[i] = 255; return maskFromAlphaArray(W, H, a);
}
// flood fill / magic wand on RGBA data. Returns a Uint8Array alpha (0/255, or soft with antialias)
export function floodMask(data, W, H, x, y, tol = 32, contiguous = true) {
  x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= H) return null;
  const q = (y * W + x) * 4, r0 = data[q], g0 = data[q + 1], b0 = data[q + 2], a0 = data[q + 3], t = tol * 4 * 0.75;
  const near = (i) => { const k = i * 4; return Math.abs(data[k] - r0) + Math.abs(data[k + 1] - g0) + Math.abs(data[k + 2] - b0) + Math.abs(data[k + 3] - a0) <= t; };
  const out = new Uint8Array(W * H);
  if (!contiguous) { for (let i = 0; i < W * H; i++) if (near(i)) out[i] = 255; return out; }
  const st = [y * W + x]; out[y * W + x] = 255;
  while (st.length) { const i = st.pop(), xx = i % W; for (const j of [xx > 0 ? i - 1 : -1, xx < W - 1 ? i + 1 : -1, i - W, i + W]) { if (j < 0 || j >= W * H || out[j]) continue; if (near(j)) { out[j] = 255; st.push(j); } } }
  return out;
}
// fill a layer through a mask with a colour or a pattern tile
export function fillThrough(layer, mask, { color = null, pattern = null, patScale = 1, opacity = 1, blend = 'source-over', W, H }) {
  const t = Stroke.shared('fill', W, H), g = t.getContext('2d'); g.clearRect(0, 0, W, H);
  if (pattern) { const p = g.createPattern(pattern, 'repeat'); if (patScale !== 1) p.setTransform(new DOMMatrix().scale(patScale)); g.fillStyle = p; } else g.fillStyle = color;
  g.fillRect(0, 0, W, H); if (mask) { g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-over'; }
  const lg = layer.ctx; lg.save(); lg.globalAlpha = opacity; lg.globalCompositeOperation = layer.lockAlpha ? 'source-atop' : blend; lg.drawImage(t, 0, 0); lg.restore(); layer.touch();
}
// mask-clipped copy of a layer (used for copy / transform of a selection)
export function cutOut(layer, mask, W, H) { const c = canvas(W, H), g = c.getContext('2d'); g.drawImage(layer.canvas, 0, 0); if (mask) { g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0); } return c; }
export function contentBBox(cnv) { return maskBBox(cnv); }
export { hex2rgb };
