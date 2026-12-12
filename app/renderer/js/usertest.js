// User walk-through (--selftest=usertest [--testlang=de]): does what a user does, step by step, in the chosen language, and takes a
// screenshot after every step so a person can look at the result (layout, clipped or untranslated text). Errors thrown anywhere
// (window errors, unhandled promise rejections, a step that throws) are logged; every step runs even when an earlier one failed.
//   [user] STEP <n> <name> ok|ERROR ...      [user] PAGE ERROR ...      [user] RESULT {json}
// Native file dialogs are not shown in this mode (main.js answers them as cancelled), so the steps use folders they choose themselves.
// The texts here are for developers (log), never shown in the interface.
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[user]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const LANG = new URLSearchParams(location.search).get('testlang') || 'de';
  const root = await api.user.path(), OUT = root + '\\usertest\\';
  const errors = [], steps = []; let n = 0;
  addEventListener('error', (e) => { const m = 'window error: ' + (e.message || e.error); errors.push(m); log('PAGE ERROR', m); });
  addEventListener('unhandledrejection', (e) => { const m = 'unhandled rejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason); errors.push(m); log('PAGE ERROR', String(m).slice(0, 400)); });
  const shot = async (name) => { S.view && S.view.redraw(); await wait(350); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await api.test.capture(OUT + String(n).padStart(2, '0') + '_' + name + '.png'); };
  const step = async (name, fn) => { n++; try { await fn(); await shot(name); steps.push([n, name, 'ok']); log('STEP', n, name, 'ok'); } catch (e) { const m = String(e && (e.stack || e.message) || e).split('\n').slice(0, 3).join(' | '); steps.push([n, name, m]); errors.push(name + ': ' + m); log('STEP', n, name, 'ERROR', m); try { await shot(name + '_error'); } catch (e2) { /* no screenshot */ } } };
  const modal = () => document.querySelector('#modalRoot > .back:first-child .modal');
  const okModal = async () => { const b = document.querySelector('#modalRoot > .back:first-child .mf .accent'); if (!b) throw new Error('no dialog OK button'); b.click(); await wait(250); };
  const cancelModals = async () => { for (let i = 0; i < 6 && document.querySelector('#modalRoot > *'); i++) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(150); } };
  /* opens a dialog through a command, takes its screenshot, then applies (fill sets values first) or cancels it */
  const viaDialog = async (name, open, { fill = null, apply = true } = {}) => { const p = open(); await wait(450); if (!modal()) throw new Error('the dialog did not open'); if (fill) await fill(modal()); await shot(name + '_dialog'); if (apply) await okModal(); else await cancelModals(); await Promise.race([Promise.resolve(p), wait(8000)]); await wait(200); };
  const ev = (x, y, extra = {}) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.6, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [], ...extra }; };
  const drag = async (tool, pts, extra = {}) => { S.setTool(tool); const T = S.tools[tool]; await T.down(ev(...pts[0], extra), pts[0]); for (const p of pts.slice(1)) { T.move && T.move(ev(...p, extra), p); await wait(8); } T.up && await T.up(ev(...pts[pts.length - 1], extra), pts[pts.length - 1]); await wait(80); };
  const gunPoint = (fx, fy) => { const d = S.doc, t = d.tpl[d.side]; for (let r = 0; r < 600; r += 4) for (let a = 0; a < 6.28; a += 0.4) { const x = Math.round(d.W * fx + Math.cos(a) * r), y = Math.round(d.H * fy + Math.sin(a) * r); if (x < 0 || y < 0 || x >= d.W || y >= d.H) continue; if (t.part[y * d.W + x] !== 0) return [x, y]; } return [Math.round(d.W * fx), Math.round(d.H * fy)]; };
  const line = (a, b, k = 24) => Array.from({ length: k + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k]);
  const tmp = root + '\\usertest-files'; let proj = null;
  try {
    await step('home_language', async () => { const sel = document.getElementById('homeLang'); sel.value = LANG; sel.dispatchEvent(new Event('change')); await wait(900); });
    await step('home_search', async () => { const q = document.getElementById('gunSearch'); q.value = 'ak'; q.dispatchEvent(new Event('input')); await wait(400); });
    await step('home_search_clear', async () => { const q = document.getElementById('gunSearch'); q.value = ''; q.dispatchEvent(new Event('input')); await wait(300); });
    await step('open_ak47', async () => { await S.newDoc('ak47'); await wait(700); });
    await step('bucket_color_part', async () => { S.setTool('bucket'); S.opts.bucket.target = 'part'; S.opts.bucket.source = 'fg'; S.setFg ? S.setFg('#2a6fd8') : (S.fg = '#2a6fd8'); const p = gunPoint(0.5, 0.5); await S.tools.bucket.down(ev(...p), p); await wait(200); });
    await step('bucket_pattern_stock', async () => { S.opts.bucket.source = 'pattern'; S.pattern = S.patterns.find(p => p.id === 'camo'); S.opts.bucket.patScale = 250; const p = gunPoint(0.86, 0.32); await S.tools.bucket.down(ev(...p), p); await wait(200); });
    await step('brush_options_bar', async () => { S.setTool('brush'); await wait(200); });
    await step('brush_stroke', async () => { S.cmd('layerNew'); await wait(100); S.fg = '#ffd23a'; S.opts.brush.size = 50 * (S.doc.res || 1); await drag('brush', line(gunPoint(0.3, 0.45), gunPoint(0.7, 0.45))); });
    await step('pattern_brush', async () => { S.opts.brush.source = 'pattern'; S.pattern = S.patterns.find(p => p.id === 'carbon'); S.opts.brush.size = 120 * (S.doc.res || 1); await drag('brush', line(gunPoint(0.25, 0.6), gunPoint(0.6, 0.6))); });
    await step('pattern_brush_tint', async () => { S.opts.brush.source = 'tint'; S.fg = '#d43a2f'; await drag('brush', line(gunPoint(0.25, 0.7), gunPoint(0.6, 0.7))); S.opts.brush.source = 'fg'; });
    await step('patterns_panel', async () => { document.querySelector('#pBrushes .ph button[data-t="pattern"]').click(); await wait(200); });
    await step('pattern_click_with_brush', async () => { const it = [...document.querySelectorAll('#pBrushes .bgrid .bitem')][2]; it.click(); await wait(300); });
    await step('hide_pattern', async () => { const it = [...document.querySelectorAll('#pBrushes .bgrid .bitem:not(.on)')][0]; it.querySelector('.hd').click(); await wait(200); });
    await step('show_hidden_patterns', async () => { const b = [...document.querySelectorAll('#pBrushes .bactions button')].pop(); b.click(); await wait(200); });
    await step('unhide_pattern', async () => { const h = document.querySelector('#pBrushes .bgrid .bitem.hid .hd'); if (h) h.click(); S.showHidden = false; document.querySelector('#pBrushes .ph button[data-t="brush"]').click(); await wait(200); });
    await step('brushes_panel_hide', async () => { const it = [...document.querySelectorAll('#pBrushes .bgrid .bitem:not(.on)')][3]; it.querySelector('.hd').click(); await wait(200); const b = [...document.querySelectorAll('#pBrushes .bactions button')].pop(); b.click(); await wait(200); });
    await step('brushes_panel_restore', async () => { for (const h of document.querySelectorAll('#pBrushes .bgrid .bitem.hid .hd')) { h.click(); await wait(100); } S.showHidden = false; document.querySelector('#pBrushes .ph button[data-t="brush"]').click(); await wait(200); });
    await step('wand_part_select', async () => { S.setTool('wand'); S.opts.wand.mode = 'part'; const p = gunPoint(0.42, 0.75); await S.tools.wand.down(ev(...p), p); await wait(200); });
    await step('gradient_in_selection', async () => { S.cmd('layerNew'); await wait(100); const a = gunPoint(0.35, 0.75), b = gunPoint(0.5, 0.75); await drag('gradient', [a, b]); });
    await step('deselect', async () => { await S.cmd('selNone'); });
    await step('text_dialog', async () => { await viaDialog('text', () => { S.setTool('text'); const p = gunPoint(0.45, 0.4); return S.tools.text.down(ev(...p), p); }, { fill: async (m) => { const ta = m.querySelector('textarea, input[type=text]'); if (ta) { ta.value = 'IRIS'; ta.dispatchEvent(new Event('input')); } } }); });
    await step('layer_context_menu', async () => { const row = document.querySelector('#pLayers .lyr:not(.lyr-top):not(.lyr-bottom)'); row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: innerWidth - 260, clientY: 420 })); await wait(250); });
    await step('layer_context_menu_close', async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); const m = document.getElementById('ctxMenu'); if (m) m.remove(); await wait(100); });
    await step('layer_style', async () => { S.select(S.doc.face.layers.findIndex(l => (l.kind || 'pixel') === 'pixel' && !l.text)); await viaDialog('layer_style', () => S.cmd('layerStyle'), { fill: async (m) => { for (const row of [...m.querySelectorAll('div[style*="cursor:pointer"]')].slice(0, 3)) { const c = row.querySelector('input[type=checkbox]'); if (c) c.click(); await wait(60); } } }); });
    await step('material', async () => { await viaDialog('material', () => S.materialDialog(), { fill: async (m) => { const s = m.querySelector('select'); if (s) { s.value = [...s.options][2].value; s.dispatchEvent(new Event('change')); } } }); });
    await step('filter_blur', async () => { await viaDialog('filter_blur', () => S.cmd('flt:blur')); });
    await step('filter_wear', async () => { await viaDialog('filter_wear', () => S.cmd('flt:wear')); });
    await step('adjustment_layer', async () => { await viaDialog('adj_hs', () => S.cmd('adjLayer:hs')); });
    await step('fill_dialog', async () => { /* Fill works on paint layers (the adjustment layer above is still selected) */ S.select(S.doc.face.layers.findIndex(l => (l.kind || 'pixel') === 'pixel' && !l.text)); await S.cmd('selAll'); await viaDialog('fill', () => S.cmd('fill'), { apply: false }); await S.cmd('selNone'); });
    await step('free_transform', async () => { S.select(S.doc.face.layers.findIndex(l => (l.kind || 'pixel') === 'pixel' && !l.text)); await S.cmd('transform'); await wait(300); });
    await step('free_transform_commit', async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(250); if (S.float) S.commitFloat && S.commitFloat('Taşı'); });
    await step('mirror_other_side', async () => { const p = S.cmd('mirrorSide'); await wait(500); if (modal()) await okModal(); await Promise.race([p, wait(5000)]); });
    await step('switch_side', async () => { await S.cmd('toggleSide'); await wait(400); if (modal()) await okModal(); });
    await step('view_options', async () => { await S.cmd('viewRulers'); await S.cmd('viewGrid'); await wait(200); });
    await step('view_options_off', async () => { await S.cmd('viewRulers'); await S.cmd('viewGrid'); await wait(100); });
    await step('preview_3d', async () => { await S.toggle3d(true); await wait(2500); });
    await step('preview_3d_close', async () => { await S.toggle3d(false); await wait(300); });
    await step('panel_wider', async () => { const sx = document.querySelector('.split-x'); const r = sx.getBoundingClientRect(), x = r.left + 3, y = r.top + 200;
      sx.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 7 })); for (let i = 1; i <= 10; i++) { sx.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x - i * 15, clientY: y, pointerId: 7 })); await wait(16); } sx.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x - 150, clientY: y, pointerId: 7 })); await wait(300); });
    await step('brush_panel_taller', async () => { const sy = document.querySelector('.split-y'); const r = sy.getBoundingClientRect(), x = r.left + 100, y = r.top + 3;
      sy.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 8 })); for (let i = 1; i <= 10; i++) { sy.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y + i * 12, pointerId: 8 })); await wait(16); } sy.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y + 120, pointerId: 8 })); await wait(300); });
    await step('panels_reset', async () => { document.querySelector('.split-x').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); document.querySelector('.split-y').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await wait(300); });
    await step('undo_redo', async () => { for (let i = 0; i < 4; i++) { await S.cmd('undo'); await wait(60); } for (let i = 0; i < 4; i++) { await S.cmd('redo'); await wait(60); } });
    await step('export', async () => { await api.fs.mkdir?.(tmp + '\\export').catch?.(() => {}); await S.exportTo(tmp + '\\export'); await wait(300); });
    await step('save', async () => { proj = tmp + '\\usertest.kskin'; await S.saveTo(proj); await wait(300); });
    await step('back_home', async () => { const p = S.cmd('new'); await wait(400); /* unsaved work: 'Kaydetme' (a safety copy is kept) */ const dz = document.querySelector('#modalRoot .mf .discard'); if (dz) dz.click(); else if (modal()) await okModal(); await Promise.race([p, wait(3000)]); await wait(300); });
    await step('reopen_project', async () => { if (!proj) throw new Error('nothing saved'); await S.openProject(proj); await wait(800); });
    await step('help', async () => { await viaDialog('help', () => S.cmd('help'), { apply: false }); });
    await step('shortcuts', async () => { await viaDialog('shortcuts', () => S.cmd('shortcuts'), { apply: false }); });
    await step('perf_info', async () => { await viaDialog('perf_info', () => S.cmd('perfInfo'), { apply: false }); });
    await step('new_blank_image', async () => { const p = S.cmd('newImage'); await wait(450); if (modal()) { await shot('new_image_dialog'); await okModal(); } await Promise.race([p, wait(5000)]); await wait(400); });
    await step('image_size', async () => { await viaDialog('image_size', () => S.cmd('imageSize'), { apply: false }); });
    await step('canvas_size', async () => { await viaDialog('canvas_size', () => S.cmd('canvasSize'), { apply: false }); });
  } catch (e) { errors.push('walk: ' + (e && e.message)); log('ERROR', e && (e.stack || e.message)); }
  finally { log('RESULT ' + JSON.stringify({ lang: LANG, steps: steps.length, failed: steps.filter(s => s[2] !== 'ok').map(s => s[0] + ' ' + s[1]), errors: errors.length })); api.test.done(0); }
}
