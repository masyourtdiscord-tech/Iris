// Checks of the bug-fix round (--selftest=fixtest): new layer names never repeat, opening a plain image keeps the wand's / bucket's
// 'part' mode for the next skin, a layer can be dragged to the bottom and a drop that changes nothing records no step, Merge Down
// refuses a hidden upper layer, Delete layer works with a stale multi-selection, Fill refuses a group, a missing recent project
// leaves the list, the command search lists Redo once, and a gradient stop can be dragged.
//   [fix] CASE <name> ok|FAIL ...     [fix] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[fix]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms)); const res = [];
  const kase = async (name, fn) => { try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const modal = () => document.querySelector('#modalRoot .mf');   // a dialog's button row (present while a dialog is open)
  const idx = (L) => S.doc.face.layers.indexOf(L);
  try {
    await kase('wand_mode_kept', async () => { S.opts.wand.mode = 'part'; S.opts.bucket.target = 'part'; S.createImageDoc({ name: 'x', W: 400, H: 300, bgColor: null }); await wait(200);
      must(S.opts.wand.mode === 'part' && S.opts.bucket.target === 'part', `wand ${S.opts.wand.mode} bucket ${S.opts.bucket.target}`); return 'kept'; });
    await kase('layer_names', async () => { const a = S.addLayer(), b = S.addLayer(), names = S.doc.face.layers.map(l => l.name); must(new Set(names).size === names.length, 'names ' + names.join('|')); return names.join(', '); });
    await S.newDoc('ak47'); await wait(400);
    const A = S.addLayer('A'), B = S.addLayer('B'), C = S.addLayer('C');
    await kase('drag_to_bottom', async () => { const p0 = S.hist.pos; S.moveLayer(idx(C), 0, false, null, true); must(idx(C) === 0 && S.hist.pos === p0 + 1, `C at ${idx(C)}, steps ${S.hist.pos - p0}`); return 'C at the bottom'; });
    await kase('noop_drop', async () => { const p0 = S.hist.pos, order = S.doc.face.layers.map(l => l.id).join(); S.moveLayer(idx(B), idx(A)); must(S.hist.pos === p0 && S.doc.face.layers.map(l => l.id).join() === order, 'a step was recorded'); return 'no step'; });
    await kase('merge_hidden_refused', async () => { B.visible = false; S.select(idx(B)); const n = S.doc.face.layers.length; await S.cmd('layerMerge'); await wait(100); must(S.doc.face.layers.length === n && S.doc.face.layers.includes(B), 'hidden layer merged away'); B.visible = true; return 'refused'; });
    await kase('stale_multi_delete', async () => { S.select(idx(A)); S.multi = new Set([987654, 987655]); const n = S.doc.face.layers.length; await S.cmd('layerDel'); await wait(100); must(S.doc.face.layers.length === n - 1 && !S.doc.face.layers.includes(A), 'nothing deleted'); return 'deleted'; });
    await kase('fill_group_refused', async () => { await S.cmd('groupNew'); await wait(100); const g = S.doc.face.layer; must(g && g.kind === 'group', 'no group'); const p0 = S.hist.pos; const pr = S.cmd('fill'); await wait(300); const m = modal(); if (m) { const c = m.querySelector('.mf button:not(.accent)'); if (c) c.click(); } await pr; must(!m && S.hist.pos === p0, 'fill dialog opened on a group'); return 'refused'; });
    await kase('missing_recent', async () => { const p = 'C:\\iris-yok\\yok.kskin'; S.recent = [p, ...(S.recent || [])]; await S.openProject(p); await wait(100); must(!S.recent.includes(p), 'still listed'); return 'dropped'; });
    await kase('palette_redo_once', async () => { const items = await api.menu.items(), n = items.filter(i => i.cmd === 'redo').length; must(n === 1, 'redo listed ' + n + ' times'); return items.length + ' commands'; });
    await kase('gradient_stop_drag', async () => { const pr = S.cmd('gradientEdit'); await wait(400); const m = modal(); must(m, 'no editor'); const R = document.getElementById('modalRoot'), st = R.querySelectorAll('.gstop'); must(st.length >= 2, 'stops ' + st.length);
      const wrap = st[0].parentElement, r = wrap.getBoundingClientRect(), x0 = parseFloat(st[0].style.left), ev = (t, x) => new PointerEvent(t, { bubbles: true, clientX: x, clientY: r.top + 40, pointerId: 1, buttons: 1 });
      st[0].dispatchEvent(ev('pointerdown', r.left + x0 + 7)); wrap.dispatchEvent(ev('pointermove', r.left + 200)); wrap.dispatchEvent(ev('pointerup', r.left + 200)); await wait(100);
      const xs = [...R.querySelectorAll('.gstop')].map(e => parseFloat(e.style.left)); const moved = xs.some(x => Math.abs(x - (200 - 7)) < 3); const c = [...R.querySelectorAll('button')].find(b => !b.classList.contains('accent') && /İptal|Cancel|Vazgeç/.test(b.textContent)); if (c) c.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await Promise.race([pr, wait(1500)]);
      must(moved, 'stops at ' + xs.join(', ')); return 'dragged to 200'; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
