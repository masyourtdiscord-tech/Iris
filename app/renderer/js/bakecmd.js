// The Bake command: shadow (AO + inner corners) and edge light from the 3D model (bake.js), on both faces, as two layers on top.
import { canvas, release, dialog, toast } from './util.js';
import { Layer } from './doc.js';
import { bakeModel, bakeCanvases } from './bake.js';
import { buildLayers } from './ui.js';

/* not a group: a group is composed on its own, so its multiply / screen layers would blend with nothing and cover the paint */
/* the AO layer: grey = ao^contrast x (1 - cavity x k) (multiply), the edge layer: white with the blurred edge strength as alpha (screen).
   Both faces get their own maps (page R is the model seen from the other side). With the live mirror on, only the source face is baked and the
   mirror carries it over. d.bakeMaps keeps the raw maps for this session (Kenar Aşınması and Kir use them instead of the template lines) */
const BAKE_DEF = { q: 'normal', ao: 70, aoC: 2, cav: 60, edge: 30, edgeW: 2 };
// snapFace, restoreFace, onlyBytes, update3d: app.js's own history and 3D helpers
export function setupBake(S, { snapFace, restoreFace, onlyBytes, update3d }) {
  S.bakeCmd = async () => {
    const d = S.doc; if (!d) return; if (d.meta.custom) { toast('Bake silah şablonlarında çalışır.'); return; } if (S.float) S.commitFloat('Taşı');
    const o = { ...BAKE_DEF, ...(S.ui.bake || {}) };
    const v = await dialog({ title: 'Bake (gölge ve kenar)', width: 580, fields: [
      { type: 'info', label: 'Silahın 3D modelinden gölge (AO), iç köşe koyuluğu ve kenar ışığı hesaplanır, iki yüze de en üste iki "Bake" katmanı olarak eklenir. Dokular oyunda düz görünmez; gücü katmanların opaklığıyla sonradan da değişir. Kenar Aşınması ve Kir efektleri de bu kenarları kullanır.' },
      { key: 'q', label: 'Kalite', type: 'select', value: o.q, options: [['fast', 'Hızlı'], ['normal', 'Normal'], ['high', 'Yüksek (yavaş)']] },
      { key: 'ao', label: 'Gölge gücü %', type: 'range', min: 0, max: 100, value: o.ao },
      { key: 'aoC', label: 'Gölge yoğunluğu', type: 'range', min: 1, max: 4, step: 0.1, value: o.aoC },
      { key: 'cav', label: 'İç köşe koyuluğu %', type: 'range', min: 0, max: 100, value: o.cav },
      { key: 'edge', label: 'Kenar ışığı %', type: 'range', min: 0, max: 100, value: o.edge },
      { key: 'edgeW', label: 'Kenar ışığı genişliği (px)', type: 'range', min: 0, max: 20, step: 0.5, value: o.edgeW }], ok: 'Bake' });
    if (!v) return; S.ui.bake = { ...v }; S.saveSettings();
    const Q = { fast: { maxW: 768, dirs: 48 }, normal: { maxW: 1024, dirs: 96 }, high: { maxW: 2048, dirs: 160, shadow: 512 } }[v.q] || {};
    const sides = d.mirrorLink ? [d.mirrorLink.from] : ['L', 'R'];
    toast('Bake hesaplanıyor…', 60000); let r;
    try { r = await bakeModel(await window.api.guns.model(d.meta.id), d.meta, d.W, d.H, { ...Q, sides, onProgress: (f) => toast(`Bake hesaplanıyor… ${Math.round(f * 100)}%`, 60000) }); }
    catch (e) { window.api.log('bake', e && (e.stack || e.message)); toast('Bake yapılamadı: ' + (e && e.message), 6000); return; }
    if (S.doc !== d) return;
    d.bakeMaps = d.bakeMaps || {}; const W = d.W, H = d.H, before = {}, after = {};
    for (const s of sides) { const R0 = r[s], c = bakeCanvases(R0); d.bakeMaps[s] = c; const f = d.faces[s]; before[s] = snapFace(f);
      /* the AO grey at bake size, then scaled up smoothly */
      const t = canvas(R0.w, R0.h, 'tmp'), tg = t.getContext('2d'), id = tg.createImageData(R0.w, R0.h), u = new Uint32Array(id.data.buffer), kc = v.cav / 100;
      for (let i = 0; i < u.length; i++) { if (!R0.cov[i]) continue; const g = Math.round(255 * Math.pow(R0.ao[i] / 255, v.aoC) * (1 - kc * R0.cav[i] / 255)); u[i] = (255 << 24) | (g << 16) | (g << 8) | g; }
      tg.putImageData(id, 0, 0);
      const A = new Layer('Bake: gölge (AO)', W, H), E = new Layer('Bake: kenar ışığı', W, H);
      for (const L of [A, E]) { L.noWear = true; L.bake = true; } A.blend = 'multiply'; A.opacity = v.ao / 100; E.blend = 'screen'; E.opacity = v.edge / 100;
      { const g = A.ctx; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, W, H); g.globalCompositeOperation = 'destination-in'; g.drawImage(d.tpl[s].mask, 0, 0, W, H); g.globalCompositeOperation = 'source-over'; A.touch(); }
      { const g = E.ctx; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; if (v.edgeW > 0) g.filter = `blur(${v.edgeW * (d.res || 1)}px)`; g.drawImage(c.edge, 0, 0, W, H); g.filter = 'none'; if (v.edgeW > 0) { g.globalCompositeOperation = 'lighter'; g.drawImage(c.edge, 0, 0, W, H); g.globalCompositeOperation = 'source-over'; } g.globalCompositeOperation = 'destination-in'; g.drawImage(d.tpl[s].mask, 0, 0, W, H); g.globalCompositeOperation = 'source-over'; E.touch(); }
      release(t);
      /* a new bake replaces the old one; both layers go on top of the stack */
      const keep = f.layers.filter(l => !l.bake); f.layers = [...keep, A, E]; f.active = Math.min(f.active, f.layers.length - 1); after[s] = snapFace(f); }
    const bytes = sides.reduce((n, s) => n + onlyBytes(before[s].layers, after[s].layers), 0);
    S.commit({ label: 'Bake', bytes, docWide: true, undo() { for (const s of sides) restoreFace(d.faces[s], before[s]); }, redo() { for (const s of sides) restoreFace(d.faces[s], after[s]); }, cvs: () => sides.flatMap(s => [...before[s].layers, ...after[s].layers]) });
    for (const s of sides) S.faceRev[s]++; buildLayers(S); S.view.redraw(); update3d(true);
    toast(sides.length === 2 ? 'Bake iki yüze de eklendi (en üstte iki "Bake" katmanı).' : 'Bake eklendi; aynalı yüz canlı aynayla güncellenir.', 4500);
  };
}
