// Adjustment maths shared by the Image > Adjustments dialogs and the non-destructive adjustment layers.
// GPU types return a CSS filter string; pixel types change RGBA data in place.
import { clamp, hex2rgb } from './util.js';

export const ADJ_TYPES = [
  ['hs', 'Ton / doygunluk'], ['bc', 'Parlaklık / kontrast'], ['levels', 'Düzeyler'], ['balance', 'Renk dengesi'], ['tint', 'Renk tonu'],
  ['bw', 'Siyah beyaz'], ['invert', 'Negatif'], ['posterize', 'Posterleştir'], ['threshold', 'Eşik'],
];
export const ADJ_DEFAULTS = { hs: { h: 0, s: 0, l: 0 }, bc: { b: 0, c: 0 }, levels: { lo: 0, gm: 100, hi: 255 }, balance: { r: 0, g: 0, b: 0 }, tint: { c: '#c9a456', a: 100 }, bw: {}, invert: {}, posterize: { n: 5 }, threshold: { t: 128 } };
export const ADJ_FIELDS = {
  hs: [['h', 'Ton', -180, 180], ['s', 'Doygunluk', -100, 100], ['l', 'Açıklık', -100, 100]],
  bc: [['b', 'Parlaklık', -100, 100], ['c', 'Kontrast', -100, 100]],
  levels: [['lo', 'Siyah nokta', 0, 253], ['gm', 'Orta ton (gama)', 10, 300], ['hi', 'Beyaz nokta', 2, 255]],
  balance: [['r', 'Camgöbeği ↔ Kırmızı', -100, 100], ['g', 'Macenta ↔ Yeşil', -100, 100], ['b', 'Sarı ↔ Mavi', -100, 100]],
  tint: [['c', 'Renk', 'color'], ['a', 'Güç', 0, 100]], bw: [], invert: [], posterize: [['n', 'Düzey', 2, 32]], threshold: [['t', 'Eşik düzeyi', 1, 254]],
};
export function adjFilter(type, v) {
  // a value missing in a stored layer (older or hand-edited project) falls back to the default instead of NaN / an invalid filter
  v = { ...ADJ_DEFAULTS[type], ...v };
  /* CSS filters reject negative amounts (the whole filter string is then ignored): a value under -100 is kept at 0 */
  const amt = (x) => Math.max(0, 1 + (Number(x) || 0) / 100);
  if (type === 'hs') return `hue-rotate(${Number(v.h) || 0}deg) saturate(${amt(v.s)}) brightness(${amt(v.l)})`;
  if (type === 'bc') return `brightness(${amt(v.b)}) contrast(${amt(v.c)})`;
  if (type === 'bw') return 'grayscale(1)'; if (type === 'invert') return 'invert(1)';
  return null;
}
export function adjPixels(type, v, d) {
  v = { ...ADJ_DEFAULTS[type], ...v };
  /* the number boxes do not enforce min: gamma <= 0 made Math.pow(1, Infinity) = NaN (white -> black), fewer than 2 posterize levels divided by zero (all black) */
  if (type === 'levels') { const lut = new Uint8ClampedArray(256), e = 100 / Math.max(1, v.gm); for (let i = 0; i < 256; i++) { const t = clamp((i - v.lo) / Math.max(1, v.hi - v.lo)); lut[i] = 255 * Math.pow(t, e); } for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; } }
  else if (type === 'balance') { for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 765, w = 4 * l * (1 - l) * 0.9 + 0.1; d[i] += v.r * w; d[i + 1] += v.g * w; d[i + 2] += v.b * w; } }
  else if (type === 'posterize') { const k = 255 / (Math.max(2, Math.round(v.n) || 2) - 1), lut = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) lut[i] = Math.round(Math.round(i / k) * k); for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; } }
  else if (type === 'threshold') { for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; d[i] = d[i + 1] = d[i + 2] = l >= v.t ? 255 : 0; } }
  else if (type === 'tint') { const [r, g, b] = hex2rgb(v.c), k = v.a / 100; for (let i = 0; i < d.length; i += 4) { const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255, lo = l < 0.5; const tr = lo ? 2 * l * r : 255 - 2 * (1 - l) * (255 - r), tg = lo ? 2 * l * g : 255 - 2 * (1 - l) * (255 - g), tb = lo ? 2 * l * b : 255 - 2 * (1 - l) * (255 - b); d[i] += (tr - d[i]) * k; d[i + 1] += (tg - d[i + 1]) * k; d[i + 2] += (tb - d[i + 2]) * k; } }
}
