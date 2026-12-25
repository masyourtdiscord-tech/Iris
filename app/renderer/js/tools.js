// All tools. Each tool: { id, name, key, icon, opts: [...], down(e,p), move(e,p), up(e,p), overlay(g,view), cursorRadius() }
import { canvas, release, clamp, toast, hex2rgb, readPixels } from './util.js';
import { Stroke, maskFromPath, partMask, floodMask, maskFromAlphaArray, fillThrough, drawLocked, selBox, padBox } from './paint.js';
import { beginPixels, endPixels } from './history.js';
import { MATERIALS } from './doc.js';

const ICON = {
  move: '<path d="M12 2l3 3h-2v6h6V9l3 3-3 3v-2h-6v6h2l-3 3-3-3h2v-6H5v2l-3-3 3-3v2h6V5H9z"/>',
  marquee: '<rect x="4" y="5" width="16" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2"/>',
  lasso: '<path d="M12 4c5 0 8 2.5 8 5.5S16.5 15 12 15c-1.6 0-3-.3-4.2-.8L6 18l-1-1 1.7-3.4C5 12.6 4 11.1 4 9.5 4 6.5 7 4 12 4z" fill="none" stroke="currentColor" stroke-width="2"/>',
  wand: '<path d="M4 20l10-10 2 2L6 22zM15 3l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM20 9l.6 1.4L22 11l-1.4.6L20 13l-.6-1.4L18 11l1.4-.6z"/>',
  crop: '',
  eyedropper: '<path d="M19.4 4.6a2 2 0 00-2.8 0l-2.3 2.3-1.4-1.4-1.4 1.4 1.4 1.4L5 16.2V19h2.8l7.9-7.9 1.4 1.4 1.4-1.4-1.4-1.4 2.3-2.3a2 2 0 000-2.8z"/>',
  brush: '<path d="M20.7 3.3a1 1 0 00-1.4 0L10 12.6l1.4 1.4 9.3-9.3a1 1 0 000-1.4zM8.5 14c-2 0-3.5 1.5-3.5 3.5 0 1-.8 1.9-2 2 1 1 2.3 1.5 3.5 1.5 2.5 0 4.5-2 4.5-4.5 0-.9-.3-1.7-.9-2.3z"/>',
  clone: '<path d="M9 3h6v4h-2v2h5l2 4v2H4v-2l2-4h5V7H9zM5 17h14v4H5z"/>',
  eraser: '<path d="M15.1 3.6l5.3 5.3a2 2 0 010 2.8L12 20H6.5l-3-3a2 2 0 010-2.8l8.8-8.8a2 2 0 012.8 0zM6 13.5l4.5 4.5h1l2.5-2.5L9.5 11z"/>',
  gradient: '<defs><linearGradient id="{gid}"><stop offset="0" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><rect x="3" y="5" width="18" height="14" rx="2" fill="url(#{gid})" stroke="currentColor"/>',
  bucket: '<path d="M10 2l8 8-7 7-7-7 4-4-2-2zm9 11s2 2.3 2 3.5a2 2 0 01-4 0c0-1.2 2-3.5 2-3.5zM5 10h11L11 15z"/>',
  smudge: '<path d="M9 3c1 0 2 1 2 2v5l1-1c.8-.8 2-.8 2.8 0L16 10c.8.8.8 2 0 2.8L11 18H7l-3-3V8c0-1 1-2 2-2s2 1 2 2V5c0-1 .5-2 1-2z"/>',
  dodge: '<circle cx="9" cy="9" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12.5 12.5L20 20" stroke="currentColor" stroke-width="2.5"/>',
  text: '<path d="M5 4h14v4h-2V6h-4v12h2v2H9v-2h2V6H7v2H5z"/>',
  shape: '<rect x="3" y="3" width="11" height="11" rx="1"/><circle cx="16" cy="16" r="5" fill="none" stroke="currentColor" stroke-width="2"/>',
  hand: '<path d="M8 11V5a1.5 1.5 0 013 0v5V4a1.5 1.5 0 013 0v6V5a1.5 1.5 0 013 0v7-3a1.5 1.5 0 013 0v6c0 4-3 7-7 7h-1c-2.2 0-3.6-.9-4.8-2.4L4 15c-.7-.9-.5-2.1.4-2.6.8-.4 1.7-.2 2.3.5L8 14z"/>',
  pen: '<path d="M12 2l3.5 7.5L13 21h-2L8.5 9.5zM12 9.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z"/>',
  rotate: '<path d="M12 4a8 8 0 107.4 5h-2.2A6 6 0 1112 6v3l4-4-4-4z"/>',
  zoom: '<circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14.5 14.5L20 20" stroke="currentColor" stroke-width="2.5"/><path d="M7 10h6M10 7v6" stroke="currentColor" stroke-width="2"/>',
};
/* an icon with its own <defs> (the gradient) gets a fresh id on every copy: the same id twice in the page made the second copy paint with the first one's gradient (or nothing once that was removed) */
let iconSeq = 0;
export const iconSvg = (id) => { const s = ICON[id] || '', gid = s.includes('{gid}') ? 'icg' + (++iconSeq) : ''; return `<svg viewBox="0 0 24 24" fill="currentColor">${gid ? s.replace(/\{gid\}/g, gid) : s}</svg>`; };
const selOp = (e, def) => (e.shiftKey && e.altKey) ? 'int' : e.shiftKey ? 'add' : e.altKey ? 'sub' : def;
const pressureOf = (e) => (e.pointerType === 'pen' ? (e.pressure || 0.5) : 1);
/* click counter for double-clicks: Electron's pointerdown always reports e.detail = 0, so a down within 400 ms and 5 screen px of the last one counts as the next click */
const clickCounter = () => { let t = -1e9, x = 0, y = 0, n = 0; return (e) => { const now = e.timeStamp || performance.now(), ex = e.offsetX || 0, ey = e.offsetY || 0; n = now - t < 400 && Math.hypot(ex - x, ey - y) < 5 ? n + 1 : 1; t = now; x = ex; y = ey; return Math.max(n, e.detail || 0); }; };

export function makeTools(S) {
  const T = {};
  const doc = () => S.doc, face = () => S.doc.face, layer = () => S.doc.layer;
  const editable = (needPixels = true) => { const l = layer(); if (!l) return false; if (l.locked) { toast('Katman kilitli (Katmanlar panelinden kilidi aç).'); return false; } if (!l.visible) { toast('Katman gizli: önce göz simgesini aç.'); return false; }
    if (S.maskTarget()) return true;
    if (needPixels && l.kind === 'group') { toast('Grup seçili: içindeki bir katmanı seç ya da grubun maskesine boya.'); return false; } if (needPixels && l.kind === 'adj') { toast('Ayarlama katmanına boyanmaz; maskesine boyayabilirsin (Katman → Maske ekle).'); return false; }
    if (needPixels && l.text) { toast('Metin katmanı: boyamak için sağ tık → Rasterleştir.'); return false; } return true; };
  // painting target: the layer, or its mask while the mask is being edited (black hides, white shows)
  const target = () => S.maskTarget() || layer();
  const lum = (hx) => { const [r, g, b] = hex2rgb(hx); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };
  const tpl = () => S.doc.tpl[S.doc.side];
  const effectiveMask = (x, y, partLock) => { let m = face().sel; if (partLock) { const pm = partMask(tpl(), doc().W, doc().H, x, y); if (pm) { if (m) { const g = pm.getContext('2d'); g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0); } m = pm; } } return m; };

  // ---------- painting tools ----------
  function paintTool(id, name, key, mode, extra = {}) {
    const o = S.opts[id]; let st = null, st2 = null, sp = null, target = null, lastEnd = null, line = null; const addBoth = (x, y, p) => { st.add(x, y, p); if (st2) st2.add(doc().W - x, y, p); };
    return {
      id, name, key, icon: extra.icon || id, mode,
      /* 'Parçaya kilitle' right after the size: the most used option on a skin stays in view on a narrow window */
      opts: [ { k: 'brush', type: 'brush' }, { k: 'size', label: 'Boyut', type: 'range', min: 1, max: 1500, unit: 'px', log: true }, { k: 'partLock', label: 'Parçaya kilitle', type: 'check', tip: 'Fırça sadece boyamaya başladığın silah parçasının içinde kalır' },
        ...(mode === 'brush' ? [{ k: 'source', type: 'seg', options: [['fg', 'Renk'], ['pattern', 'Desen'], ['tint', 'Desen + renk']], tip: 'Fırça neyle boyar: ön plan rengi, Desenler panelinde seçili desen (kendi renkleriyle) ya da ön plan rengiyle boyanmış desen' },
          { k: 'patScale', label: 'Desen ölçeği', type: 'range', min: 10, max: 800, unit: '%' }, { k: 'patAngle', label: 'Desen açısı', type: 'range', min: -180, max: 180, unit: '°' }, { type: 'buttons', items: [['🎲 Rastgele yerleşim', 'patShuffle']] }] : []),
        /* brush material: the stroke goes to this face's layer of that material (made on first use), so one brush paints chrome, gold or glow */
        ...(mode === 'brush' ? [{ k: 'mat', type: 'select', label: 'Malzeme', tip: 'Seçilirse fırça o malzemenin katmanına boyar (yoksa açar): aynı fırçayla krom, altın ya da ışıyan boya', options: [['', 'Katmanınki'], ...Object.keys(MATERIALS).filter(k => k !== 'custom').map(k => [k, MATERIALS[k].label])] }] : []),
        ...(mode === 'brush' ? [{ k: 'blendMode', type: 'select', label: 'Mod', options: [['source-over', 'Normal'], ['multiply', 'Çoğalt'], ['screen', 'Ekran'], ['overlay', 'Bindirme'], ['soft-light', 'Yumuşak Işık'], ['hard-light', 'Sert Işık'], ['color-dodge', 'Renk Soldurma'], ['color-burn', 'Renk Yakma'], ['darken', 'Koyulaştır'], ['lighten', 'Açıklaştır'], ['difference', 'Fark'], ['hue', 'Ton'], ['saturation', 'Doygunluk'], ['color', 'Renk'], ['luminosity', 'Parlaklık']] }] : []),
        ...(mode === 'smudge' ? [{ k: 'strength', label: 'Güç', type: 'range', min: 1, max: 100, unit: '%' }] : [{ k: 'opacity', label: 'Opaklık', type: 'range', min: 1, max: 100, unit: '%' }, { k: 'flow', label: 'Akış', type: 'range', min: 1, max: 100, unit: '%' }]),
        { k: 'smoothing', label: 'Yumuşatma', type: 'range', min: 0, max: 100, unit: '%' },
        ...(['brush', 'erase', 'dodge', 'burn'].includes(mode) ? [{ k: 'sym', type: 'select', label: 'Simetri', options: [['none', 'Yok'], ['x', 'Yatay (bu yüzde)'], ['face', 'Diğer yüze de'], ['both', 'İkisi']] }] : []),
        ...(extra.opts || []) ],
      cursorRadius: () => o.size / 2,
      overlay(g, v) { if (!line) return; const [ax, ay] = v.toScr(...line.a), [bx, by] = v.toScr(...line.b); g.save(); g.lineCap = 'round'; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = Math.max(3, o.size * v.scale) + 2; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.strokeStyle = mode === 'erase' ? 'rgba(255,255,255,.6)' : S.fg; g.globalAlpha = 0.75; g.lineWidth = Math.max(1, o.size * v.scale); g.stroke(); g.restore(); },
      down(e, [x, y]) {
        /* a line left over from a drag that never got its pointerup (tool switched, capture lost) must not hijack this one */
        if (line) { line = null; S.view.redrawOver(); }
        if (e.ctrlKey && !e.altKey) { if (!editable()) return; if (mode === 'clone' && !S.cloneSrc) { toast('Önce Alt + tık ile kaynak noktası seç.'); return; } line = { a: [x, y], b: [x, y], p: pressureOf(e), pt: e.pointerType }; S.view.redrawOver(); return; }
        this.begin(e, [x, y]);
      },
      onKey(e) { if (line && e.key === 'Escape') { line = null; S.view.redrawOver(); return true; } },
      /* ends whatever is in progress (for a tool switch in the middle of a drag): drops a pending Ctrl line, commits a stroke */
      abort() { if (line) { line = null; S.view.redrawOver(); } if (st) this.up(); },
      begin(e, [x, y]) {
        if (mode === 'clone' && e.altKey) { S.cloneSrc = [x, y]; S.cloneOff = null; toast('Kaynak noktası seçildi. Şimdi boyayarak kopyala.'); return; }
        if (mode === 'brush' && o.mat && MATERIALS[o.mat] && !S.maskTarget() && !doc().meta.custom) S.matLayer(o.mat);
        if (!editable()) return; if (mode === 'clone' && !S.cloneSrc) { toast('Önce Alt + tık ile kaynak noktası seç.'); return; }
        const brush = S.brushOf(id); const p = pressureOf(e);
        let cloneOffset = null; if (mode === 'clone') { if (!S.cloneOff || !o.aligned) S.cloneOff = [S.cloneSrc[0] - x, S.cloneSrc[1] - y]; cloneOffset = S.cloneOff; }
        /* on a mask the brush moves the mask towards the colour's grey (mode 'mask': 50 % grey half-hides); the eraser reveals (white) */
        const mt = S.maskTarget(); let smode = mode === 'brush' ? 'paint' : mode, scol = S.fg, maskLum = 1;
        if (mt) { if (mode === 'brush') { smode = 'mask'; scol = '#ffffff'; maskLum = lum(S.fg); } else if (mode === 'erase') { smode = 'paint'; scol = '#ffffff'; } }
        const sopts = { doc: doc(), layer: mt || layer(), brush, size: o.size, opacity: (o.opacity ?? 100) / 100, flow: (o.flow ?? 100) / 100, color: scol, mode: smode, maskLum, mask: effectiveMask(x, y, o.partLock), cloneOffset, strength: (o.strength ?? 60) / 100, blendMode: !mt && mode === 'brush' ? (o.blendMode || 'source-over') : 'source-over', bg: S.bg, texTile: brush.texture ? (S.patterns.find(p => p.id === brush.texture) || {}).tile : null,
          /* pattern paint: not on a mask (masks take grey values), and the % is relative to the full-size texture like the bucket's */
          patTile: !mt && mode === 'brush' && (o.source === 'pattern' || o.source === 'tint') && S.pattern ? S.pattern.tile : null, patTint: o.source === 'tint', patScale: (o.patScale ?? 100) / 100 * (doc().res || 1), patAngle: o.patAngle || 0, patOx: (o.patOx || 0) * (doc().res || 1), patOy: (o.patOy || 0) * (doc().res || 1) };
        st = new Stroke(sopts); st.__opts = sopts;
        st.mirrorX = (o.sym === 'x' || o.sym === 'both'); st2 = null;
        // live symmetry onto the other face: same physical spot, mirrored page (x -> W - x), on that face's active layer
        if (!mt && (o.sym === 'face' || o.sym === 'both') && !doc().meta.custom) { const D = doc(), of = D.faces[D.side === 'L' ? 'R' : 'L'], OL = mode === 'brush' && o.mat && MATERIALS[o.mat] ? S.matLayer(o.mat, of) : of.layer;
          if (OL && (OL.kind || 'pixel') === 'pixel' && !OL.locked && !OL.text) { st2 = new Stroke({ ...st.__opts, doc: D, layer: OL, mask: null, slot: '2' }); st2.mirrorX = st.mirrorX; st2.flipX = true; } }
        S.live = mt ? { layer: layer(), canvas: layer().canvas, mask: st.live } : st.liveLayer;
        if (e.shiftKey && lastEnd && lastEnd[2].deref() === doc() && lastEnd[3] === doc().side) { addBoth(lastEnd[0], lastEnd[1], p); addBoth(x, y, p); }
        else addBoth(x, y, p);
        sp = [x, y]; target = [x, y, p]; S.view.redraw();
      },
      move(e, [x, y]) {
        if (line) { if (!e.buttons) { line = null; S.view.redrawOver(); return; } let bx = x, by = y; if (e.shiftKey) { const a = Math.atan2(y - line.a[1], x - line.a[0]), r = Math.hypot(x - line.a[0], y - line.a[1]), s = Math.round(a / (Math.PI / 4)) * (Math.PI / 4); bx = line.a[0] + Math.cos(s) * r; by = line.a[1] + Math.sin(s) * r; } line.b = [bx, by]; S.view.redrawOver(); return; }
        if (!st) return; const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; const k = 1 - clamp(o.smoothing / 100) * 0.88;
        for (const ev of (evs.length ? evs : [e])) { const [dx, dy] = S.view.toDoc(ev.offsetX, ev.offsetY); target = [dx, dy, pressureOf(ev)]; sp = [sp[0] + (dx - sp[0]) * k, sp[1] + (dy - sp[1]) * k]; addBoth(sp[0], sp[1], target[2]); }
        S.view.redraw();
      },
      up() {
        if (line) { const L0 = line; line = null; S.view.redrawOver(); if (Math.hypot(L0.b[0] - L0.a[0], L0.b[1] - L0.a[1]) < 1) return; const fe = { ctrlKey: false, shiftKey: false, altKey: false, pointerType: L0.pt, pressure: L0.p }; this.begin(fe, L0.a); if (!st) return; target = null; addBoth(L0.b[0], L0.b[1], L0.p); target = [L0.b[0], L0.b[1], L0.p]; }
        if (!st) return; if (o.smoothing > 0 && target) addBoth(target[0], target[1], target[2]);
        let item = st.end(name); lastEnd = target ? [target[0], target[1], new WeakRef(doc()), doc().side] : null;
        if (st2) { const it2 = st2.end(name), D = doc(), other = D.side === 'L' ? 'R' : 'L'; if (it2) { D.edits[other]++; S.faceRev[other]++; const a = item; item = a ? { label: `${name} (simetri)`, bytes: a.bytes + it2.bytes, undo() { a.undo(); it2.undo(); }, redo() { a.redo(); it2.redo(); }, drop() { if (a.drop) a.drop(); if (it2.drop) it2.drop(); }, cvs: () => [a, it2].flatMap(x => (x.cvs ? x.cvs() : [])) } : it2; } st2 = null; }
        st = null; S.live = null; if (item) { item.usesColor = true; S.commit(item); } S.view.redraw();
      },
    };
  }
  T.brush = paintTool('brush', 'Fırça', 'B', 'brush');
  T.eraser = paintTool('eraser', 'Silgi', 'E', 'erase', { icon: 'eraser' });
  T.clone = paintTool('clone', 'Klonlama Damgası', 'S', 'clone', { opts: [{ k: 'aligned', label: 'Hizalı', type: 'check', tip: 'Açıkken kaynak her darbede kalemle birlikte kayar' }, { k: 'info', type: 'info', label: 'Alt + tık: kaynak' }] });
  T.smudge = paintTool('smudge', 'Parmak (Smudge)', '', 'smudge');
  T.dodge = paintTool('dodge', 'Soldurma (Aç)', 'O', 'dodge', { icon: 'dodge' });
  T.burn = paintTool('burn', 'Yakma (Koyulaştır)', 'O', 'burn', { icon: 'dodge' });

  // ---------- selection tools ----------
  T.marquee = { id: 'marquee', name: 'Seçim çerçevesi', key: 'M', icon: 'marquee', snaps: true,
    opts: [{ k: 'shape', type: 'seg', options: [['rect', 'Dikdörtgen'], ['ellipse', 'Elips']] }, { k: 'op', type: 'seg', options: [['new', 'Yeni'], ['add', 'Ekle'], ['sub', 'Çıkar'], ['int', 'Kesiştir']] }, { k: 'feather', label: 'Yumuşatma', type: 'number', min: 0, max: 200, unit: 'px' }],
    down(e, p) { this.a = p; this.b = p; this.op = selOp(e, S.opts.marquee.op); }, move(e, p) { if (!this.a) return; let [x, y] = p; if (e.shiftKey && this.op !== 'add') { const d = Math.max(Math.abs(x - this.a[0]), Math.abs(y - this.a[1])); x = this.a[0] + Math.sign(x - this.a[0]) * d; y = this.a[1] + Math.sign(y - this.a[1]) * d; } this.b = [x, y]; S.view.redrawOver(); },
    up() { if (!this.a) return; const [x0, y0] = this.a, [x1, y1] = this.b; this.a = null; S.view.redrawOver(); const D = doc();
      if (Math.abs(x1 - x0) < 2 && Math.abs(y1 - y0) < 2) { if (this.op === 'new') { S.setSel(null, 'Seçimi kaldır'); } return; }
      const r = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
      const m = maskFromPath(D.W, D.H, g => S.opts.marquee.shape === 'ellipse' ? g.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2) : g.rect(r.x, r.y, r.w, r.h), S.opts.marquee.feather);
      S.applySel(m, this.op, 'Seçim çerçevesi'); },
    overlay(g, v) { if (!this.a) return; const [x0, y0] = this.a, [x1, y1] = this.b; g.save(); v.docXf(g); g.beginPath(); if (S.opts.marquee.shape === 'ellipse') g.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, 7); else g.rect(x0, y0, x1 - x0, y1 - y0); g.restore(); g.setLineDash([5, 4]); g.strokeStyle = '#fff'; g.lineWidth = 1; g.stroke(); g.setLineDash([]); } };

  T.lasso = { id: 'lasso', name: 'Kement', key: 'L', icon: 'lasso', snaps: true,
    opts: [{ k: 'kind', type: 'seg', options: [['free', 'Serbest'], ['poly', 'Çokgen']] }, { k: 'op', type: 'seg', options: [['new', 'Yeni'], ['add', 'Ekle'], ['sub', 'Çıkar'], ['int', 'Kesiştir']] }, { k: 'feather', label: 'Yumuşatma', type: 'number', min: 0, max: 200, unit: 'px' }],
    pts: null, clicks: clickCounter(),
    /* double-click closes: its first click already added the corner, so the second one only closes */
    down(e, p) { const nc = this.clicks(e); if (S.opts.lasso.kind === 'poly') { if (!this.pts) { /* the first click is the first corner only (pushing it twice let two clicks pass as a closable triangle) */ this.pts = [p]; this.op = selOp(e, S.opts.lasso.op); S.view.redrawOver(); return; } const f = this.pts[0], [sx, sy] = S.view.toScr(...f), [mx, my] = S.view.toScr(...p);
        if (nc >= 2 || (this.pts.length > 2 && Math.hypot(sx - mx, sy - my) < 10)) { this.close(); return; } this.pts.push(p); S.view.redrawOver(); return; }
      this.pts = [p]; this.op = selOp(e, S.opts.lasso.op); },
    move(e, p) { this.hover = p; if (this.pts && S.opts.lasso.kind === 'free' && e.buttons) this.pts.push(p); S.view.redrawOver(); },
    up() { if (S.opts.lasso.kind === 'free' && this.pts) this.close(); },
    onKey(e) { if (this.pts && e.key === 'Enter') { this.close(); return true; } if (this.pts && e.key === 'Escape') { this.pts = null; S.view.redrawOver(); return true; } },
    close() { const pts = this.pts; this.pts = null; if (!pts || pts.length < 3) { S.view.redraw(); return; } const D = doc();
      const m = maskFromPath(D.W, D.H, g => { g.moveTo(...pts[0]); for (const q of pts) g.lineTo(...q); g.closePath(); }, S.opts.lasso.feather); S.applySel(m, this.op, 'Kement'); },
    overlay(g, v) { if (!this.pts) return; g.setLineDash([5, 4]); g.strokeStyle = '#fff'; g.beginPath(); this.pts.forEach((q, i) => { const [x, y] = v.toScr(...q); i ? g.lineTo(x, y) : g.moveTo(x, y); }); if (this.hover && S.opts.lasso.kind === 'poly') g.lineTo(...v.toScr(...this.hover)); g.stroke(); g.setLineDash([]); } };

  T.wand = { id: 'wand', name: 'Parça seç / Sihirli değnek', key: 'W', icon: 'wand',
    opts: [{ k: 'mode', type: 'seg', options: [['part', 'Silah parçası'], ['color', 'Renk (değnek)']] }, { k: 'op', type: 'seg', options: [['new', 'Yeni'], ['add', 'Ekle'], ['sub', 'Çıkar'], ['int', 'Kesiştir']] },
      { k: 'tol', label: 'Tolerans', type: 'range', min: 0, max: 255 }, { k: 'contig', label: 'Bitişik', type: 'check' }, { k: 'all', label: 'Tüm katmanlar', type: 'check' }],
    down(e, [x, y]) { const D = doc(), op = selOp(e, S.opts.wand.op); let m;
      if (S.opts.wand.mode === 'part' && !doc().meta.custom) { m = partMask(tpl(), D.W, D.H, x, y); if (!m) { toast('Burada silah yok.'); return; } S.applySel(m, op, 'Parça seç'); return; }
      /* outside the document nothing can be selected (floodMask would return null): skip the full-size pixel reads */
      const fx = Math.floor(x), fy = Math.floor(y); if (fx < 0 || fy < 0 || fx >= D.W || fy >= D.H) return;
      let src = S.opts.wand.all || layer().kind !== 'pixel' && layer().kind ? S.flatten() : layer().canvas;
      /* the active layer is empty at the clicked pixel (the same pixel floodMask seeds from): use all layers; one 1x1 read decides, so the full image is read once */
      if (src === layer().canvas && readPixels(src, fx, fy, 1, 1)[3] === 0) { src = S.flatten(); toast('Bu katman burada boş: tüm katmanlara bakılarak seçildi.'); }
      /* S.flatten() returns a fresh full-size canvas that only this call holds: free it once its pixels are read (never the layer's own canvas) */
      const data = readPixels(src); if (src !== layer().canvas) release(src);
      const a = floodMask(data, D.W, D.H, x, y, S.opts.wand.tol, S.opts.wand.contig); if (!a) return; S.applySel(maskFromAlphaArray(D.W, D.H, a), op, 'Sihirli değnek'); } };

  // ---------- move & free transform ----------
  T.move = { id: 'move', name: 'Taşı', key: 'V', icon: 'move', opts: [{ k: 'auto', label: 'Otomatik katman seç', type: 'check', tip: 'Tıkladığın yerdeki en üst katmanı seçer (Ctrl ile de olur)' }, { k: 'info', type: 'info', label: 'Ok tuşları: 1 px kaydır (Shift: 10 px) · Alt + sürükle: çoğalt · Ctrl+T: serbest dönüştür' }],
    /* Alt: a copy is dragged. Pixels of a selection are copied inside their layer, otherwise the selected layers are duplicated at the first move (a click alone makes nothing) */
    down(e, p) { this.dup = null; if ((S.opts.move.auto || e.ctrlKey) && !S.pickLayerAt(p)) return; if (!editable(false)) return; const many = S.multi && S.multi.size > 1;
      if (e.altKey && (many || !face().sel || (layer().kind && layer().kind !== 'pixel'))) { this.dup = { p }; return; }
      this.start(p); if (e.altKey && S.float) { S.float.copy = true; this.dup = {}; } },
    start(p) { if ((S.multi && S.multi.size > 1) || layer().kind === 'group' || layer().kind === 'adj') { this.grp = S.beginGroupMove(); if (this.grp) this.grp.p = p; return; }
      S.beginFloat('move'); if (!S.float) return; this.drag = { p, cx: S.float.cx, cy: S.float.cy }; },
    move(e, p) { if (this.dup && this.dup.p) { const q = this.dup.p; if (Math.hypot(p[0] - q[0], p[1] - q[1]) * S.view.scale < 3) return; this.dup.p = null; S.clipTools.duplicate(); this.dup.step = S.clipTools.lastStep(); this.start(q); }
      if (this.grp) { S.updateGroupMove(this.grp, Math.round(p[0] - this.grp.p[0]), Math.round(p[1] - this.grp.p[1])); return; }
      if (!this.drag || !S.float) return; const F = S.float; F.cx = this.drag.cx + p[0] - this.drag.p[0]; F.cy = this.drag.cy + p[1] - this.drag.p[1];
      if (S.view.opts.snap && (!e.altKey || this.dup)) { const hw = Math.abs(F.w * F.sx) / 2, hh = Math.abs(F.h * F.sy) / 2; let sx = null, sy = null; for (const ox of [-hw, 0, hw]) { const q = S.view.snap([F.cx + ox, F.cy]); if (q[0] !== F.cx + ox) { sx = q[0] - ox; break; } } for (const oy of [-hh, 0, hh]) { const q = S.view.snap([F.cx, F.cy + oy]); if (q[1] !== F.cy + oy) { sy = q[1] - oy; break; } } if (sx != null) F.cx = sx; if (sy != null) F.cy = sy; }
      S.updateFloat(); },
    up() { const D = this.dup; this.dup = null; if (this.grp) { S.endGroupMove(this.grp); this.grp = null; } else if (this.drag) { this.drag = null; S.commitFloat(S.float && S.float.copy ? 'Çoğalt' : 'Taşı'); } if (D && D.step) S.clipTools.joinWith(D.step); },
    nudge(dx, dy) { if (!editable(false)) return; if ((S.multi && S.multi.size > 1) || layer().kind === 'group' || layer().kind === 'adj') { const g = S.beginGroupMove(); if (g) { S.updateGroupMove(g, dx, dy); S.endGroupMove(g); } return; } S.beginFloat('move'); if (!S.float) return; S.float.cx += dx; S.float.cy += dy; S.updateFloat(); S.commitFloat('Kaydır'); } };

  T.transform = { id: 'transform', name: 'Serbest dönüştür', key: '', icon: 'move', hidden: true, snaps: true,
    opts: [{ k: 'tinfo', type: 'transformInfo' }],
    hit(p) { const F = S.float, v = S.view; if (!F) return null; const cs = S.floatCorners(); const [mx, my] = v.toScr(...p);
      if (F.mode === 'distort' || F.mode === 'warp') { const arr = F.mode === 'distort' ? F.q : F.P, key = F.mode === 'distort' ? 'q' : 'P';
        for (let i = 0; i < arr.length; i++) { const [sx, sy] = v.toScr(...arr[i]); if (Math.hypot(sx - mx, sy - my) < 9) return { kind: 'pt', key, i }; }
        return pointInPoly([mx, my], cs.map(c => v.toScr(...c))) ? { kind: 'move' } : null; }
      const hs = cs.map(c => v.toScr(...c)); const mids = [0, 1, 2, 3].map(i => [(hs[i][0] + hs[(i + 1) % 4][0]) / 2, (hs[i][1] + hs[(i + 1) % 4][1]) / 2]);
      for (let i = 0; i < 4; i++) if (Math.hypot(hs[i][0] - mx, hs[i][1] - my) < 9) return { kind: 'corner', i };
      for (let i = 0; i < 4; i++) if (Math.hypot(mids[i][0] - mx, mids[i][1] - my) < 9) return { kind: 'edge', i };
      if (pointInPoly([mx, my], hs)) return { kind: 'move' };
      for (let i = 0; i < 4; i++) if (Math.hypot(hs[i][0] - mx, hs[i][1] - my) < 34) return { kind: 'rotate' };
      return { kind: 'rotate' }; },
    down(e, p) { const F = S.float; if (!F) return; this.h = this.hit(p); this.start = { p, ...F, q: F.q && F.q.map(x => [...x]), P: F.P && F.P.map(x => [...x]) }; S.floatDragging = true; },
    move(e, p) { const F = S.float; if (!F) return; if (!this.h) { const k = this.hit(p); S.setCursor(k ? ({ corner: 'nwse-resize', edge: 'ew-resize', move: 'move', rotate: 'alias', pt: 'crosshair' })[k.kind] : 'default'); return; }
      const s0 = this.start, h = this.h;
      if (F.mode === 'distort' || F.mode === 'warp') { if (h.kind === 'pt') F[h.key][h.i] = [p[0], p[1]]; else if (h.kind === 'move') { const dx = p[0] - s0.p[0], dy = p[1] - s0.p[1], src = F.mode === 'distort' ? s0.q : s0.P; F[F.mode === 'distort' ? 'q' : 'P'] = src.map(([x, y]) => [x + dx, y + dy]); }
        S.updateFloat(); return; }
      if (h.kind === 'move') { F.cx = s0.cx + p[0] - s0.p[0]; F.cy = s0.cy + p[1] - s0.p[1]; }
      else if (h.kind === 'rotate') { let a = s0.rot + Math.atan2(p[1] - s0.cy, p[0] - s0.cx) - Math.atan2(s0.p[1] - s0.cy, s0.p[0] - s0.cx); if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); F.rot = a; }
      else { // scale: the opposite corner / edge stays put (Alt: around the centre)
        const loc = [[-1, -1], [1, -1], [1, 1], [-1, 1]], eLoc = [[0, -1], [1, 0], [0, 1], [-1, 0]]; const L = h.kind === 'corner' ? loc[h.i] : eLoc[h.i];
        const c = Math.cos(s0.rot), s = Math.sin(s0.rot);
        const hw = F.w / 2 * s0.sx, hh = F.h / 2 * s0.sy; const aL = e.altKey ? [0, 0] : [-L[0] * hw, -L[1] * hh];
        const aW = [s0.cx + aL[0] * c - aL[1] * s, s0.cy + aL[0] * s + aL[1] * c];
        const dx = p[0] - aW[0], dy = p[1] - aW[1], v = [dx * c + dy * s, -dx * s + dy * c], f = e.altKey ? 2 : 1;
        let nsx = s0.sx, nsy = s0.sy;
        if (L[0]) nsx = v[0] * L[0] * f / F.w; if (L[1]) nsy = v[1] * L[1] * f / F.h;
        if (h.kind === 'corner' && !e.shiftKey) { const k = Math.max(Math.abs(nsx / s0.sx), Math.abs(nsy / s0.sy)); nsx = s0.sx * k * (Math.sign(nsx / s0.sx) || 1); nsy = s0.sy * k * (Math.sign(nsy / s0.sy) || 1); }
        if (Math.abs(nsx) < 0.002) nsx = 0.002 * (Math.sign(nsx) || 1); if (Math.abs(nsy) < 0.002) nsy = 0.002 * (Math.sign(nsy) || 1);
        F.sx = nsx; F.sy = nsy;
        // the centre sits halfway between the anchor and the dragged handle
        const cL = e.altKey ? [0, 0] : [aL[0] + L[0] * F.w / 2 * nsx, aL[1] + L[1] * F.h / 2 * nsy];
        F.cx = s0.cx + cL[0] * c - cL[1] * s; F.cy = s0.cy + cL[0] * s + cL[1] * c;
      }
      S.updateFloat(); S.refreshOptions(); },
    up() { this.h = null; if (S.floatDragging) { S.floatDragging = false; S.updateFloat(); } },
    onKey(e) { if (e.key === 'Enter') { S.commitFloat('Serbest dönüştür'); return true; } if (e.key === 'Escape') { S.cancelFloat(); return true; } },
    overlay(g, v) { if (!S.float) return; const F = S.float;
      if (F.mode === 'warp') { const P = F.P.map(c => v.toScr(...c)); g.strokeStyle = 'rgba(76,141,255,.9)'; g.lineWidth = 1; for (let j = 0; j < 4; j++) { g.beginPath(); for (let i = 0; i < 4; i++) { const q = P[j * 4 + i]; i ? g.lineTo(...q) : g.moveTo(...q); } g.stroke(); } for (let i = 0; i < 4; i++) { g.beginPath(); for (let j = 0; j < 4; j++) { const q = P[j * 4 + i]; j ? g.lineTo(...q) : g.moveTo(...q); } g.stroke(); }
        for (const q of P) { g.fillStyle = '#fff'; g.beginPath(); g.arc(q[0], q[1], 4.5, 0, 7); g.fill(); g.stroke(); } return; }
      if (F.mode === 'distort') { const hs = F.q.map(c => v.toScr(...c)); g.strokeStyle = '#4c8dff'; g.lineWidth = 1.5; g.beginPath(); hs.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.closePath(); g.stroke(); for (const q of hs) { g.fillStyle = '#fff'; g.fillRect(q[0] - 5, q[1] - 5, 10, 10); g.strokeRect(q[0] - 5, q[1] - 5, 10, 10); } return; }
      const hs = S.floatCorners().map(c => v.toScr(...c)); g.strokeStyle = '#4c8dff'; g.lineWidth = 1.5; g.beginPath(); hs.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.closePath(); g.stroke();
      const pts = [...hs, ...[0, 1, 2, 3].map(i => [(hs[i][0] + hs[(i + 1) % 4][0]) / 2, (hs[i][1] + hs[(i + 1) % 4][1]) / 2])];
      for (const q of pts) { g.fillStyle = '#fff'; g.strokeStyle = '#4c8dff'; g.fillRect(q[0] - 4, q[1] - 4, 8, 8); g.strokeRect(q[0] - 4, q[1] - 4, 8, 8); }
      const [cx, cy] = v.toScr(S.float.cx, S.float.cy); g.beginPath(); g.arc(cx, cy, 4, 0, 7); g.stroke(); } };

  // ---------- fill tools ----------
  T.gradient = { id: 'gradient', name: 'Degrade', key: 'G', icon: 'gradient', snaps: true,
    opts: [{ k: 'kind', type: 'seg', options: [['linear', 'Doğrusal'], ['radial', 'Dairesel'], ['reflected', 'Yansımalı'], ['angle', 'Açısal'], ['diamond', 'Elmas']] }, { k: 'colors', type: 'select', label: 'Renkler', options: () => S.gradients.map(g => [g.id, g.name, !!g.user]) }, { k: 'gedit', type: 'buttons', items: [['Degradeyi düzenle…', 'gradientEdit'], ['Rastgele renkler', 'gradientRandom']] },
      { k: 'repeat', label: 'Tekrar', type: 'range', min: 1, max: 12 }, { k: 'mirror', label: 'Aynalı tekrar', type: 'check' }, { k: 'noise', label: 'Gren', type: 'range', min: 0, max: 100, unit: '%' },
      { k: 'blendMode', type: 'select', label: 'Mod', options: [['source-over', 'Normal'], ['multiply', 'Çoğalt'], ['screen', 'Ekran'], ['overlay', 'Bindirme'], ['soft-light', 'Yumuşak Işık'], ['hard-light', 'Sert Işık'], ['color-dodge', 'Renk Soldurma'], ['color-burn', 'Renk Yakma'], ['darken', 'Koyulaştır'], ['lighten', 'Açıklaştır'], ['difference', 'Fark'], ['hue', 'Ton'], ['saturation', 'Doygunluk'], ['color', 'Renk'], ['luminosity', 'Parlaklık']] },
      { k: 'opacity', label: 'Opaklık', type: 'range', min: 1, max: 100, unit: '%' }, { k: 'reverse', label: 'Ters', type: 'check' }, { k: 'partLock', label: 'Parçaya kilitle', type: 'check' }],
    down(e, p) { if (!editable()) return; this.a = p; this.b = p; }, move(e, p) { if (!this.a) return; let [x, y] = p; if (e.shiftKey) { const a = Math.atan2(y - this.a[1], x - this.a[0]), r = Math.hypot(x - this.a[0], y - this.a[1]), s = Math.round(a / (Math.PI / 4)) * (Math.PI / 4); x = this.a[0] + Math.cos(s) * r; y = this.a[1] + Math.sin(s) * r; } this.b = [x, y]; S.view.redrawOver(); },
    up() { if (!this.a) return; const [a, b] = [this.a, this.b]; this.a = null; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 2) return; const D = doc(), o = S.opts.gradient, L = layer();
      const t = canvas(D.W, D.H, 'tmp'), g = t.getContext('2d'); drawGradient(g, D.W, D.H, a, b, o, S.gradientStops(o.colors)); const m = effectiveMask(a[0], a[1], o.partLock); if (m) { g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0); }
      /* t is local; m is ours only when it is a fresh part mask (effectiveMask otherwise returns the face's selection, which must live on) */
      const ownM = m && m !== face().sel ? m : null, mt = S.maskTarget();
      if (mt) { const id = g.getImageData(0, 0, D.W, D.H), p = id.data; for (let i = 0; i < p.length; i += 4) { const a = (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) / 255 * p[i + 3]; p[i] = p[i + 1] = p[i + 2] = 255; p[i + 3] = a; } g.putImageData(id, 0, 0);
        const tok = beginPixels(mt), mg = mt.ctx; mg.save(); mg.globalAlpha = o.opacity / 100; mg.globalCompositeOperation = 'destination-out'; if (m) mg.drawImage(m, 0, 0); else mg.fillRect(0, 0, D.W, D.H); mg.globalCompositeOperation = 'lighter'; mg.drawImage(t, 0, 0); mg.restore(); mt.touch(); release(t, ownM); S.commit(endPixels(tok, 'Maske degradesi')); return; }
      /* transparency lock keeps the blend mode (drawLocked); source-atop alone painted every mode as Normal */
      const tok = beginPixels(L, m ? padBox(selBox(m), 2, D.W, D.H) : null); const lg = L.ctx; if (L.lockAlpha) drawLocked(lg, L.canvas, t, o.blendMode || 'source-over', o.opacity / 100, { x: 0, y: 0, w: D.W, h: D.H }); else { lg.save(); lg.globalAlpha = o.opacity / 100; lg.globalCompositeOperation = o.blendMode || 'source-over'; lg.drawImage(t, 0, 0); lg.restore(); } L.touch(); release(t, ownM); S.commit({ ...endPixels(tok, 'Degrade'), usesColor: true }); },
    overlay(g, v) { if (!this.a) return; const [ax, ay] = v.toScr(...this.a), [bx, by] = v.toScr(...this.b); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.fillStyle = S.fg; g.beginPath(); g.arc(ax, ay, 5, 0, 7); g.fill(); g.stroke(); g.fillStyle = S.bg; g.beginPath(); g.arc(bx, by, 5, 0, 7); g.fill(); g.stroke(); } };

  T.bucket = { id: 'bucket', name: 'Boya kovası', key: 'G', icon: 'bucket',
    opts: [{ k: 'target', type: 'seg', options: [['part', 'Tüm parça'], ['color', 'Benzer renk'], ['sel', 'Seçim / katman']] }, { k: 'source', type: 'seg', options: [['fg', 'Renk'], ['pattern', 'Desen'], ['tint', 'Desen + renk']] }, { k: 'patScale', label: 'Desen ölçeği', type: 'range', min: 10, max: 800, unit: '%' }, { k: 'patAngle', label: 'Desen açısı', type: 'range', min: -180, max: 180, unit: '°' }, { type: 'buttons', items: [['🎲 Rastgele yerleşim', 'patShuffle']] },
      { k: 'tol', label: 'Tolerans', type: 'range', min: 0, max: 255 }, { k: 'contig', label: 'Bitişik', type: 'check' }, { k: 'all', label: 'Tüm katmanlar', type: 'check' }, { k: 'opacity', label: 'Opaklık', type: 'range', min: 1, max: 100, unit: '%' }],
    down(e, [x, y]) { if (!editable()) return; const D = doc(), o = S.opts.bucket, L = layer(); let m = null;
      const target = doc().meta.custom && o.target === 'part' ? 'color' : o.target;
      if (target === 'part') { m = partMask(tpl(), D.W, D.H, x, y); if (!m) { toast('Burada silah yok.'); return; } if (face().sel) { const g = m.getContext('2d'); g.globalCompositeOperation = 'destination-in'; g.drawImage(face().sel, 0, 0); } }
      else if (target === 'color') { const src = o.all || (L.kind && L.kind !== 'pixel') ? S.flatten() : L.canvas; const data = readPixels(src); if (src !== L.canvas) release(src); const a = floodMask(data, D.W, D.H, x, y, o.tol, o.contig); if (!a) return; m = maskFromAlphaArray(D.W, D.H, a); if (face().sel) { const g = m.getContext('2d'); g.globalCompositeOperation = 'destination-in'; g.drawImage(face().sel, 0, 0); } }
      else m = face().sel || null;
      /* the part and colour masks are fresh locals of this call; the selection (target 'sel', or any other saved value that falls through to it) must live on */
      const ownM = m && m !== face().sel ? m : null;
      /* on a mask the fill moves it towards the colour's grey like the brush (alpha = old * (1 - a) + a * lum): erase at the opacity, then add white at opacity x lum */
      const mt = S.maskTarget(); if (mt) { const tok = beginPixels(mt), mg = mt.ctx, k = lum(S.fg); mg.save(); mg.globalAlpha = o.opacity / 100;
        mg.globalCompositeOperation = 'destination-out'; if (m) mg.drawImage(m, 0, 0); else mg.fillRect(0, 0, D.W, D.H);
        if (k > 0) { mg.globalAlpha = o.opacity / 100 * k; mg.globalCompositeOperation = 'lighter'; if (m) { const t2 = canvas(D.W, D.H, 'tmp'), t2g = t2.getContext('2d'); t2g.fillStyle = '#fff'; t2g.fillRect(0, 0, D.W, D.H); t2g.globalCompositeOperation = 'destination-in'; t2g.drawImage(m, 0, 0); mg.drawImage(t2, 0, 0); release(t2); } else { mg.fillStyle = '#fff'; mg.fillRect(0, 0, D.W, D.H); } }
        mg.restore(); mt.touch(); release(ownM); S.commit(endPixels(tok, 'Maskeyi doldur')); return; }
      /* patScale % is relative to the full-size texture: a Hafif document (res 0.5) draws the tile at half size in its own pixels */
      const tok = beginPixels(L, m ? padBox(selBox(m), 2, D.W, D.H) : null); const usePat = o.source === 'pattern' || o.source === 'tint'; fillThrough(L, m, { color: S.fg, pattern: usePat ? S.pattern && S.pattern.tile : null, tint: o.source === 'tint' ? S.fg : null, patScale: o.patScale / 100 * (D.res || 1), patAngle: o.patAngle || 0, patOx: (o.patOx || 0) * (D.res || 1), patOy: (o.patOy || 0) * (D.res || 1), opacity: o.opacity / 100, W: D.W, H: D.H }); release(ownM); S.commit({ ...endPixels(tok, 'Boya kovası'), usesColor: o.source !== 'pattern' }); } };

  T.eyedropper = { id: 'eyedropper', name: 'Damlalık', key: 'I', icon: 'eyedropper', opts: [{ k: 'sample', type: 'seg', options: [['all', 'Tüm katmanlar'], ['layer', 'Bu katman']] }, { k: 'avg', type: 'select', label: 'Örnek', options: [['1', 'Tek nokta'], ['3', '3×3 ortalama'], ['5', '5×5 ortalama']] }],
    down(e, p) { this.pick(e, p); }, move(e, p) { if (e.buttons) this.pick(e, p); },
    /* Alt sends the pick to the background only with the eyedropper itself: from a paint tool the app calls this while Alt is held (Alt = temporary eyedropper), and that pick is the foreground */
    pick(e, [x, y]) { const c = S.sampleColor(x, y, S.opts.eyedropper.sample === 'layer', +S.opts.eyedropper.avg); if (!c) return; if (e.altKey && (!S.tool || S.tool.id === 'eyedropper')) S.setBg(c); else S.setFg(c); } };

  // ---------- text & shapes ----------
  T.text = { id: 'text', name: 'Metin', key: 'T', icon: 'text', snaps: true,
    opts: [{ k: 'font', type: 'select', label: 'Yazı tipi', options: ['Segoe UI', 'Bahnschrift', 'Impact', 'Arial Black', 'Arial', 'Georgia', 'Times New Roman', 'Consolas', 'Courier New', 'Trebuchet MS', 'Verdana', 'Tahoma', 'Comic Sans MS', 'Segoe Script', 'Gabriola', 'Stencil'].map(f => [f, f]) },
      { k: 'size', label: 'Boyut', type: 'number', min: 4, max: 2000, unit: 'px' }, { k: 'bold', label: 'Kalın', type: 'check' }, { k: 'italic', label: 'İtalik', type: 'check' }],
    /* a click on the active text layer's letters edits that text (the old e.detail >= 1 check never passed: Electron's pointerdown reports detail 0) */
    async down(e, [x, y]) { const L = layer(); if (L && L.text && S.hitText(L, x, y)) { await S.editText(L); return; } await S.newText(x, y); } };

  T.shape = { id: 'shape', name: 'Şekil', key: 'U', icon: 'shape', snaps: true,
    opts: [{ k: 'kind', type: 'seg', options: [['rect', '▭'], ['round', '▢'], ['ellipse', '◯'], ['line', '╱'], ['tri', '△'], ['star', '★'], ['hex', '⬡']] }, { k: 'fill', label: 'Dolgu', type: 'check' }, { k: 'stroke', label: 'Kontur', type: 'check' },
      { k: 'width', label: 'Kontur kalınlığı', type: 'number', min: 1, max: 400, unit: 'px' }, { k: 'radius', label: 'Köşe', type: 'number', min: 0, max: 1000, unit: 'px' }, { k: 'newLayer', label: 'Yeni katmanda', type: 'check' }],
    /* Shift: a line snaps its angle to 45° steps (like the gradient); the other shapes keep width = height */
    down(e, p) { if (!S.opts.shape.newLayer && !editable()) return; this.a = p; this.b = p; }, move(e, p) { if (!this.a) return; let [x, y] = p;
      if (e.shiftKey && S.opts.shape.kind === 'line') { const a = Math.atan2(y - this.a[1], x - this.a[0]), r = Math.hypot(x - this.a[0], y - this.a[1]), s = Math.round(a / (Math.PI / 4)) * (Math.PI / 4); x = this.a[0] + Math.cos(s) * r; y = this.a[1] + Math.sin(s) * r; }
      else if (e.shiftKey) { const d = Math.max(Math.abs(x - this.a[0]), Math.abs(y - this.a[1])); x = this.a[0] + Math.sign(x - this.a[0] || 1) * d; y = this.a[1] + Math.sign(y - this.a[1] || 1) * d; } this.b = [x, y]; S.view.redrawOver(); },
    path(g, a, b) { const o = S.opts.shape, x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]), cx = x + w / 2, cy = y + h / 2;
      g.beginPath(); if (o.kind === 'rect') g.rect(x, y, w, h); else if (o.kind === 'round') g.roundRect(x, y, w, h, Math.min(o.radius, w / 2, h / 2)); else if (o.kind === 'ellipse') g.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
      else if (o.kind === 'line') { g.moveTo(...a); g.lineTo(...b); } else if (o.kind === 'tri') { g.moveTo(cx, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); }
      else { const n = o.kind === 'star' ? 10 : 6; for (let i = 0; i < n; i++) { const t = -Math.PI / 2 + i * Math.PI * 2 / n, r = o.kind === 'star' && i % 2 ? 0.45 : 1; g.lineTo(cx + Math.cos(t) * w / 2 * r, cy + Math.sin(t) * h / 2 * r); } g.closePath(); } },
    up() { if (!this.a) return; const [a, b] = [this.a, this.b]; this.a = null; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 2) return; const o = S.opts.shape, D = doc();
      const draw = (g) => { this.path(g, a, b); if (o.fill && o.kind !== 'line') { g.fillStyle = S.fg; g.fill(); } if (o.stroke || o.kind === 'line') { g.lineWidth = o.width; g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = o.fill && o.kind !== 'line' ? S.bg : S.fg; g.stroke(); } };
      if (o.newLayer) { S.addLayer('Şekil', (L) => draw(L.ctx)); }
      else { /* while a layer mask is being edited the shape goes into the mask (black hides, white shows), never into the layer's pixels */
        const mt = S.maskTarget(), L = mt || layer(), tok = beginPixels(L, face().sel ? padBox(selBox(face().sel), 2, D.W, D.H) : null); const t = canvas(D.W, D.H, 'tmp'), tg = t.getContext('2d'); draw(tg); if (face().sel) { /* clip to the selection */ tg.globalCompositeOperation = 'destination-in'; tg.drawImage(face().sel, 0, 0); }
        if (mt) { const mg = mt.ctx; mg.save(); mg.globalCompositeOperation = 'destination-out'; mg.drawImage(t, 0, 0); const id = tg.getImageData(0, 0, D.W, D.H), q = id.data; for (let i = 0; i < q.length; i += 4) { const al = (q[i] * 0.3 + q[i + 1] * 0.59 + q[i + 2] * 0.11) / 255 * q[i + 3]; q[i] = q[i + 1] = q[i + 2] = 255; q[i + 3] = al; } tg.putImageData(id, 0, 0); mg.globalCompositeOperation = 'lighter'; mg.drawImage(t, 0, 0); mg.restore(); mt.touch(); release(t); S.commit(endPixels(tok, 'Şekil')); return; }
        L.ctx.save(); L.ctx.globalCompositeOperation = L.lockAlpha ? 'source-atop' : 'source-over'; L.ctx.drawImage(t, 0, 0); L.ctx.restore(); L.touch(); release(t); S.commit({ ...endPixels(tok, 'Şekil'), usesColor: true }); } },
    overlay(g, v) { if (!this.a) return; g.save(); v.docXf(g); this.path(g, this.a, this.b); g.restore(); g.strokeStyle = '#4c8dff'; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]); } };

  // ---------- pen (vector paths) ----------
  T.pen = { id: 'pen', name: 'Kalem (yol)', key: 'P', icon: 'pen', snaps: true,
    opts: [{ k: 'width', label: 'Kontur kalınlığı', type: 'number', min: 1, max: 400, unit: 'px' }, { k: 'pb', type: 'buttons', items: [['Seçime çevir', 'pathToSel'], ['Doldur', 'pathFill'], ['Kontur', 'pathStroke'], ['Şekil katmanı', 'pathShape'], ['Yola metin yaz', 'pathText'], ['Yolu sil', 'pathDelete']] },
      { k: 'info', type: 'info', label: 'Tık: köşe · sürükle: kavis · ilk noktaya tık: kapat · Ctrl+sürükle: düzenle · Enter: bitir' }],
    near(p, pt) { const [ax, ay] = S.view.toScr(...p), [bx, by] = S.view.toScr(...pt); return Math.hypot(ax - bx, ay - by) < 9; },
    down(e, p) { const f = face(); let P = f.path;
      if (e.ctrlKey && P) { for (const a of P.pts) { for (const k of ['hi', 'ho']) if (a[k] && this.near(p, a[k])) { this.drag = { a, k }; return; } if (this.near(p, [a.x, a.y])) { this.drag = { a, k: 'pt', ox: a.x, oy: a.y, p }; return; } } return; }
      if (!P || P.done) { P = f.path = { pts: [], closed: false, done: false }; }
      if (P.pts.length >= 2 && this.near(p, [P.pts[0].x, P.pts[0].y])) { P.closed = true; P.done = true; this.drag = { a: P.pts[0], k: 'close', p }; S.view.redrawOver(); return; }
      const a = { x: p[0], y: p[1], hi: null, ho: null }; P.pts.push(a); this.drag = { a, k: 'new', p }; S.view.redrawOver(); },
    move(e, p) { this.hover = p; const D = this.drag; if (!D || !e.buttons) { S.view.redrawOver(); return; } const a = D.a;
      if (D.k === 'new' || D.k === 'close') { if (Math.hypot(p[0] - D.p[0], p[1] - D.p[1]) * S.view.scale > 3) { a.ho = [p[0], p[1]]; a.hi = [2 * a.x - p[0], 2 * a.y - p[1]]; if (D.k === 'close') { const t = a.ho; a.ho = a.hi; a.hi = t; } } }
      else if (D.k === 'pt') { const dx = p[0] - D.ox - (D.p[0] - D.ox), dy = p[1] - D.oy - (D.p[1] - D.oy); const nx = D.ox + dx, ny = D.oy + dy, mx = nx - a.x, my = ny - a.y; a.x = nx; a.y = ny; if (a.hi) a.hi = [a.hi[0] + mx, a.hi[1] + my]; if (a.ho) a.ho = [a.ho[0] + mx, a.ho[1] + my]; }
      else { a[D.k] = [p[0], p[1]]; const o = D.k === 'hi' ? 'ho' : 'hi'; if (!e.altKey && a[o]) { const l = Math.hypot(a[o][0] - a.x, a[o][1] - a.y), dx = a.x - p[0], dy = a.y - p[1], m = Math.hypot(dx, dy) || 1; a[o] = [a.x + dx / m * l, a.y + dy / m * l]; } }
      S.view.redrawOver(); },
    up() { this.drag = null; },
    onKey(e) { const f = face(); if (e.key === 'Enter' && f.path) { f.path.done = true; S.view.redrawOver(); return true; } if ((e.key === 'Delete' || e.key === 'Backspace') && f.path) { f.path = null; S.view.redrawOver(); return true; } if (e.key === 'Escape' && f.path && !f.path.done) { f.path.done = true; S.view.redrawOver(); return true; } },
    overlay(g, v) { const P = face().path; if (!P || !P.pts.length) return; g.save(); v.docXf(g); g.beginPath(); tracePath(g, P); g.restore(); g.strokeStyle = '#2d8ceb'; g.lineWidth = 1.5; g.stroke();
      if (!P.done && this.hover && P.pts.length) { const l = P.pts[P.pts.length - 1], [ax, ay] = v.toScr(l.x, l.y), [bx, by] = v.toScr(...this.hover); g.setLineDash([4, 3]); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.setLineDash([]); }
      for (const a of P.pts) { const [x, y] = v.toScr(a.x, a.y); for (const k of ['hi', 'ho']) if (a[k]) { const [hx, hy] = v.toScr(...a[k]); g.strokeStyle = 'rgba(45,140,235,.8)'; g.beginPath(); g.moveTo(x, y); g.lineTo(hx, hy); g.stroke(); g.fillStyle = '#2d8ceb'; g.beginPath(); g.arc(hx, hy, 3.5, 0, 7); g.fill(); }
        g.fillStyle = '#fff'; g.strokeStyle = '#2d8ceb'; g.fillRect(x - 4, y - 4, 8, 8); g.strokeRect(x - 4, y - 4, 8, 8); } } };

  // ---------- navigation ----------
  T.hand = { id: 'hand', name: 'El (kaydır)', key: 'H', icon: 'hand', opts: [{ k: 'info', type: 'info', label: 'Sürükle: kaydır · Boşluk tuşunu basılı tut: her araçta el' }],
    down(e) { this.last = [e.offsetX, e.offsetY]; }, move(e) { if (!this.last || !e.buttons) return; S.view.pan(e.offsetX - this.last[0], e.offsetY - this.last[1]); this.last = [e.offsetX, e.offsetY]; }, up() { this.last = null; } };
  T.rotate = { id: 'rotate', name: 'Görünümü Döndür', key: 'R', icon: 'rotate', opts: [{ k: 'info', type: 'info', label: 'Sürükle: döndür (Shift: 15° adım) · Çift tık ya da Esc: sıfırla' }, { k: 'rb', type: 'buttons', items: [['Sıfırla (0°)', 'viewRotReset'], ['-90°', 'viewRotL'], ['+90°', 'viewRotR']] }],
    clicks: clickCounter(),
    down(e) { if (this.clicks(e) >= 2) { S.view.setRotation(0); return; } const v = S.view; this.st = { a: Math.atan2(e.offsetY - v.ch / 2, e.offsetX - v.cw / 2), r: v.rot }; },
    move(e) { if (!this.st || !e.buttons) return; const v = S.view; let r = this.st.r + Math.atan2(e.offsetY - v.ch / 2, e.offsetX - v.cw / 2) - this.st.a; if (e.shiftKey) r = Math.round(r / (Math.PI / 12)) * (Math.PI / 12); v.setRotation(r); },
    up() { this.st = null; }, onKey(e) { if (e.key === 'Escape') { S.view.setRotation(0); return true; } },
    overlay(g, v) { const cx = v.cw / 2, cy = v.ch / 2; g.strokeStyle = 'rgba(255,80,80,.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(v.rot) * 60, cy - Math.cos(v.rot) * 60); g.stroke(); g.beginPath(); g.arc(cx, cy, 5, 0, 7); g.stroke(); } };
  T.zoom = { id: 'zoom', name: 'Yakınlaştır', key: 'Z', icon: 'zoom', opts: [{ k: 'info', type: 'info', label: 'Tık: yakınlaş · Alt + tık: uzaklaş · Tekerlek: her araçta yakınlaştırır' }],
    down(e) { S.view.zoomAt(e.altKey ? 1 / 1.5 : 1.5, e.offsetX, e.offsetY); } };
  return T;
}
export function tracePath(g, P) { const pts = P.pts; if (!pts.length) return; g.moveTo(pts[0].x, pts[0].y);
  const seg = (a, b) => { if (!a.ho && !b.hi) g.lineTo(b.x, b.y); else g.bezierCurveTo(...(a.ho || [a.x, a.y]), ...(b.hi || [b.x, b.y]), b.x, b.y); };
  for (let i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i]); if (P.closed && pts.length > 1) { seg(pts[pts.length - 1], pts[0]); g.closePath(); } }
// path as a polyline (for text on a path)
export function samplePath(P, step = 3) { const out = []; const pts = P.pts; if (!pts.length) return out; out.push([pts[0].x, pts[0].y]);
  const seg = (a, b) => { const p0 = [a.x, a.y], p1 = a.ho || p0, p3 = [b.x, b.y], p2 = b.hi || p3, len = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p3[0], p2[1] - p3[1]), n = Math.max(2, Math.ceil(len / step));
    for (let k = 1; k <= n; k++) { const t = k / n, s = 1 - t; out.push([s * s * s * p0[0] + 3 * s * s * t * p1[0] + 3 * s * t * t * p2[0] + t * t * t * p3[0], s * s * s * p0[1] + 3 * s * s * t * p1[1] + 3 * s * t * t * p2[1] + t * t * t * p3[1]]); } };
  for (let i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i]); if (P.closed && pts.length > 1) seg(pts[pts.length - 1], pts[0]); return out; }
function pointInPoly([x, y], P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if (((P[i][1] > y) !== (P[j][1] > y)) && (x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0])) c = !c; } return c; }
/* Gradient fill of the whole canvas from a to b. kind: linear, radial, reflected, angle (around a, starting toward b) or diamond
   (a square turned toward b). The stops are [pos, css colour]; repeat squeezes them N times along the way (mirror flips every other
   copy), reverse turns them round, noise adds grain to the colour (alpha left alone). Used by the gradient tool and its test. */
export function drawGradient(g, W, H, a, b, o, base) {
  const len = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1])), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  /* reversed: the list is turned round too, so hard stops (two colours at one position) keep their order */
  let stops = (o.reverse ? [...base].reverse().map(([p, c]) => [1 - p, c]) : base.map(([p, c]) => [p, c])).sort((x, y) => x[0] - y[0]);
  const n = Math.max(1, Math.min(12, Math.round(o.repeat || 1)));
  if (n > 1) { const one = stops; stops = []; for (let k = 0; k < n; k++) { const flip = o.mirror && k % 2 === 1; for (const [p, c] of one) stops.push([(k + (flip ? 1 - p : p)) / n, c]); } stops.sort((x, y) => x[0] - y[0]); }
  if (o.kind === 'reflected') stops = [...stops.map(([p, c]) => [(1 - p) / 2, c]).reverse(), ...stops.map(([p, c]) => [0.5 + p / 2, c])];
  const add = (gr) => { for (const [p, c] of stops) gr.addColorStop(Math.max(0, Math.min(1, p)), c); return gr; };
  if (o.kind === 'diamond') {
    /* four triangles, each a linear gradient from the centre to its edge; outside the diamond the last colour */
    g.fillStyle = stops[stops.length - 1][1]; g.fillRect(0, 0, W, H);
    const u = [Math.cos(ang) * len, Math.sin(ang) * len], v = [-u[1], u[0]], P = (s, t2) => [a[0] + s[0] * t2, a[1] + s[1] * t2];
    for (const [s1, s2] of [[u, v], [v, [-u[0], -u[1]]], [[-u[0], -u[1]], [-v[0], -v[1]]], [[-v[0], -v[1]], u]]) {
      const p1 = P(s1, 1), p2 = P(s2, 1), mid = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
      g.save(); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(...P(s1, 1.002)); g.lineTo(...P(s2, 1.002)); g.closePath(); g.clip(); g.fillStyle = add(g.createLinearGradient(a[0], a[1], mid[0], mid[1])); g.fillRect(0, 0, W, H); g.restore(); }
  } else {
    let gr; if (o.kind === 'radial') gr = g.createRadialGradient(a[0], a[1], 0, a[0], a[1], len); else if (o.kind === 'angle') gr = g.createConicGradient(ang, a[0], a[1]); else if (o.kind === 'reflected') gr = g.createLinearGradient(2 * a[0] - b[0], 2 * a[1] - b[1], b[0], b[1]); else gr = g.createLinearGradient(a[0], a[1], b[0], b[1]);
    g.fillStyle = add(gr); g.fillRect(0, 0, W, H);
  }
  const amt = Math.max(0, Math.min(100, o.noise || 0)) / 100;
  if (amt > 0) { const id = g.getImageData(0, 0, W, H), d = id.data, s = amt * 90; for (let i = 0; i < d.length; i += 4) { const r = (Math.random() - 0.5) * s; d[i] += r; d[i + 1] += r; d[i + 2] += r; } g.putImageData(id, 0, 0); }
}

export const TOOL_ORDER = [['move'], ['marquee'], ['lasso'], ['wand'], '-', ['eyedropper'], ['brush'], ['clone'], ['eraser'], ['gradient', 'bucket'], ['smudge'], ['dodge', 'burn'], '-', ['pen'], ['text'], ['shape'], '-', ['hand', 'rotate'], ['zoom']];
