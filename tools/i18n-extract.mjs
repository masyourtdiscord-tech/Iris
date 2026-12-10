// Collects every user-facing Turkish string of the app into app/renderer/i18n/source.json (for translation).
// JavaScript is parsed with acorn, so every string and template literal is found exactly (no regex guessing).
// Template literals become patterns: `Kaydedildi: ${p}` -> "Kaydedildi: {0}".
//   node tools/i18n-extract.mjs          writes source.json and lists keys missing from en/ru/de.json
import fs from 'node:fs'; import path from 'node:path'; import * as acorn from 'acorn';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const SKIP = new Set(['selftest.js', 'diag.js', 'help.js', 'roblox.js', 'i18n.js']);   // tests; texts written per language; files written for other tools
const files = [...fs.readdirSync(path.join(ROOT, 'app/renderer/js')).filter(f => f.endsWith('.js') && !SKIP.has(f)).map(f => 'app/renderer/js/' + f), 'app/renderer/index.html', 'app/main.js'];
const TR = /[çğıöşüÇĞİÖŞÜ]/, out = new Set();
const NO = new Set(['Backspace', 'Delete', 'Down', 'Up', 'Left', 'Right', 'Enter', 'Escape', 'Space', 'Control', 'Meta', 'Tab', 'Consolas', 'Tahoma', 'Verdana', 'Trebuchet MS', 'ColorMap', 'MetalnessMap', 'RoughnessMap', 'NormalMap', 'WebP', 'Arial', 'Impact', 'Georgia', 'Segoe UI', 'Türkçe', 'English', 'Русский', 'Deutsch', 'Dil / Language', 'Iris', 'Iris Skin Studio', 'Kontra Skin Studio']);
const keep = (s) => {
  s = s.trim(); if (s.length < 2 || !/[A-Za-zçğıöşüÇĞİÖŞÜ]/.test(s)) return false;
  if (/^(source|destination|color-|soft-|hard-|lighter|multiply|screen|overlay|darken|lighten|difference|exclusion|hue|saturation|luminosity|image\/|data:|file:|blob:|rgba?\(|#[0-9a-f]{3,8}$|\.\/|\.\.\/|https?:)/i.test(s)) return false;
  if (/^[\w$.-]+$/.test(s) && !TR.test(s) && !/^[A-ZÇĞİÖŞÜ]/.test(s)) return false;           // identifiers, keys
  if (/[{};]|=>|\bpx\b.*:|var\(--|^[.#\[][\w-]/.test(s.replace(/\{\d+\}/g, '')) && !TR.test(s)) return false;   // css / code
  if (/^(CmdOrCtrl|Shift|Alt|F\d+|Tab|Ctrl)\b/.test(s)) return false;
  if (/^[MmLlCcZz]\s*-?[\d.]/.test(s) || /^[\d\s.,\-+×x%:#]+$/.test(s)) return false;          // svg paths, numbers
  if (/^</.test(s) || /^# /.test(s) || /^[\w-]+\(|^\d+px |solid #|grid-template|^bitem /.test(s) || /^(btn|row|lyr|gun|cat)[ -]/.test(s) || /^(f|o|v|vn|vt) [\d{]/.test(s) || /px "\{/.test(s) || /^SELFTEST/.test(s) || NO.has(s)) return false;
  if (!s.replace(/\{\d+\}/g, '').trim() || !/[A-Za-zçğıöşüÇĞİÖŞÜ]{2}/.test(s.replace(/\{\d+\}/g, ''))) return false;
  return TR.test(s) || /\s/.test(s) || /^[A-ZÇĞİÖŞÜ][a-zçğıöşü]/.test(s);
};
// generic AST walk: string literals and (untagged) template literals
function walk(node, parent) {
  if (!node || typeof node.type !== 'string') return;
  if (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration' || node.type === 'ImportExpression') return;
  if (node.type === 'TaggedTemplateExpression') return;
  if (node.type === 'Literal' && typeof node.value === 'string') { if (keep(node.value)) out.add(node.value.trim()); return; }
  if (node.type === 'TemplateLiteral') {
    const s = node.quasis.map((q, i) => (q.value.cooked ?? q.value.raw) + (i < node.expressions.length ? `{${i}}` : '')).join('');
    if (!s.includes('\n') && keep(s)) out.add(s.trim());
    for (const e of node.expressions) walk(e, node); return;
  }
  for (const k of Object.keys(node)) { if (k === 'loc' || k === 'start' || k === 'end') continue; const v = node[k];
    if (Array.isArray(v)) for (const c of v) walk(c, node); else if (v && typeof v === 'object') walk(v, node); }
}
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (f.endsWith('.html')) { for (const m of src.matchAll(/>([^<>{}]+)</g)) if (keep(m[1])) out.add(m[1].trim()); for (const m of src.matchAll(/(?:title|placeholder)="([^"]+)"/g)) if (keep(m[1])) out.add(m[1].trim()); continue; }
  let ast; const isModule = /^\s*(import|export)\b/m.test(src);
  try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: isModule ? 'module' : 'script', allowHashBang: true, allowReturnOutsideFunction: !isModule }); } catch (e) { console.error('PARSE ERROR', f, e.message); process.exitCode = 1; continue; }
  walk(ast, null);
}
for (const g of fs.readdirSync(path.join(ROOT, 'assets/guns'))) { try { out.add(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/guns', g, 'meta.json'), 'utf8')).category); } catch { } }
const list = [...out].filter(Boolean).sort();
const D = path.join(ROOT, 'app/renderer/i18n'); fs.mkdirSync(D, { recursive: true });
fs.writeFileSync(path.join(D, 'source.json'), JSON.stringify(list, null, 1));
console.log('strings:', list.length);
for (const l of ['en', 'ru', 'de']) { const p = path.join(D, l + '.json'); if (!fs.existsSync(p)) continue; const d = JSON.parse(fs.readFileSync(p, 'utf8')); const miss = list.filter(k => !(k in d)); console.log(l, 'missing', miss.length); if (l === 'en' && miss.length) fs.writeFileSync(path.join(D, 'missing.json'), JSON.stringify(miss, null, 1)); }
