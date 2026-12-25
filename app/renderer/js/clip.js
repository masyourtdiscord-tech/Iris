// Copy, Cut, Paste, Delete, nudging with the arrow keys and duplicating by Alt + drag (Photoshop's rules):
//  - no selection: the selected layers themselves are copied (groups with their content, masks, styles, text, engraving), also into another project
//  - a selection: the pixels in it; of a group or several layers what they show together. The piece keeps the material and engraving of its layer
//  - the mask is being edited: the mask as a grey picture; pasting while a mask is edited goes into that mask (white shows, black hides)
//  - every copy also goes to the system clipboard as a picture, for other programs
import { canvas, release, readPixels, loadImage, toast } from './util.js';
import { Layer, composeFace, flattenFaceAlpha, isGroup, isPixel, descendantIds, scaleStyle, scaleText } from './doc.js';
import { beginPixels, endPixels } from './history.js';
import { maskBBox, cutOut, selBox } from './paint.js';

const json = (o) => JSON.parse(JSON.stringify(o || {}));
/* a text's position (and size, k) after its pixels moved by dx, dy */
const textAt = (t0, k, dx, dy) => { const t = scaleText(t0, k); return { ...t, x: t.x + dx, y: t.y + dy, ...(k !== 1 ? { size: Math.max(1, Math.round(t.size)) } : {}), ...(t.path ? { path: t.path.map(([x, y]) => [x + dx, y + dy]) } : {}) }; };
const engraveAt = (e, k) => (e ? { ...e, depth: e.depth * k, soft: e.soft * k } : null);   /* its lengths follow the picture's size */
/* everything of a layer except its pixels, mask, parent and lock (a copy is never locked) */
const propsOf = (o) => ({ visible: o.visible, opacity: o.opacity, blend: o.blend, clip: o.clip, lockAlpha: o.lockAlpha, material: { ...o.material }, style: json(o.style), text: o.text ? { ...o.text } : null, adj: o.adj ? json(o.adj) : null, collapsed: o.collapsed, maskOn: o.maskOn, ownName: o.ownName, noWear: o.noWear, bake: o.bake, engrave: o.engrave ? { ...o.engrave } : null });
export function copyOf(o, name = o.name) { const n = new Layer(name, o.w, o.h, o.kind || 'pixel'); if (isPixel(o) && !o.empty) n.ctx.drawImage(o.canvas, 0, 0); Object.assign(n, propsOf(o), { parent: o.parent });
  if (o.mask) { n.addMask(false); n.mask.getContext('2d').drawImage(o.mask, 0, 0); n.maskOn = o.maskOn; } n.touch(); return n; }
/* a fingerprint of what the system clipboard gives back: tells the app's own copy from a picture copied elsewhere */
const sigOf = (url) => { if (!url) return null; let x = 2166136261; const st = Math.max(1, Math.floor(url.length / 4096)); for (let i = 0; i < url.length; i += st) x = Math.imul(x ^ url.charCodeAt(i), 16777619); return url.length + ':' + (x >>> 0); };
const dataUrl = (c) => new Promise((res, rej) => c.toBlob((b) => { if (!b) { rej(new Error('png')); return; } const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); }, 'image/png'));
/* width x height of a PNG data URL, from its header */
const sizeOf = (url) => { try { const h = atob(url.slice(url.indexOf(',') + 1).slice(0, 32)), n = (i) => ((h.charCodeAt(i) << 24) | (h.charCodeAt(i + 1) << 16) | (h.charCodeAt(i + 2) << 8) | h.charCodeAt(i + 3)) >>> 0; return n(16) + 'x' + n(20); } catch (e) { return ''; } };
const crop = (c, b) => { const n = canvas(b.w, b.h); n.getContext('2d').drawImage(c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); return n; };
const LOCKED = 'Katman kilitli (Katmanlar panelinden kilidi aç).';

/* io: the app's own helpers { api, structural, insertPoint, blockOf, placeImage, buildLayers } */
export function setupClipboard(S, io) {
  const { api, structural, insertPoint, blockOf, placeImage, buildLayers } = io;
  /* the selected layers without those whose group is selected too, bottom first */
  const tops = () => { const f = S.doc.face, m = S.multi && S.multi.size > 1 ? f.layers.filter(l => S.multi.has(l.id)) : [], list = m.length ? m : [f.layer].filter(Boolean); return list.filter(l => !list.some(g => g !== l && isGroup(g) && descendantIds(f.layers, g.id).has(l.id))); };
  const blocks = (list) => list.flatMap(t => { const [a, b] = blockOf(S.doc.face, t); return S.doc.face.layers.slice(a, b + 1); });
  /* those layers as they look together, on nothing: hidden ones are shown, the lowest has nothing to be clipped to */
  const together = (list) => { const d = S.doc, all = blocks(list), c = canvas(d.W, d.H); composeFace(c.getContext('2d'), { layers: all.map(l => { const i = list.indexOf(l); return i < 0 ? l : Object.assign(Object.create(Object.getPrototypeOf(l)), l, { parent: null, visible: true, clip: i > 0 && l.clip }); }) }, d.W, d.H, null, null, d.W, d.H); return c; };
  /* cl becomes the clipboard. cl.canvas (the picture at cl.x, cl.y) goes to the system too; Paste waits for cl.ready, so Ctrl+C, Ctrl+V in a row never brings the picture that was there before.
     Copies in a row are written one after the other: a big first picture must not arrive after the second one */
  const keep = (cl) => { const d = S.doc, old = S.clip; Object.assign(cl, { W: d.W, H: d.H, gun: d.meta.custom ? null : d.meta.id, sig: null }); S.clip = cl; if (old) release(old.canvas, ...(old.layers || []).flatMap(l => [l.px, l.mask]));
    cl.ready = (async () => { if (old && old.ready) await old.ready; if (S.clip !== cl) return; const want = cl.canvas ? cl.canvas.width + 'x' + cl.canvas.height : '';
      /* a write can be lost while another program holds the clipboard: what is there is read back, and written again when it is not this picture */
      try { const png = want ? await dataUrl(cl.canvas) : null; cl.local = true; for (let n = 0; n < 3 && cl.local && S.clip === cl; n++) { if (png) await api.clip.writeImage(png); const back = await api.clip.image(); cl.sig = sigOf(back); if (!png) break; cl.local = !back || sizeOf(back) !== want; } } catch (e) { cl.local = true; /* Paste uses the app's own copy */ } })(); };
  const picture = (c, extra) => { const bb = maskBBox(c); if (!bb) { release(c); return false; } const p = crop(c, bb); release(c); keep({ kind: 'pixels', canvas: p, x: bb.x, y: bb.y, ...extra }); return true; };

  async function copy(cut = false) { const d = S.doc, f = d.face, L = d.layer, sel = f.sel; if (!L) return; const mt = S.maskTarget();
    if (mt) { if (cut && L.locked) { toast(LOCKED); return; } const bb = sel ? selBox(sel) : { x: 0, y: 0, w: d.W, h: d.H }; if (!bb) return;
      const w = crop(L.mask, bb), g = w.getContext('2d'); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, bb.w, bb.h); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#000'; g.fillRect(0, 0, bb.w, bb.h); if (sel) { g.globalCompositeOperation = 'destination-in'; g.drawImage(sel, -bb.x, -bb.y); }
      keep({ kind: 'mask', canvas: w, x: bb.x, y: bb.y }); if (!cut) { toast('Maske kopyalandı.'); return; }
      const tok = beginPixels(mt, bb), mg = mt.ctx; mg.save(); mg.globalCompositeOperation = 'destination-out'; if (sel) mg.drawImage(sel, 0, 0); else mg.fillRect(0, 0, d.W, d.H); mg.restore(); mt.touch(); S.commit(endPixels(tok, 'Kes')); return; }
    const list = tops(), all = blocks(list); if (cut && all.some(l => l.locked)) { toast(LOCKED); return; }
    if (sel) { const one = list.length === 1 && isPixel(L); if (cut && (!one || L.text)) { toast('Bir boya katmanı seç.'); return; }
      const seen = one ? null : together(list), piece = cutOut(seen ? { canvas: seen } : L, sel, d.W, d.H); release(seen);
      if (!picture(piece, one ? { material: { ...L.material }, engrave: L.engrave ? { ...L.engrave } : null } : {})) { toast('Kopyalanacak piksel yok.'); return; }
      if (!cut) { toast('Kopyalandı.'); return; } const tok = beginPixels(L, selBox(sel)), g = L.ctx; g.save(); g.globalCompositeOperation = 'destination-out'; g.drawImage(sel, 0, 0); g.restore(); L.touch(); S.commit(endPixels(tok, 'Kes')); return; }
    /* the only layer of the page stays: Cut then takes its pixels, as Photoshop does with the background */
    const last = cut && f.layers.length === all.length; if (last && !(all.length === 1 && isPixel(L) && !L.text)) { toast('Son katman silinemez.'); return; } if (last && L.empty) { toast('Kopyalanacak piksel yok.'); return; }
    const pic = together(list), pb = maskBBox(pic), ids = all.map(l => l.id);
    const layers = all.map(l => { const o = { name: l.name, kind: l.kind || 'pixel', w: l.w, h: l.h, props: propsOf(l), up: ids.indexOf(l.parent), top: list.includes(l), px: null, mask: null }; if (isPixel(l) && !l.empty) { const b = maskBBox(l.canvas, true); if (b) Object.assign(o, { px: crop(l.canvas, b), x: b.x, y: b.y }); } if (l.mask) o.mask = crop(l.mask, { x: 0, y: 0, w: l.mask.width, h: l.mask.height }); return o; });
    keep({ kind: 'layers', layers, canvas: pb ? crop(pic, pb) : null, x: pb ? pb.x : 0, y: pb ? pb.y : 0 }); release(pic);
    if (!cut) { toast(list.length > 1 ? 'Katmanlar kopyalandı.' : isGroup(L) ? 'Grup kopyalandı.' : 'Katman kopyalandı.'); return; }
    if (last) { const tok = beginPixels(L); L.ctx.clearRect(0, 0, d.W, d.H); L.touch(); S.commit(endPixels(tok, 'Kes')); return; }
    structural('Kes', (ff) => { const at = ff.layers.indexOf(all[0]), gone = new Set(all); ff.layers = ff.layers.filter(l => !gone.has(l)); ff.active = Math.max(0, Math.min(ff.layers.length, at) - 1); }); S.multi = null; S.maskEdit = false; buildLayers(S); }

  /* what the page shows (all visible layers), in the selection or everywhere */
  async function copyMerged() { const d = S.doc, all = flattenFaceAlpha(d, d.side), c = d.face.sel ? cutOut({ canvas: all }, d.face.sel, d.W, d.H) : all; if (c !== all) release(all); toast(picture(c, {}) ? 'Görünen her şey birleşik kopyalandı.' : 'Kopyalanacak piksel yok.'); }

  /* where a piece w x h that was at x, y goes: the same place, scaled when it is the same weapon at another resolution (Normal / Hafif); centred when it does not fit */
  const placeOf = (c, x, y, w, h) => { const d = S.doc, k = c.gun && c.gun === d.meta.id && c.W && c.W !== d.W ? d.W / c.W : 1; x *= k; y *= k; w *= k; h *= k; const fits = (c.W * k === d.W && Math.abs(c.H * k - d.H) < 2) || (x >= 0 && y >= 0 && x + w <= d.W && y + h <= d.H); return { k, w, h, x: fits ? x : Math.round((d.W - w) / 2), y: fits ? y : Math.round((d.H - h) / 2) }; };
  /* the part of the page on screen */
  const onScreen = () => { const v = S.view, el = v.canvas || document.querySelector('#view'), W = el.clientWidth, H = el.clientHeight, p = [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => v.toDoc(x, y)), xs = p.map(q => q[0]), ys = p.map(q => q[1]), x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys)); return { x, y, w: Math.min(S.doc.W, Math.max(...xs)) - x, h: Math.min(S.doc.H, Math.max(...ys)) - y }; };
  const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  /* Paste (not Paste in Place): a piece whose old place is outside the selection, or out of sight, goes to the middle of it */
  const near = (p) => { const s = S.doc.face.sel ? selBox(S.doc.face.sel) : null, b = s || onScreen(); if (b && b.w > 0 && b.h > 0 && !meet(p, b)) { p.x = Math.round(b.x + (b.w - p.w) / 2); p.y = Math.round(b.y + (b.h - p.h) / 2); } return p; };

  async function paste(inPlace = false) { const c0 = S.clip; if (c0 && c0.ready) await c0.ready; let url = null; try { url = await api.clip.image(); } catch (e) { /* cannot be read: the app's own copy can still be pasted */ }
    const c = S.clip, own = c && sigOf(url) === c.sig; if (!own && !url) { toast('Panoda görsel yok.'); return; } if (!S.doc) return;
    if (S.maskTarget()) return pasteIntoMask(own ? c : null, url, inPlace);
    if (!own) { await placeImage(await loadImage(url), 'Yapıştırılan'); return; }
    if (c.kind === 'layers') { pasteLayers(c); return; }
    const p = placeOf(c, c.x, c.y, c.canvas.width, c.canvas.height); if (!inPlace) near(p);
    S.addLayer('Yapıştırılan', (L) => { if (c.material) L.material = { ...c.material }; if (c.engrave) L.engrave = engraveAt(c.engrave, p.k); if (p.k !== 1) { L.ctx.imageSmoothingQuality = 'high'; L.ctx.drawImage(c.canvas, p.x, p.y, p.w, p.h); } else L.ctx.drawImage(c.canvas, p.x, p.y); }, { label: 'Yapıştır' }); }

  function pasteLayers(c) { const d = S.doc, box = c.canvas ? { x: c.x, y: c.y, w: c.canvas.width, h: c.canvas.height } : { x: 0, y: 0, w: c.W, h: c.H }, p = placeOf(c, box.x, box.y, box.w, box.h), k = p.k, dx = p.x - box.x * k, dy = p.y - box.y * k; let made = [];
    structural('Yapıştır', (f) => { const group = c.layers.some(o => o.top && o.kind === 'group'), A = f.layer, ip = group && A ? { at: f.layers.indexOf(A) + 1, parent: A.parent ?? null } : insertPoint(f);   /* a group lands above the active layer, never inside the group it was copied from */
      made = c.layers.map(o => { const n = new Layer(o.name, d.W, d.H, o.kind); Object.assign(n, o.props, { material: { ...o.props.material }, style: json(scaleStyle(o.props.style, k)), adj: o.props.adj ? json(o.props.adj) : null, engrave: engraveAt(o.props.engrave, k), text: o.props.text ? textAt(o.props.text, k, dx, dy) : null });
        if (o.px) { const g = n.ctx; g.imageSmoothingQuality = 'high'; g.drawImage(o.px, o.x * k + dx, o.y * k + dy, o.px.width * k, o.px.height * k); }
        if (o.mask) { const on = o.props.maskOn; n.addMask(false); const g = n.mask.getContext('2d'), w = o.mask.width * k, h = o.mask.height * k; if (dx || dy || w < d.W || h < d.H) { g.fillStyle = '#fff'; g.fillRect(0, 0, d.W, d.H); g.clearRect(dx, dy, w, h); } g.imageSmoothingQuality = 'high'; g.drawImage(o.mask, dx, dy, w, h); n.maskOn = on; } n.touch(); return n; });
      made.forEach((n, i) => { const o = c.layers[i]; n.parent = o.top || o.up < 0 ? ip.parent : made[o.up].id; }); f.layers.splice(ip.at, 0, ...made); f.active = ip.at + made.length - 1; });
    const t = made.filter((n, i) => c.layers[i].top); S.multi = t.length > 1 ? new Set(t.map(n => n.id)) : null; S.maskEdit = false; buildLayers(S); }

  /* into the mask that is being edited: bright shows, dark hides; only where the picture is (and in the selection) */
  async function pasteIntoMask(c, url, inPlace) { const d = S.doc, L = d.layer; if (L.locked) { toast(LOCKED); return; } if (c && !c.canvas) { toast('Kopyalanan katmanda maskeye yapışacak piksel yok.'); return; }
    let img = c && c.canvas, p; if (c) { p = placeOf(c, c.x, c.y, img.width, img.height); if (!inPlace) near(p); } else { img = await loadImage(url); const s = d.face.sel ? selBox(d.face.sel) : { x: 0, y: 0, w: d.W, h: d.H }, k = Math.min(1, d.W / img.width, d.H / img.height); p = { w: img.width * k, h: img.height * k }; p.x = s.x + (s.w - p.w) / 2; p.y = s.y + (s.h - p.h) / 2; }
    const mt = S.maskTarget(); if (!mt || S.doc !== d || d.layer !== L) return; const x = Math.floor(p.x), y = Math.floor(p.y), w = Math.ceil(p.w) + 1, h = Math.ceil(p.h) + 1, a = canvas(w, h, 'tmp'), g = a.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, p.x - x, p.y - y, p.w, p.h); if (d.face.sel) { g.globalCompositeOperation = 'destination-in'; g.drawImage(d.face.sel, -x, -y); }
    const px = readPixels(a), id = new ImageData(w, h), o = id.data; for (let i = 0; i < px.length; i += 4) { o[i] = o[i + 1] = o[i + 2] = 255; o[i + 3] = Math.round((px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) * px[i + 3] / 255); }
    const lum = canvas(w, h, 'tmp'); lum.getContext('2d').putImageData(id, 0, 0); const tok = beginPixels(mt, { x, y, w, h }); if (!tok) { release(a, lum); return; }
    const m = mt.ctx; m.save(); m.globalCompositeOperation = 'destination-out'; m.drawImage(a, x, y); m.globalCompositeOperation = 'lighter'; m.drawImage(lum, x, y); m.restore(); release(a, lum); mt.touch(); S.commit(endPixels(tok, 'Maskeye yapıştır')); toast('Maskeye yapıştı: beyaz gösterir, siyah gizler.'); }

  /* Delete without a selection: the mask while it is edited, otherwise the selected layers */
  async function delWhole() { if (blocks(tops()).some(l => l.locked)) { toast(LOCKED); return; } await S.cmd(S.maskTarget() ? 'maskDelete' : 'layerDel'); }

  /* ---------- duplicate ---------- */
  function duplicate() { const list = tops(), out = []; if (!list.length) return; structural(list.length > 1 ? 'Katmanları çoğalt' : 'Katmanı çoğalt', (f) => { for (const t of list) { const [a, b] = blockOf(f, t), map = new Map(), copies = f.layers.slice(a, b + 1).map(o => { const n = copyOf(o, o === t ? o.name + ' kopya' : o.name); map.set(o.id, n.id); return n; }); for (const n of copies) if (map.has(n.parent)) n.parent = map.get(n.parent); f.layers.splice(b + 1, 0, ...copies); out.push(copies[copies.length - 1]); } f.active = f.layers.indexOf(out[out.length - 1]); });
    S.multi = out.length > 1 ? new Set(out.map(l => l.id)) : null; if (S.multi) buildLayers(S); }
  /* the step after `first` and `first` itself become one step */
  function joinWith(first) { const H = S.hist, i = H.pos - 1, b = H.items[i], a = H.items[i - 1]; if (!first || a !== first || H.items.length !== H.pos) return; H.items.splice(i - 1, 2, { label: a.label, bytes: (a.bytes || 0) + (b.bytes || 0), undo() { b.undo(); a.undo(); }, redo() { a.redo(); b.redo(); }, drop() { if (b.drop) b.drop(); if (a.drop) a.drop(); }, cvs: () => [a, b].flatMap(x => (x.cvs ? x.cvs() : [])) }); H.pos--; if (H.onChange) H.onChange(); }
  const lastStep = () => S.hist.items[S.hist.pos - 1];

  /* ---------- arrow keys ---------- */
  /* the selection's outline alone; a row of key presses is one step */
  function nudgeSel(dx, dy) { const d = S.doc, f = d.face, sel = f.sel; if (!sel) return; const m = canvas(d.W, d.H, 'sel'); m.getContext('2d').drawImage(sel, dx, dy); const it = lastStep(), now = performance.now();
    if (it && it.nudge && it.face === f && it.after === sel && S.hist.items.length === S.hist.pos && now - it.at < 1200) { it.after = m; it.at = now; f.sel = m; f.selRev++; release(sel); /* only this step held it */ S.view.redraw(); return; }
    f.sel = m; f.selRev++; S.hist.push({ label: 'Seçimi kaydır', bytes: d.W * d.H * 4, selOnly: true, nudge: true, face: f, before: sel, after: m, at: now, undo() { f.sel = this.before; f.selRev++; }, redo() { f.sel = this.after; f.selRev++; }, cvs() { return [this.before, this.after]; } }); S.view.redraw(); }
  /* e: an arrow key. true: used */
  function arrow(e) { const n = e.shiftKey ? 10 : 1, [dx, dy] = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key], F = S.float, id = S.tool.id, ctrl = e.ctrlKey || e.metaKey; if (e.altKey) return false;
    if (F) { if (F.mode === 'distort') F.q = F.q.map(([x, y]) => [x + dx, y + dy]); else if (F.mode === 'warp') F.P = F.P.map(([x, y]) => [x + dx, y + dy]); else { F.cx += dx; F.cy += dy; } S.updateFloat(); return true; }
    if (ctrl || id === 'move') { S.tools.move.nudge(dx, dy); return true; }
    if (['marquee', 'lasso', 'wand'].includes(id) && S.doc.face.sel && !S.tool.pts) { nudgeSel(dx, dy); return true; }
    return false; }

  return { copy, copyMerged, paste, delWhole, duplicate, joinWith, lastStep, arrow };
}
