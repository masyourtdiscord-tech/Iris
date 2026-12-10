// Collects every user-facing Turkish string of the app into app/renderer/i18n/source.json (for translation).
// Template literals become patterns: `Kaydedildi: ${p}` -> "Kaydedildi: {0}".
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const files = [...fs.readdirSync(path.join(ROOT, 'app/renderer/js')).filter(f => f.endsWith('.js') && f !== 'selftest.js').map(f => 'app/renderer/js/' + f), 'app/renderer/index.html', 'app/main.js'];
const TR = /[çğıöşüÇĞİÖŞÜ]/, out = new Set();
const NO = new Set(['Backspace', 'Delete', 'Down', 'Up', 'Left', 'Right', 'Enter', 'Escape', 'Space', 'Control', 'Meta', 'Tab', 'Consolas', 'Tahoma', 'Verdana', 'Trebuchet MS', 'ColorMap', 'MetalnessMap', 'RoughnessMap', 'NormalMap', 'WebP', 'Arial', 'Impact', 'Georgia', 'Segoe UI', 'Türkçe', 'English', 'Русский', 'Deutsch', 'Dil / Language', 'Iris', 'Iris Skin Studio', 'Kontra Skin Studio']);
const keep = (s) => {
  s = s.trim(); if (s.length < 2 || !/[A-Za-zçğıöşüÇĞİÖŞÜ]/.test(s)) return false;
  if (/^(source|destination|color-|soft-|hard-|lighter|multiply|screen|overlay|darken|lighten|difference|exclusion|hue|saturation|luminosity|image\/|data:|file:|blob:|rgba?\(|#[0-9a-f]{3,8}$|\.\/|\.\.\/|https?:)/i.test(s)) return false;
  if (/^[\w$.-]+$/.test(s) && !TR.test(s) && !/^[A-ZÇĞİÖŞÜ]/.test(s)) return false;           // identifiers, keys
  if (/[{};]|=>|\bpx\b.*:|var\(--|^[.#\[][\w-]/.test(s) && !TR.test(s)) return false;          // css / code
  if (/^(CmdOrCtrl|Shift|Alt|F\d+|Tab|Ctrl)\b/.test(s)) return false;
  if (/^[MmLlCcZz]\s*-?[\d.]/.test(s) || /^[\d\s.,\-+×x%:#]+$/.test(s)) return false;                  // svg paths, numbers
  if (/^</.test(s) || /^# /.test(s) || /^(\)|"\)), m\(/.test(s) || /^[\w-]+\(|^\d+px |solid #|grid-template|^bitem /.test(s) || /^(btn|row) /.test(s) || /^(f|o) \{0\}/.test(s) || /px "\{/.test(s) || /^SELFTEST/.test(s) || NO.has(s)) return false;
  return TR.test(s) || /\s/.test(s) || /^[A-ZÇĞİÖŞÜ][a-zçğıöşü]/.test(s);
};
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (f.endsWith('.html')) { for (const m of src.matchAll(/>([^<>{}]+)</g)) if (keep(m[1])) out.add(m[1].trim()); for (const m of src.matchAll(/(?:title|placeholder)="([^"]+)"/g)) if (keep(m[1])) out.add(m[1].trim()); continue; }
  // strip comments so they are not picked up
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  if (f.endsWith('help.js') || f.endsWith('roblox.js') || f.endsWith('i18n.js')) continue;                                                  // help texts are written per language
  for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) { const s = m[1].replace(/\\'/g, "'"); if (keep(s)) out.add(s.trim()); }
  for (const m of code.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) { const s = m[1]; if (keep(s) && !s.includes('<')) out.add(s.trim()); }
  for (const m of code.matchAll(/`((?:[^`\\]|\\.)*)`/g)) { let k = 0; const s = m[1].replace(/\$\{[^}]*\}/g, () => `{${k++}}`); if (!s.includes('\n') && keep(s.replace(/\{\d+\}/g, ''))) out.add(s.trim()); }
}
for (const g of fs.readdirSync(path.join(ROOT, 'assets/guns'))) { try { out.add(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/guns', g, 'meta.json'), 'utf8')).category); } catch { } }
const list = [...out].filter(Boolean).sort();
fs.mkdirSync(path.join(ROOT, 'app/renderer/i18n'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'app/renderer/i18n/source.json'), JSON.stringify(list, null, 1));
console.log('strings:', list.length);
