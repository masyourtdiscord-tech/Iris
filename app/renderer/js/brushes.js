// Brush tips, brush presets, Photoshop .abr import, and fill patterns.
// A tip is a canvas whose alpha is the paint coverage (white RGB). Presets add spacing and dynamics.
import { canvas, loadImage, imageFromBytes, canvasToPngBytes, clamp, toast } from './util.js';
import { bytesToB64, b64ToBytes } from './doc.js';

const TIP = 256;
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

export function roundTip(hardness = 1, size = TIP) {
  const c = canvas(size, size), g = c.getContext('2d'), r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r); const h = clamp(hardness, 0, 0.99);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(h, 'rgba(255,255,255,1)');
  for (let k = 1; k <= 6; k++) { const t = k / 6, a = 1 - t * t * (3 - 2 * t); gr.addColorStop(h + (1 - h) * t, `rgba(255,255,255,${a})`); }
  g.fillStyle = gr; g.beginPath(); g.arc(r, r, r, 0, Math.PI * 2); g.fill(); return c;
}
function procTip(kind) {
  seed = { spray: 3, chalk: 7, dry: 11, scratch: 13, splat: 17, star: 19, leaf: 23 }[kind] || 5;
  const c = canvas(TIP, TIP), g = c.getContext('2d'), r = TIP / 2; g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  if (kind === 'spray') { for (let i = 0; i < 260; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * r * 0.95; g.globalAlpha = 0.4 + rnd() * 0.6; g.beginPath(); g.arc(r + Math.cos(a) * d, r + Math.sin(a) * d, 1 + rnd() * 2.6, 0, 6.283); g.fill(); } }
  else if (kind === 'chalk') { const id = g.createImageData(TIP, TIP); for (let y = 0; y < TIP; y++) for (let x = 0; x < TIP; x++) { const d = Math.hypot(x - r, y - r) / r; if (d > 1) continue; const n = rnd(); const a = (1 - Math.pow(d, 4)) * (n > 0.42 ? 1 : n * 1.2); const q = (y * TIP + x) * 4; id.data[q] = id.data[q + 1] = id.data[q + 2] = 255; id.data[q + 3] = a * 255; } g.putImageData(id, 0, 0); }
  else if (kind === 'dry') { for (let i = 0; i < 46; i++) { const y = 20 + rnd() * (TIP - 40); g.globalAlpha = 0.35 + rnd() * 0.65; g.fillRect(30 + rnd() * 30, y, TIP - 60 - rnd() * 60, 1.5 + rnd() * 3.5); } }
  else if (kind === 'scratch') { g.lineCap = 'round'; for (let i = 0; i < 26; i++) { g.globalAlpha = 0.4 + rnd() * 0.6; g.lineWidth = 0.8 + rnd() * 2.2; g.beginPath(); const x = rnd() * TIP, y = rnd() * TIP, a = -0.5 + rnd() * 0.4, l = 40 + rnd() * 160; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }
  else if (kind === 'splat') { g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.283, d = r * (0.45 + rnd() * 0.22); i ? g.lineTo(r + Math.cos(a) * d, r + Math.sin(a) * d) : g.moveTo(r + d, r); } g.fill(); for (let i = 0; i < 26; i++) { const a = rnd() * 6.283, d = r * (0.55 + rnd() * 0.4); g.beginPath(); g.arc(r + Math.cos(a) * d, r + Math.sin(a) * d, 2 + rnd() * 9, 0, 6.283); g.fill(); } }
  else if (kind === 'star') { const gr = g.createRadialGradient(r, r, 0, r, r, r); gr.addColorStop(0, '#fff'); gr.addColorStop(0.12, 'rgba(255,255,255,.9)'); gr.addColorStop(0.3, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, TIP, TIP);
    g.fillStyle = '#fff'; for (const [w, l] of [[10, r], [6, r * 0.6]]) for (let k = 0; k < 4; k++) { g.save(); g.translate(r, r); g.rotate(k * Math.PI / 2 + (l < r ? Math.PI / 4 : 0)); g.beginPath(); g.moveTo(-w, 0); g.lineTo(0, -l); g.lineTo(w, 0); g.fill(); g.restore(); } }
  else if (kind === 'leaf') { g.beginPath(); g.moveTo(r, 12); g.quadraticCurveTo(TIP - 30, r, r, TIP - 12); g.quadraticCurveTo(30, r, r, 12); g.fill(); }
  else if (kind === 'square') { g.fillRect(16, 16, TIP - 32, TIP - 32); }
  return c;
}
const DEF = { spacing: 0.12, angle: 0, roundness: 1, sizeJitter: 0, angleJitter: 0, scatter: 0, count: 1, opacityJitter: 0, pressureSize: true, pressureOpacity: false, follow: false, hardness: 1, flow: 1 };
// [id, name, procedural tip kind (null: round), settings over DEF]
const BUILTIN = [
  ['hard', 'Yuvarlak Sert', null, { hardness: 0.95 }],
  ['soft', 'Yuvarlak Yumuşak', null, { hardness: 0 }],
  ['air', 'Hava Fırçası', null, { hardness: 0, flow: 0.12, spacing: 0.08, pressureSize: false, pressureOpacity: true }],
  ['pencil', 'Kalem', null, { hardness: 1, spacing: 0.05 }],
  ['ink', 'Mürekkep (kaligrafi)', null, { hardness: 0.9, roundness: 0.35, angle: 40, spacing: 0.04 }],
  ['square', 'Kare', 'square', { spacing: 0.1, pressureSize: false }],
  ['spray', 'Sprey', 'spray', { spacing: 0.3, scatter: 0.4, angleJitter: 1, sizeJitter: 0.3, pressureSize: false }],
  ['chalk', 'Tebeşir / Kömür', 'chalk', { spacing: 0.15, angleJitter: 1 }],
  ['dry', 'Kuru Fırça', 'dry', { spacing: 0.06, follow: true }],
  ['scratch', 'Çizik / Aşınma', 'scratch', { spacing: 0.5, angleJitter: 0.15, sizeJitter: 0.4, scatter: 0.6, pressureSize: false }],
  ['splat', 'Leke / Sıçrama', 'splat', { spacing: 1.1, angleJitter: 1, sizeJitter: 0.5, scatter: 1.2, pressureSize: false }],
  ['star', 'Parıltı', 'star', { spacing: 1.6, angleJitter: 0.2, sizeJitter: 0.7, scatter: 2.0, pressureSize: false }],
  ['leaf', 'Yaprak', 'leaf', { spacing: 0.9, angleJitter: 1, sizeJitter: 0.4, scatter: 1.0, pressureSize: false }],
];
// the list the last defaultBrushes() call made: loadUserBrushes() puts the saved built-in settings back onto it (the app builds S.brushes as [...defaultBrushes(), ...await loadUserBrushes()])
let lastBuiltins = [];
export function defaultBrushes() { return (lastBuiltins = BUILTIN.map(([id, name, tk, o]) => ({ id, name, builtin: true, kind: tk ? 'image' : 'round', tip: tk ? procTip(tk) : null, ...DEF, ...o }))); }

// custom tip from any image: dark = paint (like Photoshop's Define Brush); transparent PNGs use their alpha
export function tipFromImage(img, { invert = true, useAlpha = 'auto', maxSize = 512 } = {}) {
  const s = Math.min(1, maxSize / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * s)), hh = Math.max(1, Math.round(img.height * s));
  const c = canvas(w, hh), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, hh);
  const d = g.getImageData(0, 0, w, hh), p = d.data; let hasAlpha = false;
  for (let i = 3; i < p.length; i += 4) if (p[i] < 250) { hasAlpha = true; break; }
  const alphaMode = useAlpha === 'auto' ? hasAlpha : useAlpha;
  for (let i = 0; i < p.length; i += 4) { const lum = (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11); let a = alphaMode ? p[i + 3] : (invert ? 255 - lum : lum); if (alphaMode && !hasAlpha) a = 255; p[i] = p[i + 1] = p[i + 2] = 255; p[i + 3] = a; }
  g.putImageData(d, 0, 0); return squareTip(c);
}
function squareTip(c, max = Infinity) { const s = Math.max(c.width, c.height); if (s <= max) { const o = canvas(s, s); o.getContext('2d').drawImage(c, (s - c.width) / 2, (s - c.height) / 2); return o; }
  // larger than max: scaled down into a max x max square (every stroke and every colour-dynamics tint copies the tip)
  const k = max / s, o = canvas(max, max), g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, (s - c.width) / 2 * k, (s - c.height) / 2 * k, c.width * k, c.height * k); return o; }
// imported / loaded tips above this size are scaled down; an .abr file may add at most ABR_MAX_TIPS tips and ABR_MAX_PIXELS tip pixels in all
const TIP_MAX = 1024, ABR_MAX_TIPS = 1000, ABR_MAX_PIXELS = 128e6;

// ---------- Photoshop .abr (v6 / v10 sampled brushes; v1 / v2 computed and sampled brushes) ----------
// robust against truncated or hostile files: every header read is bounds-checked (DataView throws past the end and the
// brush is skipped), pixel data is checked to be present before anything is allocated, and the tip count and size are capped
export function parseABR(buf) {
  if (ArrayBuffer.isView(buf)) buf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const dv = new DataView(buf), L = buf.byteLength; let p = 0, px = 0; const out = []; if (L < 4) return out;
  const u16 = () => { const v = dv.getUint16(p); p += 2; return v; }, i16 = () => { const v = dv.getInt16(p); p += 2; return v; }, u32 = () => { const v = dv.getUint32(p); p += 4; return v; }, i32 = () => { const v = dv.getInt32(p); p += 4; return v; }, u8 = () => dv.getUint8(p++);
  const str4 = () => { const s = String.fromCharCode(u8(), u8(), u8(), u8()); return s; };
  const rle = (w, hh, depth) => { if (p + hh * 2 > L) throw new RangeError('abr'); const lens = []; for (let y = 0; y < hh; y++) lens.push(u16()); const bpp = depth >> 3, out8 = new Uint8Array(w * hh); let o = 0; const row = new Uint8Array(w * bpp);
    for (let y = 0; y < hh; y++) { const end = p + lens[y]; let k = 0; while (p < end && k < row.length) { let n = dv.getInt8(p++); if (n >= 0) { n++; for (let j = 0; j < n && k < row.length; j++) row[k++] = u8(); } else if (n > -128) { n = 1 - n; const v = u8(); for (let j = 0; j < n && k < row.length; j++) row[k++] = v; } } p = end;
      for (let x = 0; x < w; x++) out8[o++] = row[x * bpp]; } return out8; };
  const toTip = (w, hh, data) => { const c = canvas(w, hh), g = c.getContext('2d'), id = g.createImageData(w, hh), d = new Uint32Array(id.data.buffer); for (let i = 0; i < w * hh; i++) d[i] = ((data[i] << 24) | 0xffffff) >>> 0; g.putImageData(id, 0, 0); return squareTip(c, TIP_MAX); };
  // uncompressed samples: the high byte of each sample; the data must be in the file before the array is made
  const raw = (w, hh, depth) => { const bpp = depth >> 3; if (p + w * hh * bpp > L) throw new RangeError('abr'); const data = new Uint8Array(w * hh); for (let i = 0; i < w * hh; i++) data[i] = dv.getUint8(p + i * bpp); return data; };
  // one sampled brush from its bounds on; false once the tip count / pixel budget is spent (parsing stops)
  const body = () => { const top = i32(), left = i32(), bottom = i32(), right = i32(), depth = i16(), comp = u8(); const w = right - left, hh = bottom - top;
    if (!(w > 0 && hh > 0 && w < 6000 && hh < 6000) || (depth !== 8 && depth !== 16)) return true;
    const s = Math.min(TIP_MAX, Math.max(w, hh)); if (out.length >= ABR_MAX_TIPS || px + s * s > ABR_MAX_PIXELS) return false;
    out.push(toTip(w, hh, comp ? rle(w, hh, depth) : raw(w, hh, depth))); px += s * s; return true; };
  const version = u16();
  if (version === 6 || version === 10) {
    const sub = u16();
    while (p + 12 <= L) { const sig = str4(), key = str4(), size = u32(); if (sig !== '8BIM') break; if (key !== 'samp') { p += size; while (p % 4) p++; continue; }
      const end = p + size; let more = true;
      while (more && p < end - 4 && p + 4 <= L) { const bsize = u32(); let bend = bsize; while (bend % 4) bend++; const next = p + bend;
        try { p += sub === 1 ? 47 : 301; more = body(); } catch (e) { /* skip a broken brush */ }
        p = next; }
      break; }
  } else if (version === 1 || version === 2) {
    const count = u16();
    for (let b = 0; b < count && p + 6 <= L; b++) { const type = u16(), size = u32(), next = p + size;
      // sampled brush: misc (4), spacing (2), v2 name (u32 count + UTF-16), antialiasing (1), short bounds (4 x 2), then the long bounds
      try { if (type === 2) { p += 4; p += 2; if (version === 2) { const n = u32(); p += n * 2; } p += 1 + 8; if (!body()) break; } } catch (e) { }
      p = next; }
  }
  return out;
}

// ---------- patterns ----------
function procPattern(kind) {
  seed = 9; const S = 128, c = canvas(S, S), g = c.getContext('2d');
  if (kind === 'carbon') { g.fillStyle = '#1a1b1e'; g.fillRect(0, 0, S, S); const q = S / 8;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const hor = ((x >> 1) + (y >> 1)) % 2 === 0; const gr = hor ? g.createLinearGradient(x * q, 0, x * q + q, 0) : g.createLinearGradient(0, y * q, 0, y * q + q);
      gr.addColorStop(0, '#202227'); gr.addColorStop(0.5, hor ? '#3a3d45' : '#2c2e34'); gr.addColorStop(1, '#202227'); g.fillStyle = gr; g.fillRect(x * q + 0.5, y * q + 0.5, q - 1, q - 1); } }
  else if (kind === 'hex') { g.fillStyle = '#2b2e35'; g.fillRect(0, 0, S, S); g.strokeStyle = '#555b66'; g.lineWidth = 3; const r = S / 4, hh = r * Math.sqrt(3);
    for (let y = -1; y < 3; y++) for (let x = -1; x < 3; x++) { const cx = x * r * 3 + (y % 2 ? r * 1.5 : 0), cy = y * hh / 2 * 1; g.beginPath(); for (let k = 0; k <= 6; k++) { const a = k * Math.PI / 3; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.stroke(); } }
  else if (kind === 'camo') { const cols = ['#4b5232', '#6b6b45', '#2f3324', '#8a7d55']; g.fillStyle = cols[0]; g.fillRect(0, 0, S, S);
    for (let k = 1; k < 4; k++) for (let i = 0; i < 7; i++) { g.fillStyle = cols[k]; const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 22; for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { g.beginPath(); for (let a = 0; a <= 12; a++) { const t = a / 12 * 6.283, d = r * (0.6 + rnd() * 0.5); g.lineTo(x + dx + Math.cos(t) * d * 1.4, y + dy + Math.sin(t) * d); } g.fill(); } } }
  else if (kind === 'brushed') { g.fillStyle = '#8d929b'; g.fillRect(0, 0, S, S); for (let y = 0; y < S; y++) { g.globalAlpha = 0.25; g.fillStyle = rnd() > 0.5 ? '#b6bbc4' : '#6c717a'; g.fillRect(0, y, S, 1); } }
  else if (kind === 'diamond') { g.fillStyle = '#7b8089'; g.fillRect(0, 0, S, S); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.save(); g.translate(x * 32 + 16 + (y % 2) * 16, y * 32 + 16); g.rotate(y % 2 ? -0.6 : 0.6); const gr = g.createLinearGradient(-12, 0, 12, 0); gr.addColorStop(0, '#5d626a'); gr.addColorStop(0.5, '#d4d8de'); gr.addColorStop(1, '#5d626a'); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 12, 3.5, 0, 0, 6.283); g.fill(); g.restore(); } }
  else if (kind === 'grid') { g.fillStyle = '#23262c'; g.fillRect(0, 0, S, S); g.strokeStyle = '#4c8dff'; g.lineWidth = 2; for (let k = 0; k <= S; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, S); g.moveTo(0, k); g.lineTo(S, k); g.stroke(); } }
  else if (kind === 'stripes') { g.fillStyle = '#1e1f23'; g.fillRect(0, 0, S, S); g.fillStyle = '#e8b23a'; for (let k = -S; k < S * 2; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 16, 0); g.lineTo(k + 16 - S, S); g.lineTo(k - S, S); g.fill(); } }
  else if (kind === 'dots') { g.fillStyle = '#16171a'; g.fillRect(0, 0, S, S); g.fillStyle = '#e6e6e6'; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.beginPath(); g.arc(x * 32 + 16 + (y % 2) * 16, y * 32 + 16, 6, 0, 6.283); g.fill(); g.beginPath(); g.arc(x * 32 + 16 + (y % 2) * 16 - S, y * 32 + 16, 6, 0, 6.283); g.fill(); } }
  else if (kind === 'noise') { const id = g.createImageData(S, S); for (let i = 0; i < S * S; i++) { const v = 90 + rnd() * 80; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0); }
  else if (kind === 'wood') { for (let y = 0; y < S; y++) { const t = Math.sin(y * 0.35 + Math.sin(y * 0.05) * 3) * 0.5 + 0.5; g.fillStyle = `rgb(${110 + t * 50},${66 + t * 30},${36 + t * 16})`; g.fillRect(0, y, S, 1); } }
  return c;
}
export function defaultPatterns() {
  return [['carbon', 'Karbon Fiber'], ['hex', 'Petek'], ['camo', 'Kamuflaj'], ['brushed', 'Fırçalanmış Metal'], ['diamond', 'Elmas Plaka'], ['grid', 'Izgara'], ['stripes', 'Tehlike Şeridi'], ['dots', 'Puantiye'], ['wood', 'Ahşap'], ['noise', 'Gürültü']]
    .map(([id, name]) => ({ id, name, builtin: true, tile: procPattern(id) }));
}
export function patternFromImage(img, max = 1024) { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = canvas(Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s))); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c; }

// ---------- persistence of the user's own brushes and patterns ----------
// working tip canvas -> the stored tipPng it was scaled down from at load (older versions saved tips above TIP_MAX); saving writes
// that original back unchanged so loading never degrades brushes.json. Keyed by the canvas: a brush whose tip is replaced
// (re-import, new tip) misses the map and is saved from its current tip; a settings-only edit keeps the same canvas and the original
const loadedTipPng = new WeakMap();
// built-in brushes keep only the settings the user changed (Brush Settings, Shift+[ ], Alt+right-drag hardness), in their own file: brushes.json stays the plain
// array of user brushes older versions read. { id: { key: value } }; identity keys and the tip are never stored, values are plain numbers / booleans / strings / null
const BUILTIN_FILE = 'brushes-builtin.json', FIXED = new Set(['id', 'name', 'builtin', 'kind', 'tip']);
const plain = (v) => v === null || ['number', 'boolean', 'string'].includes(typeof v);
export async function saveBrushOverrides(list) {
  const out = {}; for (const b of list.filter(b => b.builtin)) { const spec = BUILTIN.find(s => s[0] === b.id); if (!spec) continue; const def = { ...DEF, ...spec[3] }, ov = {};
    for (const [k, v] of Object.entries(b)) if (!FIXED.has(k) && plain(v) && (v ?? null) !== (def[k] ?? null)) ov[k] = v; if (Object.keys(ov).length) out[b.id] = ov; }
  try { await window.api.user.writeJson(BUILTIN_FILE, out); } catch (e) { console.warn('brushes-builtin.json not saved', e); }
}
export async function saveUserBrushes(list) {
  const out = []; for (const b of list.filter(b => !b.builtin)) { const { tip, ...rest } = b; out.push({ ...rest, tipPng: loadedTipPng.get(tip) || bytesToB64(await canvasToPngBytes(tip)) }); }
  /* a failed write keeps the old file; the brushes stay usable in this session */
  try { await window.api.user.writeJson('brushes.json', out); } catch (e) { console.warn('brushes.json not saved', e); toast('Fırçalar kaydedilemedi; bu oturumda kullanılabilir.'); }
  await saveBrushOverrides(list);
}
// builtins: the built-in brush objects that get the saved settings back (default: the list of the last defaultBrushes() call)
export async function loadUserBrushes(builtins = lastBuiltins) {
  const ov = await window.api.user.readJson(BUILTIN_FILE, {});
  if (ov && typeof ov === 'object') for (const b of builtins) { const o = ov[b.id]; if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (!FIXED.has(k) && plain(v)) b[k] = v; }
  const arr = await window.api.user.readJson('brushes.json', []); const out = []; if (!Array.isArray(arr)) return out;
  // tips saved by older versions (unlimited .abr tips) are scaled down to TIP_MAX here for painting only; the stored original is kept (loadedTipPng)
  for (const b of arr) { try { const img = await imageFromBytes(b64ToBytes(b.tipPng)); let c = canvas(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0); if (Math.max(c.width, c.height) > TIP_MAX) { c = squareTip(c, TIP_MAX); loadedTipPng.set(c, b.tipPng); } const { tipPng, ...rest } = b; out.push({ ...rest, tip: c }); } catch (e) { console.warn('brushes.json: a saved brush could not be read and was skipped', b && b.name, e); } }
  return out;
}
export async function saveUserPatterns(list) {
  const out = []; for (const p of list.filter(p => !p.builtin)) out.push({ id: p.id, name: p.name, png: bytesToB64(await canvasToPngBytes(p.tile)) });
  try { await window.api.user.writeJson('patterns.json', out); } catch (e) { console.warn('patterns.json not saved', e); toast('Desenler kaydedilemedi; bu oturumda kullanılabilir.'); }
}
export async function loadUserPatterns() {
  const arr = await window.api.user.readJson('patterns.json', []); const out = []; if (!Array.isArray(arr)) return out;
  for (const p of arr) { try { const img = await imageFromBytes(b64ToBytes(p.png)); const c = canvas(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0); out.push({ id: p.id, name: p.name, tile: c }); } catch (e) { console.warn('patterns.json: a saved pattern could not be read and was skipped', p && p.name, e); } }
  return out;
}
export const DEFAULT_SWATCHES = ['#000000', '#ffffff', '#5b606a', '#2b2e35', '#8d929b', '#c9a456', '#e8c66a', '#b87333', '#7a1f1f', '#d43a2f', '#ff7a1a', '#ffd23a', '#3fa34d', '#1f6f5c', '#2a9df4', '#1f3d8a', '#6a3fd0', '#b03ad4', '#ff4fa3', '#e9dcc0', '#6b4a2b', '#3a2416', '#00e5ff', '#39ff14'];
