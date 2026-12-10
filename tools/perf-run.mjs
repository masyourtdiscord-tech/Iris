// Performance runs: starts the app once per configuration (strictly one after another) with --selftest=perftest,
// reads its "[perf] RESULT {json}" line and prints a Markdown table; raw results go to selftest/perf.json.
//   node tools/perf-run.mjs                                   all six configurations
//   node tools/perf-run.mjs --only=gpu-normal,nogpu-hafif    only these
//   node tools/perf-run.mjs --repeat=3                        three runs each, the table shows the median
// Configurations: gpu-normal, gpu-hafif, igpu-normal, igpu-hafif, nogpu-normal, nogpu-hafif.
// On a PC with one GPU the "igpu" rows run on that same GPU (Chromium only picks between two GPUs when there are two).
import fs from 'node:fs'; import path from 'node:path'; import { spawn, spawnSync } from 'node:child_process'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUN_MS = 6 * 60 * 1000, MARK = '[perf] RESULT ';
const CONFIGS = [
  { name: 'gpu-normal', gpu: 'GPU', args: ['--perf=normal'] },
  { name: 'gpu-hafif', gpu: 'GPU', args: ['--perf=hafif'] },
  { name: 'igpu-normal', gpu: 'iGPU', args: ['--perf=normal', '--igpu'] },
  { name: 'igpu-hafif', gpu: 'iGPU', args: ['--perf=hafif', '--igpu'] },
  { name: 'nogpu-normal', gpu: 'no GPU', args: ['--perf=normal', '--nogpu'] },
  { name: 'nogpu-hafif', gpu: 'no GPU', args: ['--perf=hafif', '--nogpu'] },
];

function electronPath() {
  const exe = path.join(ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
  if (fs.existsSync(exe)) return exe;
  // the electron package itself returns its binary path when required from Node
  try { const p = createRequire(import.meta.url)('electron'); if (typeof p === 'string' && fs.existsSync(p)) return p; } catch (e) { /* not installed */ }
  return null;
}

function parseArgs(argv) {
  const o = { only: null, repeat: 1, help: false };
  for (const a of argv) {
    if (a === '--help' || a === '-h') o.help = true;
    else if (a.startsWith('--only=')) o.only = a.slice(7).split(',').map(s => s.trim()).filter(Boolean);
    else if (a.startsWith('--repeat=')) o.repeat = Math.max(1, Math.min(20, parseInt(a.slice(9), 10) || 1));
    else { console.error(`unknown option: ${a}`); o.help = true; o.bad = true; }
  }
  return o;
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  else { try { child.kill('SIGKILL'); } catch (e) { /* already gone */ } }
}

// one run of the app; resolves with { ok, result, ms, code, timeout, error, tail }
function runOnce(exe, cfg) {
  return new Promise((resolve) => {
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    const t0 = Date.now(); let out = '', err = '', result = null, timedOut = false, settled = false;
    let child;
    try { child = spawn(exe, [ROOT, '--selftest=perftest', ...cfg.args], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false }); }
    catch (e) { resolve({ ok: false, result: null, ms: 0, code: null, timeout: false, error: 'spawn failed: ' + e.message, tail: '' }); return; }
    const done = (extra) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ ok: !!result, result, ms: Date.now() - t0, timeout: timedOut, tail: (out + err).split(/\r?\n/).filter(Boolean).slice(-12).join('\n'), ...extra }); };
    const onLine = (line) => {
      const i = line.indexOf(MARK);
      if (i >= 0) { try { result = JSON.parse(line.slice(i + MARK.length).trim()); } catch (e) { result = null; err += `\nRESULT line is not JSON: ${e.message}`; } return; }
      if (/\[perf\]|SELFTEST ERROR|\bERROR\b|\bREJECT\b/.test(line)) console.log('    ' + line.replace(/^\[renderer\]\s*/, '').slice(0, 220));
    };
    let buf = '';
    child.stdout.setEncoding('utf8'); child.stdout.on('data', (s) => { out += s; buf += s; let k; while ((k = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, k).replace(/\r$/, '')); buf = buf.slice(k + 1); } if (out.length > 4e6) out = out.slice(-1e6); });
    child.stderr.setEncoding('utf8'); child.stderr.on('data', (s) => { err += s; if (err.length > 1e6) err = err.slice(-2e5); });
    const timer = setTimeout(() => { timedOut = true; console.log(`    timeout after ${RUN_MS / 60000} min: killing the app`); killTree(child); setTimeout(() => done({ code: null, error: 'timeout' }), 3000); }, RUN_MS);
    child.on('error', (e) => done({ code: null, error: 'process error: ' + e.message }));
    child.on('close', (code) => { if (buf) onLine(buf.replace(/\r$/, '')); buf = ''; done({ code, error: result ? null : (timedOut ? 'timeout' : `no RESULT line (exit code ${code})`) }); });
  });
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
  const head = ['config', 'mode', 'GPU', 'open ms', 'paint fps', 'paint fps (other cache)', 'hover fps', 'hover fps (rulers + grid)', 'zoom fps', 'undo ms', 'redo ms', 'export ms', '3D update ms', 'mem painted total MB', 'mem painted private MB', 'note'];
  const lines = ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|'];
  for (const { cfg, r, runs, failed } of rows) {
    if (!r) { lines.push('| ' + [cfg.name, '-', cfg.gpu, ...Array(head.length - 4).fill('-'), failed || 'no result'].join(' | ') + ' |'); continue; }
    const gpu = (r.nogpu ? 'no GPU' : r.igpu ? 'iGPU' : 'GPU') + (r.gpu && r.gpu !== '?' ? ': ' + r.gpu : '');
    const notes = [];
    if (runs > 1) notes.push(`median of ${runs}`); if (failed) notes.push(failed);
    if (r.lightCache !== undefined) notes.push('lightCache ' + r.lightCache);
    if (r.d3 && !r.d3.ok) notes.push('3D: ' + (r.d3.error || 'failed'));
    if (r.error) notes.push('error: ' + r.error);
    const m = (r.mem && r.mem.painted) || {};
    lines.push('| ' + [cfg.name, `${r.mode} (${r.W}x${r.H})`, gpu, cell(r.openMs), cell(r.fpsPaint), cell(r.fpsPaintOtherCache), cell(r.fpsHover), cell(r.fpsHoverRulersGrid), cell(r.fpsZoom), cell(r.undoMs), cell(r.redoMs), cell(r.exportMs), cell(r.d3 && r.d3.ok ? r.d3.updateMs : null), cell(m.total), cell(m.private), notes.join('; ').replace(/\|/g, '/').slice(0, 300)].join(' | ') + ' |');
  }
  return lines.join('\n');
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) { console.log('usage: node tools/perf-run.mjs [--only=' + CONFIGS.map(c => c.name).join(',') + '] [--repeat=N]'); process.exit(o.bad ? 1 : 0); }
  let configs = CONFIGS;
  if (o.only) { const unknown = o.only.filter(n => !CONFIGS.some(c => c.name === n)); if (unknown.length) { console.error(`unknown configuration(s): ${unknown.join(', ')}; known: ${CONFIGS.map(c => c.name).join(', ')}`); process.exit(1); } configs = CONFIGS.filter(c => o.only.includes(c.name)); }
  const exe = electronPath(); if (!exe) { console.error('Electron not found: run npm install first (expected node_modules/electron/dist/electron.exe)'); process.exit(1); }
  console.log(`perf-run: ${configs.length} configuration(s) x ${o.repeat}, one at a time (each at most ${RUN_MS / 60000} min)`);
  const raw = {}, rows = []; let n = 0; const total = configs.length * o.repeat;
  for (const cfg of configs) {
    raw[cfg.name] = [];
    for (let i = 0; i < o.repeat; i++) {
      n++; console.log(`[${n}/${total}] ${cfg.name}${o.repeat > 1 ? ' run ' + (i + 1) : ''}: electron . --selftest=perftest ${cfg.args.join(' ')}`);
      const r = await runOnce(exe, cfg);
      console.log(`    ${r.ok ? 'ok' : 'FAILED: ' + r.error} (${(r.ms / 1000).toFixed(1)} s)`); if (!r.ok && r.tail) console.log(r.tail.split('\n').map(l => '    | ' + l.slice(0, 200)).join('\n'));
      raw[cfg.name].push({ ok: r.ok, ms: r.ms, code: r.code, timeout: r.timeout, error: r.error || null, result: r.result });
    }
    const good = raw[cfg.name].filter(x => x.ok).map(x => x.result), bad = raw[cfg.name].filter(x => !x.ok);
    rows.push({ cfg, r: good.length ? median(good) : null, runs: good.length, failed: bad.length ? `${bad.length} run(s) failed: ${[...new Set(bad.map(b => b.error))].join(', ')}` : '' });
  }
  const md = table(rows);
  console.log('\n' + md + '\n');
  const outDir = path.join(ROOT, 'selftest'); fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, 'perf.json');
  fs.writeFileSync(file, JSON.stringify({ date: new Date().toISOString(), repeat: o.repeat, configs: configs.map(c => ({ name: c.name, args: c.args })), median: Object.fromEntries(rows.map(x => [x.cfg.name, x.r])), runs: raw, table: md }, null, 2), 'utf8');
  console.log('raw results: ' + file);
  process.exit(rows.some(x => x.r) ? 0 : 1);
}

main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
