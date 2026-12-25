// Check of the scopes' lenses (--selftest=lenstest): on every scoped weapon the glass keeps its own look whatever is painted, takes no
// paint in 3D, and leaves the app as glass too (Blender: material CAM; Roblox / Substance: the glass square of the atlas).
//   [lens] CASE <name> ok|FAIL ...     [lens] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
import { atlasLayout, buildAtlas, robloxObj } from './roblox.js';
import { foldedObj } from './blenderobj.js';
import { loadImage, release } from './util.js';
const SCOPED = /(^|_)(awp|ssg08|scout|scar20|g3sg1|aug|sg556)$/;
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[lens]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms)); const res = [];
  const kase = async (name, fn) => { try { const r = await fn(); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  /* the picture's middle, 9 x 9 pixels averaged */
  const middle = async (P) => { P.need = true; await wait(150); const im = await loadImage(P.capture()), c = document.createElement('canvas'); c.width = c.height = 9; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, im.width / 2 - 4, im.height / 2 - 4, 9, 9, 0, 0, 9, 9); const d = g.getImageData(0, 0, 9, 9).data, o = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) o[j] += d[i + j] / 81; return o.map(Math.round); };
  const paint = async (col) => { for (const q of ['L', 'R']) { const l = S.doc.faces[q].layers[0]; l.ctx.fillStyle = col; l.ctx.fillRect(0, 0, S.doc.W, S.doc.H); l.touch(); S.faceRev[q]++; } S.schedule3d(); await wait(900); };
  const look = (P, at, dir, dist) => { P.camera.near = 0.05; P.camera.updateProjectionMatrix(); P.controls.minDistance = 0.1; P.controls.target.set(...at); P.camera.position.set(at[0] + dir[0] * dist, at[1] + dir[1] * dist, at[2] + dir[2] * dist); P.controls.update(); };
  const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  try {
    const ids = (await api.guns.list()).map(g => g.id).filter(id => SCOPED.test(id)); must(ids.length >= 6, 'scoped weapons: ' + ids);
    for (const id of ids) await kase(id, async () => {
      if (S.doc) S.doc.dirty = false; await S.newDoc(id); await wait(400); if (!S.p3()) await S.toggle3d(true); const m = S.doc.meta; must(Array.isArray(m.glass), 'meta.json has no glass');
      const n = m.glass.reduce((a, g) => a + g[1], 0), P = S.p3(), geo = P.mesh.geometry, gr = geo.groups[1]; must(gr && gr.count === n * 3, `glass group ${gr && gr.count} for ${n} triangles`);
      /* the two ends: the outermost glass that looks forwards and backwards */
      const pos = geo.attributes.position, nor = geo.attributes.normal, ix = geo.index, ends = [1, -1].map(s => { let z = -Infinity; const L = []; for (let i = gr.start; i < gr.start + gr.count; i += 3) { const v = [0, 1, 2].map(j => ix.getX(i + j)); if (v.reduce((a, q) => a + nor.getZ(q), 0) * s <= 0) continue; const c = v.reduce((a, q) => [a[0] + pos.getX(q) / 3, a[1] + pos.getY(q) / 3, a[2] + pos.getZ(q) / 3], [0, 0, 0]); L.push(c); z = Math.max(z, c[2] * s); }
        const o = L.filter(c => c[2] * s > z - 0.7), b = [0, 1].map(k => (Math.min(...o.map(c => c[k])) + Math.max(...o.map(c => c[k]))) / 2); return { s, at: [b[0], b[1], z * s], n: o.length }; });
      must(ends.every(e => e.n), 'one end has no glass'); must(ends[0].at[2] > ends[1].at[2] + 3, 'the ends are too close');
      const shots = async () => { const o = []; for (const e of ends) { look(P, e.at, [0.05, 0.05, e.s], 1.6); o.push(await middle(P)); } look(P, [ends[0].at[0], ends[0].at[1], ends[0].at[2] * 0.6 + ends[1].at[2] * 0.4], [1, 0.1, 0.02], 7); o.push(await middle(P)); return o; };
      await paint('#e01010'); const A = await shots(); await paint('#1030e0'); const B = await shots();
      /* a filter in front of the glass (AUG) is painted like the rest, so the front of such a scope only has to be there */
      const r = P.renderer.domElement.getBoundingClientRect(), seen = ends.map(e => { look(P, e.at, [0.05, 0.05, e.s], 1.6); P.camera.updateMatrixWorld(true); return !P.pick(r.left + r.width / 2, r.top + r.height / 2); });
      must(seen[1], 'the rear lens takes paint'); must(seen[0] || /aug$/.test(id), 'the front lens takes paint');
      ends.forEach((e, i) => { if (seen[i]) must(far(A[i], B[i]) <= 6 && Math.max(...A[i]) < 140, `${e.s > 0 ? 'front' : 'rear'} glass ${A[i]} / ${B[i]}`); }); must(far(A[2], B[2]) > 60, `the tube is not painted: ${A[2]} / ${B[2]}`);
      const buf = await api.guns.model(id), ab = buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), cam = foldedObj(ab, m).split('usemtl CAM\n')[1]; must(cam && cam.trim().split('\n').filter(l => l.startsWith('f ')).length === n, 'Blender: material CAM');
      const lay = atlasLayout(S.doc, 1024), G = lay.reg.G; must(G && G.y + G.h <= lay.H && lay.H <= 1024, 'atlas ' + JSON.stringify(lay)); const inG = robloxObj(ab, m, lay, 4).text.split('\n').filter(l => l.startsWith('vt ')).filter(l => { const [, u, v] = l.split(' ').map(Number), x = u * lay.W, y = (1 - v) * lay.H; return x >= G.x && x <= G.x + G.w && y >= G.y && y <= G.y + G.h; }).length; must(inG === n * 3, `Roblox: ${inG} glass corners of ${n * 3}`);
      if (id === 'awp') { const a = buildAtlas(S.doc, 1024), px = a.col.getContext('2d').getImageData(G.x + 8, G.y + 8, 1, 1).data; release(a.col, a.met, a.rou, a.nor, a.emi); must(px[0] < 20 && px[2] < 40, 'atlas glass colour ' + [...px]); }
      return `${n} triangles, front ${seen[0] ? A[0] : 'behind a filter'}, rear ${A[1]}`; });
    await kase('no_scope', async () => { S.doc.dirty = false; await S.newDoc('ak47'); await wait(400); must(!Array.isArray(S.p3().mesh.material) && !atlasLayout(S.doc, 1024).reg.G, 'a weapon without a scope has glass'); });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  if (S.doc) S.doc.dirty = false; const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad })); api.test.done(bad.length ? 1 : 0);
}
