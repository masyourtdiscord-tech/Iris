// Iris (Kontra skin studio): Electron main process (window, native menu, file dialogs, disk access for the renderer).
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
// in the installed app the templates sit next to app.asar (asarUnpack), so Explorer can open them too
const GUNS = (() => { const p = path.join(ROOT, 'assets', 'guns'); const un = p.replace('app.asar', 'app.asar.unpacked'); return un !== p && fs.existsSync(un) ? un : p; })();
// --selftest runs the full self test; --selftest=<name> runs app/renderer/js/<name>.js (a focused check)
const ST_ARG = process.argv.find(a => a === '--selftest' || a.startsWith('--selftest=')), SELFTEST = !!ST_ARG, ST_MODE = ST_ARG ? (ST_ARG.split('=')[1] || '1') : '';
// user data lives in %APPDATA%\Iris Skin Studio; settings, brushes and backups of the old name move over once
{ const ad = app.getPath('appData'), nu = path.join(ad, 'Iris Skin Studio'), old = path.join(ad, 'Kontra Skin Studio');
  try { if (!fs.existsSync(nu) && fs.existsSync(old)) fs.cpSync(old, nu, { recursive: true, filter: (s) => !/^[\\/](Cache|Code Cache|GPUCache|Dawn\w*|GrShaderCache|ShaderCache|blob_storage|Crashpad|selftest|Local Storage|Session Storage|Network|Shared Dictionary|SharedStorage)([\\/]|$)/i.test(s.slice(old.length)) }); } catch (e) { console.warn('migrate', e.message); }
  app.setPath('userData', nu); }
// performance: use the discrete GPU on laptops, keep 2D canvases and rasterisation on the GPU even on blocklisted drivers
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('enable-accelerated-2d-canvas');
let win;

function send(cmd, arg) { if (win) win.webContents.send('menu', cmd, arg); }

let ACCEL = {}, LABELS = {};
function buildMenu() {
  // user shortcut overrides (ACCEL) and translated labels (LABELS, keyed by the Turkish label) come from the renderer
  const m = (label, cmd, accelerator, extra = {}) => ({ label: LABELS[label] || label, accelerator: cmd in ACCEL ? (ACCEL[cmd] || undefined) : accelerator, click: () => send(cmd), ...extra });
  const sep = { type: 'separator' };
  const tpl = [
    { label: 'Dosya', submenu: [
      m('Yeni Skin (silah seç)…', 'new', 'CmdOrCtrl+N'), m('Yeni Boş Resim…', 'newImage', 'CmdOrCtrl+Alt+N'), m('Aç… (proje ya da resim)', 'open', 'CmdOrCtrl+O'), sep,
      m('Kaydet', 'save', 'CmdOrCtrl+S'), m('Farklı Kaydet…', 'saveAs', 'CmdOrCtrl+Shift+S'), sep,
      m('Fotoğraf Yerleştir…', 'place', 'CmdOrCtrl+Shift+P'), sep,
      m('Dışa Aktar (skin dokuları / resim)…', 'export', 'CmdOrCtrl+E'), m('Roblox İçin Dışa Aktar (mesh + SurfaceAppearance)…', 'exportRoblox', 'CmdOrCtrl+Shift+R'), m('Resim Olarak Kaydet (PNG / JPG / WebP)…', 'exportSide', 'CmdOrCtrl+Alt+E'), sep,
      { role: 'quit', label: 'Çıkış' } ] },
    { label: 'Düzen', submenu: [
      m('Geri Al', 'undo', 'CmdOrCtrl+Z'), m('Yinele', 'redo', 'CmdOrCtrl+Shift+Z'), m('Yinele ', 'redo', 'CmdOrCtrl+Y', { visible: false }), sep,
      m('Kes', 'cut', 'CmdOrCtrl+X'), m('Kopyala', 'copy', 'CmdOrCtrl+C'), m('Yapıştır', 'paste', 'CmdOrCtrl+V'), sep,
      m('Doldur…', 'fill', 'Shift+F5'), m('Kontur (Stroke)…', 'strokeSel', null), sep,
      m('Serbest Dönüştür', 'transform', 'CmdOrCtrl+T'), { label: 'Dönüştür', submenu: [m('Perspektif (köşeleri serbest)', 'transformDistort', null), m('Çarpıtma (bük)', 'transformWarp', null), sep, m('Yatay Çevir', 'flipH', null), m('Dikey Çevir', 'flipV', null)] }, sep,
      m('Seçimden Fırça Tanımla…', 'defineBrush', null), m('Seçimden Desen Tanımla…', 'definePattern', null), sep,
      m('Fırça İçe Aktar (PNG / Photoshop .abr)…', 'importBrush', null), m('Desen İçe Aktar…', 'importPattern', null) ] },
    { label: 'Görüntü', submenu: [
      { label: 'Ayarlamalar', submenu: [
        m('Parlaklık / Kontrast…', 'adj:bc', null), m('Ton / Doygunluk…', 'adj:hs', 'CmdOrCtrl+U'), m('Düzeyler…', 'adj:levels', 'CmdOrCtrl+L'),
        m('Renk Dengesi…', 'adj:balance', 'CmdOrCtrl+B'), m('Siyah Beyaz', 'adj:bw', 'CmdOrCtrl+Shift+U'), m('Negatif', 'adj:invert', 'CmdOrCtrl+I'), m('Renk Tonu (Tint)…', 'adj:tint', null), sep,
        m('Posterleştir…', 'adj:posterize', null), m('Eşik…', 'adj:threshold', null) ] },
      { label: 'Filtre', submenu: [
        m('Gauss Bulanıklığı…', 'flt:blur', null), m('Hareket Bulanıklığı…', 'flt:motion', null), m('Keskinleştir…', 'flt:sharpen', null), m('Gürültü Ekle…', 'flt:noise', null), sep,
        m('Dalga…', 'flt:wave', null), m('Glitch…', 'flt:glitch', null), m('Pikselleştir…', 'flt:pixelate', null), m('Kabartma (Emboss)', 'flt:emboss', null), m('Kenar Bul', 'flt:edges', null), sep,
        m('Skin: Kenar Aşınması…', 'flt:wear', null), m('Skin: Kir / Eskitme…', 'flt:grime', null) ] },
      m('Katman Stili (Efektler)…', 'layerStyle', null), sep,
      m('Görüntü Boyutu…', 'imageSize', 'CmdOrCtrl+Alt+I'), m('Tuval Boyutu…', 'canvasSize', 'CmdOrCtrl+Alt+C'), sep,
      m('Bu Yüzü Diğer Yüze Aynala', 'mirrorSide', null), m('Yüz Değiştir (Sol / Sağ)', 'toggleSide', 'Tab', { registerAccelerator: false }) ] },
    { label: 'Katman', submenu: [
      m('Yeni Katman', 'layerNew', 'CmdOrCtrl+Shift+N'), m('Katmanı Çoğalt', 'layerDup', 'CmdOrCtrl+J'), m('Katmanı Sil', 'layerDel', null), sep,
      m('Yeni Grup', 'groupNew', null), m('Grupla', 'layerGroup', 'CmdOrCtrl+G'), m('Grubu Çöz', 'layerUngroup', 'CmdOrCtrl+Shift+G'), sep,
      { label: 'Katman Maskesi', submenu: [m('Maske Ekle (tümünü göster)', 'maskAdd', null), m('Seçimden Maske', 'maskFromSel', null), m('Maskeyi Düzenle / Katmana Dön', 'maskEdit', '\\', { registerAccelerator: false }), sep,
        m('Maskeyi Aç / Kapat', 'maskToggle', null), m('Maskeyi Ters Çevir', 'maskInvert', null), m('Maskeyi Uygula', 'maskApply', null), m('Maskeyi Sil', 'maskDelete', null)] },
      { label: 'Yeni Ayarlama Katmanı', submenu: [['hs', 'Ton / Doygunluk'], ['bc', 'Parlaklık / Kontrast'], ['levels', 'Düzeyler'], ['balance', 'Renk Dengesi'], ['tint', 'Renk Tonu'], ['bw', 'Siyah Beyaz'], ['invert', 'Negatif'], ['posterize', 'Posterleştir'], ['threshold', 'Eşik']].map(([k, l]) => m(l + '…', 'adjLayer:' + k, null)) }, sep,
      m('Kırpma Maskesi Oluştur / Kaldır', 'layerClip', 'CmdOrCtrl+Alt+G'), m('Aşağı Birleştir', 'layerMerge', 'CmdOrCtrl+Shift+E'), m('Görünenleri Birleştir', 'layerFlatten', null), sep,
      m('Katman Stili…', 'layerStyle', null), m('Malzeme…', 'layerMaterial', null), sep,
      m('Silah Parçalarına Ayır (dipçik, gövde, namlu…)…', 'splitParts', 'CmdOrCtrl+Shift+K'), sep,
      m('Seçimi Yeni Katmana Kopyala', 'layerViaCopy', null), m('Seçimi Yeni Katmana Kes', 'layerViaCut', 'CmdOrCtrl+Shift+J'), m('Katmanı Yukarı Al', 'layerUp', 'CmdOrCtrl+]'), m('Katmanı Aşağı Al', 'layerDown', 'CmdOrCtrl+[') ] },
    { label: 'Seç', submenu: [
      m('Tümü', 'selAll', 'CmdOrCtrl+A'), m('Seçimi Kaldır', 'selNone', 'CmdOrCtrl+D'), m('Ters Çevir', 'selInvert', 'CmdOrCtrl+Shift+I'), sep,
      m('Silahın Tamamı', 'selGun', null), m('Katman Saydamlığını Seç', 'selLayer', null), sep,
      m('Genişlet…', 'selGrow', null), m('Daralt…', 'selShrink', null), m('Yumuşat (Feather)…', 'selFeather', 'Shift+F6') ] },
    { label: 'Görünüm', submenu: [
      m('Yakınlaştır', 'zoomIn', 'CmdOrCtrl+='), m('Uzaklaştır', 'zoomOut', 'CmdOrCtrl+-'), m('Ekrana Sığdır', 'zoomFit', 'CmdOrCtrl+0'), m('%100', 'zoom100', 'CmdOrCtrl+1'), sep,
      m('Cetveller', 'viewRulers', 'CmdOrCtrl+R'), m('Kılavuzları Göster', 'viewGuides', 'CmdOrCtrl+;'), m('Izgara', 'viewGrid', "CmdOrCtrl+'"), m('Yapış (kılavuz, ızgara, kenar)', 'viewSnap', 'CmdOrCtrl+Shift+;'), m('Izgara Aralığı…', 'gridSize', null),
      m('Yeni Kılavuz…', 'guideNew', null), m('Kılavuzları Temizle', 'guideClear', null), sep,
      m('Görünümü Döndür: Sıfırla', 'viewRotReset', null), m('Görünümü 90° Sola', 'viewRotL', null), m('Görünümü 90° Sağa', 'viewRotR', null), sep,
      m('Şablon Çizgileri', 'viewLines', 'CmdOrCtrl+H'), m('Gölge (Biçim)', 'viewShade', null), m('Parça Renkleri', 'viewParts', null), m('Silah Dışını Karart', 'viewDim', null), sep,
      { label: 'Tema', submenu: [m('Orta gri (Photoshop klasik)', 'theme:medium', null), m('Koyu', 'theme:dark', null), m('Açık', 'theme:light', null)] },
      { label: 'Dil / Language', submenu: [['tr', 'Türkçe'], ['en', 'English'], ['ru', 'Русский'], ['de', 'Deutsch']].map(([c, n]) => ({ label: n, click: () => send('lang:' + c) })) }, sep,
      m('3D Önizleme', 'view3d', 'F3'), { role: 'togglefullscreen', label: 'Tam Ekran' }, { role: 'toggleDevTools', label: 'Geliştirici Araçları' } ] },
    { label: 'Yardım', submenu: [ m('Kılavuz', 'help', 'F1'), m('Klavye Kısayolları', 'shortcuts', null), m('Kısayolları Özelleştir…', 'keymap', null), sep, m('Güncellemeleri Denetle', 'checkUpdate', null), m('Şablon Klasörünü Aç', 'openGuns', null) ] },
  ];
  const tr = (items) => items.map(it => { if (it.submenu) it.submenu = tr(it.submenu); if (it.role && it.label) it.label = LABELS[it.label] || it.label; else if (it.label && !it.click && LABELS[it.label]) it.label = LABELS[it.label]; return it; });
  Menu.setApplicationMenu(Menu.buildFromTemplate(tr(tpl)));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 1000, minWidth: 1100, minHeight: 700, backgroundColor: '#1e1f22', title: 'Iris',
    icon: path.join(__dirname, 'icon.png'), show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query: SELFTEST ? { selftest: ST_MODE } : {} });
  win.once('ready-to-show', () => { if (SELFTEST) win.showInactive(); else { win.maximize(); win.show(); } });
  win.on('close', (e) => { if (win.__forceClose) return; e.preventDefault(); send('requestClose'); });
  const fileArg = process.argv.find(a => a.toLowerCase().endsWith('.kskin'));
  if (fileArg) win.webContents.once('did-finish-load', () => send('openPath', fileArg));
}

// ---------- IPC ----------
// templates whose folder is missing (e.g. a set left out of a checkout) are simply not listed
ipcMain.handle('guns:list', () => JSON.parse(fs.readFileSync(path.join(GUNS, 'index.json'), 'utf8')).filter(g => fs.existsSync(path.join(GUNS, g.id, 'meta.json'))));
ipcMain.handle('guns:meta', (_e, id) => JSON.parse(fs.readFileSync(path.join(GUNS, id, 'meta.json'), 'utf8')));
ipcMain.handle('guns:dir', () => GUNS);
ipcMain.handle('guns:model', (_e, id) => { const b = zlib.gunzipSync(fs.readFileSync(path.join(GUNS, id, 'model.bin.gz'))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });

// native dialogs get their texts translated with the interface dictionary
const L = (s) => (typeof s === 'string' && LABELS[s]) || s;
const trOpts = (o = {}) => ({ ...o, title: L(o.title), message: L(o.message), detail: L(o.detail), buttons: o.buttons && o.buttons.map(L), filters: o.filters && o.filters.map(f => ({ ...f, name: L(f.name) })) });
ipcMain.handle('dlg:open', async (_e, opts) => { const r = await dialog.showOpenDialog(win, trOpts(opts)); return r.canceled ? null : r.filePaths; });
ipcMain.handle('dlg:save', async (_e, opts) => { const r = await dialog.showSaveDialog(win, trOpts(opts)); return r.canceled ? null : r.filePath; });
ipcMain.handle('dlg:dir', async (_e, opts) => { const r = await dialog.showOpenDialog(win, { ...trOpts(opts), properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
ipcMain.handle('dlg:ask', async (_e, opts) => (await dialog.showMessageBox(win, trOpts(opts))).response);

ipcMain.handle('fs:read', (_e, p) => { const b = fs.readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
ipcMain.handle('fs:write', (_e, p, data) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.from(data)); return true; });
ipcMain.handle('fs:writeText', (_e, p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s, 'utf8'); return true; });
ipcMain.handle('fs:exists', (_e, p) => fs.existsSync(p));
ipcMain.handle('fs:delete', (_e, p) => { try { fs.rmSync(p, { force: true }); return true; } catch { return false; } });
ipcMain.handle('menu:set', (_e, accel, labels) => { ACCEL = accel || {}; LABELS = labels || {}; buildMenu(); return true; });
// ---- automatic updates (installed app only; releases on GitHub) ----
let updater = null;
function setupUpdater() { if (!app.isPackaged || SELFTEST) return; try { updater = require('electron-updater').autoUpdater; } catch { return; }
  updater.autoDownload = true; updater.autoInstallOnAppQuit = true;
  const up = (state, extra = {}) => { if (win) win.webContents.send('update', { state, ...extra }); };
  updater.on('update-available', (i) => up('available', { version: i.version })); updater.on('update-not-available', () => up('none'));
  updater.on('download-progress', (p) => up('progress', { percent: Math.round(p.percent) })); updater.on('update-downloaded', (i) => up('ready', { version: i.version })); updater.on('error', (e) => up('error', { message: String(e && e.message || e) }));
  setTimeout(() => updater.checkForUpdates().catch(() => {}), 8000); }
ipcMain.handle('update:check', async () => { if (!updater) return { state: app.isPackaged ? 'unavailable' : 'dev' }; try { const r = await updater.checkForUpdates(); return { state: 'checking', version: r && r.updateInfo && r.updateInfo.version }; } catch (e) { return { state: 'error', message: e.message }; } });
ipcMain.handle('update:install', () => { if (updater) { if (win) win.__forceClose = true; updater.quitAndInstall(); } });
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('gz:pack', (_e, s) => { const b = zlib.gzipSync(Buffer.from(s, 'utf8'), { level: 6 }); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
ipcMain.handle('gz:unpack', (_e, data) => zlib.gunzipSync(Buffer.from(data)).toString('utf8'));
ipcMain.handle('user:path', () => app.getPath('userData'));
ipcMain.handle('app:text', (_e, rel) => fs.readFileSync(path.join(__dirname, rel), 'utf8'));
ipcMain.handle('app:root', () => ROOT);
ipcMain.handle('user:readJson', (_e, name, fallback) => { const p = path.join(app.getPath('userData'), name); try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } });
ipcMain.handle('user:writeJson', (_e, name, obj) => { const p = path.join(app.getPath('userData'), name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(obj)); return true; });
ipcMain.handle('shell:open', (_e, p) => shell.openPath(p));
ipcMain.handle('win:title', (_e, t) => { if (win) win.setTitle(t); });
ipcMain.handle('win:close', () => { if (win) { win.__forceClose = true; win.close(); } });
ipcMain.handle('clip:image', () => { const { clipboard } = require('electron'); const img = clipboard.readImage(); return img.isEmpty() ? null : img.toDataURL(); });
ipcMain.handle('clip:writeImage', (_e, dataUrl) => { const { clipboard } = require('electron'); clipboard.writeImage(nativeImage.createFromDataURL(dataUrl)); return true; });
// self test: capture the window into a PNG
ipcMain.handle('test:capture', async (_e, p) => { const img = await win.webContents.capturePage(); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, img.toPNG()); return true; });
ipcMain.handle('test:done', (_e, code) => { console.log('SELFTEST DONE', code); app.exit(code || 0); });
ipcMain.on('log', (_e, ...a) => console.log('[renderer]', ...a));

app.whenReady().then(() => { buildMenu(); createWindow(); setupUpdater(); });
app.on('window-all-closed', () => app.quit());
