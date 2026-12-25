// Template check: validates every weapon template under assets/guns/ and assets/guns/index.json so that a broken
// template can never ship. Read-only: it never writes anything into assets/.
//   node tools/check-assets.mjs              all templates, problems plus info lines, then a summary
//   node tools/check-assets.mjs --quiet      problems only (error / warn) and the summary
//   node tools/check-assets.mjs --json       machine readable report on stdout
//   node tools/check-assets.mjs --only=ak47  one template (index.json entries of other ids are not checked)
//   node tools/check-assets.mjs --dir=X      check the guns folder X instead of assets/guns
// Exit code 1 when at least one error was found, else 0.
// Output: "TEMPLATE-ID  severity  message"; severity is error (must fix), warn (look at it) or info.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { SCOPED } from './lens.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const args = process.argv.slice(2);
const QUIET = args.includes('--quiet'), JSON_OUT = args.includes('--json');
const ONLY = (args.find(a => a.startsWith('--only=')) || '').slice(7) || null;
// --dir=FOLDER checks another guns folder (used to test the checker on a damaged copy)
const DIR = (args.find(a => a.startsWith('--dir=')) || '').slice(6) || null;
const GUNS = DIR ? path.resolve(DIR) : path.join(ROOT, 'assets', 'guns');
for (const a of args) if (!/^--(quiet|json|only=.+|dir=.+)$/.test(a)) { console.error(`check-assets: unknown option ${a} (use --quiet, --json, --only=ID, --dir=FOLDER)`); process.exit(2); }

const CATEGORIES = ['Tüfek', 'Keskin Nişancı', 'Tabanca', 'Hafif Makineli', 'Pompalı', 'Ağır Makineli', 'Bıçak', 'Diğer'];
const FILES = ['id_L.png', 'id_R.png', 'lines_L.png', 'lines_R.png', 'shade_L.png', 'shade_R.png', 'thumb.png', 'model.bin.gz'];
const FULL_PNGS = FILES.filter(f => f.endsWith('.png') && f !== 'thumb.png');
// set prefixes that live only on some machines (ignored by git): a missing folder is "set not installed", not an error
const LOCAL_SETS = ['cb_', 'cs13_'];
const MAX_W = 6144;

const problems = [], stats = { templates: 0, checked: 0, notInstalled: 0, notChecked: 0 };
const report = (id, sev, msg) => problems.push({ id, sev, msg });
const pct = (v) => (v * 100).toFixed(1) + '%';
const isPosInt = (v) => Number.isInteger(v) && v > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// ---------- PNG ----------
const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf, s, e) { let c = 0xffffffff; for (let i = s; i < e; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const CT_NAME = { 0: 'grey', 2: 'RGB', 3: 'palette', 4: 'grey+alpha', 6: 'RGBA' };

// Walks the chunk list (with CRCs) and returns the header; throws on a broken file.
function pngInfo(buf, withCrc) {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(SIG)) throw new Error('not a PNG (bad signature)');
  let o = 8, ihdr = null, idat = [], plte = null, trns = null, iend = false;
  while (o + 12 <= buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString('latin1', o + 4, o + 8), end = o + 12 + len;
    if (end > buf.length) throw new Error(`truncated in chunk ${type}`);
    if (withCrc && crc32(buf, o + 4, o + 8 + len) !== buf.readUInt32BE(o + 8 + len)) throw new Error(`CRC error in chunk ${type}`);
    const data = buf.subarray(o + 8, o + 8 + len);
    if (!ihdr && type !== 'IHDR') throw new Error('first chunk is not IHDR');
    if (type === 'IHDR') ihdr = { w: data.readUInt32BE(0), h: data.readUInt32BE(4), depth: data[8], ct: data[9], comp: data[10], filter: data[11], interlace: data[12] };
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IEND') { iend = true; break; }
    o = end;
  }
  if (!ihdr) throw new Error('no IHDR chunk');
  if (!iend) throw new Error('no IEND chunk (file truncated)');
  if (!idat.length) throw new Error('no image data (IDAT)');
  return { ...ihdr, idat, plte, trns };
}

// Minimal decoder: 8 bit grey / RGB / palette / grey+alpha / RGBA, non-interlaced, filters 0-4.
// Returns { unsupported: reason } for other variants, otherwise { w, h, rgba }.
function decodePNG(info) {
  const { w, h, depth, ct, interlace } = info;
  if (depth !== 8) return { unsupported: `bit depth ${depth}` };
  if (interlace) return { unsupported: 'interlaced' };
  if (!(ct in CHANNELS)) return { unsupported: `colour type ${ct}` };
  if (ct === 3 && !info.plte) throw new Error('palette image without PLTE');
  const ch = CHANNELS[ct], stride = w * ch;
  const raw = zlib.inflateSync(Buffer.concat(info.idat));
  if (raw.length < (stride + 1) * h) throw new Error(`image data too short (${raw.length} < ${(stride + 1) * h} bytes)`);
  const px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride, up = dst - stride;
    if (f > 4) throw new Error(`bad filter type ${f} in row ${y}`);
    if (f === 0) { raw.copy(px, dst, src, src + stride); continue; }
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0, b = y ? px[up + x] : 0, c = x >= ch && y ? px[up + x - ch] : 0;
      let p = raw[src + x];
      if (f === 1) p += a;
      else if (f === 2) p += b;
      else if (f === 3) p += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + x] = p;
    }
  }
  if (ct === 6) return { w, h, rgba: px };
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0, n = w * h; i < n; i++) {
    const q = i * 4;
    if (ct === 2) {
      rgba[q] = px[i * 3]; rgba[q + 1] = px[i * 3 + 1]; rgba[q + 2] = px[i * 3 + 2]; rgba[q + 3] = 255;
      if (info.trns && info.trns.length >= 6 && info.trns.readUInt16BE(0) === px[i * 3] && info.trns.readUInt16BE(2) === px[i * 3 + 1] && info.trns.readUInt16BE(4) === px[i * 3 + 2]) rgba[q + 3] = 0;
    } else if (ct === 3) {
      const k = px[i]; rgba[q] = info.plte[k * 3]; rgba[q + 1] = info.plte[k * 3 + 1]; rgba[q + 2] = info.plte[k * 3 + 2]; rgba[q + 3] = info.trns && k < info.trns.length ? info.trns[k] : 255;
    } else if (ct === 0) {
      rgba[q] = rgba[q + 1] = rgba[q + 2] = px[i]; rgba[q + 3] = info.trns && info.trns.length >= 2 && info.trns.readUInt16BE(0) === px[i] ? 0 : 255;
    } else {
      rgba[q] = rgba[q + 1] = rgba[q + 2] = px[i * 2]; rgba[q + 3] = px[i * 2 + 1];
    }
  }
  return { w, h, rgba };
}

// Opaque area, distinct opaque colours, semi-transparent pixels, opaque bounding box and the opaque mask.
const SEEN = new Uint8Array(1 << 24);
function maskStats(img, countColours) {
  const { w, h, rgba } = img, n = w * h, mask = new Uint8Array(n);
  let opaque = 0, semi = 0, colours = 0, x0 = w, x1 = -1, y0 = h, y1 = -1;
  const used = countColours ? [] : null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, q = i * 4, a = rgba[q + 3];
    if (a === 0) continue;
    if (a < 255) { semi++; continue; }
    opaque++; mask[i] = 1;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (countColours) { const k = (rgba[q] << 16) | (rgba[q + 1] << 8) | rgba[q + 2]; if (!SEEN[k]) { SEEN[k] = 1; used.push(k); colours++; } }
  }
  if (used) for (const k of used) SEEN[k] = 0;
  return { opaque, semi, colours, used, frac: opaque / n, bbox: x1 < 0 ? null : { x0, x1, y0, y1 }, mask };
}

// The part colours tools/make-templates.mjs gives part i (keep in step with palette() there).
function partColour(i) {
  const h = (i * 0.61803398875) % 1, s = [0.62, 0.45][i % 2], l = [0.62, 0.48, 0.72][Math.floor(i / 2) % 3];
  const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

// ---------- model.bin.gz ----------
function checkModel(id, file, meta, winOk) {
  let buf;
  try { buf = zlib.gunzipSync(fs.readFileSync(file)); } catch (e) { report(id, 'error', `model.bin.gz: gunzip failed (${e.message})`); return null; }
  if (buf.length < 12) { report(id, 'error', `model.bin.gz: only ${buf.length} bytes, no header`); return null; }
  const nv = buf.readUInt32LE(0), ni = buf.readUInt32LE(4), ver = buf.readUInt32LE(8);
  if (ver !== 1) report(id, 'error', `model.bin.gz: header field 3 is ${ver}, expected 1`);
  const pad = (4 - (nv * 3) % 4) % 4, expect = 12 + nv * 12 + nv * 3 + pad + ni * 4;
  if (expect !== buf.length) { report(id, 'error', `model.bin.gz: ${buf.length} bytes but the header (${nv} vertices, ${ni} indices) needs ${expect}`); return null; }
  if (nv < 3 || ni < 3) { report(id, 'error', `model.bin.gz: empty model (${nv} vertices, ${ni} indices)`); return null; }
  if (ni % 3) report(id, 'error', `model.bin.gz: index count ${ni} is not a multiple of 3`);
  const tris = Math.floor(ni / 3);
  if (nv > 3e6 || tris > 3e6) report(id, 'warn', `model.bin.gz: very heavy model (${nv} vertices, ${tris} triangles): the 3D preview will be slow on weak PCs`);
  // a scope's lenses (tools/lens.mjs): ranges of triangles that are glass, not paint
  if (meta.glass !== undefined && !(Array.isArray(meta.glass) && meta.glass.length && meta.glass.every(g => Array.isArray(g) && g.length === 2 && g.every(Number.isInteger) && g[0] >= 0 && g[1] > 0 && g[0] + g[1] <= tris))) report(id, 'error', 'meta.json: glass does not fit the model');
  if (meta.glass === undefined && SCOPED.test(id)) report(id, 'error', 'meta.json: no glass (run node tools/lens.mjs ' + id + ')');
  if (tris < 12) report(id, 'warn', `model.bin.gz: only ${tris} triangles`);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
  const P = new Float32Array(ab, 12, nv * 3), N = new Int8Array(ab, 12 + nv * 12, nv * 3), I = new Uint32Array(ab, 12 + nv * 12 + nv * 3 + pad, ni);
  let badPos = 0, zeroN = 0;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv; i++) {
    const a = P[i * 3], b = P[i * 3 + 1], c = P[i * 3 + 2];
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) { badPos++; continue; }
    if (a < mn[0]) mn[0] = a; if (a > mx[0]) mx[0] = a; if (b < mn[1]) mn[1] = b; if (b > mx[1]) mx[1] = b; if (c < mn[2]) mn[2] = c; if (c > mx[2]) mx[2] = c;
    if (!N[i * 3] && !N[i * 3 + 1] && !N[i * 3 + 2]) zeroN++;
  }
  if (badPos) report(id, 'error', `model.bin.gz: ${badPos} vertices with NaN / infinite positions`);
  let badIdx = 0, maxIdx = 0, degenerate = 0;
  for (let k = 0; k < ni; k++) { const v = I[k]; if (v >= nv) badIdx++; if (v > maxIdx) maxIdx = v; }
  for (let t = 0; t + 2 < ni; t += 3) if (I[t] === I[t + 1] || I[t + 1] === I[t + 2] || I[t] === I[t + 2]) degenerate++;
  if (badIdx) report(id, 'error', `model.bin.gz: ${badIdx} indices point past the ${nv} vertices (largest ${maxIdx})`);
  if (zeroN > nv * 0.01) report(id, 'warn', `model.bin.gz: ${pct(zeroN / nv)} of the vertex normals are zero (black patches in the 3D preview)`);
  if (degenerate > tris * 0.05) report(id, 'warn', `model.bin.gz: ${pct(degenerate / tris)} of the triangles are degenerate`);
  if (mn[0] > mx[0]) return null;
  const ext = mn.map((v, k) => mx[k] - v);
  if (Math.min(ext[1], ext[2]) <= 0) { report(id, 'error', `model.bin.gz: flat model (extent ${ext.map(v => v.toFixed(2)).join(' / ')})`); return null; }
  // the longest axis should be Z (muzzle direction); a model that is longest along Y or X was posed along the wrong axis
  if (ext[1] > ext[2] * 1.6 || ext[0] > ext[2] * 1.6) report(id, 'warn', `model.bin.gz: extent X/Y/Z ${ext.map(v => v.toFixed(1)).join(' / ')}: not longest along Z (the muzzle axis), the model may be posed along the wrong axis`);
  if (!winOk) return { mn, mx };
  // the model must lie inside the texture window; coverage = how much of the window it fills
  const zw = meta.z[0] - meta.z[1], yw = meta.y[1] - meta.y[0];
  const outZ = Math.max(0, mx[2] - meta.z[0], meta.z[1] - mn[2]) / zw, outY = Math.max(0, mx[1] - meta.y[1], meta.y[0] - mn[1]) / yw;
  const covZ = (Math.min(mx[2], meta.z[0]) - Math.max(mn[2], meta.z[1])) / zw, covY = (Math.min(mx[1], meta.y[1]) - Math.max(mn[1], meta.y[0])) / yw;
  const where = `model z ${mn[2].toFixed(2)}..${mx[2].toFixed(2)}, y ${mn[1].toFixed(2)}..${mx[1].toFixed(2)}; window z ${meta.z[1]}..${meta.z[0]}, y ${meta.y[0]}..${meta.y[1]}`;
  // tolerance: 0.5 % of the window (rounding of the window values)
  if (outZ > 0.005 || outY > 0.005) {
    const sev = outZ > 0.03 || outY > 0.03 ? 'error' : 'warn';
    report(id, sev, `model pokes outside the texture window by ${pct(outZ)} of its length / ${pct(outY)} of its height: those parts get no paint in the 3D preview (${where})`);
  }
  if (covZ < 0.85 || covY < 0.75) report(id, covZ < 0.6 || covY < 0.5 ? 'error' : 'warn', `model fills only ${pct(Math.max(0, covZ))} of the window length and ${pct(Math.max(0, covY))} of its height: texture resolution is wasted (${where})`);
  report(id, 'info', `model ${nv} vertices, ${tris} triangles, fills ${pct(Math.max(0, covZ))} x ${pct(Math.max(0, covY))} of the window`);
  return { mn, mx, covZ, covY };
}

// ---------- one template ----------
function checkTemplate(id, entry) {
  const dir = path.join(GUNS, id); stats.templates++;
  let meta;
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); }
  catch (e) { report(id, 'error', fs.existsSync(path.join(dir, 'meta.json')) ? `meta.json does not parse (${e.message})` : 'meta.json missing'); return null; }
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) { report(id, 'error', 'meta.json is not an object'); return null; }

  // 1. meta.json
  if (meta.id !== id) report(id, 'error', `meta.id is ${JSON.stringify(meta.id)}, must equal the folder name`);
  if (typeof meta.name !== 'string' || !meta.name.trim()) report(id, 'error', 'meta.name missing or empty');
  if (!CATEGORIES.includes(meta.category)) report(id, 'error', `meta.category ${JSON.stringify(meta.category)} is not one of: ${CATEGORIES.join(', ')}`);
  let sizeOk = true;
  for (const k of ['W', 'H']) {
    const v = meta[k];
    if (!isPosInt(v)) { report(id, 'error', `meta.${k} ${JSON.stringify(v)} is not a positive integer`); sizeOk = false; }
    else if (v % 2) report(id, 'error', `meta.${k} ${v} is odd: light mode (half resolution) needs even sizes`);
  }
  if (isPosInt(meta.W) && meta.W > MAX_W) report(id, 'error', `meta.W ${meta.W} is above ${MAX_W}`);
  const two = (v) => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]);
  let winOk = true;
  if (!two(meta.z)) { report(id, 'error', `meta.z ${JSON.stringify(meta.z)} must be two finite numbers`); winOk = false; }
  else if (!(meta.z[0] > meta.z[1])) { report(id, 'error', `meta.z [${meta.z}]: z[0] (muzzle) must be above z[1]`); winOk = false; }
  if (!two(meta.y)) { report(id, 'error', `meta.y ${JSON.stringify(meta.y)} must be two finite numbers`); winOk = false; }
  else if (!(meta.y[1] > meta.y[0])) { report(id, 'error', `meta.y [${meta.y}]: y[1] (top) must be above y[0]`); winOk = false; }
  if (!isPosInt(meta.parts)) report(id, 'error', `meta.parts ${JSON.stringify(meta.parts)} is not a positive integer`);
  if ((meta.set === undefined) !== (meta.setName === undefined)) report(id, 'warn', 'meta has only one of set / setName');

  // 4. proportions
  if (sizeOk && winOk) {
    const img = meta.W / meta.H, win = (meta.z[0] - meta.z[1]) / (meta.y[1] - meta.y[0]);
    if (Math.abs(img / win - 1) > 0.02) report(id, 'error', `W/H ${img.toFixed(3)} differs from the window z/y ratio ${win.toFixed(3)} by ${pct(Math.abs(img / win - 1))}: the template is stretched`);
    if (meta.H > meta.W * 1.6) report(id, 'error', `H ${meta.H} is more than 1.6 x W ${meta.W}: the model was probably posed along the wrong axis`);
    if (img > 14) report(id, 'error', `W/H is ${img.toFixed(1)} (above 14): the model was probably posed along the wrong axis`);
  }

  // 2. files
  const missing = FILES.filter(f => !fs.existsSync(path.join(dir, f)));
  for (const f of missing) report(id, 'error', `${f} missing`);

  // 3. PNG headers and chunk structure
  const infos = {};
  for (const f of FILES.filter(f => f.endsWith('.png') && !missing.includes(f))) {
    let info;
    try { info = pngInfo(fs.readFileSync(path.join(dir, f)), true); } catch (e) { report(id, 'error', `${f}: ${e.message}`); continue; }
    infos[f] = info;
    if (f === 'thumb.png') {
      if (sizeOk && Math.abs((info.w / info.h) / (meta.W / meta.H) - 1) > 0.05) report(id, 'warn', `thumb.png is ${info.w}x${info.h}, not the shape of the ${meta.W}x${meta.H} template`);
      continue;
    }
    if (sizeOk && (info.w !== meta.W || info.h !== meta.H)) report(id, 'error', `${f} is ${info.w}x${info.h}, meta says ${meta.W}x${meta.H}`);
    if (/^(id|lines)_/.test(f) && (info.ct === 0 || info.ct === 2) && !info.trns) report(id, 'error', `${f} has no alpha channel (${CT_NAME[info.ct]}): it must be transparent outside the weapon`);
  }

  // 5. model
  let model = null;
  if (!missing.includes('model.bin.gz')) model = checkModel(id, path.join(dir, 'model.bin.gz'), meta, winOk);

  // 6. part map (id_L decoded fully) and 8. left / right consistency (id_R decoded for its mask)
  const dec = {};
  for (const side of ['L', 'R']) {
    const f = `id_${side}.png`, info = infos[f]; if (!info) continue;
    try {
      const img = decodePNG(info);
      if (img.unsupported) { report(id, 'info', `${f}: not checked (PNG variant not supported: ${img.unsupported})`); stats.notChecked++; continue; }
      dec[side] = maskStats(img, side === 'L');
      dec[side].w = img.w; dec[side].h = img.h;
    } catch (e) { report(id, 'error', `${f}: cannot be decoded (${e.message})`); }
  }
  const L = dec.L, R = dec.R;
  if (L) {
    if (L.colours < 1) report(id, 'error', 'id_L.png has no opaque pixels: the part map is empty');
    else if (isPosInt(meta.parts)) {
      // parts hidden behind others in the side view have no colour, so fewer colours than parts is normal;
      // more colours than parts means anti-aliasing or a foreign image (part picking breaks)
      if (L.colours > meta.parts * 1.1 + 2) report(id, 'warn', `id_L.png has ${L.colours} distinct colours but meta.parts is ${meta.parts}: the part map is not flat (anti-aliased?) or parts is wrong`);
      else if (L.colours < Math.min(meta.parts, 4) || (meta.parts >= 10 && L.colours < meta.parts * 0.2)) report(id, 'warn', `id_L.png shows only ${L.colours} of ${meta.parts} parts`);
      // every colour should be one of the generator's part colours 0..parts-1; others mean a hand-edited map or a wrong parts count
      const known = new Map(); for (let i = 0; i < meta.parts; i++) known.set(partColour(i), i);
      const foreign = L.used.filter(k => !known.has(k));
      if (foreign.length) report(id, 'warn', `id_L.png has ${foreign.length} colour(s) that are not part colours 0..${meta.parts - 1} of make-templates (e.g. #${foreign[0].toString(16).padStart(6, '0')}): hand-edited part map or wrong meta.parts`);
      report(id, 'info', `id_L.png ${L.colours} part colours of ${meta.parts} parts, opaque ${pct(L.frac)}`);
    }
    if (L.frac < 0.03 || L.frac > 0.85) report(id, 'error', `id_L.png opaque area is ${pct(L.frac)} of the image (expected 3-85%)`);
    if (L.semi > L.opaque * 0.02) report(id, 'warn', `id_L.png has ${L.semi} semi-transparent pixels (${pct(L.semi / Math.max(1, L.opaque))} of the part area): part picking expects hard edges`);
    // the opaque area should touch the margins the window leaves (the model fills the window)
    if (model && model.covZ !== undefined && L.bbox && sizeOk) {
      const sx = (L.bbox.x1 - L.bbox.x0 + 1) / L.w, sy = (L.bbox.y1 - L.bbox.y0 + 1) / L.h;
      if (Math.abs(sx - Math.min(1, model.covZ)) > 0.03 || Math.abs(sy - Math.min(1, model.covY)) > 0.04) report(id, 'warn', `id_L.png artwork spans ${pct(sx)} x ${pct(sy)} of the image but the model fills ${pct(model.covZ)} x ${pct(model.covY)} of the window: images and model.bin.gz may come from different builds`);
    }
  }
  if (infos['id_L.png'] && infos['id_R.png'] && (infos['id_L.png'].w !== infos['id_R.png'].w || infos['id_L.png'].h !== infos['id_R.png'].h)) report(id, 'error', `id_L.png ${infos['id_L.png'].w}x${infos['id_L.png'].h} and id_R.png ${infos['id_R.png'].w}x${infos['id_R.png'].h} differ in size`);
  if (L && R && L.w === R.w && L.h === R.h) {
    const d = Math.abs(L.opaque - R.opaque) / Math.max(1, L.opaque, R.opaque);
    if (d > 0.15) report(id, 'error', `id_L.png and id_R.png opaque areas differ by ${pct(d)} (${pct(L.frac)} vs ${pct(R.frac)})`);
    // R is the same orthographic silhouette seen from the other side, so it must be L mirrored left-right
    // (make-templates output matches pixel for pixel; 1 % leaves room for templates made by other tools)
    let diff = 0;
    for (let y = 0; y < L.h; y++) { const r = y * L.w; for (let x = 0; x < L.w; x++) if (L.mask[r + x] !== R.mask[r + L.w - 1 - x]) diff++; }
    const md = diff / Math.max(1, L.opaque);
    if (md > 0.01) report(id, 'warn', `id_R.png is not the mirror image of id_L.png (${pct(md)} of the silhouette differs): was R rendered from -X?`);
    report(id, 'info', `id_R.png opaque ${pct(R.frac)} (L/R area difference ${pct(d)}, mirror mismatch ${pct(md)})`);
  }
  for (const s of ['lines_L.png', 'lines_R.png', 'shade_L.png', 'shade_R.png']) if (infos[s] && infos[s].interlace) report(id, 'info', `${s} is interlaced`);
  stats.checked++;
  return meta;
}

// ---------- index.json and the folders ----------
let index = null;
try { index = JSON.parse(fs.readFileSync(path.join(GUNS, 'index.json'), 'utf8')); } catch (e) { report('index.json', 'error', `cannot read index.json (${e.message})`); }
if (index && !Array.isArray(index)) { report('index.json', 'error', 'index.json is not an array'); index = null; }
const folders = fs.readdirSync(GUNS, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
const entries = new Map();
if (index) {
  index.forEach((e, k) => {
    if (!e || typeof e.id !== 'string' || !e.id) { report('index.json', 'error', `entry ${k} has no id`); return; }
    if (entries.has(e.id)) { if (!ONLY || ONLY === e.id) report(e.id, 'error', `index.json lists this id twice (entries ${entries.get(e.id).k} and ${k})`); }
    else entries.set(e.id, { ...e, k });
  });
}
if (ONLY && !folders.includes(ONLY) && !entries.has(ONLY)) { console.error(`check-assets: no template "${ONLY}"`); process.exit(2); }

const t0 = Date.now();
for (const id of folders) {
  if (ONLY && id !== ONLY) continue;
  const e = entries.get(id), meta = checkTemplate(id, e);
  if (!index) continue;
  // 7. index.json agrees with meta.json
  if (!e) { report(id, 'error', 'folder has no entry in index.json: the app will not list it'); continue; }
  if (!meta) continue;
  for (const k of ['name', 'category', 'W', 'H', 'set', 'setName']) if (e[k] !== meta[k]) report(id, 'error', `index.json ${k} ${JSON.stringify(e[k])} differs from meta.json ${JSON.stringify(meta[k])}`);
}
if (index) for (const [id] of entries) {
  if (ONLY && id !== ONLY) continue;
  if (folders.includes(id)) continue;
  if (LOCAL_SETS.some(p => id.startsWith(p))) { stats.notInstalled++; report(id, 'info', 'set not installed (folder not in git)'); }
  else report(id, 'error', 'listed in index.json but the folder is missing: the app will fail to open it');
}

// ---------- output ----------
const order = { error: 0, warn: 1, info: 2 };
const count = (s) => problems.filter(p => p.sev === s).length;
const summary = { templates: stats.templates, errors: count('error'), warnings: count('warn'), info: count('info'), setNotInstalled: stats.notInstalled, notChecked: stats.notChecked, seconds: +((Date.now() - t0) / 1000).toFixed(1) };
if (JSON_OUT) {
  console.log(JSON.stringify({ summary, problems: problems.filter(p => !QUIET || p.sev !== 'info') }, null, 2));
} else {
  const shown = problems.filter(p => !QUIET || p.sev !== 'info').sort((a, b) => a.id.localeCompare(b.id) || order[a.sev] - order[b.sev]);
  const wid = Math.max(12, ...shown.map(p => p.id.length));
  for (const p of shown) console.log(`${p.id.padEnd(wid)}  ${p.sev.padEnd(5)}  ${p.msg}`);
  console.log(`check-assets: ${summary.templates} templates, ${summary.errors} error(s), ${summary.warnings} warning(s), ${summary.info} info` + (summary.setNotInstalled ? `, ${summary.setNotInstalled} set not installed` : '') + (summary.notChecked ? `, ${summary.notChecked} not checked` : '') + ` (${summary.seconds}s)`);
}
process.exit(summary.errors ? 1 : 0);
