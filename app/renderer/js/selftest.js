// Self test (npm test): drives the real tools on a real template and saves screenshots to selftest/.
import { loadImage, fileUrl, toast, readPixels, canvas, release, memLedger } from './util.js';
import { flattenFace, flattenFaceAlpha, materialMap, materialMaps, serialize, deserialize, ioStats, Layer, isGroup, releaseScratch } from './doc.js';
import { Stroke, partMask } from './paint.js';
import { PERF, applyMode, autoMode, gpuKind, gpuName } from './perf.js';

export async function runSelfTest(S) {
  const api = window.api, appRoot = await api.app.root(), root = appRoot.includes('app.asar') ? await api.user.path() : appRoot, out = root + '\\selftest\\', log = (...a) => api.log('[test]', ...a);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  // weak PC runs (--lowend / --nogpu): no GPU, so 3D and screenshots get longer waits; Hafif mode documents are half size
  const NOGPU = !!(S.sys && S.sys.nogpu), SLOW = NOGPU ? 3 : 1;
  // the hardware kind for the speed floors and the HIZ line: no GPU (--nogpu or a software renderer), an integrated GPU, or a discrete one
  const SG = (S.sys && S.sys.gpu) || {}, HW = (NOGPU || SG.software) ? 'GPU yok' : (SG.integrated || (S.sys && S.sys.igpu)) ? 'dahili GPU' : 'ayrı GPU';
  const waitFor = async (fn, ms = 10000, step = 25) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) return null; await wait(step); } };
  // absolute document pixels (brush sizes, offsets) follow the document's resolution, so a half size document gets the same picture
  const px = (v) => v * ((S.doc && S.doc.res) || 1);
  // a run that hangs (a dialog that never comes) ends as a failure instead of never finishing
  const watchdog = setTimeout(() => { log('ZAMAN AŞIMI: test bitmedi'); api.test.done(1); }, (NOGPU ? 60 : 20) * 60000);
  // real mouse / wheel input over the canvas or the 3D view (someone moving the mouse during the run) must not mix into the scripted strokes
  const blockReal = (e) => { if (e.isTrusted && e.target && e.target.closest && e.target.closest('#stage, #p3canvasWrap')) e.stopImmediatePropagation(); };
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel']) window.addEventListener(t, blockReal, true);
  const shot = async (n) => { S.view.redraw(); await wait(500 * SLOW); await Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), wait(1000)]); await api.test.capture(out + n + '.png'); log('shot', n); };
  const ev = (x, y, extra = {}) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.5, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [], ...extra }; };
  const gunPoint = (fx, fy) => { const d = S.doc, t = d.tpl[d.side]; for (let r = 0; r < 400; r += 4) for (let a = 0; a < 6.28; a += 0.5) { const x = Math.round(d.W * fx + Math.cos(a) * r), y = Math.round(d.H * fy + Math.sin(a) * r); if (x < 0 || y < 0 || x >= d.W || y >= d.H) continue; if (t.part[y * d.W + x] !== 0) return [x, y]; } return [d.W * fx, d.H * fy]; };
  const stroke = async (tool, pts) => { S.setTool(tool); const T = S.tools[tool]; T.down(ev(...pts[0]), pts[0]); for (const p of pts.slice(1)) { T.move(ev(...p), p); await wait(5); } T.up(ev(...pts[pts.length - 1]), pts[pts.length - 1]); };
  const check = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); log('ok', msg); };
  // open the 3D preview and wait until it has drawn; null (with a log line) when 3D is not available (no WebGL)
  const open3d = async (ms) => { try { await S.toggle3d(true); } catch (e) { log('3D açılamadı: ' + (e && e.message || e)); }
    const P = S.p3(), el = document.querySelector('#preview3d'); if (!P || !P.renderer || !P.mesh || !el || el.hidden) { log('ATLANDI: 3D önizleme yok (WebGL yok ya da açılamadı), 3D adımları geçildi'); try { await S.toggle3d(false); } catch (e) { log('3D kapatılamadı: ' + (e && e.message || e)); } return null; }
    await wait(ms * SLOW); await waitFor(() => !P.need, 20000 * SLOW); return P; };
  // a dialog opened by promise p: wait until it is on screen (or p ended without one), fill it, press OK, wait for p
  const viaDialog = async (p, setup) => { let done = false; Promise.resolve(p).then(() => { done = true; }, () => { done = true; }); await waitFor(() => done || document.querySelector('.modal .btn.accent'), 15000 * SLOW); await wait(100); if (setup) setup(); const b = document.querySelector('.modal .btn.accent'); if (b) b.click(); await p; await wait(100); };

  await shot('01_home');
  await S.newDoc('ak47'); await wait(900); await shot('02_ak_bos');
  const d = S.doc; check(d.faces.L.layers.length === 2, 'iki başlangıç katmanı');

  // fill the stock part with the camo pattern
  const stockP = gunPoint(0.86, 0.32);
  S.setTool('bucket'); S.opts.bucket.target = 'part'; S.opts.bucket.source = 'pattern'; S.pattern = S.patterns.find(p => p.id === 'camo'); S.opts.bucket.patScale = 300;
  S.tools.bucket.down(ev(...stockP), stockP); check(S.hist.items.length === 1, 'kova ile parça dolduruldu');
  // part select the magazine and paint a gold stripe confined to it
  const magP = gunPoint(0.42, 0.75); S.setTool('wand'); S.opts.wand.mode = 'part'; S.tools.wand.down(ev(...magP), magP); check(!!d.face.sel, 'parça seçildi');
  S.cmd('layerNew'); await wait(50); S.fg = '#e8b23a'; S.opts.brush.size = px(60); S.opts.brush.brushId = 'hard';
  await stroke('brush', Array.from({ length: 40 }, (_, i) => [magP[0] - px(300) + i * px(15), magP[1] + Math.sin(i / 4) * px(60)]));
  d.layer.material = { type: 'gold', metal: 0.88, rough: 0.26, coat: 0.2, glow: 0, height: 0.5 };
  S.cmd('selNone'); await wait(50);
  // soft airbrush + eraser + smudge on a new layer
  S.cmd('layerNew'); await wait(50); S.fg = '#d43a2f'; S.opts.brush.brushId = 'spray'; S.opts.brush.size = px(160);
  await stroke('brush', Array.from({ length: 30 }, (_, i) => [d.W * 0.2 + i * px(40), d.H * 0.35 + Math.cos(i / 3) * px(40)]));
  S.opts.eraser.size = px(120); await stroke('eraser', Array.from({ length: 10 }, (_, i) => [d.W * 0.25 + i * px(30), d.H * 0.35]));
  await stroke('smudge', Array.from({ length: 10 }, (_, i) => [d.W * 0.4 + i * px(20), d.H * 0.35 + i * px(4)]));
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
  S.setTool('brush'); S.opts.brush.brushId = 'soft'; S.opts.brush.size = px(120); S.opts.brush.smoothing = 0; S.fg = '#3fa34d'; const T = S.tools.brush, y0 = d.H * 0.4;
  T.down(ev(d.W * 0.1, y0), [d.W * 0.1, y0]);
  const fpsPaint = await frames(90, (k) => { for (let j = 0; j < 3; j++) { const x = d.W * 0.1 + (k * 3 + j) * px(9), y = y0 + Math.sin((k * 3 + j) / 8) * px(120); T.move(ev(x, y), [x, y]); } });
  T.up(ev(0, 0), [0, 0]);
  const fpsHover = await frames(90, (k) => { S.view.mouse = [200 + k * 4, 300]; S.view.redrawOver(); });
  const fpsZoom = await frames(60, (k) => { S.view.zoomAt(k % 2 ? 1.02 : 1 / 1.02, 600, 400); });
  const vo = { ...S.view.opts }; S.view.opts.rulers = true; S.view.opts.grid = true; const fpsHoverRG = await frames(90, (k) => { S.view.mouse = [200 + k * 4, 300]; S.view.redrawOver(); }); Object.assign(S.view.opts, vo); S.view.redrawOver();
  let ms3d = NaN; { const P = await open3d(1500); if (P) {
    /* the 3D budgets of the mode: map width, pixel ratio, and no MSAA where aa3d is off (a GPU may refuse MSAA even when it is asked for, so only the off case is strict) */
    const t = P.tex.cL, pr3 = P.renderer.getPixelRatio(), aa = (P.renderer.getContext().getContextAttributes() || {}).antialias;
    check(t && t.image.width <= PERF.max3d && pr3 <= PERF.dpr3d, '3D doku ' + (t && t.image.width) + ' px (sınır ' + PERF.max3d + '), piksel oranı ' + pr3 + ' (sınır ' + PERF.dpr3d + ')');
    check(PERF.aa3d || !aa, '3D kenar yumuşatma moda uygun (' + PERF.mode + ', ' + (aa ? 'açık' : 'kapalı') + ')');
    const t3 = performance.now(); S.faceRev.L++; S.__update3d && S.__update3d(); ms3d = performance.now() - t3; } } await S.toggle3d(false);
  log(`HIZ boyama ${fpsPaint.toFixed(0)} fps | gezinme ${fpsHover.toFixed(0)} fps (cetvel+ızgara ${fpsHoverRG.toFixed(0)}) | yakınlaştırma ${fpsZoom.toFixed(0)} fps | 3D güncelleme ${isNaN(ms3d) ? 'yok' : ms3d.toFixed(0) + ' ms'} | katman ${d.face.layers.length} | ${PERF.mode} | ${HW} (${gpuName(SG)})`);
  // on a discrete GPU painting must be fluid (> 25 fps); elsewhere the value measures the hardware, so it is logged with a low floor: integrated GPU > 8, no GPU (software rendering) > 1
  if (HW === 'ayrı GPU') check(fpsPaint > 25, 'boyarken akıcı (> 25 fps)'); else { const minFps = HW === 'dahili GPU' ? 8 : 1; check(fpsPaint > minFps, HW + ' ile boyama çalışıyor (' + fpsPaint.toFixed(1) + ' fps, alt sınır ' + minFps + ')'); }

  // place a photo (another weapon thumbnail) and free-transform it
  const img = await loadImage(fileUrl((await api.guns.dir()) + '/deagle/thumb.png')); await S.placeImage(img, 'Deagle foto');
  check(!!S.float && S.tool.id === 'transform', 'serbest dönüştürme açıldı');
  S.float.rot = 0.25; S.float.sx = S.float.sy = 0.6; S.float.cx = d.W * 0.3; S.float.cy = d.H * 0.6; S.updateFloat(); await shot('04_donustur');
  S.commitFloat('Serbest dönüştür'); check(!S.float, 'dönüştürme uygulandı');
  d.layer.blend = 'overlay';

  // undo / redo
  const n = S.hist.pos; S.cmd('undo'); await wait(50); check(S.hist.pos === n - 1, 'geri al'); S.cmd('redo'); await wait(50); check(S.hist.pos === n, 'yinele');

  // mirror to the right face and look at it
  await viaDialog(S.cmd('mirrorSide')); await wait(300);
  check(d.faces.R.layers.length === d.faces.L.layers.length, 'sağ yüze aynalandı'); S.setSide('R'); await shot('05_sag_yuz'); S.setSide('L');

  // 3D preview
  { const P = await open3d(2500); if (P) { await shot('06_3d'); P.fps(); await wait(800 * SLOW); await waitFor(() => !P.need, 20000 * SLOW); await shot('07_3d_fps'); P.reset(); } }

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
  await stroke('brush', Array.from({ length: 30 }, (_, i) => [gp[0] - px(600) + i * px(40), gp[1] + Math.sin(i / 3) * px(120)])); S.opts.brush.partLock = false;
  await shot('08_glock_parcaya_kilit');
  // only the left face painted: switching faces offers to mirror it onto the right face
  const pr = S.setSide('R'); const q = await waitFor(() => document.querySelector('.modal h3'), 5000 * SLOW); check(q && q.textContent.includes('Diğer yüz boş'), 'diğer yüz sorusu çıktı');
  await shot('08b_diger_yuz_sorusu'); document.querySelector('.modal .btn.accent').click(); await pr; await wait(200);
  check(S.doc.side === 'R' && S.doc.faces.R.layers.length === S.doc.faces.L.layers.length, 'sağ yüz otomatik yapıldı'); await shot('08c_sag_otomatik'); S.setSide('L');
  S.cmd('shortcuts'); await waitFor(() => document.querySelector('.modal .btn.accent'), 5000 * SLOW); await wait(100); await shot('09_kisayollar'); document.querySelector('.modal .btn.accent').click();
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
  await S.newDoc('awp'); await wait(700); const d3 = S.doc;
  S.addLayer('Altın yazı', (L) => { const g = L.ctx; g.fillStyle = '#c9a456'; g.font = '900 260px "Arial Black"'; g.textBaseline = 'top'; g.fillText('ROYAL', d3.W * 0.55, d3.H * 0.47); });
  d3.layer.style = JSON.parse(JSON.stringify(AD.STYLE_PRESETS[0][1])); d3.layer.touch();
  S.addLayer('Neon yazı', (L) => { const g = L.ctx; g.fillStyle = '#00e5ff'; g.font = 'italic 800 150px "Bahnschrift"'; g.textBaseline = 'top'; g.fillText('SPEAR', d3.W * 0.08, d3.H * 0.5); });
  d3.layer.style = JSON.parse(JSON.stringify(AD.STYLE_PRESETS[2][1])); d3.layer.touch();
  S.addLayer('Sticker', (L) => { const g = L.ctx; g.fillStyle = '#ff4fa3'; g.beginPath(); g.arc(d3.W * 0.43, d3.H * 0.33, 70, 0, 7); g.fill(); });
  d3.layer.style = { stroke: { on: true, size: 10, color: '#ffffff', opacity: 1, pos: 'out' }, innerShadow: { on: true, color: '#000', opacity: 0.6, angle: 120, dist: 6, size: 10, blend: 'multiply' }, shadow: { on: true, color: '#000', opacity: 0.5, angle: 120, dist: 8, spread: 0, size: 12, blend: 'multiply' } }; d3.layer.touch();
  // chalk brush with colour dynamics and a carbon texture
  const B = S.brushes.find(b => b.id === 'chalk'); Object.assign(B, { hueJitter: 0.25, briJitter: 0.3, texture: 'carbon', texDepth: 0.8, texScale: 200 });
  S.cmd('layerNew'); await wait(50); S.opts.brush.brushId = 'chalk'; S.opts.brush.size = px(140); S.opts.brush.partLock = false; S.fg = '#d43a2f';
  await stroke('brush', Array.from({ length: 40 }, (_, i) => [d3.W * 0.4 + i * px(40), d3.H * 0.62 + Math.sin(i / 5) * px(40)]));
  // skin filters on the base layer: edge wear and grime
  S.select(0); await viaDialog(AD.runAdjust(S, 'wear')); check(S.hist.items.at(-1).label.startsWith('Kenar'), 'kenar aşınması uygulandı');
  await viaDialog(AD.runAdjust(S, 'grime')); check(S.hist.items.at(-1).label.startsWith('Kir'), 'kir uygulandı');
  await shot('10_efektler');
  // the Photoshop-like layer style window
  S.select(d3.face.layers.findIndex(l => l.name === 'Altın yazı')); const lsP = AD.layerStyleDialog(S); await waitFor(() => document.querySelector('.modal .btn.accent'), 10000 * SLOW); await wait(100); await shot('10b_katman_stili'); document.querySelector('.modal .btn.accent').click(); await lsP;
  // split a layer into weapon parts (names guessed per gun)
  for (const gid of ['knife_bayonet', 'knife_karambit', 'knife_m9', 'knife_canis', 'knife_butterfly']) { await S.newDoc(gid); await wait(300); check(S.doc.meta.category === 'Bıçak' && S.doc.tpl.L.part, 'bıçak şablonu ' + gid); log('PARCALAR', gid, S.nameParts(S.partStats(S.doc, 'L'), 'L', 6, 'Bıçak').map(p => p.name).join(', ')); }
  await shot('21_bicak_sablonu');
  /* the CB set is a local add-on: it is not in the public repository or the public installer, so it is tested only where it is installed */
  { const list = await api.guns.list(), cb = list.filter(g => g.set === 'cb').length;
    if (cb) {
      for (const gid of ['cb_ak47', 'cb_awp', 'cb_glock', 'cb_knife_karambit', 'cb_knife_m9']) { await S.newDoc(gid); await wait(300); check(S.doc.meta.set === 'cb' && S.doc.tpl.L.part && S.doc.tpl.R.part, 'CB şablonu ' + gid + ' (' + S.doc.meta.category + ')'); }
      await shot('24_cb_sablonu'); check(cb === 40 && list.length >= 97, 'şablon listesi: ' + list.length + ' (CB ' + cb + ')');
    } else { log('CB şablonları kurulu değil, CB denetimi atlandı'); check(list.length >= 57, 'şablon listesi: ' + list.length + ' (CB kurulu değil)'); } }
  /* the CS:GO 2013 set is a local add-on too */
  { const n13 = (await api.guns.list()).filter(g => g.set === 'cs13').length;
    if (n13) { for (const gid of ['cs13_ak47', 'cs13_elite', 'cs13_knife_karambit']) { await S.newDoc(gid); await wait(300); check(S.doc.meta.set === 'cs13' && S.doc.tpl.L.part && S.doc.tpl.R.part, '2013 şablonu ' + gid + ' (' + S.doc.meta.category + ')'); } check(n13 === 38, '2013 şablon sayısı: ' + n13); }
    else log('2013 şablonları kurulu değil, denetimi atlandı'); }
  for (const gid of ['ak47', 'awp', 'm4a4', 'glock18', 'deagle']) { await S.newDoc(gid); await wait(300); log('PARCALAR', gid, S.nameParts(S.partStats(S.doc, 'L'), 'L', 8, S.doc.meta.category).map(p => p.name).join(', ')); }
  await S.newDoc('awp'); await wait(400); S.select(0); await viaDialog(S.splitByParts()); const pl = S.doc.face.layers; check(pl.length >= 6, 'parçalara ayrıldı (' + pl.length + ' katman)');
  const hues = ['#d43a2f', '#ff7a1a', '#ffd23a', '#3fa34d', '#2a9df4', '#6a3fd0', '#ff4fa3', '#e9dcc0', '#1f6f5c', '#b03ad4'];
  pl.forEach((l, i) => { if (l.name !== 'Katman 1') { l.style = { overlay: { on: true, color: hues[i % hues.length], opacity: 1, blend: 'source-over' } }; l.touch(); } }); S.refreshLayers(); S.view.redraw();
  await shot('13_parcalara_ayir');
  // ---- groups, masks, adjustment layers ----
  { const { isGroup, isAdj } = await import('./doc.js'); const { readPixels } = await import('./util.js'); const f = S.doc.face;
    const G = f.layers.find(isGroup); check(!!G && f.layers.filter(l => l.parent === G.id).length >= 5, 'parçalar bir grupta toplandı');
    const stock = f.layers.find(l => l.name === 'Dipçik'); S.select(f.layers.indexOf(stock)); S.cmd('maskAdd'); await wait(50); check(!!stock.mask && S.maskEdit, 'maske eklendi');
    const sp = gunPoint(0.9, 0.55); S.fg = '#000000'; S.opts.brush.brushId = 'hard'; S.opts.brush.size = px(120); S.opts.brush.blendMode = 'source-over'; S.opts.brush.partLock = false; Object.assign(S.brushes.find(b => b.id === 'hard'), { hueJitter: 0, texture: null });
    await stroke('brush', [[sp[0] - px(200), sp[1]], [sp[0] + px(200), sp[1]]]); check(readPixels(stock.mask, Math.round(sp[0]), Math.round(sp[1]), 1, 1)[3] < 20, 'maskeye siyah boyayınca gizlendi');
    S.maskEdit = false; S.select(f.layers.length - 1); const c0 = S.sampleColor(gunPoint(0.5, 0.6)[0], gunPoint(0.5, 0.6)[1]);
    const adjP = S.newAdjLayer('hs'); await viaDialog(adjP, () => { const inp = document.querySelectorAll('.modal .row input')[0]; inp.value = 120; inp.dispatchEvent(new Event('input')); });
    const AJ = f.layers.find(isAdj); check(!!AJ && AJ.adj.v.h === 120, 'ayarlama katmanı oluştu'); const c1 = S.sampleColor(gunPoint(0.5, 0.6)[0], gunPoint(0.5, 0.6)[1]); check(c0 !== c1, 'ayarlama katmanı rengi değiştirdi (' + c0 + ' → ' + c1 + ')');
    S.select(f.layers.indexOf(G)); S.setTool('move'); const before = readPixels(f.layers.find(l => l.name === 'Namlu').canvas, 0, 0, d.W || 6144, 1).length; void before;
    const nm = f.layers.find(l => l.name === 'Namlu'), probe = gunPoint(0.2, 0.42); const a0 = readPixels(nm.canvas, Math.round(probe[0]), Math.round(probe[1]), 1, 1)[3];
    S.tools.move.down(ev(...probe), probe); S.tools.move.move(ev(probe[0], probe[1] + px(300)), [probe[0], probe[1] + px(300)]); S.tools.move.up(ev(0, 0), [0, 0]);
    const a1 = readPixels(nm.canvas, Math.round(probe[0]), Math.round(probe[1]), 1, 1)[3]; check(a0 > 0 && a1 === 0, 'grup taşındı'); S.cmd('undo'); await wait(50); check(readPixels(nm.canvas, Math.round(probe[0]), Math.round(probe[1]), 1, 1)[3] > 0, 'grup taşıma geri alındı');
    G.collapsed = false; S.refreshLayers(); await shot('15_grup_maske_ayar');
    await S.saveTo(root + '\\selftest\\gruplu.kskin'); await S.openProject(root + '\\selftest\\gruplu.kskin'); await wait(500); const f2 = S.doc.face;
    const G2 = f2.layers.find(isGroup); check(!!G2 && f2.layers.filter(l => l.parent === G2.id).length >= 5 && !!f2.layers.find(l => l.mask) && !!f2.layers.find(isAdj), 'grup, maske ve ayarlama kaydedilip açıldı');
    S.select(f2.layers.indexOf(G2)); S.cmd('layerUngroup'); await wait(50); check(!f2.layers.some(isGroup), 'grup çözüldü'); S.cmd('undo'); await wait(50); check(f2.layers.some(isGroup) && f2.layers.filter(l => l.parent != null).length >= 5, 'grup çözme geri alındı'); }
  // ---- layer commands, selection commands and mask commands, each with its undo ----
  { await S.newDoc('glock18'); await wait(300); const f = S.doc.face, n0 = f.layers.length, px1 = (L, x, y) => readPixels(L.canvas, x, y, 1, 1);
    const U = S.addLayer('Üst', (L) => { L.ctx.fillStyle = '#ff0000'; L.ctx.fillRect(100, 100, 50, 50); L.ctx.fillStyle = '#0000ff'; L.ctx.fillRect(150, 100, 50, 50); });
    await S.cmd('layerDup'); await wait(30); const Dp = S.doc.layer; check(f.layers.length === n0 + 2 && Dp !== U && Dp.name === 'Üst kopya' && px1(Dp, 120, 120)[0] > 200, 'katman çoğaltıldı');
    await S.cmd('flipH'); await wait(30); check(px1(Dp, 120, 120)[2] > 200 && px1(Dp, 180, 120)[0] > 200 && px1(U, 120, 120)[0] > 200, 'yalnız seçili katman yatay çevrildi');
    await S.cmd('layerMerge'); await wait(30); check(f.layers.length === n0 + 1 && S.doc.layer === U && px1(U, 120, 120)[2] > 200, 'aşağı birleştirildi');
    await S.cmd('undo'); await wait(30); check(f.layers.length === n0 + 2 && f.layers.includes(Dp) && px1(U, 120, 120)[0] > 200 && px1(U, 120, 120)[2] < 60, 'birleştirme geri alındı');
    S.select(f.layers.indexOf(Dp)); await S.cmd('layerDel'); await wait(30); check(f.layers.length === n0 + 1 && !f.layers.includes(Dp), 'katman silindi'); await S.cmd('undo'); await wait(30); check(f.layers.includes(Dp), 'silme geri alındı'); }
  { const d = S.doc, f = d.face, cnt = (c) => { const p = readPixels(c); let n = 0; for (let i = 3; i < p.length; i += 4) if (p[i] > 127) n++; return n; };
    await S.cmd('selGun'); await wait(30); const ng = cnt(f.sel); await S.cmd('selInvert'); await wait(30); const ni = cnt(f.sel);
    check(ng > 0 && Math.abs(ng + ni - d.W * d.H) <= d.W * d.H * 0.002, 'seçim ters çevrildi (' + ng + ' + ' + ni + ')'); await S.cmd('undo'); await wait(30); check(cnt(f.sel) === ng, 'ters çevirme geri alındı');
    const C = S.addLayer('Kesilecek', (L) => { L.ctx.fillStyle = '#00ff00'; L.ctx.fillRect(300, 300, 200, 100); }); await S.cmd('selLayer'); await wait(30); const nl = cnt(f.sel);
    await S.cmd('layerViaCut'); await wait(30); const N = d.layer; check(nl === 20000 && N !== C && cnt(C.canvas) === 0 && cnt(N.canvas) === nl, 'seçim yeni katmana kesildi');
    await S.cmd('undo'); await wait(30); check(cnt(C.canvas) === nl && !f.layers.includes(N), 'kesme geri alındı'); await S.cmd('selNone'); }
  { const A = (c, x, y) => readPixels(c, x, y, 1, 1)[3]; const M = S.addLayer('Maskeli', (L) => { L.ctx.fillStyle = '#ffffff'; L.ctx.fillRect(0, 0, 400, 400); });
    S.setTool('marquee'); S.opts.marquee.op = 'new'; S.opts.marquee.feather = 0; const a = [0, 0], b = [200, 400]; S.tools.marquee.down(ev(...a), a); S.tools.marquee.move(ev(...b), b); S.tools.marquee.up(ev(...b), b);
    await S.cmd('maskFromSel'); await wait(30); check(!!M.mask && A(M.mask, 100, 100) > 200 && A(M.mask, 300, 100) < 20, 'seçimden maske'); await S.cmd('selNone'); S.maskEdit = false;
    await S.cmd('maskInvert'); await wait(30); check(A(M.mask, 100, 100) < 20 && A(M.mask, 300, 100) > 200, 'maske ters çevrildi');
    await S.cmd('maskToggle'); await wait(30); check(M.maskOn === false, 'maske kapatıldı'); await S.cmd('maskToggle'); await wait(30);
    await S.cmd('maskApply'); await wait(30); check(!M.mask && A(M.canvas, 100, 100) === 0 && A(M.canvas, 300, 100) === 255, 'maske uygulandı');
    await S.cmd('undo'); await wait(30); check(!!M.mask && A(M.canvas, 100, 100) === 255, 'maske uygulama geri alındı');
    await S.cmd('maskDelete'); await wait(30); check(!M.mask, 'maske silindi'); await S.cmd('undo'); await wait(30); check(!!M.mask, 'maske silme geri alındı'); }
  // ---- perspective / warp, pen paths, text on a path, gradient presets ----
  { const { readPixels } = await import('./util.js'); await S.newDoc('ak47'); await wait(300); await S.toggle3d(false); const dd = S.doc;
    S.addLayer('Kare', (L) => { L.ctx.fillStyle = '#ff4fa3'; L.ctx.fillRect(dd.W * 0.55, dd.H * 0.2, px(500), px(300)); });
    S.cmd('transformDistort'); await wait(50); check(S.float && S.float.mode === 'distort', 'perspektif modu'); S.float.q[1] = [S.float.q[1][0] + px(300), S.float.q[1][1] - px(150)]; S.updateFloat(); S.commitFloat('Serbest dönüştür'); check(!S.float, 'perspektif uygulandı');
    S.addLayer('Bükülen', (L) => { L.ctx.fillStyle = '#2a9df4'; L.ctx.fillRect(dd.W * 0.15, dd.H * 0.6, px(900), px(160)); });
    S.cmd('transformWarp'); await wait(50); S.warpPreset('arc', 0.6); await wait(50);
    check(readPixels(S.live.canvas, Math.round(S.float.P[5][0]), Math.round(S.float.P[5][1]), 1, 1)[3] > 0, 'çarpıtma önizlemesi çiziliyor');
    await shot('16_carpitma'); S.commitFloat('Serbest dönüştür');
    const lay = dd.layer; check(readPixels(lay.canvas, Math.round(dd.W * 0.15 + px(450)), Math.round(dd.H * 0.6 + px(80) - px(60)), 1, 1)[3] > 0 || readPixels(lay.canvas, Math.round(dd.W * 0.15 + px(450)), Math.round(dd.H * 0.6 - px(20)), 1, 1)[3] > 0, 'çarpıtma uygulandı');
    // pen: a curved path → text along it, fill, selection
    S.setTool('pen'); const P0 = [dd.W * 0.3, dd.H * 0.35], P1 = [dd.W * 0.5, dd.H * 0.25], P2 = [dd.W * 0.7, dd.H * 0.35];
    S.tools.pen.down(ev(...P0), P0); S.tools.pen.up(); S.tools.pen.down(ev(...P1), P1); S.tools.pen.move(ev(P1[0] + px(200), P1[1]), [P1[0] + px(200), P1[1]]); S.tools.pen.up(); S.tools.pen.down(ev(...P2), P2); S.tools.pen.up(); S.tools.pen.onKey({ key: 'Enter' });
    check(dd.face.path && dd.face.path.pts.length === 3 && dd.face.path.pts[1].ho, 'kalemle kavisli yol');
    const ptP = S.cmd('pathText'); await viaDialog(ptP, () => { document.querySelector('.modal textarea').value = 'KONTRA SKIN STUDIO'; }); check(!!dd.layer.text && dd.layer.text.path, 'yola metin yazıldı');
    S.cmd('layerNew'); await wait(30); S.fg = '#ffd23a'; await S.cmd('pathStroke'); check(S.hist.items.at(-1).label === 'Yol konturu', 'yol konturu');
    S.cmd('pathToSel'); await wait(30); check(!!dd.face.sel, 'yoldan seçim'); S.cmd('selNone');
    S.opts.gradient.colors = 'sunset'; S.setTool('gradient'); S.cmd('layerNew'); await wait(30); const ga = [dd.W * 0.05, dd.H * 0.9], gb = [dd.W * 0.4, dd.H * 0.9]; S.tools.gradient.down(ev(...ga), ga); S.tools.gradient.move(ev(...gb), gb); S.tools.gradient.up(); check(S.hist.items.at(-1).label === 'Degrade', 'hazır degrade (gün batımı)');
    S.setTool('pen'); await shot('17_kalem_yol_metin');
    await viaDialog(S.cmd('mirrorSide')); await wait(200); const tR = S.doc.faces.R.layers.find(l => l.text && l.text.path); check(!!tR && tR.text.path[0][0] > tR.text.path.at(-1)[0] === false, 'yol metni sağ yüze okunur aynalandı'); }
  // ---- rotation, rulers, guides, grid, snapping ----
  { const dd = S.doc, gx = Math.round(px(1000)), gs = Math.round(px(100)); S.cmd('viewRulers'); await wait(50); check(S.view.opts.rulers, 'cetveller açık'); await viaDialog(S.cmd('guideNew'), () => { const i = document.querySelectorAll('.modal .row input')[0]; i.value = gx; i.dispatchEvent(new Event('input')); }); await wait(100);
    check(dd.guides && dd.guides.v.includes(gx), 'kılavuz eklendi'); const sp = S.view.snap([gx + px(4), px(500)]); check(sp[0] === gx, 'kılavuza yapıştı');
    S.view.opts.grid = true; S.view.opts.gridSize = gs; const g2 = S.view.snap([gs * 12 + px(3), gs * 3 - px(3)]); check(g2[0] === gs * 12 && g2[1] === gs * 3, 'ızgaraya yapıştı');
    S.view.setRotation(Math.PI / 6); await wait(100); const pt = [1500, 600], sc = S.view.toScr(...pt), back = S.view.toDoc(...sc); check(Math.abs(back[0] - pt[0]) < 0.01 && Math.abs(back[1] - pt[1]) < 0.01, 'döndürülmüş görünümde koordinat doğru');
    S.view.zoomAt(1.3, 400, 300); const back2 = S.view.toDoc(...S.view.toScr(...pt)); check(Math.abs(back2[0] - pt[0]) < 0.01, 'döndürülmüşken yakınlaştırma');
    await shot('18_dondur_cetvel_izgara'); S.view.setRotation(0); S.view.opts.grid = false; S.cmd('viewRulers'); S.view.fit(); }
  // ---- live symmetry, painting on the 3D model, render, turntable video ----
  { const { readPixels } = await import('./util.js'); await S.newDoc('ak47'); await wait(300); const dd = S.doc; S.opts.brush.sym = 'both'; S.opts.brush.brushId = 'hard'; S.opts.brush.size = px(80); S.fg = '#ff2bd6';
    const a = gunPoint(0.3, 0.3); await stroke('brush', [a, [a[0] + px(60), a[1]]]); const Lf = dd.faces.L.layer, Rf = dd.faces.R.layer;
    check(readPixels(Lf.canvas, Math.round(dd.W - a[0]), Math.round(a[1]), 1, 1)[3] > 0, 'yatay simetri (aynı yüz)'); check(readPixels(Rf.canvas, Math.round(dd.W - a[0]), Math.round(a[1]), 1, 1)[3] > 0, 'simetri diğer yüze de boyadı');
    S.cmd('undo'); await wait(50); check(readPixels(Rf.canvas, Math.round(dd.W - a[0]), Math.round(a[1]), 1, 1)[3] === 0, 'simetri tek adımda geri alındı'); S.opts.brush.sym = 'none';
    const P3 = await open3d(1500); if (!P3) log('ATLANDI: 3D boyama, 3D render ve döner tabla videosu (3D yok)'); else {
    document.querySelector('#p3paint').click(); await wait(100); check(P3.paintMode, '3D boyama modu');
    const cv = P3.renderer.domElement, rc = cv.getBoundingClientRect(); let hitPt = null; for (let k = 0; k < 40 && !hitPt; k++) { const x = rc.left + rc.width * (0.3 + 0.4 * (k % 8) / 8), y = rc.top + rc.height * (0.35 + 0.3 * Math.floor(k / 8) / 5); if (P3.pick(x, y)) hitPt = [x, y]; }
    check(!!hitPt, '3D modelde nokta bulundu'); const n0 = S.hist.pos; S.fg = '#00e5ff'; S.opts.brush.size = px(120);
    const pe = (type, x, y) => { const c0 = P3.controls.enabled; P3.controls.enabled = false; cv.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 7, bubbles: true })); P3.controls.enabled = c0; };   // synthetic pointer: keep OrbitControls from capturing it
    pe('pointerdown', hitPt[0], hitPt[1]); for (let k = 1; k <= 12; k++) { pe('pointermove', hitPt[0] + k * 6, hitPt[1]); await wait(16); } pe('pointerup', hitPt[0] + 72, hitPt[1]); await waitFor(() => S.hist.pos > n0, 5000 * SLOW); await wait(1200 * SLOW);
    check(S.hist.pos > n0, '3D üstüne boyandı'); await shot('19_3d_boyama'); document.querySelector('#p3paint').click();
    const png = await P3.renderStill(800, 450, 'transparent'); check(png.byteLength > 5000, '3D render (saydam)'); await api.fs.write(out + 'render_test.png', png);
    /* the encoder (mp4 or webm, whichever the machine has) can give an empty video when other GPU work holds it: one more try before it counts as a failure */
    const tto = { seconds: 2, w: 640, h: 360, fps: 30, bg: 'dark' }; let vid; try { vid = await P3.recordTurntable(tto); } catch (e) { if (!/boş çıktı/.test(e && e.message || '')) throw e; log('döner tabla videosu boş çıktı, bir kez daha deneniyor'); await wait(1000 * SLOW); vid = await P3.recordTurntable(tto); }
    /* a real video: the container matches the extension (mp4 starts with an ftyp box, webm with the EBML header) and it is more than the recorder's empty floor; the size depends on the encoder, so it is only logged */
    { const vb = new Uint8Array(vid.buf, 0, Math.min(12, vid.buf.byteLength)), mp4 = vid.ext === 'mp4' && String.fromCharCode(vb[4], vb[5], vb[6], vb[7]) === 'ftyp', webm = vid.ext === 'webm' && vb[0] === 0x1A && vb[1] === 0x45 && vb[2] === 0xDF && vb[3] === 0xA3;
      check((mp4 || webm) && vid.buf.byteLength > 2000, 'döner tabla videosu (' + vid.ext + ', ' + Math.round(vid.buf.byteLength / 1024) + ' KB)'); } await api.fs.write(out + 'doner_tabla_test.' + vid.ext, vid.buf);
    await S.toggle3d(false); }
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
    S.select(d.faces.L.layers.indexOf(LN)); const c = [d.W * 0.8, d.H * 0.8]; T.down(ev(...c), c); T.up(ev(...c), c);
    /* the live mirror follows after a short debounce: wait for it instead of a fixed time */
    { const li = d.faces.L.layers.indexOf(LN), mx = Math.round(d.W - c[0]), my = Math.round(c[1]); await wait(300); await waitFor(() => { const R0 = d.faces.R.layers[li]; return R0 && readPixels(R0.canvas, mx, my, 1, 1)[3] === 255; }, 5000 * SLOW, 50); }
    const RL = d.faces.R.layers[d.faces.L.layers.indexOf(LN)]; check(RL && A(RL.canvas, d.W - c[0], c[1]) === 255, 'sol yüzdeki yeni boya sağ yüze kendiliğinden geldi');
    const T3 = performance.now(); for (let i = 0; i < 5; i++) S.syncMirror(); log('ayna senkronu (değişiklik yokken) ' + ((performance.now() - T3) / 5).toFixed(2) + ' ms');
    S.cmd('toggleSide'); await waitFor(() => d.side === 'R', 5000 * SLOW); await wait(50); S.select(d.faces.R.layers.length - 1); T.down(ev(...c), c); T.up(ev(...c), c); check(!d.mirrorLink, 'sağ yüz düzenlenince bağlantı koptu');
    { const P = await open3d(800); if (P) { const THREE = await import('three'); check(P.renderer.toneMapping === THREE.NeutralToneMapping, '3D renkleri soldurmayan ton eşleme'); } } await S.toggle3d(false); }
  // ---- interface languages ----
  { await S.newDoc('ak47'); await wait(300); const TRC = /[çğıöşüÇĞİÖŞÜ]/; const before = document.querySelector('#pLayers').textContent;
    const leftovers = () => { const out = new Set(); const it = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = it.nextNode(); n; n = it.nextNode()) { const el = n.parentElement; if (!el || el.closest('[data-noi18n],script,style') || !el.offsetParent) continue; const v = n.nodeValue.trim(); const D = S.menuLabels || {}; if (v && ((v in D && D[v] !== v) || (TRC.test(v) && S.lang !== 'de'))) out.add(v); } return [...out]; };
    for (const code of ['en', 'de', 'ru']) { await S.changeLang(code); await wait(150); if (code !== 'tr') await shot('20_arayuz_' + code); if (code === 'en') { await S.showHome(); await wait(200); await shot('20_home_en'); check(/two sides/.test(document.querySelector('#gunGrid').textContent), 'silah kartlarında iki yüz yazısı çevrildi'); await S.newDoc('ak47'); await wait(300); } const left = leftovers(); log(code + ' ekranda Türkçe kalan: ' + left.length + (left.length ? ' → ' + left.slice(0, 12).join(' | ') : '')); check(left.length === 0, code + ': ekran çevrildi');
      toast('Kaydedildi: deneme.kskin'); await wait(30); const tt = document.getElementById('toast'); check(tt && !/Kaydedildi/.test(tt.textContent) && tt.textContent.includes('deneme.kskin'), code + ': kalıplı metin çevrildi (' + (tt && tt.textContent) + ')'); }
    S.cmd('help'); await wait(100); await waitFor(() => { const e = document.querySelector('.help'); return e && /Выберите оружие/.test(e.textContent); }, 5000 * SLOW); const hp = document.querySelector('.help'); check(hp && /Выберите оружие/.test(hp.textContent), 'kılavuz seçili dilde'); document.querySelector('.modal .btn.accent, .modal button')?.click(); await wait(50);
    const { tr } = await import('./i18n.js'); const t0 = performance.now(); for (let i = 0; i < 20000; i++) tr('x ' + i + '  y ' + (i * 7)); const dt = performance.now() - t0; log('çeviri hızı: 20000 durum metni ' + dt.toFixed(1) + ' ms');
    /* CPU only, but a loaded CPU-only machine (--nogpu runs share the CPU with the software renderer) measured 366 ms once: a higher limit there */
    const trMax = NOGPU ? 1200 : 400; check(dt < trMax, 'çeviri hızlı (< ' + trMax + ' ms)');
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
  // ---- automatic mode choice and GPU detection (pure functions that decide whether a weak PC gets Hafif mode) ----
  { const G = 1024 ** 3, A = (r) => 'ANGLE (' + r + ')';
    check(gpuKind(A('Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11')).integrated && !gpuKind(A('Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11')).integrated && gpuKind(A('Intel, Intel(R) Arc(TM) Graphics (0x00007D55) Direct3D11 vs_5_0 ps_5_0, D3D11')).integrated && gpuKind(A('AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11')).integrated && !gpuKind(A('AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11')).integrated && gpuKind(A('Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver')).software, 'GPU türü tanındı');
    check(gpuName({ renderer: A('NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x000028E1) Direct3D11 vs_5_0 ps_5_0, D3D11') }) === 'NVIDIA GeForce RTX 4050 Laptop GPU' && gpuName({ renderer: A('NVIDIA Corporation, NVIDIA GeForce GTX 1060 6GB/PCIe/SSE2, OpenGL 4.5.0 NVIDIA 535.0') }) === 'NVIDIA GeForce GTX 1060 6GB' && gpuName({ renderer: A('Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver') }) === 'SwiftShader Device (Subzero)', 'GPU adı kısaltıldı');
    check(autoMode({ totalmem: 3.8 * G }, { maxTex: 16384 }).mode === 'hafif' && autoMode({ totalmem: 7.6 * G }, { maxTex: 16384 }).mode === 'normal' && autoMode({ totalmem: 16 * G, nogpu: true }, { maxTex: 16384 }).mode === 'hafif' && autoMode({ totalmem: 16 * G }, { maxTex: 16384, integrated: true }).mode === 'hafif' && autoMode({ totalmem: 16 * G }, { maxTex: 4096 }).mode === 'hafif' && autoMode({}, {}).mode === 'normal', 'otomatik mod seçimi (4 GB / 8 GB / GPU yok / dahili / küçük doku)'); }
  // ---- Hafif mode (weak PCs): half size weapon documents, full size exports, projects across modes ----
  // runs in every mode and leaves the mode as it found it; S.applyPerfMode switches without a dialog (applyMode is the fallback)
  { const mode0 = PERF.mode, sdir = root + '\\selftest\\', modeTxt = (m) => (m === 'hafif' ? 'Hafif mod' : 'Normal mod');
    const chip = () => { const el = document.querySelector('#stPerf'); return el && !el.hidden ? el.textContent : ''; };
    const setMode = async (m) => { if (typeof S.applyPerfMode === 'function') await S.applyPerfMode(m); else applyMode(m); return PERF.mode; };
    const kare = (dc) => (L) => { L.ctx.fillStyle = '#00ff00'; L.ctx.fillRect(Math.round(dc.W * 0.3), Math.round(dc.H * 0.3), Math.round(dc.W * 0.1), Math.round(dc.H * 0.1)); };
    const kareOk = (dc) => { const K = dc.faces.L.layers.find(l => l.name === 'Kare'); if (!K) return false; const a = readPixels(K.canvas, Math.round(dc.W * 0.35), Math.round(dc.H * 0.35), 1, 1), b = readPixels(K.canvas, Math.round(dc.W * 0.5), Math.round(dc.H * 0.35), 1, 1); return a[1] > 200 && a[0] < 60 && a[3] > 200 && b[3] === 0; };
    check(chip().includes(modeTxt(mode0)), 'durum çubuğu performans modunu gösteriyor (' + chip() + ')');
    const ps0 = S.perfSetting;
    try {
      // a. a Hafif document is half size, and so are its template bitmaps and part map; part selection and the bucket still work
      check(await setMode('hafif') === 'hafif' && PERF.res === 0.5, 'Hafif moda geçildi'); if (typeof S.applyPerfMode === 'function') check(chip().includes('Hafif mod'), 'durum çubuğu Hafif modu gösteriyor');
      await S.newDoc('ak47'); await wait(300); const hd = S.doc, m = hd.meta;
      check(hd.res === 0.5 && hd.W === Math.round(m.W / 2) && hd.H === Math.round(m.H / 2) && m.W > hd.W, 'Hafif belge yarım boyut (' + hd.W + ' × ' + hd.H + ', şablon ' + m.W + ' × ' + m.H + ')');
      /* the shade is loaded on demand: ask for it on both sides first, then every template bitmap, the part index and the silhouette box are at the document size.
         The view's shade option is on meanwhile: in Hafif a redraw with the option off drops both shades (and discards a load still running) */
      const sh0 = S.view.opts.shade; S.view.opts.shade = true; try { await Promise.all(['L', 'R'].map(s => hd.ensureShade(s)));
      check(['L', 'R'].every(s => { const t = hd.tpl[s]; return ['id', 'lines', 'shade', 'mask'].every(k => t[k] && t[k].width === hd.W && t[k].height === hd.H) && t.part.length === hd.W * hd.H && !!t.pal && !!t.pbb && !!t.bbox && t.bbox.x + t.bbox.w <= hd.W && t.bbox.y + t.bbox.h <= hd.H; }) && hd.faces.L.layers.every(l => l.canvas.width === hd.W && l.canvas.height === hd.H), 'Hafif şablon, parça haritası ve katmanlar yarım boyut'); } finally { S.view.opts.shade = sh0; }
      const pp = gunPoint(0.42, 0.6), ptl = hd.tpl.L.part, pid = ptl[pp[1] * hd.W + pp[0]]; let np = 0; for (let i = 0; i < ptl.length; i++) if (ptl[i] === pid) np++;
      S.setTool('wand'); S.opts.wand.mode = 'part'; S.opts.wand.op = 'new'; S.tools.wand.down(ev(...pp), pp); let ns = 0; if (hd.face.sel) { const sp = readPixels(hd.face.sel); for (let i = 3; i < sp.length; i += 4) if (sp[i] > 127) ns++; }
      check(pid > 0 && np > 0 && (hd.tpl.L.pbb[pid] || {}).n === np && Math.abs(ns - np) <= np * 0.01, 'Hafif belgede parça seçimi (' + ns + ' / ' + np + ' px)'); S.cmd('selNone');
      S.cmd('layerNew'); await wait(30); const BL = hd.layer; S.fg = '#ff0000'; S.setTool('bucket'); S.opts.bucket.target = 'part'; S.opts.bucket.source = 'fg'; S.opts.bucket.opacity = 100; S.tools.bucket.down(ev(...pp), pp);
      let nb = 0; { const bp = readPixels(BL.canvas); for (let i = 3; i < bp.length; i += 4) if (bp[i] > 127) nb++; } check(Math.abs(nb - np) <= np * 0.01 && readPixels(BL.canvas, pp[0], pp[1], 1, 1)[0] > 200, 'Hafif belgede kova parçayı doldurdu (' + nb + ' px)');
      // b. the maps exported from a Hafif document are written at the template's full size, with the paint in the same place
      S.addLayer('Kare', kare(hd)); const ed = sdir + 'export_hafif'; await S.exportTo(ed);
      for (const f of ['skin_SOL.png', 'skin_SAG.png', 'mtl_SOL.png', 'yukseklik_SOL.png', 'isima_SOL.png']) { const bm = await createImageBitmap(new Blob([await api.fs.read(ed + '\\' + f)])), w = bm.width, h2 = bm.height, c = f === 'skin_SOL.png' ? readPixels(bm, Math.round(m.W * 0.35), Math.round(m.H * 0.35), 1, 1) : null; bm.close();
        check(w === m.W && h2 === m.H && (!c || (c[1] > 200 && c[0] < 60)), 'Hafif belgeden tam boyutta dışa aktarıldı ' + f + ' (' + w + ' × ' + h2 + ')'); }
      // the Roblox atlas of a Hafif document has the same size as from a full size one, with the paint in the same place
      { const rdir = sdir + 'roblox_hafif'; const rb = await S.exportRoblox(rdir, 4); const cm = await createImageBitmap(new Blob([await api.fs.read(rdir + '\\ak47_ColorMap.png')]));
        /* with the soft seam on (default) the atlas carries the half-size top pages under the two faces (roblox.js atlasLayout) */ const kk = Math.min(1024 / m.W, (1024 - 16) / 2.5 / m.H), aw = Math.round(m.W * kk), ah = Math.round(m.H * kk), cw = cm.width, chh = cm.height, cc = readPixels(cm, Math.round(aw * 0.35), Math.round(ah * 0.35), 1, 1); cm.close();
        check(rb && rb.parts >= 1 && cw === 1024 && Math.abs(chh - (ah * 2 + 16 + Math.round(ah / 2))) <= 2 && cc[1] > 200 && cc[0] < 60, 'Hafif belgeden Roblox atlası tam boyutta, boya yerinde (' + cw + ' × ' + chh + ')'); }
      // c. projects across modes: a Hafif project opens at full size in Normal mode, a full size project opens at half size in Hafif mode
      const hp = sdir + 'hafif_test.kskin'; await S.saveTo(hp); check(await api.fs.exists(hp), 'Hafif proje kaydedildi');
      check(await setMode('normal') === 'normal', 'Normal moda geçildi'); await S.openProject(hp); await wait(300); const nd = S.doc;
      check(nd !== hd && nd.path === hp && nd.res === 1 && nd.W === m.W && nd.H === m.H && !nd.fullResSource, 'Hafif proje Normal modda tam boyutta açıldı'); check(kareOk(nd), 'büyütülen projede boya yerinde');
      await S.newDoc('ak47'); await wait(300); const fd = S.doc; check(fd.res === 1 && fd.W === m.W && fd.H === m.H, 'Normal modda tam boyut belge'); S.addLayer('Kare', kare(fd));
      /* a text layer with a layer style: both are measured in document pixels, so opening at another resolution must scale them */
      S.addLayer('Yazı', (L) => { L.text = { str: 'KONTRA', font: 'Bahnschrift', size: 200, color: '#ffffff', bold: true, italic: false, spacing: 8, align: 'left', x: 1000, y: 600, path: [[1000, 600], [1400, 500]] }; }); fd.layer.style = { stroke: { on: true, size: 10, color: '#000000', opacity: 1 }, shadow: { on: true, color: '#000', opacity: 0.5, angle: 120, dist: 12, spread: 0, size: 16 } }; fd.layer.touch();
      const fp = sdir + 'tam_test.kskin'; await S.saveTo(fp); await setMode('hafif'); await S.openProject(fp); await wait(300); const sd2 = S.doc;
      check(sd2 !== fd && sd2.path === fp && sd2.res === 0.5 && sd2.W === Math.round(m.W / 2) && sd2.fullResSource === true, 'tam boyut proje Hafif modda yarım boyutta açıldı (tam çözünürlük kaynağı işaretli)'); check(kareOk(sd2), 'küçültülen projede boya yerinde');
      { const sk = sd2.W / fd.W, YT = sd2.faces.L.layers.find(l => l.name === 'Yazı'), near = (a, b) => Math.abs(a - b) < 1e-6;
        check(YT && YT.text && YT.style && near(YT.text.size, 200 * sk) && near(YT.text.x, 1000 * sk) && near(YT.text.spacing, 8 * sk) && near(YT.text.path[1][0], 1400 * sk) && near(YT.style.stroke.size, 10 * sk) && near(YT.style.shadow.dist, 12 * sk) && near(YT.style.shadow.size, 16 * sk) && YT.style.shadow.angle === 120, 'metin ve katman stili yarım boyuta ölçeklendi'); }
      // d. crash recovery across modes: a Hafif autosave of a full size project is recovered at full size in Normal mode and keeps the full resolution source mark
      { await S.autosaveNow(); const up = await api.user.path(); check(await api.fs.exists(up + '\\autosave\\son_calisma.kskin'), 'Hafif belgenin yedeği yazıldı');
        await setMode('normal'); S.doc.dirty = false; await S.showHome(); await viaDialog(S.offerRecovery()); await wait(300); const rd = S.doc;
        check(rd && rd !== sd2 && rd.res === 1 && rd.W === m.W && rd.path === fp && rd.fullResSource === true && rd.dirty && kareOk(rd), 'Hafif yedek Normal modda tam boyutta kurtarıldı, tam çözünürlük kaynağı işaretli');
        await S.clearAutosave(); await setMode('hafif'); await S.openProject(fp); await wait(300); }
      // e. saving the half size copy over the full size file asks first: Vazgeç writes nothing, the "over" box writes half size data
      { const od = S.doc; check(od.fullResSource === true && od.path === fp, 'tam boyut proje Hafif modda yeniden açıldı');
        let svp = S.cmd('save'); const q1 = await waitFor(() => document.querySelector('.modal h3'), 5000 * SLOW); check(q1 && q1.textContent.includes('Tam çözünürlüklü proje'), 'tam çözünürlüklü dosyanın üstüne yazmadan önce soruldu');
        document.querySelector('.modal .mf .btn:not(.accent)').click(); await svp; check(od.fullResSource === true && JSON.parse(await api.gz.unpack(await api.fs.read(fp))).res === 1, 'Vazgeç: tam boyut dosyaya dokunulmadı');
        svp = S.cmd('save'); await viaDialog(svp, () => { const c = document.querySelector('.modal input[type=checkbox]'); c.checked = true; c.dispatchEvent(new Event('change')); });
        const pj = JSON.parse(await api.gz.unpack(await api.fs.read(fp))); check(S.doc === od && !od.fullResSource && !od.dirty && pj.res === 0.5 && pj.W === od.W, 'onaydan sonra aynı dosyaya yarım boyut yazıldı'); }
      // f. switching the mode with a document open offers to convert it; the converted copy keeps guides, the mirror link, side and path
      { await setMode('normal'); await S.newDoc('ak47'); await wait(300); const cd = S.doc; S.addLayer('Kare', kare(cd)); cd.guides = { v: [1000], h: [400] }; await viaDialog(S.cmd('mirrorSide')); const cp = sdir + 'cevir_test.kskin'; await S.saveTo(cp);
        const pr = S.cmd('perf:hafif'); const q = await waitFor(() => document.querySelector('.modal h3'), 5000 * SLOW); check(q && q.textContent.includes('Hafif moda geçildi'), 'mod değişince açık belgeyi çevirme sorusu çıktı'); await viaDialog(pr); const cv = S.doc;
        check(PERF.mode === 'hafif' && cv !== cd && cv.res === 0.5 && cv.W === Math.round(m.W / 2) && cv.path === cp && cv.side === cd.side && cv.fullResSource === true && cv.dirty && S.hist.items.length === 0 && !document.querySelector('#modalRoot .back'), 'açık belge Hafif moda çevrildi');
        check(cv.guides && cv.guides.v[0] === 500 && cv.guides.h[0] === 200 && cv.mirrorLink && cv.mirrorLink.to === 'R' && cv.faces.R.layers.length === cv.faces.L.layers.length && kareOk(cv), 'çevrilen belgede kılavuz, ayna bağı ve boya yerinde'); }
      // g. plain images: always full resolution, and an image larger than the Hafif limit is not cut down to it when resized
      { await setMode('normal'); S.createImageDoc({ name: 'Büyük', W: 5000, H: 1000, bgColor: '#ffffff' }); await wait(300); await setMode('hafif'); check(S.doc.W === 5000 && S.doc.res === 1, 'boş resim Hafif modda yarıya inmedi');
        await viaDialog(S.cmd('imageSize'), () => { const i = document.querySelectorAll('.modal .row input')[0]; i.value = 4800; i.dispatchEvent(new Event('input')); });
        check(S.doc.W === 4800 && S.doc.H === 960, 'Hafif sınırından büyük resim 4096 px\'e kırpılmadan boyutlandı (' + S.doc.W + ' × ' + S.doc.H + ')'); }
    } finally { S.perfSetting = ps0; await setMode(mode0); }
    check(PERF.mode === mode0 && chip().includes(modeTxt(mode0)), 'performans modu eski hâline döndü (' + mode0 + ')'); }
  // ---- history budget: never more steps than PERF.histSteps, undo / redo give the exact pixels, trimming while redo steps exist keeps redo valid ----
  { const { beginPixels, endPixels } = await import('./history.js'), keep = PERF.histSteps, keepB = PERF.histBytes;
    await S.newDoc('glock18'); await wait(300); S.cmd('layerNew'); await wait(30); const HL = S.doc.layer, fpx = () => readPixels(HL.canvas, 0, 0, 260, 40).join(',');
    try { PERF.histSteps = 5; const st = [fpx()]; let over = 0;
      for (let k = 0; k < 8; k++) { const r = { x: 10 + k * 30, y: 10, w: 20, h: 20 }, tok = beginPixels(HL, r); HL.ctx.fillStyle = `hsl(${k * 45},90%,50%)`; HL.ctx.fillRect(r.x, r.y, r.w, r.h); HL.touch(); S.commit(endPixels(tok, 'Boya kovası')); if (S.hist.items.length > PERF.histSteps) over++; st.push(fpx()); }
      check(over === 0 && S.hist.items.length === 5 && S.hist.pos === 5, 'geçmiş adım sınırını aşmadı (' + S.hist.items.length + ' / 5)');
      let i = 8, ok = true; while (S.hist.undo()) { i--; if (fpx() !== st[i]) ok = false; } check(ok && i === 3, 'sınırlı geçmişte geri al birebir');
      PERF.histSteps = 3; S.hist.trim(); check(S.hist.items.length <= 3, 'geçmiş yeni sınıra kırpıldı (' + S.hist.items.length + ')');
      ok = true; while (S.hist.redo()) { i++; if (fpx() !== st[i]) ok = false; } const top = i; while (S.hist.undo()) { i--; if (fpx() !== st[i]) ok = false; } check(ok && i === 3, 'yineleme adımları varken kırpma geçmişi bozmadı (en son adım ' + top + ')');
      while (S.hist.redo()) i++; check(fpx() === st[i], 'kırpmadan sonra yinele birebir');
      // the memory budget (what protects a 4 GB PC): never more bytes than PERF.histBytes, but the last step is always kept; a pixel step holds one copy of its rectangle (w * h * 4 bytes)
      PERF.histSteps = 60; PERF.histBytes = 3 * 20 * 20 * 4; S.hist.clear();
      for (let k = 0; k < 6; k++) { const r = { x: 10 + k * 30, y: 10, w: 20, h: 20 }, tok = beginPixels(HL, r); HL.ctx.fillStyle = '#123456'; HL.ctx.fillRect(r.x, r.y, r.w, r.h); HL.touch(); S.commit(endPixels(tok, 'Boya kovası')); }
      const sum = S.hist.items.reduce((a, it) => a + (it.bytes || 0), 0); check(sum <= PERF.histBytes && S.hist.items.length === 3 && S.hist.pos === 3, 'geçmiş bellek sınırını aşmadı (' + sum + ' / ' + PERF.histBytes + ' bayt)');
      PERF.histBytes = 100; S.hist.trim(); check(S.hist.items.length === 1 && S.hist.pos === 1, 'bellek sınırı tek adımdan küçükken son adım korunur');
    } finally { PERF.histSteps = keep; PERF.histBytes = keepB; } }
  // ---- memory round, wave 1: the canvas ledger, no per-layer masked cache, one material map at a time, the PNG cache of saves, the live mirror in place ----
  { const d0 = S.doc, tool0 = S.tool && S.tool.id, fg0 = S.fg, bo0 = { ...S.opts.brush };
    /* the pixels of a canvas (unpremultiplied RGBA) and an exact comparison of two pixel arrays */
    const pix = (c) => readPixels(c), same = (a, b) => { if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
    /* the ledger counts a registered canvas while it has a size; no await in between, so nothing else allocates meanwhile */
    { const tmpN = () => { const t = memLedger().tags.tmp; return t ? t.count : 0; }, L0 = memLedger(), n0 = tmpN(), c = canvas(1200, 600, 'tmp'), n1 = tmpN(); release(c); const n2 = tmpN();
      check(typeof L0.count === 'number' && !!L0.tags && n1 === n0 + 1 && n2 === n0, 'bellek defteri: 1200 × 600 tmp tuvali sayıldı, bırakılınca düştü (' + n0 + ' → ' + n1 + ' → ' + n2 + ')'); }
    await S.newDoc('glock18'); await wait(300); const md = S.doc, W = md.W, H = md.H, R = (x, y, w, h) => [Math.round(W * x), Math.round(H * y), Math.round(W * w), Math.round(H * h)];
    /* step 1: a masked layer drawn by the view and by flattenFace (k = 1 and the 3D size) leaves no masked copy on any layer */
    const M = S.addLayer('Maskeli', (L) => { L.ctx.fillStyle = '#ff6400'; L.ctx.fillRect(...R(0.2, 0.2, 0.4, 0.4)); }); M.addMask(false); { const g = M.mask.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(...R(0.3, 0.1, 0.2, 0.6)); } M.material = { type: 'neon', metal: 0.3, rough: 0.4, coat: 0.2, glow: 0.8, height: 0.4 }; M.touch();
    S.view.redraw(); await wait(200 * SLOW); await Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), wait(1000)]); release(flattenFace(md, 'L'), flattenFace(md, 'L', '#5b606a', 0.4));
    check(['L', 'R'].every(s => md.faces[s].layers.every(l => !Object.prototype.hasOwnProperty.call(l, '_masked'))), 'maskeli katman çizildi, hiçbir katmanda _masked önbelleği yok');
    /* two layers, the upper one masked, swapped into the face without an await; the reference: the layer into a temporary canvas, the mask with destination-in,
       the result over the under colour with the layer's opacity (colours and opacities chosen so that every blend is an exact integer) */
    { const A = new Layer('A', W, H), B = new Layer('B', W, H), under = '#326432', f = md.faces.L, keep = f.layers, ka = f.active;
      A.ctx.fillStyle = '#ff6400'; A.ctx.fillRect(...R(0.1, 0.1, 0.5, 0.5)); B.ctx.fillStyle = '#0064ff'; B.ctx.fillRect(...R(0.3, 0.3, 0.5, 0.5)); B.opacity = 0.6; B.addMask(false); { const g = B.mask.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(...R(0.4, 0.2, 0.3, 0.7)); } B.touch();
      const ref = canvas(W, H, 'tmp'), rg = ref.getContext('2d'), t = canvas(W, H, 'tmp'), tg = t.getContext('2d'); rg.fillStyle = under; rg.fillRect(0, 0, W, H); rg.globalAlpha = A.opacity; rg.drawImage(A.canvas, 0, 0);
      tg.drawImage(B.canvas, 0, 0); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(B.mask, 0, 0); rg.globalAlpha = B.opacity; rg.drawImage(t, 0, 0);
      let fc = null; f.layers = [A, B]; f.active = 1; try { fc = flattenFace(md, 'L', under, 1); } finally { f.layers = keep; f.active = ka; }
      /* the hand-built reference blends in a different order than the app's compositor: on the GPU both give the same bytes, the
         CPU canvas (no GPU) rounds each blend on its own, so one or two levels of difference are allowed; exact equality with the
         previous release is what tools/gold-run.mjs checks */
      const pa = pix(fc), pb = pix(ref); let far = pa.length === pb.length ? 0 : 255; for (let i = 0; i < pa.length && far <= 2; i++) { const dd = Math.abs(pa[i] - pb[i]); if (dd > far) far = dd; }
      release(fc, ref, t, A.canvas, B.canvas, B.mask); check(far <= 2, 'maskeli iki katman: flattenFace elle yapılan birleşimle aynı (en büyük fark ' + far + ' / 255)'); }
    /* step 7: each map built alone equals the same map of materialMaps */
    { const mm = materialMaps(md, 'L', 1), bad = []; for (const kind of ['mtl', 'hei', 'emi']) { const one = materialMap(md, 'L', 1, kind); if (!same(pix(one), pix(mm[kind]))) bad.push(kind); release(one); } release(mm.mtl, mm.hei, mm.emi);
      check(!bad.length, 'materialMap tek tek materialMaps ile piksel piksel aynı (mtl, hei, emi)' + (bad.length ? ', farklı: ' + bad.join(', ') : '')); }
    /* step 8: an unchanged document is saved without PNG encoding, a touched layer re-encodes only itself (and its mask), and the saved text opens with the same pixels */
    { const enc = () => ioStats.pngEncodes; await serialize(md); const e1 = enc(); await serialize(md); const e2 = enc(); check(e2 === e1, 'değişmeyen belgenin ikinci kaydı PNG kodlamadı (' + (e2 - e1) + ')');
      M.ctx.fillStyle = '#ffffff'; M.ctx.fillRect(0, 0, 1, 1); M.touch(); const json = await serialize(md), e3 = enc() - e2; check(e3 >= 1 && e3 <= 2, 'değişen katman için yalnız ' + e3 + ' PNG kodlandı');
      const { doc: od } = await deserialize(json, md.meta, await api.guns.dir()); let ok = true;
      for (const s of ['L', 'R']) { const a = md.faces[s].layers, b = od.faces[s].layers; if (a.length !== b.length) { ok = false; continue; } a.forEach((l, i) => { const n = b[i]; if (!same(pix(l.canvas), pix(n.canvas)) || !!l.mask !== !!n.mask || (l.mask && !same(pix(l.mask), pix(n.mask)))) ok = false; }); }
      for (const s of ['L', 'R']) for (const n of od.faces[s].layers) release(n.canvas, n.mask);
      check(ok, 'kaydedilip açılan katmanlar ve maskeleri piksel piksel aynı'); }
    /* step 5: with the live link on, painting the source face updates the mirrored layers in place: the same objects, holding the flipped pixels */
    { const P = S.addLayer('Ayna', null); await viaDialog(S.cmd('mirrorSide')); const R0 = [...md.faces.R.layers], li = md.faces.L.layers.indexOf(P);
      S.opts.brush.brushId = 'hard'; S.opts.brush.size = px(40); S.opts.brush.opacity = 100; S.opts.brush.sym = 'none'; S.opts.brush.partLock = false; S.fg = '#ff2bd6'; let last = null;
      for (let k = 0; k < 3; k++) { const y = Math.round(H * (0.3 + 0.15 * k)), pts = Array.from({ length: 12 }, (_, i) => [Math.round(W * 0.15 + i * px(40)), y]); await stroke('brush', pts); last = pts[pts.length - 1]; }
      /* the live mirror follows after a short debounce: wait for the last stroke on the mirrored layer */
      await wait(300); await waitFor(() => { const n = md.faces.R.layers[li]; return n && readPixels(n.canvas, Math.round(W - last[0]), last[1], 1, 1)[3] > 0; }, 5000 * SLOW, 50);
      const RN = md.faces.R.layers; check(!!md.mirrorLink && md.mirrorLink.to === 'R' && RN.length === R0.length && RN.every((l, i) => l === R0[i]), 'canlı ayna yerinde güncellendi: sağ yüzde aynı katman nesneleri');
      const a = pix(P.canvas), b = pix(RN[li].canvas); let ok = a.length === W * H * 4 && b.length === a.length && a[(last[1] * W + last[0]) * 4 + 3] > 0;
      for (let y = 0; ok && y < H; y++) for (let x = 0, r = y * W * 4; x < W; x++) { const i = r + x * 4, j = r + (W - 1 - x) * 4; if (a[i] !== b[j] || a[i + 1] !== b[j + 1] || a[i + 2] !== b[j + 2] || a[i + 3] !== b[j + 3]) { ok = false; break; } }
      check(ok, 'aynalanan katman sol katmanın yatay çevrilmiş hâli'); }
    S.fg = fg0; Object.assign(S.opts.brush, bo0); if (d0) S.setDoc(d0); if (tool0) S.setTool(tool0); await wait(100); }
  // ---- memory round, wave 2: the history round trip, release discipline, a stroke after the caches are freed, and the fixes of the 0.4.0 bug hunt (group move with text, resize undo with a selection, a kept crash backup) ----
  // every group sits in its own braces and makes its own document, so one group can be switched off; the options, colour, pattern, tool and document are put back at the end
  { const d0 = S.doc, tool0 = S.tool && S.tool.id, fg0 = S.fg, pat0 = S.pattern, OK0 = ['brush', 'eraser', 'bucket', 'gradient', 'shape', 'marquee', 'wand', 'move'], o0 = Object.fromEntries(OK0.map(k => [k, { ...S.opts[k] }]));
    /* a hash of a canvas's pixels (two 32-bit lanes over the RGBA words); readPixels releases its read-back copy */
    const hashC = (c) => { const p = readPixels(c), u = new Uint32Array(p.buffer, p.byteOffset, p.length >> 2); let a = 0x811c9dc5 ^ u.length, b = 0x9e3779b9; for (let i = 0; i < u.length; i++) { const v = u[i]; a = Math.imul(a ^ v, 0x01000193); b = (Math.imul(b ^ v, 0x85ebca6b) + i) | 0; } return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36); };
    const frames2 = () => Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), wait(1000)]);
    const drag = (tool, a, b) => { S.setTool(tool); const T = S.tools[tool]; T.down(ev(...a), a); T.move(ev(...b), b); T.up(ev(...b), b); };
    /* a hard round brush without smoothing, symmetry or part lock (keys a tool does not have are not added) */
    const hard = (o, size) => { Object.assign(o, { brushId: 'hard', size, opacity: 100, flow: 100, smoothing: 0, partLock: false }); if (o.sym) o.sym = 'none'; if ('blendMode' in o) o.blendMode = 'source-over'; return o; };
    try {
      /* dalga 2: geçmiş turu. A fixed sequence on a fresh AK-47, every operation one history step; after each step the state is recorded: a hash of flattenFaceAlpha(doc, 'L', 1) and of 'R',
         the selection of each face (or 'none') and the layer / mask counts. Then every step is undone and redone one by one, and the history jumps to the start and back to the end three times,
         each compared with the recorded state. It guards the undo rewrite of the next wave, so it has to pass on today's code */
      { const keep = PERF.histSteps, keepB = PERF.histBytes; await S.newDoc('ak47'); await wait(300); await S.toggle3d(false); const hd = S.doc, W = hd.W, H = hd.H, P = (x, y) => [Math.round(W * x), Math.round(H * y)];
        /* the linked mirror is brought up to date first, as its debounce timer would; the two composites are locals of this call */
        const stateOf = () => { S.syncMirror(); const fl = flattenFaceAlpha(hd, 'L', 1), fr = flattenFaceAlpha(hd, 'R', 1); try { return ['L', 'R'].map(s => { const f = hd.faces[s]; return s + ':' + f.layers.length + '/' + f.layers.filter(l => l.mask).length + '/' + (f.sel ? hashC(f.sel) : 'none'); }).join(' ') + ' ' + hashC(fl) + ' ' + hashC(fr); } finally { release(fl, fr); } };
        let A = null, SH = null, B = null;
        const run = [
          ['yeni katman', async () => { await S.cmd('layerNew'); A = hd.layer; }],
          ['fırça', async () => { hard(S.opts.brush, px(60)); S.fg = '#d43a2f'; await stroke('brush', Array.from({ length: 16 }, (_, i) => P(0.15 + i * 0.025, 0.35))); }],
          ['silgi', async () => { hard(S.opts.eraser, px(50)); await stroke('eraser', Array.from({ length: 8 }, (_, i) => P(0.4, 0.3 + i * 0.0143))); }],
          ['boya kovası', async () => { S.fg = '#2a9df4'; S.setTool('bucket'); Object.assign(S.opts.bucket, { target: 'color', source: 'fg', opacity: 100, tol: 32, contig: true, all: false }); const p = P(0.2, 0.35); S.tools.bucket.down(ev(...p), p); }],
          ['parça dolgusu', async () => { S.setTool('bucket'); Object.assign(S.opts.bucket, { target: 'part', source: 'pattern', patScale: 100 }); S.pattern = S.patterns.find(p => p.id === 'camo') || S.pattern; const p = gunPoint(0.86, 0.32); S.tools.bucket.down(ev(...p), p); }],
          ['degrade', async () => { Object.assign(S.opts.gradient, { kind: 'linear', colors: 'rainbow', opacity: 60, reverse: false, partLock: true }); const a = gunPoint(0.3, 0.6); drag('gradient', a, [a[0] + Math.round(px(600)), a[1]]); }],
          ['filtre (negatif)', async () => { S.select(hd.face.layers.indexOf(A)); await AD.runAdjust(S, 'invert'); }],
          ['maske ekle', () => S.cmd('maskAdd')],
          ['maskeye boya', async () => { if (!S.maskEdit || !A.mask) throw new Error('FAIL: geçmiş turu: maske düzenlenmiyor'); hard(S.opts.brush, px(160)); S.fg = '#000000'; await stroke('brush', Array.from({ length: 8 }, (_, i) => P(0.2 + i * 0.02, 0.35))); }],
          ['maskeyi ters çevir', () => S.cmd('maskInvert')],
          ['maskeyi uygula', () => S.cmd('maskApply')],
          ['şekil', async () => { S.fg = '#ffd23a'; Object.assign(S.opts.shape, { kind: 'star', fill: true, stroke: false, newLayer: true }); drag('shape', P(0.5, 0.12), P(0.7, 0.42)); SH = hd.layer; }],
          ['metin katmanı', async () => { const sz = Math.round(px(120)), q = P(0.1, 0.1); S.addLayer('KONTRA', (L) => { L.text = { str: 'KONTRA', font: 'Arial', size: sz, color: '#ffffff', bold: true, italic: false, spacing: 0, align: 'left', x: q[0], y: q[1] }; const g = L.ctx; g.font = `700 ${sz}px "Arial"`; g.textBaseline = 'top'; g.fillStyle = '#ffffff'; g.fillText('KONTRA', q[0], q[1]); }, { label: 'Metin' }); }],
          ['seçim (yeni)', async () => { Object.assign(S.opts.marquee, { shape: 'rect', op: 'new', feather: 0 }); drag('marquee', P(0.45, 0.1), P(0.65, 0.5)); }],
          ['seçim (ekle)', async () => { S.opts.marquee.op = 'add'; drag('marquee', P(0.6, 0.2), P(0.8, 0.4)); }],
          ['seçim (çıkar)', async () => { S.opts.marquee.op = 'sub'; drag('marquee', P(0.5, 0.3), P(0.55, 0.35)); }],
          ['seçim (kesiştir)', async () => { S.opts.marquee.op = 'int'; drag('marquee', P(0.4, 0.05), P(0.75, 0.45)); }],
          ['serbest dönüştürme (seçim varken)', async () => { S.select(hd.face.layers.indexOf(SH)); await S.cmd('transform'); const F = S.float; if (!F) throw new Error('FAIL: geçmiş turu: serbest dönüştürme açılmadı'); F.rot = 0.2; F.sx = F.sy = 0.8; F.cx += Math.round(px(30)); S.updateFloat(); S.commitFloat('Serbest dönüştür'); }],
          ['seçimin içini sil (Delete)', async () => { S.setTool('marquee'); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' })); }],
          ['seçimi kaldır', () => S.cmd('selNone')],
          ['katmanı taşı', async () => { S.select(hd.face.layers.indexOf(A)); S.opts.move.auto = false; const a = P(0.27, 0.35); drag('move', a, [a[0] + Math.round(px(120)), a[1] + Math.round(px(40))]); }],
          ['yeni katman (2)', async () => { await S.cmd('layerNew'); B = hd.layer; }],
          ['fırça (2)', async () => { hard(S.opts.brush, px(80)); S.fg = '#3fa34d'; await stroke('brush', Array.from({ length: 10 }, (_, i) => P(0.25 + i * 0.03, 0.55))); }],
          ['yeni katman (3)', () => S.cmd('layerNew')],
          ['katmanı sil', () => S.cmd('layerDel')],
          ['aşağı birleştir', async () => { S.select(hd.face.layers.indexOf(B)); await S.cmd('layerMerge'); }],
          ['diğer yüze aynala', () => viaDialog(S.cmd('mirrorSide'))]];
        /* the whole sequence must stay in history: the step and byte budgets are lifted for this group (about 1.5 GB of layers and history in Normal mode) and the history is cleared after it */
        try { PERF.histSteps = 1000; PERF.histBytes = 64 * 1024 ** 3;
          const base = S.hist.pos, states = [stateOf()], names = [];
          for (const [name, fn] of run) { const p0 = S.hist.pos; await fn(); await wait(30); if (S.hist.pos !== p0 + 1 || S.hist.items.length !== S.hist.pos) throw new Error('FAIL: geçmiş turu: "' + name + '" tek bir geçmiş adımı olmadı (' + p0 + ' → ' + S.hist.pos + ')'); names.push(name); states.push(stateOf()); }
          const N = names.length, nd = new Set(states).size; check(N === run.length && nd > N / 2, 'geçmiş turu: ' + N + ' işlem, her biri tek geçmiş adımı (' + nd + ' farklı durum)');
          if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
          let bad = []; for (let k = N; k > 0; k--) { await S.cmd('undo'); if (stateOf() !== states[k - 1]) bad.push(names[k - 1]); }
          check(S.hist.pos === base && !bad.length, 'geçmiş turu: her adım tek tek geri alındı, önceki durum birebir' + (bad.length ? '; farklı: ' + bad.join(', ') : ''));
          bad = []; for (let k = 1; k <= N; k++) { await S.cmd('redo'); if (stateOf() !== states[k]) bad.push(names[k - 1]); }
          check(S.hist.pos === base + N && !bad.length, 'geçmiş turu: her adım tek tek yinelendi, kaydedilen durum birebir' + (bad.length ? '; farklı: ' + bad.join(', ') : ''));
          bad = []; for (let r = 1; r <= 3; r++) { S.histJump(base); if (S.hist.pos !== base || stateOf() !== states[0]) bad.push(r + '. başa dönüş'); S.histJump(base + N); if (S.hist.pos !== base + N || stateOf() !== states[N]) bad.push(r + '. sona dönüş'); }
          check(!bad.length, 'geçmiş turu: üç kez başa ve sona atlandı, iki uç birebir' + (bad.length ? '; farklı: ' + bad.join(', ') : ''));
        } finally { PERF.histSteps = keep; PERF.histBytes = keepB; S.hist.clear(); } }
      /* dalga 2: önbellekler bırakıldıktan sonra fırça. A hard round stroke at fixed points, undone; the shared stroke canvases (Stroke.release) and the compose scratch (releaseScratch) freed; the same stroke again gives the same layer pixels */
      { await S.newDoc('glock18'); await wait(300); const sd = S.doc, W = sd.W, H = sd.H; await S.cmd('layerNew'); await wait(30); const SL = sd.layer;
        hard(S.opts.brush, px(50)); S.fg = '#7a3cff'; const pts = Array.from({ length: 14 }, (_, i) => [Math.round(W * 0.2 + i * px(30)), Math.round(H * 0.5 + ((i % 3) - 1) * px(20))]);
        const h0 = hashC(SL.canvas); await stroke('brush', pts); const h1 = hashC(SL.canvas), a1 = readPixels(SL.canvas, pts[0][0], pts[0][1], 1, 1)[3];
        await S.cmd('undo'); await wait(30); const h2 = hashC(SL.canvas); Stroke.release(); releaseScratch(); await stroke('brush', pts); const h3 = hashC(SL.canvas);
        check(a1 > 0 && h1 !== h0 && h2 === h0 && h3 === h1, 'Stroke.release() ve releaseScratch() sonrası aynı sert fırça darbesi birebir aynı pikseller (boyadı ' + (h1 !== h0) + ', geri alındı ' + (h2 === h0) + ', ikinci darbe aynı ' + (h3 === h1) + ')'); }
      /* dalga 2: bırakma disiplini. A bucket fill, a gradient, a shape drawn into the layer and a magic-wand selection, each committed. After two frames, with the stroke and compose scratch freed
         (Stroke.release, releaseScratch) before both counts, the live ledger canvases outside history ('hist') and the view caches ('view') grow by at most one: the new selection */
      { await S.newDoc('glock18'); await wait(300); await S.toggle3d(false); const rd = S.doc, W = rd.W, H = rd.H, f = rd.face; await S.cmd('layerNew'); await wait(30); const nL = f.layers.length;
        const alive = () => { const t = memLedger().tags; let n = 0; for (const k of Object.keys(t)) if (k !== 'hist' && k !== 'view') n += t[k].count; return n; };
        await frames2(); Stroke.release(); releaseScratch(); const c0 = alive(), h0 = S.hist.pos, had = !!f.sel, lz = f.layer.empty ? 1 : 0;   /* a new layer has no canvas until the bucket paints it (memory plan step 9) */
        S.fg = '#3fa34d'; S.setTool('bucket'); Object.assign(S.opts.bucket, { target: 'part', source: 'fg', opacity: 100 }); const bp = gunPoint(0.5, 0.5); S.tools.bucket.down(ev(...bp), bp);
        Object.assign(S.opts.gradient, { kind: 'linear', colors: 'sunset', opacity: 100, reverse: false, partLock: false }); drag('gradient', [Math.round(W * 0.1), Math.round(H * 0.5)], [Math.round(W * 0.9), Math.round(H * 0.5)]);
        S.fg = '#ff2bd6'; Object.assign(S.opts.shape, { kind: 'ellipse', fill: true, stroke: false, newLayer: false }); drag('shape', [Math.round(W * 0.6), Math.round(H * 0.2)], [Math.round(W * 0.8), Math.round(H * 0.5)]);
        Object.assign(S.opts.wand, { mode: 'color', op: 'new', all: false, contig: true, tol: 32 }); S.setTool('wand'); const wp = [Math.round(W * 0.7), Math.round(H * 0.35)]; S.tools.wand.down(ev(...wp), wp);
        await frames2(); Stroke.release(); releaseScratch(); const c1 = alive();
        check(!had && S.hist.pos === h0 + 4 && !!f.sel && f.layers.length === nL && c1 <= c0 + 1 + lz, 'bırakma disiplini: kova, degrade, katmana şekil ve değnek seçimi (4 adım) sonrası geçmiş ve görünüm dışındaki canlı tuval sayısı ' + c0 + ' → ' + c1 + ' (beklenen en çok ' + (c0 + 1 + lz) + ': yeni seçim' + (lz ? ' ve boş katmanın ilk tuvali' : '') + '; yeni katman yok)'); }
      /* dalga 2: grup taşınınca metin konumu (0.4.0 hata avı, bulgu 7). A text layer inside a group is moved with the Move tool: its text.x / text.y and path follow; undo and redo put them back */
      { await S.newDoc('glock18'); await wait(300); const gd = S.doc, W = gd.W, H = gd.H, sz = Math.round(px(120)), x0 = Math.round(W * 0.3), y0 = Math.round(H * 0.3), path0 = [[x0, y0 + Math.round(px(160))], [x0 + Math.round(px(500)), y0 + Math.round(px(100))]];
        const TL = S.addLayer('Grup yazısı', (L) => { L.text = { str: 'KONTRA', font: 'Arial', size: sz, color: '#ffffff', bold: true, italic: false, spacing: 0, align: 'left', x: x0, y: y0, path: path0.map(p => [...p]) }; const g = L.ctx; g.font = `700 ${sz}px "Arial"`; g.textBaseline = 'top'; g.fillStyle = '#ffffff'; g.fillText('KONTRA', x0, y0); }, { label: 'Metin' });
        await S.cmd('layerGroup'); await wait(30); const G = gd.layer; check(isGroup(G) && TL.parent === G.id, 'metin katmanı bir gruba alındı');
        const DX = Math.round(px(120)), DY = Math.round(px(60)), at = (t, dx, dy) => !!t && t.x === x0 + dx && t.y === y0 + dy && !!t.path && t.path.length === 2 && t.path.every((p, i) => p[0] === path0[i][0] + dx && p[1] === path0[i][1] + dy);
        S.opts.move.auto = false; const m0 = [Math.round(W * 0.5), Math.round(H * 0.5)], hp = S.hist.pos; drag('move', m0, [m0[0] + DX, m0[1] + DY]);
        check(S.hist.pos === hp + 1 && at(TL.text, DX, DY), 'grup taşınınca içindeki metnin konumu ve yolu da kaydı (' + (TL.text && TL.text.x) + ', ' + (TL.text && TL.text.y) + '; beklenen ' + (x0 + DX) + ', ' + (y0 + DY) + ')');
        await S.cmd('undo'); await wait(30); check(at(TL.text, 0, 0), 'grup taşıma geri alınınca metin konumu geri döndü'); await S.cmd('redo'); await wait(30); check(at(TL.text, DX, DY), 'grup taşıma yinelenince metin konumu yeniden kaydı'); }
      /* dalga 2: boyutlandırma geri alınınca seçim (bulgu 9). In a plain image with a selection, Image Size and then Canvas Size are each undone: the selection is back, pixel for pixel */
      { S.createImageDoc({ name: 'Seçim testi', W: 800, H: 600, bgColor: '#ffffff' }); await wait(300); const f = S.doc.face; Object.assign(S.opts.marquee, { shape: 'rect', op: 'new', feather: 0 }); drag('marquee', [100, 100], [300, 250]); check(!!f.sel, 'boş resimde seçim yapıldı'); const s0 = hashC(f.sel);
        const setW = (w) => () => { const i = document.querySelectorAll('.modal .row input')[0]; i.value = w; i.dispatchEvent(new Event('input')); };
        await viaDialog(S.cmd('imageSize'), setW(400)); check(S.doc.W === 400 && S.doc.H === 300, 'seçim varken görüntü boyutu değişti'); await S.cmd('undo'); await wait(50);
        check(S.doc.W === 800 && S.doc.face === f && !!f.sel && f.sel.width === 800 && hashC(f.sel) === s0, 'görüntü boyutu geri alınınca seçim birebir geri geldi');
        await viaDialog(S.cmd('canvasSize'), setW(1000)); check(S.doc.W === 1000 && S.doc.H === 600, 'seçim varken tuval boyutu değişti'); await S.cmd('undo'); await wait(50);
        check(S.doc.W === 800 && !!f.sel && f.sel.width === 800 && hashC(f.sel) === s0, 'tuval boyutu geri alınınca seçim birebir geri geldi'); }
      /* dalga 2: reddedilen kurtarma yedeği (bulgu 2). The recovery question is answered "Sil", the "delete the backup?" question no; then what a normal close runs (requestClose clears the autosave
         unless S.recoveryPending; it skips that only in the self test) runs here. The backup must survive: a new "_yedek_" copy in Son projeler with the same bytes, or S.autosaveHold with the autosave file unchanged */
      { const up = await api.user.path(), af = up + '\\autosave\\son_calisma.kskin', rec0 = [...(S.recent || [])]; let keepP = null;
        const sameB = (x, y) => { const a = new Uint8Array(x), b = new Uint8Array(y); if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
        try { S.createImageDoc({ name: 'Kurtarma testi', W: 640, H: 480, bgColor: '#ffffff' }); await wait(200); S.addLayer('Yedek', (L) => { L.ctx.fillStyle = '#ff4fa3'; L.ctx.fillRect(40, 40, 200, 120); });
          await S.autosaveNow(); check(await api.fs.exists(af), 'kurtarma denemesi için otomatik yedek yazıldı'); const raw0 = await api.fs.read(af);
          S.doc.dirty = false; await S.showHome(); let done = false; const rp = S.offerRecovery(); Promise.resolve(rp).then(() => { done = true; }, () => { done = true; });
          const b1 = await waitFor(() => document.querySelector('.modal .mf .btn:not(.accent)'), 5000 * SLOW); check(!!b1, 'kurtarma sorusu çıktı'); b1.click();
          /* the second question (delete the backup for good?) is answered no; a version that asks nothing more is accepted too */
          const b2 = await waitFor(() => done || document.querySelector('.modal .mf .btn:not(.accent)'), 5000 * SLOW); if (b2 && b2 !== true) b2.click(); await rp; await wait(100);
          if (!S.recoveryPending) await S.clearAutosave();
          keepP = (S.recent || []).find(p => /_yedek_/.test(p) && !rec0.includes(p)) || null;
          const copyOk = !!keepP && await api.fs.exists(keepP) && sameB(await api.fs.read(keepP), raw0), holdOk = !copyOk && S.autosaveHold === true && await api.fs.exists(af) && sameB(await api.fs.read(af), raw0);
          check(copyOk || holdOk, 'silinmesi reddedilen kurtarma yedeği normal kapanıştan sonra duruyor (' + (copyOk ? '_yedek_ kopyası' : holdOk ? 'autosaveHold, yedek yerinde' : 'yedek yok') + ')');
        } finally { if (keepP) await api.fs.del(keepP); S.recent = rec0; S.autosaveHold = false; S.recoveryPending = false; try { await S.clearAutosave(); } catch (e) { log('yedek temizlenemedi: ' + (e && e.message || e)); } } }
    } finally { for (const k of OK0) Object.assign(S.opts[k], o0[k]); S.fg = fg0; S.pattern = pat0; }
    if (d0) S.setDoc(d0); if (tool0) S.setTool(tool0); await wait(100); }
  // ---- memory round, wave 3: lean templates (a part index instead of the colour map), one copy per history step with honest bytes, idle release ----
  { const d0 = S.doc, tool0 = S.tool && S.tool.id, fg0 = S.fg, OK0 = ['brush', 'bucket'], o0 = Object.fromEntries(OK0.map(k => [k, { ...S.opts[k] }])), keep = PERF.histSteps, keepB = PERF.histBytes;
    const hashC = (c) => { const p = readPixels(c), u = new Uint32Array(p.buffer, p.byteOffset, p.length >> 2); let a = 0x811c9dc5 ^ u.length, b = 0x9e3779b9; for (let i = 0; i < u.length; i++) { const v = u[i]; a = Math.imul(a ^ v, 0x01000193); b = (Math.imul(b ^ v, 0x85ebca6b) + i) | 0; } return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36); };
    /* the ledger bytes of one tag (0 when the tag has no live canvas) */
    const tagB = (k) => { const t = memLedger().tags[k]; return t ? t.bytes : 0; };
    /* a full garbage collection when the self test exposes gc (a dead but unreleased canvas leaves the ledger only when collected); call it before any ledger read of the same task */
    const gcNow = () => { try { if (typeof globalThis.gc === 'function') globalThis.gc(); } catch (e) { /* not exposed */ } };
    const hard = (o, size) => { Object.assign(o, { brushId: 'hard', size, opacity: 100, flow: 100, smoothing: 0, partLock: false }); if (o.sym) o.sym = 'none'; if ('blendMode' in o) o.blendMode = 'source-over'; return o; };
    try {
      /* dalga 3: şablonlar. The AK-47 template has the part index t.part, the palette t.pal, the part boxes t.pbb and the silhouette box t.bbox, and no more t.idData or t.outside;
         the non-zero entries of t.part are the sum of the part pixel counts; a part mask at 10 points on the weapon covers exactly the pixels whose t.part is the part under the point */
      { await S.newDoc('ak47'); await wait(300); await S.toggle3d(false); const td = S.doc, W = td.W, H = td.H;
        const shape = ['L', 'R'].map(s => { const t = td.tpl[s], miss = ['part', 'pal', 'pbb', 'bbox'].filter(k => !t[k]), old = ['idData', 'outside'].filter(k => k in t); return s + ':' + (miss.length ? ' eksik ' + miss.join(',') : '') + (old.length ? ' eski ' + old.join(',') : '') + (!miss.length && t.part.length !== W * H ? ' part boyu ' + t.part.length : ''); }).filter(v => v.length > 2);
        check(!shape.length, 'dalga 3 şablon: part, pal, pbb, bbox var; idData ve outside yok' + (shape.length ? ' (' + shape.join('; ') + ')' : ''));
        const cnt = ['L', 'R'].map(s => { const t = td.tpl[s], b = t.bbox; let nz = 0, sn = 0, inBox = true; for (let i = 0; i < t.part.length; i++) if (t.part[i] !== 0) nz++;
          for (let k = 1; k < t.pbb.length; k++) { const q = t.pbb[k]; if (!q) continue; sn += q.n; if (q.n && (q.x < b.x || q.y < b.y || q.x + q.w > b.x + b.w || q.y + q.h > b.y + b.h)) inBox = false; }
          return { s, nz, sn, ok: nz > 0 && nz === sn && inBox && t.pal[0] === 0 }; });
        check(cnt.every(c => c.ok), 'dalga 3 şablon: t.part dolu piksel sayısı parça sayımlarının toplamı, parça kutuları silüet kutusunda (' + cnt.map(c => c.s + ' ' + c.nz + ' / ' + c.sn).join(', ') + ')');
        const t = td.tpl[td.side], bad = [];
        for (const [fx, fy] of [[0.1, 0.45], [0.2, 0.4], [0.3, 0.5], [0.42, 0.75], [0.5, 0.5], [0.6, 0.45], [0.7, 0.4], [0.8, 0.35], [0.86, 0.32], [0.95, 0.5]]) {
          const [x, y] = gunPoint(fx, fy).map(Math.round), k = t.part[y * W + x]; if (!k) { bad.push(fx + ',' + fy + ': silah yok'); continue; }
          const m = partMask(t, W, H, x, y); if (!m || m.width !== W || m.height !== H) { bad.push(fx + ',' + fy + ': maske yok'); release(m); continue; }
          /* m is a local of this check (partMask returns a new canvas to its caller) */
          const p = readPixels(m); release(m); let diff = 0, n = 0; for (let i = 0, j = 3; i < t.part.length; i++, j += 4) { const a = p[j] > 127, b = t.part[i] === k; if (a) n++; if (a !== b) diff++; }
          if (diff || n !== (t.pbb[k] || {}).n) bad.push(fx + ',' + fy + ': parça ' + k + ' fark ' + diff + ', ' + n + ' px'); }
        check(!bad.length, 'dalga 3 şablon: 10 noktada parça maskesi t.part ile birebir' + (bad.length ? '; ' + bad.join('; ') : '')); }
      /* dalga 3: geçmiş belleği. Three hard strokes and a bucket fill on an empty layer of a fresh AK-47 (each step at least 0.5 Mpx, so the ledger registers its copy): the growth of the ledger's
         'hist' bytes equals the sum of item.bytes within 1%; clearing the history gives them back. Then, with PERF.histBytes at two and a half whole-layer steps, three fills keep only the
         last two (the oldest is dropped and its copy released) and undo / redo still give the exact pixels of the remaining steps */
      { await S.newDoc('ak47'); await wait(300); await S.toggle3d(false); const hd = S.doc, W = hd.W, H = hd.H, P = (x, y) => [Math.round(W * x), Math.round(H * y)];
        await S.cmd('layerNew'); await wait(30); const HL = hd.layer; PERF.histSteps = 1000; PERF.histBytes = 64 * 1024 ** 3; S.hist.clear(); gcNow(); await wait(30); const b0 = tagB('hist');
        const fill = (c) => { S.fg = c; S.setTool('bucket'); Object.assign(S.opts.bucket, { target: 'color', source: 'fg', opacity: 100, tol: 32, contig: true, all: false }); const p = P(0.05, 0.95); S.tools.bucket.down(ev(...p), p); };
        hard(S.opts.brush, px(80)); for (const [k, c] of ['#d43a2f', '#3fa34d', '#ffd23a'].entries()) { S.fg = c; await stroke('brush', Array.from({ length: 12 }, (_, i) => P(0.1 + i * 0.07, 0.15 + i * 0.06 + k * 0.02))); }
        fill('#2a9df4'); await wait(30); gcNow();
        const items = [...S.hist.items], big = items.filter(it => (it.bytes || 0) >= 2000000), want = big.reduce((a, it) => a + it.bytes, 0), got = tagB('hist') - b0;
        check(items.length === 4 && big.length === 4 && Math.abs(got - want) <= want * 0.01, 'dalga 3 geçmiş: defterdeki hist baytları adımların item.bytes toplamına eşit (%1 pay; ' + (got / 1048576).toFixed(1) + ' / ' + (want / 1048576).toFixed(1) + ' MB, ' + items.length + ' adım, ' + big.length + ' büyük, başlangıç ' + (b0 / 1048576).toFixed(1) + ' MB)');
        S.hist.clear(); const g0 = tagB('hist') - b0; check(g0 <= want * 0.01, 'dalga 3 geçmiş: geçmiş temizlenince kopyalar bırakıldı (' + (g0 / 1048576).toFixed(1) + ' MB kaldı)');
        const U = W * H * 4; PERF.histBytes = Math.round(U * 2.5); const st = [hashC(HL.canvas)]; for (const c of ['#ff0000', '#00ff00', '#0000ff']) { fill(c); await wait(30); st.push(hashC(HL.canvas)); }
        const g1 = tagB('hist') - b0;
        check(new Set(st).size === 4 && S.hist.items.length === 2 && S.hist.pos === 2 && S.hist.items.every(it => it.bytes === U) && Math.abs(g1 - 2 * U) <= U * 0.02, 'dalga 3 geçmiş: küçük bütçede üç dolgudan en eskisi kırpıldı, kopyası bırakıldı (' + S.hist.items.length + ' adım, ' + (g1 / 1048576).toFixed(1) + ' MB)');
        const u1 = S.hist.undo() && hashC(HL.canvas) === st[2], u2 = S.hist.undo() && hashC(HL.canvas) === st[1], u3 = !S.hist.undo() && hashC(HL.canvas) === st[1];
        const r1 = S.hist.redo() && hashC(HL.canvas) === st[2], r2 = S.hist.redo() && hashC(HL.canvas) === st[3];
        check(u1 && u2 && u3 && r1 && r2, 'dalga 3 geçmiş: kırpılan geçmişte kalan adımlar birebir geri alındı ve yinelendi (' + [u1, u2, u3, r1, r2].map(v => v ? 1 : 0).join('') + ')'); }
      /* dalga 3: boşta bırakma. After Stroke.release() and releaseScratch() the ledger has no 'scratch' and no 'tmp' bitmap (polled for a few seconds, so a temporary that is only
         waiting for garbage collection does not count), and a stroke still paints */
      { const sd = S.doc, W = sd.W, H = sd.H, f = sd.face; PERF.histBytes = 64 * 1024 ** 3; await S.cmd('layerNew'); await wait(30); const SL = sd.layer; S.view.redraw(); await Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), wait(1000)]);
        Stroke.release(); releaseScratch();
        const zero = await waitFor(() => { gcNow(); return !tagB('scratch') && !tagB('tmp'); }, 5000, 250), tg = memLedger().tags, sc = tg.scratch || { count: 0, bytes: 0 }, tm = tg.tmp || { count: 0, bytes: 0 };
        check(!!zero, 'dalga 3 boşta bırakma: Stroke.release() ve releaseScratch() sonrası defterde scratch ve tmp yok (scratch ' + sc.count + ' / ' + (sc.bytes / 1048576).toFixed(1) + ' MB, tmp ' + tm.count + ' / ' + (tm.bytes / 1048576).toFixed(1) + ' MB)');
        hard(S.opts.brush, px(50)); S.fg = '#7a3cff'; const pts = Array.from({ length: 10 }, (_, i) => [Math.round(W * 0.2 + i * px(40)), Math.round(H * 0.5)]), h0 = hashC(SL.canvas), hp = S.hist.pos; await stroke('brush', pts);
        check(!f.sel && S.hist.pos === hp + 1 && hashC(SL.canvas) !== h0 && readPixels(SL.canvas, pts[4][0], pts[4][1], 1, 1)[3] > 200, 'dalga 3 boşta bırakma: bıraktıktan sonra fırça yine boyuyor'); }
    } finally { PERF.histSteps = keep; PERF.histBytes = keepB; S.hist.clear(); for (const k of OK0) Object.assign(S.opts[k], o0[k]); S.fg = fg0; }
    if (d0) S.setDoc(d0); if (tool0) S.setTool(tool0); await wait(100); }
  /* desenle boyama: the brush with "Kaynak: Desen" paints the pattern's own colours, "Desen + renk" the pattern times the brush colour */
  { const pd = S.doc, pf = pd.face, src0 = S.opts.brush.source, ps0 = S.opts.brush.patScale, pat0 = S.pattern, fg0 = S.fg, tool0 = S.tool && S.tool.id;
    const tile = canvas(16, 16), tg = tile.getContext('2d'); tg.fillStyle = '#20c040'; tg.fillRect(0, 0, 16, 16);
    try { S.pattern = { id: 'test', name: 'test', tile }; S.opts.brush.patScale = 100; S.opts.brush.brushId = 'hard'; S.opts.brush.size = px(60); S.fg = '#ff0000';
      const y = Math.round(pd.H * 0.5), pts = Array.from({ length: 8 }, (_, i) => [Math.round(pd.W * 0.3 + i * px(20)), y]), at = pts[4];
      S.cmd('layerNew'); await wait(50); S.opts.brush.source = 'pattern'; await stroke('brush', pts); const a = readPixels(pf.layer.canvas, at[0], at[1], 1, 1);
      S.cmd('layerNew'); await wait(50); S.opts.brush.source = 'tint'; S.fg = '#8080ff'; await stroke('brush', pts); const b = readPixels(pf.layer.canvas, at[0], at[1], 1, 1);
      check(a[3] > 200 && a[1] > 150 && a[0] < 80 && a[2] < 110, 'fırça desenle boyar, desenin rengiyle (' + [...a].join(',') + ')');
      check(b[3] > 200 && b[1] < a[1] && b[2] > 25 && b[0] < 40, 'fırça "Desen + renk" ile deseni fırça rengiyle boyar (' + [...b].join(',') + ')');
      for (let i = 0; i < 4; i++) { S.cmd('undo'); await wait(30); }
    } finally { S.opts.brush.source = src0; S.opts.brush.patScale = ps0; S.pattern = pat0; S.fg = fg0; release(tile); if (tool0) S.setTool(tool0); } }
  /* fırça / desen gizleme: the hide button on an item takes it out of the panel, "show hidden" brings it back faded, and showing it again restores it */
  { const tabBtn = document.querySelector('#pBrushes .ph button[data-t="brush"]'), cur0 = S.opts.brush.brushId, tool0 = S.tool && S.tool.id; S.setTool('brush'); tabBtn.click(); await wait(50);
    const items = () => [...document.querySelectorAll('#pBrushes .bgrid .bitem')], n0 = items().length, victim = items().find(it => !it.classList.contains('on'));
    victim.querySelector('.hd').click(); await wait(50); const n1 = items().length, hid1 = S.hidden.brushes.length;
    const tog = [...document.querySelectorAll('#pBrushes .bactions button')].pop(); tog.click(); await wait(50); const n2 = items().length, faded = document.querySelectorAll('#pBrushes .bgrid .bitem.hid').length;
    document.querySelector('#pBrushes .bgrid .bitem.hid .hd').click(); await wait(50); const hid2 = S.hidden.brushes.length; S.showHidden = false; tabBtn.click(); await wait(50);
    check(n1 === n0 - 1 && hid1 === 1 && n2 === n0 && faded === 1 && hid2 === 0 && items().length === n0 && S.opts.brush.brushId === cur0, `fırça gizle / göster (${n0} → ${n1} → ${n2}, soluk ${faded})`);
    if (tool0) S.setTool(tool0); }
  try { log('bellek (MB): ' + JSON.stringify(await api.sys.mem())); } catch (e) { log('bellek ölçülemedi: ' + (e && e.message || e)); }
  clearTimeout(watchdog); log('ALL PASSED'); await api.test.done(0);
}
