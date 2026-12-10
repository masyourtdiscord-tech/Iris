// Self test (npm test): drives the real tools on a real template and saves screenshots to selftest/.
import { loadImage, fileUrl, toast, readPixels } from './util.js';
import { flattenFace } from './doc.js';

export async function runSelfTest(S) {
  const api = window.api, appRoot = await api.app.root(), root = appRoot.includes('app.asar') ? await api.user.path() : appRoot, out = root + '\\selftest\\', log = (...a) => api.log('[test]', ...a);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const shot = async (n) => { S.view.redraw(); await wait(500); await api.test.capture(out + n + '.png'); log('shot', n); };
  const ev = (x, y, extra = {}) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.5, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [], ...extra }; };
  const gunPoint = (fx, fy) => { const d = S.doc, t = d.tpl[d.side]; for (let r = 0; r < 400; r += 4) for (let a = 0; a < 6.28; a += 0.5) { const x = Math.round(d.W * fx + Math.cos(a) * r), y = Math.round(d.H * fy + Math.sin(a) * r); if (x < 0 || y < 0 || x >= d.W || y >= d.H) continue; if (t.idData[y * d.W + x] >>> 24) return [x, y]; } return [d.W * fx, d.H * fy]; };
  const stroke = async (tool, pts) => { S.setTool(tool); const T = S.tools[tool]; T.down(ev(...pts[0]), pts[0]); for (const p of pts.slice(1)) { T.move(ev(...p), p); await wait(5); } T.up(ev(...pts[pts.length - 1]), pts[pts.length - 1]); };
  const check = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); log('ok', msg); };

  await shot('01_home');
  await S.newDoc('ak47'); await wait(900); await shot('02_ak_bos');
  const d = S.doc; check(d.faces.L.layers.length === 2, 'iki başlangıç katmanı');

  // fill the stock part with the camo pattern
  const stockP = gunPoint(0.86, 0.32);
  S.setTool('bucket'); S.opts.bucket.target = 'part'; S.opts.bucket.source = 'pattern'; S.pattern = S.patterns.find(p => p.id === 'camo'); S.opts.bucket.patScale = 300;
  S.tools.bucket.down(ev(...stockP), stockP); check(S.hist.items.length === 1, 'kova ile parça dolduruldu');
  // part select the magazine and paint a gold stripe confined to it
  const magP = gunPoint(0.42, 0.75); S.setTool('wand'); S.opts.wand.mode = 'part'; S.tools.wand.down(ev(...magP), magP); check(!!d.face.sel, 'parça seçildi');
  S.cmd('layerNew'); await wait(50); S.fg = '#e8b23a'; S.opts.brush.size = 60; S.opts.brush.brushId = 'hard';
  await stroke('brush', Array.from({ length: 40 }, (_, i) => [magP[0] - 300 + i * 15, magP[1] + Math.sin(i / 4) * 60]));
  d.layer.material = { type: 'gold', metal: 0.88, rough: 0.26, coat: 0.2, glow: 0, height: 0.5 };
  S.cmd('selNone'); await wait(50);
  // soft airbrush + eraser + smudge on a new layer
  S.cmd('layerNew'); await wait(50); S.fg = '#d43a2f'; S.opts.brush.brushId = 'spray'; S.opts.brush.size = 160;
  await stroke('brush', Array.from({ length: 30 }, (_, i) => [d.W * 0.2 + i * 40, d.H * 0.35 + Math.cos(i / 3) * 40]));
  S.opts.eraser.size = 120; await stroke('eraser', Array.from({ length: 10 }, (_, i) => [d.W * 0.25 + i * 30, d.H * 0.35]));
  await stroke('smudge', Array.from({ length: 10 }, (_, i) => [d.W * 0.4 + i * 20, d.H * 0.35 + i * 4]));
  // text layer with a glow style
  S.addLayer('KONTRA', (L) => { L.text = { str: 'KONTRA', font: 'Bahnschrift', size: 160, color: '#ffffff', bold: true, italic: true, spacing: 6, align: 'left', x: d.W * 0.45, y: d.H * 0.18 }; const g = L.ctx; g.font = 'italic 700 160px "Bahnschrift"'; g.textBaseline = 'top'; g.fillStyle = '#fff'; g.fillText('KONTRA', d.W * 0.45, d.H * 0.18); }, { label: 'Metin' });
  d.layer.style = { glow: { on: true, size: 30, color: '#4c8dff', opacity: 0.9 }, stroke: { on: true, size: 4, color: '#000000', opacity: 1 } };
  // gradient clipped to the layer below via a clipping mask
  S.cmd('layerNew'); await wait(50); S.setTool('gradient'); S.opts.gradient.colors = 'rainbow'; const ga = [d.W * 0.45, d.H * 0.2], gb = [d.W * 0.65, d.H * 0.3];
  S.tools.gradient.down(ev(...ga), ga); S.tools.gradient.move(ev(...gb), gb); S.tools.gradient.up(ev(...gb), gb); S.cmd('layerClip'); await wait(50);
  check(d.layer.clip === true, 'kırpma maskesi');
  await shot('03_ak_boyali');

  // ---- speed: frames per second while painting, while hovering, and the 3D refresh time ----
  const frames = (n, perFrame) => new Promise(res => { let k = 0; const t0 = performance.now(); const step = () => { perFrame(k); if (++k >= n) { requestAnimationFrame(() => res(n / ((performance.now() - t0) / 1000))); return; } requestAnimationFrame(step); }; requestAnimationFrame(step); });
  S.setTool('brush'); S.opts.brush.brushId = 'soft'; S.opts.brush.size = 120; S.opts.brush.smoothing = 0; S.fg = '#3fa34d'; const T = S.tools.brush, y0 = d.H * 0.4;
  T.down(ev(d.W * 0.1, y0), [d.W * 0.1, y0]);
  const fpsPaint = await frames(90, (k) => { for (let j = 0; j < 3; j++) { const x = d.W * 0.1 + (k * 3 + j) * 9, y = y0 + Math.sin((k * 3 + j) / 8) * 120; T.move(ev(x, y), [x, y]); } });
  T.up(ev(0, 0), [0, 0]);
  const fpsHover = await frames(90, (k) => { S.view.mouse = [200 + k * 4, 300]; S.view.redrawOver(); });
  const fpsZoom = await frames(60, (k) => { S.view.zoomAt(k % 2 ? 1.02 : 1 / 1.02, 600, 400); });
  await S.toggle3d(true); await wait(1500); const t3 = performance.now(); S.faceRev.L++; S.__update3d && S.__update3d(); const ms3d = performance.now() - t3; await S.toggle3d(false);
  log(`HIZ boyama ${fpsPaint.toFixed(0)} fps | gezinme ${fpsHover.toFixed(0)} fps | yakınlaştırma ${fpsZoom.toFixed(0)} fps | 3D güncelleme ${ms3d.toFixed(0)} ms | katman ${d.face.layers.length}`);
  check(fpsPaint > 25, 'boyarken akıcı (> 25 fps)');

  // place a photo (another weapon thumbnail) and free-transform it
  const img = await loadImage(fileUrl((await api.guns.dir()) + '/deagle/thumb.png')); await S.placeImage(img, 'Deagle foto');
  check(!!S.float && S.tool.id === 'transform', 'serbest dönüştürme açıldı');
  S.float.rot = 0.25; S.float.sx = S.float.sy = 0.6; S.float.cx = d.W * 0.3; S.float.cy = d.H * 0.6; S.updateFloat(); await shot('04_donustur');
  S.commitFloat('Serbest dönüştür'); check(!S.float, 'dönüştürme uygulandı');
  d.layer.blend = 'overlay';

  // undo / redo
  const n = S.hist.pos; S.cmd('undo'); await wait(50); check(S.hist.pos === n - 1, 'geri al'); S.cmd('redo'); await wait(50); check(S.hist.pos === n, 'yinele');

  // mirror to the right face and look at it
  S.cmd('mirrorSide'); await wait(200); const okBtn = document.querySelector('.modal .btn.accent'); if (okBtn) okBtn.click(); await wait(400);
  check(d.faces.R.layers.length === d.faces.L.layers.length, 'sağ yüze aynalandı'); S.setSide('R'); await shot('05_sag_yuz'); S.setSide('L');

  // 3D preview
  await S.toggle3d(true); await wait(2500); await shot('06_3d'); S.p3().fps(); await wait(800); await shot('07_3d_fps'); S.p3().reset();

  // export maps + save + reopen
  await S.exportTo(root + '\\selftest\\export'); for (const f of ['skin_SOL.png', 'skin_SAG.png', 'mtl_SOL.png', 'yukseklik_SOL.png', 'isima_SOL.png', 'skin_bulanik_SOL.png', 'blender_uygula.py', 'weapon_ak47.obj']) check(await api.fs.exists(root + '\\selftest\\export\\' + f), 'dışa aktarıldı ' + f);
  const before = flattenFace(d, 'L').getContext('2d').getImageData(d.W / 2, d.H / 2, 1, 1).data.join(',');
  await S.saveTo(root + '\\selftest\\test.kskin'); check(await api.fs.exists(root + '\\selftest\\test.kskin'), 'proje kaydedildi');
  await S.openProject(root + '\\selftest\\test.kskin'); await wait(600); const d2 = S.doc;
  check(d2 !== d && d2.faces.L.layers.length === d.faces.L.layers.length, 'proje yeniden açıldı');
  check(flattenFace(d2, 'L').getContext('2d').getImageData(d.W / 2, d.H / 2, 1, 1).data.join(',') === before, 'pikseller aynı');
  check(!!d2.faces.L.layers.find(l => l.text), 'metin katmanı korunmuş');

  // another weapon: a pistol, quick stroke, then the home screen
  await S.newDoc('glock18'); await wait(700); const gp = gunPoint(0.5, 0.5); S.opts.brush.brushId = 'hard'; S.opts.brush.partLock = true; S.fg = '#39ff14';
  await stroke('brush', Array.from({ length: 30 }, (_, i) => [gp[0] - 600 + i * 40, gp[1] + Math.sin(i / 3) * 120])); S.opts.brush.partLock = false;
  await shot('08_glock_parcaya_kilit');
  // only the left face painted: switching faces offers to mirror it onto the right face
  const pr = S.setSide('R'); await wait(300); const q = document.querySelector('.modal h3'); check(q && q.textContent.includes('Diğer yüz boş'), 'diğer yüz sorusu çıktı');
  await shot('08b_diger_yuz_sorusu'); document.querySelector('.modal .btn.accent').click(); await pr; await wait(200);
  check(S.doc.side === 'R' && S.doc.faces.R.layers.length === S.doc.faces.L.layers.length, 'sağ yüz otomatik yapıldı'); await shot('08c_sag_otomatik'); S.setSide('L');
  S.cmd('shortcuts'); await wait(300); await shot('09_kisayollar'); document.querySelector('.modal .btn.accent').click();
  // Photoshop .abr v6 reader on a synthetic file (one raw 40x30 brush and one RLE 8x2 brush)
  const { parseABR } = await import('./brushes.js');
  const parts = []; const u16 = (v) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v); return b; }, u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v); return b; }, i32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v); return b; };
  const cat = (arr) => { const n = arr.reduce((a, b) => a + b.length, 0), o = new Uint8Array(n); let p = 0; for (const b of arr) { o.set(b, p); p += b.length; } return o; };
  const raw = new Uint8Array(40 * 30); for (let y = 0; y < 30; y++) for (let x = 0; x < 40; x++) raw[y * 40 + x] = (Math.hypot(x - 20, y - 15) < 12) ? 255 : 0;
  const b1 = cat([new Uint8Array(301), i32(0), i32(0), i32(30), i32(40), u16(8), new Uint8Array([0]), raw]);
  const rleRows = [new Uint8Array([0xFD, 200, 3, 1, 2, 3, 4]), new Uint8Array([0xF9, 255])]; // row1: 4x200 + 1,2,3,4; row2: 8x255
  const b2 = cat([new Uint8Array(301), i32(0), i32(0), i32(2), i32(8), u16(8), new Uint8Array([1]), u16(rleRows[0].length), u16(rleRows[1].length), ...rleRows]);
  const pad = (b) => cat([b, new Uint8Array((4 - b.length % 4) % 4)]);
  const samp = cat([u32(b1.length), pad(b1), u32(b2.length), pad(b2)]);
  const abr = cat([u16(6), u16(2), new TextEncoder().encode('8BIMsamp'), u32(samp.length), samp]);
  const tips = parseABR(abr.buffer); check(tips.length === 2, '.abr iki fırça okundu');
  const tc = tips[0].getContext('2d').getImageData(20, 20, 1, 1).data[3], te = tips[0].getContext('2d').getImageData(1, 6, 1, 1).data[3]; check(tc === 255 && te === 0, '.abr ham fırça doğru');
  const r2 = tips[1].getContext('2d').getImageData(0, 3, 8, 2).data; check(r2[3] === 200 && r2[7 * 4 + 3] === 4 && r2[8 * 4 + 3] === 255, '.abr RLE fırça doğru');
  // ---- effects, brush dynamics, new filters, plain images, themes ----
  const AD = await import('./adjust.js');
  const viaDialog = async (p, setup) => { await wait(300); if (setup) setup(); const b = document.querySelector('.modal .btn.accent'); if (b) b.click(); await p; await wait(100); };
  await S.newDoc('awp'); await wait(700); const d3 = S.doc;
  S.addLayer('Altın yazı', (L) => { const g = L.ctx; g.fillStyle = '#c9a456'; g.font = '900 260px "Arial Black"'; g.textBaseline = 'top'; g.fillText('ROYAL', d3.W * 0.55, d3.H * 0.47); });
  d3.layer.style = JSON.parse(JSON.stringify(AD.STYLE_PRESETS[0][1])); d3.layer.touch();
  S.addLayer('Neon yazı', (L) => { const g = L.ctx; g.fillStyle = '#00e5ff'; g.font = 'italic 800 150px "Bahnschrift"'; g.textBaseline = 'top'; g.fillText('SPEAR', d3.W * 0.08, d3.H * 0.5); });
  d3.layer.style = JSON.parse(JSON.stringify(AD.STYLE_PRESETS[2][1])); d3.layer.touch();
  S.addLayer('Sticker', (L) => { const g = L.ctx; g.fillStyle = '#ff4fa3'; g.beginPath(); g.arc(d3.W * 0.43, d3.H * 0.33, 70, 0, 7); g.fill(); });
  d3.layer.style = { stroke: { on: true, size: 10, color: '#ffffff', opacity: 1, pos: 'out' }, innerShadow: { on: true, color: '#000', opacity: 0.6, angle: 120, dist: 6, size: 10, blend: 'multiply' }, shadow: { on: true, color: '#000', opacity: 0.5, angle: 120, dist: 8, spread: 0, size: 12, blend: 'multiply' } }; d3.layer.touch();
  // chalk brush with colour dynamics and a carbon texture
  const B = S.brushes.find(b => b.id === 'chalk'); Object.assign(B, { hueJitter: 0.25, briJitter: 0.3, texture: 'carbon', texDepth: 0.8, texScale: 200 });
  S.cmd('layerNew'); await wait(50); S.opts.brush.brushId = 'chalk'; S.opts.brush.size = 140; S.opts.brush.partLock = false; S.fg = '#d43a2f';
  await stroke('brush', Array.from({ length: 40 }, (_, i) => [d3.W * 0.4 + i * 40, d3.H * 0.62 + Math.sin(i / 5) * 40]));
  // skin filters on the base layer: edge wear and grime
  S.select(0); await viaDialog(AD.runAdjust(S, 'wear')); check(S.hist.items.at(-1).label.startsWith('Kenar'), 'kenar aşınması uygulandı');
  await viaDialog(AD.runAdjust(S, 'grime')); check(S.hist.items.at(-1).label.startsWith('Kir'), 'kir uygulandı');
  await shot('10_efektler');
  // the Photoshop-like layer style window
  S.select(d3.face.layers.findIndex(l => l.name === 'Altın yazı')); const lsP = AD.layerStyleDialog(S); await wait(300); await shot('10b_katman_stili'); document.querySelector('.modal .btn.accent').click(); await lsP;
  // split a layer into weapon parts (names guessed per gun)
  for (const gid of ['knife_bayonet', 'knife_karambit', 'knife_m9', 'knife_canis', 'knife_butterfly']) { await S.newDoc(gid); await wait(300); check(S.doc.meta.category === 'Bıçak' && S.doc.tpl.L.idData, 'bıçak şablonu ' + gid); log('PARCALAR', gid, S.nameParts(S.partStats(S.doc, 'L'), 'L', 6, 'Bıçak').map(p => p.name).join(', ')); }
  await shot('21_bicak_sablonu');
  for (const gid of ['cb_ak47', 'cb_awp', 'cb_glock', 'cb_knife_karambit', 'cb_knife_m9']) { await S.newDoc(gid); await wait(300); check(S.doc.meta.set === 'cb' && S.doc.tpl.L.idData && S.doc.tpl.R.idData, 'CB şablonu ' + gid + ' (' + S.doc.meta.category + ')'); }
  await shot('24_cb_sablonu'); { const list = await api.guns.list(); check(list.filter(g => g.set === 'cb').length === 40 && list.length >= 97, 'şablon listesi: ' + list.length + ' (CB ' + list.filter(g => g.set === 'cb').length + ')'); }
  for (const gid of ['ak47', 'awp', 'm4a4', 'glock18', 'deagle']) { await S.newDoc(gid); await wait(300); log('PARCALAR', gid, S.nameParts(S.partStats(S.doc, 'L'), 'L', 8, S.doc.meta.category).map(p => p.name).join(', ')); }
  await S.newDoc('awp'); await wait(400); S.select(0); await viaDialog(S.splitByParts()); const pl = S.doc.face.layers; check(pl.length >= 6, 'parçalara ayrıldı (' + pl.length + ' katman)');
  const hues = ['#d43a2f', '#ff7a1a', '#ffd23a', '#3fa34d', '#2a9df4', '#6a3fd0', '#ff4fa3', '#e9dcc0', '#1f6f5c', '#b03ad4'];
  pl.forEach((l, i) => { if (l.name !== 'Katman 1') { l.style = { overlay: { on: true, color: hues[i % hues.length], opacity: 1, blend: 'source-over' } }; l.touch(); } }); S.refreshLayers(); S.view.redraw();
  await shot('13_parcalara_ayir');
  // ---- groups, masks, adjustment layers ----
  { const { isGroup, isAdj } = await import('./doc.js'); const { readPixels } = await import('./util.js'); const f = S.doc.face;
    const G = f.layers.find(isGroup); check(!!G && f.layers.filter(l => l.parent === G.id).length >= 5, 'parçalar bir grupta toplandı');
    const stock = f.layers.find(l => l.name === 'Dipçik'); S.select(f.layers.indexOf(stock)); S.cmd('maskAdd'); await wait(50); check(!!stock.mask && S.maskEdit, 'maske eklendi');
    const sp = gunPoint(0.9, 0.55); S.fg = '#000000'; S.opts.brush.brushId = 'hard'; S.opts.brush.size = 120; S.opts.brush.blendMode = 'source-over'; S.opts.brush.partLock = false; Object.assign(S.brushes.find(b => b.id === 'hard'), { hueJitter: 0, texture: null });
    await stroke('brush', [[sp[0] - 200, sp[1]], [sp[0] + 200, sp[1]]]); check(readPixels(stock.mask, Math.round(sp[0]), Math.round(sp[1]), 1, 1)[3] < 20, 'maskeye siyah boyayınca gizlendi');
    S.maskEdit = false; S.select(f.layers.length - 1); const c0 = S.sampleColor(gunPoint(0.5, 0.6)[0], gunPoint(0.5, 0.6)[1]);
    const adjP = S.newAdjLayer('hs'); await viaDialog(adjP, () => { const inp = document.querySelectorAll('.modal .row input')[0]; inp.value = 120; inp.dispatchEvent(new Event('input')); });
    const AJ = f.layers.find(isAdj); check(!!AJ && AJ.adj.v.h === 120, 'ayarlama katmanı oluştu'); const c1 = S.sampleColor(gunPoint(0.5, 0.6)[0], gunPoint(0.5, 0.6)[1]); check(c0 !== c1, 'ayarlama katmanı rengi değiştirdi (' + c0 + ' → ' + c1 + ')');
    S.select(f.layers.indexOf(G)); S.setTool('move'); const before = readPixels(f.layers.find(l => l.name === 'Namlu').canvas, 0, 0, d.W || 6144, 1).length; void before;
    const nm = f.layers.find(l => l.name === 'Namlu'), probe = gunPoint(0.2, 0.42); const a0 = readPixels(nm.canvas, Math.round(probe[0]), Math.round(probe[1]), 1, 1)[3];
    S.tools.move.down(ev(...probe), probe); S.tools.move.move(ev(probe[0], probe[1] + 300), [probe[0], probe[1] + 300]); S.tools.move.up(ev(0, 0), [0, 0]);
    const a1 = readPixels(nm.canvas, Math.round(probe[0]), Math.round(probe[1]), 1, 1)[3]; check(a0 > 0 && a1 === 0, 'grup taşındı'); S.cmd('undo'); await wait(50); check(readPixels(nm.canvas, Math.round(probe[0]), Math.round(probe[1]), 1, 1)[3] > 0, 'grup taşıma geri alındı');
    G.collapsed = false; S.refreshLayers(); await shot('15_grup_maske_ayar');
    await S.saveTo(root + '\\selftest\\gruplu.kskin'); await S.openProject(root + '\\selftest\\gruplu.kskin'); await wait(500); const f2 = S.doc.face;
    const G2 = f2.layers.find(isGroup); check(!!G2 && f2.layers.filter(l => l.parent === G2.id).length >= 5 && !!f2.layers.find(l => l.mask) && !!f2.layers.find(isAdj), 'grup, maske ve ayarlama kaydedilip açıldı');
    S.select(f2.layers.indexOf(G2)); S.cmd('layerUngroup'); await wait(50); check(!f2.layers.some(isGroup), 'grup çözüldü'); S.cmd('undo'); await wait(50); check(f2.layers.some(isGroup) && f2.layers.filter(l => l.parent != null).length >= 5, 'grup çözme geri alındı'); }
  // ---- perspective / warp, pen paths, text on a path, gradient presets ----
  { const { readPixels } = await import('./util.js'); await S.newDoc('ak47'); await wait(300); await S.toggle3d(false); const dd = S.doc;
    S.addLayer('Kare', (L) => { L.ctx.fillStyle = '#ff4fa3'; L.ctx.fillRect(dd.W * 0.55, dd.H * 0.2, 500, 300); });
    S.cmd('transformDistort'); await wait(50); check(S.float && S.float.mode === 'distort', 'perspektif modu'); S.float.q[1] = [S.float.q[1][0] + 300, S.float.q[1][1] - 150]; S.updateFloat(); S.commitFloat('Serbest dönüştür'); check(!S.float, 'perspektif uygulandı');
    S.addLayer('Bükülen', (L) => { L.ctx.fillStyle = '#2a9df4'; L.ctx.fillRect(dd.W * 0.15, dd.H * 0.6, 900, 160); });
    S.cmd('transformWarp'); await wait(50); S.warpPreset('arc', 0.6); await wait(50);
    check(readPixels(S.live.canvas, Math.round(S.float.P[5][0]), Math.round(S.float.P[5][1]), 1, 1)[3] > 0, 'çarpıtma önizlemesi çiziliyor');
    await shot('16_carpitma'); S.commitFloat('Serbest dönüştür');
    const lay = dd.layer; check(readPixels(lay.canvas, Math.round(dd.W * 0.15 + 450), Math.round(dd.H * 0.6 + 80 - 60), 1, 1)[3] > 0 || readPixels(lay.canvas, Math.round(dd.W * 0.15 + 450), Math.round(dd.H * 0.6 - 20), 1, 1)[3] > 0, 'çarpıtma uygulandı');
    // pen: a curved path → text along it, fill, selection
    S.setTool('pen'); const P0 = [dd.W * 0.3, dd.H * 0.35], P1 = [dd.W * 0.5, dd.H * 0.25], P2 = [dd.W * 0.7, dd.H * 0.35];
    S.tools.pen.down(ev(...P0), P0); S.tools.pen.up(); S.tools.pen.down(ev(...P1), P1); S.tools.pen.move(ev(P1[0] + 200, P1[1]), [P1[0] + 200, P1[1]]); S.tools.pen.up(); S.tools.pen.down(ev(...P2), P2); S.tools.pen.up(); S.tools.pen.onKey({ key: 'Enter' });
    check(dd.face.path && dd.face.path.pts.length === 3 && dd.face.path.pts[1].ho, 'kalemle kavisli yol');
    const ptP = S.cmd('pathText'); await viaDialog(ptP, () => { document.querySelector('.modal textarea').value = 'KONTRA SKIN STUDIO'; }); check(!!dd.layer.text && dd.layer.text.path, 'yola metin yazıldı');
    S.cmd('layerNew'); await wait(30); S.fg = '#ffd23a'; await S.cmd('pathStroke'); check(S.hist.items.at(-1).label === 'Yol konturu', 'yol konturu');
    S.cmd('pathToSel'); await wait(30); check(!!dd.face.sel, 'yoldan seçim'); S.cmd('selNone');
    S.opts.gradient.colors = 'sunset'; S.setTool('gradient'); S.cmd('layerNew'); await wait(30); const ga = [dd.W * 0.05, dd.H * 0.9], gb = [dd.W * 0.4, dd.H * 0.9]; S.tools.gradient.down(ev(...ga), ga); S.tools.gradient.move(ev(...gb), gb); S.tools.gradient.up(); check(S.hist.items.at(-1).label === 'Degrade', 'hazır degrade (gün batımı)');
    S.setTool('pen'); await shot('17_kalem_yol_metin');
    S.cmd('mirrorSide'); await wait(200); document.querySelector('.modal .btn.accent').click(); await wait(300); const tR = S.doc.faces.R.layers.find(l => l.text && l.text.path); check(!!tR && tR.text.path[0][0] > tR.text.path.at(-1)[0] === false, 'yol metni sağ yüze okunur aynalandı'); }
  // ---- rotation, rulers, guides, grid, snapping ----
  { const dd = S.doc; S.cmd('viewRulers'); await wait(50); check(S.view.opts.rulers, 'cetveller açık'); S.cmd('guideNew'); await viaDialog(Promise.resolve(), () => { const i = document.querySelectorAll('.modal .row input')[0]; i.value = 1000; i.dispatchEvent(new Event('input')); }); await wait(100);
    check(dd.guides && dd.guides.v.includes(1000), 'kılavuz eklendi'); const sp = S.view.snap([1004, 500]); check(sp[0] === 1000, 'kılavuza yapıştı');
    S.view.opts.grid = true; S.view.opts.gridSize = 100; const g2 = S.view.snap([1203, 297]); check(g2[0] === 1200 && g2[1] === 300, 'ızgaraya yapıştı');
    S.view.setRotation(Math.PI / 6); await wait(100); const pt = [1500, 600], sc = S.view.toScr(...pt), back = S.view.toDoc(...sc); check(Math.abs(back[0] - pt[0]) < 0.01 && Math.abs(back[1] - pt[1]) < 0.01, 'döndürülmüş görünümde koordinat doğru');
    S.view.zoomAt(1.3, 400, 300); const back2 = S.view.toDoc(...S.view.toScr(...pt)); check(Math.abs(back2[0] - pt[0]) < 0.01, 'döndürülmüşken yakınlaştırma');
    await shot('18_dondur_cetvel_izgara'); S.view.setRotation(0); S.view.opts.grid = false; S.cmd('viewRulers'); S.view.fit(); }
  // ---- live symmetry, painting on the 3D model, render, turntable video ----
  { const { readPixels } = await import('./util.js'); await S.newDoc('ak47'); await wait(300); const dd = S.doc; S.opts.brush.sym = 'both'; S.opts.brush.brushId = 'hard'; S.opts.brush.size = 80; S.fg = '#ff2bd6';
    const a = gunPoint(0.3, 0.3); await stroke('brush', [a, [a[0] + 60, a[1]]]); const Lf = dd.faces.L.layer, Rf = dd.faces.R.layer;
    check(readPixels(Lf.canvas, Math.round(dd.W - a[0]), Math.round(a[1]), 1, 1)[3] > 0, 'yatay simetri (aynı yüz)'); check(readPixels(Rf.canvas, Math.round(dd.W - a[0]), Math.round(a[1]), 1, 1)[3] > 0, 'simetri diğer yüze de boyadı');
    S.cmd('undo'); await wait(50); check(readPixels(Rf.canvas, Math.round(dd.W - a[0]), Math.round(a[1]), 1, 1)[3] === 0, 'simetri tek adımda geri alındı'); S.opts.brush.sym = 'none';
    await S.toggle3d(true); await wait(1500); const P3 = S.p3(); document.querySelector('#p3paint').click(); await wait(100); check(P3.paintMode, '3D boyama modu');
    const cv = P3.renderer.domElement, rc = cv.getBoundingClientRect(); let hitPt = null; for (let k = 0; k < 40 && !hitPt; k++) { const x = rc.left + rc.width * (0.3 + 0.4 * (k % 8) / 8), y = rc.top + rc.height * (0.35 + 0.3 * Math.floor(k / 8) / 5); if (P3.pick(x, y)) hitPt = [x, y]; }
    check(!!hitPt, '3D modelde nokta bulundu'); const n0 = S.hist.pos; S.fg = '#00e5ff'; S.opts.brush.size = 120;
    const pe = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 7, bubbles: true }));
    pe('pointerdown', hitPt[0], hitPt[1]); for (let k = 1; k <= 12; k++) { pe('pointermove', hitPt[0] + k * 6, hitPt[1]); await wait(16); } pe('pointerup', hitPt[0] + 72, hitPt[1]); await wait(1200);
    check(S.hist.pos > n0, '3D üstüne boyandı'); await shot('19_3d_boyama'); document.querySelector('#p3paint').click();
    const png = await P3.renderStill(800, 450, 'transparent'); check(png.byteLength > 5000, '3D render (saydam)'); await api.fs.write(out + 'render_test.png', png);
    const vid = await P3.recordTurntable({ seconds: 2, w: 640, h: 360, fps: 30, bg: 'dark' }); check(vid.buf.byteLength > 10000, 'döner tabla videosu (' + vid.ext + ', ' + Math.round(vid.buf.byteLength / 1024) + ' KB)'); await api.fs.write(out + 'doner_tabla_test.' + vid.ext, vid.buf);
    await S.toggle3d(false);
    // Roblox export of an AWP (39k triangles -> split into parts)
    await S.newDoc('awp'); await wait(300); S.select(0); S.setTool('bucket'); S.opts.bucket.target = 'part'; S.opts.bucket.source = 'pattern'; S.pattern = S.patterns.find(p => p.id === 'camo'); const bp = gunPoint(0.6, 0.6); S.tools.bucket.down(ev(...bp), bp);
    const rob = await S.exportRoblox(root + '\\selftest\\roblox', 5); check(rob.parts === 3 && rob.tris > 38000, 'Roblox: ' + rob.parts + ' parça, ' + rob.tris + ' üçgen');
    for (const fn of ['awp_roblox.obj', 'awp_ColorMap.png', 'awp_MetalnessMap.png', 'awp_RoughnessMap.png', 'awp_NormalMap.png', 'ROBLOX_KURULUM.txt']) check(await api.fs.exists(root + '\\selftest\\roblox\\' + fn), 'Roblox dosyası ' + fn); }
  // ---- autosave + recovery, custom shortcuts ----
  { const nL = S.doc.faces.L.layers.length; await S.autosaveNow(); const up = await api.user.path(); check(await api.fs.exists(up + '\\autosave\\son_calisma.kskin'), 'otomatik yedek yazıldı');
    S.doc.dirty = false; await S.showHome(); const rp = S.offerRecovery(); await viaDialog(rp); await wait(800); check(S.doc && S.doc.faces.L.layers.length === nL && S.doc.dirty, 'yedekten kurtarıldı'); await S.clearAutosave(); check(!(await api.fs.exists(up + '\\autosave\\son_calisma.kskin')), 'yedek temizlendi');
    S.keymap = { tools: { brush: 'N' }, cmds: { layerNew: 'CmdOrCtrl+Alt+K' } }; S.applyKeymap(); S.setTool('hand'); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' })); await wait(50); check(S.tool.id === 'brush', 'özel araç kısayolu (N → fırça)');
    S.keymap = { tools: {}, cmds: {} }; S.applyKeymap(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' })); S.setTool('hand'); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' })); await wait(50); check(S.tool.id === 'brush', 'kısayollar varsayılana döndü'); }
  // ---- v0.3.1 fixes: wand on an empty layer, Ctrl straight line, paste into selection, live mirror, 3D colours ----
  { await S.newDoc('ak47'); await wait(300); const d = S.doc, A = (c, x, y) => readPixels(c)[(Math.round(y) * c.width + Math.round(x)) * 4 + 3];
    const P = gunPoint(0.3, 0.45); S.cmd('layerNew'); await wait(30); const Y = d.layer; S.fg = '#e8d000'; S.setTool('bucket'); S.opts.bucket.target = 'part'; S.opts.bucket.source = 'fg'; S.tools.bucket.down(ev(...P), P);
    S.cmd('layerNew'); await wait(30); S.setTool('wand'); S.opts.wand.mode = 'color'; S.opts.wand.all = false; S.tools.wand.down(ev(...P), P); await wait(30);
    let n = 0, y = 0; { const sd = readPixels(d.face.sel), yd = readPixels(Y.canvas); for (let i = 3; i < sd.length; i += 4) { if (sd[i] > 127) n++; if (yd[i] > 127) y++; } } check(n > 0 && Math.abs(n - y) < y * 0.05, 'değnek boş katmanda boyalı yeri seçti (' + n + ' / ' + y + ' px)'); S.cmd('selNone');
    S.cmd('layerNew'); await wait(30); const LN = d.layer; S.setTool('brush'); S.opts.brush.size = 30; S.opts.brush.opacity = 100; S.opts.brush.brushId = 'hard'; S.fg = '#ff0000';
    const a = [d.W * 0.2, d.H * 0.2], b = [d.W * 0.6, d.H * 0.2]; const T = S.tools.brush; T.down(ev(...a, { ctrlKey: true }), a); T.move(ev(d.W * 0.4, d.H * 0.6), [d.W * 0.4, d.H * 0.6]); T.move(ev(...b), b); T.up(ev(...b), b);
    check(A(LN.canvas, d.W * 0.4, d.H * 0.2) === 255 && A(LN.canvas, d.W * 0.4, d.H * 0.6) === 0, 'Ctrl + sürükle düz çizgi'); await shot('22_duz_cizgi');
    const pc = document.createElement('canvas'); pc.width = 400; pc.height = 300; const pg = pc.getContext('2d'); pg.fillStyle = '#2a9df4'; pg.fillRect(0, 0, 400, 300); const img = await loadImage(pc.toDataURL());
    S.setTool('marquee'); const m0 = [d.W * 0.3, d.H * 0.3], m1 = [d.W * 0.45, d.H * 0.6]; S.tools.marquee.down(ev(...m0), m0); S.tools.marquee.move(ev(...m1), m1); S.tools.marquee.up(ev(...m1), m1);
    await S.placeImage(img, 'Foto'); S.commitFloat('Taşı'); const PL = d.layer; check(!!PL.mask && A(PL.mask, d.W * 0.37, d.H * 0.45) > 200 && A(PL.mask, d.W * 0.6, d.H * 0.45) === 0 && A(PL.canvas, d.W * 0.37, d.H * 0.45) === 255, 'fotoğraf seçimin içine yerleşti (maske)'); await shot('23_secime_yerlestir');
    const mp = S.cmd('mirrorSide'); await viaDialog(mp); check(d.mirrorLink && d.mirrorLink.to === 'R', 'aynalama bağlı');
    S.select(d.faces.L.layers.indexOf(LN)); const c = [d.W * 0.8, d.H * 0.8]; T.down(ev(...c), c); T.up(ev(...c), c); await wait(500);
    const RL = d.faces.R.layers[d.faces.L.layers.indexOf(LN)]; check(RL && A(RL.canvas, d.W - c[0], c[1]) === 255, 'sol yüzdeki yeni boya sağ yüze kendiliğinden geldi');
    const T3 = performance.now(); for (let i = 0; i < 5; i++) S.syncMirror(); log('ayna senkronu (değişiklik yokken) ' + ((performance.now() - T3) / 5).toFixed(2) + ' ms');
    S.cmd('toggleSide'); await wait(300); S.select(d.faces.R.layers.length - 1); T.down(ev(...c), c); T.up(ev(...c), c); check(!d.mirrorLink, 'sağ yüz düzenlenince bağlantı koptu');
    await S.toggle3d(true); await wait(800); const THREE = await import('three'); check(S.p3().renderer.toneMapping === THREE.NeutralToneMapping, '3D renkleri soldurmayan ton eşleme'); await S.toggle3d(false); }
  // ---- interface languages ----
  { await S.newDoc('ak47'); await wait(300); const TRC = /[çğıöşüÇĞİÖŞÜ]/; const before = document.querySelector('#pLayers').textContent;
    const leftovers = () => { const out = new Set(); const it = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = it.nextNode(); n; n = it.nextNode()) { const el = n.parentElement; if (!el || el.closest('[data-noi18n],script,style') || !el.offsetParent) continue; const v = n.nodeValue.trim(); const D = S.menuLabels || {}; if (v && ((v in D && D[v] !== v) || (TRC.test(v) && S.lang !== 'de'))) out.add(v); } return [...out]; };
    for (const code of ['en', 'de', 'ru']) { await S.changeLang(code); await wait(150); if (code !== 'tr') await shot('20_arayuz_' + code); if (code === 'en') { await S.showHome(); await wait(200); await shot('20_home_en'); check(/two sides/.test(document.querySelector('#gunGrid').textContent), 'silah kartlarında iki yüz yazısı çevrildi'); await S.newDoc('ak47'); await wait(300); } const left = leftovers(); log(code + ' ekranda Türkçe kalan: ' + left.length + (left.length ? ' → ' + left.slice(0, 12).join(' | ') : '')); check(left.length === 0, code + ': ekran çevrildi');
      toast('Kaydedildi: deneme.kskin'); await wait(30); const tt = document.getElementById('toast'); check(tt && !/Kaydedildi/.test(tt.textContent) && tt.textContent.includes('deneme.kskin'), code + ': kalıplı metin çevrildi (' + (tt && tt.textContent) + ')'); }
    S.cmd('help'); await wait(100); const hp = document.querySelector('.help'); check(hp && /Выберите оружие/.test(hp.textContent), 'kılavuz seçili dilde'); document.querySelector('.modal .btn.accent, .modal button')?.click(); await wait(50);
    const { tr } = await import('./i18n.js'); const t0 = performance.now(); for (let i = 0; i < 20000; i++) tr('x ' + i + '  y ' + (i * 7)); const dt = performance.now() - t0; log('çeviri hızı: 20000 durum metni ' + dt.toFixed(1) + ' ms'); check(dt < 400, 'çeviri hızlı');
    await S.changeLang('tr'); await wait(100); check(document.querySelector('#pLayers').textContent === before, 'Türkçeye dönüş birebir'); }
  // edge wear close-up on a plain gunmetal base
  await S.newDoc('ak47'); await wait(300); await S.toggle3d(false); S.select(0); await viaDialog(AD.runAdjust(S, 'wear')); S.view.setZoom(0.5); S.view.ox = -S.doc.W * 0.25; S.view.oy = 0; S.view.changed(); await wait(300); await shot('14_kenar_asinmasi');
  // plain image document at a custom size
  S.createImageDoc({ name: 'Test resmi', W: 1200, H: 800, bgColor: '#ffffff' }); await wait(500); const d4 = S.doc; check(d4.meta.custom && d4.W === 1200, 'boş resim oluşturuldu');
  S.opts.brush.brushId = 'soft'; S.opts.brush.size = 120; S.fg = '#2a9df4'; await stroke('brush', Array.from({ length: 30 }, (_, i) => [100 + i * 35, 400 + Math.sin(i / 3) * 150]));
  S.setTool('bucket'); S.tools.bucket.down(ev(20, 20), [20, 20]); check(S.hist.items.length >= 2, 'boş resimde kova (renk) çalıştı');
  await viaDialog(AD.runAdjust(S, 'glitch'));
  const rsP = S.cmd('imageSize'); await viaDialog(rsP, () => { const inp = document.querySelectorAll('.modal .row input')[0]; inp.value = 600; inp.dispatchEvent(new Event('input')); });
  check(S.doc.W === 600 && S.doc.H === 400, 'görüntü boyutu oranlı küçüldü'); S.cmd('undo'); await wait(100); check(S.doc.W === 1200 && S.doc.H === 800, 'boyut geri alındı'); S.cmd('redo'); await wait(100);
  await shot('11_bos_resim');
  S.cmd('theme:light'); await wait(300); await shot('12_acik_tema'); S.cmd('theme:medium'); await wait(200);
  log('ALL PASSED'); await api.test.done(0);
}
