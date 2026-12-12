// Wear levels without touching a pixel. A skin has one wear value (0..1, like a CS skin's float: Fabrikadan Yeni up to Savaş Görmüş);
// each face gets a mask whose alpha is the paint that stays. The mask is applied to every top-level layer except the bottom one (the
// base, usually the metal "Zemin") and layers marked noWear, so worn paint shows what is below it, in the view, the 3D preview and every
// export. Paint goes first on the edges (the template's lines: outer edges and part borders), then in growing chips over the surfaces.
// The mask is built at reduced size (at most maxW wide) and scaled up where it is used.
import { canvas } from './util.js';

// the five CS wear ranges by float
export const WEAR_STOPS = [[0, 'Fabrikadan Yeni'], [0.07, 'Az Kullanılmış'], [0.15, 'Görevde Kullanılmış'], [0.38, 'Epey Aşınmış'], [0.45, 'Savaş Görmüş']];
export const wearName = (w) => { let n = WEAR_STOPS[0][1]; for (const [v, l] of WEAR_STOPS) if (w >= v) n = l; return n; };

// smooth value noise in 0..1, cell = feature size in pixels
function noise(W, H, cell, seed) {
  let s = seed >>> 0 || 1; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2, g = new Float32Array(gw * gh); for (let i = 0; i < g.length; i++) g[i] = rnd();
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) { const fy = y / cell, iy = fy | 0, ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < W; x++) { const fx = x / cell, ix = fx | 0, tx = fx - ix, sx = tx * tx * (3 - 2 * tx), a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
      out[y * W + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; } }
  return out;
}

const CACHE = new WeakMap();
// edges: the lines blurred twice (a narrow core and a wider halo), so the paint goes on the very edge first and spreads from there,
// and once widely (nearness to an edge: surface chips gather around edges and parts that stick out, open flats stay cleaner)
function edgeData(lines, g, mw, mh) { const blurred = (r) => { g.clearRect(0, 0, mw, mh); g.filter = `blur(${r}px)`; g.drawImage(lines, 0, 0, mw, mh); g.filter = 'none'; return g.getImageData(0, 0, mw, mh).data; };
  return { E1: blurred(Math.max(0.6, mw * 0.0016)), E2: blurred(Math.max(1, mw * 0.006)), E3: blurred(Math.max(2, mw * 0.02)) }; }
// the mask of one face: lines = the template's line canvas (alpha = line), W x H = document size, w = wear 0..1. null when nothing wears
export function wearMask(lines, W, H, w, seed = 1, maxW = 2048) {
  if (!(w > 0) || !lines) return null;
  const q = Math.min(1, maxW / W), mw = Math.max(8, Math.round(W * q)), mh = Math.max(8, Math.round(H * q));
  const c = canvas(mw, mh, 'wear'), g = c.getContext('2d', { willReadFrequently: true });
  // the edge maps and the noise depend only on the template and the size: kept per line canvas, so dragging the slider only redoes the cheap last pass
  const ck = mw + 'x' + mh + ':' + seed; let K = CACHE.get(lines); if (!K || K.key !== ck) { K = { key: ck, ...edgeData(lines, g, mw, mh), fine: noise(mw, mh, Math.max(1.5, mw / 700), seed * 101 + 7), mid: noise(mw, mh, Math.max(3, mw / 180), seed * 37 + 5), big: noise(mw, mh, Math.max(5, mw / 60), seed * 13 + 9) }; CACHE.set(lines, K); }
  const { E1, E2, E3, fine, mid, big } = K;
  const out = g.createImageData(mw, mh), o = out.data, s = Math.min(1, w);
  // how far the wear reaches, fitted to the CS ranges: on the edges about 10 % gone at Az Kullanılmış, 30 % at Görevde Kullanılmış,
  // half at Epey Aşınmış, nearly all at 1; on the surfaces a few chips at Görevde Kullanılmış, more near the edges, about 15 % at 0.6, 40 % at 1. Both fade in from 0
  const edgeK = (0.85 + 0.75 * Math.pow(s, 0.8)) * Math.sqrt(Math.min(1, s / 0.08)), surfK = (0.5 + 3.2 * Math.pow(s, 2.3)) * Math.min(1, s / 0.15);
  for (let i = 0, p = 0; p < mw * mh; i += 4, p++) {
    const e = Math.min(1, E1[i + 3] / 255 * 3) * 0.65 + Math.min(1, E2[i + 3] / 255 * 2.2) * 0.35;
    const grain = fine[p] * 0.55 + mid[p] * 0.45, patch = big[p];
    // wear here: the edge term times a broken-up grain (chipped, never a smooth band), plus surface chips where the large noise is high
    const near = Math.min(1, E3[i + 3] / 255 * 5), surf = Math.max(0, (patch * 0.45 + mid[p] * 0.55) * 1.3 + fine[p] * 0.5 - 0.78) * 3 * (0.35 + 1.0 * near);
    const wv = e * edgeK * (0.25 + grain * 1.2) + surfK * surf;
    const keep = Math.max(0, Math.min(1, (1 - wv) * 6));
    o[i] = o[i + 1] = o[i + 2] = 255; o[i + 3] = Math.round(keep * 255);
  }
  g.putImageData(out, 0, 0); return c;
}
