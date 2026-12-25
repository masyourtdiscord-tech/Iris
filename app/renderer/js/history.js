// Undo / redo. Pixel edits keep only the changed rectangle as one small canvas (the state on the other side of the step;
// the layer holds the rest), so nothing is read back from the GPU (reading a layer's pixels makes Chromium move that
// canvas to the slow software path).
import { PERF } from './perf.js';   // step / memory budget comes from the performance mode
import { canvas, release } from './util.js';
// an item that leaves the list gives back what it holds; a failing drop must not break the history
function dropItem(it) { try { if (it && typeof it.drop === 'function') it.drop(); } catch (e) { console.warn('history drop', e); } }
export class History {
  constructor(onChange) { this.items = []; this.pos = 0; this.onChange = onChange; }
  push(item) { if (!item) return; for (const it of this.items.splice(this.pos)) dropItem(it); this.items.push(item); this.pos++; this.trim(); this.onChange && this.onChange(); }
  // over the step / memory budget: drop the oldest undo steps first; redo steps (only when called outside push, e.g. after
  // the budget shrank) are dropped from the far end, never from the front, so the remaining redo chain stays valid
  trim() { let bytes = this.items.reduce((a, it) => a + (it.bytes || 0), 0);
    while (this.items.length > 1 && (this.items.length > PERF.histSteps || bytes > PERF.histBytes)) { const it = this.pos > 0 ? this.items.shift() : this.items.pop(); if (this.pos > 0) this.pos--; bytes -= it.bytes || 0; dropItem(it); }
    this.pos = Math.max(0, Math.min(this.pos, this.items.length)); }
  // one step without the change callback; pos moves only when the step ran, so a step that throws leaves pos on the state the layers are in
  _step(back) { const i = back ? this.pos - 1 : this.pos; if (i < 0 || i >= this.items.length) return false;
    try { const it = this.items[i]; if (back) it.undo(); else it.redo(); } catch (e) { console.warn(back ? 'undo' : 'redo', e); return false; }
    this.pos += back ? -1 : 1; return true; }
  undo() { const ok = this._step(true); if (ok) this.onChange && this.onChange(); return ok; }
  redo() { const ok = this._step(false); if (ok) this.onChange && this.onChange(); return ok; }
  // clamped to the existing steps: a target outside 0..length (stale history panel after trim) used to loop forever.
  // The change callback runs once at the end (not per step); a step that fails stops the walk where it is
  jump(n) { if (!Number.isFinite(n)) return; n = Math.max(0, Math.min(n, this.items.length)); const p0 = this.pos;
    while (this.pos > n && this._step(true)); while (this.pos < n && this._step(false));
    if (this.pos !== p0) this.onChange && this.onChange(); }
  clear() { const old = this.items; this.items = []; this.pos = 0; for (const it of old) dropItem(it); this.onChange && this.onChange(); }
}
function snap(src, r) { const c = canvas(r.w, r.h, 'hist'); c.getContext('2d').drawImage(src, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); return c; }
function clipRect(W, H, rect) {
  if (!rect) return { x: 0, y: 0, w: W, h: H };
  const x = Math.max(0, Math.floor(rect.x)), y = Math.max(0, Math.floor(rect.y)); const w = Math.min(W, Math.ceil(rect.x + rect.w)) - x, h = Math.min(H, Math.ceil(rect.y + rect.h)) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
// cvs(): the canvases or layers a step holds (tabs.js packs them while the project is in the background); a step that wraps another one lists that one's too
// begin a pixel edit on a layer: remember the rectangle (or whole layer) before the change
// an empty layer (no canvas yet, doc.js Layer) keeps before = null: the state before is "nothing", and putting it back is a clearRect
const isEmptyLayer = (l) => l.empty === true;
const sizeOf = (l) => (isEmptyLayer(l) ? [l.w, l.h] : [l.canvas.width, l.canvas.height]);
export function beginPixels(layer, rect = null) { const [W, H] = sizeOf(layer), r = clipRect(W, H, rect); if (!r) return null; return { layer, r, before: isEmptyLayer(layer) ? null : snap(layer.canvas, r) }; }
// begin from a backup canvas (the layer as it was), for strokes whose rectangle is only known at the end
export function pixelsFromBackup(layer, backup, rect) { const r = clipRect(layer.canvas.width, layer.canvas.height, rect); if (!r) return null; return { layer, r, before: snap(backup, r) }; }
// The item holds ONE copy: the pixels of the rectangle on the other side of the step (the before state while the step is
// done, the after state while it is undone). History is linear, so the layer's rectangle always holds the other state:
// undo / redo snapshot the layer's rectangle, put the held copy back, release it and keep the snapshot. The state lives in
// this closure (not in `this`), so callers may spread the item ({ ...it, undo() { it.undo(); ... } }) and keep drop().
// undo() while undone and redo() while done do nothing (the old item was idempotent the same way); a dropped item does nothing.
export function endPixels(tok, label, after) {
  if (!tok) return null; const { layer, r } = tok;
  /* a token ended twice must not share its copy with the first item (that one releases it on its first swap) */
  /* held may be null: the other state is an empty rectangle (the step began on an empty layer) */
  let held = tok.ended ? (tok.before ? snap(tok.before, { x: 0, y: 0, w: r.w, h: r.h }) : null) : tok.before, done = true, alive = true; tok.ended = true;
  const put = (c) => { const g = layer.ctx; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(r.x, r.y, r.w, r.h); if (c) g.drawImage(c, r.x, r.y); g.restore(); layer.touch(); after && after(); };
  const swap = () => { const cur = snap(layer.canvas, r); put(held); release(held); held = cur; done = !done; };
  return { label, bytes: r.w * r.h * 4, undo() { if (done && alive) swap(); }, redo() { if (!done && alive) swap(); }, drop() { release(held); held = null; alive = false; }, cvs: () => [held] };
}
// bytes of a layer's own bitmaps: its canvas plus its mask
export function layerBytes(l) { return l ? (l.empty ? 0 : l.canvas ? l.canvas.width * l.canvas.height * 4 : 0) + (l.mask ? l.mask.width * l.mask.height * 4 : 0) : 0; }
