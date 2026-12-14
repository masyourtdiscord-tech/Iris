// Shared helpers: canvases, colours, dialogs, toast.
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
/* bitmap ledger: canvases of 0.5 Mpx or more are remembered as WeakRefs with a tag (layer, mask, sel, hist, scratch, view, tpl, tmp, export, 3d, misc),
   so the memory tests can sum the bitmap bytes by owner. Small canvases are not registered; dead refs are dropped by memLedger() and every 256 registrations. */
const LEDGER = new Set(); let ledgerAdds = 0;
export function canvas(w, h, tag = 'misc') { const c = document.createElement('canvas'); c.width = w; c.height = h;
  if (w * h >= 500000 && typeof WeakRef === 'function') { LEDGER.add({ r: new WeakRef(c), tag }); if (++ledgerAdds % 256 === 0) for (const e of LEDGER) if (!e.r.deref()) LEDGER.delete(e); }
  return c; }
/* { count, bytes, tags: { tag: { count, bytes } } } over the registered canvases that are alive and not released (bytes = width * height * 4 at the current size) */
export function memLedger() { const o = { count: 0, bytes: 0, tags: {} };
  for (const e of LEDGER) { const c = e.r.deref(); if (!c) { LEDGER.delete(e); continue; } if (!(c.width > 0)) continue;
    const b = c.width * c.height * 4, t = o.tags[e.tag] || (o.tags[e.tag] = { count: 0, bytes: 0 }); t.count++; t.bytes += b; o.count++; o.bytes += b; }
  return o; }
/* give a canvas's bitmap back at once (width = height = 0). Only for locals or canvases owned by a cache or a history item, never for anything the document, template, live view, float, clipboard or 3D maps still use */
export function release(...cs) { for (const c of cs) if (c && ((typeof HTMLCanvasElement !== 'undefined' && c instanceof HTMLCanvasElement) || (typeof OffscreenCanvas !== 'undefined' && c instanceof OffscreenCanvas))) c.width = c.height = 0; }
export function ctx2d(c) { return c.getContext('2d', { willReadFrequently: false }); }
// read pixels from a copy, never from the canvas itself: a read-back makes Chromium move that canvas to the slow CPU path
// an empty or negative rectangle (zero-size layer, a probe outside a 0 px source) returns no pixels instead of throwing IndexSizeError
export function readPixels(src, x = 0, y = 0, w = src.width, h = src.height) { w = Math.floor(w) || 0; h = Math.floor(h) || 0; if (w <= 0 || h <= 0) return new Uint8ClampedArray(0); const c = canvas(w, h, 'tmp'); try { const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, x, y, w, h, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; } finally { release(c); } }
export function cloneCanvas(c, tag = 'misc') { const n = canvas(c.width, c.height, tag); n.getContext('2d').drawImage(c, 0, 0); return n; }
export function loadImage(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Görsel yüklenemedi: ' + String(src).slice(0, 80))); i.src = src; }); }
export function fileUrl(p) { return 'file:///' + p.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:'); }
export async function imageFromBytes(buf, mime = 'image/png') { const url = URL.createObjectURL(new Blob([buf], { type: mime })); try { return await loadImage(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); } }
/* toBlob hands back null when the canvas cannot be encoded (zero size, or out of memory on a weak PC): reject instead of hanging forever */
export function canvasToPngBytes(c) { return new Promise((res, rej) => c.toBlob(b => b ? b.arrayBuffer().then(res, rej) : rej(new Error('PNG oluşturulamadı.')), 'image/png')); }
export function canvasToPngBlob(c) { return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('PNG oluşturulamadı.')), 'image/png')); }
/* a Blob as base64 without the "data:...;base64," prefix (the browser encodes it natively) */
export function blobToB64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => { const s = String(r.result || ''), i = s.indexOf(','); res(i >= 0 ? s.slice(i + 1) : ''); }; r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }
export function mimeOf(p) { const e = p.toLowerCase().split('.').pop(); return { jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', png: 'image/png' }[e] || 'image/png'; }

// colours
export const hex2rgb = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const rgb2hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
export function rgb2hsv(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let hh = 0;
  if (d) { if (mx === r) hh = ((g - b) / d) % 6; else if (mx === g) hh = (b - r) / d + 2; else hh = (r - g) / d + 4; hh *= 60; if (hh < 0) hh += 360; }
  return [hh, mx ? d / mx : 0, mx]; }
export function hsv2rgb(hh, s, v) { const c = v * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = v - c; let r = 0, g = 0, b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0]; else if (hh < 120) [r, g, b] = [x, c, 0]; else if (hh < 180) [r, g, b] = [0, c, x]; else if (hh < 240) [r, g, b] = [0, x, c]; else if (hh < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; }

// toast
/* errors (o.kind 'error', or a message that starts like one) do not vanish and are not replaced by the next message: they stay in a red
   box above the toast until closed (up to 3). #toast still gets their text (tests read it there). */
const ERR_START = /^(Kaydedilemedi|Dışa aktarılamadı|Açılamadı|Render alınamadı|Video alınamadı|Kurtarılamadı|Şablon açılamadı|Yüklenemedi)/;
let tt; export function toast(msg, ms = 2200, o = {}) { const t = document.getElementById('toast'); if (!t) return;
  if (o.kind === 'error' || (o.kind == null && ERR_START.test(String(msg)))) { t.textContent = msg; errorBox(String(msg)); return; }
  t.textContent = msg; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), ms); }
function errorBox(msg) { let b = document.getElementById('toastErr'); if (!b) { b = h('div', { id: 'toastErr' }); document.body.append(b); }
  const row = h('div', { class: 'te' }, h('span', { class: 'te-i' }, '⚠'), h('span', {}, msg), h('button', { class: 'te-x', title: 'Kapat', onclick: () => { row.remove(); if (!b.children.length) b.remove(); } }, '✕'));
  b.append(row); while (b.children.length > 3) b.firstChild.remove(); }

// modal dialog. fields: [{key, label, type: range|number|select|text|color|check|info, min, max, step, value, options}]
// onChange(values) gives a live preview; resolves to values or null.
// select options are [value, label] or [value, label, true]: true marks a name the user typed, which is never translated.
// Dialogs stack: one opened from another sits on top (first in #modalRoot) and only the top one answers Enter / Escape.
// title may be text or nodes; extra: footer buttons on the left (before İptal / Tamam); modalStyle replaces the width style;
// enterFromInput false: Enter typed in an input box does not close the dialog (dialogs whose boxes are edited live).
// Accessibility: role="dialog", aria-modal, aria-labelledby (the title); Tab / Shift+Tab stay inside the top dialog; focus goes back where it was on close.
let dlgSeq = 0;
const FOCUSABLE = 'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])';
export function dialog({ title, fields = [], body = null, ok = 'Tamam', cancel = 'İptal', onChange = null, width = null, extra = null, modalStyle = null, enterFromInput = true }) {
  return new Promise((resolve) => {
    const opener = document.activeElement;
    const vals = {}; const root = document.getElementById('modalRoot');
    const mb = h('div', { class: 'mb' });
    /* number boxes: an empty or half-typed value keeps the last good one, the value is held to min / max, and the box keeps what is being typed until it is left */
    const numOf = (f, s) => { const v = s === '' ? NaN : +s; return Number.isFinite(v) ? clamp(v, f.min ?? -Infinity, f.max ?? Infinity) : null; };
    for (const f of fields) {
      vals[f.key] = f.value;
      if (f.type === 'info') { mb.append(h('div', { class: 'hint' }, f.label)); continue; }
      let inp, num = null;
      if (f.type === 'range') {
        inp = h('input', { type: 'range', min: f.min, max: f.max, step: f.step || 1, value: f.value });
        num = h('input', { type: 'number', min: f.min, max: f.max, step: f.step || 1, value: f.value });
        inp.oninput = () => { num.value = inp.value; vals[f.key] = +inp.value; onChange && onChange(vals); };
        num.oninput = () => { const v = numOf(f, num.value); if (v == null) return; inp.value = v; vals[f.key] = v; onChange && onChange(vals); };
        num.onchange = () => { if (vals[f.key] != null) num.value = vals[f.key]; };
      } else if (f.type === 'select') {
        inp = h('select', {}, f.options.map(o => h('option', { value: o[0], selected: String(o[0]) === String(f.value), 'data-noi18n': o[2] ? '' : null }, o[1])));
        inp.onchange = () => { vals[f.key] = inp.value; onChange && onChange(vals); };
      } else if (f.type === 'check') {
        inp = h('input', { type: 'checkbox', checked: !!f.value }); inp.onchange = () => { vals[f.key] = inp.checked; onChange && onChange(vals); };
      } else if (f.type === 'color') {
        inp = h('input', { type: 'color', value: f.value }); inp.oninput = () => { vals[f.key] = inp.value; onChange && onChange(vals); };
      } else {
        const isNum = f.type === 'number';
        inp = h('input', { type: isNum ? 'number' : 'text', value: f.value, min: f.min, max: f.max, step: f.step });
        inp.oninput = () => { if (isNum) { const v = numOf(f, inp.value); if (v == null) return; vals[f.key] = v; } else vals[f.key] = inp.value; onChange && onChange(vals); };
        if (isNum) inp.onchange = () => { if (vals[f.key] != null) inp.value = vals[f.key]; };
      }
      mb.append(h('div', { class: 'row' + (num ? '' : ' two') }, h('label', {}, f.label), inp, num));
    }
    if (body) mb.append(body);
    const mf = h('div', { class: 'mf' }); let okBtn = null, done = false;
    if (extra) mf.append(...[extra].flat(), h('span', { style: 'flex:1' }));
    if (cancel) mf.append(h('button', { class: 'btn', onclick: () => close(null) }, cancel));
    if (ok) mf.append(okBtn = h('button', { class: 'btn accent', onclick: () => close(vals) }, ok));
    const tid = 'dlgTitle' + (++dlgSeq);
    const m = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': tid, style: modalStyle || (width ? `width:${width}px` : '') }, h('h3', { id: tid }, title), mb, mf);
    const back = h('div', { class: 'back', style: `z-index:${50 + root.children.length}`, onmousedown: (e) => { if (e.target === back) close(null); } }, m);
    const close = (v) => { if (done) return; done = true; back.remove(); document.removeEventListener('keydown', key, true); if (opener && opener.isConnected && typeof opener.focus === 'function' && !root.firstElementChild) { try { opener.focus({ preventScroll: true }); } catch (e) { /* focus is a courtesy */ } } resolve(v); };
    /* Enter on a button inside the dialog is left to the button (İptal, body buttons); a dialog whose box someone else removed is closed as cancelled */
    const key = (e) => { if (!back.isConnected) { close(null); return; } if (root.firstElementChild !== back) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); }
      else if (e.key === 'Tab') { /* focus trap: Tab past the last control comes back to the first, Shift+Tab before the first goes to the last */
        const list = [...m.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null || el === document.activeElement); if (!list.length) { e.preventDefault(); return; }
        const i = list.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); list[list.length - 1].focus(); } else if (!e.shiftKey && (i === -1 || i === list.length - 1)) { e.preventDefault(); list[0].focus(); } }
      else if (e.key === 'Enter' && !e.isComposing && e.target.tagName !== 'TEXTAREA' && !(e.target.tagName === 'BUTTON' && m.contains(e.target)) && (enterFromInput || e.target.tagName !== 'INPUT')) { e.preventDefault(); e.stopPropagation(); close(ok ? vals : null); } };
    document.addEventListener('keydown', key, true);
    root.prepend(back);
    const first = m.querySelector('input,select'); if (first) { first.focus(); if (first.type === 'text') first.select(); } else if (okBtn) okBtn.focus();
    onChange && onChange(vals);
  });
}
export const confirmBox = (title, text, ok = 'Evet') => dialog({ title, fields: [{ type: 'info', label: text }], ok }).then(v => !!v);
export const isTyping = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' && !['range', 'checkbox', 'color'].includes(a.type) || a.tagName === 'TEXTAREA' || a.isContentEditable); };
