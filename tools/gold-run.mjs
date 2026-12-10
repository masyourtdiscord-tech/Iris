// Golden-output check: runs app/renderer/js/goldtest.js in the dev build and saves or compares its hashes.
//   node tools/gold-run.mjs --save=FILE [--perf=hafif] [--app=DIR]      run and write the result JSON to FILE
//   node tools/gold-run.mjs --against=FILE [--perf=hafif] [--app=DIR]   run and compare with a saved result
// Hashes must be equal. The *_k04 outputs (3D-size composites) are compared by a coarse signature with a small
// tolerance (--tol=N, default 3 of 255), because scaling and masking order may differ in sub-pixel edge filtering.
// --app=DIR runs another copy of the app (an older build's source folder) with this repo's Electron.
// Exit code 0 = saved / equal, 1 = different or failed.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const arg = (n, d = '') => { const a = process.argv.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
const save = arg('save'), against = arg('against'), perf = arg('perf'), appDir = path.resolve(arg('app', ROOT)), tol = Number(arg('tol', '3')), extra = process.argv.filter(a => ['--igpu', '--nogpu', '--lowend'].includes(a));
if (!save && !against) { console.error('gold-run: give --save=FILE or --against=FILE'); process.exit(1); }
const electron = require('electron'), ud = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-gold-'));
const args = [appDir, '--selftest=goldtest', '--userdata=' + ud, ...(perf ? ['--perf=' + perf] : []), ...extra];
const result = await new Promise((res) => { let buf = '', done = false; const p = spawn(electron, args, { cwd: appDir, stdio: ['ignore', 'pipe', 'pipe'] });
  const fin = (v) => { if (done) return; done = true; clearTimeout(tm); res(v); };
  const tm = setTimeout(() => { try { p.kill(); } catch (e) { /* already gone */ } fin({ errors: ['timeout'] }); }, 240000);
  const on = (ch) => { buf += ch.toString('utf8'); };
  p.stdout.on('data', on); p.stderr.on('data', on);
  p.on('exit', () => { const m = buf.match(/\[gold\] RESULT (\{.*\})/); if (!m) { fin({ errors: ['no RESULT line'], tail: buf.slice(-1500) }); return; } try { fin(JSON.parse(m[1])); } catch (e) { fin({ errors: ['bad RESULT json: ' + e.message] }); } }); });
try { fs.rmSync(ud, { recursive: true, force: true }); } catch (e) { /* the profile folder may still be locked for a moment */ }
if (!result.hashes || (result.errors && result.errors.length)) { console.error('gold-run: the test failed:', JSON.stringify(result.errors || result).slice(0, 1500), result.tail || ''); process.exit(1); }
const n = Object.keys(result.hashes).length;
if (save) { fs.mkdirSync(path.dirname(path.resolve(save)), { recursive: true }); fs.writeFileSync(save, JSON.stringify(result)); console.log(`gold-run: saved ${n} hashes (${result.W}x${result.H}, res ${result.res}) to ${save}`); process.exit(0); }
const gold = JSON.parse(fs.readFileSync(against, 'utf8')); let bad = 0, soft = 0, maxDiff = 0;
for (const k of new Set([...Object.keys(gold.hashes), ...Object.keys(result.hashes)])) {
  const a = gold.hashes[k], b = result.hashes[k]; if (a === b) continue;
  if (/_k04(_|$)/.test(k) && gold.sigs && result.sigs && gold.sigs[k] && result.sigs[k] && gold.sigs[k].length === result.sigs[k].length) {
    let dmax = 0; for (let i = 0; i < gold.sigs[k].length; i++) dmax = Math.max(dmax, Math.abs(gold.sigs[k][i] - result.sigs[k][i])); maxDiff = Math.max(maxDiff, dmax);
    if (dmax <= tol) { soft++; console.log(`  ~ ${k}: hash differs, signature within ${dmax} of 255 (allowed ${tol})`); continue; }
    console.log(`  X ${k}: signature differs by ${dmax} of 255 (allowed ${tol})`); bad++; continue; }
  console.log(`  X ${k}: ${a || '(missing)'} -> ${b || '(missing)'}`); bad++; }
if (gold.sameJsonTwice !== result.sameJsonTwice) console.log(`  note: sameJsonTwice ${gold.sameJsonTwice} -> ${result.sameJsonTwice}`);
console.log(bad ? `gold-run: ${bad} of ${n} outputs DIFFER` : `gold-run: all ${n} outputs match` + (soft ? ` (${soft} within tolerance, largest difference ${maxDiff})` : ''));
process.exit(bad ? 1 : 0);
