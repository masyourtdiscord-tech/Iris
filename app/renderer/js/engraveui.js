// The engraving window (Katman → Kazıma…): cuts the active layer, or every paint layer of the active group, into the surface; live in 2D and 3D.
// Lengths are shown in the template's full-size pixels, so the numbers mean the same in Hafif mode (half-size documents).
import { h, dialog, toast } from './util.js';
import { descendantIds } from './doc.js';
import { ENGRAVE_DEF, PROFILES, samePixels } from './engrave.js';

const PRESETS = [['İnce çizgi', { depth: 4, soft: 3, profile: 'v', shade: 60 }], ['Derin oyma', { depth: 16, soft: 10, profile: 'round', shade: 70 }], ['V oluk', { depth: 12, soft: 16, profile: 'v', shade: 50 }], ['Yumuşak çukur', { depth: 10, soft: 26, profile: 'bowl', shade: 40 }]];
/* the starting settings in this document's pixels */
export const engraveDefaults = (doc, o = {}) => { const k = doc.res || 1, e = { ...ENGRAVE_DEF, ...o }; return { ...e, depth: e.depth * k, soft: e.soft * k }; };
export async function engraveDialog(S) {
  const L0 = S.doc.layer; if (!L0) return false; const f = S.doc.face, k = S.doc.res || 1;
  const targets = L0.kind === 'group' ? (() => { const ids = descendantIds(f.layers, L0.id); return f.layers.filter(l => ids.has(l.id) && (l.kind || 'pixel') === 'pixel'); })() : L0.kind === 'adj' ? [] : [L0];
  if (!targets.length) { toast('Kazıma boya katmanlarında çalışır.'); return false; }
  const olds = targets.map(t => t.engrave || null), had = olds.some(Boolean), old = olds.find(Boolean) || engraveDefaults(S.doc), side = S.doc.side;
  const show = () => { for (const t of targets) { t.touch(); samePixels(t); } S.faceRev[side]++; S.view.redraw(); S.schedule3d(); }, put = (list) => { targets.forEach((t, i) => { t.engrave = list[i]; }); show(); };
  const px = (v) => Math.round(v / k * 2) / 2, of = (v) => ({ depth: v.depth * k, soft: v.soft * k, profile: v.profile, src: v.src, fill: v.fill, shade: v.shade }), same = (v) => targets.map(() => of(v));
  let timer = null, open = true, off = false; const live = (v) => { clearTimeout(timer); const c = { ...v }; timer = setTimeout(() => { if (open) put(same(c)); }, 60); };
  const KEYS = ['depth', 'soft', 'profile', 'src', 'fill', 'shade'];
  /* a preset moves the window's own controls, so the numbers shown are the ones used */
  const preset = (p) => { const rows = document.querySelector('#modalRoot .modal').querySelectorAll('.row'); KEYS.forEach((key, i) => { if (!(key in p)) return; const c = rows[i].querySelector('select') || rows[i].querySelector('input[type=range]'); c.value = p[key]; c.dispatchEvent(new Event(c.tagName === 'SELECT' ? 'change' : 'input')); }); };
  const remove = had ? h('button', { class: 'btn', onclick: (e) => { off = true; e.target.closest('.modal').querySelector('.btn.accent').click(); } }, 'Kazımayı kaldır') : null;
  const v = await dialog({ title: 'Kazıma', width: 540, extra: remove, fields: [
    { type: 'info', label: 'Bu katmandaki çizim, yazı, desen ya da resim yüzeye oyulur. Pikseller değişmez: derinliği ve kenarı istediğin zaman buradan yeniden ayarlarsın.' },
    { key: 'depth', label: 'Derinlik', type: 'range', min: 0.5, max: 60, step: 0.5, value: px(old.depth) },
    { key: 'soft', label: 'Kenar yumuşaklığı', type: 'range', min: 1, max: 80, step: 0.5, value: Math.max(1, px(old.soft)) },
    { key: 'profile', label: 'Kenar biçimi', type: 'select', value: old.profile, options: PROFILES },
    { key: 'src', label: 'Oyulan yer', type: 'select', value: old.src, options: [['alpha', 'Boyalı her yer'], ['dark', 'Koyu yerler (resim için)'], ['light', 'Açık yerler (resim için)']] },
    { key: 'fill', label: 'Oyuğun içi', type: 'select', value: old.fill, options: [['own', 'Katmanın rengi ve malzemesi'], ['none', 'Alttaki yüzey (yalnızca oyuk)']] },
    { key: 'shade', label: 'Oyuk gölgesi', type: 'range', min: 0, max: 100, value: Math.round(old.shade) },
  ], body: h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;align-items:center' }, h('span', { class: 'hint' }, 'Hazır ayarlar:'), PRESETS.map(([n, p]) => h('button', { class: 'btn small', onclick: () => preset(p) }, n))), onChange: live });
  open = false; clearTimeout(timer); if (!v) { put(olds); S.refreshLayers(); return false; }
  const neu = off ? targets.map(() => null) : same(v); put(neu);
  S.commit({ label: off ? 'Kazımayı kaldır' : 'Kazıma', bytes: 0, undo() { targets.forEach((t, i) => { t.engrave = olds[i]; t.touch(); }); }, redo() { targets.forEach((t, i) => { t.engrave = neu[i]; t.touch(); }); } }); S.refreshLayers(); return true;
}
