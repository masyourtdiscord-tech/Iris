// Check of the fold over top / bottom faces (--selftest=foldtest): with a cell pattern on both sides the model's top is pictured
// (top view, angled view); 3D painting on the top lands inside the silhouette, folded into the page instead of on the edge row; the
// Roblox OBJ gives flat top faces a real UV area (before, all their corners sat on one row) and stays a valid OBJ.
//   [fold] CASE <name> ok|FAIL ...     [fold] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
import { foldData, foldDv, foldWeight } from './fold.js';
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[fold]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const OUT = (await api.user.path()) + '\\foldtest\\'; const res = []; let n = 0;
  const shot = async (name) => { await wait(400); await api.test.capture(OUT + String(n).padStart(2, '0') + '_' + name + '.png'); };
  const kase = async (name, fn) => { n++; try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const view = async (up, side) => { const P = S.p3(), b = P.box, c = [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2], r = b.max.z - b.min.z;
    P.camera.position.set(c[0] + r * side, c[1] + r * up, c[2] + r * 0.05); P.controls.target.set(...c); P.controls.update(); P.need = true; await wait(700); };
  try {
    for (const gid of ['ak47', 'deagle']) {
      await S.newDoc(gid); await wait(500); const d = S.doc, W = d.W, H = d.H;
      /* light blue with white cells on both sides, painted straight into each side's top layer (switching sides would ask about mirroring) */
      for (const s of ['L', 'R']) { const f = d.faces[s], Lt = f.layers[f.layers.length - 1], g = Lt.ctx, cs = Math.round(H / 14); g.fillStyle = '#bfe3f2'; g.fillRect(0, 0, W, H); g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(3, cs / 9);
        for (let y = 0, row = 0; y < H + cs; y += cs * 0.75, row++) for (let x = (row % 2) * cs * 0.87; x < W + cs; x += cs * 1.73) { g.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; g.lineTo(x + Math.cos(a) * cs * 0.55, y + Math.sin(a) * cs * 0.55); } g.closePath(); g.stroke(); }
        Lt.touch(); d.edits[s]++; S.faceRev[s]++; }
      await S.toggle3d(true); await wait(2500);
      /* close-ups of the top straight from the 3D view, before (kFold 0, the old stretched top) and after */
      const cap = async (name) => { const P = S.p3(); P.need = true; await wait(500); const url = P.capture(), bin = atob(url.split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); await api.fs.write(OUT + gid + '_' + name + '.png', u8); };
      const close = async () => { const P = S.p3(), b = P.box, r = b.max.z - b.min.z, c = [(b.min.x + b.max.x) / 2, b.min.y + (b.max.y - b.min.y) * 0.72, b.min.z + r * 0.45];
        P.camera.position.set(c[0] + r * 0.07, c[1] + r * 0.16, c[2] - r * 0.02); P.controls.target.set(...c); P.controls.update(); P.need = true; await wait(600); };
      await kase(gid + '_top_view', async () => { const P = S.p3(); await view(1.0, 0.12); await shot(gid + '_top'); await close();
        P.U.kFold.value = 0; await cap('close_before'); P.U.kFold.value = 1; await cap('close_after'); await view(1.0, 0.04); P.U.kFold.value = 0; await cap('top_before'); P.U.kFold.value = 1; await cap('top_after'); return 'pictured'; });
      await kase(gid + '_paint_on_top', async () => { await view(1.0, 0.02); const P = S.p3(), rc = P.renderer.domElement.getBoundingClientRect();
        const masks = {}; for (const s of ['L', 'R']) { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(d.tpl[s].mask, 0, 0, W, H); masks[s] = g.getImageData(0, 0, W, H).data; }
        const inside = (s, x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < W && y < H && masks[s][(y * W + x) * 4 + 3] > 127; };
        /* depth below the top edge of the silhouette in that column */
        const depth = (s, x, y) => { x = Math.round(x); let e = 0; while (e < H && masks[s][(e * W + x) * 4 + 3] <= 127) e++; return y - e; };
        let tops = 0, ok = 0, deepNew = [], deepOld = [];
        for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const hit = P.pick(rc.left + rc.width * (0.05 + 0.9 * i / 39), rc.top + rc.height * (0.05 + 0.9 * j / 39)); if (!hit || hit.n.y < 0.9) continue; tops++;
          const a = S.hitToDoc(hit); if (inside(a.side, a.p[0], a.p[1])) ok++; deepNew.push(depth(a.side, a.p[0], a.p[1]));
          const old = S.hitToDoc({ ...hit, ax: null, n: { x: hit.n.x >= 0 ? 1 : -1, y: 0, z: 0 } }); deepOld.push(depth(old.side, old.p[0], old.p[1])); }
        const med = (a) => a.slice().sort((p, q) => p - q)[a.length >> 1] || 0; must(tops >= 20, 'top hits ' + tops);
        must(ok / tops >= 0.9, `inside ${ok}/${tops}`); must(med(deepNew) > med(deepOld) + 3, `depth new ${med(deepNew)} old ${med(deepOld)}`);
        return `${tops} top hits, ${ok} inside; median depth below the edge ${med(deepNew)} px (was ${med(deepOld)} px)`; });
      await kase(gid + '_roblox', async () => { const dir = OUT + gid + '_roblox'; const rob = await S.exportRoblox(dir, 5); const txt = new TextDecoder().decode(await api.fs.read(dir + '\\' + gid + '_roblox.obj'));
        const V = [], T = [], N = []; let flat = 0, spread = 0, faces = 0, bad = 0;
        for (const ln of txt.split('\n')) { if (ln.startsWith('v ')) V.push(ln.split(' ').slice(1).map(Number)); else if (ln.startsWith('vt ')) T.push(ln.split(' ').slice(1).map(Number)); else if (ln.startsWith('vn ')) N.push(ln.split(' ').slice(1).map(Number));
          else if (ln.startsWith('f ')) { faces++; const ix = ln.split(' ').slice(1).map(s => +s.split('/')[0] - 1); if (ix.some(k => !(k >= 0 && k < V.length && k < T.length && k < N.length))) { bad++; continue; }
            if (ix.every(k => N[k][1] > 0.9)) { const xs = ix.map(k => V[k][0]), w = Math.max(...xs) - Math.min(...xs); if (w < 0.02) continue; flat++; const vs = ix.map(k => T[k][1]); if (Math.max(...vs) - Math.min(...vs) > 0.0005) spread++; } } }
        must(bad === 0, bad + ' faces point at missing vertices'); must(faces === rob.tris, `faces ${faces} vs ${rob.tris}`); must(flat > 10 && spread / flat >= 0.8, `top faces with a UV area ${spread}/${flat}`);
        return `${rob.parts} parts, ${rob.tris} triangles; ${spread}/${flat} flat top faces have a UV area`; });
      await S.toggle3d(false); await wait(300);
    }
    /* AWP: the inner floor of the scope's front bell looks up but sits low in the scope; folded down it read the barrel below it on
       the page (painting the scope's inside painted the barrel). It must fold up into the scope now. Barrel top y 5.0, bell floor y 5.9..6.2. */
    await kase('awp_scope_inside', async () => {
      await S.newDoc('awp'); await wait(500); const d = S.doc, W = d.W, H = d.H, meta = d.meta; must(meta.id === 'awp', 'no AWP template');
      const buf = await api.guns.model('awp'), dv = new DataView(buf), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true); let o = 12;
      const P = new Float32Array(buf, o, nv * 3); o += nv * 12; const N = new Int8Array(buf, o, nv * 3); o += nv * 3; o += (4 - (nv * 3) % 4) % 4; const I = new Uint32Array(buf.slice(o, o + ni * 4));
      let xmin = Infinity, xmax = -Infinity; for (let i = 0; i < nv; i++) { const x = P[i * 3]; if (x < xmin) xmin = x; if (x > xmax) xmax = x; }
      const cx = (xmin + xmax) / 2, { XS, RB } = foldData(P, I, cx), hy = meta.y[1] - meta.y[0];
      let floor = 0, low = 0, lowOld = 0;
      for (let i = 0; i < nv; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], ny = N[i * 3 + 1] / 127; if (ny < 0.3 || z < 12 || z > 14.5 || y < 5.6 || y > 6.6 || Math.abs(x - cx) > 0.6) continue; floor++;
        const k = foldWeight(N[i * 3] / 127), yNew = y - foldDv(XS[i], x, cx, ny, k, hy, y, RB[i * 2], RB[i * 2 + 1]) * hy, yOld = y - foldDv(XS[i], x, cx, ny, k, hy) * hy; if (yNew < 5.3) low++; if (yOld < 5.3) lowOld++; }
      must(floor >= 10, 'bell floor vertices ' + floor); must(low === 0, `${low}/${floor} still read the barrel`);
      /* picture: barrel band red on both pages, the rest grey; looking into the scope from the muzzle side, before (all folds down) and after */
      const px = (z, y) => [(meta.z[0] - z) / (meta.z[0] - meta.z[1]) * W, (meta.y[1] - y) / hy * H];
      for (const s of ['L', 'R']) { const f = d.faces[s], Lt = f.layers[f.layers.length - 1], g = Lt.ctx; g.fillStyle = '#8a8f96'; g.fillRect(0, 0, W, H); const [ax0, ay0] = px(11, 5.05), [ax1, ay1] = px(41, 4.15); g.fillStyle = '#e0201a';
        if (s === 'L') g.fillRect(ax0, ay0, ax1 - ax0, ay1 - ay0); else g.fillRect(W - ax1, ay0, ax1 - ax0, ay1 - ay0); Lt.touch(); d.edits[s]++; S.faceRev[s]++; }
      await S.toggle3d(true); await wait(2500); const P3 = S.p3(); P3.camera.position.set(cx + 2.2, 8.4, 24); P3.controls.target.set(cx, 6.3, 13); P3.controls.update();
      const cap = async (name) => { P3.need = true; await wait(600); const url = P3.capture(), bin = atob(url.split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); await api.fs.write(OUT + 'awp_scope_' + name + '.png', u8); };
      /* before: no bands (the fold runs out of the part as it used to) */
      const at = P3.mesh.geometry.attributes.aRb, keep = at.array.slice(); for (let i = 0; i < at.array.length; i += 2) { at.array[i] = -1e9; at.array[i + 1] = 1e9; } at.needsUpdate = true; await cap('before'); at.array.set(keep); at.needsUpdate = true; await cap('after');
      /* painting on the model goes to the same place: a pick on the bell floor lands on the scope, not the barrel */
      const lowHits = [], rc = P3.renderer.domElement.getBoundingClientRect(); for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) { const h = P3.pick(rc.left + rc.width * (0.3 + 0.4 * i / 29), rc.top + rc.height * (0.15 + 0.5 * j / 29)); if (!h || h.n.y < 0.3 || h.p.z < 12 || h.p.z > 14.5 || h.p.y < 5.6) continue; const a = S.hitToDoc(h); lowHits.push(meta.y[1] - a.p[1] / H * hy); }
      must(lowHits.length >= 3, 'picks on the bell floor ' + lowHits.length); must(lowHits.every(y => y > 5.3), 'a pick on the bell floor painted at y ' + Math.min(...lowHits).toFixed(2));
      await S.toggle3d(false); await wait(300);
      return `${floor} bell floor vertices, ${lowOld} read the barrel before, ${low} now; ${lowHits.length} picks on the floor all paint the scope`; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
