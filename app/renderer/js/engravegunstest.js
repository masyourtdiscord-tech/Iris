// The engraving on other weapons (--selftest=engravegunstest): a pistol, a knife and a CS:GO 2013 model (skipped where it is not installed). On each: the walls
// lean inwards on both sides, the Roblox atlas and the Blender folder carry them, and pictures from the left, the right and above. Files in <userdata>\\engravetest\\.
import { materialMap } from './doc.js';
import { buildAtlas } from './roblox.js';
import { carveOf } from './engrave.js';
import { engraveDefaults } from './engraveui.js';
import { release } from './util.js';
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[engrave]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms)); const res = [];
  const kase = async (name, fn) => { try { const r = await fn(); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 3).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const OUT = (await api.user.path()) + '\\engravetest\\';
  const cap = async (name) => { const P = S.p3(); P.need = true; await wait(500); const bin = atob(P.capture().split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); await api.fs.write(OUT + name + '.png', u8); };
  try {
    for (const id of ['deagle', 'knife_karambit', 'cs13_ak47']) await kase(id, async () => { if (!(await api.guns.list()).some(g => g.id === id)) return 'not installed: skipped';
      if (S.doc) S.doc.dirty = false; await S.newDoc(id); await wait(500); const d = S.doc; must(d.meta.id === id, 'opened ' + d.meta.id); const W = d.W, H = d.H, f = d.faces.L, wp = f.layers[0], u = W / 5120;
      wp.material = { type: 'custom', metal: 1, rough: 0.3, coat: 0, glow: 0, height: 0 }; wp.ctx.fillStyle = '#b58a3c'; wp.ctx.fillRect(0, 0, W, H); wp.touch();
      /* the largest square that lies inside the weapon, looked for at 1/8 size */
      const m = document.createElement('canvas'), mw = m.width = W >> 3, mh = m.height = H >> 3, g = m.getContext('2d', { willReadFrequently: true }); g.drawImage(d.tpl.L.mask, 0, 0, mw, mh); const a = g.getImageData(0, 0, mw, mh).data, q = new Uint16Array(mw * mh); let best = 0, bx = 0, by = 0;
      for (let y = 1; y < mh; y++) for (let x = 1; x < mw; x++) { const i = y * mw + x; if (a[i * 4 + 3] < 250) continue; q[i] = Math.min(q[i - 1], q[i - mw], q[i - mw - 1]) + 1; if (q[i] > best) { best = q[i]; bx = x; by = y; } }
      const Q = Math.round(best * 8 * 0.7), X = Math.round((bx - best * 0.85) * 8), Y = Math.round((by - best * 0.85) * 8), r = d.res; must(Q > 60, 'no room: ' + Q);
      const L = S.addLayer('Kare', (l) => { l.ctx.fillStyle = '#3a2a10'; l.ctx.fillRect(X, Y, Q, Q); }); L.engrave = engraveDefaults(d); L.touch();
      const rings = S.addLayer('Halka', (l) => { const c = l.ctx, s = 260 * u * 1.6; c.lineWidth = 16 * u * 1.6; c.strokeStyle = '#000'; for (let y = s / 2, n = 0; y < H + s; y += s * 0.86, n++) for (let x = (n % 2) * s / 2; x < W + s; x += s) { if (x > X - s / 2 && x < X + Q + s / 2 && y > Y - s / 2 && y < Y + Q + s / 2) continue; c.beginPath(); c.arc(x, y, s * 0.36, 0, 7); c.stroke(); } }); rings.engrave = engraveDefaults(d, { fill: 'none', shade: 70 }); rings.touch(); const t0 = performance.now(); carveOf(rings); const ms = Math.round(performance.now() - t0);
      for (const l of [wp, L, rings]) await S.copyLayerToOtherSide(l);
      const t = Math.round(3 * r), wall = (s) => { const c = materialMap(d, s, 1, 'eng'), p = c.getContext('2d').getImageData(0, 0, W, H).data; release(c); const x0 = s === 'L' ? X : W - X - Q, at = (x) => p[((Y + (Q >> 1)) * W + x) * 4] - 128; return [at(x0 + t), at(x0 + Q - 1 - t)]; }, wl = wall('L'), wr = wall('R'); must(wl[0] > 40 && wl[1] < -40 && wr[0] > 40 && wr[1] < -40, `left side ${wl} right side ${wr}`);
      const A = buildAtlas(d, 1024), np = A.nor.getContext('2d').getImageData(0, 0, A.nor.width, A.nor.height).data, k = A.lay.k, near = (x, sg) => { let v = 0; for (let e = -2; e <= 2; e++) v = Math.max(v, sg * (np[(Math.round((Y + Q / 2) * k) * A.nor.width + Math.round(x * k) + e) * 4] - 128)); return v; }, rl = near(X + t, 1), rr = near(X + Q - t, -1); release(A.col, A.met, A.rou, A.nor, A.emi); must(rl > 15 && rr > 15, `roblox ${rl} ${rr}`);
      await S.exportTo(OUT + id); for (const n of ['kazima_SOL', 'kazima_SAG']) must(await api.fs.exists(OUT + id + '\\' + n + '.png'), 'no ' + n);
      if (!S.p3()) { await S.toggle3d(true); } S.faceRev.L++; S.faceRev.R++; S.schedule3d(); await wait(2500); const P = S.p3(); if (!P) return 'no WebGL'; must(P.U.kEng.value === 1, 'the 3D view has no grooves'); const B = P.box, c = [(B.min.x + B.max.x) / 2, (B.min.y + B.max.y) / 2, (B.min.z + B.max.z) / 2], z = Math.max(B.max.z - B.min.z, B.max.y - B.min.y);
      for (const [n, x, y] of [['sol', 0.95, 0.15], ['sag', -0.95, 0.15], ['ust', 0.35, 0.95]]) { P.camera.position.set(c[0] + z * x, c[1] + z * y, c[2] + z * 0.1); P.controls.target.set(...c); P.controls.update(); await cap(id + '_' + n); } const err = P.renderer.getContext().getError(); must(!err, 'GL ' + err);
      return `walls ${wl} | ${wr}, roblox ${rl} ${rr}, square ${Q} px, rings ${ms} ms`; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(x => x[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
