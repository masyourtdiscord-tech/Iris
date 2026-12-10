// Undo / redo. Pixel edits keep only the changed rectangle (before + after) as small canvases, so nothing is read
// back from the GPU (reading a layer's pixels makes Chromium move that canvas to the slow software path).
import { PERF } from './perf.js';   // step / memory budget comes from the performance mode
export class History {
  constructor(onChange) { this.items = []; this.pos = 0; this.onChange = onChange; }
  push(item) { this.items.length = this.pos; this.items.push(item); this.pos++; this.trim(); this.onChange && this.onChange(); }
  // over the step / memory budget: drop the oldest undo steps first; redo steps (only when called outside push, e.g. after
  // the budget shrank) are dropped from the far end, never from the front, so the remaining redo chain stays valid
  trim() { let bytes = this.items.reduce((a, it) => a + (it.bytes || 0), 0);
    while (this.items.length > 1 && (this.items.length > PERF.histSteps || bytes > PERF.histBytes)) { if (this.pos > 0) { bytes -= this.items.shift().bytes || 0; this.pos--; } else bytes -= this.items.pop().bytes || 0; }
    this.pos = Math.max(0, Math.min(this.pos, this.items.length)); }
  undo() { if (!this.pos) return false; this.pos--; this.items[this.pos].undo(); this.onChange && this.onChange(); return true; }
  redo() { if (this.pos >= this.items.length) return false; this.items[this.pos].redo(); this.pos++; this.onChange && this.onChange(); return true; }
  // clamped to the existing steps: a target outside 0..length (stale history panel after trim) used to loop forever
  jump(n) { if (!Number.isFinite(n)) return; n = Math.max(0, Math.min(n, this.items.length)); while (this.pos > n) this.undo(); while (this.pos < n) this.redo(); }
  clear() { this.items = []; this.pos = 0; this.onChange && this.onChange(); }
}
function snap(src, r) { const c = document.createElement('canvas'); c.width = r.w; c.height = r.h; c.getContext('2d').drawImage(src, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); return c; }
function clipRect(W, H, rect) {
  if (!rect) return { x: 0, y: 0, w: W, h: H };
  const x = Math.max(0, Math.floor(rect.x)), y = Math.max(0, Math.floor(rect.y)); const w = Math.min(W, Math.ceil(rect.x + rect.w)) - x, h = Math.min(H, Math.ceil(rect.y + rect.h)) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
// begin a pixel edit on a layer: remember the rectangle (or whole layer) before the change
export function beginPixels(layer, rect = null) { const r = clipRect(layer.canvas.width, layer.canvas.height, rect); if (!r) return null; return { layer, r, before: snap(layer.canvas, r) }; }
// begin from a backup canvas (the layer as it was), for strokes whose rectangle is only known at the end
export function pixelsFromBackup(layer, backup, rect) { const r = clipRect(layer.canvas.width, layer.canvas.height, rect); if (!r) return null; return { layer, r, before: snap(backup, r) }; }
export function endPixels(tok, label, after) {
  if (!tok) return null; const { layer, r, before } = tok; const aft = snap(layer.canvas, r);
  const put = (c) => { const g = layer.ctx; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(r.x, r.y, r.w, r.h); g.drawImage(c, r.x, r.y); g.restore(); layer.touch(); after && after(); };
  return { label, bytes: r.w * r.h * 8, undo() { put(before); }, redo() { put(aft); } };
}
