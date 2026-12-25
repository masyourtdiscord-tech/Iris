// Checks of the project tabs (--selftest=tabstest): what belongs to one project never reaches another. History, saving, autosave, recovery, live mirror
// and export per tab; the unsaved question when a tab closes; copy in one tab and paste in another; memory with 8 tabs.
//   [tabs] CASE <name> ok|FAIL ...     [tabs] MEM {json}     [tabs] RESULT {json}
// Tabs are switched and closed through the real bar (doctabs.js: .pt, .pt.on, .pt-x). Everything else the test needs from app.js is in API below.
// The texts here are for developers (log), never shown in the interface. It writes to the SYSTEM clipboard (paste_between_tabs).
import { flattenFace } from './doc.js';
import { readPixels, release } from './util.js';

/* The names app.js has to offer, in one place. A missing one fails the cases that need it (it never passes as "skipped"):
     S.tabs.list()        the open projects in bar order: [{ id, doc }]
     S.autosaveNow(id?)   writes the backup of that tab (the active one without an id); true when it is written
     S.autosaves()        the backups on disk: [{ id, file, name }] */
const API = (S) => ({
  list: () => { if (!S.tabs || typeof S.tabs.list !== 'function') throw new Error('S.tabs.list is missing'); return S.tabs.list(); },
  autosaves: async () => { if (typeof S.autosaves !== 'function') throw new Error('S.autosaves is missing'); return S.autosaves(); } });

export async function run(S) {
  const api = window.api, log = (...a) => api.log('[tabs]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms)), T = API(S), res = [];
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const until = async (fn, ms = 8000) => { const t = performance.now(); while (performance.now() - t < ms) { const v = await fn(); if (v) return v; await wait(50); } return false; };
  const OUT = (await api.user.path()) + '\\selftest\\tabs\\';
  const RED = [208, 32, 32], BLUE = [32, 64, 208], GREEN = [32, 160, 64], css = (c) => `rgb(${c.join()})`, near = (p, c) => p[3] > 200 && c.every((v, i) => Math.abs(p[i] - v) < 14);

  /* ---------- dialogs ---------- */
  const modal = () => document.querySelector('#modalRoot .mf');
  const press = (what) => { const m = modal(); must(m, 'no dialog to answer'); const b = what === 'save' ? m.querySelector('.accent') : what === 'discard' ? m.querySelector('.discard') : m.querySelector('button:not(.accent):not(.discard)'); must(b, 'the dialog has no button for ' + what); b.click(); };

  /* ---------- the bar ---------- */
  const tabEls = () => [...document.querySelectorAll('.pt')], onEl = () => document.querySelector('.pt.on');
  const elOf = (d) => { const t = T.list().find(x => x.doc === d); must(t, 'the project has no tab'); const el = tabEls().find(e => e.__id === t.id); must(el, 'the bar does not show the project'); return el; };
  const go = async (d) => { if (S.doc === d) return; elOf(d).click(); must(await until(() => S.doc === d), 'a click on the tab did not open its project'); await wait(60); };
  /* one project hides the bar: the last one is closed with the command */
  const askClose = (d) => { const el = tabEls().find(e => e.__id === T.list().find(x => x.doc === d)?.id); if (el) el.querySelector('.pt-x').click(); else S.cmd('closeTab'); };
  const isOpen = (d) => T.list().some(t => t.doc === d);
  const closeAll = async () => { for (let i = 0; i < 20 && T.list().length; i++) { const d = T.list()[0].doc; d.dirty = false; askClose(d); if (await until(() => modal() || !isOpen(d), 3000) && modal()) press('discard'); must(await until(() => !isOpen(d)), 'a clean tab does not close'); } };
  const kase = async (name, fn) => { try { await closeAll(); const r = await fn(); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); }
    catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); }
    for (let i = 0; i < 5 && modal(); i++) { press('cancel'); await wait(100); } };

  /* ---------- projects ---------- */
  const open = async (gun = 'ak47') => { const n = T.list().length; await S.newDoc(gun, { tab: true }); must(await until(() => T.list().length === n + 1), `${T.list().length} tabs after opening one more than ${n}`); await wait(80); return S.doc; };
  const paint = (name, col) => S.addLayer(name, (l) => { l.ctx.fillStyle = css(col); l.ctx.fillRect(0, 0, S.doc.W, S.doc.H); });
  const names = (d, side = d.side) => d.faces[side].layers.map(l => l.name).join();
  const mid = (d, side = d.side) => { const c = flattenFace(d, side), p = [...readPixels(c, Math.round(d.W * 0.5), Math.round(d.H * 0.5), 1, 1)]; release(c); return p; };
  /* two projects of the SAME weapon: the hardest pair to keep apart */
  const pair = async () => { const a = await open(); paint('kırmızı', RED); const b = await open(); must(a !== b && a.meta.id === b.meta.id, 'the second project replaced the first'); paint('mavi', BLUE); return [a, b]; };
  const fileOf = async (p) => JSON.parse(await api.gz.unpack(await api.fs.read(p))), layersIn = (j) => j.faces.L.layers.map(l => l.name).join();
  const bytes = async (p) => { const u = new Uint8Array(await api.fs.read(p)); let x = 2166136261; for (let i = 0; i < u.length; i++) x = Math.imul(x ^ u[i], 16777619); return u.length + ':' + (x >>> 0); };

  try {
    /* ---------- history ---------- */
    await kase('history_stays_apart', async () => { const [a, b] = await pair(); paint('mavi 2', GREEN); await go(a); const n = names(a), pb = names(b);
      await S.cmd('undo'); must(!names(a).includes('kırmızı'), 'undo did nothing in the first tab'); must(names(b) === pb, 'undo in one tab changed the other: ' + names(b)); await S.cmd('redo'); must(names(a) === n, 'redo ' + names(a));
      await go(b); await S.cmd('undo'); must(!names(b).includes('mavi 2') && names(b).includes('mavi'), 'the steps of the second tab are gone: ' + names(b)); must(names(a) === n, 'the first tab changed: ' + names(a));
      await go(a); await go(b); await S.cmd('redo'); must(names(b).includes('mavi 2'), 'the redo steps did not survive a switch'); return names(a) + ' / ' + names(b); });
    await kase('undo_stops_at_its_own_start', async () => { const [a, b] = await pair(); await go(a); for (let i = 0; i < 6; i++) await S.cmd('undo'); must(names(b).includes('mavi'), 'undo went on into the other project'); must(!names(a).includes('kırmızı'), 'its own step was not undone'); });
    await kase('pending_work_is_not_carried', async () => { const [a, b] = await pair(); await go(a); await S.cmd('transform'); must(S.float, 'no transform to start with'); const nb = names(b), pb = mid(b).join(); await go(b); await wait(100); must(!S.float || S.float.L !== a.layer, 'the transform of the first tab is still held'); must(names(b) === nb && mid(b).join() === pb, 'the transform landed in the other project'); await go(a); must(near(mid(a), RED), 'the transformed layer lost its paint: ' + mid(a)); });
    await kase('side_and_selection_per_tab', async () => { const [a, b] = await pair(); await go(a); await S.setSide('R'); await S.cmd('selAll'); await go(b); must(b.side === 'L', 'the face of the other tab changed'); must(!b.face.sel, 'the selection came along'); await go(a); must(a.side === 'R' && a.face.sel, 'the face or the selection was forgotten'); must(document.querySelector('.side-tab.on')?.dataset.side === 'R', 'the face buttons show the other tab'); });

    /* ---------- saving ---------- */
    await kase('save_goes_to_its_own_file', async () => { const [a, b] = await pair(); a.path = OUT + 'bir.kskin'; b.path = OUT + 'iki.kskin'; a.dirty = b.dirty = true;
      await go(a); await S.cmd('save'); must(await until(() => !a.dirty), 'the first project was not saved'); must(b.dirty, 'saving one tab marked the other as saved'); must(!(await api.fs.exists(b.path)) || layersIn(await fileOf(b.path)).includes('mavi'), 'the other file was written');
      await go(b); await S.cmd('save'); must(await until(() => !b.dirty), 'the second project was not saved'); const fa = layersIn(await fileOf(a.path)), fb = layersIn(await fileOf(b.path)); must(fa.includes('kırmızı') && !fa.includes('mavi'), 'first file: ' + fa); must(fb.includes('mavi') && !fb.includes('kırmızı'), 'second file: ' + fb); return fa + ' / ' + fb; });
    await kase('switch_while_saving', async () => { const [a, b] = await pair(); a.path = OUT + 'yarış.kskin'; a.dirty = b.dirty = true; await go(a); const p = S.cmd('save'); elOf(b).click(); await p; must(await until(() => !a.dirty), 'the save was lost'); must(b.dirty && b.path == null, 'the other project took the save: ' + b.path); const f = layersIn(await fileOf(OUT + 'yarış.kskin')); must(f.includes('kırmızı') && !f.includes('mavi'), 'the file holds ' + f); return f; });
    await kase('same_file_opens_once', async () => { const a = await open(); paint('kırmızı', RED); a.path = OUT + 'tek.kskin'; await S.cmd('save'); await until(() => !a.dirty); const b = await open(); await S.openProject(OUT + 'tek.kskin', { tab: true }); await wait(200); must(T.list().length === 2, `${T.list().length} tabs`); must(S.doc === a, 'the open tab of that file was not shown'); must(isOpen(b), 'the other project was closed'); });

    /* ---------- autosave and recovery ---------- */
    await kase('autosave_per_tab', async () => { const [a, b] = await pair(); a.dirty = b.dirty = true; await go(a); must(await S.autosaveNow(), 'no backup of the first tab'); await go(b); must(await S.autosaveNow(), 'no backup of the second tab'); const l = await T.autosaves(); must(l.length === 2 && l[0].file !== l[1].file, `${l.length} backups for 2 projects`);
      const c = []; for (const x of l) c.push(layersIn(await fileOf(x.file))); must(c.filter(x => x.includes('kırmızı') && !x.includes('mavi')).length === 1 && c.filter(x => x.includes('mavi') && !x.includes('kırmızı')).length === 1, 'contents ' + c.join(' / ')); return c.join(' / '); });
    await kase('saving_drops_only_its_backup', async () => { const [a, b] = await pair(); a.dirty = b.dirty = true; await go(a); await S.autosaveNow(); await go(b); await S.autosaveNow(); const idB = T.list().find(t => t.doc === b).id; await go(a); await S.clearAutosave(); const l = await T.autosaves(); must(l.length === 1 && l[0].id === idB, 'left: ' + JSON.stringify(l.map(x => x.name))); });
    await kase('recovery_brings_every_tab', async () => { const [a, b] = await pair(); a.dirty = b.dirty = true; await go(a); await S.autosaveNow(); await go(b); await S.autosaveNow(); const l = await T.autosaves(), keep = []; for (const x of l) keep.push([x.file, await api.fs.read(x.file)]); const info = await api.user.readJson('autosave.json', null);
      /* as after a crash: no project open, the backups on disk */
      await closeAll(); for (const [f, data] of keep) await api.fs.write(f, new Uint8Array(data)); await api.user.writeJson('autosave.json', info); const p = S.offerRecovery(); for (let i = 0; i < 4 && await until(modal, 2500); i++) { press('save'); await wait(400); } await p; await wait(300);
      const got = T.list().map(t => names(t.doc, 'L')); must(got.length === 2, `${got.length} projects came back`); must(got.some(x => x.includes('kırmızı')) && got.some(x => x.includes('mavi')), got.join(' / ')); must(T.list().every(t => t.doc.dirty), 'recovered work counts as saved'); return got.join(' / '); });

    /* ---------- the unsaved question ---------- */
    await kase('close_asks_cancel_keeps', async () => { const [a, b] = await pair(); a.dirty = true; b.dirty = false; await go(b); askClose(a); must(await until(modal, 3000), 'a tab with unsaved work closed without a question'); press('cancel'); await wait(300); must(isOpen(a) && isOpen(b) && a.dirty, 'Cancel did not keep the tab'); must(names(a).includes('kırmızı'), 'the work changed'); });
    await kase('close_clean_does_not_ask', async () => { const [a, b] = await pair(); a.dirty = false; await go(b); askClose(a); must(await until(() => !isOpen(a) || modal(), 3000), 'not closed'); must(!modal(), 'asked although nothing was unsaved'); must(S.doc === b && names(b).includes('mavi'), 'the active project changed'); });
    await kase('close_discard_keeps_a_copy', async () => { await api.user.writeJson('atilan.json', []); const [a, b] = await pair(); a.dirty = true; await go(b); askClose(a); must(await until(modal, 3000), 'no question'); press('discard'); must(await until(() => !isOpen(a)), 'not closed'); const l = await until(async () => { const x = await api.user.readJson('atilan.json', []); return x.length ? x : null; }, 5000); must(l, 'no safety copy'); const c = layersIn(await fileOf(l[0].path)); must(c.includes('kırmızı') && !c.includes('mavi'), 'the copy is of the other project: ' + c); must(isOpen(b) && names(b).includes('mavi'), 'the other project changed'); return c; });
    await kase('close_save_writes_that_tab', async () => { const [a, b] = await pair(); a.path = OUT + 'kapat.kskin'; a.dirty = b.dirty = true; await go(b); askClose(a); must(await until(modal, 3000), 'no question'); press('save'); must(await until(() => !isOpen(a)), 'not closed'); const f = layersIn(await fileOf(OUT + 'kapat.kskin')); must(f.includes('kırmızı') && !f.includes('mavi'), 'the file holds ' + f); must(isOpen(b) && b.dirty && b.path == null, 'the other project was saved'); return f; });
    await kase('closing_the_app_sees_every_tab', async () => { const [a, b] = await pair(); a.dirty = true; b.dirty = false; await go(b); must(typeof S.unsavedTabs === 'function', 'S.unsavedTabs is missing'); const l = S.unsavedTabs(); must(l.length === 1 && l[0].doc === a, 'unsaved work in a tab behind is not seen: ' + l.length); });

    /* ---------- live mirror ---------- */
    await kase('mirror_per_tab', async () => { const [a, b] = await pair(); await go(a); a.edits.R = 0; const p = S.offerMirror('export'); must(await until(modal, 3000), 'no mirror offer'); press('save'); await p; must(a.mirrorLink, 'no live mirror to start with'); must(!b.mirrorLink, 'the mirror belongs to both'); const r = names(b, 'R'), pr = mid(b, 'R').join();
      paint('yeşil', GREEN); await go(b); await wait(700); must(names(b, 'R') === r && mid(b, 'R').join() === pr, 'the pending mirror of the first tab was drawn into the second'); await go(a); S.syncMirror(); must(a.mirrorLink, 'the mirror was lost by switching'); must(near(mid(a, 'R'), GREEN), 'the other face did not follow: ' + mid(a, 'R')); });

    /* ---------- export ---------- */
    await kase('export_is_of_its_tab', async () => { const [a, b] = await pair(), A = OUT + 'cikti_a', B = OUT + 'cikti_b', A2 = OUT + 'cikti_a2', f = '\\skin_SOL.png'; await go(a); await S.exportTo(A); await go(b); await S.exportTo(B); await go(a); await S.exportTo(A2); const x = await bytes(A + f), y = await bytes(B + f), z = await bytes(A2 + f); must(x !== y, 'two projects gave the same picture'); must(x === z, 'the first project exports differently after a switch'); });
    await kase('switch_while_exporting', async () => { const [a, b] = await pair(), A = OUT + 'yaris_a', R = OUT + 'yaris_ref', f = '\\skin_SAG.png'; await go(a); await S.exportTo(R); const p = S.exportTo(A); elOf(b).click(); await p; await wait(100); must(await bytes(A + f) === await bytes(R + f), 'a switch during the export mixed the other project in'); must(b.exportDir == null, 'the other project took the export folder'); });

    /* ---------- clipboard ---------- */
    await kase('paste_between_tabs', async () => { const [a, b] = await pair(); await go(a); a.layer.material = { ...a.layer.material, type: 'gold' }; await S.cmd('copy'); await go(b); const n = b.face.layers.length, src = a.layer; await S.cmd('paste'); must(await until(() => b.face.layers.length === n + 1), 'nothing was pasted'); const L = b.layer; must(L !== src && L.canvas !== src.canvas, 'both projects share one layer'); must(L.name === 'kırmızı' && L.material.type === 'gold', `pasted ${L.name}, ${L.material.type}`); must(near(mid(b), RED), 'pixels ' + mid(b));
      L.ctx.clearRect(0, 0, b.W, b.H); L.touch(); must(near(mid(a), RED), 'editing the pasted layer changed the first project'); await S.cmd('undo'); must(b.face.layers.length === n && names(a).includes('kırmızı'), 'undo of the paste'); });

    /* ---------- memory: 8 tabs ---------- */
    await kase('memory_with_8_tabs', async () => { const mem = async () => { await wait(1500); if (globalThis.gc) globalThis.gc(); await wait(500); const m = await api.sys.mem(); must(m && m.total > 0, 'the memory cannot be measured'); return Math.round(m.total); }, guns = ['ak47', 'm4a4', 'awp', 'usp_silencer', 'glock', 'deagle', 'mp9', 'p90'];
      const list = (await api.guns.list()).map(g => g.id || g), pick = guns.filter(g => list.includes(g)); for (const g of list) if (pick.length < 8 && !pick.includes(g) && !/^(cb|cs13)_/.test(g)) pick.push(g); must(pick.length === 8, 'not enough templates');
      const out = [], docs = []; for (const g of pick) { const d = await open(g); paint('boya', RED); docs.push(d); out.push(await mem()); } log('MEM', JSON.stringify({ tabs: out, perTab: Math.round((out[7] - out[0]) / 7) }));
      must(tabEls().length === 8 && onEl(), `${tabEls().length} tabs in the bar`); await go(docs[0]); must(near(mid(docs[0]), RED), 'the first project lost its paint while it was behind'); await closeAll(); const end = await mem(); log('MEM', JSON.stringify({ first: out[0], eight: out[7], closed: end }));
      /* no fixed limit for 8 tabs until it is measured on an idle PC; what the closed tabs held has to come back */
      must(end < out[0] + (out[7] - out[0]) * 0.35 + 60, `closing 8 tabs gave little back: ${out[0]} -> ${out[7]} -> ${end} MB`); return `${out[0]} -> ${out[7]} -> ${end} MB`; });
    await closeAll();
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
