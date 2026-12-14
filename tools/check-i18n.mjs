// Checks the interface translations against app/renderer/i18n/source.json (the Turkish strings of the code, written by i18n-extract.mjs).
// Fails (exit 1) when a language file
//   - misses a source string or has a key that is no longer in the source (stale),
//   - has an empty translation, or one whose {0} {1} ... placeholders differ from the key's,
// and when source.json holds two keys that differ only in letter case ("3D Önizleme" / "3D önizleme": one string, two translations).
// It also runs i18n-extract.mjs --check, so source.json itself must match the code.
//   node tools/check-i18n.mjs            all checks
//   node tools/check-i18n.mjs --no-extract   skip the source.json-vs-code check
// Pure Node: no Electron, safe in CI.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const D = path.join(ROOT, 'app/renderer/i18n'), LANGS = ['en', 'de', 'ru'];
/* case-only pairs that are two different words in the UI: a capitalised sentence start and the same word inside a sentence ("Sol" / "sol") */
const CASE_OK = new Set(['parça', 'sağ', 'sol', 'yeniden adlandır']);
const errors = []; const err = (s) => errors.push(s);
const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(D, f), 'utf8')); } catch (e) { err(`${f}: cannot be read (${e.message})`); return null; } };

if (!process.argv.includes('--no-extract')) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/i18n-extract.mjs'), '--check'], { encoding: 'utf8' });
  if (r.status !== 0) err((r.stderr || r.stdout || 'i18n-extract --check failed').trim()); else console.log(r.stdout.trim());
}
const src = read('source.json');
if (src) {
  if (!Array.isArray(src)) err('source.json: expected an array of strings');
  else {
    const keys = new Set(src), ph = (s) => (String(s).match(/\{\d+\}/g) || []).sort().join(',');
    const byLower = new Map(); for (const k of src) { const l = k.toLocaleLowerCase('tr'); if (!byLower.has(l)) byLower.set(l, []); byLower.get(l).push(k); }
    for (const [l, ks] of byLower) if (ks.length > 1 && !CASE_OK.has(l)) err(`source.json: keys differ only in letter case: ${ks.map(k => JSON.stringify(k)).join(' / ')}`);
    for (const lang of LANGS) {
      const d = read(lang + '.json'); if (!d) continue;
      const miss = src.filter(k => !(k in d)), stale = Object.keys(d).filter(k => !keys.has(k));
      const empty = Object.keys(d).filter(k => keys.has(k) && (typeof d[k] !== 'string' || !d[k].trim()));
      const badPh = Object.keys(d).filter(k => keys.has(k) && typeof d[k] === 'string' && ph(k) !== ph(d[k]));
      for (const [what, list] of [['missing', miss], ['stale (not in source.json)', stale], ['empty', empty], ['placeholders differ', badPh]])
        if (list.length) err(`${lang}.json: ${list.length} ${what}:\n` + list.slice(0, 12).map(k => '    ' + JSON.stringify(k)).join('\n') + (list.length > 12 ? `\n    … ${list.length - 12} more` : ''));
      console.log(`${lang}.json: ${Object.keys(d).length} keys, ${miss.length} missing, ${stale.length} stale`);
    }
    console.log(`source.json: ${src.length} strings`);
  }
}
if (errors.length) { console.error('\ncheck-i18n FAILED\n' + errors.map(e => '- ' + e).join('\n')); process.exit(1); }
console.log('check-i18n: all languages match source.json');
