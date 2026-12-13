// Check of the Roblox maps (--selftest=robloxtest): colours run on past the silhouette (no grey halo just outside the gun), lacquer
// lowers the roughness, a glowing layer gives a grey EmissiveMask that the guide hands to EmissiveMaskContent.
//   [rbx] CASE <name> ok|FAIL ...     [rbx] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
import { atlasLayout } from './roblox.js';
import { MATERIALS } from './doc.js';
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[rbx]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms)); const res = [];
  const kase = async (name, fn) => { try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const pixels = async (p) => { const b = await createImageBitmap(new Blob([await api.fs.read(p)])), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); return { w: b.width, h: b.height, d: g.getImageData(0, 0, b.width, b.height).data }; };
  const OUT = (await api.user.path()) + '\\robloxtest';
  try {
    await S.newDoc('ak47'); await wait(400); const d = S.doc, W = d.W, H = d.H;
    /* left face all red with gloss lacquer, a small neon square; right face untouched */
    const f = d.faces.L, Lt = f.layers[f.layers.length - 1]; Lt.ctx.fillStyle = '#e01010'; Lt.ctx.fillRect(0, 0, W, H); Lt.material = { type: 'gloss', ...MATERIALS.gloss }; Lt.touch();
    const N = S.addLayer('Neon', (l) => { l.ctx.fillStyle = '#00ffff'; l.ctx.fillRect(W * 0.4, H * 0.45, W * 0.05, H * 0.1); }); N.material = { type: 'neon', ...MATERIALS.neon }; d.edits.L++; S.faceRev.L++;
    const rob = await S.exportRoblox(OUT, 4), id = 'ak47', lay = atlasLayout(d, 1024);
    /* the first silhouette row of column x on page L, in atlas pixels */
    const m = document.createElement('canvas'); m.width = lay.w; m.height = lay.h; const mg = m.getContext('2d', { willReadFrequently: true }); mg.drawImage(d.tpl.L.mask, 0, 0, lay.w, lay.h); const md = mg.getImageData(0, 0, lay.w, lay.h).data;
    const topRow = (x) => { for (let y = 0; y < lay.h; y++) if (md[(y * lay.w + x) * 4 + 3] > 200) return y; return -1; };
    await kase('no_grey_halo', async () => { const c = await pixels(OUT + '\\' + id + '_ColorMap.png'); let red = 0, n = 0;
      for (let x = Math.round(lay.w * 0.2); x < lay.w * 0.8; x += 23) { const y = topRow(x); if (y < 6) continue; n++; const i = ((lay.top.L + y - 3) * c.w + x) * 4; if (c.d[i] > 150 && c.d[i + 1] < 90) red++; }
      must(n > 5 && red / n > 0.9, `red just outside the edge in ${red}/${n} columns`); return `${red}/${n} columns`; });
    await kase('lacquer_glossy', async () => { const r = await pixels(OUT + '\\' + id + '_RoughnessMap.png'), x = Math.round(lay.w * 0.5); let y = topRow(x) + 20; const v = r.d[((lay.top.L + y) * r.w + x) * 4];
      must(v < 0.2 * 255 * 1.05 + 4 && v > 20, 'roughness ' + v); return 'roughness ' + (v / 255).toFixed(2); });
    await kase('glow_map', async () => { must(await api.fs.exists(OUT + '\\' + id + '_EmissiveMask.png'), 'no EmissiveMap'); const e = await pixels(OUT + '\\' + id + '_EmissiveMask.png'), x = Math.round(lay.w * 0.425), y = lay.top.L + Math.round(lay.h * 0.5);
      { const q = (y * e.w + x) * 4; must(e.d[q] > 200 && e.d[q] === e.d[q + 1] && e.d[q + 1] === e.d[q + 2], 'glow mask ' + [e.d[q], e.d[q + 1], e.d[q + 2]]); }   /* a grey mask (Roblox reads its red channel), white where the cyan layer glows */ const txt = new TextDecoder().decode(await api.fs.read(OUT + '\\ROBLOX_KURULUM.txt')); must(txt.includes('EmissiveMaskContent'), 'guide'); return 'glow + guide'; });
    await kase('parts', async () => { must(rob && rob.parts >= 1 && rob.tris > 1000, JSON.stringify(rob)); return rob.parts + ' parts'; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
