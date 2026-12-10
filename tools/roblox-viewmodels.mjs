// Converts Roblox viewmodel OBJs (studs, Y up, muzzle towards -Z, one object per part) into template OBJs for
// tools/make-templates.mjs: turned 180 deg about Y (muzzle to +Z, like the CS2 OBJs) and scaled x10 so a rifle is
// about as long as Valve's (sizes in the template follow from that).
//   node tools/roblox-viewmodels.mjs "<extracted folder>" "<out folder>" [set id] [set name]
// Each output starts with "# iris-meta {...}" (name, category, set) which make-templates reads.
import fs from 'node:fs'; import path from 'node:path';
const [SRC, OUT, SET = 'cb', SETNAME = 'CB Models 2026'] = process.argv.slice(2);
if (!SRC || !OUT) { console.log('usage: node tools/roblox-viewmodels.mjs <src> <out> [set] [set name]'); process.exit(1); }
const SCALE = 10;
const NAMES = { AK47: 'AK-47', AUG: 'AUG', AWP: 'AWP', Famas: 'FAMAS', G3SG1: 'G3SG1', Galil: 'Galil AR', M4A1: 'M4A1-S', M4A4: 'M4A4', Scout: 'SSG 08', SG: 'SG 553', SCAR: 'SCAR-20',
  CZ: 'CZ75-Auto', DesertEagle: 'Desert Eagle', DualBerettas: 'Dual Berettas', FiveSeven: 'Five-SeveN', Glock: 'Glock-18', P2000: 'P2000', P250: 'P250', R8: 'R8 Revolver', Tec9: 'Tec-9', USP: 'USP-S',
  M249: 'M249', MAG7: 'MAG-7', Negev: 'Negev', Nova: 'Nova', SawedOff: 'Sawed-Off', XM: 'XM1014',
  MAC10: 'MAC-10', MP7: 'MP7', 'MP7-SD': 'MP7-SD', MP9: 'MP9', P90: 'P90', Bizon: 'PP-Bizon', UMP: 'UMP-45', M9: 'M9 Bayonet', Knife: 'M9 Bayonet' };
const SNIPERS = new Set(['AWP', 'Scout', 'G3SG1', 'SCAR']), SHOTGUNS = new Set(['MAG7', 'Nova', 'SawedOff', 'XM']);
function category(dir, base) {
  if (/[\\/]Knives[\\/]/i.test(dir)) return 'Bıçak'; if (/[\\/]Pistols[\\/]/i.test(dir)) return 'Tabanca'; if (/[\\/]SMGs[\\/]/i.test(dir)) return 'Hafif Makineli';
  if (/[\\/]Heavy[\\/]/i.test(dir)) return SHOTGUNS.has(base) ? 'Pompalı' : 'Ağır Makineli'; if (/[\\/]Rifles[\\/]/i.test(dir)) return SNIPERS.has(base) ? 'Keskin Nişancı' : 'Tüfek'; return null; }
// knives come in any pose: lay the blade along Z (rotation about X), tip to +Z, spine up. All steps are proper rotations.
function alignKnife(V, N, id) {
  const rot = (fn) => { for (const a of [V, N]) for (const p of a) { const q = fn(p); p[0] = q[0]; p[1] = q[1]; p[2] = q[2]; } };
  const mean = (k) => V.reduce((s, p) => s + p[k], 0) / V.length;
  let my = mean(1), mz = mean(2), syy = 0, szz = 0, syz = 0; for (const p of V) { const y = p[1] - my, z = p[2] - mz; syy += y * y; szz += z * z; syz += y * z; }
  const th = 0.5 * Math.atan2(2 * syz, szz - syy), c = Math.cos(th), s = Math.sin(th);   // principal axis angle from Z towards Y
  rot(([x, y, z]) => [x, -z * s + y * c, z * c + y * s]);
  // thickness (x range) in slices along z: the blade is the thin end
  const zs = V.map(p => p[2]), z0 = Math.min(...zs), z1 = Math.max(...zs), S = 20, xr = Array.from({ length: S }, () => [Infinity, -Infinity]);
  for (const p of V) { const k = Math.min(S - 1, Math.floor((p[2] - z0) / (z1 - z0) * S)); xr[k][0] = Math.min(xr[k][0], p[0]); xr[k][1] = Math.max(xr[k][1], p[0]); }
  const thick = (a, b) => { let t = 0, n = 0; for (let k = a; k < b; k++) if (xr[k][1] > xr[k][0]) { t += xr[k][1] - xr[k][0]; n++; } return n ? t / n : Infinity; };
  if (thick(0, 6) < thick(S - 6, S)) rot(([x, y, z]) => [-x, y, -z]);                  // blade at -Z: turn about Y
  // spine is thicker than the edge: compare x thickness of the upper and lower half of the blade end
  const zz = V.map(p => p[2]), za = Math.min(...zz), zb = Math.max(...zz), cut = za + (zb - za) * 0.6; const blade = V.filter(p => p[2] > cut);
  const yb = blade.reduce((s, p) => s + p[1], 0) / blade.length; const half = (up) => { const q = blade.filter(p => (p[1] > yb) === up); if (!q.length) return 0; return Math.max(...q.map(p => p[0])) - Math.min(...q.map(p => p[0])); };
  const up = half(true), down = half(false); if (down > up * 1.05) rot(([x, y, z]) => [-x, -y, z]);   // spine was down: turn about Z
  console.log('  aligned', id, 'tilt', (th * 180 / Math.PI).toFixed(1) + '°', 'spine', down > up * 1.05 ? 'flipped up' : 'up');
}
// checked by eye against the CS2 knives (spine up, tip left on the L page) where the automatic guess is wrong
const KNIFE_FIX = { huntsmanknife: ['x180'], falchionknife: ['z180'], m9: ['z90', 'z180'] };
function fixKnife(V, N, id) { const ops = KNIFE_FIX[id.replace(/^\w+?_knife_/, '')] || [];
  const R = { x180: ([x, y, z]) => [x, -y, -z], z180: ([x, y, z]) => [-x, -y, z], z90: ([x, y, z]) => [-y, x, z] };
  for (const op of ops) { for (const a of [V, N]) for (const p of a) { const q = R[op](p); p[0] = q[0]; p[1] = q[1]; p[2] = q[2]; } console.log('  fixed', id, op); } }
const files = []; (function scan(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) scan(p); else if (/\.obj$/i.test(e.name)) files.push(p); } })(SRC);
fs.mkdirSync(OUT, { recursive: true }); let n = 0;
for (const f of files.sort()) {
  const folder = path.basename(path.dirname(f)), base = path.basename(f, '.obj').replace(/^v_/, ''), cat = category(path.dirname(f) + path.sep, base === 'Knife' ? folder : base);
  if (!cat) { console.log('skip (not a weapon):', path.relative(SRC, f)); continue; }
  const key = cat === 'Bıçak' ? folder : base, name = cat === 'Bıçak' ? (NAMES[key] || key) : (NAMES[key] || key);
  const id = SET + '_' + (cat === 'Bıçak' ? 'knife_' : '') + key.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const out = ['# iris-meta ' + JSON.stringify({ name, category: cat, set: SET, setName: SETNAME, source: path.relative(SRC, f).replace(/\\/g, '/') })];
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  const V = [], N = []; for (const line of lines) { if (line.startsWith('v ')) { const a = line.trim().split(/\s+/); V.push([-a[1] * SCALE, +a[2] * SCALE, -a[3] * SCALE]); } else if (line.startsWith('vn ')) { const a = line.trim().split(/\s+/); N.push([-a[1], +a[2], -a[3]]); } }
  if (cat === 'Bıçak') { alignKnife(V, N, id); fixKnife(V, N, id); }
  let vi = 0, ni = 0;
  for (const line of lines) {
    if (line.startsWith('v ')) { const p = V[vi++]; out.push(`v ${p[0].toFixed(5)} ${p[1].toFixed(5)} ${p[2].toFixed(5)}`); }
    else if (line.startsWith('vn ')) { const p = N[ni++]; out.push(`vn ${p[0].toFixed(4)} ${p[1].toFixed(4)} ${p[2].toFixed(4)}`); }
    else if (line.startsWith('f ') || line.startsWith('vt ')) out.push(line);   // proper rotations keep the winding
  }
  fs.writeFileSync(path.join(OUT, `weapon_${id}.obj`), out.join('\n') + '\n'); n++;
  console.log(id.padEnd(24), name.padEnd(16), cat);
}
console.log('written', n);
