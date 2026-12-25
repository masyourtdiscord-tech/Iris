// Iris (Kontra skin studio): Electron main process (window, native menu, file dialogs, disk access for the renderer).
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
const os = require('node:os');
const { sysPath, withExt } = require('./ospath.js');

const ROOT = path.join(__dirname, '..');
// in the installed app the templates sit next to app.asar (asarUnpack), so Explorer can open them too
const GUNS = (() => { const p = path.join(ROOT, 'assets', 'guns'); const un = p.replace('app.asar', 'app.asar.unpacked'); return un !== p && fs.existsSync(un) ? un : p; })();
// --selftest runs the full self test; --selftest=<name> runs app/renderer/js/<name>.js (a focused check)
const ST_ARG = process.argv.find(a => a === '--selftest' || a.startsWith('--selftest=')), SELFTEST = !!ST_ARG, ST_MODE = ST_ARG ? (ST_ARG.split('=')[1] || '1') : '';
// user data lives in %APPDATA%\Iris Skin Studio; settings, brushes and backups of the old name move over once
// self tests use their own profile (the normal one + "-selftest") so they never touch the user's settings or autosave;
// --userdata=DIR picks the profile explicitly (several test runs side by side)
const UD_ARG = (process.argv.find(a => a.startsWith('--userdata=')) || '').slice('--userdata='.length).replace(/^"|"$/g, '');
{ const ad = app.getPath('appData'), nu = path.join(ad, 'Iris Skin Studio'), old = path.join(ad, 'Kontra Skin Studio');
  const ud = UD_ARG ? path.resolve(UD_ARG) : SELFTEST ? nu + '-selftest' : nu;
  if (ud === nu) try { if (!fs.existsSync(nu) && fs.existsSync(old)) fs.cpSync(old, nu, { recursive: true, filter: (s) => !/^[\\/](Cache|Code Cache|GPUCache|Dawn\w*|GrShaderCache|ShaderCache|blob_storage|Crashpad|selftest|Local Storage|Session Storage|Network|Shared Dictionary|SharedStorage)([\\/]|$)/i.test(s.slice(old.length)) }); } catch (e) { console.warn('migrate', e.message); }
  try { fs.mkdirSync(ud, { recursive: true }); } catch (e) { console.warn('userData', e.message); }
  app.setPath('userData', ud); }
// weak-PC testing: --lowend = Hafif mode without a GPU (the worst case); --nogpu = software rendering only;
// --igpu = run on the integrated GPU of a laptop; --perf=normal|hafif forces the performance mode
const LOWEND = process.argv.includes('--lowend'), NOGPU = LOWEND || process.argv.includes('--nogpu'), IGPU = process.argv.includes('--igpu');
const PERF_RAW = ((process.argv.find(a => a.startsWith('--perf=')) || '').split('=')[1] || '').toLowerCase(), PERF_ARG = PERF_RAW === 'normal' || PERF_RAW === 'hafif' ? PERF_RAW : (LOWEND ? 'hafif' : '');
if (NOGPU) app.disableHardwareAcceleration();
else {
  // performance: use the discrete GPU on laptops, keep 2D canvases and rasterisation on the GPU even on blocklisted drivers
  // (accelerated 2D canvas is Chromium's default whenever GPU compositing works; ignore-gpu-blocklist keeps it on blocklisted drivers.
  // The old enable-accelerated-2d-canvas switch no longer exists in Chromium, so it is not passed.)
  app.commandLine.appendSwitch(IGPU ? 'force_low_power_gpu' : 'force_high_performance_gpu');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
}
// where there is no usable GPU (--nogpu, or Chromium falling back after GPU crashes) WebGL runs on SwiftShader (CPU);
// Chromium 139+ no longer does that by itself, this switch keeps it (the app only shows its own local pages)
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
// self tests only: globalThis.gc in the renderer for the memory test (a js-flags value given on the command line is kept)
if (SELFTEST) { const jf = app.commandLine.getSwitchValue('js-flags') || ''; if (!/(^|\s)--expose[-_]gc(\s|$)/.test(jf)) app.commandLine.appendSwitch('js-flags', (jf ? jf + ' ' : '') + '--expose-gc'); }
// one window per profile: a second start (double-clicking a .kskin) hands its file to the running app instead of
// sharing the profile (the two would overwrite and delete each other's autosave); self tests may run side by side
// (only the installed app takes the lock: a development start with "npm start" must still open next to an installed Iris)
const LOCK = SELFTEST || !app.isPackaged || app.requestSingleInstanceLock();
if (!LOCK) app.quit();
let win;

function send(cmd, arg) { if (win && !win.isDestroyed()) win.webContents.send('menu', cmd, arg); }

// PERF_SET: the performance setting the renderer reported (auto / normal / hafif), shown as the checked radio item
let ACCEL = {}, LABELS = {}, PERF_SET = 'auto', MENU_CMDS = [];
function buildMenu() {
  // user shortcut overrides (ACCEL) and translated labels (LABELS, keyed by the Turkish label) come from the renderer
  // each accelerator is given to one item only: a user's own shortcut wins over another command's default (and over the hidden Ctrl+Y)
  const norm = (a) => String(a).toLowerCase().replace(/commandorcontrol|cmdorctrl|command|cmd|control/g, 'ctrl').split('+').sort().join('+');
  const own = {}, used = new Set(); for (const c of Object.keys(ACCEL)) if (ACCEL[c]) own[norm(ACCEL[c])] = c;
  const pick = (cmd, a) => { if (!a) return undefined; const n = norm(a); if (used.has(n) || (n in own && own[n] !== cmd)) return undefined; used.add(n); return a; };
  const m = (label, cmd, accelerator, extra = {}) => ({ label: LABELS[label] || LABELS[label.trim()] || label, accelerator: pick(cmd, cmd in ACCEL ? ACCEL[cmd] : accelerator), click: () => send(cmd), _cmd: cmd, ...extra });
  // performance radio items: the click also remembers the choice, so the check mark survives a menu rebuild even if the renderer never reports it
  const pm = (label, k) => m(label, 'perf:' + k, null, { type: 'radio', checked: PERF_SET === k, click: () => { send('perf:' + k); setImmediate(buildMenu); } });
  const sep = { type: 'separator' };
  const tpl = [
    { label: 'Dosya', submenu: [
      m('Yeni Skin (silah seç)…', 'new', 'CmdOrCtrl+N'), m('Yeni boş resim…', 'newImage', 'CmdOrCtrl+Alt+N'), m('Aç… (proje ya da resim)', 'open', 'CmdOrCtrl+O'), sep,
      m('Sonraki sekme', 'tabNext', 'CmdOrCtrl+Tab'), m('Önceki sekme', 'tabPrev', 'CmdOrCtrl+Shift+Tab'), m('Sekmeyi kapat', 'closeTab', 'CmdOrCtrl+W'), sep,
      m('Kaydet', 'save', 'CmdOrCtrl+S'), m('Farklı kaydet…', 'saveAs', 'CmdOrCtrl+Shift+S'), sep,
      m('Fotoğraf yerleştir…', 'place', 'CmdOrCtrl+Shift+P'), sep,
      m('Dışa aktar (skin dokuları / resim)…', 'export', 'CmdOrCtrl+E'), m('Aynı klasöre yeniden dışa aktar', 'exportAgain', 'CmdOrCtrl+Alt+Shift+E'), m('Tüm aşınma seviyelerini dışa aktar…', 'exportWear', null), m('Roblox için dışa aktar (mesh + SurfaceAppearance)…', 'exportRoblox', 'CmdOrCtrl+Shift+R'), m('Substance Painter için dışa aktar (.spp)…', 'exportSubstance', null), m('Resim olarak kaydet (PNG / JPG / WebP)…', 'exportSide', 'CmdOrCtrl+Alt+E'), sep,
      { role: 'quit', label: 'Çıkış' } ] },
    { label: 'Düzen', submenu: [
      m('Geri al', 'undo', 'CmdOrCtrl+Z'), m('Yinele', 'redo', 'CmdOrCtrl+Shift+Z'), m('Yinele ', 'redo', 'CmdOrCtrl+Y', { visible: false }), sep,
      m('Kes', 'cut', 'CmdOrCtrl+X'), m('Kopyala', 'copy', 'CmdOrCtrl+C'), m('Birleşik kopyala', 'copyMerged', 'CmdOrCtrl+Shift+C'), m('Yapıştır', 'paste', 'CmdOrCtrl+V'), m('Yerinde yapıştır', 'pasteInPlace', 'CmdOrCtrl+Shift+V'), m('Sil', 'del', 'Delete', { registerAccelerator: false }), sep,
      m('Doldur…', 'fill', 'Shift+F5'), m('Kontur (Stroke)…', 'strokeSel', null), sep,
      m('Serbest dönüştür', 'transform', 'CmdOrCtrl+T'), { label: 'Dönüştür', submenu: [m('Perspektif (köşeleri serbest)', 'transformDistort', null), m('Çarpıtma (bük)', 'transformWarp', null), sep, m('Yatay çevir', 'flipH', null), m('Dikey çevir', 'flipV', null)] }, sep,
      m('Seçimden fırça tanımla…', 'defineBrush', null), m('Seçimden desen tanımla…', 'definePattern', null), sep,
      m('Fırça içe aktar (PNG / Photoshop .abr)…', 'importBrush', null), m('Desen içe aktar…', 'importPattern', null) ] },
    { label: 'Görüntü', submenu: [
      { label: 'Ayarlamalar', submenu: [
        m('Parlaklık / kontrast…', 'adj:bc', null), m('Ton / doygunluk…', 'adj:hs', 'CmdOrCtrl+U'), m('Düzeyler…', 'adj:levels', 'CmdOrCtrl+L'),
        m('Renk dengesi…', 'adj:balance', 'CmdOrCtrl+B'), m('Siyah beyaz', 'adj:bw', 'CmdOrCtrl+Shift+U'), m('Negatif', 'adj:invert', 'CmdOrCtrl+I'), m('Renk tonu (Tint)…', 'adj:tint', null), sep,
        m('Posterleştir…', 'adj:posterize', null), m('Eşik…', 'adj:threshold', null) ] },
      { label: 'Filtre', submenu: [
        m('Gauss bulanıklığı…', 'flt:blur', null), m('Hareket bulanıklığı…', 'flt:motion', null), m('Keskinleştir…', 'flt:sharpen', null), m('Gürültü ekle…', 'flt:noise', null), sep,
        m('Dalga…', 'flt:wave', null), m('Glitch…', 'flt:glitch', null), m('Pikselleştir…', 'flt:pixelate', null), m('Kabartma (Emboss)', 'flt:emboss', null), m('Kenar bul', 'flt:edges', null), sep,
        m('Skin: kenar aşınması…', 'flt:wear', null), m('Skin: kir / eskitme…', 'flt:grime', null) ] },
      m('Katman stili (efektler)…', 'layerStyle', null), m('Bake (gölge ve kenar)…', 'bake', null), sep,
      m('Görüntü boyutu…', 'imageSize', 'CmdOrCtrl+Alt+I'), m('Tuval boyutu…', 'canvasSize', 'CmdOrCtrl+Alt+C'), sep,
      m('Bu yüzü diğer yüze aynala', 'mirrorSide', null), m('Dikişleri eşitle (sol / sağ kenar)…', 'seamMatch', null), m('Yüz değiştir (sol / sağ)', 'toggleSide', 'Tab', { registerAccelerator: false }) ] },
    { label: 'Katman', submenu: [
      m('Yeni katman', 'layerNew', 'CmdOrCtrl+Shift+N'), m('Katmanı çoğalt', 'layerDup', 'CmdOrCtrl+J'), m('Katmanı sil', 'layerDel', null), sep,
      m('Yeni grup', 'groupNew', null), m('Grupla', 'layerGroup', 'CmdOrCtrl+G'), m('Grubu çöz', 'layerUngroup', 'CmdOrCtrl+Shift+G'), sep,
      { label: 'Katman maskesi', submenu: [m('Maske ekle (tümünü göster)', 'maskAdd', null), m('Seçimden maske', 'maskFromSel', null), m('Maskeyi düzenle / katmana dön', 'maskEdit', '\\', { registerAccelerator: false }), sep,
        m('Maskeyi aç / kapat', 'maskToggle', null), m('Maskeyi ters çevir', 'maskInvert', null), m('Maskeyi uygula', 'maskApply', null), m('Maskeyi sil', 'maskDelete', null)] },
      { label: 'Yeni ayarlama katmanı', submenu: [['hs', 'Ton / doygunluk'], ['bc', 'Parlaklık / kontrast'], ['levels', 'Düzeyler'], ['balance', 'Renk dengesi'], ['tint', 'Renk tonu'], ['bw', 'Siyah beyaz'], ['invert', 'Negatif'], ['posterize', 'Posterleştir'], ['threshold', 'Eşik']].map(([k, l]) => ({ ...m(l + '…', 'adjLayer:' + k, null), label: LABELS[l + '…'] || (LABELS[l] ? LABELS[l] + '…' : l + '…') })) }, sep,
      m('Kırpma maskesi oluştur / kaldır', 'layerClip', 'CmdOrCtrl+Alt+G'), m('Aşağı birleştir', 'layerMerge', 'CmdOrCtrl+Shift+E'), m('Görünenleri birleştir', 'layerFlatten', null), sep,
      m('Katman stili…', 'layerStyle', null), m('Malzeme…', 'layerMaterial', null), m('Kazıma (yüzeye oy)…', 'layerEngrave', null), m('Yeni kazıma katmanı', 'engraveNew', null), sep,
      m('Silah parçalarına ayır (dipçik, gövde, namlu…)…', 'splitParts', 'CmdOrCtrl+Shift+K'), sep,
      m('Seçimi yeni katmana kopyala', 'layerViaCopy', null), m('Seçimi yeni katmana kes', 'layerViaCut', 'CmdOrCtrl+Shift+J'), m('Katmanı yukarı al', 'layerUp', 'CmdOrCtrl+]'), m('Katmanı aşağı al', 'layerDown', 'CmdOrCtrl+[') ] },
    { label: 'Seç', submenu: [
      m('Tümü', 'selAll', 'CmdOrCtrl+A'), m('Seçimi kaldır', 'selNone', 'CmdOrCtrl+D'), m('Ters çevir', 'selInvert', 'CmdOrCtrl+Shift+I'), sep,
      m('Silahın tamamı', 'selGun', null), m('Katman saydamlığını seç', 'selLayer', null), sep,
      m('Genişlet…', 'selGrow', null), m('Daralt…', 'selShrink', null), m('Yumuşat (Feather)…', 'selFeather', 'Shift+F6') ] },
    { label: 'Görünüm', submenu: [
      m('Yakınlaştır', 'zoomIn', 'CmdOrCtrl+='), m('Uzaklaştır', 'zoomOut', 'CmdOrCtrl+-'), m('Ekrana sığdır', 'zoomFit', 'CmdOrCtrl+0'), m('%100', 'zoom100', 'CmdOrCtrl+1'), sep,
      m('Cetveller', 'viewRulers', 'CmdOrCtrl+R'), m('Kılavuzları göster', 'viewGuides', 'CmdOrCtrl+;'), m('Izgara', 'viewGrid', "CmdOrCtrl+'"), m('Yapış (kılavuz, ızgara, kenar)', 'viewSnap', 'CmdOrCtrl+Shift+;'), m('Izgara aralığı…', 'gridSize', null),
      m('Yeni kılavuz…', 'guideNew', null), m('Kılavuzları temizle', 'guideClear', null), sep,
      m('Görünümü döndür: sıfırla', 'viewRotReset', null), m('Görünümü 90° sola', 'viewRotL', null), m('Görünümü 90° sağa', 'viewRotR', null), sep,
      m('Şablon çizgileri', 'viewLines', 'CmdOrCtrl+H'), m('Gölge (biçim)', 'viewShade', null), m('Parça renkleri', 'viewParts', null), m('Silah dışını karart', 'viewDim', null), sep,
      { label: 'Tema', submenu: [m('Orta gri (Photoshop klasik)', 'theme:medium', null), m('Koyu', 'theme:dark', null), m('Açık', 'theme:light', null)] },
      { label: 'Performans', submenu: [pm('Otomatik (bilgisayara göre)', 'auto'), pm('Normal (tam çözünürlük)', 'normal'), pm('Hafif (zayıf bilgisayar, yarım çözünürlük)', 'hafif'), sep, m('Performans bilgisi…', 'perfInfo', null)] },
      { label: 'Dil / Language', submenu: [['tr', 'Türkçe'], ['en', 'English'], ['ru', 'Русский'], ['de', 'Deutsch']].map(([c, n]) => ({ label: n, click: () => send('lang:' + c) })) }, sep,
      m('3D önizleme', 'view3d', 'F3'), { role: 'togglefullscreen', label: 'Tam ekran' }, { role: 'toggleDevTools', label: 'Geliştirici araçları' } ] },
    { label: 'Yardım', submenu: [ m('Kılavuz', 'help', 'F1'), m('Komut ara…', 'palette', 'CmdOrCtrl+K'), m('Klavye kısayolları', 'shortcuts', null), m('Kısayolları özelleştir…', 'keymap', null), sep, m('Güncellemeleri denetle', 'checkUpdate', null), sep, m('Şablon paketi ekle…', 'importPack', null), m('Şablon paketleri klasörünü aç', 'openPacks', null), m('Şablon klasörünü aç', 'openGuns', null) ] },
  ];
  const tr = (items) => items.map(it => { if (it.submenu) it.submenu = tr(it.submenu); if (it.role && it.label) it.label = LABELS[it.label] || it.label; else if (it.label && !it.click && LABELS[it.label]) it.label = LABELS[it.label]; return it; });
  // a broken custom shortcut must not leave the app with an old or empty menu: build once more with the default shortcuts
  /* the command palette (Komut Ara, Ctrl+K) lists every menu command with its translated label, its menu path and its shortcut */
  const items = tr(tpl), cmds = []; const walk = (list, trail) => { for (const it of list) { if (it.submenu) walk(it.submenu, [...trail, it.label]); else if (it._cmd && it.label && it.visible !== false) cmds.push({ cmd: it._cmd, label: it.label, path: trail.join(' › '), accel: it.accelerator || '' }); delete it._cmd; } }; walk(items, []); MENU_CMDS = cmds;
  try { Menu.setApplicationMenu(Menu.buildFromTemplate(items)); } catch (e) { console.warn('menu', e.message); if (Object.keys(ACCEL).length) { const keep = ACCEL; ACCEL = {}; try { buildMenu(); } finally { ACCEL = keep; } } }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 1000, minWidth: 1100, minHeight: 700, backgroundColor: '#1e1f22', title: 'Iris',
    icon: path.join(__dirname, 'icon.png'), show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  /* --testlang=de: the language a focused test (i18ntest, usertest) switches to */
  const TL = (process.argv.find(a => a.startsWith('--testlang=')) || '').slice(11);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query: SELFTEST ? { selftest: ST_MODE, ...(TL ? { testlang: TL } : {}) } : {} });
  win.once('ready-to-show', () => { if (SELFTEST) win.showInactive(); else { win.maximize(); win.show(); } });
  /* npm run dev (--watch, source only): a saved change under renderer/ reloads the page (the open work is autosaved first and offered
     back as a recovery); a change to main.js or preload.js still needs a restart */
  if (!app.isPackaged && !SELFTEST && process.argv.includes('--watch')) { let t = null;
    try { fs.watch(path.join(__dirname, 'renderer'), { recursive: true }, (_ev, f) => { if (!f || /(^|[\\/])(selftest|i18n[\\/]missing)/.test(f)) return; clearTimeout(t); t = setTimeout(() => send('devReload'), 250); }); } catch (e) { console.warn('watch', e.message); } }
  // a self test drives the page with synthetic events; a real click landing on its window closed a test dialog once, so real mouse input is ignored
  if (SELFTEST) win.setIgnoreMouseEvents(true);
  win.on('close', (e) => { if (win.__forceClose) return; e.preventDefault(); send('requestClose'); });
  win.on('closed', () => { win = null; });
  // the page process died (out of memory on a weak PC, a GPU driver crash): without this the window could never be closed
  // (requestClose goes to a dead page) and a self test would hang forever
  win.webContents.on('render-process-gone', async (_e, d) => { if (!d || d.reason === 'clean-exit') return; console.error('renderer gone', d.reason, d.exitCode);
    if (SELFTEST) { console.log('SELFTEST DONE', 1); app.exit(1); return; }
    const w = win; if (!w || w.isDestroyed()) return; w.__forceClose = true; if (!w.isVisible()) w.show();
    const r = await dialog.showMessageBox(w, { type: 'error', title: 'Iris', message: L('Iris beklenmedik biçimde durdu (bellek yetmemiş olabilir).'), detail: L('Yeniden başlatınca son otomatik yedeği geri yükleyebilirsin.'), buttons: [L('Yeniden Başlat'), L('Kapat')], defaultId: 0, cancelId: 1, noLink: true }).catch(() => ({ response: 1 }));
    if (w.isDestroyed()) return; if (r.response === 0) { w.__forceClose = false; w.webContents.reload(); } else w.close(); });
  const fileArg = kskinArg(process.argv, process.cwd());
  if (fileArg) win.webContents.once('did-finish-load', () => send('openPath', fileArg));
}
// a .kskin on the command line (Explorer double-click, or a second start); switches such as --userdata=... are skipped
function kskinArg(argv, cwd) { const a = (argv || []).slice(1).find(s => typeof s === 'string' && !s.startsWith('--') && s.toLowerCase().endsWith('.kskin')); return a ? path.resolve(cwd || process.cwd(), a) : null; }

// ---------- IPC ----------
// templates whose folder is missing (e.g. a set left out of a checkout) are simply not listed
/* Templates come from two places: the ones shipped with the app (GUNS) and template packs the user added, kept in
   <userData>\templates\<id> (Şablon paketi ekle…). Packs survive updates, so extra sets (models of other games, the
   user's own) never have to be part of a published build. A shipped template wins over a pack with the same id. */
const PACKS = () => path.join(app.getPath('userData'), 'templates');
/* the files a template needs to open (a pack missing one is not listed, instead of failing when its card is clicked) */
const TPL_FILES = ['meta.json', 'id_L.png', 'id_R.png', 'lines_L.png', 'lines_R.png', 'model.bin.gz'];
const SAFE_ID = (id) => typeof id === 'string' && /^[\w.-]{1,80}$/.test(id) && id !== '.' && id !== '..';
function packEntries() { const out = [], root = PACKS(); let names = []; try { names = fs.readdirSync(root); } catch { return out; }
  for (const id of names) { if (!SAFE_ID(id)) continue; try { const m = JSON.parse(fs.readFileSync(path.join(root, id, 'meta.json'), 'utf8'));
    if (!TPL_FILES.every(f => fs.existsSync(path.join(root, id, f)))) continue; out.push({ id, name: m.name || id, category: m.category || '', ...(m.set ? { set: m.set, setName: m.setName || m.set } : { set: 'pack', setName: 'Şablon paketleri' }), W: m.W, H: m.H, pack: true }); } catch { /* not a template folder */ } }
  return out; }
function builtinEntries() { try { return JSON.parse(fs.readFileSync(path.join(GUNS, 'index.json'), 'utf8')).filter(g => fs.existsSync(path.join(GUNS, g.id, 'meta.json'))); } catch { return []; } }
/* the folder that holds template <id>: shipped first, then the packs */
function tplRoot(id) { if (!SAFE_ID(id)) return GUNS; if (fs.existsSync(path.join(GUNS, id, 'meta.json'))) return GUNS; const p = PACKS(); return fs.existsSync(path.join(p, id, 'meta.json')) ? p : GUNS; }
ipcMain.handle('guns:list', () => { const b = builtinEntries(), ids = new Set(b.map(g => g.id)); return [...b, ...packEntries().filter(g => !ids.has(g.id))]; });
ipcMain.handle('guns:meta', (_e, id) => JSON.parse(fs.readFileSync(path.join(tplRoot(id), id, 'meta.json'), 'utf8')));
ipcMain.handle('guns:dir', (_e, id) => (id ? tplRoot(id) : GUNS));
ipcMain.handle('guns:packDir', () => { const p = PACKS(); try { fs.mkdirSync(p, { recursive: true }); } catch { /* shown as missing */ } return p; });
ipcMain.handle('guns:model', (_e, id) => { const b = zlib.gunzipSync(fs.readFileSync(path.join(tplRoot(id), id, 'model.bin.gz'))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
/* adds every template folder found in `src` (the folder itself, or its subfolders) that is not installed yet */
function importPack(src) { const res = { added: [], skipped: [], bad: 0 }; if (!src || !fs.existsSync(src)) return res;
  const have = new Set([...builtinEntries().map(g => g.id), ...packEntries().map(g => g.id)]), dst = PACKS(); fs.mkdirSync(dst, { recursive: true });
  const isTpl = (d) => TPL_FILES.every(f => fs.existsSync(path.join(d, f)));
  const dirs = isTpl(src) ? [src] : fs.readdirSync(src, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(src, e.name)).filter(isTpl);
  for (const d of dirs) { let id; try { id = JSON.parse(fs.readFileSync(path.join(d, 'meta.json'), 'utf8')).id || path.basename(d); } catch { res.bad++; continue; }
    if (!SAFE_ID(id)) { res.bad++; continue; } if (have.has(id)) { res.skipped.push(id); continue; }
    try { fs.cpSync(d, path.join(dst, id), { recursive: true }); res.added.push(id); have.add(id); } catch (e) { console.warn('pack', id, e.message); res.bad++; } }
  return res; }
ipcMain.handle('guns:importPack', (_e, src) => importPack(src));
ipcMain.handle('menu:items', () => MENU_CMDS);
/* a build that ships extra template sets (the private "full" build) copies them into the packs once, so they stay after the app updates to a build without them */
/* runs in the background after the window opens (about 50 MB the first time); meta.json is copied last, so a half-copied folder is never listed as a pack */
async function seedPacksFromBuiltin() { if (!app.isPackaged || SELFTEST) return; try { const extra = builtinEntries().filter(g => g.set); if (!extra.length) return; const dst = PACKS(); await fs.promises.mkdir(dst, { recursive: true });
  for (const g of extra) { const to = path.join(dst, g.id); if (fs.existsSync(path.join(to, 'meta.json'))) continue; await fs.promises.cp(path.join(GUNS, g.id), to, { recursive: true, filter: (s) => path.basename(s) !== 'meta.json' }); await fs.promises.copyFile(path.join(GUNS, g.id, 'meta.json'), path.join(to, 'meta.json')); } } catch (e) { console.warn('seed packs', e.message); } }

// native dialogs get their texts translated with the interface dictionary
const L = (s) => (typeof s === 'string' && LABELS[s]) || s;
const trOpts = (o0) => { const o = o0 || {}; return { ...o, title: L(o.title), message: L(o.message), detail: L(o.detail), buttons: o.buttons && o.buttons.map(L), filters: o.filters && o.filters.map(f => ({ ...f, name: L(f.name) })) }; };
/* the language check and the user walk-through (--selftest=i18ntest / usertest) open every command: native dialogs are not shown there, their translated texts are logged and the dialog counts as cancelled */
const NODLG = (kind, o, cancel) => { console.log('[i18n-dlg] ' + kind + ' ' + JSON.stringify({ title: o.title, message: o.message, detail: o.detail, buttons: o.buttons, filters: o.filters && o.filters.map(f => f.name) })); return cancel; };
const DLG_OFF = ST_MODE === 'i18ntest' || ST_MODE === 'usertest';
ipcMain.handle('dlg:open', async (_e, opts) => { if (DLG_OFF) return NODLG('open', trOpts(opts), null); const r = await dialog.showOpenDialog(win, trOpts(opts)); return r.canceled ? null : r.filePaths; });
ipcMain.handle('dlg:save', async (_e, opts) => { if (DLG_OFF) return NODLG('save', trOpts(opts), null); let o = trOpts(opts);
  /* a name typed without its extension (Linux) gets it; when that file exists the box opens again on it, so the system asks before anything is replaced */
  for (;;) { const r = await dialog.showSaveDialog(win, o); if (r.canceled) return null; const p = withExt(r.filePath, o.filters); if (p === r.filePath || !fs.existsSync(p)) return p; o = { ...o, defaultPath: p }; } });
ipcMain.handle('dlg:dir', async (_e, opts) => { if (DLG_OFF) return NODLG('dir', trOpts(opts), null); const r = await dialog.showOpenDialog(win, { ...trOpts(opts), properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
ipcMain.handle('dlg:ask', async (_e, opts) => { const o = trOpts(opts); if (DLG_OFF) return NODLG('ask', o, o.cancelId ?? Math.max(0, (o.buttons || []).length - 1)); return (await dialog.showMessageBox(win, o)).response; });

/* every path from the page goes through sysPath (ospath.js): the page joins with backslashes on every system */
ipcMain.handle('fs:read', (_e, p) => { const b = fs.readFileSync(sysPath(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
// files are written to a temp file next to the target and then renamed over it: writeFileSync empties the old file first, so a full
// disk or a crash mid-write used to destroy the previous project / autosave / settings; if the rename is refused (the target is open
// in another program) the file is written in place as before
function writeSafe(p, data, enc) { fs.mkdirSync(path.dirname(p), { recursive: true }); const tmp = p + '.' + process.pid + '.tmp';
  try { fs.writeFileSync(tmp, data, enc); } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch { } throw e; }
  try { fs.renameSync(tmp, p); } catch { try { fs.writeFileSync(p, data, enc); } finally { try { fs.rmSync(tmp, { force: true }); } catch { } } } }
ipcMain.handle('fs:write', (_e, p, data) => { writeSafe(sysPath(p), Buffer.from(data)); return true; });
ipcMain.handle('fs:writeText', (_e, p, s) => { writeSafe(sysPath(p), s, 'utf8'); return true; });
ipcMain.handle('fs:exists', (_e, p) => fs.existsSync(sysPath(p)));
ipcMain.handle('fs:delete', (_e, p) => { try { fs.rmSync(sysPath(p), { force: true }); return true; } catch { return false; } });
ipcMain.handle('menu:set', (_e, accel, labels) => { ACCEL = accel || {}; LABELS = labels || {}; buildMenu();
  if (DLG_OFF) { const out = [], walk = (items) => { for (const it of items || []) { if (it.label) out.push(it.label); if (it.submenu) walk(it.submenu.items); } }; const mm = Menu.getApplicationMenu(); if (mm) walk(mm.items); console.log('[i18n-menu] ' + JSON.stringify(out)); }
  return true; });
// the renderer reports the performance setting (auto / normal / hafif) so the Performans menu checks the right item
ipcMain.handle('menu:perf', (_e, setting) => { const k = setting && typeof setting === 'object' ? setting.setting : setting; if (!['auto', 'normal', 'hafif'].includes(k)) return false; if (k !== PERF_SET) { PERF_SET = k; buildMenu(); } return true; });
// ---- automatic updates (installed app only; releases on GitHub) ----
let updater = null;
function setupUpdater() { if (!app.isPackaged || SELFTEST) return;
  /* the private "full" build updates like the public one: its extra template sets were copied into the template packs at the first start (seedPacksFromBuiltin), so the update keeps them */
  try { updater = require('electron-updater').autoUpdater; } catch { return; }
  updater.autoDownload = true; updater.autoInstallOnAppQuit = true;
  const up = (state, extra = {}) => { if (win && !win.isDestroyed()) win.webContents.send('update', { state, ...extra }); };
  updater.on('update-available', (i) => up('available', { version: i.version })); updater.on('update-not-available', () => up('none'));
  updater.on('download-progress', (p) => up('progress', { percent: Math.round(p.percent) })); updater.on('update-downloaded', (i) => up('ready', { version: i.version })); updater.on('error', (e) => up('error', { message: String(e && e.message || e) }));
  setTimeout(() => updater.checkForUpdates().catch(() => {}), 8000); }
ipcMain.handle('update:check', async () => { if (!updater) return { state: app.isPackaged ? 'unavailable' : 'dev' }; try { const r = await updater.checkForUpdates(); return { state: 'checking', version: r && r.updateInfo && r.updateInfo.version }; } catch (e) { return { state: 'error', message: e.message }; } });
ipcMain.handle('update:install', () => { if (updater) { if (win) win.__forceClose = true; updater.quitAndInstall(); } });
ipcMain.handle('app:version', () => app.getVersion());
// hardware facts for the performance mode, and the app's memory use (all its processes) for the perf tests
// (os.cpus() can come back empty on some systems; availableParallelism never reports 0)
ipcMain.handle('sys:info', () => ({ totalmem: os.totalmem(), cpus: (os.cpus() || []).length || (os.availableParallelism ? os.availableParallelism() : 1), forcePerf: PERF_ARG, nogpu: NOGPU, igpu: IGPU }));
// getAppMetrics: memory.workingSetSize and memory.privateBytes (Windows only) are in kilobytes; a missing field counts as 0
ipcMain.handle('sys:mem', () => { const m = app.getAppMetrics() || [], kb = (p, f) => { const v = Number(p && p.memory && p.memory[f]); return Number.isFinite(v) && v > 0 ? v : 0; }, mb = (t, f = 'workingSetSize') => Math.round(m.filter(p => !t || p.type === t).reduce((a, p) => a + kb(p, f), 0) / 1024);
  return { total: mb(), renderer: mb('Tab'), gpu: mb('GPU'), browser: mb('Browser'), private: mb(null, 'privateBytes') }; });
// self tests only: shared and dedicated GPU memory (bytes) of the GPU process, from the Windows "GPU Process Memory" counters.
// typeperf first (about 1 s); its counter names are localized on non-English Windows, so CIM (Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory) is the fallback.
// Never throws: unknown values are null, and outside self tests the answer is null.
const runQuiet = (f, a) => new Promise((res) => { try { require('node:child_process').execFile(f, a, { timeout: 5000, windowsHide: true }, (err, out) => res(err ? null : String(out || ''))); } catch { res(null); } });
ipcMain.handle('sys:gpumem', async () => { if (!SELFTEST) return null;
  let pid = null; try { const g = (app.getAppMetrics() || []).find(p => p.type === 'GPU'); pid = g && Number.isInteger(g.pid) ? g.pid : null; } catch { /* no metrics */ }
  const r = { pid, shared: null, dedicated: null }; if (pid == null || process.platform !== 'win32') return r;
  try {
    /* typeperf CSV: a header row of counter paths, then one row of values; pid_<pid>* also matches longer pids, so the columns are filtered by "(pid_<pid>_" */
    const out = await runQuiet('typeperf', ['\\GPU Process Memory(pid_' + pid + '*)\\Shared Usage', '\\GPU Process Memory(pid_' + pid + '*)\\Dedicated Usage', '-sc', '1']);
    const rows = out ? out.split(/\r?\n/).filter(l => l.startsWith('"')) : [];
    if (rows.length >= 2) { const cells = (l) => l.trim().replace(/^"|"$/g, '').split('","'), hd = cells(rows[0]), vs = cells(rows[1]), mine = '(pid_' + pid + '_'; let sh = null, de = null;
      hd.forEach((c, i) => { if (!i || !c.toLowerCase().includes(mine)) return; const v = parseFloat(String(vs[i] || '').replace(',', '.')); if (!Number.isFinite(v)) return;
        if (/\\shared usage$/i.test(c)) sh = (sh || 0) + v; else if (/\\dedicated usage$/i.test(c)) de = (de || 0) + v; });
      if (sh != null && de != null) return { pid, shared: Math.round(sh), dedicated: Math.round(de) }; }
    const ps = "$s=[UInt64]0;$d=[UInt64]0;$n=0;foreach($x in @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -ErrorAction Stop)){if($x.Name -like 'pid_" + pid + "_*'){$n++;$s+=[UInt64]$x.SharedUsage;$d+=[UInt64]$x.DedicatedUsage}};if($n){[string]$s+' '+[string]$d}";
    const o2 = await runQuiet('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')]);
    const m = o2 && o2.trim().match(/^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/);
    if (m) return { pid, shared: Math.round(+m[1]), dedicated: Math.round(+m[2]) };
  } catch { /* fall through to unknown values */ }
  return r; });
ipcMain.handle('gz:pack', (_e, s) => { const b = zlib.gzipSync(Buffer.from(s, 'utf8'), { level: 6 }); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
ipcMain.handle('gz:unpack', (_e, data) => zlib.gunzipSync(Buffer.from(data)).toString('utf8'));
ipcMain.handle('user:path', () => app.getPath('userData'));
ipcMain.handle('app:text', (_e, rel) => fs.readFileSync(path.join(__dirname, rel), 'utf8'));
ipcMain.handle('app:root', () => ROOT);
ipcMain.handle('user:readJson', (_e, name, fallback) => { const p = path.join(app.getPath('userData'), name); try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } });
ipcMain.handle('user:writeJson', (_e, name, obj) => { const p = path.join(app.getPath('userData'), name); writeSafe(p, JSON.stringify(obj)); return true; });
ipcMain.handle('shell:open', (_e, p) => shell.openPath(sysPath(p)));
ipcMain.handle('win:title', (_e, t) => { if (win) win.setTitle(t); });
ipcMain.handle('win:close', () => { if (win) { win.__forceClose = true; win.close(); } });
/* Electron 45 replaced clipboard.readImage / writeImage with the asynchronous read() / write() of ClipboardItem objects (the old
   calls no longer exist, so copy and paste threw). Both forms are handled; neither handler throws: no image is null, a failed write is false. */
const clipImage = async (seen) => { const { clipboard } = require('electron');
  try {
    if (typeof clipboard.readImage === 'function') { const img = clipboard.readImage(); return img.isEmpty() ? null : img.toDataURL(); }
    for (const it of await clipboard.read()) { const types = it.types || []; seen.push(...types); const t = types.includes('image/png') ? 'image/png' : types.find(x => /^image\//.test(x)); if (!t) continue;
      const buf = Buffer.from(await (await it.getType(t)).arrayBuffer()); if (!buf.length) continue;
      if (t === 'image/png') return 'data:image/png;base64,' + buf.toString('base64');
      const img = nativeImage.createFromBuffer(buf); if (!img.isEmpty()) return img.toDataURL(); }
  } catch (e) { seen.push('image/?'); console.error('clip:image', e && e.message); }
  return null; };
/* right after a write the Windows clipboard can be held by another program (its history, for one) and reads as empty: asked again for a moment. Only text there: no waiting */
ipcMain.handle('clip:image', async () => { for (let n = 0; ; n++) { const seen = [], url = await clipImage(seen); if (url || n === 6 || (seen.length && !seen.some(t => /^image\//.test(t)))) return url; await new Promise(r => setTimeout(r, 50)); } });
ipcMain.handle('clip:writeImage', async (_e, dataUrl) => { const { clipboard, ClipboardItem } = require('electron');
  try {
    if (typeof clipboard.writeImage === 'function') { clipboard.writeImage(nativeImage.createFromDataURL(dataUrl)); return true; }
    const m = /^data:image\/png;base64,(.*)$/s.exec(String(dataUrl || '')), buf = m ? Buffer.from(m[1], 'base64') : nativeImage.createFromDataURL(dataUrl).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([buf], { type: 'image/png' }) })]); return true;
  } catch (e) { console.error('clip:writeImage', e && e.message); return false; } });
/* Cut, Copy, Paste, Undo… in the app's text boxes (the menu takes these keys). document.execCommand('paste') in the page does nothing in this Electron, so the window's own editing commands are used */
ipcMain.handle('clip:edit', (e, c) => { if (!['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'delete'].includes(c)) return false; e.sender[c](); return true; });
// self test: capture the window into a PNG
ipcMain.handle('test:capture', async (_e, p0) => { const p = sysPath(p0), img = await win.webContents.capturePage(); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, img.toPNG()); return true; });
ipcMain.handle('test:done', (_e, code) => { console.log('SELFTEST DONE', code); app.exit(code || 0); });
ipcMain.on('log', (_e, ...a) => console.log('[renderer]', ...a));

// a second start: bring this window forward and hand it the .kskin the second start was given
app.on('second-instance', (_e, argv, cwd) => { if (!win || win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); const f = kskinArg(argv, cwd); if (f) send('openPath', f); });
app.whenReady().then(() => { if (!LOCK) return; buildMenu(); createWindow(); setupUpdater(); setTimeout(seedPacksFromBuiltin, 3000); });
app.on('window-all-closed', () => app.quit());
