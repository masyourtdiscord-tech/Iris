// Check of the Substance Painter export (--selftest=sptest): an AK with a multiply layer at 60 %, a hidden layer, a group and a glowing
// layer on the left, an adjustment layer on the right is exported; the folder has the model, the maps, every layer's colour + mask,
// the manifest and the Painter script; the masks sit where the layers were painted, in the atlas half of their face; the OBJ is one
// object with every UV inside the atlas.
//   [sp] CASE <name> ok|FAIL ...     [sp] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
import { Layer } from './doc.js';
import { atlasLayout } from './roblox.js';
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[sp]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const OUT = (await api.user.path()) + '\\sptest'; const res = [];
  const kase = async (name, fn) => { try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const pixels = async (p) => { const b = await createImageBitmap(new Blob([await api.fs.read(p)])), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); return { w: b.width, h: b.height, d: g.getImageData(0, 0, b.width, b.height).data }; };
  try {
    await S.newDoc('ak47'); await wait(500); const d = S.doc, W = d.W, H = d.H, L = d.faces.L, R = d.faces.R;
    const add = (face, name, fn, kind) => { const l = new Layer(name, W, H, kind); if (fn) fn(l); face.layers.push(l); return l; };
    const rect = (col, x, y, w, h) => (l) => { l.ctx.fillStyle = col; l.ctx.fillRect(x * W, y * H, w * W, h * H); };
    const red = add(L, 'Kırmızı şerit', rect('#ff0000', 0.3, 0.4, 0.2, 0.2)); red.opacity = 0.6; red.blend = 'multiply';
    const hid = add(L, 'Gizli', rect('#00ff00', 0.6, 0.4, 0.1, 0.1)); hid.visible = false;
    const grp = add(L, 'Klasör', null, 'group'); const kid = add(L, 'İçindeki', rect('#0000ff', 0.1, 0.5, 0.1, 0.1)); kid.parent = grp.id;
    const neon = add(L, 'Neon', rect('#ffff00', 0.75, 0.5, 0.05, 0.05)); neon.material = { type: 'neon', metal: 0, rough: 0.3, coat: 0.3, glow: 1, height: 0 };
    add(R, 'Sağ boya', rect('#ff00ff', 0.4, 0.4, 0.2, 0.2)); const adj = add(R, 'Ters çevir', null, 'adj'); adj.adj = { type: 'invert', v: {} }; add(R, 'Üstteki', rect('#00ffff', 0.1, 0.4, 0.1, 0.1));
    for (const s of ['L', 'R']) { d.edits[s]++; S.faceRev[s]++; }
    const man = await S.exportSubstance(OUT, 1024), dir = OUT + '\\ak47_substance', lay = atlasLayout(d, 1024, true, false);
    await kase('files', async () => { const need = [man.mesh, 'iris_manifest.json', 'iris_ak47_spp.py', man.material.color, man.material.metal, man.material.rough, man.material.normal, man.material.emissive, 'OKU_SUBSTANCE.txt'];
      for (const g of man.groups) for (const l of g.layers) need.push(l.color, l.mask);
      const miss = []; for (const f of need) if (!f || !(await api.fs.exists(dir + '\\' + f.replace(/\//g, '\\')))) miss.push(f); must(!miss.length, 'missing ' + miss.join(', ')); return need.length + ' files'; });
    await kase('manifest', async () => { const [gl, gr] = man.groups; must(man.groups.length === 2, 'groups ' + man.groups.length);
      const byName = (g, n) => g.layers.find(l => l.name === n); const r = byName(gl, 'Kırmızı şerit');
      must(r && r.opacity === 0.6 && r.blend === 'Multiply' && r.visible, 'red ' + JSON.stringify(r)); must(byName(gl, 'Gizli') && byName(gl, 'Gizli').visible === false, 'hidden layer');
      must(byName(gl, 'Klasör') && !byName(gl, 'İçindeki'), 'the group is one layer'); must(gl.layers.length === L.layers.filter(l => l.parent == null).length, 'left count ' + gl.layers.length);
      must(gr.layers.length === 2 && gr.layers[1].name === 'Üstteki', 'right: merged + top ' + gr.layers.map(l => l.name).join('|'));
      const py = new TextDecoder().decode(await api.fs.read(dir + '\\iris_ak47_spp.py')); must(py.includes(dir) && !py.includes('__PKG__') && !py.includes('__NAME__'), 'script placeholders'); return gl.layers.length + ' + ' + gr.layers.length + ' layers'; });
    await kase('masks_in_place', async () => { const gl = man.groups[0], r = gl.layers.find(l => l.name === 'Kırmızı şerit'), m = await pixels(dir + '\\' + r.mask.replace(/\//g, '\\')), c = await pixels(dir + '\\' + r.color.replace(/\//g, '\\'));
      must(m.w === 1024 && m.h === 1024, 'size ' + m.w + 'x' + m.h);
      const at = (u, v, s) => [Math.round(u * lay.w), Math.round(lay.top[s] + v * lay.h)], px = (img, [x, y]) => { const i = (y * img.w + x) * 4; return [img.d[i], img.d[i + 1], img.d[i + 2]]; };
      const inn = px(m, at(0.4, 0.5, 'L')), out = px(m, at(0.8, 0.5, 'L')), other = px(m, at(0.4, 0.5, 'R')), col = px(c, at(0.4, 0.5, 'L'));
      must(inn[0] > 250 && out[0] < 5 && other[0] < 5, `mask in ${inn} out ${out} right half ${other}`); must(col[0] > 250 && col[1] < 5 && col[2] < 5, 'colour ' + col);
      const edge = px(c, at(0.52, 0.5, 'L')); must(edge[0] > 200, 'colour runs on past the edge ' + edge); return 'mask + colour in place'; });
    await kase('obj', async () => { const txt = new TextDecoder().decode(await api.fs.read(dir + '\\' + man.mesh)); let o = 0, f = 0, vt = 0, out = 0;
      for (const ln of txt.split('\n')) { if (ln.startsWith('o ')) o++; else if (ln.startsWith('f ')) f++; else if (ln.startsWith('vt ')) { vt++; const [u, v] = ln.split(' ').slice(1).map(Number); if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) out++; } }
      must(o === 1 && f > 1000 && vt === f * 3 && out === 0, `objects ${o} faces ${f} vt ${vt} outside ${out}`);
      const vs = txt.split('\n').filter(l => l.startsWith('vt ')).map(l => +l.split(' ')[2]); must(Math.min(...vs) > 1 - (2 * lay.h + 8) / 1024 - 0.01, 'UVs stay in the used part of the square atlas'); return f + ' faces'; });
    await kase('emissive', async () => { const e = await pixels(dir + '\\' + man.material.emissive), [x, y] = [Math.round(0.775 * lay.w), Math.round(0.525 * lay.h)], i = (y * e.w + x) * 4; must(e.d[i] > 200 && e.d[(Math.round(0.4 * lay.h) * e.w + 10) * 4] < 10, 'glow ' + e.d[i]); return 'glow map'; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
