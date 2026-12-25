// Panels: toolbar, options bar, colour, brushes / patterns / swatches, layers, history.
import { tr, trPattern } from './i18n.js';
import { $, $$, h, canvas, clamp, hex2rgb, rgb2hex, rgb2hsv, hsv2rgb, toast } from './util.js';
import { iconSvg, TOOL_ORDER } from './tools.js';
import { BLENDS, MATERIALS, hasStyle } from './doc.js';
import { ADJ_TYPES } from './adjcore.js';

// ---------- context menu ----------
export function contextMenu(x, y, items) {
  closeMenu(); const m = h('div', { id: 'ctxMenu', style: `position:fixed;left:${x}px;top:${y}px;z-index:70;background:var(--bg2);color:var(--txt);border:1px solid var(--line);border-radius:6px;padding:4px 0;min-width:200px;box-shadow:0 8px 24px rgba(0,0,0,.4)` });
  for (const it of items) { if (it === '-') { m.append(h('div', { style: 'height:1px;background:var(--line);margin:4px 0' })); continue; }
    m.append(h('div', { style: 'padding:6px 14px;cursor:pointer;' + (it.disabled ? 'opacity:.4' : ''), onmouseenter: (e) => { e.target.style.background = 'var(--acc2)'; e.target.style.color = '#fff'; }, onmouseleave: (e) => { e.target.style.background = ''; e.target.style.color = ''; }, onclick: () => { closeMenu(); !it.disabled && it.fn(); } }, it.label)); }
  m.style.maxHeight = 'calc(100vh - 8px)'; m.style.overflowY = 'auto';
  /* kept inside the window; measured again on the next frame, because the translation (longer German text) can make the menu taller after it is shown */
  const fit = () => { if (!m.isConnected) return; const r = m.getBoundingClientRect(); if (r.bottom > innerHeight - 4) m.style.top = Math.max(4, innerHeight - r.height - 4) + 'px'; if (r.right > innerWidth - 4) m.style.left = Math.max(4, innerWidth - r.width - 4) + 'px'; };
  document.body.append(m); fit(); requestAnimationFrame(fit);
  setTimeout(() => document.addEventListener('mousedown', outside, true)); document.addEventListener('keydown', menuKey, true);
}
function outside(e) { if (!e.target.closest('#ctxMenu')) closeMenu(); }
/* Escape closes an open menu and goes no further (it used to leave the menu open and cancel the selection / transform under it) */
function menuKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); } }
export function closeMenu() { const m = $('#ctxMenu'); if (m) m.remove(); document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', menuKey, true); }

// ---------- toolbar ----------
export function buildToolbar(S) {
  const tb = $('#toolbar'); tb.innerHTML = ''; S.groupPick = S.groupPick || {};
  for (const grp of TOOL_ORDER) {
    if (grp === '-') { tb.append(h('div', { class: 'tb-sep' })); continue; }
    const cur = S.groupPick[grp[0]] || grp[0], t = S.tools[cur];
    const el = h('div', { class: 'tool' + (S.tool && grp.includes(S.tool.id) ? ' on' : ''), title: t.name + (t.key ? ` (${t.key})` : '') + (grp.length > 1 ? ' · sağ tık: diğer araçlar' : '') });
    el.innerHTML = iconSvg(t.icon) + (grp.length > 1 ? '<span class="more"></span>' : '');
    el.onclick = () => S.setTool(cur);
    el.oncontextmenu = (e) => { e.preventDefault(); if (grp.length < 2) return; const r = el.getBoundingClientRect(); contextMenu(r.right + 4, r.top, grp.map(id => ({ label: `${S.tools[id].name}  (${S.tools[id].key})`, fn: () => { S.groupPick[grp[0]] = id; S.setTool(id); } }))); };
    tb.append(el);
  }
  const sw = h('div', { class: 'swatches' }, h('div', { class: 'fg', style: `background:${S.fg}`, title: 'Ön plan rengi', onclick: () => { S.colorTarget = 'fg'; refreshColor(S); } }),
    h('div', { class: 'bg', style: `background:${S.bg}`, title: 'Arka plan rengi', onclick: () => { S.colorTarget = 'bg'; refreshColor(S); } }),
    h('div', { class: 'sw', title: 'Renkleri değiştir (X)', onclick: () => S.swapColors() }, '⇄'), h('div', { class: 'df', title: 'Siyah / beyaz (D)', onclick: () => S.defaultColors() }, '◩'));
  tb.append(sw);
}

// ---------- options bar ----------
/* free transform: on a weapon the picture is sized to the weapon's outline (all of it inside, or covering it all); a plain image fits its canvas as before */
function fitButtons(S, F) { const D = S.doc, box = !D.meta.custom && D.tpl[D.side] && D.tpl[D.side].bbox;
  const to = (b, k) => { F.sx = k * Math.sign(F.sx); F.sy = k * Math.sign(F.sy); F.cx = b.x + b.w / 2; F.cy = b.y + b.h / 2; F.rot = 0; S.updateFloat(); }, b = (label, title, fn) => h('button', { class: 'btn small', title, onclick: fn }, label);
  if (!box) return [b('Sığdır', '', () => to({ x: 0, y: 0, w: D.W, h: D.H }, Math.min(D.W / F.w, D.H / F.h) * 0.9))];
  return [b('Silaha sığdır', 'Tamamı silahın sınırları içinde kalır', () => to(box, Math.min(box.w / F.w, box.h / F.h))), b('Silahı kapla', 'Silahın her yerini kaplayacak kadar büyür', () => to(box, Math.max(box.w / F.w, box.h / F.h)))]; }
export function buildOptions(S) {
  const bar = $('#optionsBar'), t = S.tool; bar.innerHTML = ''; if (!t) return; const o = S.opts[t.id] || {};
  /* the bar has no visible scrollbar: the mouse wheel scrolls it sideways when the tool's options are wider than the window */
  bar.onwheel = (e) => { if (bar.scrollWidth > bar.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.target.tagName !== 'INPUT') { bar.scrollLeft += e.deltaY; e.preventDefault(); } };
  bar.append(h('span', { class: 'tname' }, t.name));
  for (const f of t.opts || []) {
    if (f.type === 'brush') { const b = S.brushOf(t.id), pv = canvas(60, 60); drawTipPreview(pv, b);
      bar.append(h('span', { class: 'brush-pick', title: 'Fırça seç', onclick: (e) => brushPopup(S, e.currentTarget, t.id) }, pv, h('span', b.builtin ? {} : { 'data-noi18n': '' }, b.name), ' ▾')); continue; }
    if (f.type === 'info') { bar.append(h('span', { class: 'grp', style: 'color:var(--dim)' }, f.label)); continue; }
    if (f.type === 'buttons') { bar.append(h('span', { class: 'grp' }, f.items.map(([l, c]) => h('button', { class: 'btn small', onclick: () => S.cmd(c) }, l)))); continue; }
    if (f.type === 'transformInfo') { const F = S.float; if (!F) continue;
      const md = F.mode || 'free', seg = h('span', { class: 'seg' }); for (const [m, l] of [['free', 'Serbest'], ['distort', 'Perspektif'], ['warp', 'Çarpıtma']]) seg.append(h('button', { class: md === m ? 'on' : '', onclick: () => S.setFloatMode(m) }, l)); bar.append(seg);
      if (md !== 'free') { if (md === 'warp') bar.append(h('span', { class: 'grp' }, 'Hazır:', ...[['arc', 'Yay ⌒'], ['arcDown', 'Yay ⌣'], ['bulge', 'Bombe'], ['flag', 'Dalga']].map(([k, l]) => h('button', { class: 'btn small', onclick: () => S.warpPreset(k) }, l))));
        bar.append(h('button', { class: 'btn small accent', onclick: () => S.commitFloat('Serbest dönüştür') }, '✓ Uygula (Enter)'), h('button', { class: 'btn small', onclick: () => S.cancelFloat() }, '✕ İptal (Esc)'),
          h('span', { class: 'grp', style: 'color:var(--dim)' }, md === 'warp' ? 'Noktaları sürükleyerek bük · içeriden sürükle: taşı' : 'Köşeleri tek tek sürükle (perspektif) · içeriden sürükle: taşı')); continue; }
      /* an emptied box (NaN) or a 0 % scale would collapse the floating pixels: the old value is put back instead */
      const num = (lbl, val, set, step = 1, nz = false) => { const i = h('input', { type: 'number', value: (+val).toFixed(1), step }); i.onchange = () => { const v = i.value === '' ? NaN : +i.value; if (!Number.isFinite(v) || (nz && v === 0)) { i.value = (+val).toFixed(1); return; } set(v); S.updateFloat(); }; return h('span', { class: 'grp' }, lbl, i); };
      bar.append(num('G %', F.sx * 100, v => F.sx = v / 100, 1, true), num('Y %', F.sy * 100, v => F.sy = v / 100, 1, true), num('Açı °', F.rot * 180 / Math.PI, v => F.rot = v * Math.PI / 180),
        h('button', { class: 'btn small', onclick: () => { F.sx = -F.sx; S.updateFloat(); } }, '⇋ Yatay çevir'), h('button', { class: 'btn small', onclick: () => { F.sy = -F.sy; S.updateFloat(); } }, '⇅ Dikey çevir'),
        ...fitButtons(S, F),
        h('button', { class: 'btn small accent', onclick: () => S.commitFloat('Serbest dönüştür') }, '✓ Uygula (Enter)'), h('button', { class: 'btn small', onclick: () => S.cancelFloat() }, '✕ İptal (Esc)'),
        h('span', { class: 'grp', style: 'color:var(--dim)' }, 'Köşe: oranlı (Shift: serbest) · Alt: merkezden · dışarıda sürükle: döndür'));
      continue; }
    const g = h('span', { class: 'grp', title: f.tip || '' }); if (f.label && f.type !== 'check') g.append(f.label);
    if (f.type === 'range') {
      const toPos = (v) => f.log ? Math.log(v / f.min) / Math.log(f.max / f.min) * 1000 : v, fromPos = (p) => f.log ? Math.round(f.min * Math.pow(f.max / f.min, p / 1000)) : +p;
      const r = h('input', { type: 'range', min: f.log ? 0 : f.min, max: f.log ? 1000 : f.max, value: toPos(o[f.k]) }), n = h('input', { type: 'number', min: f.min, max: f.max, value: o[f.k] });
      /* number boxes: an emptied box puts the current value back, an out-of-range value is shown clamped (it used to stay on screen while the clamped one was used) */
      r.oninput = () => { o[f.k] = fromPos(r.value); n.value = o[f.k]; S.view.redraw(); }; n.onchange = () => { if (n.value === '' || !Number.isFinite(+n.value)) { n.value = o[f.k]; return; } o[f.k] = clamp(+n.value, f.min, f.max); n.value = o[f.k]; r.value = toPos(o[f.k]); S.view.redraw(); };
      g.append(r, n, f.unit || '');
    } else if (f.type === 'number') { const n = h('input', { type: 'number', min: f.min, max: f.max, value: o[f.k] }); n.onchange = () => { if (n.value === '' || !Number.isFinite(+n.value)) { n.value = o[f.k]; return; } o[f.k] = clamp(+n.value, f.min, f.max); n.value = o[f.k]; }; g.append(n, f.unit || ''); }
    else if (f.type === 'check') { const c = h('input', { type: 'checkbox', checked: !!o[f.k] }); c.onchange = () => { o[f.k] = c.checked; }; g.append(h('label', { class: 'chk' }, c, f.label)); }
    else if (f.type === 'seg') { const sg = h('span', { class: 'seg' }); for (const [v, lbl] of f.options) sg.append(h('button', { class: o[f.k] === v ? 'on' : '', onclick: () => { o[f.k] = v; buildOptions(S); } }, lbl)); g.append(sg); }
    else if (f.type === 'select') { const opts = typeof f.options === 'function' ? f.options() : f.options; const s = h('select', {}, opts.map(([v, l, own]) => h('option', { value: v, selected: String(o[f.k]) === String(v), 'data-noi18n': own ? '' : null }, l))); s.onchange = () => { o[f.k] = s.value; }; g.append(s); }
    bar.append(g);
  }
  if (['brush', 'eraser', 'clone', 'smudge', 'dodge', 'burn'].includes(t.id)) bar.append(h('button', { class: 'btn small', onclick: () => S.brushSettings(t.id) }, 'Fırça ayarları…'));
  /* options wider than the window: ‹ › buttons at the ends (only while there is more to see that way); they stay put while the bar scrolls (sticky) */
  const arrow = (dir) => h('button', { class: 'ob-arrow ob-' + (dir < 0 ? 'l' : 'r'), title: dir < 0 ? 'Sola kaydır' : 'Sağa kaydır', onclick: () => bar.scrollBy({ left: dir * bar.clientWidth * 0.6, behavior: 'smooth' }) }, dir < 0 ? '‹' : '›');
  const aL = arrow(-1), aR = arrow(1); bar.prepend(aL); bar.append(aR);
  const upd = () => { const over = bar.scrollWidth > bar.clientWidth + 2; aL.hidden = !over || bar.scrollLeft < 4; aR.hidden = !over || bar.scrollLeft > bar.scrollWidth - bar.clientWidth - 4; };
  bar._upd = upd; bar.onscroll = upd; if (!bar._ro) { bar._ro = new ResizeObserver(() => bar._upd && bar._upd()); bar._ro.observe(bar); } requestAnimationFrame(upd);
}
export function drawTipPreview(c, b) { const g = c.getContext('2d'), W = c.width; g.clearRect(0, 0, W, W); g.fillStyle = '#fff'; g.fillRect(0, 0, W, W);
  const tip = b.kind === 'image' ? b.tip : null; const t = canvas(W, W), tg = t.getContext('2d');
  if (tip) tg.drawImage(tip, 4, 4, W - 8, W - 8); else { const r = W / 2 - 4, gr = tg.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, r); const hd = clamp(b.hardness ?? 1, 0, 0.99); gr.addColorStop(0, '#fff'); gr.addColorStop(hd, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); tg.fillStyle = gr; tg.save(); tg.translate(W / 2, W / 2); tg.rotate((b.angle || 0) * Math.PI / 180); tg.scale(1, b.roundness || 1); tg.beginPath(); tg.arc(0, 0, r, 0, 7); tg.restore(); tg.save(); tg.translate(W / 2, W / 2); tg.rotate((b.angle || 0) * Math.PI / 180); tg.scale(1, b.roundness || 1); tg.translate(-W / 2, -W / 2); tg.fillRect(0, 0, W, W); tg.restore(); }
  tg.globalCompositeOperation = 'source-in'; tg.fillStyle = '#111'; tg.fillRect(0, 0, W, W); g.drawImage(t, 0, 0); }
function brushPopup(S, anchor, toolId) {
  closeMenu(); const r = anchor.getBoundingClientRect(); const m = h('div', { id: 'ctxMenu', style: `position:fixed;left:${r.left}px;top:${r.bottom + 4}px;z-index:70;background:var(--bg2);border:1px solid var(--line);border-radius:8px;padding:10px;width:360px;box-shadow:0 8px 24px rgba(0,0,0,.4)` });
  const grid = h('div', { class: 'bgrid', style: 'max-height:300px' }); fillBrushGrid(S, grid, toolId, () => { closeMenu(); buildOptions(S); });
  const acts = h('div', { class: 'bactions' }); const drawActs = () => { acts.innerHTML = ''; acts.append(h('button', { class: 'btn small', onclick: () => { closeMenu(); S.cmd('importBrush'); } }, '+ Fırça içe aktar (PNG / .abr)'), h('button', { class: 'btn small', onclick: () => { closeMenu(); S.brushSettings(toolId); } }, 'Ayarlar…'));
    const tg = hiddenToggle(S, 'brushes', () => { fillBrushGrid(S, grid, toolId, () => { closeMenu(); buildOptions(S); }); drawActs(); }); if (tg) acts.append(tg); };
  drawActs(); grid.addEventListener('hidchange', drawActs);
  m.append(grid, acts);
  document.body.append(m); setTimeout(() => document.addEventListener('mousedown', outside, true)); document.addEventListener('keydown', menuKey, true);
}
/* hiding brushes and patterns (built-in ones too): a hidden item leaves the panels until "Gizlenenleri göster" is on; nothing is deleted */
const hidList = (S, k) => { if (!S.hidden) S.hidden = { brushes: [], patterns: [] }; return S.hidden[k] || (S.hidden[k] = []); };
const isHidden = (S, k, id) => hidList(S, k).includes(id);
function hideBtn(S, k, id, redraw) { const on = isHidden(S, k, id);
  return h('span', { class: 'hd', title: on ? 'Göster' : 'Gizle', onclick: (e) => { e.stopPropagation(); const L = hidList(S, k); if (on) L.splice(L.indexOf(id), 1); else L.push(id); S.saveSettings && S.saveSettings(); redraw(); } }, on ? '◉' : '⊘'); }
function hiddenToggle(S, k, redraw) { const n = hidList(S, k).length; if (!n && !S.showHidden) return null;
  return h('button', { class: 'btn small', onclick: () => { S.showHidden = !S.showHidden; redraw(); } }, S.showHidden ? 'Gizlenenleri sakla' : `Gizlenenleri göster (${n})`); }
function fillBrushGrid(S, grid, toolId, after) {
  grid.innerHTML = ''; const cur = S.opts[toolId] ? S.opts[toolId].brushId : S.opts.brush.brushId;
  for (const b of S.brushes) { const hid = isHidden(S, 'brushes', b.id); if (hid && !S.showHidden && b.id !== cur) continue; const c = canvas(64, 64); drawTipPreview(c, b);
    /* the user's own names are never translated: their tooltip sits on the canvas and the protected name strip, not on the item (whose ✕ tooltip is translated) */
    if (!b.builtin) c.title = b.name;
    const it = h('div', { class: 'bitem' + (b.id === cur ? ' on' : '') + (hid ? ' hid' : ''), title: b.builtin ? b.name : null, onclick: () => { (S.opts[toolId] || S.opts.brush).brushId = b.id; after && after(); } }, c, h('span', { class: 'nm', ...(b.builtin ? {} : { 'data-noi18n': '', title: b.name }) }, b.name));
    if (!b.builtin) it.append(h('span', { class: 'x', title: 'Sil', onclick: (e) => { e.stopPropagation(); S.deleteBrush(b.id); fillBrushGrid(S, grid, toolId, after); } }, '✕'));
    it.append(hideBtn(S, 'brushes', b.id, () => { fillBrushGrid(S, grid, toolId, after); grid.dispatchEvent(new Event('hidchange')); }));
    grid.append(it); }
}

// ---------- colour panel ----------
let cpState = null;
export function buildColor(S) {
  const pb = $('#pColor .pb'); pb.innerHTML = '';
  const sv = canvas(256, 140), hue = canvas(16, 140); sv.className = 'sv'; hue.className = 'hue';
  const hex = h('input', { type: 'text', maxlength: 7 }), R = h('input', { type: 'number', min: 0, max: 255 }), G = h('input', { type: 'number', min: 0, max: 255 }), B = h('input', { type: 'number', min: 0, max: 255 });
  const tgt = h('span', { class: 'seg', style: 'display:inline-flex;border:1px solid #3d4046;border-radius:5px;overflow:hidden' });
  /* the colours used last (painted, filled, typed with): click sets the foreground (or the background while it is the target), right-click removes */
  const rec = h('div', { class: 'recent-colors', title: 'Son kullanılan renkler · sağ tık: kaldır' });
  pb.append(h('div', { class: 'cp' }, sv, hue), h('div', { class: 'cp-row' }, tgt, hex), h('div', { class: 'cp-row' }, 'R', R, 'G', G, 'B', B), rec);
  cpState = { sv, hue, hex, R, G, B, tgt, rec, hsv: [0, 0, 0] };
  const pickSV = (e) => { const r = sv.getBoundingClientRect(); const s = clamp((e.clientX - r.left) / r.width), v = 1 - clamp((e.clientY - r.top) / r.height); cpState.hsv[1] = s; cpState.hsv[2] = v; apply(); };
  const pickH = (e) => { const r = hue.getBoundingClientRect(); cpState.hsv[0] = clamp((e.clientY - r.top) / r.height) * 359.9; apply(); };
  /* a cancelled pointer (touch / pen) never sends pointerup: lostpointercapture ends the drag too, or hovering would keep picking colours */
  const drag = (el, fn) => el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); fn(e); const mv = (ev) => fn(ev), up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('lostpointercapture', up); }; el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('lostpointercapture', up); });
  drag(sv, pickSV); drag(hue, pickH);
  const apply = () => { const c = rgb2hex(...hsv2rgb(...cpState.hsv)); S.colorTarget === 'bg' ? S.setBg(c, true) : S.setFg(c, true); paint(); };
  hex.onchange = () => { if (/^#?[0-9a-f]{6}$/i.test(hex.value)) { const c = hex.value.startsWith('#') ? hex.value : '#' + hex.value; S.colorTarget === 'bg' ? S.setBg(c) : S.setFg(c); } };
  for (const inp of [R, G, B]) inp.onchange = () => { if ([R, G, B].some(i => i.value === '')) { refreshColor(S); return; } const c = rgb2hex(+R.value, +G.value, +B.value); S.colorTarget === 'bg' ? S.setBg(c) : S.setFg(c); };
  refreshColor(S);
}
export function refreshRecentColors(S) { if (!cpState || !cpState.rec) return; const el = cpState.rec; el.innerHTML = '';
  for (const c of (S.recentColors || [])) el.append(h('div', { style: `background:${c}`, title: c, onclick: () => (S.colorTarget === 'bg' ? S.setBg(c) : S.setFg(c)), oncontextmenu: (e) => { e.preventDefault(); S.recentColors = S.recentColors.filter(x => x !== c); S.saveSettings && S.saveSettings(); refreshRecentColors(S); } }));
  el.hidden = !el.children.length; }
export function refreshColor(S) {
  if (!cpState) return; const c = S.colorTarget === 'bg' ? S.bg : S.fg, rgb = hex2rgb(c); const hsv = rgb2hsv(...rgb);
  if (hsv[1] > 0 && hsv[2] > 0) cpState.hsv[0] = hsv[0]; cpState.hsv[1] = hsv[1]; cpState.hsv[2] = hsv[2];
  cpState.hex.value = c; cpState.R.value = rgb[0]; cpState.G.value = rgb[1]; cpState.B.value = rgb[2];
  cpState.tgt.innerHTML = ''; for (const [k, l] of [['fg', 'Ön plan'], ['bg', 'Arka plan']]) cpState.tgt.append(h('button', { style: `border:0;padding:3px 8px;cursor:pointer;background:${S.colorTarget === k ? 'var(--acc2)' : 'var(--inp)'};color:${S.colorTarget === k ? '#fff' : 'var(--txt)'}`, onclick: () => { S.colorTarget = k; refreshColor(S); } }, l));
  refreshRecentColors(S);
  const fgEl = $('.swatches .fg'), bgEl = $('.swatches .bg'); if (fgEl) { fgEl.style.background = S.fg; bgEl.style.background = S.bg; fgEl.style.outline = S.colorTarget === 'fg' ? '2px solid #4c8dff' : ''; bgEl.style.outline = S.colorTarget === 'bg' ? '2px solid #4c8dff' : ''; }
  paint();
}
function paint() {
  const { sv, hue, hsv } = cpState; const g = sv.getContext('2d'), W = sv.width, H = sv.height;
  g.fillStyle = rgb2hex(...hsv2rgb(hsv[0], 1, 1)); g.fillRect(0, 0, W, H);
  let gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.strokeStyle = hsv[2] > 0.5 ? '#000' : '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(hsv[1] * W, (1 - hsv[2]) * H, 6, 0, 7); g.stroke();
  const hg = hue.getContext('2d'); const hgr = hg.createLinearGradient(0, 0, 0, hue.height); for (let i = 0; i <= 6; i++) hgr.addColorStop(i / 6, `hsl(${i * 60},100%,50%)`); hg.fillStyle = hgr; hg.fillRect(0, 0, 16, hue.height);
  hg.fillStyle = '#fff'; hg.fillRect(0, hsv[0] / 360 * hue.height - 1.5, 16, 3);
}

// ---------- brushes / patterns / swatches ----------
export function buildBrushPanel(S) {
  const p = $('#pBrushes'), pb = $('.pb', p), tab = S.brushTab || 'brush';
  $$('.ph button', p).forEach(b => { b.classList.toggle('on', b.dataset.t === tab); b.onclick = () => { S.brushTab = b.dataset.t; buildBrushPanel(S); }; });
  pb.innerHTML = '';
  if (tab === 'history') { buildHistory(S); return; }
  if (tab === 'brush') { const grid = h('div', { class: 'bgrid' }); const tid = ['eraser', 'clone', 'smudge', 'dodge', 'burn'].includes(S.tool?.id) ? S.tool.id : 'brush'; fillBrushGrid(S, grid, tid, () => { buildBrushPanel(S); buildOptions(S); }); grid.addEventListener('hidchange', () => buildBrushPanel(S));
    pb.append(grid, h('div', { class: 'bactions' }, h('button', { class: 'btn small', onclick: () => S.cmd('importBrush') }, '+ Fırça (PNG / .abr)'), h('button', { class: 'btn small', onclick: () => S.cmd('defineBrush') }, 'Seçimden fırça'), h('button', { class: 'btn small', onclick: () => S.brushSettings(tid) }, 'Ayarlar…'), hiddenToggle(S, 'brushes', () => buildBrushPanel(S)))); }
  else if (tab === 'pattern') { const grid = h('div', { class: 'bgrid' });
    for (const pt of S.patterns) { const hid = isHidden(S, 'patterns', pt.id); if (hid && !S.showHidden && S.pattern !== pt) continue; const c = canvas(64, 64), g = c.getContext('2d'); g.fillStyle = g.createPattern(pt.tile, 'repeat'); g.fillRect(0, 0, 64, 64);
      if (!pt.builtin) c.title = pt.name;
      const it = h('div', { class: 'bitem pat' + (S.pattern === pt ? ' on' : '') + (hid ? ' hid' : ''), title: pt.builtin ? pt.name : null, onclick: () => { S.pattern = pt;
        /* with the brush active the pattern goes to the brush (its own colours unless "Desen + renk" is already on), otherwise to the bucket */
        if (S.tool && S.tool.id === 'brush') { if (S.opts.brush.source !== 'tint') S.opts.brush.source = 'pattern'; buildBrushPanel(S); buildOptions(S); toast(`Desen: ${pt.name} (Fırça → Desen)`); return; }
        S.opts.bucket.source = 'pattern'; buildBrushPanel(S); if (S.tool && S.tool.id === 'bucket') buildOptions(S); toast(`Desen: ${pt.name} (Boya kovası → Desen)`); } }, c, h('span', { class: 'nm', ...(pt.builtin ? {} : { 'data-noi18n': '', title: pt.name }) }, pt.name));
      if (!pt.builtin) it.append(h('span', { class: 'x', title: 'Sil', onclick: (e) => { e.stopPropagation(); S.deletePattern(pt.id); buildBrushPanel(S); } }, '✕'));
      it.append(hideBtn(S, 'patterns', pt.id, () => buildBrushPanel(S))); grid.append(it); }
    pb.append(grid, h('div', { class: 'bactions' }, h('button', { class: 'btn small', onclick: () => S.cmd('importPattern') }, '+ Görselden desen'), h('button', { class: 'btn small', onclick: () => S.cmd('definePattern') }, 'Seçimden desen'), h('button', { class: 'btn small', onclick: () => { S.setTool('bucket'); S.opts.bucket.source = 'pattern'; buildOptions(S); } }, 'Kovayla uygula'),
      h('button', { class: 'btn small', onclick: () => { S.setTool('brush'); if (S.opts.brush.source !== 'tint') S.opts.brush.source = 'pattern'; buildOptions(S); } }, 'Fırçayla boya'), hiddenToggle(S, 'patterns', () => buildBrushPanel(S)))); }
  else { const grid = h('div', { class: 'swgrid' });
    for (const c of S.swatches) grid.append(h('div', { style: `background:${c}`, title: c + ' · sağ tık: sil', onclick: () => S.setFg(c), oncontextmenu: (e) => { e.preventDefault(); S.swatches = S.swatches.filter(x => x !== c); S.saveSwatches(); buildBrushPanel(S); } }));
    pb.append(grid, h('div', { class: 'bactions' }, h('button', { class: 'btn small', onclick: () => { if (!S.swatches.includes(S.fg)) S.swatches.push(S.fg); S.saveSwatches(); buildBrushPanel(S); } }, '+ Ön plan rengini ekle'))); }
}

// ---------- layers (tree: groups, masks, adjustment layers, multi-select) ----------
const thumbs = new WeakMap(), mthumbs = new WeakMap();
/* a user-named layer's copies ("logo kopya", "logo (aynalı)") keep the user's part as typed; only the app's suffix is translated */
const OWN_SFX = [' kopya', ' (aynalı)', ' (kesilen)', ' parça'];
function ownLabel(n) { for (const s of OWN_SFX) if (n.length > s.length && n.endsWith(s)) { const t = trPattern('{0}' + s); return t.includes('{0}') ? t.replace('{0}', () => ownLabel(n.slice(0, -s.length))) : n; } return n; }
function thumbOf(map, ly, src, d, rev) { let th = map.get(ly); if (!th) { th = canvas(96, 48); map.set(ly, th); th._rev = -1; }
  if (th._rev !== rev) { const g = th.getContext('2d'); g.clearRect(0, 0, 96, 48); const s = Math.min(96 / d.W, 48 / d.H); if (map === mthumbs) { g.fillStyle = '#000'; g.fillRect(0, 0, 96, 48); } if (src) g.drawImage(src, (96 - d.W * s) / 2, (48 - d.H * s) / 2, d.W * s, d.H * s); th._rev = rev; } return th; }
export function buildLayers(S) {
  const pb = $('#pLayers .pb'); pb.innerHTML = ''; const d = S.doc; if (!d) return; const f = d.face, L = f.layer;
  const blend = h('select', { title: 'Karışım modu' }, BLENDS.map(([v, l]) => h('option', { value: v, selected: L && L.blend === v }, l)));
  blend.onchange = () => S.setLayerProp(L, 'blend', blend.value, 'Karışım modu');
  const op = h('input', { type: 'range', min: 0, max: 100, value: L ? Math.round(L.opacity * 100) : 100, title: 'Opaklık' }), opn = h('span', { style: 'width:34px;text-align:right' }, (L ? Math.round(L.opacity * 100) : 100) + '%');
  /* the start value is also taken on the first input, so arrow-key changes get an undo step like mouse drags do */
  let opStart = null; op.onpointerdown = () => { opStart = L.opacity; }; op.oninput = () => { if (opStart == null) opStart = L.opacity; L.opacity = op.value / 100; L.touch(); opn.textContent = op.value + '%'; S.view.redraw(); S.faceRev[d.side]++; S.schedule3d(); };
  op.onchange = () => { if (opStart != null && opStart !== L.opacity) S.pushProp(L, 'opacity', opStart, L.opacity, 'Opaklık'); opStart = null; };
  const lockA = h('button', { class: 'btn small', title: 'Saydam pikselleri kilitle (sadece boyalı yerlere boya)', style: L && L.lockAlpha ? 'background:var(--acc2);color:#fff' : '', onclick: () => S.setLayerProp(L, 'lockAlpha', !L.lockAlpha, 'Saydamlık kilidi') }, '▦');
  const lock = h('button', { class: 'btn small', title: 'Katmanı kilitle', style: L && L.locked ? 'background:var(--acc2);color:#fff' : '', onclick: () => S.setLayerProp(L, 'locked', !L.locked, 'Kilit') }, '🔒');
  const target = S.maskEdit && L && L.mask ? h('span', { style: 'margin-left:auto;font-size:11px;color:var(--acc)' }, '◻ Maske düzenleniyor') : h('span', { style: 'margin-left:auto;color:var(--dim);font-size:11px' }, d.meta.custom ? '' : (d.side === 'L' ? 'Sol yüz' : 'Sağ yüz'));
  blend.style.cssText = 'flex:1 1 90px;min-width:0'; op.style.cssText = 'flex:1 1 70px;min-width:50px'; opn.style.flex = 'none';
  pb.append(h('div', { class: 'lyr-top', style: 'flex-wrap:wrap' }, blend, h('span', { style: 'color:var(--dim);font-size:11px' }, 'Opaklık'), op, opn), h('div', { class: 'lyr-top' }, h('span', { style: 'color:var(--dim)' }, 'Kilit:'), lockA, lock, target));
  const list = h('div', { class: 'lyr-list' }); let dragFrom = null; const byId = new Map(f.layers.map(l => [l.id, l]));
  const hidden = (ly) => { let p = ly.parent; while (p != null) { const g = byId.get(p); if (!g) return false; if (g.collapsed) return true; p = g.parent; } return false; };
  const depth = (ly) => { let n = 0, p = ly.parent; while (p != null) { n++; const g = byId.get(p); p = g ? g.parent : null; } return n; };
  for (let i = f.layers.length - 1; i >= 0; i--) {
    const ly = f.layers[i]; if (hidden(ly)) continue; const kind = ly.kind || 'pixel', dp = depth(ly);
    const mat = MATERIALS[ly.material?.type] || MATERIALS.custom; const fx = hasStyle(ly); const inMulti = S.multi && S.multi.has(ly.id);
    let thumb; if (kind === 'group') thumb = h('span', { class: 'gicon', title: ly.collapsed ? 'Aç' : 'Kapat', onclick: (e) => { e.stopPropagation(); ly.collapsed = !ly.collapsed; buildLayers(S); } }, (ly.collapsed ? '▸ ' : '▾ ') + '📁');
    else if (kind === 'adj') thumb = h('span', { class: 'gicon', title: 'Ayarlama katmanı (çift tık: düzenle)' }, '◐');
    else thumb = thumbOf(thumbs, ly, ly.empty ? null : ly.canvas, d, ly.rev);
    const maskT = ly.mask ? (() => { const c = thumbOf(mthumbs, ly, ly.mask, d, ly.rev + (ly.maskOn ? 0 : 0.5)); c.className = 'mthumb' + (S.maskEdit && i === f.active ? ' on' : '') + (ly.maskOn ? '' : ' off'); c.title = 'Maske — tık: maskeyi düzenle · Shift+tık: aç/kapat';
      c.onclick = (e) => { e.stopPropagation(); if (e.shiftKey) { S.select(i); S.maskOp('toggle'); return; } S.doc.face.active = i; S.maskEdit = true; S.multi = null; buildLayers(S); S.refreshOptions(); }; return c; })() : null;
    if (thumb.tagName === 'CANVAS') { thumb.classList.toggle('on', !S.maskEdit && i === f.active); thumb.onclick = (e) => { if (e.ctrlKey || e.metaKey) return; e.stopPropagation(); S.select(i); }; }
    /* layer names: app defaults ("Katman 1", "Zemin") are translated; a text layer's name is the user's text and a name with ly.ownName set was typed by the user (rename, file name), so those two are never translated */
    const row = h('div', { class: 'lyr' + (i === f.active ? ' on' : '') + (inMulti && i !== f.active ? ' multi' : '') + (ly.clip ? ' clip' : '') + (kind === 'group' ? ' group' : ''), draggable: 'true', style: `padding-left:${6 + dp * 16 + (ly.clip ? 16 : 0)}px`, title: 'Çift tık: ' + (kind === 'adj' ? 'ayarı düzenle' : 'yeniden adlandır') + ' · Ctrl+tık: çoklu seçim · sağ tık: menü' },
      h('span', { class: 'eye' + (ly.visible ? '' : ' off'), title: 'Göster / gizle', onclick: (e) => { e.stopPropagation(); S.setLayerProp(ly, 'visible', !ly.visible, ly.visible ? 'Katmanı gizle' : 'Katmanı göster'); } }, '👁'),
      thumb, maskT, h('span', { class: 'nm', 'data-noi18n': ly.text || ly.ownName ? '' : null }, (ly.text ? 'T  ' + ly.name : ly.ownName ? ownLabel(ly.name) : ly.name)),
      h('span', { class: 'badges' }, ly.locked ? h('span', {}, '🔒') : null, fx ? h('span', {}, 'fx') : null, ly.engrave ? h('span', { class: 'mat', title: 'Kazıma: bu katman yüzeye oyulur (tık: ayarlar)', onclick: (e) => { e.stopPropagation(); S.select(i); S.cmd('layerEngrave'); } }, 'Oyuk') : null, kind === 'pixel' ? h('span', { class: 'mat', title: 'Malzeme: ' + mat.label, onclick: (e) => { e.stopPropagation(); S.select(i); S.materialDialog(); } }, tr(mat.label).split(' ')[0]) : null));
    row.onclick = (e) => { if (e.ctrlKey || e.metaKey) { S.multi = S.multi || new Set([f.layer.id]); if (S.multi.has(ly.id) && S.multi.size > 1) S.multi.delete(ly.id); else S.multi.add(ly.id); buildLayers(S); return; } S.select(i); };
    row.ondblclick = (e) => { if (e.target.closest('.eye,.mat,.gicon,.mthumb')) return; if (kind === 'adj') S.editAdj(ly); else S.renameLayer(ly); };
    row.oncontextmenu = (e) => { e.preventDefault(); if (!(S.multi && S.multi.has(ly.id))) S.select(i); contextMenu(e.clientX, e.clientY, [
      { label: 'Katmanı çoğalt (Ctrl+J)', fn: () => S.cmd('layerDup') }, { label: 'Sil', fn: () => S.cmd('layerDel') }, { label: 'Yeniden adlandır', fn: () => S.renameLayer(ly) }, '-',
      { label: S.multi && S.multi.size > 1 ? `Seçili ${S.multi.size} katmanı grupla (Ctrl+G)` : 'Grupla (Ctrl+G)', fn: () => S.cmd('layerGroup') }, { label: 'Grubu çöz (Ctrl+Shift+G)', fn: () => S.cmd('layerUngroup'), disabled: !(kind === 'group' || ly.parent != null) },
      { label: ly.mask ? 'Maskeyi düzenle' : 'Maske ekle (tümünü göster)', fn: () => S.cmd(ly.mask ? 'maskEdit' : 'maskAdd') }, { label: 'Seçimden maske', fn: () => S.cmd('maskFromSel'), disabled: !!ly.mask || !d.face.sel },
      ...(ly.mask ? [{ label: ly.maskOn ? 'Maskeyi kapat' : 'Maskeyi aç', fn: () => S.cmd('maskToggle') }, { label: 'Maskeyi ters çevir', fn: () => S.cmd('maskInvert') }, { label: 'Maskeyi uygula', fn: () => S.cmd('maskApply'), disabled: kind !== 'pixel' }, { label: 'Maskeyi sil', fn: () => S.cmd('maskDelete') }] : []), '-',
      { label: ly.clip ? 'Kırpma maskesini kaldır' : 'Kırpma maskesi oluştur (alttakine kırp)', fn: () => S.cmd('layerClip') }, { label: kind === 'group' ? 'Grubu tek katmana birleştir' : 'Aşağı birleştir', fn: () => S.cmd('layerMerge') },
      { label: 'Katman stili (eğim, kontur, parıltı, gölge, kaplama)…', fn: () => S.cmd('layerStyle'), disabled: kind !== 'pixel' }, { label: 'Malzeme…', fn: () => S.materialDialog() }, { label: 'Kazıma (yüzeye oy)…', fn: () => S.cmd('layerEngrave'), disabled: kind === 'adj' }, '-',
      { label: '✂ Silah parçalarına ayır (dipçik, gövde…)', fn: () => S.cmd('splitParts'), disabled: S.doc.meta.custom || kind !== 'pixel' }, { label: 'Seçimi yeni katmana kes (Ctrl+Shift+J)', fn: () => S.cmd('layerViaCut') }, '-',
      ...(!S.doc.meta.custom && ly.parent == null && kind !== 'adj' ? [{ label: ly.noWear ? 'Aşınmaya katılsın' : 'Aşınmasın (aşınma kaydırıcısı bu katmana dokunmaz)', fn: () => { S.setLayerProp(ly, 'noWear', !ly.noWear, 'Aşınma ayarı'); S.faceRev[S.doc.side]++; S.view.redraw(); S.schedule3d(); } }] : []),
      { label: 'Saydamlığı seç', fn: () => S.cmd('selLayer'), disabled: kind !== 'pixel' }, { label: 'Rasterleştir (metni piksele çevir)', fn: () => S.rasterize(ly), disabled: !ly.text }, { label: 'Diğer yüze kopyala (aynalı)', fn: () => S.copyLayerToOtherSide(ly), disabled: S.doc.meta.custom || kind !== 'pixel' } ]); };
    row.ondragstart = (e) => { dragFrom = i; e.dataTransfer.effectAllowed = 'move'; };
    /* upper half: above the row; lower half: inside a group, below any other row (so the bottom of the stack can be reached) */
    row.ondragover = (e) => { e.preventDefault(); const r = row.getBoundingClientRect(), low = e.clientY > r.top + r.height / 2, inside = kind === 'group' && low; row.classList.toggle('drag-in', inside); row.classList.toggle('drag-under', low && !inside); row.classList.toggle('drag-over', !low); };
    row.ondragleave = () => { row.classList.remove('drag-over', 'drag-in', 'drag-under'); };
    row.ondrop = (e) => { e.preventDefault(); const inside = row.classList.contains('drag-in'), below = row.classList.contains('drag-under'); row.classList.remove('drag-over', 'drag-in', 'drag-under'); if (dragFrom != null && dragFrom !== i) S.moveLayer(dragFrom, i, inside, null, below); dragFrom = null; };
    list.append(row);
  }
  const btn = (t, title, fn) => h('button', { title, onclick: fn }, t);
  pb.append(list, h('div', { class: 'lyr-bottom' }, btn('fx', 'Katman stili', () => S.cmd('layerStyle')), btn('◆', 'Malzeme', () => S.materialDialog()), btn('⛏', 'Kazıma (yüzeye oy)…', () => S.cmd('layerEngrave')), btn('◻', 'Maske ekle (seçim varsa seçimden)', () => S.cmd(d.face.sel ? 'maskFromSel' : 'maskAdd')),
    btn('◐', 'Yeni ayarlama katmanı', (e) => { const r = e.currentTarget.getBoundingClientRect(); contextMenu(r.left, r.top - 290, ADJ_TYPES.map(([k, l]) => ({ label: l, fn: () => S.cmd('adjLayer:' + k) }))); }),
    btn('📁', 'Yeni grup (seçiliyse Ctrl+G ile grupla)', () => S.cmd(S.multi && S.multi.size > 1 ? 'layerGroup' : 'groupNew')), btn('↳', 'Kırpma maskesi (Ctrl+Alt+G)', () => S.cmd('layerClip')), btn('✂', 'Silah parçalarına ayır (Ctrl+Shift+K)', () => S.cmd('splitParts')),
    btn('＋', 'Yeni katman (Ctrl+Shift+N)', () => S.cmd('layerNew')), btn('⧉', 'Çoğalt (Ctrl+J)', () => S.cmd('layerDup')), btn('🗑', 'Sil', () => S.cmd('layerDel'))));
}

// ---------- history ----------
export function buildHistory(S) {
  if (S.brushTab !== 'history') return; const pb = $('#pBrushes .pb'); pb.innerHTML = ''; const H = S.hist;
  pb.append(h('div', { class: 'hist' + (H.pos === 0 ? ' on' : ''), onclick: () => S.histJump(0) }, '◎ Başlangıç'));
  H.items.forEach((it, i) => pb.append(h('div', { class: 'hist' + (i + 1 === H.pos ? ' on' : '') + (i >= H.pos ? ' future' : ''), onclick: () => S.histJump(i + 1) }, it.label)));
  /* keep the current step in view (jumping back used to scroll the list to the end, away from the clicked step) */
  pb.scrollTop = pb.scrollHeight; const on = $('.hist.on', pb); if (on) on.scrollIntoView({ block: 'nearest' });
}
