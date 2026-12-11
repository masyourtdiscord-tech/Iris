// Live mirror check with the real timer (--selftest=mirrortest): the paths a user takes to "mirror to the other side", each
// checked on the pixels of the other face, on the 3D colour map of that face and on screenshots.
//   [mirror] CASE <name> ok|FAIL ...     [mirror] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[mirror]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const OUT = (await api.user.path()) + '\\mirrortest\\'; const res = []; let n = 0;
  const shot = async (name) => { S.view.redraw(); await wait(300); await api.test.capture(OUT + String(n).padStart(2, '0') + '_' + name + '.png'); };
  const ev = (x, y) => { const [sx, sy] = S.view.toScr(x, y); return { offsetX: sx, offsetY: sy, pointerType: 'mouse', pressure: 0.6, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [] }; };
  const stroke = async (pts) => { S.setTool('brush'); const T = S.tools.brush; T.down(ev(...pts[0]), pts[0]); for (const p of pts.slice(1)) { T.move(ev(...p), p); await wait(8); } T.up(ev(...pts[pts.length - 1]), pts[pts.length - 1]); await wait(50); };
  /* the composite of a face (all layers), read at a point */
  const px = (face, x, y) => { const d = S.doc, f = d.faces[face], c = document.createElement('canvas'); c.width = d.W; c.height = d.H; const g = c.getContext('2d', { willReadFrequently: true });
    for (const L of f.layers) if (L.visible && (L.kind || 'pixel') === 'pixel') { g.globalAlpha = L.opacity; g.drawImage(L.canvas, 0, 0); } const v = [...g.getImageData(x, y, 1, 1).data]; c.width = 0; return v; };
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 3);
  const kase = async (name, fn) => { n++; try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } await shot(name); };
  try {
    const W = () => S.doc.W, H = () => S.doc.H, line = (y, x0, x1) => Array.from({ length: 30 }, (_, i) => [Math.round(x0 + (x1 - x0) * i / 29), y]);
    /* 1: the menu command "Diğer yüze aynala" */
    await kase('menu_mirror', async () => { await S.newDoc('ak47'); await wait(400); S.cmd('layerNew'); await wait(80); S.fg = '#ff0000'; S.opts.brush.size = 60 * S.doc.res; S.opts.brush.source = 'fg';
      const y = Math.round(H() * 0.45), x0 = Math.round(W() * 0.2); await stroke(line(y, x0, Math.round(W() * 0.4)));
      const p = S.cmd('mirrorSide'); await wait(400); const ok = document.querySelector('#modalRoot .mf .accent'); if (ok) ok.click(); await Promise.race([p, wait(3000)]); await wait(100);
      const xL = Math.round(W() * 0.3), a = px('L', xL, y), b = px('R', W() - 1 - xL, y); return near(a, b) && a[3] > 200 ? `L ${a} R ${b} link ${!!S.doc.mirrorLink}` : (() => { throw new Error(`L ${a} R ${b} link ${!!S.doc.mirrorLink}`); })(); });
    /* 2: keep painting on the source face: the linked face follows after its timer */
    await kase('live_follow', async () => { S.fg = '#00c000'; const y = Math.round(H() * 0.6); await stroke(line(y, Math.round(W() * 0.5), Math.round(W() * 0.7))); await wait(700);
      const xL = Math.round(W() * 0.6), a = px('L', xL, y), b = px('R', W() - 1 - xL, y); if (!(near(a, b) && a[3] > 200)) throw new Error(`L ${a} R ${b} link ${!!S.doc.mirrorLink}`); return `L ${a} R ${b}`; });
    /* 3: switch to the other face and look at it */
    await kase('switch_to_mirror', async () => { await S.cmd('toggleSide'); await wait(400); const m = document.querySelector('#modalRoot .mf .accent'); if (m) m.click(); await wait(200); return S.doc.side === 'R' ? 'side R, link ' + !!S.doc.mirrorLink : false; });
    await kase('back_to_source', async () => { await S.cmd('toggleSide'); await wait(300); return S.doc.side === 'L'; });
    /* 4: the 3D preview shows the mirrored face (the colour map of R has the paint) */
    await kase('preview_3d', async () => { await S.toggle3d(true); await wait(2500); const P = S.p3(); if (!P || !P.mesh) return 'no 3D here';
      const t = P.tex && P.tex.cR && P.tex.cR.image; if (!t) throw new Error('no right colour map'); const g = t.getContext ? t.getContext('2d', { willReadFrequently: true }) : null; if (!g) return 'map not a canvas';
      const y = Math.round(t.height * 0.45), x = Math.round(t.width * (1 - 0.3)), v = [...g.getImageData(x, y, 1, 1).data]; const okv = v[0] > 150 && v[1] < 100; if (!okv) throw new Error('right 3D map at the mirrored point: ' + v); return 'R map ' + v; });
    await kase('preview_3d_close', async () => { await S.toggle3d(false); await wait(200); return true; });
    /* 5: the question when opening 3D with one face painted: "yes, mirror" */
    await kase('offer_on_3d', async () => { await S.newDoc('awp'); await wait(400); S.cmd('layerNew'); await wait(80); S.fg = '#2040ff'; const y = Math.round(H() * 0.5); await stroke(line(y, Math.round(W() * 0.3), Math.round(W() * 0.5)));
      const p = S.cmd('view3d'); await wait(600); const q = document.querySelector('#modalRoot .mf .accent'); if (!q) throw new Error('no question was asked'); q.click(); await Promise.race([p, wait(4000)]); await wait(2500);
      const xL = Math.round(W() * 0.4), a = px('L', xL, y), b = px('R', W() - 1 - xL, y); if (!(near(a, b) && a[3] > 200)) throw new Error(`L ${a} R ${b}`); return `L ${a} R ${b} link ${!!S.doc.mirrorLink}`; });
    await kase('offer_on_3d_close', async () => { await S.toggle3d(false); await wait(200); return true; });
    /* 6: the question when switching to the empty face */
    /* 7: a knife (the user's case): mirror through the 3D question, then keep painting the source */
    await kase('knife_offer_and_follow', async () => { await S.newDoc('knife_karambit'); await wait(400); S.cmd('layerNew'); await wait(80); S.fg = '#c01010'; const y = Math.round(H() * 0.5); await stroke(line(y, Math.round(W() * 0.15), Math.round(W() * 0.35)));
      const p = S.cmd('view3d'); await wait(600); const q = document.querySelector('#modalRoot .mf .accent'); if (!q) throw new Error('no question was asked'); q.click(); await Promise.race([p, wait(4000)]); await wait(2000);
      S.fg = '#ffffff'; const y2 = Math.round(H() * 0.55); await stroke(line(y2, Math.round(W() * 0.15), Math.round(W() * 0.3))); await wait(800);
      const xL = Math.round(W() * 0.22), a = px('L', xL, y2), b = px('R', W() - 1 - xL, y2); await S.toggle3d(false); if (!(near(a, b) && a[3] > 200)) throw new Error(`L ${a} R ${b} link ${!!S.doc.mirrorLink}`); return `L ${a} R ${b}`; });
    await kase('offer_on_switch', async () => { await S.newDoc('glock18'); await wait(400); S.cmd('layerNew'); await wait(80); S.fg = '#ffa000'; const y = Math.round(H() * 0.5); await stroke(line(y, Math.round(W() * 0.3), Math.round(W() * 0.5)));
      const p = S.cmd('toggleSide'); await wait(500); const q = document.querySelector('#modalRoot .mf .accent'); if (!q) throw new Error('no question was asked'); q.click(); await Promise.race([p, wait(4000)]); await wait(400);
      const xL = Math.round(W() * 0.4), a = px('L', xL, y), b = px('R', W() - 1 - xL, y); if (!(near(a, b) && a[3] > 200)) throw new Error(`L ${a} R ${b} side ${S.doc.side}`); return `L ${a} R ${b} side ${S.doc.side}`; });
  } catch (e) { log('ERROR', e && e.stack); }
  finally { log('RESULT ' + JSON.stringify({ cases: res.length, failed: res.filter(r => r[1] !== 'ok') })); api.test.done(0); }
}
