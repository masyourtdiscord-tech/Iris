// Builds every weapon's skin template from Valve's CS2 weapon OBJs.
//   node tools/make-templates.mjs <folder with weapon_*.obj> [only-id]
// For each weapon it writes assets/guns/<id>/:
//   meta.json            name, category, texture size and the side projection window (same convention as the Blender kits)
//   id_L.png / id_R.png  one flat colour per physical part (the app's "select part" tool reads it)
//   lines_L/R.png        part borders, silhouette, depth steps and creases (transparent)
//   shade_L/R.png        grey shaded view of the gun (form reference under the art)
//   thumb.png            small preview for the weapon list
//   model.bin.gz         positions + normals + triangles for the app's 3D preview
// Convention (shared with AK47_Skin_Sablonu / AWP_Skin_Sablonu): OBJ X = side, Y = up, Z = muzzle direction.
// Texture x: z from z0 (muzzle, left on the L page) to z1. Texture y: y from y1 (top) down to y0.
// The L page is the gun seen from +X (normal.x > 0); the R page is seen from -X, so its muzzle is on the right.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { readObj, bbox, parts } from './obj.mjs';
import { encodePNG, downscale } from './png.mjs';
import { SCOPED, findLenses, packModel } from './lens.mjs';

const SRC = process.argv[2], ONLY = process.argv[3];
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..', 'assets', 'guns');

const NAMES = {
  rif_ak47: ['AK-47', 'Tüfek'], rif_m4a4: ['M4A4', 'Tüfek'], rif_m4a1_silencer: ['M4A1-S', 'Tüfek'], rif_aug: ['AUG', 'Tüfek'], rif_famas: ['FAMAS', 'Tüfek'],
  rif_galilar: ['Galil AR', 'Tüfek'], rif_sg556: ['SG 553', 'Tüfek'],
  snip_awp: ['AWP', 'Keskin Nişancı'], snip_ssg08: ['SSG 08', 'Keskin Nişancı'], snip_scar20: ['SCAR-20', 'Keskin Nişancı'], snip_g3sg1: ['G3SG1', 'Keskin Nişancı'],
  pist_deagle: ['Desert Eagle', 'Tabanca'], pist_usp_silencer: ['USP-S', 'Tabanca'], pist_glock18: ['Glock-18', 'Tabanca'], pist_hkp2000: ['P2000', 'Tabanca'],
  pist_p250: ['P250', 'Tabanca'], pist_fiveseven: ['Five-SeveN', 'Tabanca'], pist_cz75a: ['CZ75-Auto', 'Tabanca'], pist_tec9: ['Tec-9', 'Tabanca'],
  pist_revolver: ['R8 Revolver', 'Tabanca'], pist_elite: ['Dual Berettas', 'Tabanca'], pist_taser: ['Zeus x27', 'Tabanca'],
  smg_mac10: ['MAC-10', 'Hafif Makineli'], smg_mp9: ['MP9', 'Hafif Makineli'], smg_mp7: ['MP7', 'Hafif Makineli'], smg_mp5sd: ['MP5-SD', 'Hafif Makineli'],
  smg_ump45: ['UMP-45', 'Hafif Makineli'], smg_p90: ['P90', 'Hafif Makineli'], smg_bizon: ['PP-Bizon', 'Hafif Makineli'],
  shot_nova: ['Nova', 'Pompalı'], shot_xm1014: ['XM1014', 'Pompalı'], shot_mag7: ['MAG-7', 'Pompalı'], shot_sawedoff: ['Sawed-Off', 'Pompalı'],
  mach_m249: ['M249', 'Ağır Makineli'], mach_negev: ['Negev', 'Ağır Makineli'],
  // knives: exported posed from cs2_bicaklar.blend (centred, inches), blade tip towards +Z like a muzzle, spine up
  knife_bayonet: ['Bayonet', 'Bıçak'], knife_bowie: ['Bowie Knife', 'Bıçak'], knife_butterfly: ['Butterfly Knife', 'Bıçak'], knife_canis: ['Survival Knife', 'Bıçak'],
  knife_cord: ['Paracord Knife', 'Bıçak'], knife_css: ['Classic Knife', 'Bıçak'], knife_default_ct: ['Knife (CT)', 'Bıçak'], knife_default_t: ['Knife (T)', 'Bıçak'],
  knife_falchion: ['Falchion Knife', 'Bıçak'], knife_flip: ['Flip Knife', 'Bıçak'], knife_gut: ['Gut Knife', 'Bıçak'], knife_karambit: ['Karambit', 'Bıçak'],
  knife_kukri: ['Kukri Knife', 'Bıçak'], knife_m9: ['M9 Bayonet', 'Bıçak'], knife_navaja: ['Navaja Knife', 'Bıçak'], knife_outdoor: ['Nomad Knife', 'Bıçak'],
  knife_push: ['Shadow Daggers', 'Bıçak'], knife_skeleton: ['Skeleton Knife', 'Bıçak'], knife_stiletto: ['Stiletto Knife', 'Bıçak'], knife_tactical: ['Huntsman Knife', 'Bıçak'],
  knife_talon: ['Talon Knife', 'Bıçak'], knife_ursus: ['Ursus Knife', 'Bıçak'],
};
// windows already used by finished skins and the Blender kits: keep them identical
const FIXED = {
  rif_ak47: { z: [26.2, -11.6], y: [-6.4, 4.896], W: 5120, H: 1530 },
  snip_awp: { z: [41.0, -13.1], y: [-1.75, 9.15], W: 6144, H: 1238 },
  rif_m4a1_silencer: { z: [33.1, -13.7], y: [-4.1, 8.0], W: 6144, H: 1588 },
};

function palette(i) { // distinct flat colour per part, never pure black / white / transparent
  const h = (i * 0.61803398875) % 1, s = [0.62, 0.45][i % 2], l = [0.62, 0.48, 0.72][Math.floor(i / 2) % 3];
  const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
}

function render(m, triPart, win, W, H, side) {
  const { P, N } = m, tri = m.tri, nrm = m.triN;
  const z0 = win.z[0], z1 = win.z[1], y0 = win.y[0], y1 = win.y[1];
  const DEP = new Float32Array(W * H).fill(-Infinity), PID = new Int32Array(W * H).fill(-1), NX = new Float32Array(W * H), NY = new Float32Array(W * H), NZ = new Float32Array(W * H);
  const sgn = side === 'L' ? 1 : -1;
  const px = (z) => { const u = (z0 - z) / (z0 - z1); return (side === 'L' ? u : 1 - u) * W; };
  const py = (y) => (y1 - y) / (y1 - y0) * H;
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    const ax = px(P[a * 3 + 2]), ay = py(P[a * 3 + 1]), bx = px(P[b * 3 + 2]), by = py(P[b * 3 + 1]), cx = px(P[c * 3 + 2]), cy = py(P[c * 3 + 1]);
    const ad = sgn * P[a * 3], bd = sgn * P[b * 3], cd = sgn * P[c * 3];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(area) < 1e-9) continue;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    const na = nrm[t], nb = nrm[t + 1], nc = nrm[t + 2], part = triPart[t / 3];
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const qx = x + 0.5, qy = y + 0.5;
      const w0 = ((bx - qx) * (cy - qy) - (by - qy) * (cx - qx)) / area, w1 = ((cx - qx) * (ay - qy) - (cy - qy) * (ax - qx)) / area, w2 = 1 - w0 - w1;
      if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
      const d = w0 * ad + w1 * bd + w2 * cd, i = y * W + x; if (d <= DEP[i]) continue;
      DEP[i] = d; PID[i] = part;
      NX[i] = w0 * N[na * 3] + w1 * N[nb * 3] + w2 * N[nc * 3]; NY[i] = w0 * N[na * 3 + 1] + w1 * N[nb * 3 + 1] + w2 * N[nc * 3 + 1]; NZ[i] = w0 * N[na * 3 + 2] + w1 * N[nb * 3 + 2] + w2 * N[nc * 3 + 2];
    }
  }
  // images
  const id = new Uint8ClampedArray(W * H * 4), shade = new Uint8ClampedArray(W * H * 4), lines = new Uint8ClampedArray(W * H * 4);
  const L = [0.45 * sgn, 0.75, 0.45], Ln = Math.hypot(...L); L[0] /= Ln; L[1] /= Ln; L[2] /= Ln;
  const unit = (W / Math.abs(z0 - z1)); // px per model unit
  const dStep = 0.06 * Math.max(1, 135 / unit) , crease = Math.cos(38 * Math.PI / 180);
  const edge = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, p = PID[i], q = i * 4; if (p < 0) continue;
    const c = palette(p); id[q] = c[0]; id[q + 1] = c[1]; id[q + 2] = c[2]; id[q + 3] = 255;
    let nx = NX[i], ny = NY[i], nz = NZ[i]; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const lam = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]), v = 70 + 150 * lam + 25 * Math.abs(nx);
    shade[q] = shade[q + 1] = shade[q + 2] = Math.min(255, v); shade[q + 3] = 255;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
      if (j < 0 || PID[j] < 0) { edge[i] = 2; break; }
      if (PID[j] !== p) { edge[i] = 1; break; }
      if (Math.abs(DEP[j] - DEP[i]) > dStep) { edge[i] = 1; break; }
      const ml = Math.hypot(NX[j], NY[j], NZ[j]) || 1; if ((NX[j] * nx + NY[j] * ny + NZ[j] * nz) / ml < crease) { edge[i] = 3; break; }
    }
  }
  const thick = W >= 5000 ? 1 : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let e = edge[i];
    if (!e && thick) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < W * H && edge[j] && edge[j] !== 3) { e = 4; break; }
    if (!e) continue; const q = i * 4;
    lines[q] = 20; lines[q + 1] = 24; lines[q + 2] = 32; lines[q + 3] = e === 3 ? 150 : e === 4 ? 170 : 235;
  }
  return { id, shade, lines, mask: PID };
}

function windowFor(key, b) {
  if (FIXED[key]) return FIXED[key];
  const zs = b.mx[2] - b.mn[2], ys = b.mx[1] - b.mn[1], pz = zs * 0.006, py = ys * 0.02;
  const z = [+(b.mx[2] + pz).toFixed(3), +(b.mn[2] - pz).toFixed(3)], y = [+(b.mn[1] - py).toFixed(3), +(b.mx[1] + py).toFixed(3)];
  let W = Math.round(Math.min(6144, Math.max(3072, (z[0] - z[1]) * 135)) / 8) * 8;
  const H = Math.round(W * (y[1] - y[0]) / (z[0] - z[1]) / 2) * 2;
  return { z, y, W, H };
}

fs.mkdirSync(OUT, { recursive: true });
const index = [];
for (const f of fs.readdirSync(SRC).filter(f => /^weapon_.*\.obj$/.test(f)).sort()) {
  const key = f.replace(/^weapon_/, '').replace(/\.obj$/, ''), id = key.replace(/^(rif|snip|pist|smg|shot|mach)_/, '');
  if (ONLY && ONLY !== id) continue;
  const t0 = Date.now(), m = readObj(path.join(SRC, f)), b = bbox(m.P), pr = parts(m.P, m.tri), win = windowFor(key, b), { W, H } = win;
  const dir = path.join(OUT, id); fs.mkdirSync(dir, { recursive: true });
  for (const side of ['L', 'R']) {
    const r = render(m, pr.triPart, win, W, H, side);
    fs.writeFileSync(path.join(dir, `id_${side}.png`), encodePNG(W, H, r.id));
    fs.writeFileSync(path.join(dir, `lines_${side}.png`), encodePNG(W, H, r.lines));
    fs.writeFileSync(path.join(dir, `shade_${side}.png`), encodePNG(W, H, r.shade));
    if (side === 'L') {
      const comp = new Uint8ClampedArray(W * H * 4); // thumbnail: shaded view with the lines on top
      for (let i = 0; i < W * H; i++) { const q = i * 4, a = r.lines[q + 3] / 255; for (let k = 0; k < 3; k++) comp[q + k] = r.shade[q + k] * (1 - a) + r.lines[q + k] * a; comp[q + 3] = r.shade[q + 3]; }
      const th = downscale(W, H, comp, 640); fs.writeFileSync(path.join(dir, 'thumb.png'), encodePNG(th.w, th.h, th.rgba));
    }
  }
  // model for the 3D preview: indexed when position and normal indices agree, otherwise unrolled
  let pos = m.P, nor, idx;
  const same = m.tri.every((v, k) => v === m.triN[k]);
  if (same && m.N.length === m.P.length) { nor = m.N; idx = m.tri; }
  else { const n = m.tri.length; pos = new Float32Array(n * 3); nor = new Float32Array(n * 3); idx = new Uint32Array(n);
    for (let k = 0; k < n; k++) { for (let c = 0; c < 3; c++) { pos[k * 3 + c] = m.P[m.tri[k] * 3 + c]; nor[k * 3 + c] = m.N[m.triN[k] * 3 + c]; } idx[k] = k; } }
  const nq = new Int8Array(nor.length); for (let k = 0; k < nor.length; k++) nq[k] = Math.max(-127, Math.min(127, Math.round(nor[k] * 127)));
  /* the scope's lenses: glass, not paint (lens.mjs) */
  let mdl = { P: new Float32Array(pos), N: nq, T: new Uint32Array(idx) }, glass = null; if (SCOPED.test(id)) { const r = findLenses(mdl, id); if (r) { mdl = r; glass = r.glass; } else console.warn(id, 'no lens found in its scope'); }
  fs.writeFileSync(path.join(dir, 'model.bin.gz'), packModel(mdl));
  // OBJs from tools/roblox-viewmodels.mjs carry their own name / category / set in a first-line comment
  let im = null; { const head = fs.readFileSync(path.join(SRC, f), 'utf8').slice(0, 600).split('\n')[0]; const mm = /^# iris-meta (\{.*\})/.exec(head); if (mm) im = JSON.parse(mm[1]); }
  const [name, cat] = im ? [im.name, im.category] : (NAMES[key] || [id, 'Diğer']);
  const meta = { id, file: f, name, category: cat, ...(im ? { set: im.set, setName: im.setName } : {}), W, H, z: win.z, y: win.y, parts: pr.count, ...(glass ? { glass } : {}), convention: 'x: z from z[0] (muzzle, left on L) to z[1]; y: y from y[1] (top) to y[0]; L = seen from +X, R = seen from -X (muzzle right)' };
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
  index.push({ id, name, category: cat, ...(im ? { set: im.set, setName: im.setName } : {}), W, H });
  console.log(id.padEnd(16), `${W}x${H}`, 'parts', pr.count, ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
// merge into the existing list (guns and knives come from different folders)
if (!ONLY) { let all = []; try { all = JSON.parse(fs.readFileSync(path.join(OUT, 'index.json'), 'utf8')); } catch { }
  for (const e of index) { const k = all.findIndex(a => a.id === e.id); if (k >= 0) all[k] = e; else all.push(e); }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(all, null, 2)); }
