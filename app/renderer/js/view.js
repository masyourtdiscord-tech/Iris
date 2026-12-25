// Viewport: pan / zoom, cached layer compositing, template overlays, and a separate overlay canvas for the
// brush cursor, marching ants and tool guides (so moving the mouse never recomposites the layers).
import { PERF } from './perf.js';
import { tr } from './i18n.js';
import { canvas, clamp, release } from './util.js';
import { fontFamily } from './osdep.js';
import { composeFace } from './doc.js';

/* frees a cache entry's canvases (the full-size composite and its reduced copies): only for an entry the caller has just forgotten */
const relEntry = (c) => { if (c) { release(c.cnv); if (c.lod) for (const t of c.lod) release(t); } };
/* below / above are released once no live frame has been drawn for this long (both modes) */
const BA_IDLE = 5000;
const styleKey = (l) => (l.style && Object.values(l.style).some(s => s && s.on) ? JSON.stringify(l.style) : '');
const sig = (layers) => layers.map(l => `${l.id}.${l.rev}.${+l.visible}.${l.opacity}.${l.blend}.${+l.clip}.${l.parent}.${l.kind}.${l.mask ? (l.maskOn ? 'M' : 'm') : ''}.${l.adj ? JSON.stringify(l.adj) : ''}.${styleKey(l)}`).join('|');

export class View {
  constructor(el, over, S) {
    this.el = el; this.over = over; this.S = S; this.g = el.getContext('2d'); this.go = over.getContext('2d');
    this.scale = 0.2; this.ox = 0; this.oy = 0; this.rot = 0; this.dpr = window.devicePixelRatio || 1;
    this.need = true; this.needOver = true; this.ants = null; this.antsKey = ''; this.phase = 0; this.mouse = null; this.lastViewChange = 0;
    this.cache = {}; this._st = {}; this._cDoc = null; this.opts = { lines: true, linesAlpha: 0.85, shade: false, shadeAlpha: 0.55, parts: false, dim: true, rulers: false, guides: true, grid: false, gridSize: 64, snap: true };
    /* every timer, observer and listener the view starts is kept here, so destroy() can stop them all */
    this._dead = false;
    this._ro = new ResizeObserver(() => this.resize()); this._ro.observe(el.parentElement); this.resize();
    // a new device pixel ratio (window moved to a monitor with another scaling) keeps the CSS size, so the observer above stays silent
    const dprWatch = () => { if (this._dead) return; const m = matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)'), on = () => { this._mq = null; this.resize(); dprWatch(); }; m.addEventListener('change', on, { once: true }); this._mq = { m, on }; }; dprWatch();
    const loop = () => { if (this._dead) return; if (this.need) { this.need = false; this.needOver = true; this.draw(); } if (this.needOver) { this.needOver = false; this.drawOver(); } this._raf = requestAnimationFrame(loop); }; this._raf = requestAnimationFrame(loop);
    this._antsTimer = setInterval(() => { if (this.S.doc && this.S.doc.face.sel) { this.phase ^= 1; this.needOver = true; } }, 380);
  }
  /* stops the view: the resize observer, the DPR media query, the frame loop, the marching-ants timer and the pending ants timeout; the cached composites are released */
  destroy() {
    if (this._dead) return; this._dead = true;
    if (this._ro) { this._ro.disconnect(); this._ro = null; }
    if (this._mq) { this._mq.m.removeEventListener('change', this._mq.on); this._mq = null; }
    cancelAnimationFrame(this._raf); clearInterval(this._antsTimer); clearTimeout(this._antsT);
    for (const k of Object.keys(this.cache)) { relEntry(this.cache[k]); delete this.cache[k]; }
    if (typeof this.dropSt === 'function') this.dropSt();
  }
  resize() { const r = this.el.parentElement.getBoundingClientRect(); this.dpr = window.devicePixelRatio || 1; for (const c of [this.el, this.over]) { c.width = Math.max(1, Math.round(r.width * this.dpr)); c.height = Math.max(1, Math.round(r.height * this.dpr)); } this.cw = r.width; this.ch = r.height; this.antsKey = ''; this.dropSt(); this.need = true; }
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
  invalidate() { this.dropCache(); this.need = true; }
  // forgets and frees cache entries (all of them, or the named ones); never called while a frame is being drawn from them
  dropCache(...keys) { const C = this.cache; if (!keys.length) { this.cache = {}; for (const k in C) relEntry(C[k]); return; } for (const k of keys) { const c = C[k]; if (c) { delete C[k]; relEntry(c); } } }
  // forgets and frees the static overlay bitmaps (all of them, or the named one)
  dropSt(name) { const T = this._st; if (name == null) { this._st = {}; for (const k in T) if (T[k]) release(T[k].cnv); return; } const c = T[name]; if (c) { delete T[name]; release(c.cnv); } }
  // a live frame only stamps the time; one timer releases below / above once BA_IDLE has passed without one (and nothing is live)
  liveTick() { this._liveAt = performance.now(); if (!this._baT) this._baT = setTimeout(() => this.baIdle(), BA_IDLE); }
  baIdle() { this._baT = 0; const left = BA_IDLE - (performance.now() - (this._liveAt || 0)); if (this.S.live || left > 16) { this._baT = setTimeout(() => this.baIdle(), this.S.live ? BA_IDLE : left); return; } this.dropCache('below', 'above'); }

  // full-resolution composite of a range of layers, rebuilt only when one of them changes
  cached(key, face, layers) {
    const d = this.doc, s = `${d.side}|${sig(layers)}`; let c = this.cache[key];
    if (!c || c.sig !== s || c.cnv.width !== d.W || c.cnv.height !== d.H) {
      const cnv = c && c.cnv.width === d.W && c.cnv.height === d.H ? c.cnv : canvas(d.W, d.H, 'view'), g = cnv.getContext('2d'); g.clearRect(0, 0, d.W, d.H);
      /* a composite of another size is replaced: the old one is freed (its reduced copies are handed on and re-checked by size in lodLevel) */
      if (c && c.cnv !== cnv) release(c.cnv);
      composeFace(g, { layers }, d.W, d.H, null, null, d.W, d.H); c = this.cache[key] = { sig: s, cnv, lod: (c && c.lod) || [] };
    }
    return c.cnv;
  }
  // template dim + lines merged into one image per side and setting
  // (the key holds the document size: a document of the same weapon at the other resolution must not reuse it)
  overlayImg() { const d = this.doc, o = this.opts, st = this.stageColor(), key = `${d.side}|${o.dim}|${o.lines}|${o.linesAlpha}|${d.meta.id}|${d.W}x${d.H}|${st}`; let c = this.cache.ov;
    if (!c || c.key !== key || c.cnv.width !== d.W || c.cnv.height !== d.H) { const t = d.tpl[d.side], cnv = c && c.cnv.width === d.W && c.cnv.height === d.H ? c.cnv : canvas(d.W, d.H, 'view'), g = cnv.getContext('2d'); if (c && c.cnv !== cnv) release(c.cnv); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, d.W, d.H);
      /* dim: the stage colour at 80 % with the silhouette cut out of it (destination-out of the mask), alpha 0.8 x (1 - a), made in place, no temporary document-size canvas */
      if (o.dim) { g.globalAlpha = 0.8; g.fillStyle = st; g.fillRect(0, 0, d.W, d.H); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; g.drawImage(t.mask, 0, 0, d.W, d.H); g.globalCompositeOperation = 'source-over'; } if (o.lines) { g.globalAlpha = o.linesAlpha; g.drawImage(t.lines, 0, 0); } g.globalAlpha = 1; c = this.cache.ov = { key, cnv, lod: (c && c.lod) || [] }; }
    return c.cnv; }
  // Big downscales: a cache entry (all, below, above, ov) shown at half size or less is drawn from a reduced copy, the smallest one still at or
  // above the on-screen size, with plain filtering ('high' filtering of the full-size canvas cost 150 - 160 ms per resting redraw on an Intel UHD
  // with a 5120 x 1530 document; even 'low' draws of it were slow). Above half size the full-size bitmap is drawn exactly as before.
  drawLod(g, c, s, x, y, w, h) { if (s > 0.5) { if (PERF.lightCache && c.lod && c.lod.length) { const old = c.lod; c.lod = []; c.lok = []; for (const t of old) release(t); } g.drawImage(c.cnv, x, y, w, h); return; }
    let n = 1; while (2 ** -(n + 1) >= s && n < 6) n++;
    const q = g.imageSmoothingQuality; g.imageSmoothingQuality = 'low'; g.drawImage(this.lodLevel(c, n), x, y, w, h); g.imageSmoothingQuality = q; }
  // reduced level n (1 = half, 2 = quarter ...) of a cache entry, built only when asked for, from the nearest valid finer level by halving
  // (bilinear at exactly 1 / 2 = the 2 x 2 average). c.lod holds the canvases (handed on and reused when the entry is rebuilt), c.lok which of them
  // show the entry's current picture: a rebuilt entry is a new object without lok, so a reduced copy is never stale. Hafif mode keeps one level.
  lodLevel(c, n) { const L = c.lod || (c.lod = []), ok = c.lok || (c.lok = []), lite = PERF.lightCache; let src = ok[n] && L[n];
    if (!src) { let m = n - 1; while (m > 0 && !(ok[m] && L[m])) m--; src = m ? L[m] : c.cnv; let dead = null;
      /* levels m + 1 .. n are stale or missing: a stale level of the wrong size is freed when replaced; in Hafif the unkept intermediate levels are temporaries, freed once the next level is drawn from them */
      for (let i = m + 1; i <= n; i++) { const w = Math.max(1, Math.round(src.width / 2)), h = Math.max(1, Math.round(src.height / 2)), keep = i === n || !lite; let t = keep ? L[i] : null;
        if (!t || t.width !== w || t.height !== h) { if (t) release(t); t = canvas(w, h, 'view'); } const tg = t.getContext('2d'); tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalAlpha = 1; tg.globalCompositeOperation = 'source-over'; tg.imageSmoothingEnabled = true; tg.imageSmoothingQuality = 'low'; tg.clearRect(0, 0, w, h); tg.drawImage(src, 0, 0, w, h);
        if (dead) release(dead); dead = keep ? null : t;
        if (keep) { L[i] = t; ok[i] = true; } src = t; } }
    if (lite && L.some((v, i) => v && i !== n)) { c.lod = []; c.lod[n] = src; c.lok = []; c.lok[n] = true; for (const t of L) if (t !== src) release(t); }
    return src; }

  draw() {
    const g = this.g, d = this.doc, dpr = this.dpr; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = this.stageColor(); g.fillRect(0, 0, this.el.width, this.el.height);
    // another document (or none): release the previous one's document-size composites and the selection buffers
    if (d !== this._cDoc) { this._cDoc = d; this._shP = null; this.dropCache(); this.dropSt(); this.dropAnts(); }
    if (!d) return;
    const s = this.scale * dpr, ox = this.ox * dpr, oy = this.oy * dpr, W = d.W, H = d.H, tpl = d.tpl[d.side], dw = W * s, dh = H * s;
    // fast filtering while painting / zooming / panning, the nice one once things rest
    const busy = !!this.S.live || performance.now() - this.lastViewChange < 160;
    g.imageSmoothingEnabled = this.scale < 2; g.imageSmoothingQuality = busy ? 'low' : 'high';
    // the high quality redraw waits until no stroke / float / preview is live (a redraw while live would still be the low quality one)
    if (busy) { clearTimeout(this._hq); const hq = () => { if (this.S.live) this._hq = setTimeout(hq, 220); else this.need = true; }; this._hq = setTimeout(hq, 220); }
    if (this.rot) { g.translate(this.cw / 2 * dpr, this.ch / 2 * dpr); g.rotate(this.rot); g.translate(-this.cw / 2 * dpr, -this.ch / 2 * dpr); }
    g.save(); g.beginPath(); g.rect(ox, oy, dw, dh); g.clip(); g.fillStyle = this.checker(); g.fillRect(ox, oy, dw, dh);
    const blank = !!tpl.blank;
    if (this.opts.parts && !blank) { g.globalAlpha = 0.5; g.drawImage(tpl.id, ox, oy, dw, dh); g.globalAlpha = 1; }
    const face = d.face, live = this.S.live, L = face.layers;
    // the below / above copies stay between strokes in every mode: at half size they cost about 16 MB together, while rebuilding
    // them at the start of every stroke is a visible hitch on a CPU-only PC (measured: painting 2x slower at full size without them).
    // They are released once no live frame has been drawn for BA_IDLE (liveTick / baIdle); the next stroke rebuilds them.
    if (!live) { this.cached('all', face, L); this.drawLod(g, this.cache.all, s, ox, oy, dw, dh); }
    else {
      this.liveTick(); const k = L.indexOf(live.layer), ly = live.layer;
      const simple = k >= 0 && !live.mask && ly.parent == null && !(ly.mask && ly.maskOn) && !ly.clip && !(L[k + 1] && L[k + 1].clip) && !styleKey(ly);
      if (!simple) composeFace(g, face, W, H, [s, ox, oy], live, this.el.width, this.el.height);
      else {
        if (k > 0) { this.cached('below', face, L.slice(0, k)); this.drawLod(g, this.cache.below, s, ox, oy, dw, dh); }
        if (ly.visible) { g.save(); g.globalAlpha = ly.opacity; g.globalCompositeOperation = ly.blend; g.drawImage(live.canvas, ox, oy, dw, dh); g.restore(); }
        if (k < L.length - 1) { const above = L.slice(k + 1); if (above.every(a => (a.blend === 'source-over' || !a.visible) && a.kind !== 'adj')) { this.cached('above', face, above); this.drawLod(g, this.cache.above, s, ox, oy, dw, dh); } else composeFace(g, { layers: above }, W, H, [s, ox, oy], null, this.el.width, this.el.height); }
      }
    }
    /* shade on demand: loaded on first use (a redraw follows), drawn once it is there; in Hafif it is released when the option is off */
    if (this.opts.shade && !blank) { if (tpl.shade) { g.globalCompositeOperation = 'multiply'; g.globalAlpha = this.opts.shadeAlpha; g.drawImage(tpl.shade, ox, oy, dw, dh); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; } else this.needShade(d, d.side); }
    else if (!blank && PERF.mode === 'hafif' && (d.tpl.L.shade || d.tpl.R.shade) && typeof d.dropShade === 'function') { this._shP = null; d.dropShade(); }
    if (!blank && (this.opts.dim || this.opts.lines)) { this.overlayImg(); this.drawLod(g, this.cache.ov, s, ox, oy, dw, dh); }
    g.restore(); g.strokeStyle = '#000'; g.lineWidth = 1; g.strokeRect(ox - 0.5, oy - 0.5, dw + 1, dh + 1);
  }
  // asks doc.js for one side's shade once (no new request while one is pending) and redraws when it arrives; a failed load (or one that left
  // no shade) keeps the request marked, so it is not retried every frame (a new document, a new template set, the other side's request or
  // dropShade, which discards a pending load, clears the mark)
  needShade(d, side) { const P = this._shP, t = d.tpl[side]; if (P && P.d === d && P.s === side && P.t === t) return; if (typeof d.ensureShade !== 'function') return; const me = this._shP = { d, s: side, t };
    let p; try { p = d.ensureShade(side); } catch (e) { console.warn('shade', e); return; }
    Promise.resolve(p).then(() => { if (this._shP === me && d.tpl && d.tpl[side] && d.tpl[side].shade) this._shP = null; this.need = true; }, (e) => console.warn('shade', e)); }
  drawOver() {
    const g = this.go, d = this.doc, dpr = this.dpr; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.over.width, this.over.height); if (!d) { this.dropSt(); return; }
    // marching ants: skipped while zooming / panning, rebuilt once the view rests; no selection: its three screen-size buffers are released
    if (d.face.sel && performance.now() - this.lastViewChange > 150) { this.updateAnts(); if (this.ants) g.drawImage(this.ants[this.phase], 0, 0); } else if (!d.face.sel && this._antsM) this.dropAnts();
    g.save(); g.scale(dpr, dpr); this.drawGridGuides(g); const t = this.S.tool; if (t && t.overlay) t.overlay(g, this);
    if (t && t.cursorRadius && this.mouse && !this.S.hideCursor) { const r = t.cursorRadius() * this.scale;
      if (r > 1.5) { g.beginPath(); g.arc(this.mouse[0], this.mouse[1], r, 0, Math.PI * 2); g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 2.5; g.stroke(); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1; g.stroke(); }
      else { g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(this.mouse[0] - 6, this.mouse[1]); g.lineTo(this.mouse[0] + 6, this.mouse[1]); g.moveTo(this.mouse[0], this.mouse[1] - 6); g.lineTo(this.mouse[0], this.mouse[1] + 6); g.stroke(); } }
    g.restore();
  }
  // Photoshop-style light transparency checker; the pasteboard colour comes from the theme
  // The static part (grid lines; ruler bands with ticks and numbers) is kept in device-pixel bitmaps that are repainted only
  // when the view, the canvas size, the pixel ratio, the document size, the options, the theme or the language change; every
  // overlay frame (each mouse move) then copies them and draws only the guides and the mouse marker. g is the overlay context
  // scaled by the pixel ratio (drawOver); any other context gets the direct drawing.
  drawGridGuides(g) { const d = this.doc, o = this.opts, fast = g === this.go;
    if (o.grid) { const step = Math.max(2, o.gridSize | 0); if (step * this.scale >= 6) {
      if (!fast) this.gridLines(g, step);
      else { const dpr = this.dpr, w = this.over.width, h = this.over.height, m = Math.ceil(dpr) + 2; let bx = 0, by = 0, ex = w, ey = h;
        /* unrotated: only the document's box on screen holds grid pixels */
        if (!this.rot) { bx = clamp(Math.floor(this.ox * dpr) - m, 0, w); by = clamp(Math.floor(this.oy * dpr) - m, 0, h); ex = clamp(Math.ceil((this.ox + d.W * this.scale) * dpr) + m, 0, w); ey = clamp(Math.ceil((this.oy + d.H * this.scale) * dpr) + m, 0, h); }
        this.blitStatic(g, 'grid', `${step}|${this.scale}|${this.ox}|${this.oy}|${this.rot}|${this.cw}|${this.ch}|${dpr}|${w}|${h}|${d.W}|${d.H}|${bx},${by},${ex},${ey}`, bx, by, ex - bx, ey - by, (cg) => this.gridLines(cg, step));
        /* the state the direct drawing leaves on g (what is drawn after it inherits it) */
        g.strokeStyle = 'rgba(128,160,255,.35)'; g.lineWidth = 1; } } }
    if (!o.grid && this._st.grid) this.dropSt('grid');
    const G = d.guides; if (o.guides && G) { g.strokeStyle = 'rgba(0,210,255,.95)'; g.lineWidth = 1; for (const x of G.v) { const a = this.toScr(x, -1e5), b = this.toScr(x, 1e5); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); } for (const y of G.h) { const a = this.toScr(-1e5, y), b = this.toScr(1e5, y); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); } }
    if (this.S.guideDrag) { const gd = this.S.guideDrag; g.strokeStyle = 'rgba(0,210,255,.6)'; g.setLineDash([5, 4]); g.beginPath(); if (gd.dir === 'v') { g.moveTo(...this.toScr(gd.pos, -1e5)); g.lineTo(...this.toScr(gd.pos, 1e5)); } else { g.moveTo(...this.toScr(-1e5, gd.pos)); g.lineTo(...this.toScr(1e5, gd.pos)); } g.stroke(); g.setLineDash([]); }
    if (o.rulers) this.drawRulers(g); else if (this._st.rTop || this._st.rLeft) { this.dropSt('rTop'); this.dropSt('rLeft'); } }
  // grid lines of the document as one path, stroked 1 CSS pixel wide
  gridLines(g, step) { const d = this.doc; g.save(); this.docXf(g); g.beginPath(); for (let x = 0; x <= d.W; x += step) { g.moveTo(x, 0); g.lineTo(x, d.H); } for (let y = 0; y <= d.H; y += step) { g.moveTo(0, y); g.lineTo(d.W, y); } g.restore(); g.strokeStyle = 'rgba(128,160,255,.35)'; g.lineWidth = 1; g.stroke(); }
  // a cached device-pixel bitmap of a part of the overlay at (bx, by), w x h: painted (in CSS pixels, like drawOver) only when key changes, then copied 1:1; a big enough bitmap is reused
  blitStatic(g, name, key, bx, by, w, h, paint) { if (w <= 0 || h <= 0) return; let c = this._st[name];
    if (!c || c.key !== key || c.cnv.width < w || c.cnv.height < h) { const cnv = c && c.cnv.width >= w && c.cnv.height >= h ? c.cnv : canvas(w, h, 'view'), cg = cnv.getContext('2d'); if (c && c.cnv !== cnv) release(c.cnv); cg.setTransform(1, 0, 0, 1, 0, 0); cg.clearRect(0, 0, w, h); cg.setTransform(this.dpr, 0, 0, this.dpr, -bx, -by); paint(cg); c = this._st[name] = { key, cnv }; }
    /* the bitmap may be larger than the box (reused while zooming / panning): copy only the w x h part in use */
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c.cnv, 0, 0, w, h, bx, by, w, h); g.restore(); }
  drawRulers(g) { const R = 20;
    // theme colours are read once per theme (getComputedStyle on every overlay frame forced a style recalc: hover fell to ~70 fps)
    if (!this._rc) { const cs = getComputedStyle(document.body); this._rc = { bg: cs.getPropertyValue('--bg1').trim() || '#424242', tx: cs.getPropertyValue('--dim').trim() || '#aaa' }; } const bg = this._rc.bg, tx = this._rc.tx;
    if (g !== this.go) this.rulerBands(g);
    else { const dpr = this.dpr, w = this.over.width, h = this.over.height, rp = Math.ceil(R * dpr), note = this.rot ? tr('Görünüm döndürülmüş — cetvel düz açıda çalışır') : '';
      /* two strips that do not overlap (top: full width; left: below it) instead of a screen-size bitmap; a rotated view shows only the note */
      const key = `${this.rot ? 'rot|' + note : `${this.scale}|${this.ox}|${this.oy}`}|${this.cw}|${this.ch}|${dpr}|${w}|${h}|${bg}|${tx}`;
      this.blitStatic(g, 'rTop', key, 0, 0, w, Math.min(h, rp), (cg) => this.rulerBands(cg, Infinity, rp / dpr + 100));
      this.blitStatic(g, 'rLeft', key, 0, rp, Math.min(w, rp), h - rp, (cg) => this.rulerBands(cg, rp / dpr + 4, Infinity));
      /* the state the direct drawing leaves on g */
      g.strokeStyle = tx; g.fillStyle = this.rot ? tx : bg; g.font = '10px ' + fontFamily('Segoe UI'); g.lineWidth = 1; }
    if (this.rot) return;
    if (this.mouse) { g.strokeStyle = '#2d8ceb'; g.beginPath(); g.moveTo(this.mouse[0] + 0.5, 0); g.lineTo(this.mouse[0] + 0.5, R); g.moveTo(0, this.mouse[1] + 0.5); g.lineTo(R, this.mouse[1] + 0.5); g.stroke(); } }
  // the ruler bands with their ticks and numbers (no mouse marker). mx / my: ticks past this CSS x (top ruler) / y (left
  // ruler) are skipped; only used for the cached strips, which those ticks can not reach
  rulerBands(g, mx = Infinity, my = Infinity) { const R = 20, W = this.cw, H = this.ch, bg = this._rc.bg, tx = this._rc.tx;
    g.fillStyle = bg; g.fillRect(0, 0, W, R); g.fillRect(0, 0, R, H); g.strokeStyle = tx; g.fillStyle = tx; g.font = '10px ' + fontFamily('Segoe UI'); g.lineWidth = 1;
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000], step = steps.find(s => s * this.scale >= 60) || 5000, sub = step / 5;
    if (this.rot) { g.fillText(tr('Görünüm döndürülmüş — cetvel düz açıda çalışır'), R + 6, 14); return; }
    const [x0] = this.toDoc(R, 0), [x1] = this.toDoc(Math.min(W, mx), 0); g.beginPath(); for (let x = Math.floor(x0 / sub) * sub; x <= x1; x += sub) { const sx = Math.round(this.toScr(x, 0)[0]) + 0.5, big = Math.abs(x % step) < 1e-6; g.moveTo(sx, R); g.lineTo(sx, big ? 4 : 14); if (big) g.fillText(String(Math.round(x)), sx + 2, 10); } g.stroke();
    const [, y0] = this.toDoc(0, R), [, y1] = this.toDoc(0, Math.min(H, my)); g.beginPath(); for (let y = Math.floor(y0 / sub) * sub; y <= y1; y += sub) { const sy = Math.round(this.toScr(0, y)[1]) + 0.5, big = Math.abs(y % step) < 1e-6; g.moveTo(R, sy); g.lineTo(big ? 4 : 14, sy); if (big) { g.save(); g.translate(10, sy + 2); g.rotate(-Math.PI / 2); g.fillText(String(Math.round(y)), 0, 0); g.restore(); } } g.stroke();
    g.fillStyle = bg; g.fillRect(0, 0, R, R); }
  // snapping: guides, grid lines, document edges and centre (within 8 screen px)
  snap(p) { const d = this.doc, o = this.opts; if (!o.snap || !d) return p; const tol = 8 / this.scale; let [x, y] = p, bx = null, by = null;
    const xs = [0, d.W / 2, d.W, ...(o.guides && d.guides ? d.guides.v : [])], ys = [0, d.H / 2, d.H, ...(o.guides && d.guides ? d.guides.h : [])];
    if (o.grid) { const gs = Math.max(2, o.gridSize | 0); xs.push(Math.round(x / gs) * gs); ys.push(Math.round(y / gs) * gs); }
    for (const c of xs) if (Math.abs(c - x) < tol && (bx == null || Math.abs(c - x) < Math.abs(bx - x))) bx = c; for (const c of ys) if (Math.abs(c - y) < tol && (by == null || Math.abs(c - y) < Math.abs(by - y))) by = c;
    return [bx ?? x, by ?? y]; }
  checker() { if (!this._chk) { const c = canvas(16, 16, 'view'), g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#d4d4d4'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8); this._chk = this.g.createPattern(c, 'repeat'); } return this._chk; }
  stageColor() { if (!this._stage) this._stage = getComputedStyle(document.body).getPropertyValue('--stage').trim() || '#5a5a5a'; return this._stage; }
  themeChanged() { this._stage = null; this._rc = null; this.dropCache('ov'); this.dropSt(); this.need = true; }
  // marching ants: edge pixels of the selection at screen resolution, in two dash phases (only the visible part is read)
  updateAnts() {
    const d = this.doc, f = d.face, key = `${f.selRev}|${this.scale}|${this.ox}|${this.oy}|${this.rot}|${this.el.width}|${this.el.height}|${d.side}`; if (key === this.antsKey) return; this.antsKey = key;
    const w = this.el.width, hh = this.el.height, s = this.scale * this.dpr; if (!this._antsM || this._antsM.width !== w || this._antsM.height !== hh) { this.dropAnts(); this.antsKey = key; this._antsM = canvas(w, hh, 'view'); this._antsC = [canvas(w, hh, 'view'), canvas(w, hh, 'view')]; }
    const mg = this._antsM.getContext('2d', { willReadFrequently: true }); mg.setTransform(1, 0, 0, 1, 0, 0); mg.clearRect(0, 0, w, hh); mg.imageSmoothingEnabled = false; if (this.rot) { mg.translate(this.cw / 2 * this.dpr, this.ch / 2 * this.dpr); mg.rotate(this.rot); mg.translate(-this.cw / 2 * this.dpr, -this.ch / 2 * this.dpr); } mg.drawImage(f.sel, this.ox * this.dpr, this.oy * this.dpr, d.W * s, d.H * s); mg.setTransform(1, 0, 0, 1, 0, 0);
    const x0 = this.rot ? 1 : Math.max(1, Math.floor(this.ox * this.dpr)), y0 = this.rot ? 1 : Math.max(1, Math.floor(this.oy * this.dpr)), x1 = this.rot ? w - 1 : Math.min(w - 1, Math.ceil(this.ox * this.dpr + d.W * s)), y1 = this.rot ? hh - 1 : Math.min(hh - 1, Math.ceil(this.oy * this.dpr + d.H * s));
    // only the box x0 - 1 .. x1, y0 - 1 .. y1 (the scanned pixels and their neighbours) is read and written
    const bx = x0 - 1, by = y0 - 1, bw = Math.max(1, x1 - x0 + 2), bh = Math.max(1, y1 - y0 + 2);
    const A = [new ImageData(bw, bh), new ImageData(bw, bh)]; if (x1 > x0 && y1 > y0) { const a = mg.getImageData(bx, by, bw, bh).data; const on = (i) => a[i * 4 + 3] > 127;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y - by) * bw + (x - bx); const v = on(i); if (!v || (on(i - 1) && on(i + 1) && on(i - bw) && on(i + bw))) continue;
        const ph = ((x + y) >> 2) & 1; for (let k = 0; k < 2; k++) { const c = (ph ^ k) ? 255 : 0, q = i * 4; A[k].data[q] = A[k].data[q + 1] = A[k].data[q + 2] = c; A[k].data[q + 3] = 255; } } }
    this._antsC.forEach((c, k) => { const cg = c.getContext('2d'); cg.clearRect(0, 0, w, hh); cg.putImageData(A[k], bx, by); }); this.ants = this._antsC;
  }
  // releases the marching-ants buffers (three screen-size canvases); updateAnts makes them again when needed
  dropAnts() { const m = this._antsM, a = this._antsC; this._antsM = null; this._antsC = null; this.ants = null; this.antsKey = ''; release(m); if (a) release(...a); }
}
