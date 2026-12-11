// Panel layout check (--selftest=paneltest [--testlang=de]): every handle is found by hit-testing the screen point a user would
// grab (document.elementFromPoint), then dragged with pointer events: the column width, the brushes panel height, floating the
// layers and brushes panels by their headers, using a floating panel, docking it back at the top, collapsing, the header menu
// reset. Screenshots after each step.   [panel] STEP <n> <name> ok|FAIL ...   [panel] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[panel]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const LANG = new URLSearchParams(location.search).get('testlang') || 'de';
  const OUT = (await api.user.path()) + '\\paneltest\\'; const res = []; let n = 0;
  const shot = async (name) => { await wait(250); await api.test.capture(OUT + String(n).padStart(2, '0') + '_' + name + '.png'); };
  const step = async (name, fn) => { n++; try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([n, name, 'ok']); log('STEP', n, name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([n, name, String(e && e.message || e)]); log('STEP', n, name, 'FAIL', String(e && (e.stack || e.message) || e).split('\n').slice(0, 2).join(' | ')); } await shot(name); };
  const center = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 12)]; };
  /* what a real pointer at (x, y) would hit */
  const hit = (x, y) => document.elementFromPoint(x, y);
  const pe = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true });
  /* a drag from (x0, y0) to (x1, y1): down on the element under the pointer, moves on the element under the pointer at each point (or the captured one) */
  const dragAt = async (x0, y0, x1, y1, captured = null) => { const t0 = hit(x0, y0); if (!t0) throw new Error('nothing under the pointer'); t0.dispatchEvent(pe('pointerdown', x0, y0)); await wait(20);
    for (let i = 1; i <= 12; i++) { const x = x0 + (x1 - x0) * i / 12, y = y0 + (y1 - y0) * i / 12; (captured || hit(x, y) || document.body).dispatchEvent(pe('pointermove', x, y)); await wait(16); }
    (captured || hit(x1, y1) || document.body).dispatchEvent(pe('pointerup', x1, y1)); await wait(150); return t0; };
  const P = (id) => document.getElementById(id), R = (el) => el.getBoundingClientRect();
  try {
    const sel = document.getElementById('homeLang'); sel.value = LANG; sel.dispatchEvent(new Event('change')); await wait(500);
    await S.newDoc('ak47'); await wait(500); S.setTool('brush'); await wait(200);
    await step('start', async () => true);
    await step('column_wider', async () => { const sx = document.querySelector('.split-x'), [x, y] = center(sx); const t = hit(x, y); if (t !== sx) throw new Error('the handle is covered by ' + (t && (t.id || t.className))); const w0 = R(P('panels')).width;
      await dragAt(x, y, x - 140, y, sx); const w1 = R(P('panels')).width; return w1 > w0 + 100 ? `${Math.round(w0)} -> ${Math.round(w1)}` : false; });
    await step('brushes_taller', async () => { const sy = P('pBrushes').querySelector('.split-y'), [x, y] = center(sy); const t = hit(x, y); if (t !== sy) throw new Error('the handle is covered by ' + (t && (t.id || t.className))); const h0 = R(P('pBrushes').querySelector('.pb')).height;
      await dragAt(x, y, x, y + 120, sy); const h1 = R(P('pBrushes').querySelector('.pb')).height; return h1 > h0 + 80 ? `${Math.round(h0)} -> ${Math.round(h1)}` : false; });
    await step('layers_float', async () => { const ph = P('pLayers').querySelector('.ph'); ph.scrollIntoView({ block: 'center' }); await wait(100); const [x, y] = center(ph); await dragAt(x, y, 500, 260); return P('pLayers').classList.contains('float') && R(P('pLayers')).left < 600; });
    await step('layers_usable_floating', async () => { const n0 = P('pLayers').querySelectorAll('.lyr').length; await S.cmd('layerNew'); await wait(150); const n1 = P('pLayers').querySelectorAll('.lyr').length; return n1 > n0; });
    await step('layers_float_resize', async () => { P('pLayers').style.width = '420px'; P('pLayers').style.height = '520px'; await wait(700); const f = S.ui.layout.float.pLayers; return f.w === 420 && f.h === 520; });
    await step('brushes_float', async () => { const ph = P('pBrushes').querySelector('.ph'), r = R(ph), x = r.right - 70, y = r.top + 8; const t = hit(x, y); await dragAt(x, y, 260, 520); return P('pBrushes').classList.contains('float') ? 'grabbed ' + (t && (t.className || t.tagName)) : false; });
    await step('color_collapse', async () => { const b = P('pColor').querySelector('.pt-col'), [x, y] = center(b); const t = hit(x, y); t.click(); await wait(150); return P('pColor').classList.contains('collapsed'); });
    await step('all_floating', async () => { const b = P('pColor').querySelector('.pt-float'); b.click(); await wait(200); return document.getElementById('editor').classList.contains('nodock'); });
    await step('layers_dock_back', async () => { const ph = P('pLayers').querySelector('.ph'), [x, y] = center(ph); await dragAt(x, y, innerWidth - 30, 120); return !P('pLayers').classList.contains('float') && P('pLayers').parentElement.id === 'panels'; });
    await step('brushes_dock_above_layers', async () => { const ph = P('pBrushes').querySelector('.ph'), r = R(ph), x = r.right - 70, y = r.top + 8; await dragAt(x, y, innerWidth - 60, R(P('pLayers')).top + 5); const o = [...P('panels').querySelectorAll('.panel')].map(p => p.id); return o.indexOf('pBrushes') >= 0 && o.indexOf('pBrushes') < o.indexOf('pLayers') ? o.join(',') : false; });
    await step('header_menu_reset', async () => { const ph = P('pLayers').querySelector('.ph'), [x, y] = center(ph); hit(x, y).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: x, clientY: y })); await wait(200);
      const items = [...document.querySelectorAll('#ctxMenu > div')]; const it = items[items.length - 1]; if (!it) throw new Error('no menu'); it.click(); await wait(300);
      const o = [...P('panels').querySelectorAll('.panel')].map(p => p.id).join(','); return o === 'pColor,pBrushes,pLayers' && !document.querySelector('.panel.float') && !document.querySelector('.panel.collapsed') ? o : false; });
    await step('layers_after_reset', async () => { await S.cmd('layerNew'); await wait(150); return P('pLayers').querySelectorAll('.lyr').length > 2; });
  } catch (e) { log('ERROR', e && e.stack); }
  finally { log('RESULT ' + JSON.stringify({ lang: LANG, steps: res.length, failed: res.filter(r => r[2] !== 'ok').map(r => r[0] + ' ' + r[1] + ': ' + r[2]) })); api.test.done(0); }
}
