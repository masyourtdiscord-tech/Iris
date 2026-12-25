// Roblox export: one texture atlas (left face on top, right face below, <= 1024 px, Roblox's texture limit) with
// SurfaceAppearance maps (colours run on past the silhouette, lacquer folded into roughness, glow as its own map), and the weapon as an OBJ whose UVs point into that atlas. Each triangle takes the face it
// looks towards (object normal.x >= 0 -> left); faces that look up / down are cut at the centre and folded like the preview (fold.js). Meshes are split into parts of at most 19 000 triangles (Roblox: 20 000).
import { canvas, release } from './util.js';
import { flattenFace, materialMap, seamOn, topPage } from './doc.js';
import { faceEngraved, shrinkNormals } from './engrave.js';
import { foldDv, foldWeight, foldData, glassSet } from './fold.js';

const MAX_TRIS = 19000, PAD = 8, GLASS = 16;   /* GLASS: the square of the atlas that the scope's lenses read (dark, glossy), only on weapons that have some */

// where the two faces sit in the atlas; square: the atlas is size x size (Substance Painter texture sets are square), the rest stays empty.
// tops (🧵 Dikiş, doc.js topPage): the folded top / bottom faces read their own top pages, at half size side by side under the faces
// (LT, RT); without them (or for Substance, whose layers are placed per face) they read the side pages as before. reg: every region.
export function atlasLayout(doc, size = 1024, square = false, tops = seamOn(doc)) {
  const gl = glassSet(doc.meta) ? GLASS + PAD : 0, k = Math.min(size / doc.W, (size - (gl ? gl + 2 : 0) - PAD * (tops ? 2 : 1)) / (tops ? 2.5 : 2) / doc.H), w = Math.round(doc.W * k), h = Math.round(doc.H * k);
  const tw = Math.floor((w - PAD) / 2), th = Math.round(h / 2), ty = h * 2 + PAD * 2, H0 = tops ? ty + th : h * 2 + PAD, H = H0 + gl;
  const reg = { L: { x: 0, y: 0, w, h }, R: { x: 0, y: h + PAD, w, h } }; reg.LT = tops ? { x: 0, y: ty, w: tw, h: th } : reg.L; reg.RT = tops ? { x: tw + PAD, y: ty, w: tw, h: th } : reg.R; if (gl) reg.G = { x: 0, y: H0 + PAD, w: GLASS, h: GLASS };
  return { k, w, h, W: size, H: square ? size : Math.max(H, 4), top: { L: 0, R: h + PAD }, reg, tops: !!tops };
}
// a face map (already at its atlas size) whose colours run on past the silhouette: what is outside the gun is filled from the nearest
// painted pixels (up to ~30 px), so texture filtering and Roblox's smaller mip levels never pull the grey background into the edges
// and the folded tops; further out the map keeps what it had
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
export function edgeFill(src, mask, reach = 16) {
  const w = src.width, h = src.height, o = canvas(w, h, 'tmp'), g = o.getContext('2d'); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0, w, h);
  const t = canvas(w, h, 'tmp'), tg = t.getContext('2d'); g.globalCompositeOperation = 'destination-over';
  for (let r = 1; r <= reach; r *= 2) { tg.clearRect(0, 0, w, h); tg.drawImage(o, 0, 0); for (const [dx, dy] of DIRS) g.drawImage(t, dx * r, dy * r); }
  g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-over'; release(t); return o;
}
// metalness and roughness of the mtl map (R metal, G roughness, B lacquer). Roblox has no clear coat, so lacquer goes into the roughness:
// a fully lacquered pixel ends near 0.12 (glossy) as in the preview
function splitMtl(src, w, h) {
  const t = canvas(w, h, 'tmp'), tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(src, 0, 0, w, h); const id = tg.getImageData(0, 0, w, h), d = id.data, md = new ImageData(w, h), m = md.data;
  for (let i = 0; i < d.length; i += 4) { const mv = d[i], c = d[i + 2] / 255, rv = Math.round(d[i + 1] + (31 - d[i + 1]) * c); m[i] = m[i + 1] = m[i + 2] = mv; m[i + 3] = 255; d[i] = d[i + 1] = d[i + 2] = rv; d[i + 3] = 255; }
  tg.putImageData(id, 0, 0); const ms = canvas(w, h, 'tmp'); ms.getContext('2d').putImageData(md, 0, 0); return [ms, t];
}
export function buildAtlas(doc, size = 1024, square = false, tops = seamOn(doc)) {
  const lay = atlasLayout(doc, size, square, tops), { w, h } = lay;
  const mk = () => { const c = canvas(lay.W, lay.H, 'export'), g = c.getContext('2d'); return [c, g]; };
  const [col, cg] = mk(), [met, mg] = mk(), [rou, rg] = mk(), [hei, hg] = mk();
  cg.fillStyle = '#5b606a'; cg.fillRect(0, 0, lay.W, lay.H); mg.fillStyle = '#000'; mg.fillRect(0, 0, lay.W, lay.H); rg.fillStyle = '#8c8c8c'; rg.fillRect(0, 0, lay.W, lay.H); hg.fillStyle = '#808080'; hg.fillRect(0, 0, lay.W, lay.H);
  /* glow: only when some layer glows (an emissive map for SurfaceAppearance) */
  const glows = ['L', 'R'].some(s => doc.faces[s].layers.some(l => l.visible && l.material && l.material.glow > 0)); let emi = null, eg = null; if (glows) { [emi, eg] = mk(); eg.fillStyle = '#000'; eg.fillRect(0, 0, lay.W, lay.H); }
  /* engraved layers: their normals (engrave.js) go into the atlas's normal map; a map of its own only when there are any */
  let eng = null, ng = null; if (['L', 'R'].some(s => faceEngraved(doc.faces[s]))) { [eng, ng] = mk(); ng.fillStyle = 'rgb(128,128,255)'; ng.fillRect(0, 0, lay.W, lay.H); }
  const scaled = (src, sw = w, sh = h) => { const t = canvas(sw, sh, 'tmp'), g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, sw, sh); return t; };
  const copy = (src) => { const t = canvas(src.width, src.height, 'tmp'); t.getContext('2d').drawImage(src, 0, 0); return t; };
  const fill = (m, s) => { const sil = doc.tpl && doc.tpl[s] && doc.tpl[s].mask; if (!sil) return m; const o = edgeFill(m, sil); release(m); return o; };
  // the padding repeats a region's edge rows and columns so filtering never reaches the next region or the fill; every map gets it,
  // otherwise metal / roughness bleed at the seam and the normal map gets a false ridge there
  const pad = (g, src, r) => { const sw = src.width, sh = src.height, p = PAD / 2; g.drawImage(src, 0, 0, sw, 1, r.x, r.y - p, r.w, p); g.drawImage(src, 0, sh - 1, sw, 1, r.x, r.y + r.h, r.w, p);
    if (r.x + r.w < lay.W) g.drawImage(src, sw - 1, 0, 1, sh, r.x + r.w, r.y, Math.min(p, lay.W - r.x - r.w), r.h); if (r.x > 0) g.drawImage(src, 0, 0, 1, sh, r.x - p, r.y, p, r.h); };
  const put = (g, m, r) => { g.drawImage(m, r.x, r.y, r.w, r.h); pad(g, m, r); release(m); };
  /* with top pages, each face's maps at atlas size are kept until both faces are done (the top pages need both) */
  const keep = { L: {}, R: {} }, hold = (s, k, t) => { if (lay.tops) keep[s][k] = copy(t); return t; };
  for (const s of ['L', 'R']) {
    // one full-size map at a time (peak memory), each released once drawn
    const r = lay.reg[s];
    { const c = flattenFace(doc, s, '#5b606a'), t = hold(s, 'col', scaled(c)); release(c); put(cg, fill(t, s), r); }
    { const mtl = materialMap(doc, s, 1, 'mtl'), t = hold(s, 'mtl', scaled(mtl)), [ms, rs] = splitMtl(t, w, h); release(mtl, t); put(mg, fill(ms, s), r); put(rg, fill(rs, s), r); }
    { const hm = materialMap(doc, s, 1, 'hei'), t = hold(s, 'hei', scaled(hm)); release(hm); put(hg, fill(t, s), r); }
    if (eg) { const em = materialMap(doc, s, 1, 'emi'), t = hold(s, 'emi', scaled(em)); release(em); put(eg, t, r); }
    if (ng) { const nm = materialMap(doc, s, 1, 'eng'), t = hold(s, 'eng', shrinkNormals(nm, w, h)); release(nm); put(ng, fill(t, s), r); }
  }
  if (lay.tops) { for (const s of ['L', 'R']) { const o = s === 'L' ? 'R' : 'L', r = lay.reg[s + 'T'], tp = (k) => topPage(doc, s, keep[s][k], keep[o][k]);
      { const c = tp('col'), t = scaled(c, r.w, r.h); release(c); put(cg, fill(t, s), r); }
      { const c = tp('mtl'), [ms, rs] = splitMtl(c, r.w, r.h); release(c); put(mg, fill(ms, s), r); put(rg, fill(rs, s), r); }
      { const c = tp('hei'), t = scaled(c, r.w, r.h); release(c); put(hg, fill(t, s), r); }
      if (eg) { const c = tp('emi'), t = scaled(c, r.w, r.h); release(c); put(eg, t, r); }
      if (ng) { const c = topPage(doc, s, keep[s].eng, keep[o].eng, true), t = shrinkNormals(c, r.w, r.h); release(c); put(ng, fill(t, s), r); } }
    for (const s of ['L', 'R']) for (const k in keep[s]) release(keep[s][k]); }
  if (lay.reg.G) { const { x, y, w: gw, h: gh } = lay.reg.G; for (const [g, c] of [[cg, '#0a1220'], [mg, '#000'], [rg, '#0d0d0d'], [hg, '#808080'], ...(eg ? [[eg, '#000']] : []), ...(ng ? [[ng, 'rgb(128,128,255)']] : [])]) { g.fillStyle = c; g.fillRect(x, y - PAD / 2, gw + PAD / 2, gh + PAD / 2); } }
  const nor = normalFromHeight(hei, 3.0, eng); release(hei, eng);
  /* Roblox's EmissiveMaskContent is a grey mask (only its red channel is read) and the glow's colour comes from the ColorMap, so the mask keeps the brightest channel */
  if (emi) { const x = emi.getContext('2d', { willReadFrequently: true }), id = x.getImageData(0, 0, lay.W, lay.H), d = id.data; for (let i = 0; i < d.length; i += 4) { const m = Math.max(d[i], d[i + 1], d[i + 2]); d[i] = d[i + 1] = d[i + 2] = m; d[i + 3] = 255; } x.putImageData(id, 0, 0); }
  return { lay, col, met, rou, nor, emi };
}
// tangent-space normal map (OpenGL convention: green = up) from the height map; eng: engraving normals of the same size, their slopes are added
function normalFromHeight(hc, strength, eng = null) {
  const W = hc.width, H = hc.height, src = hc.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, out = canvas(W, H), og = out.getContext('2d'), id = og.createImageData(W, H), d = id.data;
  const hgt = (x, y) => src[(Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4] / 255;
  const ed = eng && eng.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let dx = (hgt(x + 1, y) - hgt(x - 1, y)) * strength, dy = (hgt(x, y + 1) - hgt(x, y - 1)) * strength;
    if (ed) { const i = (y * W + x) * 4, z = Math.max(0.12, (ed[i + 2] - 128) / 127); dx -= (ed[i] - 128) / 127 / z; dy += (ed[i + 1] - 128) / 127 / z; }
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; const q = (y * W + x) * 4; d[q] = (nx * 0.5 + 0.5) * 255; d[q + 1] = (ny * 0.5 + 0.5) * 255; d[q + 2] = (nz * 0.5 + 0.5) * 255; d[q + 3] = 255; }
  og.putImageData(id, 0, 0); return out;
}
// OBJ with atlas UVs, split into groups of at most maxTris triangles, scaled so the whole weapon is `lengthStuds` long (muzzle to butt)
export function robloxObj(buf, meta, lay, lengthStuds, maxTris = MAX_TRIS, title = 'Roblox export') {
  const dv = new DataView(buf), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true); let o = 12;
  const P = new Float32Array(buf, o, nv * 3); o += nv * 12; const N = new Int8Array(buf, o, nv * 3); o += nv * 3; o += (4 - (nv * 3) % 4) % 4; const I = new Uint32Array(buf.slice(o, o + ni * 4));
  let zmin = Infinity, zmax = -Infinity, xmin = Infinity, xmax = -Infinity, cx = 0, cy = 0, cz = 0; for (let i = 0; i < nv; i++) { const x = P[i * 3], z = P[i * 3 + 2]; if (z < zmin) zmin = z; if (z > zmax) zmax = z; if (x < xmin) xmin = x; if (x > xmax) xmax = x; cx += x; cy += P[i * 3 + 1]; cz += z; } cx /= nv; cy /= nv; cz /= nv;
  const sc = lengthStuds / (zmax - zmin), [z0, z1] = meta.z, [y0, y1] = meta.y, hy = y1 - y0, f = (n) => n.toFixed(5), bcx = (xmin + xmax) / 2;
  const body = [], { XS, RB } = foldData(P, I, bcx);
  let vi = 1, part = 0, tris = 0;
  /* side: 'L' / 'R' (side pages) or 'LT' / 'RT' (the folded faces' top pages; the same as L / R without them) */
  const region = (side) => (lay.reg && lay.reg[side]) || { x: 0, y: lay.top[side[0]], w: lay.w, h: lay.h };
  const vert = (q, side) => { let u = (z0 - q.z) / (z0 - z1); if (side[0] === 'R') u = 1 - u; const v = (y1 - q.y) / hy + foldDv(q.ax, q.x, bcx, q.ny, q.k, hy, q.y, q.ra, q.rb), r = region(side);
    const au = (r.x + Math.min(1, Math.max(0, u)) * r.w) / lay.W, av = (r.y + Math.min(1, Math.max(0, v)) * r.h) / lay.H;
    body.push(`v ${f((q.x - cx) * sc)} ${f((q.y - cy) * sc)} ${f((q.z - cz) * sc)}`, `vt ${f(au)} ${f(1 - av)}`, `vn ${q.nx.toFixed(4)} ${q.ny.toFixed(4)} ${q.nz.toFixed(4)}`); };
  const tri = (A, B, C, side) => { if (tris % maxTris === 0) { part++; body.push(`o ${meta.id}_part${part}`); } tris++; vert(A, side); vert(B, side); vert(C, side); body.push(`f ${vi}/${vi}/${vi} ${vi + 1}/${vi + 1}/${vi + 1} ${vi + 2}/${vi + 2}/${vi + 2}`); vi += 3; };
  const rec = (k) => { const nx = N[k * 3] / 127, ny = N[k * 3 + 1] / 127, x = P[k * 3]; return { x, y: P[k * 3 + 1], z: P[k * 3 + 2], nx, ny, nz: N[k * 3 + 2] / 127, ax: XS[k], k: foldWeight(nx), ra: RB[k * 2], rb: RB[k * 2 + 1] }; };
  const lerp = (p, q, t) => { const o = {}; for (const key in p) o[key] = p[key] + (q[key] - p[key]) * t; return o; };
  /* the part of a polygon on one side of the plane x = bcx (s = 1: x >= bcx) */
  const clip = (poly, s) => { const out = []; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], dp = (p.x - bcx) * s, dq = (q.x - bcx) * s;
    if (dp >= 0) out.push(p); if ((dp >= 0) !== (dq >= 0)) out.push(lerp(p, q, dp / (dp - dq))); } return out; };
  /* the lenses: spread over the inside of the atlas's glass square */
  const gl = lay.reg && lay.reg.G ? glassSet(meta) : null, pane = (q) => { const r = lay.reg.G, k = 0.25; body.push(`v ${f((q.x - cx) * sc)} ${f((q.y - cy) * sc)} ${f((q.z - cz) * sc)}`, `vt ${f((r.x + r.w * (0.5 + k * Math.sin(q.x))) / lay.W)} ${f(1 - (r.y + r.h * (0.5 + k * Math.sin(q.y))) / lay.H)}`, `vn ${q.nx.toFixed(4)} ${q.ny.toFixed(4)} ${q.nz.toFixed(4)}`); };
  for (let t = 0, nt = ni / 3; t < nt; t++) {
    const V = [rec(I[t * 3]), rec(I[t * 3 + 1]), rec(I[t * 3 + 2])];
    if (gl && gl.has(t)) { if (tris % maxTris === 0) { part++; body.push(`o ${meta.id}_part${part}`); } tris++; for (const q of V) pane(q); body.push(`f ${vi}/${vi}/${vi} ${vi + 1}/${vi + 1}/${vi + 1} ${vi + 2}/${vi + 2}/${vi + 2}`); vi += 3; continue; }
    // side faces: the vertex normals decide the side (as before); faces that look up / down are folded (fold.js): cut at the centre, each half on its own page
    const kAvg = (V[0].k + V[1].k + V[2].k) / 3, nyAvg = (V[0].ny + V[1].ny + V[2].ny) / 3;
    if (kAvg >= 0.5 && Math.abs(nyAvg) >= 0.05) { for (const [s, side] of [[1, 'LT'], [-1, 'RT']]) { const poly = clip(V, s); for (let i = 1; i + 1 < poly.length; i++) tri(poly[0], poly[i], poly[i + 1], side); } }
    else tri(V[0], V[1], V[2], V[0].nx + V[1].nx + V[2].nx >= 0 ? 'L' : 'R');
  }
  const lines = [`# Iris — ${title}`, `# ${meta.name}: ${tris} triangles, scale ${sc.toFixed(5)} (weapon length ${lengthStuds} units)`];
  return { text: lines.concat(body).join('\n'), parts: part, tris };
}
export const ROBLOX_README = (meta, parts, studs, emi = false) => `IRIS — ROBLOX'A AKTARMA (${meta.name})
================================================================

Bu klasörde:
  ${meta.id}_roblox.obj        silah modeli (${parts} parça, silah boyu ${studs} stud), UV'leri aşağıdaki dokuya göre
  ${meta.id}_ColorMap.png      renk
  ${meta.id}_MetalnessMap.png  metallik (beyaz = metal)
  ${meta.id}_RoughnessMap.png  pürüzlülük (beyaz = mat)
  ${meta.id}_NormalMap.png     kabartma (normal haritası)
${emi ? `  ${meta.id}_EmissiveMask.png  ışıma maskesi (beyaz = ışıyor; rengi ColorMap'ten gelir)\n` : ''}
Roblox Studio'da:
  1) Home / Avatar sekmesi → "Import 3D" → ${meta.id}_roblox.obj dosyasını seç → Import.
     (Roblox bir mesh'te en fazla 20 000 üçgen kabul ettiği için model ${parts} MeshPart olarak gelir; hepsi bir Model içindedir.)
  2) Görselleri yükle: View → Asset Manager → Bulk Import → dört PNG'yi seç.
  3) Her MeshPart'ın içine bir SurfaceAppearance ekle (MeshPart'a sağ tık → Insert Object → SurfaceAppearance) ve
     ColorMap / MetalnessMap / RoughnessMap / NormalMap alanlarına yüklediğin görselleri ver.
     Sadece renk yeterliyse: MeshPart'ın TextureID alanına ColorMap'i vermen yeter.
${emi ? `     Işıma: EmissiveMaskContent alanına EmissiveMask'i ver; gücünü EmissiveStrength ile (1–3 iyi bir başlangıç), tonunu EmissiveTint ile ayarla (beyaz kalırsa boyanın kendi rengiyle ışır).\n` : ''}  4) Parçaları seçip Ctrl+G ile grupla, istersen WeldConstraint ile birbirine kaynakla.

Not: Dokular Roblox'un sınırı olan 1024 px'e sığdırıldı (sol yüz üstte, sağ yüz altta; 🧵 Dikiş açıksa en altta silahın üst ve alt yüzleri için yumuşak geçişli üst sayfalar).
`;
/* the same guide in English, written when the interface is not Turkish */
export const ROBLOX_README_EN = (meta, parts, studs, emi = false) => `IRIS — IMPORTING INTO ROBLOX (${meta.name})
================================================================

In this folder:
  ${meta.id}_roblox.obj        weapon model (${parts} parts, weapon length ${studs} studs), UVs laid out for the textures below
  ${meta.id}_ColorMap.png      colour
  ${meta.id}_MetalnessMap.png  metalness (white = metal)
  ${meta.id}_RoughnessMap.png  roughness (white = matte)
  ${meta.id}_NormalMap.png     relief (normal map)
${emi ? `  ${meta.id}_EmissiveMask.png  glow mask (white = glowing; the colour comes from the ColorMap)\n` : ''}
In Roblox Studio:
  1) Home / Avatar tab → "Import 3D" → choose ${meta.id}_roblox.obj → Import.
     (Roblox accepts at most 20 000 triangles per mesh, so the model arrives as ${parts} MeshParts, all inside one Model.)
  2) Upload the images: View → Asset Manager → Bulk Import → choose the four PNGs.
  3) Add a SurfaceAppearance inside every MeshPart (right-click the MeshPart → Insert Object → SurfaceAppearance) and
     set its ColorMap / MetalnessMap / RoughnessMap / NormalMap to the images you uploaded.
     If colour alone is enough: setting the MeshPart's TextureID to the ColorMap is all you need.
${emi ? `     Glow: give EmissiveMaskContent the EmissiveMask; set the strength with EmissiveStrength (1–3 is a good start) and the tone with EmissiveTint (left white, it glows in the paint's own colour).\n` : ''}  4) Select the parts and group them with Ctrl+G; weld them together with WeldConstraint if you like.

Note: the textures were fitted into Roblox's 1024 px limit (left side on top, right side below; with 🧵 Seam on, the soft-join top pages for the gun's top and bottom faces at the very bottom).
`;
