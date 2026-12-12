// Check of tool fixes (--selftest=tooltest): double-clicks counted without e.detail (rotate reset, polygon lasso close), a click on a text layer edits it,
// Shift + line snaps to 45°, built-in brush settings survive a save / load, transparency lock keeps the blend mode and the alpha (brush, eraser, gradient),
// grey paints partial values into a layer mask, Clone Stamp dabs above 1024 px are round, filters on an edited mask change the mask, the shortcut help follows
// the custom keymap, and an Alt-pick from the brush sets the foreground.
//   [tool] CASE <name> ok|FAIL ...     [tool] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
import { defaultBrushes, saveUserBrushes, loadUserBrushes } from './brushes.js';
import { runAdjust, helpDialog } from './adjust.js';
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[tool]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const res = []; const kase = async (name, fn) => { try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  /* detail 0 like Electron's pointerdown: only the tools' own click counting can see a double-click */
  const ev = (x, y, extra = {}) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.5, buttons: 1, detail: 0, timeStamp: performance.now(), shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [], ...extra }; };
  const pix = (L, x, y) => [...L.ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data];
  const fresh = async () => { S.cmd('layerNew'); await wait(60); return S.doc.layer; };
  const stroke = async (tool, pts) => { S.setTool(tool); const T = S.tools[tool]; T.down(ev(...pts[0]), pts[0]); for (const p of pts.slice(1)) { T.move(ev(...p), p); await wait(5); } T.up(ev(...pts[pts.length - 1]), pts[pts.length - 1]); await wait(30); };
  try {
    await S.newDoc('ak47'); await wait(500); const W = S.doc.W, H = S.doc.H, k = S.doc.res || 1, C = [Math.round(W / 2), Math.round(H / 2)];
    S.opts.brush.brushId = 'hard'; S.opts.brush.smoothing = 0; S.opts.brush.opacity = 100; S.opts.brush.flow = 100; S.opts.brush.sym = 'none'; S.opts.brush.partLock = false; S.opts.brush.source = 'fg';

    await kase('rotate_double_click', async () => { S.setTool('rotate'); S.view.setRotation(0.7); const T = S.tools.rotate, e = ev(...C); T.down(e, C); T.up(); T.down({ ...e, timeStamp: e.timeStamp + 150 }, C); T.up();
      must(Math.abs(S.view.rot) < 1e-6, 'rotation after a double-click ' + S.view.rot); S.view.setRotation(0.7); T.down({ ...e, timeStamp: e.timeStamp + 2000 }, C); T.up(); must(Math.abs(S.view.rot - 0.7) < 1e-6, 'a single click keeps the rotation'); S.view.setRotation(0); });

    await kase('lasso_poly_double_click', async () => { S.cmd('selNone'); S.setTool('lasso'); S.opts.lasso.kind = 'poly'; S.opts.lasso.op = 'new'; S.opts.lasso.feather = 0; const T = S.tools.lasso, r = 200 * k, t0 = performance.now();
      const pts = [[C[0] - r, C[1] - r], [C[0] + r, C[1] - r], [C[0] + r, C[1] + r], [C[0] - r, C[1] + r]]; pts.forEach((p, i) => T.down(ev(...p, { timeStamp: t0 + i * 1000 }), p)); const last = pts[3]; T.down(ev(...last, { timeStamp: t0 + 3200 }), last);
      must(!T.pts && !!S.doc.face.sel, 'double-click closed the polygon into a selection'); S.opts.lasso.kind = 'free'; S.cmd('selNone'); });

    await kase('text_click_edits', async () => { const L = await fresh(); L.ctx.fillStyle = '#ff0000'; L.ctx.fillRect(C[0] - 20, C[1] - 20, 40, 40); L.touch(); L.text = { text: 'x' }; let got = null; const ed = S.editText, nt = S.newText;
      S.editText = async (l) => { got = l; }; S.newText = async () => { got = 'new'; }; try { S.setTool('text'); await S.tools.text.down(ev(...C), C); } finally { S.editText = ed; S.newText = nt; L.text = null; }
      must(got === L, 'a click on the text layer edits it (' + (got === 'new' ? 'made a new text' : String(got)) + ')'); });

    await kase('shape_line_shift_45', async () => { S.setTool('shape'); S.opts.shape.kind = 'line'; const T = S.tools.shape, a = [C[0], C[1]], b = [C[0] + 300, C[1] + 40];
      T.down(ev(...a), a); T.move(ev(...b, { shiftKey: true }), b); const hb = T.b; T.a = null; must(Math.abs(hb[1] - a[1]) < 0.01 && hb[0] > a[0] + 290, 'line snapped to 0° ' + hb);
      const c = [C[0] + 200, C[1] + 170]; T.down(ev(...a), a); T.move(ev(...c, { shiftKey: true }), c); const hc = T.b; T.a = null; must(Math.abs((hc[0] - a[0]) - (hc[1] - a[1])) < 0.01, 'line snapped to 45° ' + hc); S.opts.shape.kind = 'rect'; });

    await kase('builtin_brush_persist', async () => { const b = S.brushes.find(x => x.id === 'soft'), h0 = b.hardness, s0 = b.spacing; b.hardness = 0.4; b.spacing = 0.33; await saveUserBrushes(S.brushes);
      const fr = defaultBrushes(); await loadUserBrushes(fr); const f = fr.find(x => x.id === 'soft'), g = fr.find(x => x.id === 'hard'); b.hardness = h0; b.spacing = s0; await saveUserBrushes(S.brushes);
      const fr2 = defaultBrushes(); await loadUserBrushes(fr2); const f2 = fr2.find(x => x.id === 'soft');
      must(f.hardness === 0.4 && f.spacing === 0.33 && g.hardness === 0.95, `saved settings come back (${f.hardness}, ${f.spacing}, hard ${g.hardness})`); must(f2.hardness === h0 && f2.spacing === s0, 'back to the defaults after reverting'); });

    await kase('lock_alpha_blend_and_eraser', async () => { const L = await fresh(), x0 = C[0] - 150 * k, y0 = C[1] - 60 * k; L.ctx.fillStyle = 'rgba(200,100,50,0.5)'; L.ctx.fillRect(x0, y0, 300 * k, 120 * k); L.touch(); L.lockAlpha = true;
      const a0 = pix(L, C[0], C[1]); S.opts.brush.size = 60 * k; S.opts.brush.blendMode = 'multiply'; S.fg = '#808080'; await stroke('brush', [[C[0] - 20, C[1]], [C[0] + 20, C[1]]]); const a1 = pix(L, C[0], C[1]);
      S.opts.brush.blendMode = 'source-over'; must(Math.abs(a1[3] - a0[3]) <= 2, `alpha kept under multiply ${a0} -> ${a1}`); must(Math.abs(a1[0] - 100) <= 6 && Math.abs(a1[1] - 50) <= 6, 'multiply applied (not Normal grey) ' + a1);
      const out = pix(L, x0 - 30 * k, C[1]); S.opts.eraser.brushId = 'hard'; S.opts.eraser.size = 60 * k; S.opts.eraser.opacity = 100; S.opts.eraser.flow = 100; S.opts.eraser.smoothing = 0; S.opts.eraser.sym = 'none'; S.opts.eraser.partLock = false; S.bg = '#00ff00';
      const q = [C[0] + 80 * k, C[1]]; await stroke('eraser', [[q[0] - 10, q[1]], [q[0] + 10, q[1]]]); const e1 = pix(L, ...q);
      must(Math.abs(e1[3] - a0[3]) <= 2 && e1[1] > 240 && e1[0] < 15, 'locked eraser paints the background colour, alpha kept ' + e1); must(pix(L, x0 - 30 * k, C[1])[3] === out[3], 'nothing added outside');
      S.setTool('gradient'); Object.assign(S.opts.gradient, { kind: 'linear', blendMode: 'multiply', opacity: 100, repeat: 1, noise: 0, reverse: false, partLock: false, colors: 'fgbg' }); S.fg = '#808080'; S.bg = '#808080';
      const T = S.tools.gradient, ga = [x0, C[1]], gb = [x0 + 300 * k, C[1]], before = pix(L, C[0] - 60 * k, C[1] + 30 * k); T.down(ev(...ga), ga); T.move(ev(...gb), gb); T.up(ev(...gb), gb); await wait(50); const g1 = pix(L, C[0] - 60 * k, C[1] + 30 * k);
      S.opts.gradient.blendMode = 'source-over'; L.lockAlpha = false; must(Math.abs(g1[3] - before[3]) <= 2 && g1[0] < before[0] - 10, `gradient multiply under lock: ${before} -> ${g1}`); return `brush ${a1} eraser ${e1} gradient ${g1}`; });

    await kase('mask_grey_partial', async () => { const L = await fresh(); L.ctx.fillStyle = '#3060ff'; L.ctx.fillRect(0, 0, W, H); L.touch(); S.addMask(false); S.maskEdit = true; await wait(30);
      const m0 = readA(L.mask, C); S.opts.brush.size = 80 * k; S.fg = '#808080'; await stroke('brush', [[C[0] - 10, C[1]], [C[0] + 10, C[1]]]); const m1 = readA(L.mask, C);
      S.fg = '#000000'; const q = [C[0] + 300 * k, C[1]]; await stroke('brush', [[q[0] - 10, q[1]], [q[0] + 10, q[1]]]); const m2 = readA(L.mask, q);
      must(m0 === 255 && m1 > 100 && m1 < 160, `50 % grey half-hides (${m0} -> ${m1})`); must(m2 < 5, 'black hides fully ' + m2); return `grey ${m1}, black ${m2}`; });

    await kase('mask_filter_invert', async () => { const L = S.doc.layer; must(L.mask && S.maskEdit, 'mask from the case before'); const q = [C[0] - 400 * k, C[1]], p0 = pix(L, ...q), a0 = readA(L.mask, q), hp = S.hist.pos;
      await runAdjust(S, 'invert'); const a1 = readA(L.mask, q), p1 = pix(L, ...q); must(a0 > 250 && a1 < 5 && p1.join() === p0.join() && S.hist.pos === hp + 1, `invert changed the mask (${a0} -> ${a1}), not the pixels`);
      S.cmd('undo'); await wait(50); must(readA(L.mask, q) === a0, 'undo puts the mask back'); S.maskEdit = false; });

    await kase('clone_big_round', async () => { const L = await fresh(), cx = Math.round(Math.min(W * 0.25, 800 * k)), cy = Math.round(H / 2), dx = Math.round(1500 * k); L.ctx.fillStyle = '#ff0000'; L.ctx.fillRect(0, 0, W, H); L.ctx.clearRect(cx - 760 * k, 0, 1520 * k, H); L.touch();
      must(cx + dx + 720 * k < W, 'document wide enough ' + W); Object.assign(S.opts.clone, { brushId: 'hard', size: 1400 * k, opacity: 100, flow: 100, smoothing: 0, partLock: false, aligned: false }); S.cloneSrc = [cx + dx, cy]; S.cloneOff = null;
      S.setTool('clone'); const T = S.tools.clone; T.down(ev(cx, cy), [cx, cy]); T.up(ev(cx, cy), [cx, cy]); await wait(50); const far = pix(L, cx + 650 * k, cy), mid = pix(L, cx + 300 * k, cy);
      must(mid[3] > 200 && far[3] > 200, `a 1400 px dab reaches 650 px out (mid ${mid}, far ${far})`); });

    await kase('help_follows_keymap', async () => { const km0 = S.keymap; S.keymap = { tools: { brush: 'Q' }, cmds: { undo: 'CmdOrCtrl+Alt+Z' } }; S.applyKeymap(); let txt = '';
      try { const p = helpDialog('shortcuts'); await wait(100); const m = document.querySelector('.modal'); txt = [...m.querySelectorAll('tr')].map(r => r.textContent).join('|'); m.querySelector('.btn.accent').click(); await p; }
      finally { S.keymap = km0; S.applyKeymap(); }
      must(txt.includes('QFırça') && !txt.includes('BFırça') && txt.includes('Ctrl+Alt+Z / Ctrl+Shift+ZGeri al'), 'rows from the live keymap: ' + txt.slice(0, 160)); });

    await kase('alt_pick_from_brush_is_foreground', async () => { const L = await fresh(); L.ctx.fillStyle = '#12ab34'; L.ctx.fillRect(C[0] - 30, C[1] - 30, 60, 60); L.touch(); S.setTool('brush'); S.fg = '#000000'; S.bg = '#ffffff'; S.opts.eyedropper.sample = 'layer'; S.opts.eyedropper.avg = '1';
      S.tools.eyedropper.down(ev(...C, { altKey: true }), C); const fg1 = S.fg, bg1 = S.bg; S.setTool('eyedropper'); S.tools.eyedropper.down(ev(...C, { altKey: true }), C); const bg2 = S.bg;
      must(fg1.toLowerCase() === '#12ab34' && bg1.toLowerCase() === '#ffffff', `Alt from the brush picks the foreground (fg ${fg1}, bg ${bg1})`); must(bg2.toLowerCase() === '#12ab34', 'Alt with the eyedropper itself still picks the background ' + bg2); });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
function readA(c, [x, y]) { return c.getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data[3]; }
