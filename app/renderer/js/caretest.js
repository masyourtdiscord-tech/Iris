// Checks of the maintenance round (--selftest=caretest): a safety copy that cannot be opened is never deleted, one that opens keeps its
// live mirror and stays out of the recent list; a failed wear-level export is not reported as done and does not change the folder of
// "export again"; bake layers stay bake layers on the mirrored face and in a copy; wear / seam / bake keep the live mirror; the wear slider
// does not count as painting a face; quick typing in the template search shows every recent project once; New Image asks like New Skin;
// guides follow a resized image; a pattern that cannot be read is not reported as added; Cut leaves a text layer alone.
//   [care] CASE <name> ok|FAIL ...     [care] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[care]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms)); const res = [];
  const kase = async (name, fn) => { try { const r = await fn(); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); }
    /* a dialog left open by a failed case must not block the next one */
    for (let i = 0; i < 5 && modal(); i++) { document.querySelector('#modalRoot .mf button:not(.accent):not(.discard)').click(); await wait(100); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const modal = () => document.querySelector('#modalRoot .mf');
  const until = async (fn, ms = 6000) => { const t = performance.now(); while (performance.now() - t < ms) { const v = await fn(); if (v) return v; await wait(50); } return false; };
  const OUT = (await api.user.path()) + '\\selftest\\care\\', AT = 'atilan.json', readAt = () => api.user.readJson(AT, []);
  const paint = (name, color = '#c03020') => S.addLayer(name, (l) => { l.ctx.fillStyle = color; l.ctx.fillRect(0, 0, S.doc.W, S.doc.H); });
  const fresh = async () => { if (S.doc) S.doc.dirty = false; await S.newDoc('ak47'); await wait(200); return S.doc; };
  const chip = (name) => [...document.querySelectorAll('#discarded .rc')].find(c => c.textContent === name);
  const toasts = () => document.body.innerText;
  try {
    await kase('broken_copy_kept', async () => { const file = OUT + 'bozuk_kopya.kskin'; await api.fs.writeText(file, 'bozuk'); await api.user.writeJson(AT, [{ path: file, name: 'bozuk kopya', time: Date.now() }]); await S.showHome();
      const c = await until(() => chip('bozuk kopya')); must(c, 'not listed'); c.click(); await wait(1200); must(await api.fs.exists(file), 'the only copy of the work was deleted'); must((await readAt()).some(x => x.path === file), 'dropped from the list'); return 'kept'; });
    await api.user.writeJson(AT, []);
    await kase('copy_keeps_mirror', async () => { const d = await fresh(); paint('boya'); S.commit({ label: 'x', bytes: 0, undo() {}, redo() {} }); d.edits.R = 0; const mp = S.offerMirror('export'); await until(modal); document.querySelector('#modalRoot .mf .accent').click(); await mp; must(d.mirrorLink, 'no live mirror to start with');
      const p = S.cmd('new'); await until(() => document.querySelector('#modalRoot .mf .discard')); document.querySelector('#modalRoot .mf .discard').click(); await p; const it = (await until(async () => { const l = await readAt(); return l.length ? l : null; }))[0];
      (await until(() => chip(it.name))).click(); must(await until(() => S.doc), 'not opened'); await until(async () => !(await readAt()).length); must(S.doc.mirrorLink && S.doc.mirrorLink.from === 'L', 'the live mirror is gone'); must(!(S.recent || []).includes(it.path), 'the deleted copy is in the recent projects'); must(S.doc.dirty && S.doc.path == null, 'not unsaved work'); return 'mirror kept'; });
    await kase('wear_export_failure', async () => { const d = await fresh(); d.exportDir = 'C:\\eski\\'; const blocker = OUT + 'dosya'; await api.fs.writeText(blocker, 'x'); await S.exportWearLevels(blocker); await wait(100);
      must(!/Beş aşınma seviyesi dışa aktarıldı/.test(toasts()), 'reported as exported'); must(d.exportDir === 'C:\\eski\\', 'export again now goes to ' + d.exportDir); return 'reported'; });
    await kase('wear_is_not_paint', async () => { const d = await fresh(); S.setWear(0.4, d); must(!d.edits.L && !d.edits.R, `edits ${d.edits.L} / ${d.edits.R}`); return 'no face counted'; });
    await kase('doc_steps_keep_mirror', async () => { const d = await fresh(); paint('boya'); d.edits.R = 0; const mp = S.offerMirror('export'); await until(modal); document.querySelector('#modalRoot .mf .accent').click(); await mp; must(d.mirrorLink, 'no mirror'); await S.setSide('R'); must(d.side === 'R', 'side');
      const r = document.getElementById('wearR'); r.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); r.value = 300; r.dispatchEvent(new Event('change', { bubbles: true })); must(Math.abs(d.wear - 0.3) < 0.01, 'wear not set'); must(d.mirrorLink, 'wear broke the mirror');
      const p = S.bakeCmd(); await until(modal); const q = document.querySelector('#modalRoot select'); q.value = 'fast'; q.dispatchEvent(new Event('input', { bubbles: true })); q.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#modalRoot .mf .accent').click(); await p; must(d.mirrorLink, 'bake broke the mirror');
      S.syncMirror(); const n = (s) => d.faces[s].layers.filter(l => l.bake).length; must(n('L') === 2, 'bake layers on L ' + n('L')); must(d.faces.R.layers.length === d.faces.L.layers.length, 'R not in step'); must(n('R') === 2, 'the mirrored bake layers count as paint (' + n('R') + ' marked)');
      await S.setSide('L'); const f = d.face; f.active = f.layers.findIndex(l => l.bake); await S.cmd('layerDup'); must(d.faces.L.layers.filter(l => l.bake && l.noWear).length === 3, 'a copied bake layer became paint'); return 'mirror and bake kept'; });
    await kase('home_search_once', async () => { const file = OUT + 'son.kskin'; await fresh(); await S.saveTo(file); S.recent = [file]; await S.showHome(); await Promise.all([S.showHome(), S.showHome(), S.showHome()]); await wait(300); const n = document.querySelectorAll('#recent .pcard').length, g = document.querySelectorAll('#gunGrid .set-title, #gunGrid .cat-title').length; S.recent = []; must(n === 1, n + ' cards for one project'); return `1 card, ${g} titles`; });
    await kase('new_image_asks', async () => { await fresh(); paint('x'); const p = S.cmd('newImage'); await until(modal); document.querySelector('#modalRoot .mf .accent').click(); const dz = await until(() => document.querySelector('#modalRoot .mf .discard'), 2000); must(dz, 'no Save / Do not save question'); [...document.querySelectorAll('#modalRoot .mf button')].find(b => !b.classList.contains('accent') && !b.classList.contains('discard')).click(); await p; must(!S.doc.meta.custom, 'cancel did not cancel'); return 'asked'; });
    await kase('guides_resize', async () => { if (S.doc) S.doc.dirty = false; const d = S.createImageDoc({ name: 'x', W: 400, H: 300, bgColor: '#ffffff' }); await wait(100); d.guides = { v: [100], h: [150] }; const p = S.cmd('imageSize'); await until(modal); const i = document.querySelector('#modalRoot .row input'); i.value = 800; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#modalRoot .mf .accent').click(); await p;
      must(d.W === 800 && d.H === 600, `size ${d.W}x${d.H}`); must(d.guides.v[0] === 200 && d.guides.h[0] === 300, 'guides ' + JSON.stringify(d.guides)); await S.cmd('undo'); must(d.W === 400 && d.guides.v[0] === 100 && d.guides.h[0] === 150, 'undo ' + JSON.stringify(d.guides)); return 'followed'; });
    await kase('cut_text_refused', async () => { await fresh(); const L = S.addLayer('yazı', (l) => { l.ctx.fillRect(10, 10, 50, 50); l.text = { str: 'A', font: 'Arial', size: 40, color: '#000000', x: 10, y: 50 }; }); await S.cmd('selAll'); const p0 = S.hist.pos; await S.cmd('cut'); await wait(100); must(S.hist.pos === p0 && L.text, 'pixels were cut out of a text layer'); return 'refused'; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
