// Converts the CS:GO 2013 viewmodel OBJs (inches, Y up, muzzle to +Z; knives stand on their handle, tip to +Y) into
// template OBJs for tools/make-templates.mjs.
//   node tools/cs13-models.mjs "<folder with ak47.obj ...>" "<out folder>"
//   node tools/make-templates.mjs "<out folder>"        (about 5 minutes; also updates assets/guns/index.json)
// The source folder is only read. Each output starts with "# iris-meta {...}" (name, category, set).
// The models belong to Valve and their licence is not cleared: assets/guns/cs13_* stays out of git and of the public build.
import fs from 'node:fs'; import path from 'node:path';
const [SRC, OUT] = process.argv.slice(2);
if (!SRC || !OUT) { console.log('usage: node tools/cs13-models.mjs <src> <out>'); process.exit(1); }
if (path.resolve(SRC) === path.resolve(OUT)) { console.error('the out folder must not be the source folder'); process.exit(1); }
const SET = 'cs13', SETNAME = 'CS:GO 2013';
// file: [id, name, category, options]. File names mislead: m9 = Dual Berettas, m9bay = the knife, a4 = M4A4, m4a1 = M4A1-S.
//   add   a second file in the same space (silencer)
//   half  keep only the gun on the +X side (the Berettas come as a pair; one is painted, like the CS2 template)
//   flip  knife: the spine faces down after laying it along Z, so turn it about its length
const LIST = {
  ak47: ['ak47', 'AK-47', 'Tüfek'], a4: ['m4a4', 'M4A4', 'Tüfek'], m4a1: ['m4a1_silencer', 'M4A1-S', 'Tüfek', { add: 'silencerm4' }], aug: ['aug', 'AUG', 'Tüfek'],
  famas: ['famas', 'FAMAS', 'Tüfek'], galil: ['galilar', 'Galil AR', 'Tüfek'], krieg: ['sg556', 'SG 553', 'Tüfek'],
  awp: ['awp', 'AWP', 'Keskin Nişancı'], scout: ['ssg08', 'SSG 08', 'Keskin Nişancı'], scar: ['scar20', 'SCAR-20', 'Keskin Nişancı'], g3: ['g3sg1', 'G3SG1', 'Keskin Nişancı'],
  deagle: ['deagle', 'Desert Eagle', 'Tabanca'], usp: ['usp_silencer', 'USP-S', 'Tabanca', { add: 'silencer' }], glock: ['glock18', 'Glock-18', 'Tabanca'], p2k: ['hkp2000', 'P2000', 'Tabanca'],
  p250: ['p250', 'P250', 'Tabanca'], 57: ['fiveseven', 'Five-SeveN', 'Tabanca'], tec9: ['tec9', 'Tec-9', 'Tabanca'], m9: ['elite', 'Dual Berettas', 'Tabanca', { half: true }],
  mac10: ['mac10', 'MAC-10', 'Hafif Makineli'], mp9: ['mp9', 'MP9', 'Hafif Makineli'], mp7: ['mp7', 'MP7', 'Hafif Makineli'], ump45: ['ump45', 'UMP-45', 'Hafif Makineli'],
  p90: ['p90', 'P90', 'Hafif Makineli'], bizon: ['bizon', 'PP-Bizon', 'Hafif Makineli'],
  nova: ['nova', 'Nova', 'Pompalı'], xm1014: ['xm1014', 'XM1014', 'Pompalı'], mag7: ['mag7', 'MAG-7', 'Pompalı'], sawedoff: ['sawedoff', 'Sawed-Off', 'Pompalı'],
  m249: ['m249', 'M249', 'Ağır Makineli'], negev: ['negev', 'Negev', 'Ağır Makineli'],
  bayonet: ['knife_bayonet', 'Bayonet', 'Bıçak'], ctknife: ['knife_default_ct', 'Knife (CT)', 'Bıçak'], tknife: ['knife_default_t', 'Knife (T)', 'Bıçak'], flip: ['knife_flip', 'Flip Knife', 'Bıçak'],
  gut: ['knife_gut', 'Gut Knife', 'Bıçak'], karam: ['knife_karambit', 'Karambit', 'Bıçak'], m9bay: ['knife_m9', 'M9 Bayonet', 'Bıçak'],
};

function read(file) {
  const V = [], N = [], F = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) { const a = line.trim().split(/\s+/);
    if (a[0] === 'v') V.push([+a[1], +a[2], +a[3]]); else if (a[0] === 'vn') N.push([+a[1], +a[2], +a[3]]);
    else if (a[0] === 'f') F.push(a.slice(1).map(s => { const q = s.split('/'); return [q[0] - 1, q[2] - 1]; })); }
  return { V, N, F };
}
function join(m, o) { const v = m.V.length, n = m.N.length; return { V: [...m.V, ...o.V], N: [...m.N, ...o.N], F: [...m.F, ...o.F.map(f => f.map(([a, b]) => [a + v, b + n]))] }; }
const range = (V, k) => { let a = Infinity, b = -Infinity; for (const p of V) { if (p[k] < a) a = p[k]; if (p[k] > b) b = p[k]; } return [a, b]; };
function keepFaces(m, F) { const vi = new Map(), ni = new Map(), V = [], N = [], at = (map, src, dst, i) => { if (!map.has(i)) { map.set(i, dst.length); dst.push(src[i]); } return map.get(i); };
  return { F: F.map(f => f.map(([a, b]) => [at(vi, m.V, V, a), at(ni, m.N, N, b)])), V, N }; }

fs.mkdirSync(OUT, { recursive: true }); let n = 0;
for (const [file, [id0, name, category, o = {}]] of Object.entries(LIST)) {
  const src = path.join(SRC, file + '.obj'); if (!fs.existsSync(src)) { console.error('missing:', src); process.exitCode = 1; continue; }
  let m = read(src); if (o.add) m = join(m, read(path.join(SRC, o.add + '.obj')));
  if (o.half) m = keepFaces(m, m.F.filter(f => f.every(([a]) => m.V[a][0] > 0)));
  if (category === 'Bıçak') { const R = o.flip ? ([x, y, z]) => [-x, z, y] : ([x, y, z]) => [x, -z, y]; m.V = m.V.map(R); m.N = m.N.map(R); }
  // the bore (or blade) goes to x = 0: some models sit beside the origin
  const [z0, z1] = range(m.V, 2), tip = range(m.V.filter(p => p[2] > z1 - (z1 - z0) * 0.04), 0), dx = (tip[0] + tip[1]) / 2; for (const p of m.V) p[0] -= dx;
  const id = `${SET}_${id0}`, out = ['# iris-meta ' + JSON.stringify({ name, category, set: SET, setName: SETNAME })];
  for (const p of m.V) out.push(`v ${p.map(v => v.toFixed(5)).join(' ')}`); for (const p of m.N) out.push(`vn ${p.map(v => v.toFixed(4)).join(' ')}`);
  for (const f of m.F) out.push('f ' + f.map(([a, b]) => `${a + 1}//${b + 1}`).join(' '));
  fs.writeFileSync(path.join(OUT, `weapon_${id}.obj`), out.join('\n') + '\n'); n++;
  console.log(id.padEnd(24), name.padEnd(16), 'faces', String(m.F.length).padStart(6), 'length', (z1 - z0).toFixed(1), 'x shift', (-dx).toFixed(2));
}
console.log('written', n);
