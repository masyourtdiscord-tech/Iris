// Collects every user-facing Turkish string of the app into app/renderer/i18n/source.json (for translation).
// JavaScript is parsed with acorn, so every string and template literal is found exactly (no regex guessing).
// Template literals become patterns: `Kaydedildi: ${p}` -> "Kaydedildi: {0}".
//   node tools/i18n-extract.mjs          writes source.json and lists keys missing from en/ru/de.json
import fs from 'node:fs'; import path from 'node:path'; import * as acorn from 'acorn';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const SKIP = new Set(['selftest.js', 'perftest.js', 'diag.js', 'help.js', 'roblox.js', 'substance.js', 'blenderobj.js', 'i18n.js', 'osdep.js']);   // tests; texts written per language; files written for other tools; font names
// any *test.js module is test-only too (the --selftest=NAME runners)
const files = [...fs.readdirSync(path.join(ROOT, 'app/renderer/js')).filter(f => f.endsWith('.js') && !SKIP.has(f) && !/test\.js$/.test(f)).map(f => 'app/renderer/js/' + f), 'app/renderer/index.html', 'app/main.js'];
const TR = /[çğıöşüÇĞİÖŞÜ]/, out = new Set();
const NO = new Set(['Backspace', 'Delete', 'Down', 'Up', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Left', 'Right', 'Enter', 'Escape', 'Space', 'Control', 'Meta', 'Tab', 'Consolas', 'Tahoma', 'Verdana', 'Trebuchet MS', 'ColorMap', 'MetalnessMap', 'RoughnessMap', 'NormalMap', 'WebP', 'Arial', 'Impact', 'Georgia', 'Segoe UI', 'Türkçe', 'English', 'Русский', 'Deutsch', 'Dil / Language', 'Iris', 'Iris Skin Studio', 'Kontra Skin Studio', 'Substance Painter export', 'EmissiveMap', 'EmissiveMask', 'ob-arrow ob-', 'pc-img pc-none']);
const keep = (s) => {
  s = s.trim(); if (s.length < 2 || !/[A-Za-zçğıöşüÇĞİÖŞÜ]/.test(s)) return false;
  if (/^(\\|\*\))/.test(s)) return false;                                                   // Windows performance-counter paths (main.js)
  if (/^(source|destination|color-|soft-|hard-|lighter|multiply|screen|overlay|darken|lighten|difference|exclusion|hue|saturation|luminosity|image\/|data:|file:|blob:|rgba?\(|#[0-9a-f]{3,8}$|\.\/|\.\.\/|https?:)/i.test(s)) return false;
  if (/^[\w$.-]+$/.test(s) && !TR.test(s) && !/^[A-ZÇĞİÖŞÜ]/.test(s)) return false;           // identifiers, keys
  /* a capitalised sentence that ends in . ! ? or … is text even with a ';' and no Turkish letter ("Video kaydediliyor; bitince tekrar dene.") */
  const sentence = /^[A-ZÇĞİÖŞÜ][^{}<>=]*\s[^{}<>=]*[.!?…]$/.test(s);
  if (/[{};]|=>|\bpx\b.*:|var\(--|^[.#\[][\w-]/.test(s.replace(/\{\d+\}/g, '')) && !TR.test(s) && !sentence) return false;   // css / code
  if (/^\((min-|max-)?[a-z-]+:/.test(s) && !TR.test(s)) return false;                        // media queries: `(resolution: ${dpr}dppx)`
  // accelerators and key lists ("Shift+F6", "Ctrl+Z / Ctrl+Shift+Z"), but not Turkish words that start the same ("Altın", "Alt orta") or key hints with words ("Alt + tık: kaynak")
  if (/^(CmdOrCtrl|Shift|Alt|F\d+|Tab|Ctrl)(?![A-Za-zçğıöşüÇĞİÖŞÜ])/.test(s) && !/[A-Za-zçğıöşüÇĞİÖŞÜ]{2}/.test(s.replace(/(CmdOrCtrl|Ctrl|Shift|Alt|Meta|Tab|Esc|Enter|Space|F\d+)(?![A-Za-zçğıöşüÇĞİÖŞÜ])/g, ''))) return false;
  if (/^[MmLlCcZz]\s*-?[\d.]/.test(s) || /^[\d\s.,\-+×x%:#]+$/.test(s)) return false;          // svg paths, numbers
  if (/^</.test(s) || /^# /.test(s) || /^[\w-]+\(|^\d+px |solid #|grid-template|^bitem /.test(s) || /^(btn|row|lyr|gun|cat)[ -]/.test(s) || /^(f|o|v|vn|vt) [\d{]/.test(s) || /px "\{/.test(s) || /^SELFTEST/.test(s) || NO.has(s)) return false;
  if (!s.replace(/\{\d+\}/g, '').trim() || !/[A-Za-zçğıöşüÇĞİÖŞÜ]{2}/.test(s.replace(/\{\d+\}/g, ''))) return false;
  return TR.test(s) || /\s/.test(s) || /^[A-ZÇĞİÖŞÜ][a-zçğıöşü]/.test(s);
};
// developer logging: console.*(...), api.log(...), window.api.log(...), log(...) - their text is never shown in the UI
const isLog = (c) => c.type === 'CallExpression' && ((c.callee.type === 'Identifier' && c.callee.name === 'log') || (c.callee.type === 'MemberExpression' && (c.callee.object.name === 'console' || ((c.callee.property.name === 'log') && (c.callee.object.name === 'api' || (c.callee.object.type === 'MemberExpression' && c.callee.object.property.name === 'api'))))));
const isTr = (c) => c.type === 'CallExpression' && c.callee.type === 'Identifier' && c.callee.name === 'tr';
// a string passed to tr('...') is meant for translation: only empty / word-less text is dropped
const trKeep = (s) => !!s.trim() && /[A-Za-zçğıöşüÇĞİÖŞÜ]{2}/.test(s.replace(/\{\d+\}/g, ''));
// a plain word chosen inside a kept template (`${side === 'L' ? 'sol' : 'sağ'} yüz`) is looked up on its own at run time
const WORDS = /^[A-Za-zçğıöşüÇĞİÖŞÜ][A-Za-zçğıöşüÇĞİÖŞÜ ]*[A-Za-zçğıöşüÇĞİÖŞÜ]$/;
function choices(e, acc) { if (!e) return acc; if (e.type === 'Literal' && typeof e.value === 'string') acc.push(e.value); else if (e.type === 'ConditionalExpression') { choices(e.consequent, acc); choices(e.alternate, acc); } else if (e.type === 'LogicalExpression') { choices(e.left, acc); choices(e.right, acc); } return acc; }
// inside a log call only tr('...') texts count
function walkTr(node) {
  if (!node || typeof node.type !== 'string') return;
  if (isTr(node)) { walk(node, null); return; }
  for (const k of Object.keys(node)) { if (k === 'loc' || k === 'start' || k === 'end') continue; const v = node[k];
    if (Array.isArray(v)) for (const c of v) walkTr(c); else if (v && typeof v === 'object') walkTr(v); }
}
// generic AST walk: string literals and (untagged) template literals
function walk(node, parent) {
  if (!node || typeof node.type !== 'string') return;
  if (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration' || node.type === 'ImportExpression') return;
  if (node.type === 'TaggedTemplateExpression') return;
  /* doc.js LEGACY_NAMES: old layer names read from older projects and renamed on load; never shown, so never translated */
  if (node.type === 'VariableDeclarator' && node.id && node.id.name === 'LEGACY_NAMES') return;
  if (isLog(node)) { for (const a of node.arguments) walkTr(a); return; }
  if (isTr(node)) { for (const a of node.arguments) { const s = a.type === 'Literal' && typeof a.value === 'string' ? a.value : a.type === 'TemplateLiteral' ? a.quasis.map((q, i) => (q.value.cooked ?? q.value.raw) + (i < a.expressions.length ? `{${i}}` : '')).join('') : null; if (s !== null && !s.includes('\n') && trKeep(s)) out.add(s.trim()); } }
  if (node.type === 'Literal' && typeof node.value === 'string') { if (keep(node.value)) out.add(node.value.trim()); return; }
  if (node.type === 'TemplateLiteral') {
    const s = node.quasis.map((q, i) => (q.value.cooked ?? q.value.raw) + (i < node.expressions.length ? `{${i}}` : '')).join('');
    if (!s.includes('\n') && keep(s)) { out.add(s.trim()); for (const e of node.expressions) for (const w of choices(e, [])) if (WORDS.test(w.trim()) && !NO.has(w.trim())) out.add(w.trim()); }
    for (const e of node.expressions) walk(e, node); return;
  }
  for (const k of Object.keys(node)) { if (k === 'loc' || k === 'start' || k === 'end') continue; const v = node[k];
    if (Array.isArray(v)) for (const c of v) walk(c, node); else if (v && typeof v === 'object') walk(v, node); }
}
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (f.endsWith('.html')) { for (const m of src.matchAll(/>([^<>{}]+)</g)) if (keep(m[1])) out.add(m[1].trim()); for (const m of src.matchAll(/(?:title|placeholder|aria-label|alt|label|value)="([^"]+)"/g)) if (keep(m[1])) out.add(m[1].trim()); continue; }
  let ast; const isModule = /^\s*(import|export)\b/m.test(src);
  try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: isModule ? 'module' : 'script', allowHashBang: true, allowReturnOutsideFunction: !isModule }); } catch (e) { console.error('PARSE ERROR', f, e.message); process.exitCode = 1; continue; }
  walk(ast, null);
}
for (const g of fs.readdirSync(path.join(ROOT, 'assets/guns'))) { try { out.add(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/guns', g, 'meta.json'), 'utf8')).category); } catch { } }
/* keys only met at run time, never as one literal in the code: pieces of tips glued with " · " and name patterns of copies, which i18n.js
   translates piece by piece (trCore / bySegments / trPattern). Kept in source.json so check-i18n does not call them stale */
const RUNTIME = ['sağ tık: diğer araçlar', 'sağ tık: menü', 'sağ tık: sil', 'sağ tık: grup', 'Ctrl+tık: çoklu seçim', 'çift tık: düzenle', '{0} kopya', '{0} (aynalı)', '{0} (kesilen)', '{0} parça', '{0} katman', 'Kurtarılamadı:', 'Parmak', 'Işık'];
for (const s of RUNTIME) out.add(s);
const list = [...out].filter(Boolean).sort();
const D = path.join(ROOT, 'app/renderer/i18n'); fs.mkdirSync(D, { recursive: true });
/* --check: write nothing; exit 1 when source.json is not what the code holds now (CI, tools/check-i18n.mjs) */
if (process.argv.includes('--check')) {
  let cur = []; try { cur = JSON.parse(fs.readFileSync(path.join(D, 'source.json'), 'utf8')); } catch { }
  const want = new Set(list), have = new Set(cur), add = list.filter(s => !have.has(s)), gone = cur.filter(s => !want.has(s));
  if (add.length || gone.length) { console.error(`i18n-extract --check: source.json is out of date (${add.length} new, ${gone.length} gone). Run: node tools/i18n-extract.mjs`); for (const s of add.slice(0, 20)) console.error('  + ' + s); for (const s of gone.slice(0, 20)) console.error('  - ' + s); process.exit(1); }
  console.log('i18n-extract --check: source.json is up to date (' + list.length + ' strings)'); process.exit(0);
}
fs.writeFileSync(path.join(D, 'source.json'), JSON.stringify(list, null, 1));
console.log('strings:', list.length);
for (const l of ['en', 'ru', 'de']) { const p = path.join(D, l + '.json'); if (!fs.existsSync(p)) continue; const d = JSON.parse(fs.readFileSync(p, 'utf8')); const miss = list.filter(k => !(k in d)); console.log(l, 'missing', miss.length); if (l === 'en' && miss.length) fs.writeFileSync(path.join(D, 'missing.json'), JSON.stringify(miss, null, 1)); }
