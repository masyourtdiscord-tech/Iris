// Check of the wear levels and the pattern placement (--selftest=weartest): wear 0 changes nothing; more wear takes more paint, first
// on the edges; the base layer and noWear layers keep theirs; the wear survives save / reopen and reaches the exports; pattern angle /
// offset change a bucket fill and a pattern overlay; a mirrored gradient overlay runs the other way. Pictures go to <userdata>\weartest\.
//   [wear] CASE <name> ok|FAIL ...     [wear] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
import { flattenFace, mirrorStyle, Layer, composeFace } from './doc.js';
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[wear]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms)); const res = [];
  const kase = async (name, fn) => { try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const OUT = (await api.user.path()) + '\\weartest\\';
  const png = async (c, name) => { const b = await new Promise(r => c.toBlob(r, 'image/png')); await api.fs.write(OUT + name + '.png', new Uint8Array(await b.arrayBuffer())); };
  const data = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  try {
    await S.newDoc('ak47'); await wait(400); const d = S.doc, W = d.W, H = d.H, f = d.faces.L;
    /* base: metal grey (the bottom layer), paint: red over everything */
    f.layers[0].ctx.fillStyle = '#9aa0a8'; f.layers[0].ctx.fillRect(0, 0, W, H); f.layers[0].touch();
    const red = S.addLayer('Boya', (l) => { l.ctx.fillStyle = '#d01818'; l.ctx.fillRect(0, 0, W, H); }); d.edits.L++; S.faceRev.L++;
    /* measured at the same picture size in both modes: a quarter of a half-size (Hafif) page is too small to tell the edge from the flat beside it */
    const k = 0.25 / (d.res || 1), w = Math.round(W * k), h = Math.round(H * k);
    const msk = document.createElement('canvas'); msk.width = w; msk.height = h; const mg = msk.getContext('2d', { willReadFrequently: true }); mg.drawImage(d.tpl.L.mask, 0, 0, w, h); const M = mg.getImageData(0, 0, w, h).data;
    const ln = document.createElement('canvas'); ln.width = w; ln.height = h; const lg = ln.getContext('2d', { willReadFrequently: true }); lg.filter = 'blur(2px)'; lg.drawImage(d.tpl.L.lines, 0, 0, w, h); const LN = lg.getImageData(0, 0, w, h).data;
    /* share of red pixels inside the gun, on the edges (near a line) and away from them */
    const redShare = (c) => { const p = data(c); let n = 0, r = 0, ne = 0, re = 0, nf = 0, rf = 0; for (let i = 0; i < p.length; i += 4) { if (M[i + 3] < 200) continue; const isRed = p[i] > 150 && p[i + 1] < 90; n++; if (isRed) r++; if (LN[i + 3] > 60) { ne++; if (isRed) re++; } else if (LN[i + 3] < 5) { nf++; if (isRed) rf++; } } return { all: r / n, edge: re / Math.max(1, ne), far: rf / Math.max(1, nf) }; };
    const at = async (v) => { S.setWear(v); await wait(50); return flattenFace(d, 'L', '#5b606a', k); };
    let none = null;
    await kase('wear0_unchanged', async () => { const a = flattenFace(d, 'L', '#5b606a', k); S.setWear(0.0001); S.setWear(0); const b = await at(0), A = data(a), B = data(b); let diff = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) diff++; none = redShare(b); must(diff === 0, diff + ' values differ'); return 'red ' + none.all.toFixed(3); });
    const shares = [];
    await kase('more_wear_less_paint', async () => { for (const v of [0.03, 0.11, 0.26, 0.41, 0.6, 1]) { const c = await at(v); shares.push([v, redShare(c)]); await png(c, 'wear_' + v); }
      log('shares', JSON.stringify(shares.map(([v, s]) => [v, +s.all.toFixed(3), +s.edge.toFixed(3), +s.far.toFixed(3)])));
      for (let i = 1; i < shares.length; i++) must(shares[i][1].all <= shares[i - 1][1].all + 0.002, 'not monotonic at ' + shares[i][0]);
      must(shares[0][1].all > 0.97, 'Fabrikadan Yeni already lost ' + (1 - shares[0][1].all).toFixed(3)); must(shares[4][1].all < 0.93, 'Savaş Görmüş kept ' + shares[4][1].all.toFixed(3)); return shares.map(([v, s]) => v + ':' + s.all.toFixed(2)).join(' '); });
    await kase('edges_first', async () => { const s = shares.find(x => x[0] === 0.26)[1]; must(s.edge < s.far - 0.05, `edge ${s.edge.toFixed(3)} vs far ${s.far.toFixed(3)}`); return `edge ${s.edge.toFixed(2)} far ${s.far.toFixed(2)}`; });
    await kase('base_and_nowear_kept', async () => { S.setWear(0.6); const c = flattenFace(d, 'L', '#5b606a', k), p = data(c); let grey = 0, n = 0; for (let i = 0; i < p.length; i += 4) { if (M[i + 3] < 200) continue; n++; if (p[i] > 140 && p[i] < 170 && Math.abs(p[i] - p[i + 2]) < 20) grey++; }
      must(grey / n > 0.05, 'no metal showing ' + (grey / n).toFixed(3)); red.noWear = true; S.faceRev.L++; const c2 = flattenFace(d, 'L', '#5b606a', k), s2 = redShare(c2); red.noWear = false; must(s2.all > 0.99, 'noWear layer worn ' + s2.all.toFixed(3)); return 'metal ' + (grey / n).toFixed(2); });
    await kase('pictures_3d', async () => { await S.toggle3d(true); await wait(2500); const P = S.p3(); if (!P) return 'no WebGL';
      const cap = async (name) => { P.need = true; await wait(700); const url = P.capture(), bin = atob(url.split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); await api.fs.write(OUT + name + '.png', u8); };
      const b = P.box, c = [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2], r = b.max.z - b.min.z; P.camera.position.set(c[0] + r * 0.75, c[1] + r * 0.25, c[2] + r * 0.1); P.controls.target.set(...c); P.controls.update();
      for (const v of [0.03, 0.26, 0.6]) { S.setWear(v); await wait(1200); await cap('3d_wear_' + v); } await S.toggle3d(false); return 'pictured'; });
    await kase('saved_and_reopened', async () => { S.setWear(0.41); const p = OUT + 'wear.kskin'; await S.saveTo(p); d.dirty = false; await S.openProject(p); await wait(500); must(Math.abs(S.doc.wear - 0.41) < 1e-6, 'wear ' + S.doc.wear); const s = redShare(flattenFace(S.doc, 'L', '#5b606a', k)); const ref = shares.find(x => x[0] === 0.41)[1].all; must(Math.abs(s.all - ref) < 0.01, `after reopen ${s.all.toFixed(3)} vs ${ref.toFixed(3)}`); return 'wear 0.41 back'; });
    await kase('exports_worn', async () => { const dir = OUT + 'levels'; await S.exportWearLevels(dir); const reds = [];
      for (const n of ['1_Fabrikadan_Yeni', '5_Savas_Gormus']) { const b = await createImageBitmap(new Blob([await api.fs.read(dir + '\\' + n + '\\skin_SOL.png')])), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(b, 0, 0, w, h); reds.push(redShare(c).all); }
      must(reds[0] > reds[1] + 0.1 && Math.abs(S.doc.wear - 0.41) < 1e-6, `FN ${reds[0].toFixed(3)} BS ${reds[1].toFixed(3)}, wear back ${S.doc.wear}`); return `FN ${reds[0].toFixed(2)} BS ${reds[1].toFixed(2)}`; });
    await kase('pattern_angle_offset', async () => { S.setWear(0); const D = S.doc, L = S.addLayer('Desen'); S.setTool('bucket'); const o = S.opts.bucket; Object.assign(o, { target: 'sel', source: 'pattern', patScale: 100, patAngle: 0, patOx: 0, patOy: 0, opacity: 100 });
      const fill = async () => { L.ctx.clearRect(0, 0, D.W, D.H); const r = S.view.toScr(D.W * 0.5, D.H * 0.5); S.tools.bucket.down({ offsetX: r[0], offsetY: r[1], buttons: 1, button: 0, shiftKey: false, altKey: false, ctrlKey: false, pointerType: 'mouse', pressure: 0.5, detail: 0 }, [D.W * 0.5, D.H * 0.5]); await wait(80); return data(L.canvas).slice(0); };
      const a = await fill(); o.patAngle = 37; const b = await fill(); o.patAngle = 0; o.patOx = 61; o.patOy = 23; const c = await fill(); let dab = 0, dac = 0; for (let i = 0; i < a.length; i += 16) { if (a[i] !== b[i]) dab++; if (a[i] !== c[i]) dac++; }
      must(dab > 1000 && dac > 1000, `angle changed ${dab}, offset changed ${dac}`); return `angle ${dab}, offset ${dac}`; });
    await kase('pattern_overlay_offset', async () => { const D = S.doc, L = new Layer('ov', 400, 200); L.ctx.fillStyle = '#fff'; L.ctx.fillRect(0, 0, 400, 200); const face = { layers: [L] };
      const draw = (st) => { L.style = st; L.touch(); const c = document.createElement('canvas'); c.width = 400; c.height = 200; const g = c.getContext('2d'); composeFace(g, face, 400, 200, null, null, 400, 200); return data(c); };
      const pid = (S.patterns[0] || {}).id; must(pid, 'no pattern'); const a = draw({ patOverlay: { on: true, patId: pid, scale: 100, opacity: 1, blend: 'source-over' } }), b = draw({ patOverlay: { on: true, patId: pid, scale: 100, opacity: 1, blend: 'source-over', ox: 37, oy: 11, angle: 20 } });
      let diff = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i]) diff++; must(diff > 2000, 'overlay unchanged ' + diff); return diff + ' pixels moved'; });
    await kase('mirrored_gradient', async () => { const m = mirrorStyle({ gradOverlay: { on: true, angle: 0 }, bevel: { on: true, angle: 120 }, patOverlay: { on: true } }); must(m.gradOverlay.angle === 180 && m.bevel.angle === 60 && m.patOverlay.flip === true, JSON.stringify(m)); return 'angles flipped'; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
