// Check of the 3D light panel, the custom 3D background, the brush material and the soft seam (--selftest=studiotest).
//   [studio] CASE <name> ok|FAIL ...     [studio] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
import { flattenFace, materialMap, seamOn, topPage } from './doc.js';
import { atlasLayout } from './roblox.js';
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[studio]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const OUT = (await api.user.path()) + '\\studiotest\\'; const res = [];
  const kase = async (name, fn) => { try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const px = (c, x, y) => { const t = document.createElement('canvas'); t.width = 1; t.height = 1; const g = t.getContext('2d'); g.drawImage(c, Math.round(x), Math.round(y), 1, 1, 0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
  const shot = async (name) => { const P = S.p3(); P.need = true; await wait(500); const url = P.capture(), bin = atob(url.split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); await api.fs.write(OUT + name + '.png', u8); return url; };
  const urlPx = async (url, fx, fy) => { const im = new Image(); await new Promise((r, j) => { im.onload = r; im.onerror = j; im.src = url; }); return px(im, im.width * fx, im.height * fy); };
  try {
    await S.newDoc('ak47'); await wait(500); const d = S.doc;
    await S.toggle3d(true); await wait(2500); const P = S.p3(); must(P, 'no 3D preview');
    await kase('light_panel', async () => {
      const before = P.key.position.clone(); document.querySelector('#p3lightBtn').click(); await wait(100); must(!document.querySelector('#p3light').hidden, 'panel did not open');
      const set = (id, v) => { const el = document.querySelector('#' + id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('p3az', 210); set('p3el', 20); set('p3exp', 150); set('p3key', 300); set('p3keyCol', '#ff8800');
      must(P.key.position.distanceTo(before) > 10, 'key light did not move'); must(Math.abs(P.renderer.toneMappingExposure - 1.5) < 1e-6, 'exposure ' + P.renderer.toneMappingExposure);
      must(Math.abs(P.key.intensity - 3) < 1e-6, 'intensity ' + P.key.intensity); must(document.querySelector('#p3env').value === 'custom', 'preset not custom');
      await shot('light_custom'); set('p3env', 'dark'); must(Math.abs(P.scene.environmentIntensity - 0.35) < 1e-6, 'dark preset env ' + P.scene.environmentIntensity);
      document.querySelector('#p3lightReset').click(); must(Math.abs(P.renderer.toneMappingExposure - 1) < 1e-6, 'reset exposure');
      document.querySelector('#p3lightBtn').click(); return 'key light, exposure, colour, preset and reset follow the panel'; });
    await kase('background_image', async () => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#00ff00'; g.fillRect(0, 0, 64, 32);
      const blob = await new Promise(r => c.toBlob(r, 'image/png')), p = OUT + 'bg.png'; await api.fs.write(p, new Uint8Array(await blob.arrayBuffer()));
      S.ui.p3bg = p; await S.p3light.loadBg(); must(P.bgTex, 'no background texture'); const a = await urlPx(await shot('bg_image'), 0.02, 0.03); must(a[1] > 200 && a[0] < 60 && a[2] < 60, 'corner not green ' + a);
      const still = await P.renderStill(320, 180, 'scene'), im = await createImageBitmap(new Blob([still], { type: 'image/png' })), sp = px(im, 3, 3); must(sp[1] > 200 && sp[0] < 60, 'render "scene" lost the picture ' + sp);
      document.querySelector('#p3bgClear').click(); must(!P.bgTex, 'picture not removed'); const b = await urlPx(await shot('bg_cleared'), 0.02, 0.03); must(b[1] < 120, 'corner still green ' + b);
      return 'the picture fills the background (cover), renders with "Önizlemedeki gibi" and goes away again'; });
    await kase('brush_material', async () => {
      S.setTool('brush'); const o = S.opts.brush, keep = { mat: o.mat, size: o.size, sym: o.sym, partLock: o.partLock }; Object.assign(o, { mat: 'chrome', size: 60, sym: 'none', partLock: false });
      const f = d.face, n0 = f.layers.length, ev = (x, y) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.5, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [] }; };
      const stroke = (x0, y0, x1, y1) => { S.tool.down(ev(x0, y0), [x0, y0]); for (let k = 1; k <= 8; k++) { const x = x0 + (x1 - x0) * k / 8, y = y0 + (y1 - y0) * k / 8; S.tool.move(ev(x, y), [x, y]); } S.tool.up(ev(x1, y1), [x1, y1]); };
      const x = d.W * 0.45, y = d.H * 0.35; stroke(x, y, x + 200, y);
      const L = f.layer; must(L.matBrush === 'chrome', 'active layer is not the chrome layer'); must(L.material && L.material.metal === 1, 'material ' + JSON.stringify(L.material)); must(f.layers.length === n0 + 1, 'layers ' + n0 + ' -> ' + f.layers.length);
      must(px(L.canvas, x + 100, y)[3] > 200, 'no paint on the chrome layer');
      f.active = 0; stroke(x, y + 120, x + 200, y + 120); must(f.layers.filter(l => l.matBrush === 'chrome').length === 1, 'a second chrome layer was made'); must(f.layer === L, 'second stroke not on the chrome layer');
      const m = materialMap(d, d.side, 1, 'mtl', null, false), q = px(m, x + 100, y); must(q[0] > 240 && q[1] < 40, 'mtl map there ' + q);
      Object.assign(o, keep); return 'strokes go to one chrome layer (metal 1), made on first use; the mtl map shows chrome under the stroke'; });
    await kase('soft_seam', async () => {
      must(d.seamLines && d.seamLines.length > 50, 'seam lines ' + (d.seamLines && d.seamLines.length)); must(seamOn(d), 'seam not on by default');
      for (const [s, col] of [['L', '#d01010'], ['R', '#1030d0']]) { const ff = d.faces[s], Lt = ff.layers[ff.layers.length - 1], g = Lt.ctx; g.fillStyle = col; g.fillRect(0, 0, d.W, d.H); Lt.touch(); S.faceRev[s]++; }
      const mask = d.tpl.L.mask, inSil = (x, y) => px(mask, x, y)[3] > 127;
      /* the side pages never change: the composite is the same with the seam on and off */
      const cL = flattenFace(d, 'L'), cR = flattenFace(d, 'R'); d.seam = { on: false, w: 16 }; const cL0 = flattenFace(d, 'L'); d.seam = { on: true, w: 16 };
      const A = cL.getContext('2d').getImageData(0, 0, d.W, d.H).data, B = cL0.getContext('2d').getImageData(0, 0, d.W, d.H).data; let diff = 0; for (let i = 0; i < A.length; i += 4 * 13) if (A[i] !== B[i] || A[i + 2] !== B[i + 2]) diff++; must(diff === 0, diff + ' side pixels changed');
      /* top pages: on the centre lines both pages agree; at the silhouette's edge each keeps its own colour */
      const tL = topPage(d, 'L', cL, cR), tR = topPage(d, 'R', cR, cL);
      const lines = d.seamLines.filter(([u0, v0, u1, v1]) => Math.hypot((u1 - u0) * d.W, (v1 - v0) * d.H) > 4).filter(([u0, v0, u1, v1]) => inSil((u0 + u1) / 2 * d.W, (v0 + v1) / 2 * d.H)).slice(0, 300);
      must(lines.length > 20, 'usable seam lines ' + lines.length); let dc = 0; for (const [u0, v0, u1, v1] of lines) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2, a = px(tL, u * d.W, v * d.H), b = px(tR, (1 - u) * d.W, v * d.H); dc += Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]); } dc /= lines.length;
      must(dc < 40, 'top pages differ on the centre line ' + dc.toFixed(1));
      const x = Math.round(d.W * 0.5); let ty = 0; while (ty < d.H && !inSil(x, ty)) ty++; const e = px(tL, x, ty + 2); must(e[0] > 170 && e[2] < 90, 'edge of the top page is not its own colour ' + e);
      /* Roblox: the atlas carries the top pages and the folded faces point into them */
      const rob = await S.exportRoblox(OUT + 'rbx', 4), lay = atlasLayout(d, 1024); must(lay.tops && lay.reg.LT.y > lay.reg.R.y, 'no top region');
      const txt = new TextDecoder().decode(await api.fs.read(OUT + 'rbx\\' + d.meta.id + '_roblox.obj')), vs = txt.split('\n').filter(l => l.startsWith('vt ')).map(l => 1 - +l.split(' ')[2]), inTop = vs.filter(v => v * lay.H > lay.reg.LT.y - 1).length;
      must(inTop > 100, 'UVs in the top region ' + inTop);
      /* Blender: UST materials and the top-page maps */
      await S.exportTo(OUT + 'bl'); const obj = new TextDecoder().decode(await api.fs.read(OUT + 'bl\\weapon_' + d.meta.id + '.obj')); must(obj.includes('usemtl UST_SOL') && obj.includes('usemtl UST_SAG'), 'no UST materials'); must(await api.fs.exists(OUT + 'bl\\skin_ust_SOL.png') && await api.fs.exists(OUT + 'bl\\mtl_ust_SAG.png'), 'no top-page maps');
      S.toggle3d(true); await wait(1200); must(P.U.kSeam.value === 1, 'shader blend off');
      const top = async (name) => { const b = P.box, r = b.max.z - b.min.z, c = [(b.min.x + b.max.x) / 2, b.max.y - (b.max.y - b.min.y) * 0.3, b.min.z + r * 0.5]; P.camera.position.set(c[0] + r * 0.03, c[1] + r * 0.5, c[2]); P.controls.target.set(...c); P.controls.update(); await shot(name); };
      d.seam = { on: false, w: 16 }; S.faceRev.L++; await S.toggle3d(true); await wait(1000); await top('seam_top_off'); d.seam = { on: true, w: 16 }; S.faceRev.L++; await S.toggle3d(true); await wait(1000); await top('seam_top_on');
      return `side pages unchanged; top pages agree on ${lines.length} centre points (diff ${dc.toFixed(1)}); ${inTop} Roblox UVs in the top region; Blender UST materials and maps written`; });
    await kase('seam_save_load', async () => {
      d.seam = { on: false, w: 16 }; const p = OUT + 'seam.kskin'; await S.saveTo(p); await S.openProject(p); await wait(800); const d2 = S.doc;
      must(d2.seam && d2.seam.on === false, 'seam after load ' + JSON.stringify(d2.seam)); must(d2.seamLines && d2.seamLines.length > 50, 'seam lines after load');
      return 'the seam setting is saved with the project'; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
