// Check of the 0.4.2 conveniences (--selftest=packtest [--testlang=en]): template packs (import, home screen, a skin on a pack template,
// save and reopen, 3D), favorite and recent templates, the command palette (Ctrl+K), recent colors, export again to the
// same folder and Alt + right-drag for brush size and hardness.
//   [pack] CASE <name> ok|FAIL ...     [pack] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[pack]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const UD = await api.user.path(), OUT = UD + '\\packtest\\'; const res = []; let n = 0;
  const shot = async (name) => { if (S.doc) S.view.redraw(); await wait(250); await api.test.capture(OUT + String(n).padStart(2, '0') + '_' + name + '.png'); };
  const kase = async (name, fn) => { n++; try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } await shot(name); };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const ev = (x, y) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.6, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [] }; };
  const stroke = async (pts) => { S.setTool('brush'); const T = S.tools.brush; T.down(ev(...pts[0]), pts[0]); for (const p of pts.slice(1)) { T.move(ev(...p), p); await wait(8); } T.up(ev(...pts[pts.length - 1]), pts[pts.length - 1]); await wait(60); };
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const ID = 'pt_deagle', LANG = new URLSearchParams(location.search).get('testlang') || '';
  try {
    /* --testlang=en|de|ru: switched the way the user does (home screen selector) */
    if (LANG) { const sel = document.getElementById('homeLang'); sel.value = LANG; sel.dispatchEvent(new Event('change')); await wait(800); log('language', LANG); }
    /* a pack folder made from the Deagle template under another id */
    const SRC = UD + '\\packsrc\\', gd = await api.guns.dir('deagle');
    for (const f of ['id_L.png', 'id_R.png', 'lines_L.png', 'lines_R.png', 'model.bin.gz', 'shade_L.png', 'shade_R.png', 'thumb.png']) await api.fs.write(SRC + ID + '\\' + f, await api.fs.read(gd + '\\deagle\\' + f));
    const meta = JSON.parse(new TextDecoder().decode(await api.fs.read(gd + '\\deagle\\meta.json'))); meta.id = ID; meta.name = 'Pack Deagle';
    await api.fs.writeText(SRC + ID + '\\meta.json', JSON.stringify(meta)); await api.fs.writeText(SRC + 'not_a_template\\readme.txt', 'x');

    await kase('pack_import', async () => { const r = await api.guns.importPack(SRC); must(r.added.includes(ID), 'added ' + JSON.stringify(r));
      const r2 = await api.guns.importPack(SRC); must(!r2.added.length && r2.skipped.includes(ID), 'second import ' + JSON.stringify(r2));
      const r3 = await api.guns.importPack(SRC + ID); must(r3.skipped.includes(ID), 'single folder ' + JSON.stringify(r3));
      const list = await api.guns.list(), g = list.find(x => x.id === ID); must(g && g.pack && g.set === 'pack', 'listed ' + JSON.stringify(g));
      must((await api.guns.dir(ID)) === (await api.guns.packDir()), 'dir of a pack'); must((await api.guns.dir('ak47')) === (await api.guns.dir()), 'dir of a shipped template');
      return `added ${r.added.length}, list ${list.length}`; });

    await kase('pack_home_card', async () => { await S.reloadTemplates(); await wait(600); const img = [...document.querySelectorAll('#gunGrid .gun-card img')].find(i => i.src.includes(ID));
      must(img, 'card'); img.scrollIntoView({ block: 'center' }); for (let i = 0; i < 30 && !(img.complete && img.naturalWidth); i++) await wait(100); must(img.naturalWidth > 0, 'thumb loaded ' + img.src);
      const titles = [...document.querySelectorAll('#gunGrid .set-title')].map(e => e.textContent); return 'set titles: ' + titles.join(' | '); });

    await kase('pack_new_skin', async () => { await S.newDoc(ID); await wait(500); must(S.doc && S.doc.meta.id === ID, 'doc'); must(S.doc.tpl.L.part && S.doc.tpl.R.part, 'templates');
      must(S.doc.gunDir === (await api.guns.packDir()), 'gunDir ' + S.doc.gunDir); return S.doc.W + 'x' + S.doc.H; });

    await kase('pack_save_reopen', async () => { S.cmd('layerNew'); await wait(60); S.fg = '#ff00ff'; S.opts.brush.size = 40 * S.doc.res; S.opts.brush.source = 'fg';
      const y = Math.round(S.doc.H * 0.5); await stroke(Array.from({ length: 20 }, (_, i) => [Math.round(S.doc.W * (0.3 + i * 0.01)), y]));
      const p = OUT + 'pack.kskin'; await S.saveTo(p); await wait(300); S.doc.dirty = false; await S.cmd('new'); await wait(300); await S.openProject(p); await wait(800);
      must(S.doc && S.doc.meta.id === ID && S.doc.tpl.L.part, 'reopened'); return 'layers ' + S.doc.faces.L.layers.length; });

    await kase('pack_3d', async () => { await S.toggle3d(true); await wait(2500); const P = S.p3(); must(P && P.mesh, '3D mesh'); await shot('3d'); await S.toggle3d(false); await wait(200); return 'ok'; });

    await kase('recent_colors', async () => { S.fg = '#123456'; const y = Math.round(S.doc.H * 0.6); await stroke(Array.from({ length: 10 }, (_, i) => [Math.round(S.doc.W * (0.3 + i * 0.01)), y]));
      S.fg = '#abcdef'; await stroke(Array.from({ length: 10 }, (_, i) => [Math.round(S.doc.W * (0.3 + i * 0.01)), y + 30]));
      must(S.recentColors[0] === '#abcdef' && S.recentColors[1] === '#123456' && S.recentColors[2] === '#ff00ff' && S.recentColors.length === 3, 'list ' + S.recentColors.slice(0, 4));
      const sw = [...document.querySelectorAll('.recent-colors div')]; must(sw.length >= 2, 'swatches ' + sw.length); sw[1].click(); await wait(50); must(String(S.fg).toLowerCase() === '#123456', 'click sets fg ' + S.fg);
      return S.recentColors.slice(0, 4).join(' '); });

    await kase('export_again', async () => { const dir = OUT + 'exp'; await S.exportTo(dir); await wait(300); must(S.doc.exportDir, 'exportDir'); const f = dir + '\\skin_SOL.png'; must(await api.fs.exists(f), 'first export');
      await api.fs.del(f); must(!(await api.fs.exists(f)), 'deleted'); await S.cmd('exportAgain'); await wait(600); must(!document.querySelector('#modalRoot .back'), 'no dialog'); must(await api.fs.exists(f), 'exported again'); return dir; });

    await kase('alt_right_drag', async () => { S.setTool('brush'); const o = S.opts.brush, b = S.brushOf('brush'); o.size = 50; if (b.kind === 'round') b.hardness = 0.5; await wait(50);
      const v = document.getElementById('view'), r = v.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const pe = (type, cx, cy) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: cy, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 2, buttons: type === 'pointerup' ? 0 : 2, altKey: true, isPrimary: true });
      v.dispatchEvent(pe('pointerdown', x, y)); for (let i = 1; i <= 8; i++) { v.dispatchEvent(pe('pointermove', x + i * 10, y - i * 5)); await wait(16); } v.dispatchEvent(pe('pointerup', x + 80, y - 40)); await wait(50);
      v.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x + 80, clientY: y - 40 })); await wait(80);
      const menu = document.querySelector('.ctx, .context-menu, #ctxMenu'); must(o.size > 50, 'size ' + o.size); if (b.kind === 'round') must(b.hardness > 0.5, 'hardness ' + b.hardness);
      must(!menu || menu.hidden || !menu.offsetParent, 'no context menu after the drag'); return `size ${o.size} hardness ${b.hardness}`; });

    await kase('palette', async () => { const items = await api.menu.items(); must(items.length > 80 && items.every(i => i.cmd && i.label), 'items ' + items.length);
      await S.cmd('palette'); await wait(150); const box = document.getElementById('palette'); must(box, 'opened'); const inp = box.querySelector('input');
      const before = S.doc.faces[S.doc.side].layers.length; const { tr } = await import('./i18n.js'); inp.value = tr('Yeni katman').toLowerCase(); inp.dispatchEvent(new Event('input')); await wait(50);
      const first = box.querySelector('.pl-item.on .pl-l'); must(first, 'a result'); const label = first.textContent; await shot('palette_open');
      key(inp, 'Enter'); await wait(300); must(!document.getElementById('palette'), 'closed after Enter'); const after = S.doc.faces[S.doc.side].layers.length;
      must(after === before + 1, `layers ${before} -> ${after} (ran "${label}")`);
      await S.cmd('palette'); await wait(100); const b2 = document.getElementById('palette'), i2 = b2.querySelector('input'); i2.value = 'zzzz qqqq'; i2.dispatchEvent(new Event('input')); await wait(30);
      must(b2.querySelector('.pl-empty'), 'empty text'); key(i2, 'Escape'); await wait(80); must(!document.getElementById('palette'), 'closed after Esc'); return `"${label}", ${items.length} commands`; });

    await kase('favorites_recent', async () => { S.doc.dirty = false; await S.cmd('new'); await wait(400); const grid = document.getElementById('gunGrid'); document.getElementById('home').scrollTop = 0; grid.parentElement.scrollTop = 0; grid.scrollIntoView({ block: 'start' });
      const titles = () => [...grid.querySelectorAll('.cat-title')].map(e => e.textContent);
      must((S.recentGuns || [])[0] === ID, 'recent ' + S.recentGuns); must(grid.querySelector('.cat-title') && grid.querySelectorAll('.cat-grid')[0].querySelector(`img[src*="${ID}"]`), 'recent block first: ' + titles().slice(0, 3));
      const card = [...grid.querySelectorAll('.gun-card')].find(c => c.querySelector('img[src*="/ak47/"]')); must(card, 'ak47 card'); card.querySelector('.fav').click(); await wait(300);
      must(S.favGuns.includes('ak47'), 'fav saved'); const t = titles(); must(grid.querySelectorAll('.cat-grid')[0].querySelector('img[src*="/ak47/"]'), 'favorites first: ' + t.slice(0, 3));
      must(!S.doc, 'the star does not open the template'); await shot('favorites_top');
      grid.querySelector('.cat-grid .fav.on').click(); await wait(300); must(!S.favGuns.includes('ak47'), 'fav removed'); return t.slice(0, 3).join(' | '); });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
