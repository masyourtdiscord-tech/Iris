// Golden-output test (--selftest=goldtest, compared by tools/gold-run.mjs). It builds one fixed document by drawing
// straight into the layer canvases (no pointer events, no timing, no randomness) and prints a hash of every composite,
// material map and round-tripped layer:
//   [gold] <name> <hash>          and at the end          [gold] RESULT {json}
// Two builds that print the same hashes produce the same pixels, so a change that must not alter the output (a memory or
// speed change) is proven by an equal result. It uses only the document model (Layer, flattenFace, flattenFaceAlpha,
// materialMaps, serialize, deserialize), so the same file also runs on older builds.
// The texts here are for developers (log and JSON), never shown in the interface.
import { Layer, flattenFace, flattenFaceAlpha, materialMaps, serialize, deserialize } from './doc.js';

const UNDER = '#5b606a', GLOBAL_MS = 150000;

export async function run(S) {
  const api = window.api, out = {}, sigs = {}, errs = [], info = {};
  const log = (...a) => api.log('[gold]', ...a);
  let printed = false;
  const finish = (err) => { if (printed) return; printed = true; if (err) errs.push(String(err && (err.stack || err.message) || err).split('\n').slice(0, 3).join(' | '));
    try { api.log('[gold] RESULT ' + JSON.stringify({ ...info, hashes: out, sigs, errors: errs })); } finally { api.test.done(0); } };
  const guard = setTimeout(() => finish('global timeout'), GLOBAL_MS);
  // the pixels of a canvas, read from a private copy (reading a layer canvas directly would move it off the GPU)
  const pixels = (c) => { const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; t.width = t.height = 0; return d; };
  const hash = (c) => { const d = pixels(c), u = new Uint32Array(d.buffer, d.byteOffset, d.byteLength >> 2); let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0') + ':' + c.width + 'x' + c.height; };
  // a coarse signature (mean colour of nx x ny cells): for outputs that may differ in sub-pixel edge filtering between builds
  const sig = (c, nx = 32, ny = 10) => { const d = pixels(c), acc = new Float64Array(nx * ny * 4), cnt = new Uint32Array(nx * ny);
    for (let y = 0; y < c.height; y++) { const cy = Math.min(ny - 1, (y * ny / c.height) | 0); for (let x = 0; x < c.width; x++) { const k = cy * nx + Math.min(nx - 1, (x * nx / c.width) | 0), p = (y * c.width + x) * 4; acc[k * 4] += d[p]; acc[k * 4 + 1] += d[p + 1]; acc[k * 4 + 2] += d[p + 2]; acc[k * 4 + 3] += d[p + 3]; cnt[k]++; } }
    return Array.from(acc, (v, i) => Math.round(v / Math.max(1, cnt[i >> 2]))); };
  const put = (name, c) => { out[name] = hash(c); log(name, out[name]); };
  const rel = (...cs) => { for (const c of cs) if (c) c.width = c.height = 0; };

  try {
    await S.newDoc('ak47');
    const d = S.doc; if (!d) throw new Error('no document after S.newDoc');
    const W = d.W, H = d.H, R = d.res || 1, kE = d.meta.W / W;
    Object.assign(info, { W, H, res: R, kE });
    const mk = (name, kind = 'pixel') => new Layer(name, W, H, kind);
    const mat = (metal, rough, coat, height, glow) => ({ type: 'gold', metal, rough, coat, height, glow });
    const hole = (ly, fill, draw) => { const m = ly.addMask(fill), g = m.getContext('2d'); draw(g); return m; };

    // ---- face L, bottom to top: plain, masked, clipped on masked, masked group with two children, styled + masked, hidden base with a clipped layer ----
    const l0 = mk('g0'); { const g = l0.ctx, gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#203050'); gr.addColorStop(0.5, '#806040'); gr.addColorStop(1, '#104030'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
    const l1 = mk('g1'); { const g = l1.ctx; g.fillStyle = '#d02030'; g.beginPath(); g.ellipse(W * 0.3, H * 0.5, W * 0.22, H * 0.38, 0, 0, Math.PI * 2); g.fill(); l1.opacity = 0.8; l1.material = mat(0.9, 0.2, 0.5, 0.4, 0);
      hole(l1, true, (g2) => { g2.globalCompositeOperation = 'destination-out'; g2.lineWidth = 18 * R; for (let i = -4; i < 24; i++) { g2.beginPath(); g2.moveTo(W * i / 20, 0); g2.lineTo(W * (i + 4) / 20, H); g2.stroke(); } }); }
    const l2 = mk('g2'); { const g = l2.ctx; g.fillStyle = '#2040e0'; g.fillRect(W * 0.2, H * 0.3, W * 0.3, H * 0.25); l2.clip = true; l2.material = mat(0.1, 0.8, 0, -0.5, 0.7); }
    const grp = mk('g3', 'group'); { grp.opacity = 0.9; hole(grp, false, (g2) => { const gr = g2.createLinearGradient(W * 0.45, 0, W * 0.75, 0); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, W, H); }); }
    const l4 = mk('g4'); { const g = l4.ctx; g.fillStyle = '#20c040'; g.beginPath(); g.moveTo(W * 0.5, H * 0.15); g.lineTo(W * 0.72, H * 0.8); g.lineTo(W * 0.42, H * 0.7); g.closePath(); g.fill(); l4.parent = grp.id; l4.material = mat(0.5, 0.5, 1, 0.9, 0); }
    const l5 = mk('g5'); { const g = l5.ctx; g.fillStyle = '#f0d020'; g.beginPath(); g.arc(W * 0.62, H * 0.45, H * 0.28, 0, Math.PI * 2); g.fill(); l5.parent = grp.id; l5.opacity = 0.6; l5.blend = 'multiply'; }
    const l6 = mk('g6'); { const g = l6.ctx; g.fillStyle = '#f4f4f4'; g.fillRect(W * 0.76, H * 0.25, W * 0.16, H * 0.4); l6.style = { shadow: { on: true, size: 10 * R, dist: 8 * R, angle: 120, spread: 0 }, stroke: { on: true, size: 6 * R, pos: 'out' } };
      hole(l6, true, (g2) => { g2.globalCompositeOperation = 'destination-out'; g2.beginPath(); g2.arc(W * 0.84, H * 0.45, H * 0.1, 0, Math.PI * 2); g2.fill(); }); }
    const l7 = mk('g7'); { l7.ctx.fillStyle = '#ff00ff'; l7.ctx.fillRect(W * 0.05, H * 0.05, W * 0.1, H * 0.2); l7.visible = false; }
    const l8 = mk('g8'); { l8.ctx.fillStyle = '#00ffff'; l8.ctx.fillRect(W * 0.02, H * 0.02, W * 0.2, H * 0.3); l8.clip = true; }
    d.faces.L.layers = [l0, l1, l2, grp, l4, l5, l6, l7, l8]; d.faces.L.active = 1;
    // ---- face R: a plain layer and a masked, half-transparent one ----
    const r0 = mk('h0'); { r0.ctx.fillStyle = '#404850'; r0.ctx.fillRect(0, 0, W, H); }
    const r1 = mk('h1'); { const g = r1.ctx; g.fillStyle = '#e08020'; for (let i = 0; i < 9; i++) g.fillRect(W * (0.05 + i * 0.1), H * 0.2, W * 0.05, H * 0.6); r1.opacity = 0.7; r1.material = mat(1, 0.1, 0, 0.2, 0.3);
      hole(r1, true, (g2) => { g2.globalCompositeOperation = 'destination-out'; g2.fillRect(W * 0.3, H * 0.35, W * 0.4, H * 0.2); }); }
    d.faces.R.layers = [r0, r1]; d.faces.R.active = 1;
    for (const s of ['L', 'R']) for (const ly of d.faces[s].layers) ly.touch();

    // ---- composites and material maps at document size, at the export size (hafif: twice the size) and at 3D size ----
    for (const s of ['L', 'R']) {
      let c = flattenFace(d, s, UNDER, 1); put('flat_' + s + '_k1', c); rel(c);
      c = flattenFaceAlpha(d, s, 1); put('alpha_' + s + '_k1', c); rel(c);
      let m = materialMaps(d, s, 1); for (const n of ['mtl', 'hei', 'emi']) put('map_' + s + '_k1_' + n, m[n]); rel(m.mtl, m.hei, m.emi);
      if (kE !== 1) {
        c = flattenFace(d, s, UNDER, kE); put('flat_' + s + '_kE', c); rel(c);
        c = flattenFaceAlpha(d, s, kE); put('alpha_' + s + '_kE', c); rel(c);
        m = materialMaps(d, s, kE); for (const n of ['mtl', 'hei', 'emi']) put('map_' + s + '_kE_' + n, m[n]); rel(m.mtl, m.hei, m.emi);
      }
      c = flattenFace(d, s, UNDER, 0.4); sigs['flat_' + s + '_k04'] = sig(c); put('flat_' + s + '_k04', c); rel(c);
      m = materialMaps(d, s, 0.4); for (const n of ['mtl', 'hei', 'emi']) { sigs['map_' + s + '_k04_' + n] = sig(m[n]); put('map_' + s + '_k04_' + n, m[n]); } rel(m.mtl, m.hei, m.emi);
    }
    // a second pass must give the same pixels (caches and reused scratch canvases must not leak into the result)
    { const c = flattenFace(d, 'L', UNDER, 1); put('flat_L_k1_again', c); rel(c); }

    // ---- save and reopen: every layer and mask, and the composite of the reopened document ----
    const json = await serialize(d, {}); info.jsonLen = json.length;
    const { doc: d2 } = await deserialize(json, d.meta, d.gunDir);
    for (const s of ['L', 'R']) d2.faces[s].layers.forEach((ly, i) => { if (ly.kind === 'pixel') put('rt_' + s + i, ly.canvas); if (ly.mask) put('rt_' + s + i + '_mask', ly.mask); });
    for (const s of ['L', 'R']) { const c = flattenFace(d2, s, UNDER, 1); put('rt_flat_' + s + '_k1', c); rel(c); }
    // saving again without a change must give the same file text
    { const j2 = await serialize(d, {}); info.sameJsonTwice = j2 === json; }
    clearTimeout(guard); finish();
  } catch (e) { clearTimeout(guard); finish(e); }
}
