// Seeded fuzz test (--selftest=fuzztest): random but valid operation sequences on a fresh AK-47 per seed, checked against an
// exact model of the undo history and against canvas liveness invariants.
//   Phase 1 (large history budget): after every operation a state hash (both faces flattened, the selection of each face, the
//   layer / mask counts) is recorded per history step; undo, redo and jumps must land on the recorded hash, and an operation
//   that adds no history step must leave the hash unchanged.
//   Phase 2 (small history budget, so trimming and drop() run all the time): the same model where it is still known, the
//   invariants, and a walk down to the oldest step and back that must end on the hash it started from.
//   After each seed the document is closed, scratch released and gc forced; the bitmap ledger must not grow from seed to seed.
// Operations: painting (brush / eraser / dodge / burn with x and face symmetry, part lock, smudge, clone stamp), selections, bucket,
//   gradient, shapes, layer and mask commands, move / transform / flip, text and its dialog, cut / copy / layer via cut / copy, copy to
//   the other face, filters (dialog values set, then OK), adjustment layers (add / edit / delete), layer styles, opacity / blend /
//   visibility, groups (group, new, in / out, Move tool on a group, delete, ungroup), clipping, Fill and Stroke, mirror, side switch,
//   save + reopen (same state without the selection, which a project does not keep; the model restarts there). Not covered: Paste
//   (system clipboard), the material window (material is not in the hash).
// Prints "[fuzz] ..." progress lines and exactly one "[fuzz] RESULT {json}", and always ends the app with api.test.done(0).
// A failure is reproducible from its seed alone (the idle timer is held off; the idle release is a seeded operation instead).
// The texts here are for developers (log and JSON), never shown in the interface.
import { PERF } from './perf.js';
import { readPixels, release, memLedger } from './util.js';
import { flattenFaceAlpha, releaseScratch, isPixel, isGroup, isAdj } from './doc.js';
import { Stroke } from './paint.js';
import { runAdjust, STYLE_PRESETS } from './adjust.js';

// three seeds keep a Normal-mode run near 110 s; seeds 4 and 5 also pass (add them for a longer run)
const SEEDS = [1, 2, 3];
const STEPS1 = 70, STEPS2 = 40;
// layer cap per face: operations that add a layer are not picked above it (keeps memory bounded in Normal mode)
const MAX_LAYERS = 10;
// phase 2 budget: a few steps and a few document-size units
const SMALL_STEPS = 5, SMALL_UNITS = 3;
const GLOBAL_MS = 20 * 60000, OP_MS = 30000;
const MB = 1024 * 1024;

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export async function run(S) {
  const api = window.api, t00 = performance.now();
  const log = (...a) => api.log('[fuzz]', ...a);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const NOGPU = !!(S.sys && S.sys.nogpu), SLOW = NOGPU ? 3 : 1;
  const msg = (e) => String(e && (e.stack || e.message) || e).split('\n').slice(0, 4).map(s => s.trim()).join(' | ');
  const waitFor = async (fn, ms = 10000, step = 25) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) return null; await wait(step); } };
  const timeout = (p, t, what) => { let tm = 0; return Promise.race([Promise.resolve(p).finally(() => clearTimeout(tm)), new Promise((_, rej) => { tm = setTimeout(() => rej(new Error(what + ' timed out after ' + Math.round(t / 1000) + ' s')), t); })]); };
  const gc = () => { try { if (typeof globalThis.gc === 'function') globalThis.gc(); } catch (e) { /* not exposed */ } };

  // real mouse / wheel input over the canvas must not mix into the scripted strokes
  const blockReal = (e) => { if (e.isTrusted && e.target && e.target.closest && e.target.closest('#stage, #p3canvasWrap')) e.stopImmediatePropagation(); };
  const EVS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel'];
  for (const t of EVS) window.addEventListener(t, blockReal, true);

  // ---- result and the single RESULT line ----
  const result = { mode: PERF.mode, res: null, nogpu: NOGPU, W: null, H: null, config: { seeds: SEEDS, steps1: STEPS1, steps2: STEPS2, maxLayers: MAX_LAYERS, smallSteps: SMALL_STEPS, smallUnits: SMALL_UNITS }, seeds: [], failures: 0, errors: [] };
  let printed = false;
  const keep = { steps: PERF.histSteps, bytes: PERF.histBytes, idle: PERF.idleMs };
  const OPT_KEYS = ['brush', 'eraser', 'bucket', 'gradient', 'shape', 'marquee', 'lasso', 'wand', 'move', 'clone', 'smudge', 'dodge', 'burn'];
  const opts0 = Object.fromEntries(OPT_KEYS.filter(k => S.opts[k]).map(k => [k, { ...S.opts[k] }])), fg0 = S.fg, pat0 = S.pattern, clone0 = [S.cloneSrc, S.cloneOff];
  const restore = () => { PERF.histSteps = keep.steps; PERF.histBytes = keep.bytes; PERF.idleMs = keep.idle; for (const k of Object.keys(opts0)) Object.assign(S.opts[k], opts0[k]); S.fg = fg0; S.pattern = pat0; [S.cloneSrc, S.cloneOff] = clone0; for (const t of EVS) window.removeEventListener(t, blockReal, true); };
  // the project file of the save + reopen operation (in the user-data folder; deleted at the end)
  let TMP = null;
  const finish = (err) => { if (printed) return; printed = true; if (err) result.errors.push(String(err));
    try { restore(); } catch (e) { result.errors.push('restore: ' + msg(e)); }
    result.totalMs = Math.round(performance.now() - t00);
    let line; try { line = JSON.stringify(result); } catch (e) { line = JSON.stringify({ mode: result.mode, error: 'result not serialisable: ' + e.message }); }
    try { api.log('[fuzz] RESULT ' + line); } finally { api.test.done(0); } };
  const guard = setTimeout(() => finish('global timeout after ' + Math.round(GLOBAL_MS / 1000) + ' s'), GLOBAL_MS);

  // ---- document helpers ----
  const doc = () => S.doc;
  const res = () => (S.doc && S.doc.res) || 1;
  const px = (v) => Math.max(1, Math.round(v * res()));
  const P = (q) => [Math.round(doc().W * q[0]), Math.round(doc().H * q[1])];
  const ev = (x, y, extra = {}) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.5, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [], ...extra }; };
  // a point on the gun of the current face near the page fraction q (the part map of that face); the point itself when none is near
  const gunPoint = (q) => { const d = doc(), t = d.tpl[d.side], part = t && t.part; const x0 = Math.round(d.W * q[0]), y0 = Math.round(d.H * q[1]);
    if (part) for (let r = 0; r < 600 * res(); r += 4) for (let a = 0; a < 6.28; a += 0.5) { const x = Math.round(x0 + Math.cos(a) * r), y = Math.round(y0 + Math.sin(a) * r); if (x < 0 || y < 0 || x >= d.W || y >= d.H) continue; if (part[y * d.W + x]) return [x, y]; }
    return [x0, y0]; };
  const stroke = async (tool, pts) => { S.setTool(tool); const T = S.tools[tool]; T.down(ev(...pts[0]), pts[0]); for (const p of pts.slice(1)) { T.move(ev(...p), p); await wait(2); } T.up(ev(...pts[pts.length - 1]), pts[pts.length - 1]); };
  const drag = (tool, a, b) => { S.setTool(tool); const T = S.tools[tool]; T.down(ev(...a), a); T.move(ev(...b), b); T.up(ev(...b), b); };
  const setPaint = (o, p) => { Object.assign(o, { brushId: p.soft ? 'soft' : 'hard', size: px(p.size), opacity: p.opacity, flow: 100, smoothing: 0, partLock: false }); if (o.sym) o.sym = 'none'; if ('blendMode' in o) o.blendMode = 'source-over'; };
  const blurActive = () => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); };
  // a dialog opened by promise p: wait until it is on screen (or p ended without one), let fill(modal) set its fields, press OK, wait for p
  const viaDialog = async (p, fill = null) => { let done = false; Promise.resolve(p).then(() => { done = true; }, () => { done = true; }); await waitFor(() => done || document.querySelector('.modal .btn.accent'), 15000 * SLOW); await wait(50); const b = document.querySelector('.modal .btn.accent'); if (b && fill) fill(document.querySelector('.modal')); if (b) b.click(); await p; await wait(50); };
  // sets an input of a dialog the way a user does (value, then the input and change events)
  const setInput = (el, v) => { if (!el) return; el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  // the k-th range input of a dialog set to the fraction q of its range
  const setRange = (m, k, q) => { const el = m && m.querySelectorAll('input[type=range]')[k]; if (!el) return; const lo = +el.min || 0, hi = el.max === '' ? 100 : +el.max, st = +el.step || 1; setInput(el, Math.round((lo + (hi - lo) * q) / st) * st); };
  const closeModals = () => { for (let i = 0; i < 5; i++) { const b = document.querySelector('.modal .btn:not(.accent)') || document.querySelector('.modal .btn'); if (!b) break; b.click(); } };
  const selectIdx = (i) => { const f = doc().face; const k = Math.max(0, Math.min(f.layers.length - 1, i)); S.select(k); return f.layers[k]; };
  const maskedIdx = () => doc().face.layers.map((l, i) => (l.mask ? i : -1)).filter(i => i >= 0);

  // ---- state hash: both faces flattened, the selection of each face, layer and mask counts ----
  const hashC = (c) => { const p = readPixels(c), u = new Uint32Array(p.buffer, p.byteOffset, p.length >> 2); let a = 0x811c9dc5 ^ u.length, b = 0x9e3779b9; for (let i = 0; i < u.length; i++) { const v = u[i]; a = Math.imul(a ^ v, 0x01000193); b = (Math.imul(b ^ v, 0x85ebca6b) + i) | 0; } return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36); };
  // the linked mirror is brought up to date first, as its 250 ms debounce timer would
  const stateOf = () => { const d = doc(); S.syncMirror(); const fl = flattenFaceAlpha(d, 'L', 1), fr = flattenFaceAlpha(d, 'R', 1);
    try { return ['L', 'R'].map(s => { const f = d.faces[s]; return s + ':' + f.layers.length + '/' + f.layers.filter(l => l.mask).length + '/' + (f.sel ? hashC(f.sel) : 'none'); }).join(' ') + ' ' + hashC(fl) + ' ' + hashC(fr); } finally { release(fl, fr); } };

  // ---- invariants: every canvas reachable from the document is alive and has its size ----
  const invariants = () => { const d = doc(), out = []; if (!d) return ['no document'];
    for (const s of ['L', 'R']) { const f = d.faces[s];
      f.layers.forEach((L, i) => { const c = L.canvas, nm = s + '[' + i + '] ' + (L.kind || 'pixel');
        if (!c || !(c.width > 0) || !(c.height > 0)) out.push(nm + ' canvas released (' + (c ? c.width + 'x' + c.height : 'none') + ')');
        else if (isPixel(L) && (c.width !== d.W || c.height !== d.H)) out.push(nm + ' canvas size ' + c.width + 'x' + c.height);
        if (L.mask && (L.mask.width !== d.W || L.mask.height !== d.H)) out.push(nm + ' mask size ' + L.mask.width + 'x' + L.mask.height); });
      if (f.sel && (f.sel.width !== d.W || f.sel.height !== d.H)) out.push(s + ' selection size ' + f.sel.width + 'x' + f.sel.height);
      const t = d.tpl && d.tpl[s]; if (t && !t.blank) for (const k of ['mask', 'id', 'lines']) if (!t[k] || !(t[k].width > 0)) out.push(s + ' template ' + k + ' released'); }
    if (S.float) out.push('a float is left open'); if (S.live) out.push('S.live is left set');
    return out; };
  const floatBad = () => { const F = S.float, d = doc(), o = []; if (!F) return o;
    for (const [k, c] of [['img', F.img], ['base', F.base], ['tok.before', F.tok && F.tok.before]]) if (!c || !(c.width > 0)) o.push('float ' + k + ' released');
    if (F.sel0 && (F.sel0.width !== d.W || F.sel0.height !== d.H)) o.push('float sel0 size ' + F.sel0.width + 'x' + F.sel0.height);
    const lv = S.live && S.live.canvas; if (!lv || !(lv.width > 0)) o.push('float live canvas released');
    return o; };
  const failErr = (what, extra = {}) => Object.assign(new Error(what), { fuzz: extra });

  // ---- the operations: gen(rng) draws the parameters (plain data, logged), run(p) performs them ----
  const COLORS = ['#d43a2f', '#2a9df4', '#ffd23a', '#3fa34d', '#7a3fd0', '#ffffff', '#000000', '#ff7a1a'];
  const mkOps = (rnd) => {
    const ri = (n) => Math.floor(rnd() * n), pick = (a) => a[ri(a.length)], f3 = (v) => Math.round(v * 1000) / 1000, chance = (p) => rnd() < p;
    const pt = () => [f3(0.05 + rnd() * 0.9), f3(0.08 + rnd() * 0.84)];
    const path = () => { let [x, y] = pt(); const n = 3 + ri(8), o = [[x, y]]; for (let i = 0; i < n; i++) { x = f3(Math.min(0.98, Math.max(0.02, x + (rnd() - 0.5) * 0.12))); y = f3(Math.min(0.98, Math.max(0.02, y + (rnd() - 0.5) * 0.12))); o.push([x, y]); } return o; };
    const li = () => ri(doc().face.layers.length);
    const paintP = () => ({ li: li(), pts: path(), size: pick([8, 24, 60, 120]), soft: chance(0.3), opacity: pick([100, 100, 60]), color: pick(COLORS) });
    const mi = () => ri(97);
    return {
      brush: { w: 8, gen: paintP, async run(p) { selectIdx(p.li); setPaint(S.opts.brush, p); S.fg = p.color; await stroke('brush', p.pts.map(P)); } },
      eraser: { w: 4, gen: paintP, async run(p) { selectIdx(p.li); setPaint(S.opts.eraser, p); await stroke('eraser', p.pts.map(P)); } },
      bucket: { w: 5, gen: () => ({ li: li(), target: pick(['part', 'part', 'color', 'sel']), source: pick(['fg', 'fg', 'pattern']), pat: ri(50), at: pt(), color: pick(COLORS), tol: pick([0, 32, 80]), contig: chance(0.7), opacity: pick([100, 100, 50]), intoMask: chance(0.2) }),
        async run(p) { const L = selectIdx(p.li); if (p.intoMask && L.mask) S.maskEdit = true; S.setTool('bucket'); Object.assign(S.opts.bucket, { target: p.target, source: p.source, tol: p.tol, contig: p.contig, all: false, opacity: p.opacity, patScale: 100 });
          const pats = S.patterns.filter(x => x.builtin).length ? S.patterns.filter(x => x.builtin) : S.patterns; if (p.source === 'pattern' && pats.length) S.pattern = pats[p.pat % pats.length]; S.fg = p.color;
          const q = p.target === 'part' ? gunPoint(p.at) : P(p.at); S.tools.bucket.down(ev(...q), q); } },
      gradient: { w: 3, gen: () => ({ li: li(), kind: pick(['linear', 'radial', 'reflected']), g: ri(50), opacity: pick([100, 60]), reverse: chance(0.3), partLock: chance(0.3), a: pt(), b: pt(), intoMask: chance(0.2) }),
        async run(p) { const L = selectIdx(p.li); if (p.intoMask && L.mask) S.maskEdit = true; const gs = S.gradients || []; Object.assign(S.opts.gradient, { kind: p.kind, opacity: p.opacity, reverse: p.reverse, partLock: p.partLock }); if (gs.length) S.opts.gradient.colors = gs[p.g % gs.length].id; drag('gradient', P(p.a), P(p.b)); } },
      shape: { w: 4, gen: () => ({ li: li(), kind: pick(['rect', 'round', 'ellipse', 'line', 'tri', 'star', 'hex']), fill: chance(0.7), stroke: chance(0.4), width: pick([2, 10, 30]), radius: pick([0, 20]), newLayer: chance(0.4), color: pick(COLORS), a: pt(), b: pt(), intoMask: chance(0.2) }),
        async run(p) { const L = selectIdx(p.li); if (p.intoMask && L.mask && !p.newLayer) S.maskEdit = true; S.fg = p.color; Object.assign(S.opts.shape, { kind: p.kind, fill: p.fill, stroke: p.stroke, width: px(p.width), radius: px(p.radius), newLayer: p.newLayer }); drag('shape', P(p.a), P(p.b)); } },
      sel: { w: 9, gen: () => ({ tool: pick(['marquee', 'marquee', 'lasso', 'lasso', 'wand']), op: pick(['new', 'new', 'add', 'sub', 'int']), shape: pick(['rect', 'ellipse']), feather: pick([0, 0, 0, 6]), a: pt(), b: pt(), c: pt(), rx: f3(0.05 + rnd() * 0.25), ry: f3(0.08 + rnd() * 0.3) }),
        async run(p) { const d = doc();
          if (p.tool === 'marquee') { S.setTool('marquee'); Object.assign(S.opts.marquee, { shape: p.shape, op: p.op, feather: px(p.feather) * (p.feather ? 1 : 0) }); drag('marquee', P(p.a), P(p.b)); return; }
          if (p.tool === 'wand') { S.setTool('wand'); Object.assign(S.opts.wand, { mode: 'part', op: p.op }); const q = gunPoint(p.c); S.tools.wand.down(ev(...q), q); return; }
          S.setTool('lasso'); Object.assign(S.opts.lasso, { kind: 'free', op: p.op, feather: p.feather ? px(p.feather) : 0 }); const cx = d.W * p.c[0], cy = d.H * p.c[1];
          const pts = Array.from({ length: 20 }, (_, k) => { const a = k / 20 * Math.PI * 2; return [Math.round(cx + Math.cos(a) * d.W * p.rx * (1 + 0.2 * Math.sin(3 * a))), Math.round(cy + Math.sin(a) * d.H * p.ry)]; });
          const T = S.tools.lasso; T.down(ev(...pts[0]), pts[0]); for (const q of pts.slice(1)) T.move(ev(...q), q); T.up(ev(...pts[0]), pts[0]); } },
      selCmd: { w: 5, gen: () => ({ c: pick(['selAll', 'selNone', 'selNone', 'selInvert', 'selInvert', 'selGun']) }), async run(p) { await S.cmd(p.c); } },
      del: { w: 3, gen: () => ({ li: li(), intoMask: chance(0.25) }),
        async run(p) { const L = selectIdx(p.li); if (p.intoMask && L.mask) S.maskEdit = true; S.setTool('marquee'); blurActive(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' })); } },
      layerNew: { w: 4, adds: true, gen: () => ({ li: li() }), async run(p) { selectIdx(p.li); await S.cmd('layerNew'); } },
      layerDup: { w: 2, adds: true, gen: () => ({ li: li() }), async run(p) { selectIdx(p.li); await S.cmd('layerDup'); } },
      layerDel: { w: 2, gen: () => ({ li: li() }), async run(p) { selectIdx(p.li); await S.cmd('layerDel'); } },
      layerMerge: { w: 2, gen: () => ({ li: li() }), async run(p) { selectIdx(p.li); await S.cmd('layerMerge'); } },
      layerOrder: { w: 2, gen: () => ({ li: li(), c: pick(['layerUp', 'layerDown']) }), async run(p) { selectIdx(p.li); await S.cmd(p.c); } },
      maskAdd: { w: 3, gen: () => ({ li: li() }), async run(p) { selectIdx(p.li); await S.cmd('maskAdd'); } },
      maskPaint: { w: 3, gen: () => ({ mi: mi(), pts: path(), size: pick([24, 80, 160]), black: chance(0.7) }),
        async run(p) { const ms = maskedIdx(); if (!ms.length) return; selectIdx(ms[p.mi % ms.length]); S.maskEdit = true; setPaint(S.opts.brush, { size: p.size, soft: false, opacity: 100 }); S.fg = p.black ? '#000000' : '#ffffff'; await stroke('brush', p.pts.map(P)); } },
      maskInvert: { w: 2, gen: () => ({ mi: mi() }), async run(p) { const ms = maskedIdx(); if (!ms.length) return; selectIdx(ms[p.mi % ms.length]); await S.cmd('maskInvert'); } },
      maskApply: { w: 2, gen: () => ({ mi: mi() }), async run(p) { const ms = maskedIdx(); if (!ms.length) return; selectIdx(ms[p.mi % ms.length]); await S.cmd('maskApply'); } },
      maskDelete: { w: 2, gen: () => ({ mi: mi() }), async run(p) { const ms = maskedIdx(); if (!ms.length) return; selectIdx(ms[p.mi % ms.length]); await S.cmd('maskDelete'); } },
      move: { w: 3, gen: () => ({ li: li(), at: pt(), dx: f3((rnd() - 0.5) * 0.2), dy: f3((rnd() - 0.5) * 0.2) }),
        async run(p) { selectIdx(p.li); S.setTool('move'); S.opts.move.auto = false; const a = P(p.at), b = [a[0] + Math.round(doc().W * p.dx), a[1] + Math.round(doc().H * p.dy)], T = S.tools.move;
          T.down(ev(...a), a); T.move(ev(...b), b); const bad = floatBad(); T.up(ev(...b), b); if (bad.length) throw failErr('float invariant during move: ' + bad.join('; ')); } },
      transform: { w: 4, gen: () => ({ li: li(), mode: pick(['free', 'free', 'warp', 'distort']), rot: f3((rnd() - 0.5) * 0.8), sc: f3(0.6 + rnd() * 0.7), dx: f3((rnd() - 0.5) * 0.1), dy: f3((rnd() - 0.5) * 0.1), commit: chance(0.7) }),
        async run(p) { selectIdx(p.li); await S.cmd('transform'); const F = S.float; if (!F) return; const d = doc();
          if (p.mode === 'warp') S.warpPreset('arc', 0.3); else if (p.mode === 'distort') { S.setFloatMode('distort'); F.q[0] = [F.q[0][0] + d.W * p.dx, F.q[0][1] + d.H * p.dy]; } else { F.rot = p.rot; F.sx = F.sy = p.sc; F.cx += Math.round(d.W * p.dx); F.cy += Math.round(d.H * p.dy); }
          S.updateFloat(); const bad = floatBad(); if (p.commit) S.commitFloat('Serbest dönüştür'); else S.cancelFloat(); if (bad.length) throw failErr('float invariant during transform: ' + bad.join('; ')); } },
      text: { w: 2, adds: true, gen: () => ({ str: pick(['KONTRA', 'IRIS', 'AK 47', 'FUZZ']), size: pick([60, 120, 200]), at: pt(), bold: chance(0.5), color: pick(COLORS) }),
        async run(p) { const sz = px(p.size), q = P(p.at); S.addLayer(p.str, (L) => { L.text = { str: p.str, font: 'Arial', size: sz, color: p.color, bold: p.bold, italic: false, spacing: 0, align: 'left', x: q[0], y: q[1] }; const g = L.ctx; g.font = (p.bold ? '700 ' : '400 ') + sz + 'px "Arial"'; g.textBaseline = 'top'; g.fillStyle = p.color; g.fillText(p.str, q[0], q[1]); }); } },
      mirror: { w: 1.5, gen: () => ({}), async run() { await viaDialog(S.cmd('mirrorSide')); } },
      side: { w: 3, gen: () => ({}), async run() { await S.setSide(doc().side === 'L' ? 'R' : 'L'); } },
      idle: { w: 1, gen: () => ({}), async run() { Stroke.release(); releaseScratch(); } },
      // brush / eraser / dodge / burn with symmetry (face: the "(simetri)" composite item over both faces) and part lock; smudge and clone stamp
      paintX: { w: 7, gen: () => ({ ...paintP(), tool: pick(['brush', 'brush', 'eraser', 'dodge', 'burn', 'smudge', 'clone']), sym: pick(['none', 'face', 'face', 'both', 'x']), partLock: chance(0.35), src: pt(), strength: pick([30, 70]) }),
        async run(p) { selectIdx(p.li); const o = S.opts[p.tool]; if (!o) return; setPaint(o, p); const hasSym = ['brush', 'eraser', 'dodge', 'burn'].includes(p.tool); if (hasSym) o.sym = p.sym; o.partLock = p.partLock; if (p.tool === 'smudge') o.strength = p.strength;
          if (p.tool === 'clone') { o.aligned = false; S.cloneSrc = P(p.src); S.cloneOff = null; } S.fg = p.color;
          const pts = p.partLock ? [gunPoint(p.pts[0]), ...p.pts.slice(1).map(P)] : p.pts.map(P);
          try { await stroke(p.tool, pts); } finally { if (hasSym) o.sym = 'none'; o.partLock = false; } } },
      // cut / copy, layer via cut / copy, copy to the other face. Paste is not picked: it reads the system clipboard, which the copy did not
      // reach in testing (the main-process clipboard write threw), so a paste would place whatever image another program left there
      clip: { w: 4, adds: true, gen: () => ({ li: li(), c: pick(['copy', 'cut', 'cut', 'layerViaCut', 'layerViaCopy', 'toOther']) }),
        async run(p) { const L = selectIdx(p.li); if (p.c === 'toOther') { S.copyLayerToOtherSide(L); return; } await S.cmd(p.c); } },
      filter: { w: 4, gen: () => ({ li: li(), k: pick(['bc', 'hs', 'levels', 'balance', 'tint', 'bw', 'invert', 'blur', 'sharpen', 'noise', 'pixelate', 'posterize', 'threshold', 'motion', 'wave', 'emboss', 'edges', 'glitch', 'wear']), q: f3(rnd()), q2: f3(rnd()) }),
        async run(p) { selectIdx(p.li); await viaDialog(S.cmd('adj:' + p.k), (m) => { setRange(m, 0, p.q); setRange(m, 1, p.q2); }); } },
      flip: { w: 2, gen: () => ({ li: li(), c: pick(['flipH', 'flipV']) }), async run(p) { selectIdx(p.li); await S.cmd(p.c); } },
      adjL: { w: 3, adds: true, gen: () => ({ c: pick(['add', 'add', 'edit', 'edit', 'del']), type: pick(['hs', 'bc', 'levels', 'balance', 'tint', 'bw', 'invert', 'posterize', 'threshold']), li: li(), ai: ri(97), q: f3(rnd()), q2: f3(rnd()) }),
        async run(p) { const fill = (m) => { setRange(m, 0, p.q); setRange(m, 1, p.q2); };
          if (p.c === 'add') { selectIdx(p.li); await viaDialog(S.cmd('adjLayer:' + p.type), fill); return; }
          const f = doc().face, as = f.layers.filter(isAdj); if (!as.length) return; const A = as[p.ai % as.length]; S.select(f.layers.indexOf(A));
          if (p.c === 'edit') await viaDialog(S.editAdj(A), fill); else await S.cmd('layerDel'); } },
      // a layer style as the style window's OK commits it (pixel layers only, like the window)
      style: { w: 3, gen: () => ({ li: li(), s: ri(STYLE_PRESETS.length + 2), k: f3(0.5 + rnd()) }),
        async run(p) { const L = selectIdx(p.li); if (!isPixel(L)) return; const old = L.style; let neu = {};
          if (p.s < STYLE_PRESETS.length) { neu = JSON.parse(JSON.stringify(STYLE_PRESETS[p.s][1])); for (const e of Object.values(neu)) if (e && typeof e.size === 'number') e.size = Math.max(1, Math.round(e.size * p.k)); }
          L.style = neu; S.pushProp(L, 'style', old, neu, 'Katman stili'); } },
      // opacity, blend and visibility as the layer panel commits them
      prop: { w: 3, gen: () => ({ li: li(), c: pick(['opacity', 'opacity', 'blend', 'visible']), op: pick([0.2, 0.5, 0.8, 1]), blend: pick(['source-over', 'multiply', 'screen', 'overlay', 'difference', 'color']) }),
        async run(p) { const L = selectIdx(p.li);
          if (p.c === 'opacity') { const o0 = L.opacity; if (o0 === p.op) return; L.opacity = p.op; S.pushProp(L, 'opacity', o0, p.op, 'Opaklık'); }
          else if (p.c === 'blend') S.setLayerProp(L, 'blend', p.blend, 'Karışım modu'); else S.setLayerProp(L, 'visible', !L.visible, L.visible ? 'Katmanı gizle' : 'Katmanı göster'); } },
      // groups: group the active layer, a new empty group, a layer (often a text layer) into a group, a child out, the Move tool on a group, delete / ungroup, clipping
      group: { w: 4, adds: true, gen: () => ({ c: pick(['layerGroup', 'groupNew', 'in', 'in', 'out', 'move', 'move', 'del', 'ungroup', 'clip', 'clip']), li: li(), gi: ri(97), ti: ri(97), at: pt(), dx: f3((rnd() - 0.5) * 0.2), dy: f3((rnd() - 0.5) * 0.2), text: chance(0.5) }),
        async run(p) { const f = doc().face, gs = f.layers.filter(isGroup);
          if (p.c === 'layerGroup' || p.c === 'groupNew' || p.c === 'clip') { selectIdx(p.li); await S.cmd(p.c === 'clip' ? 'layerClip' : p.c); return; }
          if (p.c === 'out') { const ch = f.layers.filter(l => l.parent != null); if (!ch.length) return; const L = ch[p.ti % ch.length], tops = f.layers.filter(l => l.parent == null && l !== L); if (!tops.length) return; S.moveLayer(f.layers.indexOf(L), f.layers.indexOf(tops[p.gi % tops.length])); return; }
          if (!gs.length) return; const G = gs[p.gi % gs.length];
          if (p.c === 'in') { const txt = f.layers.filter(l => l.text && l.parent !== G.id), pool = p.text && txt.length ? txt : f.layers.filter(l => l !== G && l.parent !== G.id && !isGroup(l)); if (!pool.length) return; S.moveLayer(f.layers.indexOf(pool[p.ti % pool.length]), f.layers.indexOf(G), true); return; }
          S.select(f.layers.indexOf(G));
          if (p.c === 'move') { S.setTool('move'); S.opts.move.auto = false; const a = P(p.at), b = [a[0] + Math.round(doc().W * p.dx), a[1] + Math.round(doc().H * p.dy)], T = S.tools.move;
            T.down(ev(...a), a); T.move(ev(...b), b); const bad = floatBad(); T.up(ev(...b), b); if (bad.length) throw failErr('float invariant during group move: ' + bad.join('; ')); return; }
          await S.cmd(p.c === 'del' ? 'layerDel' : 'layerUngroup'); } },
      // the text dialog of a text layer: new text and size, then OK (S.editText is what a double click on the layer runs)
      textEdit: { w: 2, gen: () => ({ ti: ri(97), str: pick(['KONTRA', 'IRIS', 'AK 47', 'FUZZ', 'X']), size: pick([40, 90, 160]) }),
        async run(p) { const f = doc().face, ts = f.layers.filter(l => l.text && isPixel(l)); if (!ts.length) return; const L = ts[p.ti % ts.length]; S.select(f.layers.indexOf(L));
          await viaDialog(S.editText(L), (m) => { const ta = m.querySelector('textarea'); if (ta) { ta.value = p.str; ta.dispatchEvent(new Event('input', { bubbles: true })); } setInput(m.querySelector('input[type=number]'), px(p.size)); }); } },
      // Edit > Fill (opacity) and Edit > Stroke (width) on the selection, or the whole layer when there is none
      fillStroke: { w: 3, gen: () => ({ li: li(), c: pick(['fill', 'fill', 'strokeSel']), color: pick(COLORS), q: f3(0.1 + rnd() * 0.9), q2: f3(rnd() * 0.3) }),
        async run(p) { selectIdx(p.li); S.fg = p.color; await viaDialog(S.cmd(p.c), (m) => { if (p.c === 'fill') setRange(m, 1, p.q); else setRange(m, 0, p.q2); }); } },
      // save and reopen: the state must be the same; the history starts empty (the model is reset by the phase loop)
      reopen: { w: 0.7, reopen: true, gen: () => ({}),
        async run() { const d0 = doc(); await S.saveTo(TMP); await S.openProject(TMP); await wait(300); const d = doc(); if (!d || d === d0) throw failErr('the saved project did not open again'); d.mirrorAsked = true; S.maskEdit = false; try { await S.toggle3d(false); } catch (e) { /* no 3D */ } } },
      undo: { w: 7, hist: true, gen: () => ({ n: 1 + ri(3) }) },
      redo: { w: 5, hist: true, gen: () => ({ n: 1 + ri(3) }) },
      jump: { w: 3, hist: true, gen: () => ({ to: f3(rnd()) }) },
    };
  };
  const pickKind = (rnd, ops) => { const f = doc().face, full = f.layers.length >= MAX_LAYERS; const ks = Object.keys(ops).filter(k => !(full && ops[k].adds)); let tot = 0; for (const k of ks) tot += ops[k].w; let x = rnd() * tot; for (const k of ks) { x -= ops[k].w; if (x < 0) return k; } return ks[ks.length - 1]; };

  // ---- one phase on a fresh document ----
  const openFresh = async () => { await timeout(S.newDoc('ak47'), 90000 * SLOW, 'opening the document'); await wait(300); try { await S.toggle3d(false); } catch (e) { /* no 3D */ }
    const d = doc(); if (!d) throw new Error('no document after S.newDoc'); d.mirrorAsked = true; result.res = d.res || 1; result.W = d.W; result.H = d.H;
    for (const k of ['brush', 'eraser', 'dodge', 'burn', 'clone', 'smudge']) { const o = S.opts[k]; if (o) { o.smoothing = 0; o.partLock = false; if (o.sym) o.sym = 'none'; } } S.maskEdit = false; S.setTool('brush'); };
  const phase = async (seed, n, sr) => { const rnd = mulberry32(n === 1 ? seed : seed * 7919 + 17), ops = mkOps(rnd);
    const st = { steps: 0, ops: {}, pushed: 0, multiStep: 0, trimmed: 0, checks: 0, maxItems: 0, ms: 0 }, t0 = performance.now();
    await openFresh(); const d = doc(), unit = d.W * d.H * 4;
    if (n === 1) { PERF.histSteps = 100000; PERF.histBytes = 64 * 1024 * MB; } else { PERF.histSteps = SMALL_STEPS; PERF.histBytes = SMALL_UNITS * unit; }
    // the model: the state hash before (prev) and after (after) each history item; the state at position p is after(items[p-1]), or prev(items[0]) at 0
    const M = { prev: new WeakMap(), after: new WeakMap(), h0: null };
    const expectAt = (p) => { const it = S.hist.items; if (p <= 0) return it.length ? (M.prev.get(it[0]) ?? null) : M.h0; const v = M.after.get(it[p - 1]); return v === undefined ? null : v; };
    let cur = stateOf(); M.h0 = S.hist.items.length ? null : cur; st.checks++;
    const last = [], N = n === 1 ? STEPS1 : STEPS2; let failed = false;
    const fail = (i, kind, p, e) => { failed = true; const f = { seed, phase: n, step: i, op: kind, params: p, error: e && e.message ? e.message : String(e), detail: (e && e.fuzz) || null, stack: msg(e), histPos: S.hist.pos, histLen: S.hist.items.length, histLabels: S.hist.items.map(it => it.label), side: doc() && doc().side, mirrorLink: !!(doc() && doc().mirrorLink), last: last.slice() };
      sr.failures.push(f); result.failures++; log('FAIL seed', seed, 'phase', n, 'step', i, kind, JSON.stringify(p), '|', f.error, f.detail ? JSON.stringify(f.detail) : '');
      try { if (S.float) S.cancelFloat(); } catch (e2) { /* best effort */ } try { closeModals(); } catch (e2) { /* best effort */ } S.maskEdit = false; };
    const histStep = async (kind, p) => {
      if (kind === 'jump') { const target = Math.round(p.to * S.hist.items.length); S.histJump(target); const h = stateOf(); st.checks++; const exp = expectAt(S.hist.pos);
        if (S.hist.pos !== target) throw failErr('jump landed on ' + S.hist.pos + ' instead of ' + target);
        if (exp !== null && h !== exp) throw failErr('jump to position ' + target + ' gives a different state', { exp, got: h }); cur = h; return; }
      for (let j = 0; j < p.n; j++) { const pos0 = S.hist.pos, len0 = S.hist.items.length; await S.cmd(kind); await wait(5); const h = stateOf(); st.checks++; const pos = S.hist.pos;
        const moved = kind === 'undo' ? pos0 > 0 : pos0 < len0, want = moved ? pos0 + (kind === 'undo' ? -1 : 1) : pos0;
        if (pos !== want || S.hist.items.length !== len0) throw failErr(kind + ' moved the history from ' + pos0 + '/' + len0 + ' to ' + pos + '/' + S.hist.items.length);
        const exp = moved ? expectAt(pos) : cur; if (exp !== null && h !== exp) throw failErr(kind + ' ' + (j + 1) + ' of ' + p.n + ' to position ' + pos + ' gives a different state', { exp, got: h, label: S.hist.items[kind === 'undo' ? pos : pos - 1] && S.hist.items[kind === 'undo' ? pos : pos - 1].label });
        cur = h; } };
    const plainStep = async (kind, p) => { const set0 = new Set(S.hist.items), pos0 = S.hist.pos;
      await timeout(ops[kind].run(p), OP_MS * SLOW, kind); await wait(5);
      const h = stateOf(); st.checks++; const items = S.hist.items, pos = S.hist.pos, fresh = items.filter(it => !set0.has(it));
      if (!fresh.length) { if (pos !== pos0) throw failErr('the history position moved from ' + pos0 + ' to ' + pos + ' without a new step');
        if (h !== cur) throw failErr('the state changed without a history step', { exp: cur, got: h }); return; }
      const k = fresh.length; if (items.length !== pos || items.slice(pos - k, pos).some((it, j) => it !== fresh[j])) throw failErr('the new steps are not the top of the history (' + k + ' new, pos ' + pos + ' of ' + items.length + ')');
      if (k > 1) st.multiStep++; if (pos !== pos0 + k) st.trimmed++;
      fresh.forEach((it, j) => { M.prev.set(it, j === 0 ? cur : null); M.after.set(it, j === k - 1 ? h : null); });
      st.pushed += k; cur = h; };
    // save + reopen: same state, an empty history; the model starts again from that state
    const reopenStep = async (kind, p) => { await timeout(ops[kind].run(p), OP_MS * 2 * SLOW, kind); await wait(5); const h = stateOf(); st.checks++;
      if (S.hist.items.length || S.hist.pos) throw failErr('the reopened project has ' + S.hist.items.length + ' history steps');
      // a project file does not keep the selection: the reopened document has none, everything else must be the same
      const noSel = (x) => x.replace(/^(L:\d+\/\d+\/)\S+ (R:\d+\/\d+\/)\S+/, '$1- $2-');
      if (noSel(h) !== noSel(cur) || !/^L:\d+\/\d+\/none R:\d+\/\d+\/none /.test(h)) throw failErr('the reopened project gives a different state', { exp: cur, got: h }); M.h0 = h; cur = h; st.reopened = (st.reopened || 0) + 1; };
    for (let i = 0; i < N && !failed; i++) {
      let kind = '?', p = null;
      try { kind = pickKind(rnd, ops); p = ops[kind].gen(); last.push({ i, kind, p }); if (last.length > 12) last.shift(); st.ops[kind] = (st.ops[kind] || 0) + 1;
        S.syncMirror(); blurActive();
        if (ops[kind].hist) await histStep(kind, p); else if (ops[kind].reopen) await reopenStep(kind, p); else await plainStep(kind, p);
        const inv = invariants(); if (inv.length) throw failErr('invariant broken: ' + inv.join('; '));
        st.maxItems = Math.max(st.maxItems, S.hist.items.length); st.steps = i + 1;
      } catch (e) { fail(i, kind, p, e); }
      if ((i + 1) % 10 === 0 && !failed) log('seed', seed, 'phase', n, 'step', i + 1, 'pos', S.hist.pos, '/', S.hist.items.length, 'layers', doc().faces.L.layers.length, doc().faces.R.layers.length);
    }
    // phase 2 ends with a walk: undo down to the oldest step, check, then redo back to where it was; the state must be the one before the walk
    if (n === 2 && !failed) { const i = N; try { const h0 = stateOf(), p0 = S.hist.pos, len = S.hist.items.length; last.push({ i, kind: 'walk', p: { from: p0, len } });
        while (S.hist.pos > 0) { const q = S.hist.pos; await S.cmd('undo'); if (S.hist.pos !== q - 1) throw failErr('undo stuck at ' + q); }
        const inv = invariants(); if (inv.length) throw failErr('invariant broken at the oldest step: ' + inv.join('; '));
        const hOld = stateOf(), e0 = expectAt(0); st.checks++; if (e0 !== null && hOld !== e0) throw failErr('the oldest step gives a different state', { exp: e0, got: hOld });
        while (S.hist.pos < p0) { const q = S.hist.pos; await S.cmd('redo'); if (S.hist.pos !== q + 1) throw failErr('redo stuck at ' + q); }
        const inv2 = invariants(); if (inv2.length) throw failErr('invariant broken after the walk back: ' + inv2.join('; '));
        const h1 = stateOf(); st.checks++; if (h1 !== h0) throw failErr('undo to the oldest step and redo back gives a different state', { exp: h0, got: h1 }); st.walk = { from: p0, len, ok: true };
      } catch (e) { fail(i, 'walk', null, e); } }
    st.ms = Math.round(performance.now() - t0); st.failed = failed;
    log('seed', seed, 'phase', n, failed ? 'FAILED' : 'ok', 'steps', st.steps, 'pushed', st.pushed, 'checks', st.checks, 'maxItems', st.maxItems, 'in', st.ms, 'ms', '| ops', JSON.stringify(st.ops));
    return st; };

  // ---- leak point: the document closed, scratch released, gc twice; the ledger then ----
  const settleLedger = async () => { Stroke.release(); releaseScratch(); gc(); await wait(100); gc(); await wait(800); gc(); await wait(200);
    const L = memLedger(), tags = {}; for (const [k, t] of Object.entries(L.tags || {})) if (t.count) tags[k] = { count: t.count, MB: Math.round(t.bytes / MB * 10) / 10 }; return { bytes: L.bytes, MB: Math.round(L.bytes / MB * 10) / 10, count: L.count, tags }; };
  // closed: right after S.showHome(); cleared: after the layer and option panels were rebuilt with no document (the home screen does not rebuild them,
  // so their DOM closures may still point at the closed document's layers). The growth check uses 'cleared'; 'closed' is reported for diagnosis
  // the piece of the last Copy / Cut (S.clip) outlives the document by design (it feeds Paste in the next one): it is let go before the count
  const leakPoint = async () => { await S.showHome(); await wait(200); S.clip = null; const closed = await settleLedger();
    try { S.refreshLayers(); } catch (e) { /* no panel */ } await wait(50); const layersOnly = await settleLedger();
    try { S.refreshOptions(); } catch (e) { /* no panel */ } await wait(50); const cleared = await settleLedger();
    return { ...cleared, closed, layersRebuiltMB: layersOnly.MB }; };

  try {
    log('start', PERF.mode, NOGPU ? '| no GPU' : '', '| seeds', SEEDS.join(','), '| steps', STEPS1, '+', STEPS2);
    // the idle release would run at a time the seed does not decide: it is held off and run as a seeded operation instead
    PERF.idleMs = 1e9;
    TMP = (await api.user.path()) + '\\fuzz-reopen.kskin';
    let base = null;
    for (const seed of SEEDS) { const sr = { seed, phase1: null, phase2: null, leak: null, failures: [] }; result.seeds.push(sr);
      for (const n of [1, 2]) { try { sr['phase' + n] = await phase(seed, n, sr); } catch (e) { sr.failures.push({ seed, phase: n, step: -1, op: 'setup', error: msg(e) }); result.failures++; log('ERROR seed', seed, 'phase', n, msg(e)); try { closeModals(); } catch (e2) { /* best effort */ } } }
      try { sr.leak = await leakPoint(); log('seed', seed, 'ledger just closed', sr.leak.closed.MB, 'MB', sr.leak.closed.count, 'canvases', JSON.stringify(sr.leak.closed.tags), '| layers panel rebuilt', sr.leak.layersRebuiltMB, 'MB | both panels rebuilt', sr.leak.MB, 'MB', sr.leak.count, 'canvases', JSON.stringify(sr.leak.tags));
        if (base === null) base = sr.leak; else { const slack = (result.W || 0) * (result.H || 0) * 4; sr.leak.growth = sr.leak.bytes - base.bytes;
          if (sr.leak.growth > slack) { sr.failures.push({ seed, phase: 'leak', step: -1, op: 'leak', error: 'ledger grew by ' + Math.round(sr.leak.growth / MB * 10) / 10 + ' MB since seed ' + SEEDS[0] + ' (slack ' + Math.round(slack / MB * 10) / 10 + ' MB)', detail: { base: base.tags, now: sr.leak.tags } }); result.failures++; log('LEAK seed', seed, 'growth', sr.leak.growth); } }
      } catch (e) { sr.failures.push({ seed, phase: 'leak', step: -1, op: 'leak', error: msg(e) }); result.failures++; }
    }
  } catch (e) {
    result.errors.push(msg(e)); log('ERROR', msg(e));
  } finally {
    try { if (TMP) await api.fs.del(TMP); } catch (e) { /* best effort */ }
    clearTimeout(guard); finish();
  }
}
