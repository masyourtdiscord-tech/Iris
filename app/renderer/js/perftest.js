// Performance test (--selftest=perftest, driven by tools/perf-run.mjs): measures ONE configuration (mode, GPU) on the
// AK-47 template and prints exactly one line "[perf] RESULT {json}", then always ends the app with api.test.done(0).
// Every fps figure is bounded by time as well as by a frame count, so a software-rendered run still finishes.
// The texts here are for developers (log and JSON), never shown in the interface.
import { PERF, gpuName } from './perf.js';

const FPS_MS = 4000, GLOBAL_MS = 235000;

export async function run(S) {
  const api = window.api, t00 = performance.now(), lc0 = PERF.lightCache;
  const log = (...a) => api.log('[perf]', ...a);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const now = () => performance.now();
  const ms = (t) => Math.round((now() - t) * 10) / 10;
  const msg = (e) => String(e && (e.stack || e.message) || e).split('\n').slice(0, 3).map(s => s.trim()).join(' | ');
  // the next painted frame: the view draws in its own requestAnimationFrame loop, whose callback was registered before
  // ours, so when ours runs the view has drawn; a timer backs it up when frames stall
  const nextFrame = () => new Promise(r => { let done = false, tm = 0; const fin = () => { if (!done) { done = true; clearTimeout(tm); r(); } }; requestAnimationFrame(fin); tm = setTimeout(fin, 3000); });
  const timeout = (p, t, what) => { let tm = 0; return Promise.race([Promise.resolve(p).finally(() => clearTimeout(tm)), new Promise((_, rej) => { tm = setTimeout(() => rej(new Error(what + ' timed out after ' + Math.round(t / 1000) + ' s')), t); })]); };
  const ev = (x, y, extra = {}) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.5, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [], ...extra }; };
  const gunPoint = (fx, fy) => { const d = S.doc, t = d.tpl[d.side]; for (let r = 0; r < 400; r += 4) for (let a = 0; a < 6.28; a += 0.5) { const x = Math.round(d.W * fx + Math.cos(a) * r), y = Math.round(d.H * fy + Math.sin(a) * r); if (x < 0 || y < 0 || x >= d.W || y >= d.H) continue; if (t.idData[y * d.W + x] >>> 24) return [x, y]; } return [Math.round(d.W * fx), Math.round(d.H * fy)]; };
  const stroke = async (tool, pts) => { S.setTool(tool); const T = S.tools[tool]; T.down(ev(...pts[0]), pts[0]); for (const p of pts.slice(1)) { T.move(ev(...p), p); await wait(5); } T.up(ev(...pts[pts.length - 1]), pts[pts.length - 1]); };
  // frames per second over at most n frames and at most maxMs: counts the frames actually done
  const frames = (n, perFrame, maxMs = FPS_MS) => new Promise((res, rej) => { let k = 0, done = false, guard = 0; const t0 = now();
    const end = (err) => { if (done) return; done = true; clearTimeout(guard); if (err) { rej(err); return; } const dt = (now() - t0) / 1000; res(k && dt > 0 ? Math.round(k / dt * 10) / 10 : 0); };
    const step = () => { if (done) return; try { perFrame(k); } catch (e) { end(e); return; } k++; if (k >= n || now() - t0 >= maxMs) { requestAnimationFrame(() => end()); return; } requestAnimationFrame(step); };
    guard = setTimeout(() => end(), maxMs + 6000); requestAnimationFrame(step); });
  const mem = async () => { try { await wait(300); const m = await api.sys.mem(); return m ? { total: m.total, renderer: m.renderer, gpu: m.gpu, private: m.private } : null; } catch (e) { return null; } };
  const sys = S.sys || {};
  const result = { mode: PERF.mode, res: PERF.res, nogpu: !!sys.nogpu, igpu: !!sys.igpu, gpu: gpuName(sys.gpu), software: !!(sys.gpu && sys.gpu.software), ramGB: sys.totalmem ? Math.round(sys.totalmem / 1024 ** 3 * 10) / 10 : null, cpus: sys.cpus || null,
    W: null, H: null, layers: null, openMs: null, fpsPaint: null, fpsPaintOtherCache: null, lightCache: lc0, fpsHover: null, fpsHoverRulersGrid: null, fpsZoom: null, undoMs: null, redoMs: null, exportMs: null,
    d3: { ok: false, openMs: null, updateMs: null, error: null }, mem: { home: null, open: null, painted: null, d3: null } };
  let step = 'start', printed = false; const errs = [];
  const finish = (err) => { if (printed) return; printed = true; PERF.lightCache = lc0;
    if (err) errs.unshift(String(err)); if (errs.length) result.error = errs.join(' ; ');
    result.totalMs = Math.round(now() - t00);
    let line; try { line = JSON.stringify(result); } catch (e) { line = JSON.stringify({ mode: result.mode, error: 'result not serialisable: ' + e.message }); }
    try { api.log('[perf] RESULT ' + line); } finally { api.test.done(0); } };
  const guard = setTimeout(() => finish('global timeout after ' + Math.round(GLOBAL_MS / 1000) + ' s (step: ' + step + ')'), GLOBAL_MS);
  // one measured part: a failure is recorded and the next part still runs
  const part = async (name, fn) => { step = name; try { await fn(); } catch (e) { const m = name + ': ' + msg(e); errs.push(m); log('ERROR', m); } };

  try {
    log('start', result.mode, 'res', result.res, '|', result.gpu, result.nogpu ? '| no GPU' : '', result.igpu ? '| igpu' : '');
    // ---- the home screen, then open the AK-47 (a failure here ends the test) ----
    step = 'home'; result.mem.home = await mem();
    step = 'open'; { const t = now(); await timeout(S.newDoc('ak47'), 90000, 'opening the document'); await nextFrame(); result.openMs = ms(t); }
    const d = S.doc; if (!d) throw new Error('no document after S.newDoc');
    const R = d.res || 1; result.res = R; result.W = d.W; result.H = d.H;
    result.mem.open = await mem();

    // ---- a realistic skin of 6 layers (sizes and distances follow the document resolution) ----
    step = 'build';
    const pat = (id) => S.patterns.find(p => p.id === id) || S.patterns[0];
    // 1: the base layer gets two parts filled with patterns
    S.select(0); S.setTool('bucket'); S.opts.bucket.target = 'part'; S.opts.bucket.source = 'pattern'; S.opts.bucket.patScale = 300;
    S.pattern = pat('camo'); { const p = gunPoint(0.86, 0.32); S.tools.bucket.down(ev(...p), p); }
    S.pattern = pat('carbon'); { const p = gunPoint(0.42, 0.75); S.tools.bucket.down(ev(...p), p); }
    // 2: the empty second layer gets a hard brush stroke
    S.select(1); S.opts.brush.brushId = 'hard'; S.opts.brush.size = Math.max(2, Math.round(60 * R)); S.opts.brush.smoothing = 0; S.opts.brush.partLock = false; S.opts.brush.sym = 'none'; S.fg = '#e8b23a';
    { const m = gunPoint(0.42, 0.75); await stroke('brush', Array.from({ length: 40 }, (_, i) => [m[0] + (-300 + i * 15) * R, m[1] + Math.sin(i / 4) * 60 * R])); }
    // 3: a new layer with a soft brush stroke and an eraser stroke
    S.cmd('layerNew'); await wait(50); S.opts.brush.brushId = 'soft'; S.opts.brush.size = Math.max(2, Math.round(160 * R)); S.fg = '#d43a2f';
    await stroke('brush', Array.from({ length: 30 }, (_, i) => [d.W * 0.2 + i * 40 * R, d.H * 0.35 + Math.cos(i / 3) * 40 * R]));
    S.opts.eraser.size = Math.max(2, Math.round(120 * R)); S.opts.eraser.sym = 'none'; await stroke('eraser', Array.from({ length: 10 }, (_, i) => [d.W * 0.25 + i * 30 * R, d.H * 0.35]));
    // 4: a text layer with a glow and a stroke style
    { const fs = Math.max(8, Math.round(160 * R)); S.addLayer('KONTRA', (L) => { L.text = { str: 'KONTRA', font: 'Bahnschrift', size: fs, color: '#ffffff', bold: true, italic: true, spacing: 6, align: 'left', x: d.W * 0.45, y: d.H * 0.18 }; const g = L.ctx; g.font = `italic 700 ${fs}px "Bahnschrift"`; g.textBaseline = 'top'; g.fillStyle = '#fff'; g.fillText('KONTRA', d.W * 0.45, d.H * 0.18); }, { label: 'Metin' });
      d.layer.style = { glow: { on: true, size: Math.max(2, Math.round(30 * R)), color: '#4c8dff', opacity: 0.9 }, stroke: { on: true, size: Math.max(1, Math.round(4 * R)), color: '#000000', opacity: 1 } }; d.layer.touch(); }
    // 5: a gradient layer at 60 % opacity
    S.cmd('layerNew'); await wait(50); S.setTool('gradient'); S.opts.gradient.colors = 'rainbow'; S.opts.gradient.partLock = false;
    { const ga = [d.W * 0.45, d.H * 0.2], gb = [d.W * 0.65, d.H * 0.3]; S.tools.gradient.down(ev(...ga), ga); S.tools.gradient.move(ev(...gb), gb); S.tools.gradient.up(ev(...gb), gb); d.layer.opacity = 0.6; d.layer.touch(); }
    result.layers = d.face.layers.length; S.refreshLayers(); S.view.redraw(); await nextFrame();
    log('skin built:', result.layers, 'layers,', d.W, 'x', d.H, 'after', Math.round(now() - t00), 'ms');

    // ---- paint fps: a long live stroke on a new top layer, once with the mode's cache strategy, once with the other ----
    await part('paint', async () => { S.cmd('layerNew'); await wait(50);
      S.setTool('brush'); S.opts.brush.brushId = 'soft'; S.opts.brush.size = Math.max(2, Math.round(120 * R)); S.opts.brush.smoothing = 0; S.fg = '#3fa34d'; const T = S.tools.brush;
      const paintFps = async (y0, n) => { const span = d.W * 0.8, x0 = d.W * 0.1, at = (i) => [x0 + (i * 9 * R) % span, y0 + Math.sin(i / 8) * 120 * R];
        T.down(ev(...at(0)), at(0)); try { return await frames(n, (k) => { for (let j = 0; j < 3; j++) { const p = at(k * 3 + j + 1); T.move(ev(...p), p); } }); } finally { T.up(ev(0, 0), [0, 0]); } };
      // a short unmeasured warm-up (brush tips, JIT)
      await paintFps(d.H * 0.62, 12); await nextFrame();
      result.fpsPaint = await paintFps(d.H * 0.4, 120); await nextFrame();
      try { PERF.lightCache = !lc0; S.view.redraw(); await nextFrame(); await paintFps(d.H * 0.66, 12); await nextFrame(); result.fpsPaintOtherCache = await paintFps(d.H * 0.5, 120); } finally { PERF.lightCache = lc0; S.view.redraw(); }
      await nextFrame();
      log('paint', result.fpsPaint, 'fps (lightCache ' + lc0 + '), other cache', result.fpsPaintOtherCache, 'fps'); });
    step = 'mem painted'; result.mem.painted = await mem();

    // ---- hover (with and without rulers + grid) and zoom ----
    await part('hover', async () => { S.hideCursor = false;
      result.fpsHover = await frames(120, (k) => { S.view.mouse = [200 + (k * 4) % 800, 300]; S.view.redrawOver(); });
      const vo = { ...S.view.opts }; try { S.view.opts.rulers = true; S.view.opts.grid = true; S.view.redraw(); await nextFrame(); result.fpsHoverRulersGrid = await frames(120, (k) => { S.view.mouse = [200 + (k * 4) % 800, 300]; S.view.redrawOver(); }); } finally { Object.assign(S.view.opts, vo); S.view.redraw(); S.view.redrawOver(); }
      await nextFrame(); });
    await part('zoom', async () => { const cx = (S.view.cw || 1200) / 2, cy = (S.view.ch || 800) / 2; try { result.fpsZoom = await frames(90, (k) => { S.view.zoomAt(k % 2 ? 1 / 1.02 : 1.02, cx, cy); }); } finally { S.view.fit(); } await nextFrame();
      log('hover', result.fpsHover, 'fps, with rulers + grid', result.fpsHoverRulersGrid, 'fps, zoom', result.fpsZoom, 'fps'); });

    // ---- undo / redo of one stroke (the command plus the next painted frame) ----
    await part('undo', async () => { S.opts.brush.brushId = 'hard'; S.opts.brush.size = Math.max(2, Math.round(80 * R)); S.fg = '#ff2bd6';
      await stroke('brush', Array.from({ length: 30 }, (_, i) => [d.W * 0.15 + i * 40 * R, d.H * 0.55 + Math.sin(i / 3) * 80 * R])); await nextFrame(); await wait(400);
      const n = S.hist.pos; let t = now(); await S.cmd('undo'); await nextFrame(); result.undoMs = ms(t); if (S.hist.pos !== n - 1) throw new Error('undo did not step back (' + n + ' -> ' + S.hist.pos + ')');
      await wait(200); t = now(); await S.cmd('redo'); await nextFrame(); result.redoMs = ms(t); if (S.hist.pos !== n) throw new Error('redo did not step forward');
      log('undo', result.undoMs, 'ms, redo', result.redoMs, 'ms'); });

    // ---- export (always at the full template size) into selftest\perf_out ----
    await part('export', async () => { const appRoot = await api.app.root(), root = appRoot.includes('app.asar') ? await api.user.path() : appRoot, dir = root + '\\selftest\\perf_out';
      const t = now(); await timeout(S.exportTo(dir), 120000, 'export'); result.exportMs = ms(t);
      if (!(await api.fs.exists(dir + '\\skin_SOL.png'))) throw new Error('export wrote no skin_SOL.png');
      log('export', result.exportMs, 'ms'); });

    // ---- 3D preview: open time and one map refresh; a missing or failing WebGL is a result (d3.ok false), not a test error ----
    step = '3d'; try { const t = now(); await timeout(S.toggle3d(true), 60000, '3D open'); const P3 = S.p3 && S.p3(); if (!P3) throw new Error('3D preview not available (S.p3() is null)'); await nextFrame(); result.d3.openMs = ms(t);
      await wait(800); if (!S.__update3d) throw new Error('S.__update3d missing'); const t2 = now(); S.faceRev.L++; S.__update3d(); await nextFrame(); result.d3.updateMs = ms(t2); result.d3.ok = true; }
    catch (e) { result.d3.ok = false; result.d3.error = msg(e); }
    result.mem.d3 = await mem();
    try { await timeout(S.toggle3d(false), 20000, '3D close'); } catch (e) { log('3D close failed:', msg(e)); }
    log('3D', result.d3.ok ? 'open ' + result.d3.openMs + ' ms, update ' + result.d3.updateMs + ' ms' : 'not available: ' + result.d3.error);
    step = 'done';
  } catch (e) {
    errs.push('step ' + step + ': ' + msg(e)); log('ERROR', errs[errs.length - 1]);
  } finally {
    clearTimeout(guard); finish();
  }
}
