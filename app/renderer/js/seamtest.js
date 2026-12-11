// Check of Dikişleri Eşitle (--selftest=seamtest): two sides painted differently show a seam on the model's top; after the command
// the edge band matches (L at u equals R at 1 - u on the silhouette edge), the inside keeps its paint, undo takes both layers away.
//   [seam] CASE <name> ok|FAIL ...     [seam] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[seam]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const OUT = (await api.user.path()) + '\\seamtest\\'; const res = []; let n = 0;
  const shot = async (name) => { if (S.doc) S.view.redraw(); await wait(300); await api.test.capture(OUT + String(n).padStart(2, '0') + '_' + name + '.png'); };
  const kase = async (name, fn) => { n++; try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } await shot(name); };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const comp = (face) => { const d = S.doc, f = d.faces[face], c = document.createElement('canvas'); c.width = d.W; c.height = d.H; const g = c.getContext('2d', { willReadFrequently: true });
    for (const L of f.layers) if (L.visible && (L.kind || 'pixel') === 'pixel') { g.globalAlpha = L.opacity; g.drawImage(L.canvas, 0, 0); } return g; };
  const at = (g, x, y) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data];
  const near = (a, b, t = 10) => a.every((v, i) => Math.abs(v - b[i]) <= t);
  /* first silhouette row from the top in column x of a face's template */
  const edgeY = (face, x) => { const d = S.doc, m = d.tpl[face].mask, c = document.createElement('canvas'); c.width = d.W; c.height = d.H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(m, 0, 0, d.W, d.H);
    const col = g.getImageData(Math.round(x), 0, 1, d.H).data; for (let y = 0; y < d.H; y++) if (col[y * 4 + 3] > 200) return y; return -1; };
  const topView = async () => { const P = S.p3(); if (!P || !P.box) return; const b = P.box, c = [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2], r = Math.max(b.max.z - b.min.z, b.max.y - b.min.y);
    P.camera.position.set(c[0] + r * 0.35, c[1] + r * 1.1, c[2]); P.controls.target.set(...c); P.controls.update(); P.need = true; await wait(600); };
  try {
    await S.newDoc('ak47'); await wait(500); const d = S.doc, W = d.W, H = d.H, x = Math.round(W * 0.45), xr = W - 1 - x;
    /* L: red and yellow stripes, R: green (two very different edges) */
    /* painted straight into each side's top layer (switching sides would ask about mirroring the empty side) */
    const top = (s) => { const f = d.faces[s]; return f.layers[f.layers.length - 1]; };
    { const Lt = top('L'), g = Lt.ctx; for (let i = 0; i < W; i += 40) { g.fillStyle = (i / 40) % 2 ? '#ffd000' : '#e01010'; g.fillRect(i, 0, 40, H); } Lt.touch(); }
    { const Rt = top('R'), g = Rt.ctx; g.fillStyle = '#10a040'; g.fillRect(0, 0, W, H); Rt.touch(); }
    S.doc.edits.L++; S.doc.edits.R++; S.faceRev.L++; S.faceRev.R++;
    const yL = edgeY('L', x), yR = edgeY('R', xr); log('edge rows', yL, yR);

    await kase('before_differs', async () => { must(yL > 0 && yR > 0, 'edges ' + yL + ' ' + yR); const a = at(comp('L'), x, yL + 1), b = at(comp('R'), xr, yR + 1); must(!near(a, b, 30), `already equal ${a} / ${b}`);
      await S.toggle3d(true); await wait(2500); await topView(); return `L ${a} R ${b}`; });

    let layersL = 0, layersR = 0;
    await kase('match', async () => { layersL = d.faces.L.layers.length; layersR = d.faces.R.layers.length; const p = S.seamMatch(); await wait(300); const ok = document.querySelector('#modalRoot .mf .accent'); must(ok, 'dialog'); ok.click(); await p; await wait(400);
      must(d.faces.L.layers.length === layersL + 1 && d.faces.R.layers.length === layersR + 1, 'one layer per side'); const gL = comp('L'), gR = comp('R');
      const a = at(gL, x, yL + 1), b = at(gR, xr, yR + 1); must(near(a, b, 14), `edge L ${a} vs R ${b}`);
      const deepL = at(gL, x, yL + 120), deepR = at(gR, xr, yR + 120); must(near(deepR, [16, 160, 64, 255], 14), 'R inside kept ' + deepR);
      await topView(); return `edge ${a} = ${b}; inside L ${deepL} R ${deepR}`; });

    await kase('undo', async () => { await S.cmd('undo'); await wait(200); must(d.faces.L.layers.length === layersL && d.faces.R.layers.length === layersR, 'both layers gone'); await S.cmd('redo'); await wait(200); must(d.faces.L.layers.length === layersL + 1, 'redo'); return 'ok'; });

    await kase('use_left_edge', async () => { await S.cmd('undo'); await wait(150); const p = S.seamMatch(); await wait(300); const sel = document.querySelector('#modalRoot select'); sel.value = 'L'; sel.dispatchEvent(new Event('change')); document.querySelector('#modalRoot .mf .accent').click(); await p; await wait(400);
      const gL = comp('L'), gR = comp('R'), a = at(gL, x, yL + 1), b = at(gR, xr, yR + 1); must(near(a, b, 14) && (near(a, [224, 16, 16, 255], 30) || near(a, [255, 208, 0, 255], 30)), `left colours on both ${a} / ${b}`); await topView(); return `${a} / ${b}`; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
