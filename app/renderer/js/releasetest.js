// Checks of the 0.5 release work (--selftest=releasetest): empty layers without a canvas (memory step 9), undo rectangles and fills
// limited to the selection / part box and a free transform without full copies (step 6), the shared dialog's accessibility,
// history guards, translated attributes and the small safety fixes.
//   [release] CASE <name> ok|FAIL ...     [release] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
import { Layer, flattenFace, materialMap, serialize } from './doc.js';
import { combineSel, maskFromPath, partMask, fillThrough, selBox, drawLocked, patMatrix } from './paint.js';
import { History } from './history.js';
import { dialog, readPixels, canvas, release } from './util.js';
import { squareToQuad } from './mesh.js';
import { adjFilter } from './adjcore.js';
import { iconSvg } from './tools.js';
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[release]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const OUT = (await api.user.path()) + '\\releasetest\\'; const res = [];
  const kase = async (name, fn) => { try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  /* a hash of a canvas's pixels; an empty layer hashes as a transparent canvas of its size */
  const hashC = (c) => { const p = readPixels(c), u = new Uint32Array(p.buffer, p.byteOffset, p.length >> 2); let a = 0x811c9dc5 ^ u.length, b = 0x9e3779b9; for (let i = 0; i < u.length; i++) { const v = u[i]; a = Math.imul(a ^ v, 0x01000193); b = (Math.imul(b ^ v, 0x85ebca6b) + i) | 0; } return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36); };
  const hashL = (L) => (L.empty ? 'empty' : hashC(L.canvas));
  const ev = (x, y) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.5, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [] }; };
  const stroke = (x0, y0, x1, y1) => { S.tool.down(ev(x0, y0), [x0, y0]); for (let k = 1; k <= 8; k++) { const x = x0 + (x1 - x0) * k / 8, y = y0 + (y1 - y0) * k / 8; S.tool.move(ev(x, y), [x, y]); } S.tool.up(ev(x1, y1), [x1, y1]); };
  /* a point inside the gun silhouette of the face shown */
  const gunPoint = (fx, fy) => { const d = S.doc, m = d.tpl[d.side].mask, p = readPixels(m); for (let r = 0; r < 400; r++) for (let k = 0; k < 16; k++) { const x = Math.round(d.W * fx + Math.cos(k) * r * 4), y = Math.round(d.H * fy + Math.sin(k) * r * 4); if (x >= 0 && y >= 0 && x < d.W && y < d.H && p[(y * d.W + x) * 4 + 3] > 200) return [x, y]; } throw new Error('no gun point'); };
  try {
    await S.newDoc('ak47'); await wait(500); let d = S.doc;
    await kase('lazy_empty_layers', async () => {
      const empties = ['L', 'R'].map(s => d.faces[s].layers.filter(l => (l.kind || 'pixel') === 'pixel' && l.empty).length);
      must(empties[0] >= 1 && empties[1] >= 1, 'no empty layer after newDoc ' + empties);
      /* composing, material maps, saving and thumbnails never give an empty layer a canvas */
      const a0 = Layer.lazyAllocs; for (const s of ['L', 'R']) { release(flattenFace(d, s, '#5b606a', 0.25)); release(materialMap(d, s, 0.25, 'mtl')); } await serialize(d); S.view.redraw(); await wait(200);
      must(Layer.lazyAllocs === a0, (Layer.lazyAllocs - a0) + ' canvases made by readers');
      const L = d.faces[d.side].layers.find(l => (l.kind || 'pixel') === 'pixel' && l.empty); d.face.active = d.face.layers.indexOf(L);
      S.setTool('brush'); const o = S.opts.brush, keep = { size: o.size, sym: o.sym, partLock: o.partLock, mat: o.mat }; Object.assign(o, { size: 50, sym: 'none', partLock: false, mat: '' });
      const [x, y] = gunPoint(0.45, 0.4); stroke(x, y, x + 150, y); Object.assign(o, keep);
      must(!L.empty && readPixels(L.canvas, x + 75, y, 1, 1)[3] > 100, 'stroke did not paint the layer'); const h1 = hashL(L);
      S.cmd('undo'); await wait(50); must(readPixels(L.canvas, x + 75, y, 1, 1)[3] === 0, 'undo left paint'); S.cmd('redo'); await wait(50); must(hashL(L) === h1, 'redo differs');
      /* a new layer is empty until painted; duplicating and saving it keep it empty */
      const who = []; Layer.onLazy = (l) => who.push((l.name || '?') + ' <- ' + String(new Error().stack).split('\n').slice(2, 6).map(s => s.trim()).join(' < ')); S.cmd('layerNew'); await wait(60); const N = d.layer; Layer.onLazy = null; must(N.empty, 'new layer has a canvas: ' + who.join(' || ')); S.cmd('layerDup'); await wait(30); must(d.layer.empty && d.layer !== N, 'duplicate of an empty layer has a canvas');
      const p = OUT + 'lazy.kskin'; await S.saveTo(p); await S.openProject(p); await wait(800); d = S.doc; const e2 = d.faces[d.side].layers.filter(l => (l.kind || 'pixel') === 'pixel' && l.empty).length;
      must(e2 >= 2, 'empty layers after reopen ' + e2); must(d.faces[d.side].layers.some(l => !l.empty && readPixels(l.canvas, x + 75, y, 1, 1)[3] > 100), 'painted layer lost on reopen');
      return `${empties} empty layers after newDoc; readers made no canvas; stroke, undo, redo, new, duplicate, save and reopen keep empty layers empty`; });
    await kase('box_undo_part_fill', async () => {
      S.cmd('layerNew'); await wait(30); const L = d.layer; S.setTool('bucket'); const o = S.opts.bucket, keep = { target: o.target, source: o.source, opacity: o.opacity }; Object.assign(o, { target: 'part', source: 'fg', opacity: 100 }); S.fg = '#20c040';
      const [x, y] = gunPoint(0.3, 0.5), W = d.W, H = d.H; S.tool.down(ev(x, y), [x, y]); Object.assign(o, keep);
      const it = S.hist.items[S.hist.pos - 1]; must(it && /kova/i.test(it.label), 'no bucket step'); const m = partMask(d.tpl[d.side], W, H, x, y), b = selBox(m); release(m); must(it.bytes <= (b.w + 4) * (b.h + 4) * 4 && it.bytes < W * H * 4, 'part fill step holds ' + it.bytes + ' bytes for a ' + b.w + 'x' + b.h + ' part'); must(readPixels(L.canvas, x, y, 1, 1)[1] > 150, 'part not filled');
      const h1 = hashL(L); S.cmd('undo'); await wait(30); must(readPixels(L.canvas, x, y, 1, 1)[3] === 0, 'undo left the fill'); S.cmd('redo'); await wait(30); must(hashL(L) === h1, 'redo differs');
      return `step ${(it.bytes / 1048576).toFixed(1)} MB for a part box ${b.w}x${b.h} (layer ${(W * H * 4 / 1048576).toFixed(1)} MB); undo / redo exact`; });
    await kase('box_fill_same_pixels', async () => {
      /* the box-limited fillThrough paints exactly what the old whole-layer fill painted: colour, pattern with a transform, tint, transparency lock with a blend */
      const W = d.W, H = d.H, sel = maskFromPath(W, H, (g) => { g.ellipse(W * 0.4, H * 0.45, W * 0.12, H * 0.2, 0.3, 0, 7); }, 6);
      const tile = canvas(37, 23), tg = tile.getContext('2d'); tg.fillStyle = '#a0f'; tg.fillRect(0, 0, 37, 23); tg.fillStyle = '#ff0'; tg.fillRect(3, 4, 15, 9);
      const oldFill = (layer, mask, o) => { const t = canvas(W, H), g = t.getContext('2d'); if (o.pattern) { const p = g.createPattern(o.pattern, 'repeat'); p.setTransform(patMatrix(o.patScale, o.patAngle, o.patOx, o.patOy)); g.fillStyle = p; } else g.fillStyle = o.color; g.fillRect(0, 0, W, H);
        if (o.pattern && o.tint) { const p = g.fillStyle; g.globalCompositeOperation = 'multiply'; g.fillStyle = o.tint; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'destination-in'; g.fillStyle = p; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
        g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0); const lg = layer.ctx; if (layer.lockAlpha) drawLocked(lg, layer.canvas, t, o.blend, o.opacity, { x: 0, y: 0, w: W, h: H }); else { lg.save(); lg.globalAlpha = o.opacity; lg.globalCompositeOperation = o.blend; lg.drawImage(t, 0, 0); lg.restore(); } release(t); };
      const base = (lock) => { const L = new Layer('t', W, H); const g = L.ctx; g.fillStyle = 'rgba(200,60,30,0.7)'; g.fillRect(W * 0.3, H * 0.2, W * 0.3, H * 0.5); L.lockAlpha = lock; return L; };
      const cases = [{ color: '#3366ff', opacity: 0.8, blend: 'source-over' }, { pattern: tile, patScale: 1, patAngle: 0, patOx: 0, patOy: 0, opacity: 0.7, blend: 'screen' }, { pattern: tile, patScale: 1.7, patAngle: 25, patOx: 13, patOy: 7, opacity: 1, blend: 'multiply' }, { pattern: tile, tint: '#40ff80', patScale: 0.6, patAngle: -40, patOx: 0, patOy: 0, opacity: 0.6, blend: 'source-over' }, { color: '#ffffff', opacity: 0.9, blend: 'overlay', lock: true }];
      let n = 0; const diffs = []; for (const c of cases) { const A = base(!!c.lock), B = base(!!c.lock); oldFill(A, sel, { patScale: 1, patAngle: 0, patOx: 0, patOy: 0, ...c }); fillThrough(B, sel, { ...c, W, H }); const pa = readPixels(A.canvas), pb = readPixels(B.canvas); let mx = 0, cnt = 0; for (let i = 0; i < pa.length; i++) { const df = Math.abs(pa[i] - pb[i]); if (df) { cnt++; if (df > mx) mx = df; } } release(A.canvas, B.canvas); diffs.push(mx + '/' + cnt); must(mx === 0, 'case ' + n + ' differs: max ' + mx + ' in ' + cnt + ' channels'); n++; }
      release(sel, tile); return n + ' fills (colour, pattern, pattern + transform + blend, tinted pattern, locked overlay) equal the whole-layer fill'; });
    await kase('float_without_copies', async () => {
      S.cmd('layerNew'); await wait(30); const L = d.layer, W = d.W, H = d.H, g = L.ctx; g.fillStyle = '#e03030'; g.fillRect(W * 0.2, H * 0.3, W * 0.1, H * 0.2); g.fillStyle = '#3030e0'; g.fillRect(W * 0.5, H * 0.3, W * 0.1, H * 0.2); L.touch();
      const h0 = hashL(L); combineSel(d.face, maskFromPath(W, H, (gg) => gg.rect(W * 0.18, H * 0.28, W * 0.14, H * 0.24)), 'new', W, H);
      S.beginFloat('move'); const F = S.float; must(F && !F.base && !F.tok, 'float still makes a base copy or an undo snapshot'); must(L.canvas && hashL(L) === h0, 'layer changed while floating');
      F.cx += W * 0.05; F.cy += H * 0.1; S.updateFloat(); S.commitFloat('Taşı'); await wait(30);
      const it = S.hist.items[S.hist.pos - 1]; must(it && it.label === 'Taşı', 'no move step'); const pxBytes = it.bytes - W * H * 4; must(pxBytes < 0.25 * W * H * 4, 'move step holds ' + (pxBytes / (W * H * 4)).toFixed(2) + ' of a layer');
      const at = (fx, fy) => readPixels(L.canvas, Math.round(W * fx), Math.round(H * fy), 1, 1);
      must(at(0.25, 0.4)[3] === 0 || at(0.25, 0.4)[0] > 200, 'old place'); must(at(0.3, 0.5)[0] > 200, 'red block not at the new place'); must(at(0.55, 0.4)[2] > 200, 'blue block (outside the selection) moved or lost');
      const h1 = hashL(L); S.cmd('undo'); await wait(30); must(hashL(L) === h0, 'undo does not restore the layer'); S.cmd('redo'); await wait(30); must(hashL(L) === h1, 'redo differs');
      S.cmd('selNone'); return `move step ${(pxBytes / 1048576).toFixed(1)} MB of pixels; no copies while floating; undo / redo exact`; });
    await kase('dialog_a11y', async () => {
      const opener = document.querySelector('#btn3d'); opener.focus();
      const pr = dialog({ title: 'Deneme', fields: [{ key: 'a', label: 'A', type: 'number', value: 1 }, { key: 'b', label: 'B', type: 'check', value: true }] }); await wait(50);
      const m = document.querySelector('#modalRoot .modal'); must(m.getAttribute('role') === 'dialog' && m.getAttribute('aria-modal') === 'true', 'role / aria-modal');
      const t = document.getElementById(m.getAttribute('aria-labelledby')); must(t && t.textContent === 'Deneme', 'aria-labelledby does not name the title');
      const list = [...m.querySelectorAll('button,input,select')]; list[list.length - 1].focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      must(document.activeElement === list[0], 'Tab from the last control did not wrap to the first');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })); must(document.activeElement === list[list.length - 1], 'Shift+Tab from the first did not wrap to the last');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); const v = await pr; must(v === null, 'Escape did not cancel'); must(document.activeElement === opener, 'focus did not go back to the opener');
      /* the layer style dialog uses the same structure */
      S.cmd('layerNew'); await wait(30); const g = d.layer.ctx; g.fillStyle = '#fff'; g.fillRect(100, 100, 200, 100); d.layer.touch(); const lp = S.cmd('layerStyle'); await wait(150);
      const lm = document.querySelector('#modalRoot .modal'); must(lm && lm.getAttribute('role') === 'dialog', 'layer style dialog has no role'); lm.querySelector('.btn.accent').click(); await lp;
      return 'role, aria-modal, aria-labelledby, Tab trap both ways, Escape, focus back; layer style dialog shares it'; });
    await kase('history_guards', async () => {
      let calls = 0; const Hh = new History(() => calls++); Hh.push(null); must(Hh.items.length === 0 && calls === 0, 'push(null) was stored');
      const log2 = []; const ok = (n) => ({ label: n, bytes: 0, undo() { log2.push('u' + n); }, redo() { log2.push('r' + n); } });
      Hh.push(ok(1)); Hh.push({ label: 'bad', bytes: 0, undo() { throw new Error('boom'); }, redo() { } }); Hh.push(ok(3)); calls = 0;
      must(Hh.undo() && Hh.pos === 2, 'undo of a good step'); must(!Hh.undo() && Hh.pos === 2, 'a throwing undo moved pos to ' + Hh.pos);
      Hh.redo(); calls = 0; Hh.jump(0); must(Hh.pos === 2 && calls === 1, 'jump stopped at the bad step with one callback (pos ' + Hh.pos + ', calls ' + calls + ')');
      calls = 0; Hh.jump(3); must(Hh.pos === 3 && calls === 1, 'jump forward: pos ' + Hh.pos + ' calls ' + calls);
      return 'push(null) ignored; a throwing undo keeps pos; jump calls onChange once'; });
    await kase('i18n_attributes', async () => {
      const box = document.createElement('div'); box.innerHTML = '<textarea placeholder="Komut ara… (ör. bulanıklık, katman, aynala)">Kaydet</textarea><input type="button" value="Kaydet"><img alt="Kaydet"><select><optgroup label="Kaydet"><option>Kaydet</option></optgroup></select>';
      document.body.append(box); const t0 = document.title; S.cmd('lang:en'); await wait(800);
      const ta = box.querySelector('textarea'), ib = box.querySelector('input'), im = box.querySelector('img'), og = box.querySelector('optgroup');
      const r = { ph: ta.getAttribute('placeholder'), text: ta.value, btn: ib.value, alt: im.getAttribute('alt'), og: og.getAttribute('label') };
      S.cmd('lang:tr'); await wait(500); const back = { ph: ta.getAttribute('placeholder'), btn: ib.value, alt: im.getAttribute('alt'), og: og.getAttribute('label') }; box.remove();
      must(r.ph && !/Komut ara/.test(r.ph), 'textarea placeholder not translated: ' + r.ph); must(r.text === 'Kaydet', 'textarea text was translated: ' + r.text);
      must(r.btn === 'Save' && r.alt === 'Save' && r.og === 'Save', 'button / alt / optgroup: ' + JSON.stringify(r)); must(back.btn === 'Kaydet' && back.alt === 'Kaydet' && back.og === 'Kaydet' && /Komut ara/.test(back.ph), 'not restored: ' + JSON.stringify(back));
      must(document.title === t0, 'window title changed: ' + document.title); return 'placeholder, button value, alt and optgroup label translate and come back; the textarea text stays'; });
    await kase('view_destroy', async () => {
      /* a second view on its own canvases: after destroy() its frame loop no longer draws and its timers are cleared */
      const { View } = await import('./view.js'); const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:200px;height:120px;opacity:0;pointer-events:none';
      const a = document.createElement('canvas'), b = document.createElement('canvas'); host.append(a, b); document.body.append(host);
      const V = new View(a, b, S); let draws = 0; const d0 = V.draw.bind(V); V.draw = () => { draws++; d0(); }; V.need = true; for (let i = 0; i < 50 && !draws; i++) await wait(60);   /* a busy PC takes longer to draw a frame */ must(draws > 0, 'the view never drew');
      V.destroy(); const n = draws; V.need = true; await wait(200); must(draws === n, 'the frame loop still draws after destroy'); must(V._ro === null && V._mq === null, 'observer or media query kept');
      V.destroy(); host.remove(); return 'frame loop, resize observer, media query and timers stop; a second destroy() is harmless'; });
    await kase('knife_edge', async () => {
      /* "Silah parçalarına ayır" on knives: the thin cutting edge of the blade becomes its own layer, a rounded handle never gets one */
      const out = [];
      for (const id of ['knife_bayonet', 'knife_karambit', 'knife_m9']) {
        await S.newDoc(id); await wait(400); const dk = S.doc, L = dk.face.layers[0]; dk.face.active = 0; L.ctx.fillStyle = '#7d8590'; L.ctx.fillRect(0, 0, dk.W, dk.H); L.touch();
        const pr = S.splitByParts(); await wait(300); document.querySelector('#modalRoot .modal .btn.accent').click(); await pr; await wait(200);
        const E = dk.face.layers.find(l => l.name === 'Keskin kenar'), A = dk.face.layers.filter(l => /^Ağız/.test(l.name)); must(E && !E.empty, id + ': no cutting-edge layer');
        const cnt = (c) => { const p = readPixels(c); let n = 0; for (let i = 3; i < p.length; i += 16) if (p[i] > 127) n++; return n; }, ne = cnt(E.canvas), na = A.reduce((s, l) => s + (l.empty ? 0 : cnt(l.canvas)), 0);
        must(ne > 0 && ne < na, id + ': edge ' + ne + ' vs blade ' + na);
        out.push(id + ' ' + Math.round(ne / (ne + na) * 100) + '%'); }
      return 'cutting edge split off: ' + out.join(', '); });
    await kase('bake', async () => {
      /* Bake on both faces: two layers on top (multiply AO, screen edge light) that darken recesses, never touch the material map, survive save / open and go away with one undo */
      await S.newDoc('deagle'); await wait(400); const db = S.doc;
      for (const s of ['L', 'R']) { const f = db.faces[s], L = f.layers[f.layers.length - 1], g = L.ctx; g.fillStyle = '#c8a040'; g.fillRect(0, 0, db.W, db.H); L.touch(); }
      const mtl0 = hashC(materialMap(db, 'L', 0.25, 'mtl')), col0 = flattenFace(db, 'L', '#000', 0.25), h0 = S.hist.pos;
      const pr = S.bakeCmd(); await wait(300); document.querySelector('#modalRoot .modal .btn.accent').click(); await pr;
      for (const s of ['L', 'R']) { const bl = db.faces[s].layers.filter(l => l.bake); must(bl.length === 2 && bl.every(l => !l.empty && l.noWear), s + ': bake layers ' + bl.map(l => l.name)); must(db.faces[s].layers.slice(-2).every(l => l.bake), s + ': bake layers not on top'); }
      must(S.hist.pos === h0 + 1, 'not one undo step'); must(hashC(materialMap(db, 'L', 0.25, 'mtl')) === mtl0, 'the material map changed');
      const col1 = flattenFace(db, 'L', '#000', 0.25), a = readPixels(col0), b = readPixels(col1); let darker = 0, n = 0; for (let i = 0; i < a.length; i += 4) { if (a[i + 3] < 255 || (a[i] === 0 && a[i + 1] === 0)) continue; n++; if (b[i] + b[i + 1] + b[i + 2] < a[i] + a[i + 1] + a[i + 2] - 30) darker++; }
      must(darker > n * 0.02 && darker < n * 0.9, 'shaded pixels ' + darker + ' / ' + n);
      /* Kir (grime) reads the baked inner corners: it runs on a paint layer and changes it */
      { db.face.active = db.face.layers.findIndex(l => !l.bake && (l.kind || 'pixel') === 'pixel' && !l.empty); const GL = db.layer, gh0 = hashC(GL.canvas), gp = S.cmd('flt:grime'); await wait(400); document.querySelector('#modalRoot .modal .btn.accent').click(); await gp; await wait(100); must(hashC(GL.canvas) !== gh0, 'grime with the bake changed nothing'); }
      const p2 = OUT + 'bake.kskin'; await S.saveTo(p2); await S.openProject(p2); await wait(600); const d2 = S.doc; must(d2.faces.L.layers.filter(l => l.bake).length === 2, 'bake flag lost on reopen');
      S.cmd('undo'); return 'two bake layers per face; ' + Math.round(darker / n * 100) + '% of the gun shaded; material map unchanged; one undo step; kept on reopen'; });
    await kase('small_fixes', async () => {
      const z = readPixels(canvas(4, 4), 0, 0, 0, 3); must(z.length === 0, 'zero-width read'); const z2 = readPixels(canvas(4, 4), 1, 1, -2, 2); must(z2.length === 0, 'negative read');
      const f = squareToQuad([[0, 0], [10, 0], [0, 10], [10, 10]]); let bad = 0; for (let u = 0; u <= 1; u += 0.05) for (let v = 0; v <= 1; v += 0.05) { const [x, y] = f(u, v); if (!Number.isFinite(x) || !Number.isFinite(y)) bad++; } must(!bad, bad + ' non-finite points of a folded quad');
      must(!/-/.test(adjFilter('bc', { b: -250, c: -400 })) && !/-\d/.test(adjFilter('hs', { h: 0, s: -300, l: -150 }).replace(/hue-rotate\([^)]*\)/, '')), 'negative filter amounts: ' + adjFilter('bc', { b: -250, c: -400 }));
      const a = iconSvg('gradient'), b = iconSvg('gradient'), ida = /id="([^"]+)"/.exec(a)[1], idb = /id="([^"]+)"/.exec(b)[1]; must(ida !== idb && a.includes('url(#' + ida + ')') && b.includes('url(#' + idb + ')'), 'gradient icon ids ' + ida + ' / ' + idb);
      return 'empty reads, folded quad, negative filters, unique icon ids'; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
