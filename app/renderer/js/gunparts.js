// Weapon parts from a template's part map: measuring them, naming them, and cutting a one-piece body by its shape. No DOM and no app state.
// Parts come from the template id map (one colour per physical mesh piece). Names are guessed from where a piece
// sits on the gun; pieces that are too small are merged into one "Küçük parçalar" layer.
// Boxes and pixel counts come from the template (t.pbb, t.bbox). The names also need each part's centre of mass, which the template does not keep:
// one pass over the part map inside the silhouette's box, a run of equal indices at a time, adds the coordinate sums (exact integers, as before)
// and the order in which parts first appear in row order (the old colour Map's order, so parts of equal size keep their old order).
// c is the part's old colour word (t.pal[k]), k its index in t.part.
export function partStats(d, side) {
  const t = d.tpl[side], P = t.part, W = d.W, H = d.H, bb = t.bbox, np = t.pal.length, sx = new Float64Array(np), sy = new Float64Array(np), seen = new Uint8Array(np), order = [];
  if (bb && P.length) for (let y = bb.y, ye = bb.y + bb.h; y < ye; y++) { const row = y * W, xe = bb.x + bb.w; let x = bb.x;
    while (x < xe) { const k = P[row + x]; let j = x + 1; while (j < xe && P[row + j] === k) j++;
      if (k) { if (!seen[k]) { seen[k] = 1; order.push(k); } const len = j - x; sx[k] += len * (x + j - 1) / 2; sy[k] += len * y; }
      x = j; } }
  let total = 0; const parts = order.map(k => { const b = t.pbb[k]; total += b.n; return { c: t.pal[k], k, n: b.n, x0: b.x, x1: b.x + b.w - 1, y0: b.y, y1: b.y + b.h - 1, sx: sx[k], sy: sy[k] }; });
  return { parts: parts.sort((a, b) => b.n - a.n), total, g: bb ? { x0: bb.x, x1: bb.x + bb.w - 1, y0: bb.y, y1: bb.y + bb.h - 1 } : { x0: W, x1: 0, y0: H, y1: 0 } };
}
export function nameParts(st, side, keep, cat = '') {
  const g = st.g, gw = g.x1 - g.x0 + 1, gh = g.y1 - g.y0 + 1, used = {}, out = [], pistol = cat === 'Tabanca', sniper = cat === 'Keskin Nişancı', knife = cat === 'Bıçak';
  const big = st.parts.slice(0, keep);
  big.forEach((p, k) => {
    let cx = (p.sx / p.n - g.x0) / gw; if (side === 'R') cx = 1 - cx; const cy = (p.sy / p.n - g.y0) / gh, w = (p.x1 - p.x0 + 1) / gw, hh = (p.y1 - p.y0 + 1) / gh, asp = (p.x1 - p.x0 + 1) / (p.y1 - p.y0 + 1);
    const top = (p.y0 - g.y0) / gh, bottom = (p.y1 - g.y0) / gh; let n;
    if (knife) {  // tip on the left of the L page: blade towards the tip, handle behind
      if (asp < 0.6 && w < 0.12 && hh > 0.35) n = 'Siper'; else if (w < 0.08 && hh < 0.3) n = 'Vida / pim'; else if (cx < (k === 0 ? 0.55 : 0.5)) n = 'Ağız'; else n = 'Sap';
    } else if (k === 0) n = pistol && cy < 0.42 ? 'Sürgü (kızak)' : 'Gövde';
    else if (pistol) {
      if (cy < 0.42 && w > 0.45) n = 'Sürgü (kızak)'; else if (cy > 0.45 && hh > 0.3 && bottom > 0.85 && w < 0.35) n = 'Şarjör'; else if (cy > 0.45 && hh > 0.28) n = 'Kabza';
      else if (asp > 3 && cx < 0.4) n = 'Namlu'; else if (top < 0.15 && w < 0.15) n = 'Nişangah'; else if (cy > 0.4 && cx > 0.3 && cx < 0.7 && hh < 0.3) n = 'Tetik grubu'; else n = 'Parça';
    } else {
      if (sniper && cy < 0.35 && asp > 2.2 && w > 0.18) n = 'Dürbün';
      else if (cx < 0.42 && asp > 4.5 && cy < 0.6) n = 'Namlu';
      else if (sniper && cy > 0.45 && cx < 0.5 && asp > 2.5) n = 'Çatal ayak';
      else if (cx > 0.68 && w > 0.12) n = 'Dipçik';
      else if (cy > 0.5 && hh > 0.22 && cx > 0.25 && cx < 0.62 && asp < 1.5) n = 'Şarjör';
      else if (cy > 0.5 && hh > 0.18 && cx >= 0.5 && cx < 0.88 && asp < 1.5) n = 'Kabza';
      else if (cx < 0.6 && asp > 2 && cy > 0.2 && cy < 0.8) n = 'El kundağı';
      else if (top < 0.25 && w < 0.2) n = 'Nişangah';
      else if (top < 0.25) n = 'Üst parça';
      else n = 'Parça';
    }
    used[n] = (used[n] || 0) + 1; out.push({ ...p, name: n });
  });
  const seen = {}; for (const p of out) if (used[p.name] > 1) { seen[p.name] = (seen[p.name] || 0) + 1; p.name = `${p.name} ${seen[p.name]}`; }
  return out;
}
// where the stock starts on guns whose stock is one mesh with the body (fraction of the gun length from the muzzle)
export const STOCK_CUT = { awp: 83, ak47: 73, ssg08: 74, scar20: 76, g3sg1: 77, galilar: 72, m4a4: 75, m4a1_silencer: 78, famas: 70, aug: 72, sg556: 74, nova: 70, xm1014: 72, mag7: 75, sawedoff: 70, mp5sd: 76, ump45: 74, bizon: 74, mp7: 70, mp9: 74, p90: 72, mac10: 80, m249: 76, negev: 74 };
// The largest piece is often the whole gun in one mesh (receiver, barrel, grip and stock together), so it is cut further by its shape on
// the page: the barrel (thin columns from the muzzle), the stock (behind a cut line), the grip and other pieces hanging below the band
// of long rows, pieces above it, the handguard (in front of the magazine, or where the band gets lower) and on pistols the slide.
// t: the side's template (part, pbb, bbox); kb: the piece's index; o: { cat, stock, front (fractions, 0 = no cut, null = find), others }
// others: the other big pieces [{ cx, cy, x0, x1, y0, y1 }] in page pixels. Returns lab (one byte per pixel of the piece's box,
// 0 = not the piece, i = segs[i - 1]), the box and the cuts as fractions of the gun length from the muzzle.
export function segmentBody(t, W, side, kb, o = {}) {
  const P = t.part, B = t.pbb[kb], g = t.bbox, gw = g.w, bx = B.x, by = B.y, bw = B.w, bh = B.h, cat = o.cat || '';
  const pistol = cat === 'Tabanca', knife = cat === 'Bıçak';
  const tOf = (x) => { const u = (x - g.x) / gw; return side === 'R' ? 1 - u : u; }, tc = (x) => tOf(bx + x);  // 0 at the muzzle, 1 at the butt
  const lab = new Uint8Array(bw * bh), segs = [], add = (name) => { segs.push({ name }); return segs.length; };
  const S_MAIN = add(knife ? 'Ağız' : 'Gövde');
  for (let y = 0; y < bh; y++) { const row = (by + y) * W + bx; for (let x = 0; x < bw; x++) if (P[row + x] === kb) lab[y * bw + x] = S_MAIN; }
  const out = { barrel: 0, front: 0, stock: 0 }, res = () => ({ lab, x0: bx, y0: by, w: bw, h: bh, segs, cuts: out });
  if (knife) return res();
  const med = (a) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s[s.length >> 1]; };
  const smooth = (v) => { const r = new Float64Array(bw), hw = Math.max(1, Math.round(gw * 0.006)); for (let x = 0; x < bw; x++) { const a = []; for (let k = Math.max(0, x - hw); k <= Math.min(bw - 1, x + hw); k++) a.push(v[k]); r[x] = med(a); } return r; };
  const top = new Int32Array(bw).fill(-1), bot = new Int32Array(bw).fill(-1), cnt = new Float64Array(bw), ext = new Float64Array(bw);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (lab[y * bw + x]) { if (top[x] < 0) top[x] = y; bot[x] = y; cnt[x]++; }
  for (let x = 0; x < bw; x++) ext[x] = top[x] < 0 ? 0 : bot[x] - top[x] + 1;
  const sm = smooth(cnt), sext = smooth(ext), cols = [...Array(bw).keys()].filter(x => cnt[x] > 0), medC = med(cols.map(x => cnt[x]));
  const order = side === 'R' ? [...Array(bw).keys()].reverse() : [...Array(bw).keys()];  // columns from the muzzle
  if (!pistol) {
    // barrel: thin columns from the muzzle end (short thick spikes such as a front sight are skipped)
    let i = 0; while (i < order.length && cnt[order[i]] === 0) i++; const start = i, spike = gw * 0.03; let lastThin = -1, thick = 0;
    for (; i < order.length; i++) { const x = order[i]; if (sm[x] <= medC * 0.36) { lastThin = i; thick = 0; } else if (++thick > spike) break; }
    if (lastThin >= 0) { const tb = tc(order[lastThin]); if (tb - tc(order[start]) >= 0.05) out.barrel = tb; }
    // stock: given, or the narrowest column behind 62 % of the gun
    if (o.stock != null) out.stock = o.stock; else { let best = -1, bv = Infinity; const recv = med(cols.filter(x => tc(x) > 0.35 && tc(x) < 0.6).map(x => sext[x]));
      for (const x of cols) { const tt = tc(x); if (tt < 0.62 || tt > 0.9) continue; if (sext[x] < bv) { bv = sext[x]; best = tt; } }
      out.stock = best > 0 && bv < recv * 0.85 ? best : 0.74; }
  }
  const inMid = (x) => { const tt = tc(x); return tt >= out.barrel && (!out.stock || tt < out.stock); };
  // band rows of the middle part: rows that run along most of it; below them hang the grip and friends
  const Lr = new Int32Array(bh); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (lab[y * bw + x] && inMid(x)) Lr[y]++;
  let maxL = 0; for (const v of Lr) if (v > maxL) maxL = v; let yT = -1, yB = -1; for (let y = 0; y < bh; y++) if (Lr[y] >= maxL * 0.4) { if (yT < 0) yT = y; yB = y; }
  if (yT < 0) { yT = 0; yB = bh - 1; }
  // connected pieces below the band and above it (middle part only)
  const comp = new Int32Array(bw * bh).fill(-1), comps = [];
  const isHang = (x, y) => y > yB && inMid(x) && lab[y * bw + x] === S_MAIN, isUp = (x, y) => y < yT && inMid(x) && lab[y * bw + x] === S_MAIN;
  for (const [test, kind] of [[isHang, 'down'], [isUp, 'up']]) for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = y * bw + x; if (comp[i] >= 0 || !test(x, y)) continue;
    const id = comps.length, st = [i]; comp[i] = id; let n = 0, sx = 0, x0 = x, x1 = x, y1 = y;
    while (st.length) { const j = st.pop(), jx = j % bw, jy = (j - jx) / bw; n++; sx += jx; if (jx < x0) x0 = jx; if (jx > x1) x1 = jx; if (jy > y1) y1 = jy;
      if (jx > 0 && comp[j - 1] < 0 && test(jx - 1, jy)) { comp[j - 1] = id; st.push(j - 1); } if (jx < bw - 1 && comp[j + 1] < 0 && test(jx + 1, jy)) { comp[j + 1] = id; st.push(j + 1); }
      if (jy > 0 && comp[j - bw] < 0 && test(jx, jy - 1)) { comp[j - bw] = id; st.push(j - bw); } if (jy < bh - 1 && comp[j + bw] < 0 && test(jx, jy + 1)) { comp[j + bw] = id; st.push(j + bw); } }
    const a = tc(x0), b = tc(x1); comps.push({ id, kind, n, t: tc(sx / n), t0: Math.min(a, b), t1: Math.max(a, b), h: y1 - y + 1 }); }
  const area = B.n, hang = comps.filter(c => c.kind === 'down' && c.n >= area * 0.02).sort((a, b) => b.n - a.n);
  const gripC = hang.find(c => c.h >= bh * 0.22) || null, ups = comps.filter(c => c.kind === 'up' && c.n >= area * 0.03);
  // a grip cut by the stock line keeps its back part: grow it deep below the band a little past the line, unless that runs on into the stock
  if (gripC && out.stock) { const lim = out.stock + 0.16, deep = yB + bh * 0.1, st = [], added = [];
    for (let i = 0; i < comp.length; i++) if (comp[i] === gripC.id) st.push(i);
    while (st.length) { const j = st.pop(), jx = j % bw, jy = (j - jx) / bw;
      for (const q of [jx > 0 ? j - 1 : -1, jx < bw - 1 ? j + 1 : -1, jy > 0 ? j - bw : -1, jy < bh - 1 ? j + bw : -1]) { if (q < 0 || comp[q] >= 0 || lab[q] !== S_MAIN) continue; const qx = q % bw, qy = (q - qx) / bw, tt = tc(qx);
        if (qy > deep && tt >= out.stock && tt < lim) { comp[q] = gripC.id; added.push(q); st.push(q); } } }
    let far = 0; for (const q of added) far = Math.max(far, tc(q % bw));
    if (added.length > gripC.n * 2.5 || far >= lim - 0.015) for (const q of added) comp[q] = -1; else { gripC.n += added.length; if (far > gripC.t1) gripC.t1 = far; } }
  const segOf = new Map(); if (gripC) segOf.set(gripC.id, add('Kabza')); for (const c of hang) if (c !== gripC) segOf.set(c.id, add('Alt parça')); for (const c of ups) segOf.set(c.id, add('Üst parça'));
  for (let i = 0; i < lab.length; i++) if (comp[i] >= 0 && segOf.has(comp[i])) lab[i] = segOf.get(comp[i]);
  if (pistol) { // slide: the top rows that run the full length, down to where the rows get clearly shorter (unless the slide is a piece of its own)
    if ((o.others || []).some(p => p.cy - by < yT + (yB - yT) * 0.35 && p.x1 - p.x0 >= gw * 0.5)) return res();
    const rows = []; for (let y = yT; y <= yB; y++) rows.push(Lr[y]); const ref = med(rows.slice(0, Math.max(1, rows.length >> 2)));
    let cut = -1; for (let y = yT + Math.round((yB - yT) * 0.25); y <= yB; y++) if (Lr[y] < ref * 0.78) { cut = y; break; }
    if (cut > 0 && cut - yT >= (yB - yT) * 0.2) { const sl = add('Sürgü (kızak)'); for (let y = 0; y < cut; y++) for (let x = 0; x < bw; x++) if (lab[y * bw + x] === S_MAIN) lab[y * bw + x] = sl; }
    return res();
  }
  // front of the receiver: the hanging thing just in front of the grip (usually the magazine) …
  let grip = gripC ? { t0: gripC.t0, t1: gripC.t1, t: gripC.t } : null;
  const things = hang.filter(c => c !== gripC).map(c => ({ t0: c.t0, t1: c.t1, t: c.t }));
  for (const p of o.others || []) { const a = tOf(p.x0), b = tOf(p.x1), q = { t0: Math.min(a, b), t1: Math.max(a, b), t: tOf(p.cx), tall: p.y1 - p.y0 >= bh * 0.22 };
    if (p.cy - by > yB && q.t > out.barrel && q.t < (out.stock || 1)) things.push(q); }
  if (!grip) { let r = null; for (const q of things) if (q.tall && (!r || q.t > r.t)) r = q; grip = r; }
  if (o.front != null) out.front = o.front; else {
    let best = null; if (grip) for (const q of things) if (q !== grip && q.t < grip.t - 0.06 && (!best || q.t > best.t)) best = q;
    if (best && best.t0 - out.barrel >= 0.07) out.front = best.t0;
    else { // … or where the band gets clearly lower in front of the grip …
      const bc = new Float64Array(bw); for (let y = yT; y <= yB; y++) for (let x = 0; x < bw; x++) if (lab[y * bw + x]) bc[x]++;
      const sb = smooth(bc), tg = grip ? grip.t0 : out.barrel + ((out.stock || 1) - out.barrel) * 0.6, ref = med(cols.filter(x => tc(x) > tg - 0.06 && tc(x) <= tg).map(x => sb[x]));
      const fwd = order.filter(x => tc(x) < tg && tc(x) > out.barrel).reverse(); let run = 0; const need = gw * 0.02;
      for (const x of fwd) { if (sb[x] < ref * 0.72) { if (++run >= need) { const f = tc(x) + run / gw; if (f - out.barrel >= 0.07 && tg - f >= 0.08) out.front = f; break; } } else run = 0; }
      // … or, when the body would still be long, a tenth of the gun in front of the grip
      if (!out.front && grip && (out.stock || 1) - out.barrel > 0.42 && grip.t0 - 0.1 - out.barrel >= 0.07) out.front = grip.t0 - 0.1; }
  }
  const S_BAR = out.barrel ? add('Namlu') : 0, S_FR = out.front ? add('El kundağı') : 0, S_ST = out.stock ? add('Dipçik') : 0;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = y * bw + x, l = lab[i]; if (!l) continue; const tt = tc(x);
    if (S_BAR && tt < out.barrel) lab[i] = S_BAR; else if (l === S_MAIN) { if (S_ST && tt >= out.stock) lab[i] = S_ST; else if (S_FR && tt < out.front) lab[i] = S_FR; } }
  return res();
}
