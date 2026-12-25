// Paths, fonts and the package check on both systems, without starting the app (npm test, dist).
//   node tools/check-paths.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { fileUrl, pathKey, fontFamily, textFont } from '../app/renderer/js/osdep.js'; import { checkPack } from './pack-check.mjs';
const require = createRequire(import.meta.url), { sysPath, withExt } = require('../app/ospath.js'); let n = 0; const eq = (a, b) => { assert.deepEqual(a, b); n++; };
// Windows: paths stay as they are
for (const p of ['C:\\a b\\skin_SOL.png', 'C:/a/b.kskin', '\\\\sunucu\\ortak\\x.png']) eq(sysPath(p, 'win32'), p);
eq(sysPath(null, 'linux'), null);
// Linux: the page's joins become real folders
eq(sysPath('/home/a b/out\\layers\\1_color.png', 'linux'), '/home/a b/out/layers/1_color.png'); eq(sysPath('/home/a/x.kskin', 'linux'), '/home/a/x.kskin');
// image URLs: the Windows ones are the old ones
const old = (p) => 'file:///' + p.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:');
for (const p of ['C:\\Users\\Ay şe\\#1.png', 'D:/x/y.png', '\\\\sunucu\\ortak\\x.png']) eq(fileUrl(p), old(p));
eq(fileUrl('/home/ay şe/#1.png'), 'file:///home/ay%20%C5%9Fe/%231.png'); eq(fileUrl('/home/a\\thumbs\\k.png'), 'file:///home/a/thumbs/k.png'); eq(new URL(fileUrl('/home/a/k.png')).pathname, '/home/a/k.png');
// the same file or not
eq(pathKey('C:/A/B.kskin', 'win32'), 'c:\\a\\b.kskin'); eq(pathKey('C:/A/B.kskin', 'win32') === pathKey('c:\\a\\b.KSKIN', 'win32'), true); eq(pathKey('/a/B.kskin', 'linux') === pathKey('/a/b.kskin', 'linux'), false); eq(pathKey('/a/b.kskin', 'linux') === pathKey('/a\\b.kskin', 'linux'), true);
// the extension the Linux save box leaves out
const F = [{ name: 'x', extensions: ['kskin'] }]; eq(withExt('C:\\a\\skin', F, 'win32'), 'C:\\a\\skin'); eq(withExt('/a/skin', F, 'linux'), '/a/skin.kskin'); eq(withExt('/a/skin.KSKIN', F, 'linux'), '/a/skin.KSKIN'); eq(withExt('/a.b/skin', F, 'linux'), '/a.b/skin.kskin'); eq(withExt('/a/v1.2', F, 'linux'), '/a/v1.2.kskin'); eq(withExt('/a/x', [{ extensions: ['*'] }], 'linux'), '/a/x');
// fonts: one name on Windows, a chain that ends in a generic family on Linux, for every font of the text tool
eq(fontFamily('Segoe UI', 'win32'), '"Segoe UI"'); eq(textFont({ italic: true, bold: true, size: 160, font: 'Bahnschrift' }, 'win32'), 'italic 700 160px "Bahnschrift"'); eq(textFont({ size: 12, font: 'Arial' }, 'linux'), '400 12px "Arial", "Liberation Sans", "Arimo", sans-serif');
const list = /k: 'font'[^[]*options: \[([^\]]+)\]/.exec(fs.readFileSync(new URL('../app/renderer/js/tools.js', import.meta.url), 'utf8'))[1].match(/'[^']+'/g).map(s => s.slice(1, -1)); eq(list.length > 10, true);
for (const f of [...list, 'Başka']) { const c = fontFamily(f, 'linux'); eq(c.startsWith(`"${f}", "`) || /", (cursive|serif|sans-serif|monospace)$/.test(c), true); eq(/, (sans-serif|serif|monospace|cursive)$/.test(c), true); }
// a real write on this system through the page's kind of path
{ const d = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-paths-')); try { const p = sysPath(d + '\\alt\\x.txt'); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, '1'); eq(fs.readdirSync(d), ['alt']); eq(fs.existsSync(path.join(d, 'alt', 'x.txt')), true); } finally { fs.rmSync(d, { recursive: true, force: true }); } }
// the page passes no path around sysPath
{ const m = fs.readFileSync(new URL('../app/main.js', import.meta.url), 'utf8'); for (const ch of ['fs:read', 'fs:write', 'fs:writeText', 'fs:exists', 'fs:delete', 'shell:open', 'test:capture']) { const i = m.indexOf(`ipcMain.handle('${ch}'`); eq(i > 0 && m.slice(i, i + 160).includes('sysPath('), true); } }
// other games' templates never get into a public package, on either system; a missing package is a failure
const pk = (files, full, here = () => 0, exists = () => true) => !!checkPack({ asarFile: 'x', list: () => files, full, here, exists }).error;
for (const s of ['\\', '/']) { const f = (id, x = 'meta.json') => s + ['assets', 'guns', id, x].join(s); eq(pk([f('ak47')], false), false); eq(pk([f('ak47'), f('cb_x')], false), true); eq(pk([f('cs13_x', 'id_L.png')], false), true);
  eq(pk([f('cb_x'), f('cs13_x')], true, () => 1), false); eq(pk([f('cb_x')], true, () => 1), true); }
eq(pk([], false, () => 0, () => false), true);
console.log(`check-paths: ${n} checks ok`);
