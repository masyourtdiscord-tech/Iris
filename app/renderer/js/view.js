// Viewport: pan / zoom, cached layer compositing, template overlays, and a separate overlay canvas for the
// brush cursor, marching ants and tool guides (so moving the mouse never recomposites the layers).
import { canvas, clamp } from './util.js';
import { composeFace } from './doc.js';

const styleKey = (l) => (l.style && Object.values(l.style).some(s => s && s.on) ? JSON.stringify(l.style) : '');
const sig = (layers) => layers.map(l => `${l.id}.${l.rev}.${+l.visible}.${l.opacity}.${l.blend}.${+l.clip}.${l.parent}.${l.kind}.${l.mask ? (l.maskOn ? 'M' : 'm') : ''}.${l.adj ? JSON.stringify(l.adj) : ''}.${styleKey(l)}`).join('|');

export class View {
  constructor(el, over, S) {
    this.el = el; this.over = over; this.S = S; this.g = el.getContext('2d'); this.go = over.getContext('2d');
    this.scale = 0.2; this.ox = 0; this.oy = 0; this.rot = 0; this.dpr = window.devicePixelRatio || 1;
    this.need = true; this.needOver = true; this.ants = null; this.antsKey = ''; this.phase = 0; this.mouse = null; this.lastViewChange = 0;
    this.cache = {}; this.opts = { lines: true, linesAlpha: 0.85, shade: false, shadeAlpha: 0.55, parts: false, dim: true, rulers: false, guides: true, grid: false, gridSize: 64, snap: true };
    new ResizeObserver(() => this.resize()).observe(el.parentElement); this.resize();
    const loop = () => { if (this.need) { this.need = false; this.needOver = true; this.draw(); } if (this.needOver) { this.needOver = false; this.drawOver(); } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    setInterval(() => { if (this.S.doc && this.S.doc.face.sel) { this.phase ^= 1; this.needOver = true; } }, 380);
  }
  resize() { const r = this.el.parentElement.getBoundingClientRect(); this.dpr = window.devicePixelRatio || 1; for (const c of [this.el, this.over]) { c.width = Math.max(1, Math.round(r.width * this.dpr)); c.height = Math.max(1, Math.round(r.height * this.dpr)); } this.cw = r.width; this.ch = r.height; this.antsKey = ''; this.need = true; }
  get doc() { return this.S.doc; }
  fit() { const d = this.doc; if (!d) return; const R = this.rulerPx(); const s = Math.min((this.cw - 40 - R) / d.W, (this.ch - 40 - R) / d.H); this.scale = s; this.ox = R + (this.cw - R - d.W * s) / 2; this.oy = R + (this.ch - R - d.H * s) / 2; this.changed(); }
  // view rotation turns the whole view around the screen centre; un-rotated screen = ox + x * scale
  unrot(sx, sy) { if (!this.rot) return [sx, sy]; const cx = this.cw / 2, cy = this.ch / 2, c = Math.cos(-this.rot), s = Math.sin(-this.rot), dx = sx - cx, dy = sy - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; }
  rotp(ux, uy) { if (!this.rot) return [ux, uy]; const cx = this.cw / 2, cy = this.ch / 2, c = Math.cos(this.rot), s = Math.sin(this.rot), dx = ux - cx, dy = uy - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; }
  zoomAt(f, sx, sy) { const ns = clamp(this.scale * f, 0.02, 32); const [ux, uy] = this.unrot(sx, sy); const k = ns / this.scale; this.ox = ux - (ux - this.ox) * k; this.oy = uy - (uy - this.oy) * k; this.scale = ns; this.changed(); }
  setZoom(z) { this.zoomAt(z / this.scale, this.cw / 2, this.ch / 2); }
  pan(dx, dy) { if (this.rot) { const c = Math.cos(-this.rot), s = Math.sin(-this.rot); [dx, dy] = [dx * c - dy * s, dx * s + dy * c]; } this.ox += dx; this.oy += dy; this.changed(); }
  setRotation(a) { this.rot = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); if (this.rot > Math.PI) this.rot -= Math.PI * 2; this.changed(); this.S.onViewChange && this.S.onViewChange(); }
  rulerPx() { return this.opts.rulers ? 20 : 0; }
  // applies the document transform (rotation + pan + zoom) to a 2D context drawing in CSS pixels
  docXf(g) { if (this.rot) { g.translate(this.cw / 2, this.ch / 2); g.rotate(this.rot); g.translate(-this.cw / 2, -this.ch / 2); } g.translate(this.ox, this.oy); g.scale(this.scale, this.scale); }
  changed() { this.lastViewChange = performance.now(); this.need = true; this.S.onViewChange && this.S.onViewChange(); clearTimeout(this._antsT); this._antsT = setTimeout(() => { this.needOver = true; }, 160); }
  toDoc(sx, sy) { const [ux, uy] = this.unrot(sx, sy); return [(ux - this.ox) / this.scale, (uy - this.oy) / this.scale]; }
  toScr(x, y) { return this.rotp(this.ox + x * this.scale, this.oy + y * this.scale); }
  redraw() { this.need = true; }
  redrawOver() { this.needOver = true; }
  invalidate() { this.cache = {}; this.need = true; }

  // full-resolution composite of a range of layers, rebuilt only when one of them changes
  cached(key, face, layers) {
    const d = this.doc, s = `${d.side}|${sig(layers)}`; let c = this.cache[key];
    if (!c || c.sig !== s || c.cnv.width !== d.W || c.cnv.height !== d.H) {
      const cnv = c && c.cnv.width === d.W && c.cnv.height === d.H ? c.cnv : canvas(d.W, d.H), g = cnv.getContext('2d'); g.clearRect(0, 0, d.W, d.H);
      composeFace(g, { layers }, d.W, d.H, null, null, d.W, d.H); c = this.cache[key] = { sig: s, cnv };
    }
    return c.cnv;
  }
  // template dim + lines merged into one image per side and setting
  overlayImg() { const d = this.doc, o = this.opts, st = this.stageColor(), key = `${d.side}|${o.dim}|${o.lines}|${o.linesAlpha}|${d.meta.id}|${st}`; let c = this.cache.ov;
    if (!c || c.key !== key) { const t = d.tpl[d.side], cnv = c && c.cnv.width === d.W && c.cnv.height === d.H ? c.cnv : canvas(d.W, d.H), g = cnv.getContext('2d'); g.clearRect(0, 0, d.W, d.H);
      if (o.dim) { const tmp = canvas(d.W, d.H), tg = tmp.getContext('2d'); tg.drawImage(t.outside, 0, 0); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = st; tg.fillRect(0, 0, d.W, d.H); g.globalAlpha = 0.8; g.drawImage(tmp, 0, 0); } if (o.lines) { g.globalAlpha = o.linesAlpha; g.drawImage(t.lines, 0, 0); } g.globalAlpha = 1; c = this.cache.ov = { key, cnv }; }
    return c.cnv; }

  draw() {
    const g = this.g, d = this.doc, dpr = this.dpr; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = this.stageColor(); g.fillRect(0, 0, this.el.width, this.el.height); if (!d) return;
    const s = this.scale * dpr, ox = this.ox * dpr, oy = this.oy * dpr, W = d.W, H = d.H, tpl = d.tpl[d.side], dw = W * s, dh = H * s;
    // fast filtering while painting / zooming / panning, the nice one once things rest
    const busy = !!this.S.live || performance.now() - this.lastViewChange < 160;
    g.imageSmoothingEnabled = this.scale < 2; g.imageSmoothingQuality = busy ? 'low' : 'high';
    if (busy) { clearTimeout(this._hq); this._hq = setTimeout(() => { this.need = true; }, 220); }
    if (this.rot) { g.translate(this.cw / 2 * dpr, this.ch / 2 * dpr); g.rotate(this.rot); g.translate(-this.cw / 2 * dpr, -this.ch / 2 * dpr); }
    g.save(); g.beginPath(); g.rect(ox, oy, dw, dh); g.clip(); g.fillStyle = this.checker(); g.fillRect(ox, oy, dw, dh);
    const blank = !!tpl.blank;
    if (this.opts.parts && !blank) { g.globalAlpha = 0.5; g.drawImage(tpl.id, ox, oy, dw, dh); g.globalAlpha = 1; }
    const face = d.face, live = this.S.live, L = face.layers;
    if (!live) g.drawImage(this.cached('all', face, L), ox, oy, dw, dh);
    else {
      const k = L.indexOf(live.layer), ly = live.layer;
      const simple = k >= 0 && !live.mask && ly.parent == null && !(ly.mask && ly.maskOn) && !ly.clip && !(L[k + 1] && L[k + 1].clip) && !styleKey(ly);
      if (!simple) composeFace(g, face, W, H, [s, ox, oy], live, this.el.width, this.el.height);
      else {
        if (k > 0) g.drawImage(this.cached('below', face, L.slice(0, k)), ox, oy, dw, dh);
        if (ly.visible) { g.save(); g.globalAlpha = ly.opacity; g.globalCompositeOperation = ly.blend; g.drawImage(live.canvas, ox, oy, dw, dh); g.restore(); }
        if (k < L.length - 1) { const above = L.slice(k + 1); if (above.every(a => (a.blend === 'source-over' || !a.visible) && a.kind !== 'adj')) g.drawImage(this.cached('above', face, above), ox, oy, dw, dh); else composeFace(g, { layers: above }, W, H, [s, ox, oy], null, this.el.width, this.el.height); }
      }
    }
    if (this.opts.shade && !blank) { g.globalCompositeOperation = 'multiply'; g.globalAlpha = this.opts.shadeAlpha; g.drawImage(tpl.shade, ox, oy, dw, dh); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
    if (!blank && (this.opts.dim || this.opts.lines)) g.drawImage(this.overlayImg(), ox, oy, dw, dh);
    g.restore(); g.strokeStyle = '#000'; g.lineWidth = 1; g.strokeRect(ox - 0.5, oy - 0.5, dw + 1, dh + 1);
  }
  drawOver() {
    const g = this.go, d = this.doc, dpr = this.dpr; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.over.width, this.over.height); if (!d) return;
    // marching ants: skipped while zooming / panning, rebuilt once the view rests
    if (d.face.sel && performance.now() - this.lastViewChange > 150) { this.updateAnts(); if (this.ants) g.drawImage(this.ants[this.phase], 0, 0); }
    g.save(); g.scale(dpr, dpr); this.drawGridGuides(g); const t = this.S.tool; if (t && t.overlay) t.overlay(g, this);
    if (t && t.cursorRadius && this.mouse && !this.S.hideCursor) { const r = t.cursorRadius() * this.scale;
      if (r > 1.5) { g.beginPath(); g.arc(this.mouse[0], this.mouse[1], r, 0, Math.PI * 2); g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 2.5; g.stroke(); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1; g.stroke(); }
      else { g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(this.mouse[0] - 6, this.mouse[1]); g.lineTo(this.mouse[0] + 6, this.mouse[1]); g.moveTo(this.mouse[0], this.mouse[1] - 6); g.lineTo(this.mouse[0], this.mouse[1] + 6); g.stroke(); } }
    g.restore();
  }
  // Photoshop-style light transparency checker; the pasteboard colour comes from the theme
  drawGridGuides(g) { const d = this.doc, o = this.opts;
    if (o.grid) { const step = Math.max(2, o.gridSize | 0); if (step * this.scale >= 6) { g.save(); this.docXf(g); g.beginPath(); for (let x = 0; x <= d.W; x += step) { g.moveTo(x, 0); g.lineTo(x, d.H); } for (let y = 0; y <= d.H; y += step) { g.moveTo(0, y); g.lineTo(d.W, y); } g.restore(); g.strokeStyle = 'rgba(128,160,255,.35)'; g.lineWidth = 1; g.stroke(); } }
    const G = d.guides; if (o.guides && G) { g.strokeStyle = 'rgba(0,210,255,.95)'; g.lineWidth = 1; for (const x of G.v) { const a = this.toScr(x, -1e5), b = this.toScr(x, 1e5); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); } for (const y of G.h) { const a = this.toScr(-1e5, y), b = this.toScr(1e5, y); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); } }
    if (this.S.guideDrag) { const gd = this.S.guideDrag; g.strokeStyle = 'rgba(0,210,255,.6)'; g.setLineDash([5, 4]); g.beginPath(); if (gd.dir === 'v') { g.moveTo(...this.toScr(gd.pos, -1e5)); g.lineTo(...this.toScr(gd.pos, 1e5)); } else { g.moveTo(...this.toScr(-1e5, gd.pos)); g.lineTo(...this.toScr(1e5, gd.pos)); } g.stroke(); g.setLineDash([]); }
    if (o.rulers) this.drawRulers(g); }
  drawRulers(g) { const R = 20, W = this.cw, H = this.ch; const bg = getComputedStyle(document.body).getPropertyValue('--bg1').trim() || '#424242', tx = getComputedStyle(document.body).getPropertyValue('--dim').trim() || '#aaa';
    g.fillStyle = bg; g.fillRect(0, 0, W, R); g.fillRect(0, 0, R, H); g.strokeStyle = tx; g.fillStyle = tx; g.font = '10px Segoe UI'; g.lineWidth = 1;
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000], step = steps.find(s => s * this.scale >= 60) || 5000, sub = step / 5;
    if (this.rot) { g.fillText('Görünüm döndürülmüş — cetvel düz açıda çalışır', R + 6, 14); return; }
    const [x0] = this.toDoc(R, 0), [x1] = this.toDoc(W, 0); g.beginPath(); for (let x = Math.floor(x0 / sub) * sub; x <= x1; x += sub) { const sx = Math.round(this.toScr(x, 0)[0]) + 0.5, big = Math.abs(x % step) < 1e-6; g.moveTo(sx, R); g.lineTo(sx, big ? 4 : 14); if (big) g.fillText(String(Math.round(x)), sx + 2, 10); } g.stroke();
    const [, y0] = this.toDoc(0, R), [, y1] = this.toDoc(0, H); g.beginPath(); for (let y = Math.floor(y0 / sub) * sub; y <= y1; y += sub) { const sy = Math.round(this.toScr(0, y)[1]) + 0.5, big = Math.abs(y % step) < 1e-6; g.moveTo(R, sy); g.lineTo(big ? 4 : 14, sy); if (big) { g.save(); g.translate(10, sy + 2); g.rotate(-Math.PI / 2); g.fillText(String(Math.round(y)), 0, 0); g.restore(); } } g.stroke();
    g.fillStyle = bg; g.fillRect(0, 0, R, R);
    if (this.mouse) { g.strokeStyle = '#2d8ceb'; g.beginPath(); g.moveTo(this.mouse[0] + 0.5, 0); g.lineTo(this.mouse[0] + 0.5, R); g.moveTo(0, this.mouse[1] + 0.5); g.lineTo(R, this.mouse[1] + 0.5); g.stroke(); } }
  // snapping: guides, grid lines, document edges and centre (within 8 screen px)
  snap(p) { const d = this.doc, o = this.opts; if (!o.snap || !d) return p; const tol = 8 / this.scale; let [x, y] = p, bx = null, by = null;
    const xs = [0, d.W / 2, d.W, ...(o.guides && d.guides ? d.guides.v : [])], ys = [0, d.H / 2, d.H, ...(o.guides && d.guides ? d.guides.h : [])];
    if (o.grid) { const gs = Math.max(2, o.gridSize | 0); xs.push(Math.round(x / gs) * gs); ys.push(Math.round(y / gs) * gs); }
    for (const c of xs) if (Math.abs(c - x) < tol && (bx == null || Math.abs(c - x) < Math.abs(bx - x))) bx = c; for (const c of ys) if (Math.abs(c - y) < tol && (by == null || Math.abs(c - y) < Math.abs(by - y))) by = c;
    return [bx ?? x, by ?? y]; }
  checker() { if (!this._chk) { const c = canvas(16, 16), g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#d4d4d4'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8); this._chk = this.g.createPattern(c, 'repeat'); } return this._chk; }
  stageColor() { if (!this._stage) this._stage = getComputedStyle(document.body).getPropertyValue('--stage').trim() || '#5a5a5a'; return this._stage; }
  themeChanged() { this._stage = null; this.cache.ov = null; this.need = true; }
  // marching ants: edge pixels of the selection at screen resolution, in two dash phases (only the visible part is read)
  updateAnts() {
    const d = this.doc, f = d.face, key = `${f.selRev}|${this.scale}|${this.ox}|${this.oy}|${this.rot}|${this.el.width}|${this.el.height}|${d.side}`; if (key === this.antsKey) return; this.antsKey = key;
    const w = this.el.width, hh = this.el.height, s = this.scale * this.dpr; if (!this._antsM || this._antsM.width !== w || this._antsM.height !== hh) { this._antsM = canvas(w, hh); this._antsC = [canvas(w, hh), canvas(w, hh)]; }
    const mg = this._antsM.getContext('2d', { willReadFrequently: true }); mg.setTransform(1, 0, 0, 1, 0, 0); mg.clearRect(0, 0, w, hh); mg.imageSmoothingEnabled = false; if (this.rot) { mg.translate(this.cw / 2 * this.dpr, this.ch / 2 * this.dpr); mg.rotate(this.rot); mg.translate(-this.cw / 2 * this.dpr, -this.ch / 2 * this.dpr); } mg.drawImage(f.sel, this.ox * this.dpr, this.oy * this.dpr, d.W * s, d.H * s); mg.setTransform(1, 0, 0, 1, 0, 0);
    const x0 = this.rot ? 1 : Math.max(1, Math.floor(this.ox * this.dpr)), y0 = this.rot ? 1 : Math.max(1, Math.floor(this.oy * this.dpr)), x1 = this.rot ? w - 1 : Math.min(w - 1, Math.ceil(this.ox * this.dpr + d.W * s)), y1 = this.rot ? hh - 1 : Math.min(hh - 1, Math.ceil(this.oy * this.dpr + d.H * s));
    const A = [new ImageData(w, hh), new ImageData(w, hh)]; if (x1 > x0 && y1 > y0) { const a = mg.getImageData(0, 0, w, hh).data; const on = (i) => a[i * 4 + 3] > 127;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * w + x; const v = on(i); if (!v || (on(i - 1) && on(i + 1) && on(i - w) && on(i + w))) continue;
        const ph = ((x + y) >> 2) & 1; for (let k = 0; k < 2; k++) { const c = (ph ^ k) ? 255 : 0, q = i * 4; A[k].data[q] = A[k].data[q + 1] = A[k].data[q + 2] = c; A[k].data[q + 3] = 255; } } }
    this._antsC.forEach((c, k) => c.getContext('2d').putImageData(A[k], 0, 0)); this.ants = this._antsC;
  }
}
