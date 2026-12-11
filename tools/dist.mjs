// Builds the Windows installers (NSIS + portable) with electron-builder.
//   node tools/dist.mjs            the PUBLIC build: no third-party template sets (assets/guns/cb_* is left out),
//                                  safe to upload to GitHub Releases; output in dist/
//   node tools/dist.mjs --full     a PRIVATE build that also packs the cb_ templates found on this machine. It must not be
//                                  published (those models belong to another game). Its file names end in "-Full". It updates itself like the public build: at its first start it copies its
//                                  extra templates into the user's template packs, so an update to the public build keeps them; output in dist-full/
//   --out=DIR                      another output folder (for example while the app in dist/ is running)
// The source check and the template check run first; a broken template or a swallowed line stops the build.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const full = process.argv.includes('--full'), outArg = (process.argv.find(a => a.startsWith('--out=')) || '').slice('--out='.length);
for (const check of [['tools/check-src.mjs'], ['tools/check-assets.mjs', '--quiet']]) {
  const r = spawnSync(process.execPath, [path.join(ROOT, check[0]), ...check.slice(1)], { stdio: 'inherit' });
  if (r.status !== 0) { console.error('dist: ' + check[0] + ' failed, nothing was built'); process.exit(1); }
}
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')), cfg = JSON.parse(JSON.stringify(pkg.build));
if (full) {
  cfg.files = cfg.files.filter(f => !f.includes('cb_'));
  cfg.nsis.artifactName = '${productName}-Setup-${version}-Full.${ext}'; cfg.portable.artifactName = '${productName}-${version}-Full-Portable.${ext}';
}
cfg.directories = { ...(cfg.directories || {}), output: outArg || (full ? 'dist-full' : 'dist') };
const builder = require('electron-builder');
console.log(`dist: ${full ? 'PRIVATE build with the cb_ templates (do not publish)' : 'public build'} -> ${cfg.directories.output}`);
// The effective config goes through a temp FILE. A config OBJECT is merged into package.json's "build" block instead of
// replacing it: arrays are joined, so the cb_ exclusion removed above would come back (a "full" build without the cb_
// templates) and the doubled "publish" list fails the schema check. A config file replaces the block.
const cfgFile = path.join(os.tmpdir(), `iris-dist-${process.pid}.json`); fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1));
let out; try { out = await builder.build({ projectDir: ROOT, targets: builder.Platform.WINDOWS.createTarget(['nsis', 'portable']), config: cfgFile, publish: 'never' }); } finally { fs.rmSync(cfgFile, { force: true }); }
for (const f of out) console.log('  ' + (path.relative(ROOT, f).startsWith('..') ? f : path.relative(ROOT, f)));
// the result is checked, not assumed: the public build must hold no cb_ template, the full build must hold them
const asarFile = path.join(path.resolve(ROOT, cfg.directories.output), 'win-unpacked', 'resources', 'app.asar');
if (fs.existsSync(asarFile)) {
  const cb = require('@electron/asar').listPackage(asarFile).filter(f => /[\\/]guns[\\/]cb_[^\\/]+[\\/]meta\.json$/.test(f)).length;
  console.log(`dist: ${cb} cb_ template(s) in the package`);
  if (!full && cb) { console.error('dist: the PUBLIC build contains cb_ templates. Do not publish it.'); process.exit(1); }
  if (full && !cb) { console.error('dist: the full build contains no cb_ template (none installed, or the file list is wrong).'); process.exit(1); }
}
