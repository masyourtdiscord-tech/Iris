// Memory runs: starts the app once per configuration (strictly one after another) with --selftest=memtest, reads its
// "[mem] RESULT {json}" line and prints a Markdown table (one row per configuration and checkpoint); raw results go to
// selftest/mem.json (or --out=FILE).
//   node tools/mem-run.mjs                                   all five configurations
//   node tools/mem-run.mjs --only=gpu-normal,nogpu-hafif    only these
//   node tools/mem-run.mjs --repeat=3                        three runs each, the table shows the median
//   node tools/mem-run.mjs --app=DIR                         run another source folder (an older release) with this repo's Electron
//   node tools/mem-run.mjs --out=FILE                        where the raw results go
// Configurations: gpu-normal, gpu-hafif, igpu-normal, igpu-hafif, nogpu-hafif.
// Every run gets its own temporary profile folder (--userdata), removed afterwards.
// With --app=DIR, this repo's app/renderer/js/memtest.js is put into DIR for the runs (an older release has none) and DIR's
// own file (if any) is put back afterwards.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn, spawnSync } from 'node:child_process'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUN_MS = 7 * 60 * 1000, MARK = '[mem] RESULT ', TEST_REL = path.join('app', 'renderer', 'js', 'memtest.js');
const CONFIGS = [
  { name: 'gpu-normal', gpu: 'GPU', args: ['--perf=normal'] },
  { name: 'gpu-hafif', gpu: 'GPU', args: ['--perf=hafif'] },
  { name: 'igpu-normal', gpu: 'iGPU', args: ['--perf=normal', '--igpu'] },
  { name: 'igpu-hafif', gpu: 'iGPU', args: ['--perf=hafif', '--igpu'] },
  { name: 'nogpu-hafif', gpu: 'no GPU', args: ['--perf=hafif', '--nogpu'] },
];
// checkpoints whose table row shows the peak during the operation (the others: the settled value)
const PEAKS = new Set(['C4_export', 'C5_transform', 'C6_save', 'C6_open']);

function electronPath() {
  const exe = path.join(ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
  if (fs.existsSync(exe)) return exe;
  // the electron package itself returns its binary path when required from Node
  try { const p = createRequire(import.meta.url)('electron'); if (typeof p === 'string' && fs.existsSync(p)) return p; } catch (e) { /* not installed */ }
  return null;
}

function parseArgs(argv) {
  const o = { only: null, repeat: 1, app: ROOT, out: path.join(ROOT, 'selftest', 'mem.json'), help: false };
  for (const a of argv) {
    if (a === '--help' || a === '-h') o.help = true;
    else if (a.startsWith('--only=')) o.only = a.slice(7).split(',').map(s => s.trim()).filter(Boolean);
    else if (a.startsWith('--repeat=')) o.repeat = Math.max(1, Math.min(20, parseInt(a.slice(9), 10) || 1));
    else if (a.startsWith('--app=')) o.app = path.resolve(a.slice(6).replace(/^"|"$/g, ''));
    else if (a.startsWith('--out=')) o.out = path.resolve(a.slice(6).replace(/^"|"$/g, ''));
    else { console.error(`unknown option: ${a}`); o.help = true; o.bad = true; }
  }
  return o;
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  else { try { child.kill('SIGKILL'); } catch (e) { /* already gone */ } }
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// the profile folder may stay locked for a moment after the app has gone
async function removeDir(dir) { for (let i = 0; i < 10; i++) { try { fs.rmSync(dir, { recursive: true, force: true }); return true; } catch (e) { await sleep(500); } } console.log(`    could not remove the temporary profile ${dir}`); return false; }

// one run of the app; resolves with { ok, result, ms, code, timeout, error, tail }
async function runOnce(exe, appDir, cfg) {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-mem-'));
  const r = await new Promise((resolve) => {
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    const t0 = Date.now(); let out = '', err = '', result = null, timedOut = false, settled = false;
    let child;
    try { child = spawn(exe, [appDir, '--selftest=memtest', '--userdata=' + ud, ...cfg.args], { cwd: appDir, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false }); }
    catch (e) { resolve({ ok: false, result: null, ms: 0, code: null, timeout: false, error: 'spawn failed: ' + e.message, tail: '' }); return; }
    const done = (extra) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ ok: !!result, result, ms: Date.now() - t0, timeout: timedOut, tail: (out + err).split(/\r?\n/).filter(Boolean).slice(-12).join('\n'), ...extra }); };
    const onLine = (line) => {
      const i = line.indexOf(MARK);
      if (i >= 0) { try { result = JSON.parse(line.slice(i + MARK.length).trim()); } catch (e) { result = null; err += `\nRESULT line is not JSON: ${e.message}`; } return; }
      if (/\[mem\]|SELFTEST ERROR|\bERROR\b|\bREJECT\b/.test(line)) console.log('    ' + line.replace(/^\[renderer\]\s*/, '').slice(0, 220));
    };
    let buf = '';
    child.stdout.setEncoding('utf8'); child.stdout.on('data', (s) => { out += s; buf += s; let k; while ((k = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, k).replace(/\r$/, '')); buf = buf.slice(k + 1); } if (out.length > 4e6) out = out.slice(-1e6); });
    child.stderr.setEncoding('utf8'); child.stderr.on('data', (s) => { err += s; if (err.length > 1e6) err = err.slice(-2e5); });
    const timer = setTimeout(() => { timedOut = true; console.log(`    timeout after ${RUN_MS / 60000} min: killing the app`); killTree(child); setTimeout(() => done({ code: null, error: 'timeout' }), 3000); }, RUN_MS);
    child.on('error', (e) => done({ code: null, error: 'process error: ' + e.message }));
    child.on('close', (code) => { if (buf) onLine(buf.replace(/\r$/, '')); buf = ''; done({ code, error: result ? null : (timedOut ? 'timeout' : `no RESULT line (exit code ${code})`) }); });
  });
  await removeDir(ud);
  return r;
}

// median of numbers; objects field by field; anything else: the first value that is set
function median(vals) {
  const v = vals.filter(x => x !== null && x !== undefined);
  if (!v.length) return null;
  if (v.every(x => typeof x === 'number' && Number.isFinite(x))) { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2 * 10) / 10; }
  if (v.every(x => typeof x === 'object' && !Array.isArray(x))) { const keys = [...new Set(v.flatMap(o => Object.keys(o)))], o = {}; for (const k of keys) o[k] = median(v.map(x => x[k])); return o; }
  if (v.every(x => typeof x === 'boolean')) return v.filter(Boolean).length * 2 >= v.length;
  return v[0];
}

const cell = (x, unit = '') => (x === null || x === undefined || Number.isNaN(x) ? '-' : (typeof x === 'number' ? String(Math.round(x * 10) / 10) : String(x)) + unit);

function table(rows) {
  const head = ['config', 'mode', 'checkpoint', 'private MB', 'total MB', 'GPU-process MB', 'ledger MB', 'canvases', 'history MB', 'history steps', 'note'];
  const lines = ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|'];
  for (const { cfg, r, runs, failed } of rows) {
    if (!r) { lines.push('| ' + [cfg.name, '-', '-', ...Array(head.length - 4).fill('-'), failed || 'no result'].join(' | ') + ' |'); continue; }
    const mode = `${r.mode} (${r.W}x${r.H})`, order = Array.isArray(r.order) && r.order.length ? r.order : Object.keys(r.checks || {});
    const notes = []; if (runs > 1) notes.push(`median of ${runs}`); if (failed) notes.push(failed); if (r.error) notes.push('error: ' + r.error); if (r.mix && r.mix.failed && r.mix.failed.length) notes.push('mix: ' + r.mix.failed.length + ' step(s) failed');
    if (!order.length) { lines.push('| ' + [cfg.name, mode, '-', ...Array(head.length - 4).fill('-'), notes.join('; ').replace(/\|/g, '/').slice(0, 300) || 'no checkpoint'].join(' | ') + ' |'); continue; }
    order.forEach((name, i) => {
      const c = (r.checks || {})[name] || {}, pk = PEAKS.has(name) && c.peak ? c.peak : null;
      const mem = pk ? pk.mem || {} : c.mem || {}, gpu = pk ? pk.gpu || {} : c.gpu || {}, led = c.ledger || {};
      const ledMB = pk ? pk.ledgerMB : led.MB, ledN = pk ? pk.ledgerCount : led.count, h = c.hist || {};
      const note = [pk ? 'peak' + (pk.opMs !== null && pk.opMs !== undefined ? ', ' + pk.opMs + ' ms' : '') : '', pk && pk.error ? 'error: ' + pk.error : '', i === 0 ? notes.join('; ') : ''].filter(Boolean).join('; ');
      lines.push('| ' + [cfg.name, mode, name, cell(mem.private), cell(mem.total), cell(gpu.MB), cell(ledMB), cell(ledN), cell(h.MB), cell(h.steps), note.replace(/\|/g, '/').slice(0, 300)].join(' | ') + ' |');
    });
  }
  return lines.join('\n');
}

// --app=DIR: the older source folder gets this repo's memtest.js for the runs; its own copy (if any) is restored afterwards
function installTest(appDir) {
  if (path.resolve(appDir) === ROOT) return () => {};
  const src = path.join(ROOT, TEST_REL), dst = path.join(appDir, TEST_REL);
  if (!fs.existsSync(path.join(appDir, 'app', 'renderer', 'js'))) throw new Error(`--app=${appDir}: no app/renderer/js folder there`);
  const mine = fs.readFileSync(src), had = fs.existsSync(dst) ? fs.readFileSync(dst) : null;
  if (had && had.equals(mine)) return () => {};
  fs.writeFileSync(dst, mine); console.log(`mem-run: ${had ? 'replaced' : 'added'} ${TEST_REL} in ${appDir} for these runs`);
  return () => { try { if (had) fs.writeFileSync(dst, had); else fs.rmSync(dst, { force: true }); } catch (e) { console.log(`mem-run: could not restore ${dst}: ${e.message}`); } };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) { console.log('usage: node tools/mem-run.mjs [--only=' + CONFIGS.map(c => c.name).join(',') + '] [--repeat=N] [--app=DIR] [--out=FILE]'); process.exit(o.bad ? 1 : 0); }
  let configs = CONFIGS;
  if (o.only) { const unknown = o.only.filter(n => !CONFIGS.some(c => c.name === n)); if (unknown.length) { console.error(`unknown configuration(s): ${unknown.join(', ')}; known: ${CONFIGS.map(c => c.name).join(', ')}`); process.exit(1); } configs = CONFIGS.filter(c => o.only.includes(c.name)); }
  const exe = electronPath(); if (!exe) { console.error('Electron not found: run npm install first (expected node_modules/electron/dist/electron.exe)'); process.exit(1); }
  if (!fs.existsSync(o.app)) { console.error(`--app: no such folder: ${o.app}`); process.exit(1); }
  let restore = () => {}; try { restore = installTest(o.app); } catch (e) { console.error('mem-run: ' + e.message); process.exit(1); }
  const onSig = () => { restore(); process.exit(1); }; process.once('SIGINT', onSig);
  console.log(`mem-run: ${configs.length} configuration(s) x ${o.repeat}, one at a time (each at most ${RUN_MS / 60000} min)${o.app !== ROOT ? ', app: ' + o.app : ''}`);
  const raw = {}, rows = []; let n = 0; const total = configs.length * o.repeat;
  try {
    for (const cfg of configs) {
      raw[cfg.name] = [];
      for (let i = 0; i < o.repeat; i++) {
        n++; console.log(`[${n}/${total}] ${cfg.name}${o.repeat > 1 ? ' run ' + (i + 1) : ''}: electron . --selftest=memtest ${cfg.args.join(' ')}`);
        const r = await runOnce(exe, o.app, cfg);
        console.log(`    ${r.ok ? 'ok' : 'FAILED: ' + r.error} (${(r.ms / 1000).toFixed(1)} s)`); if (!r.ok && r.tail) console.log(r.tail.split('\n').map(l => '    | ' + l.slice(0, 200)).join('\n'));
        raw[cfg.name].push({ ok: r.ok, ms: r.ms, code: r.code, timeout: r.timeout, error: r.error || null, result: r.result });
      }
      const good = raw[cfg.name].filter(x => x.ok).map(x => x.result), bad = raw[cfg.name].filter(x => !x.ok);
      rows.push({ cfg, r: good.length ? median(good) : null, runs: good.length, failed: bad.length ? `${bad.length} run(s) failed: ${[...new Set(bad.map(b => b.error))].join(', ')}` : '' });
    }
  } finally { restore(); process.removeListener('SIGINT', onSig); }
  const md = table(rows);
  console.log('\n' + md + '\n');
  fs.mkdirSync(path.dirname(o.out), { recursive: true });
  fs.writeFileSync(o.out, JSON.stringify({ date: new Date().toISOString(), repeat: o.repeat, app: o.app === ROOT ? '.' : path.basename(o.app), configs: configs.map(c => ({ name: c.name, args: c.args })), median: Object.fromEntries(rows.map(x => [x.cfg.name, x.r])), runs: raw, table: md }, null, 2), 'utf8');
  console.log('raw results: ' + o.out);
  process.exit(rows.some(x => x.r) ? 0 : 1);
}

main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
