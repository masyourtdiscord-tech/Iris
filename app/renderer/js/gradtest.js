// Check of the bucket's tinted pattern fill and the gradient options (--selftest=gradtest): five kinds, repeat, mirrored repeat,
// grain, blend mode, reversed hard stops, the random and the recent-colours gradients.
//   [grad] CASE <name> ok|FAIL ...     [grad] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
import { drawGradient } from './tools.js';
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[grad]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const OUT = (await api.user.path()) + '\\gradtest\\'; const res = []; let n = 0;
  const shot = async (name) => { if (S.doc) S.view.redraw(); await wait(250); await api.test.capture(OUT + String(n).padStart(2, '0') + '_' + name + '.png'); };
  const kase = async (name, fn) => { n++; try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } await shot(name); };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const ev = (x, y) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.6, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [] }; };
  const px = (L, x, y) => [...L.ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data];
  const near = (a, b, t = 6) => a.every((v, i) => Math.abs(v - b[i]) <= t);
  const drag = async (a, b) => { S.setTool('gradient'); const T = S.tools.gradient; T.down(ev(...a), a); T.move(ev(...b), b); await wait(10); T.up(ev(...b), b); await wait(80); };
  const fresh = async () => { S.cmd('layerNew'); await wait(60); return S.doc.layer; };
  try {
    await S.newDoc('ak47'); await wait(500); const W = S.doc.W, H = S.doc.H, C = [W / 2, H / 2];

    await kase('bucket_tint', async () => { const tile = document.createElement('canvas'); tile.width = tile.height = 8; const tg = tile.getContext('2d'); tg.fillStyle = '#ffffff'; tg.fillRect(0, 0, 4, 8);
      S.pattern = { tile, name: 'test' }; const L = await fresh(); Object.assign(S.opts.bucket, { target: 'sel', source: 'tint', patScale: 100, opacity: 100 }); S.fg = '#ff0000'; S.setTool('bucket');
      S.tools.bucket.down(ev(...C), C); await wait(100); const a = px(L, 1, 1), b = px(L, 5, 1); must(near(a, [255, 0, 0, 255]), 'white part tinted ' + a); must(b[3] === 0, 'clear part stays clear ' + b);
      S.opts.bucket.source = 'pattern'; const L2 = await fresh(); S.tools.bucket.down(ev(...C), C); await wait(100); must(near(px(L2, 1, 1), [255, 255, 255, 255]), 'plain pattern stays white ' + px(L2, 1, 1));
      S.opts.bucket.source = 'fg'; return `tint ${a} clear ${b}`; });

    for (const kind of ['linear', 'radial', 'reflected', 'angle', 'diamond']) await kase('kind_' + kind, async () => { const L = await fresh();
      Object.assign(S.opts.gradient, { kind, colors: 'rainbow', repeat: 1, mirror: false, noise: 0, reverse: false, partLock: false, opacity: 100, blendMode: 'source-over' });
      await drag(C, [C[0] + W * 0.2, C[1]]); const s = [[C[0], C[1]], [C[0] + W * 0.1, C[1]], [C[0] - W * 0.15, C[1] + H * 0.2], [C[0], C[1] - H * 0.3], [10, 10]].map(p => px(L, ...p));
      must(s.every(v => v[3] === 255), 'filled ' + JSON.stringify(s)); const distinct = new Set(s.map(v => v.slice(0, 3).join(','))).size; must(distinct >= 3, 'colours ' + distinct);
      if (kind === 'diamond' || kind === 'radial') must(near(s[0], [255, 0, 64, 255], 12) && near(s[4], [255, 43, 214, 255], 12), 'centre / outside ' + s[0] + ' / ' + s[4]);
      L.visible = false; return `${distinct} colours`; });

    await kase('repeat_mirror_noise', async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 4; const g = c.getContext('2d');
      const st = [[0, '#000000'], [1, '#ffffff']], at = (x) => [...g.getImageData(x, 1, 1, 1).data];
      drawGradient(g, 400, 4, [0, 2], [400, 2], { kind: 'linear', repeat: 4 }, st); const r = [at(1)[0], at(98)[0], at(101)[0]]; must(r[0] < 10 && r[1] > 240 && r[2] < 20, 'repeat saw ' + r);
      drawGradient(g, 400, 4, [0, 2], [400, 2], { kind: 'linear', repeat: 4, mirror: true }, st); const m = [at(98)[0], at(102)[0], at(198)[0]]; must(m[0] > 240 && m[1] > 240 && m[2] < 15, 'mirror ' + m);
      drawGradient(g, 400, 4, [0, 2], [400, 2], { kind: 'linear', noise: 60 }, [[0, '#808080'], [1, '#808080']]); const v = new Set(); for (let x = 0; x < 400; x += 7) v.add(at(x)[0]); must(v.size > 5, 'grain values ' + v.size);
      return `saw ${r} mirror ${m} grain ${v.size}`; });

    await kase('reverse_hard_stops', async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 2; const g = c.getContext('2d'), at = (x) => [...g.getImageData(x, 0, 1, 1).data];
      drawGradient(g, 400, 2, [0, 1], [400, 1], { kind: 'linear', reverse: true }, S.gradientStops('camo')); const a = at(40), b = at(360);
      must(near(a, [0x3e, 0x2f, 0x1c, 255]) && near(b, [0x2f, 0x3b, 0x1f, 255]), `reversed bands ${a} / ${b}`); return 'ok'; });

    await kase('blend_multiply', async () => { const L = await fresh(); L.ctx.fillStyle = '#ff0000'; L.ctx.fillRect(0, 0, W, H); L.touch(); S.fg = '#ffffff'; S.bg = '#000000';
      Object.assign(S.opts.gradient, { kind: 'linear', colors: 'fgbg', repeat: 1, noise: 0, blendMode: 'multiply' }); await drag([0, C[1]], [W, C[1]]);
      const a = px(L, 2, C[1]), b = px(L, W - 3, C[1]); must(near(a, [255, 0, 0, 255], 8) && b[0] < 12, `multiply ${a} → ${b}`); S.opts.gradient.blendMode = 'source-over'; L.visible = false; return `${a} → ${b}`; });

    await kase('random_and_recent', async () => { S.cmd('gradientRandom'); await wait(100); must(S.opts.gradient.colors === 'random', 'selected ' + S.opts.gradient.colors); const st = S.gradientStops('random'); must(st.length >= 3 && st.length <= 6, 'stops ' + st.length);
      const sel = [...document.querySelectorAll('#opts select, .opts select, select')].find(s => [...s.options].some(o => o.value === 'random')); must(sel && sel.value === 'random', 'options show it');
      S.recentColors = ['#ff0000', '#00ff00', '#0000ff']; const rs = S.gradientStops('recent'); must(rs.length === 3 && rs[1][0] === 0.5, 'recent ' + JSON.stringify(rs));
      Object.assign(S.opts.gradient, { kind: 'angle', colors: 'random', repeat: 3, mirror: true, noise: 15 }); const L = await fresh(); await drag(C, [C[0] + 300, C[1] - 200]); L.visible = true;
      return `${st.length} random stops, ${rs.length} recent`; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
