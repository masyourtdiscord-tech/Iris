// Memory test (--selftest=memtest, driven by tools/mem-run.mjs): builds the fixed reference document of docs/memory-plan.md
// on the AK-47 (per side: base, 3 part fills, 1 pattern fill, 3 strokes, 1 text layer, 1 empty layer, masks on 3 layers, a lasso
// selection), runs the fixed 25-step mix and walks the checkpoints C0..C7 of the measurement protocol. It prints one line per
// checkpoint, "[mem] CHECK <name> {json}", then exactly one "[mem] RESULT {json}", and always ends the app with api.test.done(0).
// The same file also runs on older releases (0.4.0): everything newer than that (util.memLedger, doc.scratchStats, doc.ioStats,
// api.sys.gpumem, globalThis.gc) is looked up at run time and recorded as null when it is missing.
// The texts here are for developers (log and JSON), never shown in the interface.
import { PERF, gpuName } from './perf.js';

const GLOBAL_MS = 280000, MB = 1024 * 1024;

export async function run(S) {
  const api = window.api, t00 = performance.now();
  const U = await import('./util.js'), D = await import('./doc.js');
  const log = (...a) => api.log('[mem]', ...a);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const now = () => performance.now();
  const r1 = (v) => Math.round(v * 10) / 10;
  const msg = (e) => String(e && (e.stack || e.message) || e).split('\n').slice(0, 3).map(s => s.trim()).join(' | ');
  const nextFrame = () => new Promise(r => { let done = false, tm = 0; const fin = () => { if (!done) { done = true; clearTimeout(tm); r(); } }; requestAnimationFrame(fin); tm = setTimeout(fin, 3000); });
  const timeout = (p, t, what) => { let tm = 0; return Promise.race([Promise.resolve(p).finally(() => clearTimeout(tm)), new Promise((_, rej) => { tm = setTimeout(() => rej(new Error(what + ' timed out after ' + Math.round(t / 1000) + ' s')), t); })]); };
  // the document is always read through S (never kept in a variable), so the reopened document of C6 is the only one alive at C7
  const doc = () => S.doc;
  const ev = (x, y, extra = {}) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.5, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [], ...extra }; };
  // a point on the gun near (fx, fy) of the page; the right face is the mirrored page, so x is mirrored there.
  // Works with the part index t.part (0 = outside) and, on older releases without it, with the 32-bit colour map t.idData (alpha = gun); without a map: the point itself
  const gunPoint = (fx, fy) => { const d = doc(), t = d.tpl[d.side] || {}, id = t.part || t.idData, X = d.side === 'R' ? 1 - fx : fx, R = d.res || 1;
    if (id && id.length === d.W * d.H) { const wide = !t.part && id instanceof Uint32Array; for (let r = 0; r < 800 * R; r += 4) for (let a = 0; a < 6.28; a += 0.5) { const x = Math.round(d.W * X + Math.cos(a) * r), y = Math.round(d.H * fy + Math.sin(a) * r); if (x < 0 || y < 0 || x >= d.W || y >= d.H) continue; const v = id[y * d.W + x]; if (wide ? v >>> 24 : v) return [x, y]; } }
    return [Math.round(d.W * X), Math.round(d.H * fy)]; };
  const stroke = async (tool, pts) => { S.setTool(tool); const T = S.tools[tool]; T.down(ev(...pts[0]), pts[0]); for (const p of pts.slice(1)) { T.move(ev(...p), p); await wait(5); } T.up(ev(...pts[pts.length - 1]), pts[pts.length - 1]); };
  const idx = (L) => doc().face.layers.indexOf(L);
  const pick = (L) => { const i = idx(L); if (i < 0) throw new Error('layer ' + (L && L.name) + ' is not on the face'); S.select(i); };
  const newLayer = async () => { await S.cmd('layerNew'); await wait(20); return doc().layer; };
  const pat = (id) => S.patterns.find(p => p.id === id) || S.patterns[0];

  // ---- what this build offers (an older release has none of these) ----
  const HAS_GPUMEM = !!(api.sys && typeof api.sys.gpumem === 'function'), HAS_GC = typeof globalThis.gc === 'function';
  const sys = S.sys || {};
  const result = { app: null, mode: PERF.mode, res: PERF.res, nogpu: !!sys.nogpu, igpu: !!sys.igpu, gpu: gpuName(sys.gpu), software: !!(sys.gpu && sys.gpu.software), ramGB: sys.totalmem ? r1(sys.totalmem / 1024 ** 3) : null, cpus: sys.cpus || null,
    features: { ledger: typeof U.memLedger === 'function', release: typeof U.release === 'function', scratchStats: typeof D.scratchStats === 'function', ioStats: !!D.ioStats, materialMap: typeof D.materialMap === 'function', gpumem: HAS_GPUMEM, gc: HAS_GC },
    W: null, H: null, timings: { openMs: null, buildMs: null, mixMs: null, exportMs: null, transformMs: null, saveMs: null, openProjectMs: null }, mix: { steps: 25, histSteps: null, pushed: null, failed: [] }, order: [], checks: {} };
  try { result.app = await api.update.version(); } catch (e) { /* not essential */ }
  let step = 'start', printed = false; const errs = [];
  const finish = (err) => { if (printed) return; printed = true;
    if (err) errs.unshift(String(err)); if (errs.length) result.error = errs.join(' ; ');
    result.totalMs = Math.round(now() - t00);
    let line; try { line = JSON.stringify(result); } catch (e) { line = JSON.stringify({ mode: result.mode, error: 'result not serialisable: ' + e.message }); }
    try { api.log('[mem] RESULT ' + line); } finally { api.test.done(0); } };
  const guard = setTimeout(() => finish('global timeout after ' + Math.round(GLOBAL_MS / 1000) + ' s (step: ' + step + ')'), GLOBAL_MS);
  // one part: a failure is recorded and the next part still runs
  const part = async (name, fn) => { step = name; try { await fn(); } catch (e) { const m = name + ': ' + msg(e); errs.push(m); log('ERROR', m); } };

  // ---- samples: process memory (MB, from the main process), GPU-process memory (bytes -> MB), the bitmap ledger, history ----
  const gcNow = () => { try { if (HAS_GC) globalThis.gc(); } catch (e) { /* not exposed */ } };
  const memNow = async () => { try { const m = await timeout(api.sys.mem(), 5000, 'sys.mem'); return m ? { total: m.total, renderer: m.renderer, gpu: m.gpu, browser: m.browser, private: m.private } : null; } catch (e) { return null; } };
  const gpuNow = async () => { if (!HAS_GPUMEM) return null; try { const g = await timeout(api.sys.gpumem(), 8000, 'sys.gpumem'); if (!g) return null;
    const mb = (v) => (typeof v === 'number' && Number.isFinite(v) ? r1(v / MB) : null), s = mb(g.shared), dd = mb(g.dedicated);
    return { pid: g.pid ?? null, sharedMB: s, dedicatedMB: dd, MB: s === null && dd === null ? null : r1((s || 0) + (dd || 0)) }; } catch (e) { return null; } };
  const ledgerNow = () => { if (typeof U.memLedger !== 'function') return null; try { const L = U.memLedger(), tags = {}; for (const [k, t] of Object.entries(L.tags || {})) tags[k] = { count: t.count, MB: r1(t.bytes / MB) }; return { count: L.count, MB: r1(L.bytes / MB), tags }; } catch (e) { return { error: msg(e) }; } };
  const scratchNow = () => { if (typeof D.scratchStats !== 'function') return null; try { const s = D.scratchStats(), o = {}; for (const [k, v] of Object.entries(s || {})) o[k] = { count: v.count, MB: r1(v.bytes / MB) }; return o; } catch (e) { return { error: msg(e) }; } };
  const ioNow = () => (D.ioStats ? { ...D.ioStats } : null);
  const histNow = () => { const H = S.hist; if (!H || !H.items) return null; const labels = {}; let b = 0;
    for (const it of H.items) { const n = (it && it.bytes) || 0, k = String((it && it.label) || '?'), e = labels[k] || (labels[k] = { n: 0, MB: 0 }); b += n; e.n++; e.MB += n / MB; }
    for (const e of Object.values(labels)) e.MB = r1(e.MB); return { steps: H.items.length, pos: H.pos, MB: r1(b / MB), labels }; };
  const docNow = () => { const d = doc(); if (!d) return null; const f = (s) => { const F = d.faces[s]; return { layers: F.layers.length, pixel: F.layers.filter(l => !l.kind || l.kind === 'pixel').length, masks: F.layers.filter(l => l.mask).length, sel: !!F.sel }; };
    return { W: d.W, H: d.H, side: d.side, L: f('L'), R: f('R') }; };
  // median field by field over several samples (numbers only; other fields: the first value)
  const medianObj = (arr) => { const v = arr.filter(Boolean); if (!v.length) return null; const o = {};
    for (const k of new Set(v.flatMap(x => Object.keys(x)))) { const xs = v.map(x => x[k]).filter(x => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b), n = xs.length;
      o[k] = n ? (n % 2 ? xs[n >> 1] : r1((xs[n / 2 - 1] + xs[n / 2]) / 2)) : (v[0][k] ?? null); }
    return o; };
  // settle as the protocol says: two frames, gc, 50 ms, gc, 1500 ms; then n samples 500 ms apart, median
  const settle = async () => { await nextFrame(); await nextFrame(); gcNow(); await wait(50); gcNow(); await wait(1500); };
  const check = async (name, extra = {}, n = 3) => { step = 'check ' + name; await settle(); const ss = [];
    for (let i = 0; i < n; i++) { if (i) await wait(500); ss.push(await Promise.all([memNow(), gpuNow()])); }
    const cp = { t: Math.round(now() - t00), samples: n, mem: medianObj(ss.map(s => s[0])), gpu: medianObj(ss.map(s => s[1])), ledger: ledgerNow(), hist: histNow(), scratch: scratchNow(), io: ioNow(), doc: docNow(), ...extra };
    result.checks[name] = cp; result.order.push(name); api.log('[mem] CHECK ' + name + ' ' + JSON.stringify(cp)); return cp; };
  // peaks: process memory and the ledger every 100 ms, the GPU counter as often as it answers (one call at a time); the maximum of each
  const peakStart = () => { const P = { mem: {}, gpu: { MB: null, sharedMB: null, dedicatedMB: null }, ledgerMB: null, ledgerCount: null, n: 0, gpuN: 0 }, t0 = now(); let stop = false, busy = false;
    const mx = (o, k, v) => { if (typeof v === 'number' && Number.isFinite(v) && (o[k] === null || o[k] === undefined || v > o[k])) o[k] = v; };
    const take = async () => { if (busy) return; busy = true; try { const m = await memNow(); if (m) { for (const k of Object.keys(m)) mx(P.mem, k, m[k]); P.n++; }
      if (typeof U.memLedger === 'function') { const L = U.memLedger(); mx(P, 'ledgerMB', r1(L.bytes / MB)); mx(P, 'ledgerCount', L.count); } } catch (e) { /* a missed sample */ } finally { busy = false; } };
    const gpuLoop = async () => { while (!stop && HAS_GPUMEM) { const g = await gpuNow(); if (g) { P.gpuN++; for (const k of ['MB', 'sharedMB', 'dedicatedMB']) mx(P.gpu, k, g[k]); } await wait(100); } };
    const iv = setInterval(take, 100); take(); const gl = gpuLoop();
    return { async stop() { await take(); stop = true; clearInterval(iv); try { await timeout(gl, 10000, 'GPU sampler'); } catch (e) { /* keep what was sampled */ } P.ms = Math.round(now() - t0); return P; } }; };
  // runs fn under the peak sampler; the checkpoint then holds the peak and one settled sample after the operation
  const peakCheck = async (name, fn) => { step = name; const pk = peakStart(), t = now(); let err = null, opMs = null;
    try { await fn(); opMs = Math.round(now() - t); } catch (e) { err = e; }
    const peak = await pk.stop(); peak.opMs = opMs; if (err) peak.error = msg(err);
    await check(name, { peak }, 1); if (err) throw err; return opMs; };

  let ref = null;   // the layers of the reference, per side (dropped before the reopen, so nothing here keeps the old document)
  try {
    log('start', result.mode, 'res', result.res, '|', result.gpu, result.nogpu ? '| no GPU' : '', result.igpu ? '| igpu' : '', '| features', JSON.stringify(result.features));
    // ---- C0: the home screen; then open the AK-47 (a failure here ends the test) ----
    await part('C0', () => check('C0_home'));
    step = 'open'; { const t = now(); await timeout(S.newDoc('ak47'), 90000, 'opening the document'); await nextFrame(); result.timings.openMs = Math.round(now() - t); }
    if (!doc()) throw new Error('no document after S.newDoc');
    const R = doc().res || 1, px = (v) => Math.max(1, Math.round(v * R)); result.res = R; result.W = doc().W; result.H = doc().H;
    S.opts.brush.smoothing = 0; S.opts.brush.partLock = false; S.opts.brush.sym = 'none'; S.opts.brush.opacity = 100; S.opts.eraser.sym = 'none';
    S.opts.bucket.opacity = 100; S.opts.bucket.patScale = 300; S.opts.bucket.tol = 32; S.opts.bucket.all = false;
    const brush = (id, size, color) => { S.opts.brush.brushId = id; S.opts.brush.size = px(size); S.fg = color; };
    const fill = (target, source, color, at, patId) => { S.setTool('bucket'); S.opts.bucket.target = target; S.opts.bucket.source = source; S.fg = color; if (patId) S.pattern = pat(patId); S.tools.bucket.down(ev(...at), at); };
    // a stroke of about 1200 x 400 px (full size): 30 points over 1200 px, a sine of +-160 px, brush 80 px
    const bigStroke = async (i, id, color) => { const d = doc(), x0 = d.W * (0.08 + (i % 6) * 0.1), y0 = d.H * (0.3 + (i % 4) * 0.12); brush(id, 80, color);
      await stroke('brush', Array.from({ length: 30 }, (_, k) => [x0 + k * 1200 / 29 * R, y0 + Math.sin(k / 3) * 160 * R])); };
    const lasso = (fx, fy, rx, ry, op = 'new') => { const d = doc(), cx = d.W * (d.side === 'R' ? 1 - fx : fx), cy = d.H * fy, pts = Array.from({ length: 24 }, (_, k) => { const a = k / 24 * Math.PI * 2; return [cx + Math.cos(a) * rx * R * (1 + 0.2 * Math.sin(3 * a)), cy + Math.sin(a) * ry * R]; });
      S.setTool('lasso'); S.opts.lasso.kind = 'free'; S.opts.lasso.op = op; S.opts.lasso.feather = 0; const T = S.tools.lasso; T.down(ev(...pts[0]), pts[0]); for (const p of pts.slice(1)) T.move(ev(...p), p); T.up(ev(...pts[0]), pts[0]); };
    const marquee = (fx0, fy0, fx1, fy1, op) => { const d = doc(), a = [d.W * fx0, d.H * fy0], b = [d.W * fx1, d.H * fy1]; S.setTool('marquee'); S.opts.marquee.shape = 'rect'; S.opts.marquee.op = op; S.opts.marquee.feather = 0; const T = S.tools.marquee; T.down(ev(...a), a); T.move(ev(...b), b); T.up(ev(...b), b); };
    const move = (L, dx, dy) => { pick(L); S.setTool('move'); S.opts.move.auto = false; const d = doc(), a = [d.W * 0.5, d.H * 0.5], b = [a[0] + dx * R, a[1] + dy * R], T = S.tools.move; T.down(ev(...a), a); T.move(ev(...b), b); T.up(ev(...b), b); };

    // ---- the reference, built the same way on each face ----
    const buildSide = async () => { const f = doc().face, o = {};
      o.base = f.layers[0];
      o.p1 = f.layers[1] || await newLayer(); pick(o.p1); fill('part', 'fg', '#c0392b', gunPoint(0.6, 0.5));
      o.p2 = await newLayer(); fill('part', 'fg', '#2a9df4', gunPoint(0.42, 0.75));
      o.p3 = await newLayer(); fill('part', 'fg', '#e8b23a', gunPoint(0.2, 0.42));
      o.pat = await newLayer(); fill('part', 'pattern', '#ffffff', gunPoint(0.86, 0.32), 'camo');
      o.s1 = await newLayer(); brush('hard', 60, '#e8b23a'); { const m = gunPoint(0.42, 0.75); await stroke('brush', Array.from({ length: 40 }, (_, i) => [m[0] + (-300 + i * 15) * R, m[1] + Math.sin(i / 4) * 60 * R])); }
      o.s2 = await newLayer(); brush('soft', 160, '#d43a2f'); { const d = doc(); await stroke('brush', Array.from({ length: 30 }, (_, i) => [d.W * 0.2 + i * 40 * R, d.H * 0.35 + Math.cos(i / 3) * 40 * R])); }
      o.s3 = await newLayer(); brush('hard', 90, '#3fa34d'); { const d = doc(); await stroke('brush', Array.from({ length: 30 }, (_, i) => [d.W * 0.5 + i * 30 * R, d.H * 0.6 + Math.sin(i / 3) * 80 * R])); }
      { const d = doc(), fs = Math.max(8, Math.round(160 * R)), x = d.W * 0.45, y = d.H * 0.18;
        o.text = S.addLayer('KONTRA', (L) => { L.text = { str: 'KONTRA', font: 'Bahnschrift', size: fs, color: '#ffffff', bold: true, italic: true, spacing: 6, align: 'left', x, y }; const g = L.ctx; g.font = `italic 700 ${fs}px "Bahnschrift"`; g.textBaseline = 'top'; g.fillStyle = '#fff'; g.fillText('KONTRA', x, y); }, { label: 'Metin' });
        o.text.style = { glow: { on: true, size: px(30), color: '#4c8dff', opacity: 0.9 } }; o.text.touch(); }
      o.empty = await newLayer();
      // masks on three layers, each with a black stroke
      for (const [k, L] of [['p2', o.p2], ['s1', o.s1], ['s2', o.s2]]) { pick(L); await S.cmd('maskAdd'); await wait(20); if (!L.mask) throw new Error('no mask on ' + k); S.maskEdit = true; brush('hard', 120, '#000000');
        const d = doc(), y = d.H * (0.35 + 0.1 * ['p2', 's1', 's2'].indexOf(k)); await stroke('brush', Array.from({ length: 20 }, (_, i) => [d.W * 0.25 + i * 40 * R, y])); S.maskEdit = false; }
      lasso(0.5, 0.5, 700, 260);
      return o; };
    await part('build', async () => { const t = now(); ref = { L: await buildSide() };
      doc().mirrorAsked = true; await S.setSide('R'); await nextFrame(); ref.R = await buildSide(); await S.setSide('L'); await nextFrame();
      result.timings.buildMs = Math.round(now() - t); log('reference built:', JSON.stringify(docNow()), 'in', result.timings.buildMs, 'ms'); });
    // the 25 steps of C2 are the only history: the build's own steps are dropped
    S.hist.clear(); await nextFrame();
    await part('C1', () => check('C1_built'));

    // ---- the fixed 25-step mix on the left face: 12 strokes, 5 selection steps, 4 fills, 2 moves, 1 new layer, 1 layer delete ----
    await part('mix', async () => { if (!ref || !ref.L) throw new Error('no reference'); const o = ref.L, t = now(); let si = 0, nl = null;
      const st = (L, id, color) => async () => { pick(L); await bigStroke(si++, id, color); };
      const steps = [
        st(o.s1, 'hard', '#ff2bd6'), st(o.s2, 'soft', '#2bd6ff'),
        async () => lasso(0.35, 0.45, 900, 300),
        async () => { pick(o.s3); fill('sel', 'fg', '#ffd23a', [0, 0]); },
        st(o.s3, 'hard', '#7a3fd0'), st(o.p1, 'soft', '#1f6f5c'),
        async () => marquee(0.55, 0.2, 0.8, 0.6, 'add'),
        st(o.s1, 'hard', '#b03ad4'),
        async () => { pick(o.p3); fill('part', 'fg', '#ff7a1a', gunPoint(0.42, 0.75)); },
        async () => { S.setTool('wand'); S.opts.wand.mode = 'part'; S.opts.wand.op = 'new'; const p = gunPoint(0.6, 0.5); S.tools.wand.down(ev(...p), p); },
        st(o.p1, 'hard', '#e9dcc0'), st(o.s2, 'soft', '#6a3fd0'),
        async () => { await S.cmd('selInvert'); },
        async () => { pick(o.pat); fill('sel', 'pattern', '#ffffff', [0, 0], 'carbon'); },
        async () => { await S.cmd('selNone'); },
        async () => move(o.s1, 80, 40),
        st(o.s2, 'hard', '#ff4fa3'), st(o.s3, 'soft', '#3fa34d'),
        async () => { pick(o.p2); fill('part', 'fg', '#2a9df4', gunPoint(0.2, 0.42)); },
        async () => move(o.s3, -60, 30),
        st(o.p1, 'hard', '#d43a2f'), st(o.s1, 'soft', '#ffd23a'),
        async () => { pick(o.text); nl = await newLayer(); },
        async () => { if (!nl) throw new Error('no new layer'); pick(nl); await bigStroke(si++, 'hard', '#00e5ff'); },
        async () => { pick(o.empty); await S.cmd('layerDel'); await wait(20); },
      ];
      /* a new step is a new top item: when the history is at its step or byte budget, push and trim leave length and pos unchanged */
      let pushed = 0; for (let i = 0; i < steps.length; i++) { const top0 = S.hist.items[S.hist.pos - 1]; try { await steps[i](); await wait(10); } catch (e) { result.mix.failed.push(i + 1 + ': ' + msg(e)); continue; }
        if (S.hist.items[S.hist.pos - 1] === top0) result.mix.failed.push(i + 1 + ': no history step'); else pushed++; }
      S.setTool('brush'); result.timings.mixMs = Math.round(now() - t); result.mix.histSteps = S.hist.items.length; result.mix.pushed = pushed;
      log('mix done:', result.mix.histSteps, 'history steps', result.mix.failed.length ? '| failed: ' + result.mix.failed.join(', ') : ''); });
    await part('C2', () => check('C2_steps'));
    // ---- C3: 12 s without input (idle release of scratch canvases); at least PERF.idleMs + 2 s, so the idle release (after PERF.idleMs) has run ----
    await part('C3', async () => { step = 'idle'; await wait(Math.max(12000, (PERF.idleMs || 0) + 2000)); await check('C3_idle'); });

    // ---- C4: export peak (always at the full template size) into the profile folder ----
    const up = await api.user.path(), outDir = up + '\\mem_out', proj = up + '\\mem_test.kskin';
    await part('C4', async () => { result.timings.exportMs = await peakCheck('C4_export', () => timeout(S.exportTo(outDir), 180000, 'export'));
      if (!(await api.fs.exists(outDir + '\\skin_SOL.png'))) throw new Error('export wrote no skin_SOL.png'); });
    // ---- C5: free-transform peak with a selection (on the base layer, which has pixels everywhere on the gun) ----
    await part('C5', async () => { if (!ref || !ref.L) throw new Error('no reference'); pick(ref.L.base); marquee(0.25, 0.2, 0.75, 0.8, 'new'); await nextFrame();
      result.timings.transformMs = await peakCheck('C5_transform', async () => { await S.cmd('transform'); if (!S.float) throw new Error('free transform did not start'); await nextFrame();
        S.float.rot = 0.2; S.float.sx = S.float.sy = 0.85; S.updateFloat(); await nextFrame(); await nextFrame(); S.commitFloat('Serbest dönüştür'); await nextFrame(); });
      await S.cmd('selNone'); });
    // ---- C6: save peak, then open peak (the saved file is reopened; the old document goes) ----
    ref = null;
    await part('C6 save', async () => { result.timings.saveMs = await peakCheck('C6_save', async () => { const ok = await timeout(S.saveTo(proj), 180000, 'save'); if (ok === false) throw new Error('save failed'); });
      if (!(await api.fs.exists(proj))) throw new Error('no project file'); });
    /* only a weak reference to the old document, so this test does not keep it alive through the C6_open sample */
    await part('C6 open', async () => { const before = new WeakRef(doc() || {}); let changed = false;
      result.timings.openProjectMs = await peakCheck('C6_open', async () => { await timeout(S.openProject(proj), 180000, 'open'); changed = !!doc() && doc() !== before.deref(); await nextFrame(); });
      if (!changed) throw new Error('the project did not open'); });
    // ---- C7: 2 s after a switch to the other face and back ----
    await part('C7', async () => { if (!doc()) throw new Error('no document'); const s0 = doc().side; await S.setSide(s0 === 'L' ? 'R' : 'L'); await nextFrame(); await nextFrame(); await S.setSide(s0); await nextFrame(); await wait(2000); await check('C7_sides'); });

    // the files of this run (a run without --userdata writes into the shared self-test profile)
    try { for (const f of ['SOL', 'SAG'].flatMap(s => ['skin_', 'mtl_', 'yukseklik_', 'isima_', 'skin_bulanik_'].map(p => p + s + '.png')).concat(['blender_uygula.py', 'weapon_ak47.obj', 'bilgi.json'])) await api.fs.del(outDir + '\\' + f); await api.fs.del(proj); } catch (e) { /* best effort */ }
    step = 'done';
  } catch (e) {
    errs.push('step ' + step + ': ' + msg(e)); log('ERROR', errs[errs.length - 1]);
  } finally {
    clearTimeout(guard); finish();
  }
}
