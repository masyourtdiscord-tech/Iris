// The engraving window (Katman → Kazıma…): cuts the active layer, or every paint layer of the active group, into the surface; live in 2D and 3D.
// Lengths are shown in the template's full-size pixels, so the numbers mean the same in Hafif mode (half-size documents).
import { h, canvas, release, dialog, confirmBox, toast } from './util.js';
import { Layer, childrenOf, descendantIds, isGroup, isAdj } from './doc.js';
import { ENGRAVE_DEF, PROFILES, touchSettings, engraved, isBlank } from './engrave.js';

const PRESETS = [['İnce çizgi', { depth: 4, soft: 3, profile: 'v', shade: 60 }], ['Derin oyma', { depth: 16, soft: 10, profile: 'round', shade: 70 }], ['V oluk', { depth: 12, soft: 16, profile: 'v', shade: 50 }], ['Yumuşak çukur', { depth: 10, soft: 26, profile: 'bowl', shade: 40 }]];
/* the starting settings in this document's pixels */
export const engraveDefaults = (doc, o = {}) => { const k = doc.res || 1, e = { ...ENGRAVE_DEF, ...o }; return { ...e, depth: e.depth * k, soft: e.soft * k }; };
/* ---------- merging ----------
   One layer has one engraving, so a merge puts the colours together (with the shade of the grooves, as it looked) and leaves each groove above
   them as a layer that is only a groove: the picture, the 3D view and the exports stay the same. Layers cut the same way go into one.
   mergePlan(layers that are merged): same = all of them are one engraving, so the merged layer simply is engraved; keep = grooves stay as layers;
   ask = there are no colours to merge, only the groove could go (dropGroove asks) */
const cutOf = (e) => JSON.stringify([e.depth, e.soft, e.profile, e.src]);
export function mergePlan(list) { const px = list.filter(l => !isGroup(l) && !isAdj(l) && !l.empty && !(l.engrave && isBlank(l))), cut = px.filter(engraved); if (!cut.length) return { same: null, keep: false, ask: false };
  const k = JSON.stringify(px[0].engrave || null); if (px.every(l => JSON.stringify(l.engrave || null) === k)) return { same: px[0].engrave, keep: false, ask: false };
  const ask = px.filter(l => !(engraved(l) && l.engrave.fill === 'none')).length + list.filter(isAdj).length < 2; return { same: null, keep: !ask, ask }; }
export const dropGroove = () => confirmBox('Kazıma', 'Burada birleşecek ikinci bir renk yok, yalnızca oyuk var. Birleştirirsen oyuk kalkar, resimde yalnızca gölgesi kalır. Oyuk kalsın istersen İptal de ve katmanı ayrı tut.', 'Oyuğu kaldır ve birleştir');
export const grooveKept = () => toast('Renkler birleşti. Oyuk kaybolmasın diye üstte kendi katmanında duruyor.', 5000);
/* a layer's groove alone, as it is cut now: same place, mask, opacity and clipping. shade true: it keeps its shade (the merged picture is then made without) */
export function grooveOf(l, shade = false) { const n = new Layer(l.name, l.w, l.h); n.ctx.drawImage(l.canvas, 0, 0); if (l.mask) { n.mask = canvas(l.w, l.h, 'mask'); n.mask.getContext('2d').drawImage(l.mask, 0, 0); }
  Object.assign(n, { ownName: l.ownName, maskOn: l.maskOn, opacity: l.opacity, clip: l.clip, parent: l.parent, material: { ...l.material }, engrave: { ...l.engrave, fill: 'none', shade: shade ? l.engrave.shade : 0 } }); n.touch(); return n; }
/* the grooves of everything visible under pid (a group's id, or null for the page) as new layers without a parent; masks and clipping of the tree go into their pixels */
export function grooveLayers(layers, pid, W, H) { const out = new Map(), t = canvas(W, H, 'tmp'), g = t.getContext('2d');
  const add = (ly, op, masks, base) => { if (isBlank(ly)) return; g.globalCompositeOperation = 'copy'; g.drawImage(ly.canvas, 0, 0); g.globalCompositeOperation = 'destination-in'; for (const m of masks) g.drawImage(m, 0, 0); if (base) { g.drawImage(base.ly.canvas, 0, 0); for (const m of base.masks) g.drawImage(m, 0, 0); }
    const key = cutOf(ly.engrave) + op.toFixed(3); let n = out.get(key); if (!n) { n = new Layer(ly.name, W, H); Object.assign(n, { ownName: ly.ownName, opacity: op, material: { ...ly.material }, engrave: { ...ly.engrave, fill: 'none', shade: 0 } }); out.set(key, n); } n.ctx.drawImage(t, 0, 0); n.touch(); };
  const walk = (p, op, masks) => { let base = null; for (const ly of childrenOf(layers, p)) { if (!ly.visible || (!isGroup(ly) && !isAdj(ly) && ly.empty)) { if (!ly.clip) base = false; continue; } if (ly.clip && base === false) continue;
    const m = ly.mask && ly.maskOn ? [...masks, ly.mask] : masks; if (isGroup(ly)) { walk(ly.id, op * ly.opacity, m); base = null; continue; } if (isAdj(ly)) continue; const b = ly.clip && base ? base : null; if (!b) base = { ly, masks: m }; if (engraved(ly)) add(ly, op * ly.opacity, m, b); } };
  walk(pid, 1, []); release(t); return [...out.values()].filter(n => !isBlank(n)); }
export async function engraveDialog(S) {
  const L0 = S.doc.layer; if (!L0) return false; const f = S.doc.face, k = S.doc.res || 1;
  const targets = L0.kind === 'group' ? (() => { const ids = descendantIds(f.layers, L0.id); return f.layers.filter(l => ids.has(l.id) && (l.kind || 'pixel') === 'pixel'); })() : L0.kind === 'adj' ? [] : [L0];
  if (!targets.length) { toast('Kazıma boya katmanlarında çalışır.'); return false; }
  const olds = targets.map(t => t.engrave || null), had = olds.some(Boolean), old = olds.find(Boolean) || engraveDefaults(S.doc), side = S.doc.side;
  const show = () => { for (const t of targets) touchSettings(t); S.faceRev[side]++; S.view.redraw(); S.schedule3d(); }, put = (list) => { targets.forEach((t, i) => { t.engrave = list[i]; }); show(); };
  const px = (v) => Math.round(v / k * 2) / 2, KEYS = ['depth', 'soft', 'profile', 'src', 'fill', 'shade'];
  const start = { depth: px(old.depth), soft: Math.max(1, px(old.soft)), profile: old.profile, src: old.src, fill: old.fill, shade: Math.round(old.shade) };
  /* only what was changed in the window goes to the layers: those of a group keep their other settings, and nothing is rounded by just looking */
  const moved = new Set(), last = { ...start }, note = (v) => { for (const key of KEYS) if (v[key] !== last[key]) { moved.add(key); last[key] = v[key]; } };
  const same = (v) => olds.map(o => { const e = { ...(o || old) }; for (const key of moved) e[key] = key === 'depth' || key === 'soft' ? v[key] * k : v[key]; return e; });
  let timer = null, open = true, off = false; const live = (v) => { note(v); clearTimeout(timer); const c = { ...v }; timer = setTimeout(() => { if (open) put(same(c)); }, 60); };
  /* a preset moves the window's own controls, so the numbers shown are the ones used */
  const preset = (p) => { const rows = document.querySelector('#modalRoot .modal').querySelectorAll('.row'); KEYS.forEach((key, i) => { if (!(key in p)) return; moved.add(key); const c = rows[i].querySelector('select') || rows[i].querySelector('input[type=range]'); c.value = p[key]; c.dispatchEvent(new Event(c.tagName === 'SELECT' ? 'change' : 'input')); }); };
  const remove = had ? h('button', { class: 'btn', onclick: (e) => { off = true; e.target.closest('.modal').querySelector('.btn.accent').click(); } }, 'Kazımayı kaldır') : null;
  const v = await dialog({ title: 'Kazıma', width: 540, extra: remove, fields: [
    { type: 'info', label: 'Bu katmandaki çizim, yazı, desen ya da resim yüzeye oyulur. Pikseller değişmez: derinliği ve kenarı istediğin zaman buradan yeniden ayarlarsın.' },
    { key: 'depth', label: 'Derinlik', type: 'range', min: 0.5, max: 60, step: 0.5, value: start.depth },
    { key: 'soft', label: 'Kenar yumuşaklığı', type: 'range', min: 1, max: 80, step: 0.5, value: start.soft },
    { key: 'profile', label: 'Kenar biçimi', type: 'select', value: old.profile, options: PROFILES },
    { key: 'src', label: 'Oyulan yer', type: 'select', value: old.src, options: [['alpha', 'Boyalı her yer'], ['dark', 'Koyu yerler (resim için)'], ['light', 'Açık yerler (resim için)']] },
    { key: 'fill', label: 'Oyuğun içi', type: 'select', value: old.fill, options: [['own', 'Katmanın rengi ve malzemesi'], ['none', 'Alttaki yüzey (yalnızca oyuk)']] },
    { key: 'shade', label: 'Oyuk gölgesi', type: 'range', min: 0, max: 100, value: start.shade },
  ], body: h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;align-items:center' }, h('span', { class: 'hint' }, 'Hazır ayarlar:'), PRESETS.map(([n, p]) => h('button', { class: 'btn small', onclick: () => preset(p) }, n))), onChange: live });
  open = false; clearTimeout(timer); if (!v) { put(olds); S.refreshLayers(); return false; }
  if (!off) { note(v); if (!moved.size && olds.every(Boolean)) return false; }
  const neu = off ? targets.map(() => null) : same(v); put(neu);
  S.commit({ label: off ? 'Kazımayı kaldır' : 'Kazıma', bytes: 0, undo() { targets.forEach((t, i) => { t.engrave = olds[i]; t.touch(); }); }, redo() { targets.forEach((t, i) => { t.engrave = neu[i]; t.touch(); }); } }); S.refreshLayers(); return true;
}
