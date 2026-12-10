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
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export function ctx2d(c) { return c.getContext('2d', { willReadFrequently: false }); }
// read pixels from a copy, never from the canvas itself: a read-back makes Chromium move that canvas to the slow CPU path
export function readPixels(src, x = 0, y = 0, w = src.width, h = src.height) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, x, y, w, h, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; }
export function cloneCanvas(c) { const n = canvas(c.width, c.height); n.getContext('2d').drawImage(c, 0, 0); return n; }
export function loadImage(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Görsel yüklenemedi: ' + String(src).slice(0, 80))); i.src = src; }); }
export function fileUrl(p) { return 'file:///' + p.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:'); }
export async function imageFromBytes(buf, mime = 'image/png') { const url = URL.createObjectURL(new Blob([buf], { type: mime })); try { return await loadImage(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); } }
export function canvasToPngBytes(c) { return new Promise(res => c.toBlob(b => b.arrayBuffer().then(res), 'image/png')); }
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
let tt; export function toast(msg, ms = 2200) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), ms); }

// modal dialog. fields: [{key, label, type: range|number|select|text|color|check|info, min, max, step, value, options}]
// onChange(values) gives a live preview; resolves to values or null.
export function dialog({ title, fields = [], body = null, ok = 'Tamam', cancel = 'İptal', onChange = null, width = null }) {
  return new Promise((resolve) => {
    const vals = {}; const root = document.getElementById('modalRoot');
    const mb = h('div', { class: 'mb' });
    for (const f of fields) {
      vals[f.key] = f.value;
      if (f.type === 'info') { mb.append(h('div', { class: 'hint' }, f.label)); continue; }
      let inp, num = null;
      if (f.type === 'range') {
        inp = h('input', { type: 'range', min: f.min, max: f.max, step: f.step || 1, value: f.value });
        num = h('input', { type: 'number', min: f.min, max: f.max, step: f.step || 1, value: f.value });
        inp.oninput = () => { num.value = inp.value; vals[f.key] = +inp.value; onChange && onChange(vals); };
        num.oninput = () => { inp.value = num.value; vals[f.key] = +num.value; onChange && onChange(vals); };
      } else if (f.type === 'select') {
        inp = h('select', {}, f.options.map(o => h('option', { value: o[0], selected: o[0] === f.value }, o[1])));
        inp.onchange = () => { vals[f.key] = inp.value; onChange && onChange(vals); };
      } else if (f.type === 'check') {
        inp = h('input', { type: 'checkbox', checked: !!f.value }); inp.onchange = () => { vals[f.key] = inp.checked; onChange && onChange(vals); };
      } else if (f.type === 'color') {
        inp = h('input', { type: 'color', value: f.value }); inp.oninput = () => { vals[f.key] = inp.value; onChange && onChange(vals); };
      } else {
        inp = h('input', { type: f.type === 'number' ? 'number' : 'text', value: f.value, min: f.min, max: f.max, step: f.step });
        inp.oninput = () => { vals[f.key] = f.type === 'number' ? +inp.value : inp.value; onChange && onChange(vals); };
      }
      mb.append(h('div', { class: 'row' + (num ? '' : ' two') }, h('label', {}, f.label), inp, num));
    }
    if (body) mb.append(body);
    const close = (v) => { root.innerHTML = ''; document.removeEventListener('keydown', key, true); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.stopPropagation(); close(vals); } };
    document.addEventListener('keydown', key, true);
    const mf = h('div', { class: 'mf' });
    if (cancel) mf.append(h('button', { class: 'btn', onclick: () => close(null) }, cancel));
    if (ok) mf.append(h('button', { class: 'btn accent', onclick: () => close(vals) }, ok));
    const m = h('div', { class: 'modal', style: width ? `width:${width}px` : '' }, h('h3', {}, title), mb, mf);
    root.innerHTML = ''; root.append(h('div', { class: 'back', onmousedown: (e) => { if (e.target.classList.contains('back')) close(null); } }, m));
    const first = m.querySelector('input,select'); if (first) first.focus();
    onChange && onChange(vals);
  });
}
export const confirmBox = (title, text, ok = 'Evet') => dialog({ title, fields: [{ type: 'info', label: text }], ok }).then(v => !!v);
export const isTyping = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' && !['range', 'checkbox', 'color'].includes(a.type) || a.tagName === 'TEXTAREA' || a.isContentEditable); };
