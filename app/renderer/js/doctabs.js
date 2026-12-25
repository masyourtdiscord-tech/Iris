// Project tabs: one row at the top of the window, above the home screen and the editor. Every tab shows the skin itself (a small picture of the painted
// weapon), so two projects of the same weapon are told apart by their colours and a narrow tab still says which one it is.
// The bar only draws and asks: which projects are open, the unsaved question and the switching itself belong to app.js.
//   const bar = projectTabs(root, { onPick(id), onClose(id), onMove(id, index), onAdd(), menu: contextMenu });
//   bar.update([{ id, name, dirty, meta, thumb }], activeId)   thumb: tabThumb(...) or null; a single tab hides the bar
//   { id, name, home: true } is the weapon picker opened as a tab: no picture, never narrowed. While the bar is shown body has the class has-tabs
import { h, canvas, readPixels } from './util.js';
import { tr } from './i18n.js';

const THUMB_W = 96, THUMB_H = 32, NAMED = 125 /* app.css hides the name at 111px of content, 13px are padding */, DRAG_FROM = 5;

/* the picture of a tab: the painted part of src (transparent outside the weapon), cropped to what is there so that a long rifle and a small
   pistol both fill the space; twice the shown size for sharp screens. src stays with the caller */
export function tabThumb(src) {
  const k = Math.min(1, 256 / src.width), w = Math.max(1, Math.round(src.width * k)), hh = Math.max(1, Math.round(src.height * k)), small = canvas(w, hh);
  small.getContext('2d').drawImage(src, 0, 0, w, hh);
  const d = readPixels(small); let x0 = w, y0 = hh, x1 = -1, y1 = -1;
  for (let y = 0, i = 3; y < hh; y++) for (let x = 0; x < w; x++, i += 4) if (d[i] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const out = canvas(THUMB_W, THUMB_H); if (x1 < 0) return out;
  const bw = (x1 - x0 + 1) / k, bh = (y1 - y0 + 1) / k, s = Math.min(THUMB_W / bw, THUMB_H / bh), g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(src, x0 / k, y0 / k, bw, bh, (THUMB_W - bw * s) / 2, (THUMB_H - bh * s) / 2, bw * s, bh * s); return out;
}

export function projectTabs(root, { onPick, onClose, onMove, onAdd, menu }) {
  let items = [], active = null, focusId = null, drag = null; const els = new Map();
  /* the names are the user's own: the live translation leaves the bar alone and the few words in it are translated here */
  root.setAttribute('data-noi18n', '');
  const strip = h('div', { class: 'pt-strip', role: 'tablist' }), add = h('button', { class: 'pt-add', onclick: () => onAdd() }, '＋'), more = h('button', { class: 'pt-more', tabindex: '-1', hidden: true });
  root.replaceChildren(strip, add, more);

  const make = (id) => { const name = h('span', { class: 'pt-n' }), pic = h('span', { class: 'pt-pic' }), x = h('span', { class: 'pt-x', 'aria-hidden': 'true' }, '✕');
    const el = h('div', { class: 'pt', role: 'tab' }, pic, h('span', { class: 'pt-dot', 'aria-hidden': 'true' }), name, x); el.__id = id;
    return { el, name, pic, x }; };

  function update(list, activeId) {
    const switched = activeId !== active; items = [...list]; active = activeId;
    if (!items.some(t => t.id === focusId)) focusId = null;
    /* a project opened or closed under a drag ends it: the new row is drawn as it is */
    if (drag && (items.length !== els.size || items.some(t => !els.has(t.id)))) { drag.el.classList.remove('drag'); drag = null; }
    const on = items.length > 1, had = strip.contains(document.activeElement); root.hidden = !on; document.body.classList.toggle('has-tabs', on);
    for (const [id, t] of els) if (!on || !items.some(i => i.id === id)) { t.el.remove(); els.delete(id); }
    if (!on) return;
    strip.setAttribute('aria-label', tr('Açık projeler')); more.setAttribute('aria-label', tr('Açık projeler')); more.title = tr('Açık projeler'); add.title = tr('Yeni proje'); add.setAttribute('aria-label', tr('Yeni proje'));
    for (const it of items) { let t = els.get(it.id); if (!t) els.set(it.id, t = make(it.id));
      t.name.textContent = it.name; t.pic.hidden = !it.thumb; if (it.thumb && t.pic.firstChild !== it.thumb) t.pic.replaceChildren(it.thumb);
      const cur = it.id === active; t.el.classList.toggle('on', cur); t.el.classList.toggle('dirty', !!it.dirty); t.el.classList.toggle('nopic', !it.thumb); t.el.classList.toggle('home', !!it.home);
      t.el.setAttribute('aria-selected', String(cur)); t.el.tabIndex = (focusId ?? active) === it.id ? 0 : -1;
      const tip = [it.name, it.meta, it.dirty ? tr('Kaydedilmedi') : ''].filter(Boolean); t.el.title = tip.join(' · '); t.el.setAttribute('aria-label', tip.join(', ')); t.x.title = tr('Kapat') + ' (Ctrl+W)'; }
    if (!drag || drag.off) place();
    if (had && !strip.contains(document.activeElement)) focusTab(active);
    measure(); if (switched) reveal(active);
  }
  /* moving a node drops its focus: only nodes that are out of place are moved */
  function place() { items.forEach((it, i) => { const el = els.get(it.id).el; if (strip.children[i] !== el) strip.insertBefore(el, strip.children[i] || null); }); }
  /* the list button comes when a name no longer fits: from then on a tab shows only its picture */
  function measure() { if (root.hidden) return; const tight = () => [...strip.children].some(e => e.offsetWidth < NAMED && !e.classList.contains('home')) || strip.scrollWidth > strip.clientWidth + 1;
    more.hidden = true; if (tight()) { more.hidden = false; more.textContent = `${items.length} ▾`; }
    fades(); }
  function fades() { const max = strip.scrollWidth - strip.clientWidth; strip.classList.toggle('cut-l', strip.scrollLeft > 1); strip.classList.toggle('cut-r', strip.scrollLeft < max - 1); }
  function reveal(id) { const t = els.get(id); if (t) t.el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  function focusTab(id) { const t = els.get(id); if (!t) return; focusId = id; for (const [k, v] of els) v.el.tabIndex = k === id ? 0 : -1; t.el.focus({ preventScroll: true }); reveal(id); }
  const tabOf = (e) => { const el = e.target.closest && e.target.closest('.pt'); return el && strip.contains(el) ? el : null; };

  /* a mouse click never takes the focus: the next Delete or letter key must still reach the canvas */
  root.addEventListener('mousedown', (e) => { e.preventDefault(); const a = document.activeElement; if (a && a !== document.body) a.blur(); });
  strip.addEventListener('click', (e) => { const el = tabOf(e); if (!el || (drag && drag.moved)) return; if (e.target.closest('.pt-x')) onClose(el.__id); else if (el.__id !== active) onPick(el.__id); });
  strip.addEventListener('auxclick', (e) => { const el = tabOf(e); if (el && e.button === 1) { e.preventDefault(); onClose(el.__id); } });
  strip.addEventListener('wheel', (e) => { const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (strip.scrollWidth > strip.clientWidth) { strip.scrollLeft += by; e.preventDefault(); } }, { passive: false });
  strip.addEventListener('scroll', fades);
  strip.addEventListener('focusout', (e) => { if (!strip.contains(e.relatedTarget)) { focusId = null; for (const [k, v] of els) v.el.tabIndex = k === active ? 0 : -1; } });

  /* drag to reorder: the tab changes places as soon as the pointer passes the middle of its neighbour; Escape puts it back */
  strip.addEventListener('pointerdown', (e) => { const el = tabOf(e); drag = null; if (el && e.button === 0 && !e.target.closest('.pt-x')) drag = { id: el.__id, el, x: e.clientX, moved: false, pid: e.pointerId }; });
  strip.addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.pid || drag.off) return; if (!(e.buttons & 1)) { endDrag(false); return; }
    if (!drag.moved) { if (Math.abs(e.clientX - drag.x) < DRAG_FROM) return; drag.moved = true; strip.setPointerCapture(e.pointerId); drag.el.classList.add('drag'); }
    const box = strip.getBoundingClientRect(); if (e.clientX < box.left + 24) strip.scrollLeft -= 12; else if (e.clientX > box.right - 24) strip.scrollLeft += 12;
    const prev = drag.el.previousElementSibling, next = drag.el.nextElementSibling, mid = (n) => { const r = n.getBoundingClientRect(); return r.left + r.width / 2; };
    if (prev && e.clientX < mid(prev)) strip.insertBefore(drag.el, prev); else if (next && e.clientX > mid(next)) strip.insertBefore(next, drag.el); });
  function endDrag(keep) { const d = drag; if (!d || !d.moved || d.off) { if (!d || !d.moved) drag = null; return; } d.off = true; d.el.classList.remove('drag');
    const to = [...strip.children].indexOf(d.el), from = items.findIndex(t => t.id === d.id); place(); setTimeout(() => { if (drag === d) drag = null; }); /* the click that follows a drag is not a pick */
    if (keep && to !== from) onMove(d.id, to); }
  strip.addEventListener('pointerup', () => endDrag(true)); for (const t of ['pointercancel', 'lostpointercapture']) strip.addEventListener(t, () => endDrag(false));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag && drag.moved && !drag.off) { e.preventDefault(); e.stopImmediatePropagation(); endDrag(false); } }, true);

  /* with the focus in the bar the canvas shortcuts stay out (Delete here closes a project, it must not also remove a layer). Arrows only move the
     focus: opening a project costs time, so it waits for Enter. Ctrl shortcuts and Tab go on as usual */
  strip.addEventListener('keydown', (e) => { const el = tabOf(e); if (!el || ((e.ctrlKey || e.metaKey) && !e.shiftKey) || e.altKey) return;
    const i = items.findIndex(t => t.id === el.__id), n = items.length, k = e.key;
    if (e.ctrlKey || e.metaKey) { const to = k === 'ArrowLeft' ? i - 1 : k === 'ArrowRight' ? i + 1 : null; if (to === null) return;
      e.preventDefault(); e.stopPropagation(); if (to >= 0 && to < n) { onMove(el.__id, to); focusTab(el.__id); } return; }
    e.stopPropagation(); if (k === 'Tab') return;
    const to = k === 'ArrowRight' ? (i + 1) % n : k === 'ArrowLeft' ? (i - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
    if (to >= 0) { e.preventDefault(); focusTab(items[to].id); return; }
    if (k === 'Enter' || k === ' ') { e.preventDefault(); el.blur(); if (el.__id !== active) onPick(el.__id); return; }
    if (k === 'Delete' && !e.repeat) { e.preventDefault(); onClose(el.__id); return; }
    if (k === 'Escape') { e.preventDefault(); el.blur(); } });

  more.addEventListener('click', () => { const r = more.getBoundingClientRect(); menu(r.left, r.bottom + 2, items.map(t => ({ label: h('span', { 'data-noi18n': '', class: 'pt-item' + (t.id === active ? ' on' : '') }, (t.dirty ? '• ' : '') + t.name, h('small', {}, t.meta || '')), fn: () => { if (t.id !== active) onPick(t.id); } }))); });
  new ResizeObserver(() => { measure(); if (!drag) reveal(active); }).observe(root);
  return { update, focus: () => focusTab(active) };
}
