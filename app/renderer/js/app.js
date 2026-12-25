// Iris: application state, commands, input handling, files.
import { readPixels, $, $$, h, canvas, cloneCanvas, release, clamp, toast, dialog, confirmBox, isTyping, loadImage, imageFromBytes, mimeOf, canvasToPngBytes, fileUrl, hex2rgb, rgb2hex } from './util.js';
import { mirrorStyle } from './doc.js';
import { Doc, Layer, composeFace, flattenFace, flattenFaceAlpha, materialMap, seamOn, topPage, releaseScratch, serialize, deserialize, MATERIALS, setPatternResolver, isGroup, isAdj, isPixel, descendantIds, childrenOf, ancestorsVisible } from './doc.js';
import { ADJ_TYPES, ADJ_DEFAULTS, ADJ_FIELDS } from './adjcore.js';
import { History, beginPixels, endPixels, layerBytes } from './history.js';
import { defaultBrushes, defaultPatterns, tipFromImage, parseABR, patternFromImage, saveUserBrushes, loadUserBrushes, saveBrushOverrides, saveUserPatterns, loadUserPatterns, DEFAULT_SWATCHES } from './brushes.js';
import { combineSel, maskFromPath, invertMask, morphMask, maskBBox, maskBBoxes, selBox, padBox, rectUnion, cutOut, fillThrough, rectClip, Stroke } from './paint.js';
import { View } from './view.js';
import { drawMesh, squareToQuad, bezierPatch, gridFromQuad } from './mesh.js';
import { atlasLayout, buildAtlas, robloxObj, ROBLOX_README, ROBLOX_README_EN } from './roblox.js';
import { foldedObj } from './blenderobj.js';
import { wearMask, wearName, WEAR_STOPS } from './wear.js';
import { exportSubstanceFolder, SUBSTANCE_README, SUBSTANCE_README_EN } from './substance.js';
import { foldWeight, foldDv, foldSeams, thicknessPage } from './fold.js';
import { bakeModel, bakeCanvases } from './bake.js';
import { setLang, tr, LANGS, currentLang } from './i18n.js';
import { PERF, applyMode, setHistBudget, gpuInfo, gpuName, autoMode } from './perf.js';
import { makeTools, TOOL_ORDER, tracePath, samplePath } from './tools.js';
import { setupPanels } from './panels.js';
import { buildToolbar, buildOptions, buildColor, refreshColor, refreshRecentColors, buildBrushPanel, buildLayers, buildHistory, contextMenu } from './ui.js';
import { runAdjust, layerStyleDialog, materialDialog, brushSettingsDialog, fillDialog, helpDialog } from './adjust.js';

const api = window.api;
const ST_MODE = new URLSearchParams(location.search).get('selftest') || '', SELFTEST = !!ST_MODE;
const S = window.S = {
  doc: null, fg: '#1b1d22', bg: '#ffffff', colorTarget: 'fg', brushes: [], patterns: [], pattern: null, swatches: [...DEFAULT_SWATCHES], live: null, float: null, floatDraw: null,
  opts: {
    brush: { brushId: 'hard', size: 40, opacity: 100, flow: 100, smoothing: 15, partLock: false, blendMode: 'source-over', source: 'fg', patScale: 100, patAngle: 0, patOx: 0, patOy: 0 },
    eraser: { brushId: 'soft', size: 80, opacity: 100, flow: 100, smoothing: 10, partLock: false },
    clone: { brushId: 'soft', size: 90, opacity: 100, flow: 100, smoothing: 10, aligned: true, partLock: false },
    smudge: { brushId: 'soft', size: 70, strength: 55, smoothing: 10, partLock: false },
    dodge: { brushId: 'soft', size: 150, opacity: 35, flow: 50, smoothing: 10, partLock: false },
    burn: { brushId: 'soft', size: 150, opacity: 35, flow: 50, smoothing: 10, partLock: false },
    marquee: { shape: 'rect', op: 'new', feather: 0 }, lasso: { kind: 'free', op: 'new', feather: 0 }, wand: { mode: 'part', op: 'new', tol: 32, contig: true, all: true },
    move: { auto: false }, transform: {}, gradient: { kind: 'linear', colors: 'fgbg', opacity: 100, reverse: false, partLock: false, repeat: 1, mirror: false, noise: 0, blendMode: 'source-over' },
    bucket: { target: 'part', source: 'fg', patScale: 100, patAngle: 0, patOx: 0, patOy: 0, tol: 32, contig: true, all: false, opacity: 100 }, eyedropper: { sample: 'all', avg: '1' },
    text: { font: 'Bahnschrift', size: 140, bold: true, italic: false }, pen: { width: 8 }, shape: { kind: 'rect', fill: true, stroke: false, width: 10, radius: 40, newLayer: true }, hand: {}, zoom: {},
  },
  faceRev: { L: 0, R: 0 },
};
S.hist = new History(() => { buildHistory(S); });
S.view = new View($('#view'), $('#viewOver'), S);
S.tools = makeTools(S);
setPatternResolver((id) => (S.patterns.find(p => p.id === id) || {}).tile || null);
S.tool = S.tools.brush;

// ---------- settings ----------
let settingsTimer = null;
async function loadSettings() { if (SELFTEST) return; /* tests never depend on the user's own settings */ const st = await api.user.readJson('settings.json', null); if (!st) return; if (st.perf) S.perfSetting = st.perf; S.perfTold = !!st.perfTold; if (st.opts) for (const k of Object.keys(st.opts)) if (S.opts[k]) Object.assign(S.opts[k], st.opts[k]); if (st.fg) S.fg = st.fg; if (st.bg) S.bg = st.bg; if (st.swatches) S.swatches = st.swatches; S.recent = st.recent || []; S.view.opts = { ...S.view.opts, ...(st.view || {}) }; if (st.theme) S.theme = st.theme; if (st.gradients) S.gradients.push(...st.gradients); if (st.keymap) S.keymap = st.keymap; if (st.lang) S.lang = st.lang; if (st.ui) S.ui = { ...S.ui, ...st.ui }; if (st.hidden) S.hidden = { brushes: [...(st.hidden.brushes || [])], patterns: [...(st.hidden.patterns || [])] }; if (Array.isArray(st.favGuns)) S.favGuns = st.favGuns; if (Array.isArray(st.recentGuns)) S.recentGuns = st.recentGuns; if (Array.isArray(st.recentColors)) S.recentColors = st.recentColors; }
function setTheme(t) { S.theme = t; document.body.dataset.theme = t; S.view.themeChanged(); buildColor(S); saveSettings(); }
const settingsData = () => ({ opts: S.opts, fg: S.fg, bg: S.bg, swatches: S.swatches, recent: S.recent || [], view: S.view.opts, theme: S.theme, gradients: S.gradients.filter(g => g.user), keymap: S.keymap || null, lang: S.lang || currentLang(), perf: S.perfSetting || 'auto', perfTold: !!S.perfTold, ui: S.ui, hidden: S.hidden, favGuns: S.favGuns || [], recentGuns: S.recentGuns || [], recentColors: S.recentColors || [] });
/* Komut Ara (Ctrl+K): every menu command, searchable by its label in the interface language and by its menu path; arrows choose, Enter runs, Esc closes.
   The labels come translated from the main process (they are the menu's own), so the list is not translated again. */
async function commandPalette() {
  if (document.getElementById('palette')) return; let items = []; try { items = await api.menu.items(); } catch (e) { api.log('palette', e && e.message); }
  const norm = (s) => String(s).toLocaleLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
  const box = h('div', { id: 'palette', class: 'palette' }), inp = h('input', { type: 'text', placeholder: 'Komut ara… (ör. bulanıklık, katman, aynala)' }), list = h('div', { class: 'pl-list', 'data-noi18n': '' });
  const back = h('div', { class: 'back', style: 'place-items:start center;padding-top:12vh;z-index:80', onmousedown: (e) => { if (e.target === back) close(); } }, box);
  let shown = [], sel = 0;
  const close = () => { back.remove(); };
  const run = (it) => { close(); if (it) setTimeout(() => S.cmd(it.cmd), 30); };
  const draw = () => { const q = norm(inp.value.trim()), words = q.split(/\s+/).filter(Boolean);
    shown = items.filter(it => { const hay = norm(it.label + ' ' + it.path + ' ' + it.cmd); return words.every(w => hay.includes(w)); })
      .sort((a, b) => (words.length ? (norm(a.label).startsWith(words[0]) ? 0 : 1) - (norm(b.label).startsWith(words[0]) ? 0 : 1) : 0)).slice(0, 60);
    sel = Math.min(sel, Math.max(0, shown.length - 1)); list.innerHTML = '';
    shown.forEach((it, i) => list.append(h('div', { class: 'pl-item' + (i === sel ? ' on' : ''), onmousemove: () => { if (sel !== i) { sel = i; draw(); } }, onclick: () => run(it) },
      h('span', { class: 'pl-l' }, it.label), h('span', { class: 'pl-p' }, it.path), it.accel ? h('kbd', {}, it.accel.replace(/CmdOrCtrl|CommandOrControl/g, 'Ctrl')) : null)));
    if (!shown.length) list.append(h('div', { class: 'pl-empty' }, tr('Komut bulunamadı.')));
    const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' }); };
  inp.oninput = () => { sel = 0; draw(); };
  /* on the whole palette, not only the input: after a click in the list (its scrollbar) the keys still work */
  back.onkeydown = (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); draw(); } else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(shown[sel]); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  back.tabIndex = -1; list.onmousedown = (e) => { if (e.target === list) setTimeout(() => inp.focus(), 0); };
  box.append(inp, list); $('#modalRoot').prepend(back); draw(); inp.focus(); }
S.commandPalette = commandPalette;
/* the colour of a committed brush stroke, fill, gradient or shape (steps marked usesColor) joins the recent colours (Renk panel) */
function noteRecentColor(item) { const id = S.tool && S.tool.id; if (!item.usesColor || !['brush', 'bucket', 'gradient', 'shape'].includes(id) || S.maskTarget()) return; if (id === 'brush' && S.opts.brush.source === 'pattern') return;
  const c = String(S.fg).toLowerCase(); if ((S.recentColors || [])[0] === c) return; S.recentColors = [c, ...(S.recentColors || []).filter(x => x !== c)].slice(0, 14); saveSettings(); refreshRecentColors(S); }
/* the templates used last (home screen 'Son kullanılanlar') */
function noteRecentGun(id) { S.recentGuns = [id, ...(S.recentGuns || []).filter(x => x !== id)].slice(0, 12); saveSettings(); }
/* panel sizes the user dragged (side panel width, brushes / patterns panel height); double-click on a splitter goes back to the default */
const UI0 = { panelW: 300, brushH: 262 }; S.ui = { ...UI0 };
/* brushes and patterns the user hid from the panels (ids); S.showHidden shows them again for this session */
S.hidden = { brushes: [], patterns: [] }; S.showHidden = false; S.saveSettings = () => saveSettings();
function applyUi() { const r = document.documentElement.style, w = Math.round(clamp(S.ui.panelW || UI0.panelW, 220, Math.max(240, innerWidth * 0.6))), bh = Math.round(clamp(S.ui.brushH || UI0.brushH, 90, Math.max(120, innerHeight * 0.7)));
  r.setProperty('--panelW', w + 'px'); r.setProperty('--brushH', bh + 'px'); }
function splitter(el, axis, key) { let d = null;
  el.onpointerdown = (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that is already gone: the drag still works while over the handle */ } d = { p: axis === 'x' ? e.clientX : e.clientY, v: S.ui[key] || UI0[key] }; el.classList.add('on'); };
  el.onpointermove = (e) => { if (!d) return; const dv = (axis === 'x' ? e.clientX : e.clientY) - d.p; S.ui[key] = axis === 'x' ? d.v - dv : d.v + dv; applyUi(); };
  el.onpointerup = el.onpointercancel = () => { if (!d) return; d = null; el.classList.remove('on'); applyUi(); saveSettings(); };
  el.ondblclick = () => { S.ui[key] = UI0[key]; applyUi(); saveSettings(); }; }
function saveSettings() { if (SELFTEST) return; clearTimeout(settingsTimer); settingsTimer = setTimeout(() => api.user.writeJson('settings.json', settingsData()), 600); }
// before the window closes (or the app restarts to update): a change still waiting in the 600 ms debounce is written now
async function flushSettings() { if (SELFTEST) return; clearTimeout(settingsTimer); try { await api.user.writeJson('settings.json', settingsData()); } catch (e) { api.log('settings', e && e.message); } }
S.saveSwatches = saveSettings;

// ---------- performance mode: Normal, or Hafif for weak PCs (budgets and detection live in perf.js) ----------
// Hafif: weapon documents work at half resolution, exports are written at full size, history and 3D get smaller budgets.
async function initPerf() {
  // S.sys is always filled, even when the main process cannot answer (the app must still start)
  let sys = null; try { sys = await api.sys.info(); } catch (e) { api.log('[perf] sys.info failed', e && e.message); } sys = sys || {};
  const gpu = gpuInfo(), auto = autoMode(sys, gpu); S.sys = { ...sys, gpu, auto };
  const forced = sys.forcePerf === 'normal' || sys.forcePerf === 'hafif' ? sys.forcePerf : null;
  applyMode(forced || (SELFTEST ? 'normal' : (S.perfSetting === 'normal' || S.perfSetting === 'hafif') ? S.perfSetting : auto.mode)); setHistBudget(S.sys.totalmem);
  /* the native Performans menu shows the saved setting, or the mode a start flag forces */
  S.perfForced = forced; perfMenuSync();
  $('#stPerf').onclick = () => perfDialog(); refreshPerfStatus();
  api.log(`[perf] ${PERF.mode} | ${auto.gb.toFixed(1)} GB RAM | ${sys.cpus} cpu | ${gpu.renderer} | maxTex ${gpu.maxTex}${sys.nogpu ? ' | GPU off' : ''}`);
  // the first time the app picks Hafif by itself it says so, with the reason
  if (!SELFTEST && !forced && PERF.mode === 'hafif' && (S.perfSetting || 'auto') === 'auto' && !S.perfTold) { S.perfTold = true; saveSettings();
    setTimeout(() => toast(tr('Bu bilgisayar için Hafif mod açıldı') + ' (' + auto.reasons.map(tr).join(', ') + '). ' + tr('Görünüm → Performans menüsünden değiştirebilirsin.'), 9000), 1500); }
}
function refreshPerfStatus() { const el = $('#stPerf'); el.hidden = false; el.textContent = PERF.mode === 'hafif' ? 'Hafif mod' : 'Normal mod'; el.title = 'Performans modu (değiştirmek için tıkla)'; el.classList.toggle('on', PERF.mode === 'hafif'); }
async function perfDialog() { const s = S.sys && S.sys.auto ? S.sys : { auto: autoMode({}, {}), gpu: {} };
  const v = await dialog({ title: 'Performans', width: 580, fields: [
    { type: 'info', label: `Bu bilgisayar: ${s.auto.gb.toFixed(1)} GB RAM · ${s.cpus || '?'} işlemci çekirdeği · ${gpuName(s.gpu)}` },
    { key: 'mode', label: 'Mod', type: 'select', value: S.perfSetting || 'auto', options: [['auto', 'Otomatik (bilgisayara göre)'], ['normal', 'Normal (tam çözünürlük)'], ['hafif', 'Hafif (zayıf bilgisayar, yarım çözünürlük)']] },
    { type: 'info', label: PERF.mode === 'hafif' ? 'Şu an Hafif mod açık.' : 'Şu an Normal mod açık.' },
    { type: 'info', label: 'Hafif modda silah belgeleri yarım çözünürlükte çalışır; bellek ve işlem yükü yaklaşık dörtte bire iner. Dışa aktarılan dokular yine tam boyutta yazılır. Geri alma geçmişi ve 3D dokuları da küçülür.' }] });
  if (v) await setPerfSetting(v.mode); }
// the native Performans menu's radio mark: the saved setting, or the mode a start flag forces
const perfMenuSync = () => Promise.resolve(api.menu.perf && api.menu.perf(S.perfForced || S.perfSetting || 'auto')).catch(() => {});
async function setPerfSetting(mode) { S.perfSetting = mode; S.perfForced = null; perfMenuSync(); const want = mode === 'auto' ? (S.sys && S.sys.auto ? S.sys.auto.mode : 'normal') : mode, changed = want !== PERF.mode;
  applyMode(want); setHistBudget(S.sys && S.sys.totalmem); saveSettings(); afterPerfChange();
  /* the open weapon document is offered the conversion whenever its resolution differs from the mode's, also after an earlier "Şimdi değil" */
  const d = S.doc, mism = !!d && !d.meta.custom && d.res !== PERF.res;
  if (!changed && !mism) { toast(PERF.mode === 'hafif' ? 'Performans modu: Hafif.' : 'Performans modu: Normal.'); return; }
  if (mism) { const ok = await dialog({ title: changed ? (PERF.mode === 'hafif' ? 'Hafif moda geçildi' : 'Normal moda geçildi') : (PERF.mode === 'hafif' ? 'Hafif mod' : 'Normal mod'), ok: 'Belgeyi çevir', cancel: 'Şimdi değil', fields: [{ type: 'info', label: PERF.mode === 'hafif'
      ? 'Açık belge yarım çözünürlüğe çevrilsin mi? Geri alma geçmişi temizlenir. Çevirmezsen bu belge tam çözünürlükte kalır; yeni açılan belgeler yarım çözünürlükte çalışır.'
      : 'Açık belge tam çözünürlüğe büyütülsün mü? Geri alma geçmişi temizlenir. Büyütmek ayrıntı eklemez; bundan sonra boyananlar tam çözünürlükte olur.' }] });
    /* a failed conversion keeps its own error message on screen */
    if (ok && !(await convertDocRes())) return; }
  toast(PERF.mode === 'hafif' ? 'Hafif mod açık: belgeler yarım çözünürlükte çalışır, dışa aktarım tam boyuttadır.' : 'Normal mod açık: belgeler tam çözünürlükte çalışır.', 4500); }
S.setPerfSetting = setPerfSetting;
// after any mode change: status bar, history budget, view caches, and the 3D maps / pixel ratio of the new budget
function afterPerfChange() { refreshPerfStatus(); S.hist.trim(); buildHistory(S); S.view.invalidate(); S.view.redraw(); maps3d.rev = {};
  /* antialiasing (PERF.aa3d) is fixed when the WebGL renderer is made: a mode that flips it rebuilds the preview (reopened if it was open; 3D painting was wired to the old canvas) */
  if (P3 && !P3.recording && P3._aa !== (PERF.aa3d !== false)) { const el = $('#preview3d'), open = !el.hidden; P3.dispose(); P3 = null; p3s = null; delete maps3d.L; delete maps3d.R; maps3d.rev = {}; $('#p3paint').classList.remove('on'); $('.p3-hint').textContent = 'sol tık: döndür · sağ tık: kaydır · tekerlek: yakınlaş'; if (open) { el.hidden = true; toggle3d(true); } return; }
  if (P3) P3.resize(); S.schedule3d(); }
// tests switch the mode without dialogs: nothing is saved to the settings and the open document is not converted
S.applyPerfMode = (mode) => { applyMode(mode); setHistBudget(S.sys && S.sys.totalmem); afterPerfChange(); return PERF.mode; };
// re-open the current document at the active mode's resolution (through the project format, so everything is resampled alike); true when converted
async function convertDocRes() { const d = S.doc; if (!d || d.meta.custom) return false; if (S.float) S.commitFloat(S.float.kind === 'move' ? 'Taşı' : 'Serbest dönüştür'); toast('Belge çevriliyor…', 8000);
  // on a weak PC this takes seconds: a dimmed layer in #modalRoot blocks input like a dialog, so no edit made meanwhile is lost
  const busy = h('div', { class: 'back' }); $('#modalRoot').append(busy); let doc, extra;
  try { await new Promise(r => setTimeout(r, 30)); syncMirror();
    const json = await serialize(d, projectExtra(d));
    ({ doc, extra } = await deserialize(json, d.meta, await api.guns.dir(d.meta.id))); }
  catch (e) { console.error(e); toast(`Belge çevrilemedi: ${e.message}`, 5000); return false; } finally { busy.remove(); }
  if (S.doc !== d) return false; doc.path = d.path; doc.edits = { ...d.edits }; doc.mirrorAsked = d.mirrorAsked; doc.side = d.side;
  // once the open copy is smaller than the file on disk, saving over that file loses detail: saveProject asks first (the file itself did not change)
  doc.fileRes = d.fileRes; doc.minRes = Math.min(d.minRes ?? d.res ?? 1, doc.res ?? 1); doc.fullResSource = fullResOf(doc); applyExtra(doc, extra);
  /* the project format keeps neither the selection nor the pen path: both are carried over at the new scale; the clone source (document pixels) follows too */
  const k = extra._scale || 1, sp = (q) => q && [q[0] * k, q[1] * k];
  for (const s of ['L', 'R']) { const a = d.faces[s], b = doc.faces[s]; if (a.sel) { const c = canvas(doc.W, doc.H, 'sel'), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(a.sel, 0, 0, doc.W, doc.H); b.sel = c; b.selRev++; }
    if (a.path) b.path = { ...a.path, pts: a.path.pts.map(p => ({ ...p, x: p.x * k, y: p.y * k, hi: sp(p.hi), ho: sp(p.ho) })) }; }
  if (S.cloneSrc) S.cloneSrc = sp(S.cloneSrc); if (S.cloneOff) S.cloneOff = sp(S.cloneOff);
  setDoc(doc); doc.dirty = true; updateTitle(); return true; }
S.convertDocRes = convertDocRes;
// doc.fileRes: the resolution of the file at doc.path (res, or W against the template width; files from before res are full size)
// doc.minRes: the lowest resolution the open content went through since that file was read or written (a half size copy enlarged again has lost the detail too)
// fullResSource: saving over that file would lose detail it has
const fileResOf = (extra, doc) => doc.meta.custom ? 1 : typeof extra.res === 'number' ? extra.res : extra.W ? extra.W / doc.meta.W : 1;
const fullResOf = (doc) => !!doc.path && !doc.meta.custom && (doc.fileRes || 1) > (doc.minRes ?? doc.res ?? 1);
// what a project carries besides its layers (every save, autosave and safety copy writes the same set)
const projectExtra = (d) => ({ fg: S.fg, bg: S.bg, guides: d.guides || null, mirrorLink: d.mirrorLink ? { from: d.mirrorLink.from, to: d.mirrorLink.to } : null });
// positions follow the scale it was resampled with
function applyExtra(doc, extra) { const k = extra._scale || 1; if (extra.guides) doc.guides = { v: (extra.guides.v || []).map(x => Math.round(x * k)), h: (extra.guides.h || []).map(y => Math.round(y * k)) }; if (extra.mirrorLink) doc.mirrorLink = { from: extra.mirrorLink.from, to: extra.mirrorLink.to }; }
// a weapon map at the template's full size (Hafif mode documents are half size)
function fullSize(c, d) { if (d.meta.custom || (c.width === d.meta.W && c.height === d.meta.H)) return c; const o = canvas(d.meta.W, d.meta.H, 'export'), g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; }

// ---------- basic state helpers ----------
S.brushOf = (toolId) => { const o = S.opts[toolId] || S.opts.brush; return S.brushes.find(b => b.id === o.brushId) || S.brushes[0]; };
S.setFg = (c, fromPanel) => { S.fg = c; if (!fromPanel) refreshColor(S); else refreshSwatchesOnly(); saveSettings(); };
S.setBg = (c, fromPanel) => { S.bg = c; if (!fromPanel) refreshColor(S); else refreshSwatchesOnly(); saveSettings(); };
function refreshSwatchesOnly() { const f = $('.swatches .fg'), b = $('.swatches .bg'); if (f) { f.style.background = S.fg; b.style.background = S.bg; } }
S.swapColors = () => { [S.fg, S.bg] = [S.bg, S.fg]; refreshColor(S); saveSettings(); };
S.defaultColors = () => { S.fg = '#000000'; S.bg = '#ffffff'; refreshColor(S); saveSettings(); };
S.setTool = (id) => {
  /* a tool switched by key in the middle of a drag ends its stroke first (the shared stroke buffers would drop it) */
  if (S.tool && S.tool !== S.tools[id] && S.tool.abort) S.tool.abort();
  if (S.float && id !== 'transform') S.commitFloat(S.float.kind === 'move' ? 'Taşı' : 'Serbest dönüştür');
  if (S.tool && S.tool.id === 'lasso' && S.tool.pts) S.tool.pts = null;
  S.tool = S.tools[id]; for (const grp of TOOL_ORDER) if (Array.isArray(grp) && grp.includes(id)) S.groupPick = { ...(S.groupPick || {}), [grp[0]]: id };
  buildToolbar(S); buildOptions(S); setCursorForTool(); S.view.redraw(); if (S.brushTab === 'brush' || !S.brushTab) buildBrushPanel(S); $('#stTip').textContent = tipFor(id);
};
S.refreshOptions = () => buildOptions(S);
S.refreshLayers = () => buildLayers(S);
S.setCursor = (c) => { $('#view').style.cursor = c; };
function setCursorForTool() { const id = S.tool.id; S.setCursor(['brush', 'eraser', 'clone', 'smudge', 'dodge', 'burn'].includes(id) ? 'none' : id === 'hand' ? 'grab' : id === 'zoom' ? 'zoom-in' : id === 'move' ? 'move' : id === 'text' ? 'text' : 'crosshair'); S.hideCursor = false; }
const TIPS = { brush: 'İpucu: Ctrl + sürükle düz çizgi çeker (Shift ile 45°) · Shift + tık son noktadan düz çizgi · Alt basılı: damlalık', wand: 'İpucu: silahın bir parçasına tıkla, sadece o parça seçilir', bucket: 'İpucu: "Tüm parça" ile tek tıkla bir parçayı boya ya da desenle doldur', move: 'İpucu: Ctrl+T serbest dönüştürme', clone: 'İpucu: Alt + tık ile kaynak seç, sonra boya' };
const tipFor = (id) => TIPS[id] || '';

// ---------- idle release ----------
/* one timer: PERF.idleMs after the last activity, with no stroke (S.live), no float and no pointer drag on the canvas or the 3D model, the stroke scratch (Stroke.release) and the compose scratch (releaseScratch) are given back; the next stroke or compose allocates them again.
   Activity only moves the deadline (idleAt), so a burst of events does not re-arm the timer each time. idleCheck runs from the timer only, after the module has finished loading. */
let idleAt = 0, idleTimer = null;
function idleKick() { idleAt = performance.now(); if (!idleTimer) idleTimer = setTimeout(idleCheck, PERF.idleMs); }
function idleCheck() { idleTimer = null; const left = idleAt + PERF.idleMs - performance.now(); if (left > 1) { idleTimer = setTimeout(idleCheck, left); return; }
  if (S.live || S.float || dragging()) { idleKick(); return; } Stroke.release(); releaseScratch(); }
for (const ev of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(ev, idleKick, true);

S.commit = (item) => { if (!item) return; idleKick(); noteRecentColor(item);
  // an edit on a linked mirror face unlinks it; undo of that edit links it again, redo unlinks it again
  /* redo first brings the linked face up to date with its source (a sync still waiting on its timer would otherwise never run: the face stays as it was when an earlier step was undone); the live mirror redraws its layers in place, so the redo still writes into the layers the face shows */
  /* docWide: a step about the whole skin (wear, seam, bake), not an edit of the face on screen: the link stays and no face counts as painted */
  const ln = item.docWide ? null : breakMirrorIfTarget(), md = S.doc; if (ln) { const it = item; item = { ...it, undo() { it.undo(); md.mirrorLink = ln; refreshSideTabs(); }, redo() { if (md === S.doc && md.mirrorLink === ln) syncMirror(); md.mirrorLink = null; it.redo(); refreshSideTabs(); } }; }
  S.hist.push(item); scheduleMirror(); if (S.doc && !item.docWide) S.doc.edits[S.doc.side]++; markDirty(); buildLayers(S); S.schedule3d(); S.view.redraw(); };
// only one face painted? offer to build the other one by mirroring (asked once per moment, or on every export)
async function offerMirror(when) {
  const d = S.doc; if (!d || d.meta.custom) return; const cur = d.side, o = cur === 'L' ? 'R' : 'L';
  // when switching faces, the face we are leaving is the painted one
  const painted = when === 'switch' ? cur : (d.edits[cur] ? cur : d.edits[o] ? o : null); const empty = painted === 'L' ? 'R' : 'L';
  if (!painted || !d.edits[painted] || d.edits[empty]) return;
  if (when !== 'export' && d.mirrorAsked) return; d.mirrorAsked = true;
  const nm = (x) => (x === 'L' ? 'sol' : 'sağ');
  const ok = await dialog({ title: 'Diğer yüz boş', ok: 'Evet, aynala', cancel: 'Hayır, boş kalsın', fields: [{ type: 'info', label: `Sadece ${nm(painted)} yüzü boyadın; ${nm(empty)} yüz hâlâ boş. ${nm(painted)[0].toUpperCase() + nm(painted).slice(1)} yüzü aynalayıp ${nm(empty)} yüze de otomatik uygulayayım mı? (Yazılar ters dönmez. İstersen sonra ${nm(empty)} yüzü ayrıca düzenlersin; Geri al ile de dönebilirsin.)` }] });
  if (!ok) return; const keep = d.side; d.side = painted; await mirrorSide(false); d.side = keep; buildLayers(S); S.view.redraw();
}
S.offerMirror = offerMirror; S.__update3d = () => update3d();
// changes: counts edits, so a save that was running while the user kept painting knows the file misses them
function markDirty() { if (!S.doc) return; S.doc.dirty = true; S.doc.changes = (S.doc.changes || 0) + 1; S.faceRev[S.doc.side]++; updateTitle(); }
function updateTitle() { const d = S.doc; api.win.title((d ? `${d.dirty ? '• ' : ''}${d.path ? d.path.split(/[\\/]/).pop() : tr('Adsız skin')} — ${d.meta.name} — ` : '') + 'Iris'); }
S.histJump = (n) => { if (S.float) S.cancelFloat(); const p0 = S.hist.pos; S.hist.jump(n); afterHist(p0); };
// p0: the history position before the undo / redo; steps that only changed the selection leave the faces (3D rebuild, dirty mark) alone
function afterHist(p0) { idleKick(); const p1 = S.hist.pos, its = p0 == null ? [] : S.hist.items.slice(Math.min(p0, p1), Math.max(p0, p1)); if (!(its.length && its.every(it => it.selOnly))) { S.faceRev.L++; S.faceRev.R++; scheduleMirror(); markDirty(); } buildLayers(S); buildOptions(S); S.schedule3d(); S.view.redraw(); }

// ---------- selection with history ----------
// a selection canvas is immutable: nothing draws into a canvas that is (or was) face.sel, a change builds a new canvas and assigns it.
// So history keeps selections by reference (no copies) and never releases them; only the replaced "before" selection is memory of its own.
const selSnap = (f) => f.sel || null;
function pushSel(face, before, label) { const after = selSnap(face); const W = S.doc.W, H = S.doc.H;
  S.hist.push({ label, bytes: before ? W * H * 4 : 0, selOnly: true, undo() { face.sel = before; face.selRev++; }, redo() { face.sel = after; face.selRev++; } }); S.view.redraw(); }
S.applySel = (mask, op, label) => { const f = S.doc.face, before = selSnap(f); combineSel(f, mask, op, S.doc.W, S.doc.H); pushSel(f, before, label); };
S.setSel = (mask, label) => { const f = S.doc.face, before = selSnap(f); if (!before && !mask) return; f.sel = mask; f.selRev++; pushSel(f, before, label); };

// ---------- sampling ----------
S.flatten = () => flattenFaceAlpha(S.doc, S.doc.side);
S.sampleColor = (x, y, layerOnly, n = 1) => { const d = S.doc; const x0 = Math.floor(x - (n - 1) / 2), y0 = Math.floor(y - (n - 1) / 2); const c = canvas(n, n), g = c.getContext('2d', { willReadFrequently: true });
  if (layerOnly) g.drawImage(d.layer.canvas, -x0, -y0); else composeFace(g, d.face, d.W, d.H, [1, -x0, -y0], null, n, n);
  const p = g.getImageData(0, 0, n, n).data; let r = 0, gg = 0, b = 0, a = 0; for (let i = 0; i < p.length; i += 4) { const al = p[i + 3]; r += p[i] * al; gg += p[i + 1] * al; b += p[i + 2] * al; a += al; } if (!a) return null; return rgb2hex(r / a, gg / a, b / a); };
S.pickLayerAt = ([x, y]) => { const f = S.doc.face; for (let i = f.layers.length - 1; i >= 0; i--) { const L = f.layers[i]; if (!L.visible || L.empty || !ancestorsVisible(f.layers, L)) continue; const a = readPixels(L.canvas, Math.floor(x), Math.floor(y), 1, 1)[3]; if (a > 10 && !(L.mask && L.maskOn && !readPixels(L.mask, Math.floor(x), Math.floor(y), 1, 1)[3])) { S.select(i); return true; } } toast('Bu noktada boyalı katman yok.'); return false; };

// ---------- layers ----------
S.select = (i) => { if (S.float) S.commitFloat('Taşı'); S.doc.face.active = i; S.maskEdit = false; S.multi = null; buildLayers(S); buildOptions(S); };
// structural edits keep the whole stack plus every layer's parent / collapsed state, so undo restores groups too
// (a group's open / closed state is view state, not part of the step: undo never pops groups open or shut)
const snapFace = (f) => ({ layers: [...f.layers], active: f.active, meta: f.layers.map(l => [l, l.parent]) });
// a layer that leaves every face (deleted, replaced, a mirror thrown away) forgets the PNG Blobs of its last save, so history does not pin compressed copies; one brought back is encoded again on the next save
const dropPng = (from, to) => { const keep = new Set(to); for (const l of from) if (!keep.has(l)) { l._pngBlob = l._maskBlob = null; l._pngRev = undefined; } };
const restoreFace = (f, s) => { dropPng(f.layers, s.layers); f.layers = [...s.layers]; f.active = s.active; for (const [l, p] of s.meta) l.parent = p; };
// memory a layer step keeps by itself: the layers present on only one side of before / after (taken out: deleted, flattened, replaced; or put in: added, which history alone holds while the step is undone), so the history budget counts them
const onlyBytes = (before, after) => { const a = new Set(before), b = new Set(after); let s = 0; for (const l of a) if (!b.has(l)) s += layerBytes(l); for (const l of b) if (!a.has(l)) s += layerBytes(l); return s; };
function layerItem(face, label, before, after, beforeActive, afterActive) { return { label, bytes: onlyBytes(before, after), undo() { dropPng(face.layers, before); face.layers = [...before]; face.active = beforeActive; }, redo() { dropPng(face.layers, after); face.layers = [...after]; face.active = afterActive; } }; }
function structural(label, fn, face = S.doc.face) { const b = snapFace(face); fn(face); const a = snapFace(face); dropPng(b.layers, a.layers); S.commit({ label, bytes: onlyBytes(b.layers, a.layers), undo() { restoreFace(face, b); }, redo() { restoreFace(face, a); } }); }
// index range of a layer and (for a group) all its descendants: [start, end] inclusive, group header at end
function blockOf(f, L) { const ids = isGroup(L) ? descendantIds(f.layers, L.id) : new Set(); const end = f.layers.indexOf(L); let start = end; while (start > 0 && ids.has(f.layers[start - 1].id)) start--; return [start, end]; }
// where a new layer goes: above the active one in the same group; inside (on top) when the active layer is a group
function insertPoint(f) { const A = f.layer; if (!A) return { at: f.layers.length, parent: null }; if (isGroup(A) && !A.collapsed) return { at: f.layers.indexOf(A), parent: A.id }; return { at: f.layers.indexOf(A) + 1, parent: A.parent ?? null }; }
/* 'Katman N' with N one past the highest number in use (a new image already has 'Katman 1') */
const nextLayerName = (f) => `Katman ${f.layers.reduce((n, l) => { const m = /^Katman (\d+)$/.exec(l.name); return m ? Math.max(n, +m[1]) : n; }, 0) + 1}`;
S.addLayer = (name, draw, { label = 'Yeni katman', kind = 'pixel' } = {}) => { let L; structural(label, (f) => { const ip = insertPoint(f); L = new Layer(name || nextLayerName(f), S.doc.W, S.doc.H, kind); L.parent = ip.parent; if (draw) draw(L); L.touch(); f.layers.splice(ip.at, 0, L); f.active = ip.at; }); return L; };
/* brush material (Fırça → Malzeme): the face's visible, unlocked pixel layer of that material (marked matBrush) becomes the active one;
   without one, a layer named after the material is made above the active layer (one undo step). face: the other face for symmetry. */
S.matLayer = (type, face = S.doc.face) => { const m = MATERIALS[type]; if (!m || !S.doc) return null;
  let L = face.layers.find(l => l.matBrush === type && isPixel(l) && l.visible && !l.locked && !l.text);
  if (!L) { structural('Malzeme katmanı', (f) => { const ip = insertPoint(f); L = new Layer(m.label, S.doc.W, S.doc.H); L.parent = ip.parent; L.material = { type, ...m }; L.matBrush = type; L.touch(); f.layers.splice(ip.at, 0, L); f.active = ip.at; }, face);
    if (face === S.doc.face) toast('Malzeme katmanı açıldı; bu fırça artık oraya boyar.', 3000); }
  else if (face.layer !== L) face.active = face.layers.indexOf(L);
  if (face === S.doc.face) buildLayers(S); return L; };
/* the box shows the name as the panel does (app defaults like 'Katman 1' in the interface language); undo also gives the default name back its translation (ownName) */
S.renameLayer = async (L) => { const shown = L.ownName || L.text ? L.name : tr(L.name), v = await dialog({ title: 'Katmanı yeniden adlandır', fields: [{ key: 'n', label: 'Ad', type: 'text', value: shown }] }); if (!v || !v.n || v.n === shown) return;
  const o = { name: L.name, own: !!L.ownName }, n = v.n, set = (nm, own) => { L.name = nm; L.ownName = own; L.touch(); }; set(n, true); S.commit({ label: 'Ad değiştir', bytes: 0, undo() { set(o.name, o.own); }, redo() { set(n, true); } }); };
S.setLayerProp = (L, k, v, label) => { const old = L[k]; if (old === v) return; L[k] = v; S.pushProp(L, k, old, v, label); };
S.pushProp = (L, k, oldV, newV, label) => { L[k] = newV; L.touch(); S.commit({ label, bytes: 0, undo() { L[k] = oldV; L.touch(); }, redo() { L[k] = newV; L.touch(); } }); };
// move a layer (with its group contents) so it lands at panel row `toIdx`; `into` puts it inside that group
// a drop that changes nothing (onto itself, into its own group) records no step; `keep` is the layer that stays active (default: the moved one)
// below: under that row instead of above it (the row's whole block when it is a group)
S.moveLayer = (fromIdx, toIdx, into = null, keep = null, below = false) => { const f0 = S.doc.face, L0 = f0.layers[fromIdx], T0 = f0.layers[toIdx]; if (!L0 || !T0 || L0 === T0 || (isGroup(L0) && descendantIds(f0.layers, L0.id).has(T0.id))) return;
  // dropped on a group: on top inside it; dropped on any other row: right above (or below) that row, in the same group
  const place = (layers, L, target) => { const [s0, e0] = blockOf({ layers }, L), block = layers.splice(s0, e0 - s0 + 1), inside = into && isGroup(target); let at = layers.indexOf(target) + 1;
    if (inside) at = layers.indexOf(target); else if (below) at = blockOf({ layers }, target)[0]; layers.splice(at, 0, ...block); return inside ? target.id : (target.parent ?? null); };
  { const sim = f0.layers.slice(), par = place(sim, L0, T0); if (par === (L0.parent ?? null) && sim.every((l, k) => l === f0.layers[k])) return; }
  structural('Katman sırası', (f) => { const L = f.layers[fromIdx]; L.parent = place(f.layers, L, f.layers[toIdx]); f.active = f.layers.indexOf(keep || L); }); };
S.groupLayers = (ids = null) => { const f = S.doc.face; const sel0 = ids ? f.layers.filter(l => ids.has(l.id)) : [f.layer];
  // a layer whose group is selected too moves with that group (overlapping blocks would tear the stack apart)
  const sel = sel0.filter(l => l && !sel0.some(g => g !== l && isGroup(g) && descendantIds(f.layers, g.id).has(l.id))); if (!sel.length || !sel[0]) return;
  structural('Grupla', (ff) => { const top = sel.reduce((a, l) => Math.max(a, ff.layers.indexOf(l)), -1), parent = sel[sel.length - 1].parent ?? null;
    const blocks = sel.map(l => blockOf(ff, l)); const moved = []; for (const [a, b] of blocks.sort((x, y) => y[0] - x[0])) moved.unshift(...ff.layers.splice(a, b - a + 1));
    const G = new Layer('Grup ' + (ff.layers.filter(isGroup).length + 1), S.doc.W, S.doc.H, 'group'); G.parent = parent; for (const l of sel) l.parent = G.id;
    const at = Math.min(ff.layers.length, Math.max(0, top - moved.length + 1)); ff.layers.splice(at, 0, ...moved, G); ff.active = ff.layers.indexOf(G); }); };
S.ungroup = (G) => { if (!G || !isGroup(G)) return; structural('Grubu çöz', (f) => { for (const l of f.layers) if (l.parent === G.id) l.parent = G.parent ?? null; const i = f.layers.indexOf(G); f.layers.splice(i, 1); f.active = Math.max(0, i - 1); }); };
// masks
const maskPseudo = (L) => ({ canvas: L.mask, ctx: L.mask.getContext('2d'), lockAlpha: false, locked: L.locked, visible: true, text: null, touch() { L.touch(); }, get rev() { return L.rev; } });
S.maskTarget = () => { const L = S.doc && S.doc.layer; return S.maskEdit && L && L.mask ? maskPseudo(L) : null; };
S.addMask = (fromSel) => { const d = S.doc, L = d.layer; if (!L) return; if (L.mask) { toast('Bu katmanın zaten maskesi var.'); return; } const sel = d.face.sel;
  L.addMask(!fromSel, fromSel && sel ? sel : null); const m = L.mask; S.maskEdit = true; S.commit({ label: fromSel ? 'Seçimden maske' : 'Maske ekle', bytes: d.W * d.H * 4, undo() { L.mask = null; L.touch(); S.maskEdit = false; }, redo() { L.mask = m; L.touch(); } });
  toast('Maske eklendi. Siyah boyarsan gizler, beyaz boyarsan geri getirir.'); buildOptions(S); };
S.maskOp = (op) => { const d = S.doc, L = d.layer; if (!L || !L.mask) { toast('Bu katmanda maske yok.'); return; } const m = L.mask;
  if (op === 'toggle') { S.setLayerProp(L, 'maskOn', !L.maskOn, L.maskOn ? 'Maskeyi kapat' : 'Maskeyi aç'); return; }
  if (op === 'delete') { S.maskEdit = false; S.commit({ label: 'Maskeyi sil', bytes: m.width * m.height * 4, undo() { L.mask = m; L.touch(); }, redo() { L.mask = null; L.touch(); } }); L.mask = null; L.touch(); buildLayers(S); return; }
  if (op === 'invert') { const tok = beginPixels(maskPseudo(L)); const g = m.getContext('2d'), c = cloneCanvas(m); g.clearRect(0, 0, m.width, m.height); g.fillStyle = '#fff'; g.fillRect(0, 0, m.width, m.height); g.globalCompositeOperation = 'destination-out'; g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-over'; L.touch(); S.commit(endPixels(tok, 'Maskeyi ters çevir')); return; }
  if (op === 'apply') { if (!isPixel(L)) return; const tok = beginPixels(L); const g = L.ctx; g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0); g.globalCompositeOperation = 'source-over'; const pix = endPixels(tok, 'Maskeyi uygula'); L.mask = null; L.touch(); S.maskEdit = false;
    S.commit({ label: 'Maskeyi uygula', bytes: pix.bytes + m.width * m.height * 4, undo() { pix.undo(); L.mask = m; L.touch(); }, redo() { pix.redo(); L.mask = null; L.touch(); }, drop() { if (pix.drop) pix.drop(); } }); return; }
  if (op === 'select') S.setSel(cloneCanvas(m), 'Maskeyi seç');
};
// adjustment layers (non-destructive): created with live preview, double-click to edit
S.newAdjLayer = async (type) => { const T = ADJ_TYPES.find(a => a[0] === type); if (!T) return; const L = S.addLayer(T[1], null, { label: 'Ayarlama katmanı: ' + T[1], kind: 'adj' }); L.adj = { type, v: { ...ADJ_DEFAULTS[type] } }; L.touch(); if ((ADJ_FIELDS[type] || []).length) await S.editAdj(L, true); };
S.editAdj = async (L, fresh = false) => { const a = L.adj, old = JSON.parse(JSON.stringify(a)); const fields = (ADJ_FIELDS[a.type] || []).map(([k, label, mn, mx]) => mn === 'color' ? { key: k, label, type: 'color', value: a.v[k] } : { key: k, label, type: 'range', min: mn, max: mx, value: a.v[k] });
  if (!fields.length) return; const v = await dialog({ title: tr((ADJ_TYPES.find(t => t[0] === a.type) || [, ''])[1]) + ' ' + tr('(ayarlama katmanı)'), fields, onChange: (vv) => { L.adj = { type: a.type, v: { ...a.v, ...vv } }; L.touch(); S.view.redraw(); S.faceRev[S.doc.side]++; S.schedule3d(); } });
  if (!v) { L.adj = old; L.touch(); S.view.redraw(); if (fresh) S.cmd('undo'); return; } const neu = { type: a.type, v: { ...a.v, ...v } }; if (!fresh) S.pushProp(L, 'adj', old, neu, 'Ayarlamayı düzenle'); else { L.adj = neu; L.touch(); } };S.rasterize = (L) => { if (!L.text) return; const t = L.text; S.commit({ label: 'Rasterleştir', bytes: 0, undo() { L.text = t; }, redo() { L.text = null; } }); L.text = null; buildLayers(S); };
// a layer mirrored for the other face; text stays readable (re-typed at the mirrored place instead of flipped)
function mirroredCopy(L, name) { const d = S.doc, n = new Layer(name, d.W, d.H, L.kind || 'pixel');
  Object.assign(n, { visible: L.visible, opacity: L.opacity, blend: L.blend, clip: L.clip, lockAlpha: L.lockAlpha, material: { ...L.material }, style: mirrorStyle(L.style), adj: L.adj ? JSON.parse(JSON.stringify(L.adj)) : null, collapsed: L.collapsed, parent: L.parent, maskOn: L.maskOn, ownName: L.ownName, noWear: !!L.noWear, matBrush: L.matBrush, bake: L.bake });
  if (L.mask) { n.addMask(false); const mg = n.mask.getContext('2d'); mg.translate(d.W, 0); mg.scale(-1, 1); mg.drawImage(L.mask, 0, 0); mg.setTransform(1, 0, 0, 1, 0, 0); n.maskOn = L.maskOn; }
  if (!isPixel(L)) return n;
  if (L.text) { mirrorText(n, L); return n; }
  if (L.empty) return n;   /* an empty layer's mirror stays empty (no canvas) */
  n.ctx.translate(d.W, 0); n.ctx.scale(-1, 1); n.ctx.drawImage(L.canvas, 0, 0); n.ctx.setTransform(1, 0, 0, 1, 0, 0); return n; }
// the text of L, re-typed on n at the mirrored place (readable, not flipped)
function mirrorText(n, L) { const d = S.doc, t = L.text, g = n.ctx; g.setTransform(1, 0, 0, 1, 0, 0); g.font = `${t.italic ? 'italic ' : ''}${t.bold ? '700 ' : '400 '}${t.size}px "${t.font}"`; try { g.letterSpacing = (t.spacing || 0) + 'px'; } catch (e) { }
  const w = Math.max(...String(t.str).split('\n').map(s => g.measureText(s).width)); const left = t.align === 'center' ? t.x - w / 2 : t.align === 'right' ? t.x - w : t.x; const nl = d.W - (left + w);
  n.text = { ...t, x: t.align === 'center' ? nl + w / 2 : t.align === 'right' ? nl + w : nl }; if (t.path) n.text.path = t.path.map(([x, y]) => [d.W - x, y]).reverse(); renderText(n); }
// the live mirror redraws an existing mirror layer n from its source L in place: n keeps its identity, so history items (mirrorSide's layer list, a redo of an edit made on the linked face) keep pointing at the layer the document shows
// a mask that L dropped is only unhooked, not released: a step still in history may draw into it again
/* blank pixels and default drawing state, as on the new canvas mirroredCopy would make */
const blankCtx = (g, c) => { if (g.reset) g.reset(); else { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.shadowBlur = 0; g.shadowColor = 'rgba(0,0,0,0)'; g.clearRect(0, 0, c.width, c.height); } };
function mirrorInto(n, L) { const d = S.doc;
  if (L.mask) { if (!n.mask) n.addMask(false); const mg = n.mask.getContext('2d'); blankCtx(mg, n.mask); mg.translate(d.W, 0); mg.scale(-1, 1); mg.drawImage(L.mask, 0, 0); mg.setTransform(1, 0, 0, 1, 0, 0); }
  else if (n.mask) n.mask = null;
  if (isPixel(L) && L.empty && !L.text) { n.text = null; n.canvas = null; }   /* the source has no pixels: the mirror drops its canvas too */
  else if (isPixel(L)) { const g = n.ctx; blankCtx(g, n.canvas);
    if (L.text) mirrorText(n, L); else { n.text = null; g.translate(d.W, 0); g.scale(-1, 1); g.drawImage(L.canvas, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); } }
  n.touch(); }
S.copyLayerToOtherSide = (L) => { if (!isPixel(L)) { toast('Bu işlem piksel katmanları için.'); return; } const d = S.doc, o = d.side === 'L' ? 'R' : 'L', of = d.faces[o]; const n = mirroredCopy(L, L.name + ' (aynalı)'); n.clip = false; n.parent = null;
  // the other face is a linked mirror of this one: the next sync would throw the copy away, so that face becomes independent here
  const link = d.mirrorLink && d.mirrorLink.to === o ? d.mirrorLink : null; if (link) { syncMirror(); d.mirrorLink = null; refreshSideTabs(); }
  const before = [...of.layers], ba = of.active; of.layers.push(n); of.active = of.layers.length - 1;
  const it = layerItem(of, 'Diğer yüze kopyala', before, [...of.layers], ba, of.active); S.commit(link ? { ...it, undo() { it.undo(); d.mirrorLink = link; refreshSideTabs(); }, redo() { if (d === S.doc && d.mirrorLink === link) syncMirror(); it.redo(); d.mirrorLink = null; refreshSideTabs(); } } : it); d.edits[o]++; S.faceRev[o]++; toast(`Katman ${o === 'L' ? 'sol' : 'sağ'} yüze aynalanarak kopyalandı.`); };

// text layers
function renderText(L) { const t = L.text, g = L.ctx; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, L.canvas.width, L.canvas.height);
  g.font = `${t.italic ? 'italic ' : ''}${t.bold ? '700 ' : '400 '}${t.size}px "${t.font}"`; g.textBaseline = 'top'; g.textAlign = t.align || 'left'; g.fillStyle = t.color; try { g.letterSpacing = (t.spacing || 0) + 'px'; } catch (e) { }
  if (t.path && t.path.length > 1) { drawTextOnPath(g, t); try { g.letterSpacing = '0px'; } catch (e) { } L.touch(); return; }
  const lines = String(t.str).split('\n'); lines.forEach((ln, i) => g.fillText(ln, t.x, t.y + i * t.size * (t.lh || 1.15))); try { g.letterSpacing = '0px'; } catch (e) { } L.touch(); }
// letters placed one by one along the path, sitting on it, rotated with it
function drawTextOnPath(g, t) { const P = t.path, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const total = cum[cum.length - 1];
  const str = String(t.str).replace(/\n/g, ' '), sp = t.spacing || 0; g.textBaseline = 'alphabetic'; g.textAlign = 'center'; try { g.letterSpacing = '0px'; } catch (e) { }
  const ws = [...str].map(ch => g.measureText(ch).width + sp), len = ws.reduce((a, b) => a + b, 0); let d = t.align === 'center' ? (total - len) / 2 : t.align === 'right' ? total - len : (t.offset || 0);
  const at = (dist) => { let i = 1; while (i < cum.length - 1 && cum[i] < dist) i++; const seg = cum[i] - cum[i - 1] || 1, k = Math.max(0, Math.min(1, (dist - cum[i - 1]) / seg)); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k, Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0])]; };
  [...str].forEach((ch, k) => { const mid = d + ws[k] / 2; if (mid >= 0 && mid <= total) { const [x, y, a] = at(mid); g.save(); g.translate(x, y); g.rotate(a); g.fillText(ch, 0, -(t.rise || 0)); g.restore(); } d += ws[k]; }); }
async function textDialog(t) {
  const ta = h('textarea', { style: 'width:100%;height:90px;background:#1b1c1f;color:#fff;border:1px solid #3d4046;border-radius:4px;padding:6px;font-size:15px' }); ta.value = t.str;
  const v = await dialog({ title: 'Metin', width: 560, body: ta, fields: [
    { key: 'font', label: 'Yazı tipi', type: 'select', value: t.font, options: S.tools.text.opts[0].options }, { key: 'size', label: 'Boyut (px)', type: 'number', value: t.size, min: 4, max: 3000 },
    { key: 'color', label: 'Renk', type: 'color', value: t.color }, { key: 'bold', label: 'Kalın', type: 'check', value: t.bold }, { key: 'italic', label: 'İtalik', type: 'check', value: t.italic },
    { key: 'spacing', label: 'Harf aralığı (px)', type: 'number', value: t.spacing || 0, min: -200, max: 400 }, { key: 'align', label: 'Hizalama', type: 'select', value: t.align || 'left', options: [['left', 'Sol'], ['center', 'Orta'], ['right', 'Sağ']] }] });
  if (!v) return null; return { ...t, ...v, str: ta.value };
}
// a default that is a pixel size follows the document (Hafif documents are half size), like the filter dialogs; a value the user set stays as it is
const pxDoc = (x) => Math.max(1, Math.round(x * ((S.doc && S.doc.res) || 1)));
const TEXT_SIZE0 = S.opts.text.size, textSize = () => S.opts.text.size === TEXT_SIZE0 ? Math.max(4, pxDoc(TEXT_SIZE0)) : S.opts.text.size;
S.newText = async (x, y) => { const o = S.opts.text; const t = await textDialog({ str: 'KONTRA', font: o.font, size: textSize(), color: S.fg, bold: o.bold, italic: o.italic, spacing: 0, align: 'left', x, y }); if (!t || !t.str.trim()) return;
  S.addLayer(t.str.split('\n')[0].slice(0, 24), (L) => { L.text = t; renderText(L); }, { label: 'Metin' }); };
S.editText = async (L) => { const t = await textDialog(L.text); if (!t) return; const tok = beginPixels(L), old = L.text; L.text = t; renderText(L); const it = endPixels(tok, 'Metni düzenle'); S.commit({ ...it, undo() { it.undo(); L.text = old; }, redo() { it.redo(); L.text = t; } }); };
S.hitText = (L, x, y) => !L.empty && readPixels(L.canvas, Math.floor(x), Math.floor(y), 1, 1)[3] > 0;

// ---------- floating content (move / free transform) ----------
// moving a group: every pixel layer (and mask) inside it shifts together
S.beginGroupMove = () => { const d = S.doc, f = d.face, G = d.layer, ids = isGroup(G) ? descendantIds(f.layers, G.id) : new Set(); ids.add(G.id);
  const items = []; for (const l of f.layers) if (ids.has(l.id)) { if (isPixel(l)) items.push({ l, key: 'canvas', snap: cloneCanvas(l.canvas, 'hist') }); if (l.mask) items.push({ l, key: 'mask', snap: cloneCanvas(l.mask, 'hist') }); }
  if (!items.length) { toast('Grupta taşınacak piksel yok.'); return null; } return { items, dx: 0, dy: 0 }; };
S.updateGroupMove = (gm, dx, dy) => { if (dx === gm.dx && dy === gm.dy) return; gm.dx = dx; gm.dy = dy; for (const it of gm.items) { const c = it.l[it.key], g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.drawImage(it.snap, dx, dy); it.l.touch(); } S.view.redraw(); };
/* the move tool forgets gm right after this call, so the snapshots belong to this function: released when nothing moved, handed to the history step otherwise */
S.endGroupMove = (gm) => { if (!gm.dx && !gm.dy) { release(...gm.items.map(it => it.snap)); return; }
  /* one copy per item, like the pixel steps: held[k] is the other side of the step, undo / redo swap it with what the layer shows (history is linear, so the layer always holds the other state) */
  const held = gm.items.map(it => it.snap), its = gm.items.map(it => ({ l: it.l, key: it.key })); for (const it of gm.items) it.snap = null; let done = true;
  const swap = () => { if (!held.length) return; its.forEach((it, k) => { const c = it.l[it.key], cur = cloneCanvas(c, 'hist'), g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.drawImage(held[k], 0, 0); release(held[k]); held[k] = cur; it.l.touch(); }); done = !done; };
  /* a text layer in the group keeps its text at the new place too (the live mirror and Edit Text re-type it from there), as a moved text layer does in commitFloat */
  const texts = gm.items.filter(it => it.key === 'canvas' && it.l.text).map(it => { const t0 = it.l.text, t1 = { ...t0, x: t0.x + gm.dx, y: t0.y + gm.dy, path: t0.path ? t0.path.map(([x, y]) => [x + gm.dx, y + gm.dy]) : t0.path }; it.l.text = t1; return { l: it.l, t0, t1 }; });
  S.commit({ label: 'Grubu taşı', bytes: its.length * S.doc.W * S.doc.H * 4, undo() { if (!done) return; texts.forEach(o => { o.l.text = o.t0; }); swap(); }, redo() { if (done) return; texts.forEach(o => { o.l.text = o.t1; }); swap(); }, drop() { release(...held); held.length = 0; } }); };
S.beginFloat = (kind) => {
  if (S.float) return; const d = S.doc, L = d.layer; if (!L) return; if (!isPixel(L)) { toast(kind === 'move' ? 'Grubu taşımak için Taşı aracıyla sürükle.' : 'Serbest dönüştürme piksel katmanlarında çalışır.'); return; } const sel = d.face.sel;
  /* content is a document-size local of this function (a new cutOut result or a new copy): released as soon as the cropped piece is taken from it */
  const content = sel ? cutOut(L, sel, d.W, d.H) : cloneCanvas(L.canvas); const bbs = maskBBoxes(content), bb = bbs.content, bbAny = bbs.any; if (!bb) { release(content); toast(sel ? 'Seçimin içinde bu katmanda piksel yok.' : 'Katman boş.'); return; }
  const img = canvas(bb.w, bb.h); img.getContext('2d').drawImage(content, bb.x, bb.y, bb.w, bb.h, 0, 0, bb.w, bb.h); release(content);
  /* no base copy and no undo snapshot while floating (memory plan step 6): the layer stays untouched until commitFloat, the preview draws it minus the selection (or nothing,
     without a selection) under the piece. src0: every pixel the commit can clear (the content's alpha > 0 box, plus the selection's box) */
  S.float = { kind, L, img, w: bb.w, h: bb.h, cx: bb.x + bb.w / 2, cy: bb.y + bb.h / 2, sx: 1, sy: 1, rot: 0, src0: rectUnion(bbAny, sel ? selBox(sel) : null), sel0: sel || null, x0: bb.x + bb.w / 2, y0: bb.y + bb.h / 2 };
  S.updateFloat(); idleKick();
};
/* the canvases only a float owns (its unended undo token's snapshot, the base, the lifted piece) and the floatLive scratch, for a float that ends without a step. F.sel0 is the live selection: never released */
function dropFloat(F) { release(F.img); Stroke.releaseKeys('floatLive'); idleKick(); }
/* the layer under the piece: L minus the selection, or nothing when the whole layer was lifted (g is cleared by the caller) */
function floatBase(g, F) { if (!F.sel0) return; g.drawImage(F.L.canvas, 0, 0); g.globalCompositeOperation = 'destination-out'; g.drawImage(F.sel0, 0, 0); g.globalCompositeOperation = 'source-over'; }
/* the box drawFloat can paint: the corners (free, distort) or all 16 control points (a Bezier patch stays inside them) */
function floatDstBox(F) { const pts = F.mode === 'warp' ? F.P : cornersOf(F); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }
// free = affine (move / scale / rotate); distort = 4 free corners (perspective); warp = 4x4 control points (bend)
function drawFloat(g, F, N) { g.save(); g.imageSmoothingQuality = 'high';
  if (F.mode === 'distort') drawMesh(g, F.img, squareToQuad(F.q), N || (S.floatDragging ? 10 : 28));
  else if (F.mode === 'warp') drawMesh(g, F.img, bezierPatch(F.P), N || (S.floatDragging ? 12 : 32));
  else { g.translate(F.cx, F.cy); g.rotate(F.rot); g.scale(F.sx, F.sy); g.drawImage(F.img, -F.w / 2, -F.h / 2); }
  g.restore(); }
// switch the free transform mode, carrying the current shape over
S.setFloatMode = (mode) => { const F = S.float; if (!F || F.mode === mode) return; const q = S.floatCorners(); if (mode === 'distort') F.q = q.map(p => [...p]); else if (mode === 'warp') F.P = gridFromQuad(F.mode === 'distort' ? F.q : q); else { /* back to free: keep the affine box */ }
  F.mode = mode; S.updateFloat(); S.refreshOptions(); };
S.warpPreset = (kind, k = 0.35) => { const F = S.float; if (!F) return; if (F.mode !== 'warp') S.setFloatMode('warp'); const q = [F.P[0], F.P[3], F.P[15], F.P[12]].map(p => [...p]), base = gridFromQuad(q), hgt = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]);
  F.P = base.map((p, n) => { const i = n % 4, j = (n / 4) | 0, u = i / 3, v = j / 3; let dy = 0, dx = 0; if (kind === 'arc') dy = -Math.sin(Math.PI * u) * hgt * k; else if (kind === 'arcDown') dy = Math.sin(Math.PI * u) * hgt * k; else if (kind === 'bulge') { dy = (v - 0.5) * 2 * Math.sin(Math.PI * u) * hgt * k * 0.6; } else if (kind === 'flag') dy = Math.sin(u * Math.PI * 2) * hgt * k * 0.5; return [p[0] + dx, p[1] + dy]; });
  S.updateFloat(); };
S.updateFloat = () => { const F = S.float; if (!F) return; const d = S.doc; const live = Stroke.shared('floatLive', d.W, d.H), lg = live.getContext('2d'); lg.setTransform(1, 0, 0, 1, 0, 0); lg.clearRect(0, 0, d.W, d.H); floatBase(lg, F); drawFloat(lg, F); S.live = { layer: F.L, canvas: live }; S.view.redraw();
  /* the 3D preview follows the transform (throttled; the last position is drawn a moment after the hand stops) */ if (P3 && !$('#preview3d').hidden) { update3dLive(); clearTimeout(S._float3d); S._float3d = setTimeout(() => { p3live = 0; update3dLive(); }, 140); } };
/* the corners of a float's piece in document pixels (F given: commitFloat has already cleared S.float) */
const cornersOf = (F) => { if (F.mode === 'distort') return F.q; if (F.mode === 'warp') return [F.P[0], F.P[3], F.P[15], F.P[12]]; const c = Math.cos(F.rot), s = Math.sin(F.rot); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = a * F.w / 2 * F.sx, y = b * F.h / 2 * F.sy; return [F.cx + x * c - y * s, F.cy + x * s + y * c]; }); };
S.floatCorners = () => cornersOf(S.float);
S.commitFloat = (label) => {
  const F = S.float; if (!F) return; S.float = null; const d = S.doc, L = F.L, face = d.face;
  const moved = F.mode === 'distort' || F.mode === 'warp' || F.cx !== F.x0 || F.cy !== F.y0 || F.sx !== 1 || F.sy !== 1 || F.rot !== 0; S.floatDragging = false;
  if (!moved) { S.live = null; dropFloat(F); if (S.tool.id === 'transform') S.setTool(S.prevTool || 'move'); S.view.redraw(); return; }
  /* the undo rectangle: what the commit clears (src0) and what the piece covers now, 2 px wider for the smoothed edges */
  const tok = beginPixels(L, padBox(rectUnion(F.src0, floatDstBox(F)), 2, d.W, d.H));
  const g = L.ctx; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); if (F.sel0) { g.globalCompositeOperation = 'destination-out'; g.drawImage(F.sel0, 0, 0); } else g.clearRect(0, 0, d.W, d.H); g.restore(); drawFloat(g, F); L.touch(); S.live = null;
  /* the lifted piece was last read by the draw above (the selection below is drawn from its own copy) */
  release(F.img); Stroke.releaseKeys('floatLive'); idleKick();
  let item = endPixels(tok, label);
  // the selection follows the content
  /* selections are immutable, so the step keeps both by reference: the one the float started with and the new canvas m */
  if (F.sel0) { const before = F.sel0, m = canvas(d.W, d.H, 'sel'), mg = m.getContext('2d'); const tmpF = { ...F, img: (() => { const c = canvas(F.w, F.h); c.getContext('2d').drawImage(before, F.x0 - F.w / 2, F.y0 - F.h / 2, F.w, F.h, 0, 0, F.w, F.h); return c; })() }; drawFloat(mg, tmpF); release(tmpF.img); face.sel = m; face.selRev++;
    const after = m, it = item; item = { label, bytes: it.bytes + d.W * d.H * 4, undo() { it.undo(); face.sel = before; face.selRev++; }, redo() { it.redo(); face.sel = after; face.selRev++; }, drop() { if (it.drop) it.drop(); } }; }
  // a text layer that was only moved stays editable
  if (L.text) { const t = L.text; if ((!F.mode || F.mode === 'free') && F.sx === 1 && F.sy === 1 && F.rot === 0 && !F.sel0) { const ddx = F.cx - F.x0, ddy = F.cy - F.y0; const nt = { ...t, x: t.x + ddx, y: t.y + ddy, path: t.path ? t.path.map(([x, y]) => [x + ddx, y + ddy]) : undefined }; L.text = nt; const it = item; item = { ...it, undo() { it.undo(); L.text = t; }, redo() { it.redo(); L.text = nt; } }; } else { L.text = null; const it = item; item = { ...it, undo() { it.undo(); L.text = t; }, redo() { it.redo(); L.text = null; } }; } }
  S.commit(item); if (S.tool.id === 'transform') S.setTool(S.prevTool || 'move');
};
S.cancelFloat = () => { const F = S.float; if (!F) return; S.float = null; S.live = null; dropFloat(F); if (S.tool.id === 'transform') S.setTool(S.prevTool || 'move'); S.view.redraw(); };
function freeTransform() { if (!S.doc) return; const L = S.doc.layer; if (!L || L.locked) { toast('Katman kilitli.'); return; } if (!S.float) { S.prevTool = S.tool.id === 'transform' ? S.prevTool : S.tool.id; S.beginFloat('transform'); } if (S.float) { S.float.kind = 'transform'; S.setTool('transform'); } }

// ---------- clipboard / photos ----------
// own: the name is the user's file name (never translated)
async function placeImage(img, name, own = false) {
  // a running free transform is applied first: otherwise its handles would stay on the old layer instead of the new photo
  if (S.float) S.commitFloat(S.float.kind === 'move' ? 'Taşı' : 'Serbest dönüştür');
  /* the selection is immutable (L.addMask copies it), so it is used and kept for undo by reference */
  /* after 'Silahı seç' the selection IS the template mask: its box comes from tpl.bbox, so the template canvas is never read back (a read-back can move it to the slow CPU path) */
  const d = S.doc, tpl = d.tpl[d.side]; const sel = d.face.sel || null, sb = sel && (sel === tpl.mask && tpl.bbox ? { ...tpl.bbox } : maskBBox(sel));
  // with a selection the photo goes INTO it (Photoshop's Paste Into): it covers the selection and gets a layer mask cut from it
  /* the silhouette's box comes from the template (t.bbox, made when the part map was read), not from a read-back of tpl.mask; a blank template has none: the whole canvas, as before */
  const bb = sb || (tpl.bbox ? { ...tpl.bbox } : null) || { x: 0, y: 0, w: d.W, h: d.H };
  const k = sb ? Math.max(bb.w / img.width, bb.h / img.height) : Math.min(bb.w * 0.6 / img.width, bb.h * 0.8 / img.height, 1e9); const w = img.width * k, hh = img.height * k;
  S.addLayer(name || 'Fotoğraf', (L) => { L.ctx.imageSmoothingQuality = 'high'; L.ctx.drawImage(img, bb.x + (bb.w - w) / 2, bb.y + (bb.h - hh) / 2, w, hh); if (sel) L.addMask(false, sel); if (own) L.ownName = true; }, { label: sel ? 'Seçimin içine yerleştir' : 'Fotoğraf yerleştir' });
  // the selection the photo went into is cleared as part of the same step: undo brings it back, redo clears it again
  const face = S.doc.face; if (sel) { const it = S.hist.items[S.hist.pos - 1]; if (it) { const u = it.undo, r = it.redo; it.bytes = (it.bytes || 0) + d.W * d.H * 4; it.undo = () => { u(); face.sel = sel; face.selRev++; }; it.redo = () => { r(); face.sel = null; face.selRev++; }; } }
  S.maskEdit = false; face.sel = null; face.selRev++; freeTransform(); toast(sel ? 'Fotoğraf seçimin içine yerleşti (katman maskesi). Taşı / boyutlandır, Enter ile uygula.' : 'Köşelerden boyutlandır, dışarıdan döndür, Enter ile uygula.', 3500);
}
S.placeImage = placeImage;
async function copySel(cut) { const d = S.doc, L = d.layer, sel = d.face.sel; const c = cutOut(L, sel, d.W, d.H), bb = maskBBox(c); if (!bb) { release(c); toast('Kopyalanacak piksel yok.'); return; }
  /* c is this call's own cutOut result: only the crop (kept by the clipboard) is read after this line */
  const crop = canvas(bb.w, bb.h); crop.getContext('2d').drawImage(c, bb.x, bb.y, bb.w, bb.h, 0, 0, bb.w, bb.h); release(c); const url = crop.toDataURL('image/png'); const cl = { canvas: crop, x: bb.x, y: bb.y, len: url.length, W: d.W, H: d.H, gun: d.meta.custom ? null : d.meta.id }; S.clip = cl;
  /* the piece also goes to the system clipboard. Paste recognises its own piece by the length of what the clipboard gives back (the system may
     re-encode the image), so that is read back once; when the clipboard cannot be written the piece is "local": Paste uses it anyway */
  api.clip.writeImage(url).then(async (ok) => { if (!ok) { cl.local = true; return; } const back = await api.clip.image(); if (back) cl.len = back.length; else cl.local = true; }).catch(() => { cl.local = true; });
  if (cut) { if (L.locked) return; if (!isPixel(L) || L.text) { toast('Bir boya katmanı seç.'); return; } const tok = beginPixels(L, bb); const g = L.ctx; g.save(); if (sel) { g.globalCompositeOperation = 'destination-out'; g.drawImage(sel, 0, 0); } else g.clearRect(0, 0, d.W, d.H); g.restore(); L.touch(); S.commit(endPixels(tok, 'Kes')); } else toast('Kopyalandı.'); }
async function paste() { let url = null; try { url = await api.clip.image(); } catch (e) { /* the system clipboard cannot be read: a local piece can still be pasted */ }
  if (!url && !(S.clip && S.clip.local)) { toast('Panoda görsel yok.'); return; }
  // the same weapon at another resolution (Normal / Hafif) gets the piece scaled to the same spot; a piece that would not fit is centred
  if (S.clip && (S.clip.local || Math.abs(url.length - S.clip.len) < 64)) { const c = S.clip, d = S.doc, k = c.gun && c.gun === d.meta.id && c.W && c.W !== d.W ? d.W / c.W : 1, w = c.canvas.width * k, hh = c.canvas.height * k; let x = c.x * k, y = c.y * k; if (x < 0 || y < 0 || x + w > d.W || y + hh > d.H) { x = Math.round((d.W - w) / 2); y = Math.round((d.H - hh) / 2); }
    S.addLayer('Yapıştırılan', (L) => { if (k !== 1) { L.ctx.imageSmoothingQuality = 'high'; L.ctx.drawImage(c.canvas, x, y, w, hh); } else L.ctx.drawImage(c.canvas, x, y); }, { label: 'Yapıştır' }); return; }
  const img = await loadImage(url); placeImage(img, 'Yapıştırılan'); }
async function openImageFiles(paths) { for (const p of paths) { const low = p.toLowerCase(); if (low.endsWith('.abr')) { await importBrushFiles([p]); continue; } if (low.endsWith('.kskin')) { if (await okToReplace()) await openProject(p); continue; }
  try { const img = await imageFromBytes(await api.fs.read(p), mimeOf(p)); await placeImage(img, p.split(/[\\/]/).pop().replace(/\.[^.]+$/, ''), true); } catch (e) { toast('Açılamadı: ' + p.split(/[\\/]/).pop()); } } }

// ---------- brushes & patterns ----------
// a file that cannot be read is skipped with a message; the brushes added before it are still saved
async function importBrushFiles(paths) { let n = 0; for (const p of paths) { const name = p.split(/[\\/]/).pop().replace(/\.[^.]+$/, ''); try { const buf = await api.fs.read(p);
    if (p.toLowerCase().endsWith('.abr')) { let tips = []; try { tips = parseABR(buf); } catch (e) { } if (!tips.length) { toast('Bu .abr dosyasında okunabilen fırça bulunamadı.'); continue; } tips.forEach((t, i) => { S.brushes.push({ id: 'u' + Date.now() + '_' + n, name: tips.length > 1 ? `${name} ${i + 1}` : name, kind: 'image', tip: t, spacing: 0.25, angle: 0, roundness: 1, sizeJitter: 0, angleJitter: 0, scatter: 0, count: 1, opacityJitter: 0, pressureSize: true, pressureOpacity: false, follow: false, flow: 1 }); n++; }); }
    else { const img = await imageFromBytes(buf, mimeOf(p)); S.brushes.push({ id: 'u' + Date.now() + '_' + n, name, kind: 'image', tip: tipFromImage(img), spacing: 0.25, angle: 0, roundness: 1, sizeJitter: 0, angleJitter: 0, scatter: 0, count: 1, opacityJitter: 0, pressureSize: true, pressureOpacity: false, follow: false, flow: 1 }); n++; } } catch (e) { console.error(e); toast('Açılamadı: ' + p.split(/[\\/]/).pop(), 3500); } }
  if (n) { const last = S.brushes[S.brushes.length - 1]; const tid = ['eraser', 'clone', 'smudge', 'dodge', 'burn'].includes(S.tool.id) ? S.tool.id : 'brush'; S.opts[tid].brushId = last.id; await saveUserBrushes(S.brushes); buildBrushPanel(S); buildOptions(S); toast(`${n} fırça eklendi.`); } }
S.saveBrushes = () => saveUserBrushes(S.brushes);
S.deleteBrush = async (id) => { S.brushes = S.brushes.filter(b => b.id !== id); for (const o of Object.values(S.opts)) if (o.brushId === id) o.brushId = 'hard'; await saveUserBrushes(S.brushes); buildOptions(S); };
S.deletePattern = async (id) => { S.patterns = S.patterns.filter(p => p.id !== id); if (S.pattern && S.pattern.id === id) S.pattern = S.patterns[0]; await saveUserPatterns(S.patterns); };
function selectionCrop(flat = true) { const d = S.doc, sel = d.face.sel; if (!sel) { toast('Önce bir alan seç (M, L ya da W).'); return null; } const src = flat ? flattenFaceAlpha(d, d.side) : d.layer.canvas; const c = cutOut({ canvas: src }, sel, d.W, d.H), bb = maskBBox(c); if (!bb) { release(c); toast('Seçimde piksel yok.'); return null; }
  /* c is this call's own cutOut result (src is not: it is the layer or the flatten result, left alone); the crop is returned */
  const crop = canvas(bb.w, bb.h); crop.getContext('2d').drawImage(c, bb.x, bb.y, bb.w, bb.h, 0, 0, bb.w, bb.h); release(c); return crop; }
S.brushSettings = (tid) => brushSettingsDialog(S, tid);
S.materialDialog = () => materialDialog(S);

// ---------- sides ----------
async function setSide(s) { if (!S.doc || S.doc.side === s) return; if (S.float) S.commitFloat('Taşı'); await offerMirror('switch'); syncMirror(); S.doc.side = s; S.multi = null; S.maskEdit = false; $$('.side-tab').forEach(b => b.classList.toggle('on', b.dataset.side === s)); buildLayers(S); S.view.antsKey = ''; S.view.redraw(); }
async function mirrorSide(ask = true) { const d = S.doc, o = d.side === 'L' ? 'R' : 'L'; if (ask && !(await confirmBox('Diğer yüze aynala', `${d.side === 'L' ? 'Sol' : 'Sağ'} yüzün tüm katmanları yatay çevrilip ${o === 'L' ? 'sol' : 'sağ'} yüze kopyalanacak. O yüzdeki mevcut katmanların yerini alır (Geri al ile dönebilirsin).`, 'Aynala'))) return;
  const of = d.faces[o], before = [...of.layers], ba = of.active; const idm = new Map(); const nl = d.face.layers.map(L => { const n = mirroredCopy(L, L.name); idm.set(L.id, n.id); return n; }); for (const n of nl) if (n.parent != null) n.parent = idm.get(n.parent) ?? null;
  dropPng(before, nl); of.layers = nl; of.active = d.face.active;
  // the other face stays a live mirror of this one until it is edited itself
  const prevLink = d.mirrorLink || null, link = { from: d.side, to: o, map: new Map(d.face.layers.map((L, i) => [L.id, nl[i]])) }; d.face.layers.forEach((L, i) => { nl[i]._mk = mirrorKey(L); nl[i]._ps = propKey(L); });
  const it = layerItem(of, 'Diğer yüze aynala', before, nl, ba, of.active); S.commit({ ...it, undo() { it.undo(); d.mirrorLink = prevLink; refreshSideTabs(); }, redo() { it.redo(); d.mirrorLink = link; refreshSideTabs(); } }); d.mirrorLink = link; refreshSideTabs();
  d.edits[o]++; S.faceRev[o]++; toast(o === 'L' ? 'Aynalandı: sol yüz bağlı ayna oldu, bu yüzdeki değişiklikleri kendiliğinden alır.' : 'Aynalandı: sağ yüz bağlı ayna oldu, bu yüzdeki değişiklikleri kendiliğinden alır.', 3500); }
/* Dikişleri Eşitle. The model's top and bottom faces have no texture of their own: the side pages are folded over them (fold.js),
   the left half of the gun from L and the right half from R, so the two pages meet on the gun's centre line, which lands on the
   pages at the fold depth (the gun's half width there) inside the edge. Where the two pages differ there, a hard seam shows on the
   model (3D preview, Roblox). This puts a "Dikiş" layer on top of both faces: along those centre lines (foldSeams; R mirrored),
   the average of L and the mirrored R (or one face's colours), fading out to both sides. One step, undoable. */
async function seamMatch() {
  const d = S.doc; if (d.meta.custom) { toast('Boş resimde tek yüz var.'); return; }
  if (d.mirrorLink) { toast('Yüzler canlı aynalı: dikiş zaten eşit.', 3500); return; }
  const v = await dialog({ title: 'Dikişleri eşitle', fields: [{ type: 'info', label: 'Silahın üstü ve altı, sol ve sağ yüzden katlanarak boyanır; iki yarı silahın orta çizgisinde buluşur. İki yüz orada farklıysa 3D modelde dikiş çizgisi çıkar. Orta çizginin geldiği şerit iki yüzde aynı renge getirilir (üstte yeni "Dikiş" katmanı).' },
    { key: 'w', label: 'Şerit genişliği (px)', type: 'range', min: 2, max: Math.max(200, Math.round(d.H * 0.15)), value: Math.max(12, Math.round(d.H * 0.03)) },
    { key: 'k', label: 'Renk', type: 'select', value: 'avg', options: [['avg', 'İki yüzün ortası'], ['L', 'Sol yüzün kenarı'], ['R', 'Sağ yüzün kenarı']] }], ok: 'Eşitle' });
  if (!v) return; const W = d.W, H = d.H, bw = Math.max(1, +v.w || 6);
  const FL = flattenFaceAlpha(d, 'L'), FR = flattenFaceAlpha(d, 'R');
  const A = canvas(W, H, 'tmp'), ag = A.getContext('2d');
  const mirrorInto = (g, src) => { g.save(); g.translate(W, 0); g.scale(-1, 1); g.drawImage(src, 0, 0); g.restore(); };
  if (v.k === 'L') ag.drawImage(FL, 0, 0); else if (v.k === 'R') mirrorInto(ag, FR); else { ag.drawImage(FL, 0, 0); ag.globalAlpha = 0.5; mirrorInto(ag, FR); ag.globalAlpha = 1; }
  release(FL); release(FR);
  /* band weight on page L: the centre lines drawn as strokes of 60 % of the band width, softened by a blur and doubled (1 on the line, 0 at the band's edge), kept inside the silhouette; page R gets it mirrored */
  let seams = []; try { seams = foldSeams(await api.guns.model(d.meta.id), d.meta); } catch (e) { api.log('seams', e && e.message); }
  const wL = canvas(W, H, 'tmp'), wg = wL.getContext('2d'); { const t = canvas(W, H, 'tmp'), tg = t.getContext('2d'); tg.strokeStyle = '#fff'; tg.lineCap = 'round'; tg.lineWidth = Math.max(2, bw * 0.6); tg.beginPath();
    for (const [u0, v0, u1, v1] of seams) { tg.moveTo(u0 * W, v0 * H); tg.lineTo(u1 * W, v1 * H); } tg.stroke(); wg.filter = `blur(${Math.max(0.5, bw * 0.2)}px)`; wg.drawImage(t, 0, 0); wg.filter = 'none'; wg.globalCompositeOperation = 'lighter'; wg.drawImage(wL, 0, 0); wg.globalCompositeOperation = 'source-over'; release(t); }
  const layerFor = (s) => { const L = new Layer('Dikiş', W, H), g = L.ctx; if (s === 'L') g.drawImage(A, 0, 0); else mirrorInto(g, A); g.globalCompositeOperation = 'destination-in'; if (s === 'L') g.drawImage(wL, 0, 0); else mirrorInto(g, wL); g.drawImage(d.tpl[s].mask, 0, 0, W, H); g.globalCompositeOperation = 'source-over'; L.touch(); return L; };
  const fL = d.faces.L, fR = d.faces.R, bL = snapFace(fL), bR = snapFace(fR); const nL = layerFor('L'), nR = layerFor('R'); release(A, wL);
  fL.layers = [...fL.layers, nL]; fL.active = fL.layers.length - 1; fR.layers = [...fR.layers, nR]; fR.active = fR.layers.length - 1; const aL = snapFace(fL), aR = snapFace(fR);
  S.commit({ label: 'Dikişleri eşitle', bytes: onlyBytes(bL.layers, aL.layers) + onlyBytes(bR.layers, aR.layers), undo() { restoreFace(fL, bL); restoreFace(fR, bR); }, redo() { restoreFace(fL, aL); restoreFace(fR, aR); } });
  d.edits.L++; d.edits.R++; S.faceRev.L++; S.faceRev.R++; buildLayers(S); S.view.redraw(); update3d(true); toast('Dikiş katmanı iki yüze eklendi. Beğenmezsen Geri al; şerit genişliğini değiştirip yeniden dene.', 4500); }
S.seamMatch = seamMatch;
// ---------- live mirror (the linked face follows its source; only changed layers are redrawn) ----------
const mirrorKey = (L) => L.rev + '|' + (L.kind || 'pixel') + '|' + (L.mask ? 1 : 0);
const propKey = (L) => JSON.stringify([L.material, L.style || {}, L.adj || null]);
function syncMirror() { const d = S.doc, ln = d && d.mirrorLink; if (!ln || d.meta.custom) return false; const src = d.faces[ln.from], dst = d.faces[ln.to]; const map = ln.map || (ln.map = new Map()); let changed = false;
  /* a source layer taken out and brought back (undo / redo) gets its old mirror layer back while anything (a history step) still holds it */
  const gone = ln.gone || (ln.gone = new Map());
  const out = src.layers.map(L => { let n = map.get(L.id); const key = mirrorKey(L);
    if (!n && gone.has(L.id)) { n = gone.get(L.id).deref(); gone.delete(L.id); if (n && !(n.cw === L.cw && n.chh === L.chh && (!n.mask || (L.mask && n.mask.width === L.mask.width && n.mask.height === L.mask.height)))) n = undefined; if (n) map.set(L.id, n); }
    /* (only while its canvases still match L: one resized since, or released by a history trim, is not reused) */
    /* an existing mirror layer of the same kind and size is redrawn in place; a new layer or a changed kind / size gets a fresh copy */
    if (n && n._mk !== key && (n.kind || 'pixel') === (L.kind || 'pixel') && n.w === L.w && n.h === L.h && n.cw === L.cw && n.chh === L.chh && (!n.mask || !L.mask || (n.mask.width === L.mask.width && n.mask.height === L.mask.height))) { mirrorInto(n, L); n._mk = key; changed = true; }
    else if (!n || n._mk !== key) { const nn = mirroredCopy(L, L.name); if (n) nn.id = n.id; nn._mk = key; nn._ps = propKey(L); map.set(L.id, nn); n = nn; changed = true; }
    for (const k of ['name', 'ownName', 'visible', 'opacity', 'blend', 'clip', 'lockAlpha', 'collapsed', 'maskOn', 'locked', 'noWear', 'matBrush', 'bake']) if (n[k] !== L[k]) { n[k] = L[k]; changed = true; }
    const pk = propKey(L); if (n._ps !== pk) { const [m, st, a] = JSON.parse(pk); n.material = m; n.style = mirrorStyle(st); n.adj = a; n._ps = pk; n.touch(); changed = true; }
    return n; });
  src.layers.forEach((L, i) => { const p = L.parent != null ? ((map.get(L.parent) || {}).id ?? null) : null; if (out[i].parent !== p) { out[i].parent = p; changed = true; } });
  if (out.length !== dst.layers.length || out.some((n, i) => n !== dst.layers[i])) changed = true;
  const ids = new Set(src.layers.map(l => l.id)); for (const k of [...map.keys()]) if (!ids.has(k)) { gone.set(k, new WeakRef(map.get(k))); map.delete(k); }
  if (!changed) return false; dropPng(dst.layers, out); dst.layers = out; dst.active = Math.min(Math.max(0, src.active), out.length - 1); S.faceRev[ln.to]++; d.edits[ln.to] = Math.max(1, d.edits[ln.to]); return true; }
S.syncMirror = syncMirror;
let mirrorTimer = null;
function scheduleMirror() { const d = S.doc; if (!d || !d.mirrorLink) return; clearTimeout(mirrorTimer); mirrorTimer = setTimeout(() => { if (S.live) { scheduleMirror(); return; } if (syncMirror()) { if (S.doc.side === S.doc.mirrorLink.to) { buildLayers(S); S.view.redraw(); } S.schedule3d(); } }, 250); }
function breakMirrorIfTarget() { const d = S.doc, ln = d && d.mirrorLink; if (!ln || d.side !== ln.to) return null; d.mirrorLink = null; refreshSideTabs(); toast(ln.to === 'L' ? 'Sol yüzü düzenlediğin için ayna bağlantısı kaldırıldı; bu yüz artık bağımsız.' : 'Sağ yüzü düzenlediğin için ayna bağlantısı kaldırıldı; bu yüz artık bağımsız.', 3500); return ln; }
function refreshSideTabs() { const d = S.doc; if (!d) return; const kn = d.meta.category === 'Bıçak', ln = d.mirrorLink;
  document.querySelectorAll('.side-tab small').forEach((el, i) => { const s = i ? 'R' : 'L'; el.textContent = ln && ln.to === s ? (s === 'R' ? '(sol yüzün aynası)' : '(sağ yüzün aynası)') : kn ? (i ? '(uç sağda)' : '(uç solda)') : (i ? '(namlu sağda)' : '(namlu solda)'); }); }

// ---------- commands (menu + buttons) ----------
const needDoc = new Set(['exportRoblox', 'exportSubstance', 'exportWear', 'exportAgain', 'seamMatch', 'viewRulers', 'viewGuides', 'viewGrid', 'viewSnap', 'gridSize', 'guideNew', 'guideClear', 'viewRotReset', 'viewRotL', 'viewRotR', 'transformDistort', 'transformWarp', 'pathToSel', 'pathFill', 'pathStroke', 'pathShape', 'pathText', 'pathDelete', 'layerGroup', 'layerUngroup', 'groupNew', 'maskAdd', 'maskFromSel', 'maskInvert', 'maskApply', 'maskDelete', 'maskToggle', 'maskEdit', 'splitParts', 'bake', 'layerViaCut', 'imageSize', 'canvasSize', 'save', 'saveAs', 'place', 'export', 'exportSide', 'undo', 'redo', 'cut', 'copy', 'paste', 'fill', 'strokeSel', 'transform', 'flipH', 'flipV', 'defineBrush', 'definePattern', 'mirrorSide', 'toggleSide', 'layerNew', 'layerDup', 'layerDel', 'layerClip', 'layerMerge', 'layerFlatten', 'layerStyle', 'layerMaterial', 'layerViaCopy', 'layerUp', 'layerDown', 'selAll', 'selNone', 'selInvert', 'selGun', 'selLayer', 'selGrow', 'selShrink', 'selFeather', 'zoomIn', 'zoomOut', 'zoomFit', 'zoom100', 'viewLines', 'viewShade', 'viewParts', 'viewDim', 'view3d']);
// commands that keep a pending move / free transform (besides zoom*, view*, theme:, lang:, perf*): undo cancels it, the transform commands and flips work on it
const FLOAT_KEEP = new Set(['undo', 'redo', 'transform', 'transformDistort', 'transformWarp', 'flipH', 'flipV', 'requestClose', 'help', 'shortcuts', 'keymap', 'checkUpdate', 'gridSize', 'guideNew', 'guideClear', 'openGuns', 'gradientEdit']);
S.cmd = async (c) => { idleKick();
  if (isTyping() && ['undo', 'redo', 'cut', 'copy', 'paste', 'selAll'].includes(c)) { document.execCommand({ undo: 'undo', redo: 'redo', cut: 'cut', copy: 'copy', paste: 'paste', selAll: 'selectAll' }[c]); return; }
  /* a dropped Performans menu pick gets the native menu's radio mark put back on the real setting */
  if ($('#modalRoot').children.length && c !== 'requestClose') { if (c.startsWith('perf:')) perfMenuSync(); return; }
  // while a pointer drag runs on the canvas (a stroke, a selection, a guide, panning) only the view may change: a tool or document edit would lose the stroke
  if (dragging() && !/^(zoom|view(?!3d)|theme:)/.test(c)) { if (c.startsWith('perf:')) perfMenuSync(); return; }
  if (needDoc.has(c) && !S.doc) { if (c !== 'paste') toast('Önce bir silah seç ya da proje aç.'); return; }
  // a pending move / free transform is applied before any command that edits the document (otherwise it works on the old pixels and Enter later paints over its result)
  if (S.float && !FLOAT_KEEP.has(c) && !/^(zoom|view|theme:|lang:|perf)/.test(c)) S.commitFloat(S.float.kind === 'move' ? 'Taşı' : 'Serbest dönüştür');
  const d = S.doc, f = d && d.face, L = d && d.layer;
  if (c.startsWith('theme:')) { setTheme(c.slice(6)); return; }
  if (c.startsWith('adjLayer:')) { if (!S.doc) return; await S.newAdjLayer(c.slice(9)); return; }
  if (c.startsWith('adj:') || c.startsWith('flt:')) { if (!S.doc) { toast('Önce bir silah seç ya da proje aç.'); return; } return runAdjust(S, c.slice(4)); }
  switch (c) {
    case 'new': if (!(await askUnsaved('Yeni skin'))) return; showHome(); break;
    case 'open': { const p = await api.dlg.open({ filters: [{ name: 'Proje ya da resim', extensions: ['kskin', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] }], properties: ['openFile'] }); if (!p || !(await okToReplace())) return; if (p[0].toLowerCase().endsWith('.kskin')) await openProject(p[0]); else await openImageAsDoc(p[0]); break; }
    case 'newImage': await newImageDialog(); break;
    case 'imageSize': await resizeDoc('image'); break; case 'canvasSize': await resizeDoc('canvas'); break;
    case 'openPath': break;
    case 'save': await saveProject(false); break; case 'saveAs': await saveProject(true); break;
    case 'place': { const p = await api.dlg.open({ filters: [{ name: 'Görseller', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }], properties: ['openFile', 'multiSelections'] }); if (p) await openImageFiles(p); break; }
    case 'export': if (d.meta.custom) await exportImage(); else await exportMaps(); break;
    /* the folder this document was exported to last (in this session): no folder dialog, no overwrite question; without one it is a normal export */
    case 'exportAgain': if (d.meta.custom) await exportImage(); else if (d.exportDir) { await exportMaps(d.exportDir.replace(/[\\/]+$/, '')); } else await exportMaps(); break;
    case 'exportRoblox': await exportRoblox(); break;
    case 'exportSubstance': await exportSubstance(); break;
    case 'exportWear': await exportWearLevels(); break;
    case 'exportSide': await exportImage(); break;
    case 'undo': { if (S.float) { S.cancelFloat(); return; } const p0 = S.hist.pos; if (S.hist.undo()) afterHist(p0); break; }
    case 'redo': { if (S.float) { S.cancelFloat(); return; } const p0 = S.hist.pos; if (S.hist.redo()) afterHist(p0); break; }
    case 'copy': await copySel(false); break; case 'cut': await copySel(true); break; case 'paste': if (!S.doc) return; await paste(); break;
    case 'fill': { if (!L || L.locked) return; if (!S.maskTarget() && (!isPixel(L) || L.text)) { toast('Bir boya katmanı seç.'); return; } const v = await fillDialog(S); if (!v) return; const col = { fg: S.fg, bg: S.bg, black: '#000', white: '#fff', gray: '#808080' }[v.src];
      // while the mask is edited the fill goes into the mask, like the brush and the bucket: a dark colour hides, a light one shows
      const mt = S.maskTarget(); if (mt) { if (v.src === 'pattern') { toast('Maskeye desen uygulanamaz; bir renk seç.'); return; } const [r, g0, b] = hex2rgb(col), mtok = beginPixels(mt);
        if (r * 0.3 + g0 * 0.59 + b * 0.11 < 128) { const mg = mt.ctx; mg.save(); mg.globalAlpha = v.opacity / 100; mg.globalCompositeOperation = 'destination-out'; if (f.sel) mg.drawImage(f.sel, 0, 0); else mg.fillRect(0, 0, d.W, d.H); mg.restore(); mt.touch(); } else fillThrough(mt, f.sel, { color: '#ffffff', opacity: v.opacity / 100, W: d.W, H: d.H });
        S.commit(endPixels(mtok, 'Maskeyi doldur')); break; }
      const tok = beginPixels(L, f.sel ? padBox(selBox(f.sel), 2, d.W, d.H) : null); fillThrough(L, f.sel, { color: col, pattern: v.src === 'pattern' ? S.pattern?.tile : null, patScale: v.scale / 100 * (d.res || 1), opacity: v.opacity / 100, W: d.W, H: d.H }); S.commit(endPixels(tok, 'Doldur')); break; }
    case 'strokeSel': { if (!f.sel) { toast('Önce bir seçim yap.'); return; } if (!L || L.locked) { toast('Katman kilitli.'); return; } if (!isPixel(L) || L.text) { toast('Bir boya katmanı seç.'); return; } const v = await dialog({ title: 'Kontur', fields: [{ key: 'w', label: 'Kalınlık (px)', type: 'range', min: 1, max: 100, value: pxDoc(8) }, { key: 'pos', label: 'Konum', type: 'select', value: 'out', options: [['out', 'Dışarıda'], ['in', 'İçeride'], ['mid', 'Ortada']] }, { key: 'c', label: 'Renk', type: 'color', value: S.fg }] }); if (!v) return;
      const outer = v.pos === 'in' ? f.sel : morphMask(f.sel, v.pos === 'mid' ? v.w / 2 : v.w), inner = v.pos === 'out' ? f.sel : morphMask(f.sel, -(v.pos === 'mid' ? v.w / 2 : v.w)); const ring = cloneCanvas(outer), rg = ring.getContext('2d'); rg.globalCompositeOperation = 'destination-out'; rg.drawImage(inner, 0, 0); ring._bb = selBox(outer);
      /* the morph results and the ring are new canvases of this command; the selection itself (outer or inner for 'in' / 'out') is never released */
      release(...[outer, inner].filter(m => m !== f.sel));
      const tok = beginPixels(L, padBox(selBox(ring), 2, d.W, d.H)); fillThrough(L, ring, { color: v.c, W: d.W, H: d.H }); release(ring); S.commit(endPixels(tok, 'Kontur')); break; }
    case 'transform': freeTransform(); break;
    case 'transformDistort': freeTransform(); if (S.float) S.setFloatMode('distort'); break; case 'transformWarp': freeTransform(); if (S.float) S.setFloatMode('warp'); break;
    case 'gradientEdit': await gradientEditor(); break;
    /* a new random placement of the pattern (offset within one tile, any angle), like a CS skin's pattern number: the next fill / stroke uses it */
    case 'patShuffle': { const o = S.tool && S.opts[S.tool.id]; if (!o || !('patScale' in o)) return; const t = S.pattern && S.pattern.tile, span = t ? Math.max(t.width, t.height) * (o.patScale || 100) / 100 : 512;
      o.patOx = Math.round(Math.random() * span); o.patOy = Math.round(Math.random() * span); o.patAngle = Math.round(Math.random() * 360 - 180); buildOptions(S); saveSettings(); toast(`Desen yerleşimi: ${o.patAngle}°, ${o.patOx} / ${o.patOy} px`, 2500); break; }
    case 'gradientRandom': S.randomGradient(); if (S.tool.id !== 'gradient') S.setTool('gradient'); buildOptions(S); toast('Yeni rastgele degrade: sürükleyerek uygula.', 2500); break;
    case 'pathToSel': case 'pathFill': case 'pathStroke': case 'pathShape': case 'pathText': case 'pathDelete': await pathCmd(c); break;
    case 'flipH': case 'flipV': { if (!L || L.locked) return;
      // a free transform in progress is flipped in place and stays open (its scale / rotation are kept)
      if (S.float) { if (S.float.mode === 'distort' || S.float.mode === 'warp') S.setFloatMode('free'); if (c === 'flipH') S.float.sx *= -1; else S.float.sy *= -1; S.updateFloat(); break; }
      S.beginFloat('transform'); if (!S.float) return; if (c === 'flipH') S.float.sx = -1; else S.float.sy = -1; S.commitFloat(c === 'flipH' ? 'Yatay çevir' : 'Dikey çevir'); break; }
    case 'defineBrush': { const crop = selectionCrop(true); if (!crop) return; const v = await dialog({ title: 'Seçimden fırça', fields: [{ key: 'n', label: 'Fırça adı', type: 'text', value: tr('Fırçam') + ' ' + (S.brushes.filter(b => !b.builtin).length + 1) }, { type: 'info', label: 'Koyu yerler boyar, açık yerler boş kalır (Photoshop gibi). Saydam alanlar da boş kalır.' }] }); if (!v) return;
      const white = canvas(crop.width, crop.height), wg = white.getContext('2d'); wg.fillStyle = '#fff'; wg.fillRect(0, 0, crop.width, crop.height); wg.drawImage(crop, 0, 0);
      S.brushes.push({ id: 'u' + Date.now(), name: v.n, kind: 'image', tip: tipFromImage(white, { useAlpha: false }), spacing: 0.25, angle: 0, roundness: 1, sizeJitter: 0, angleJitter: 0, scatter: 0, count: 1, opacityJitter: 0, pressureSize: true, pressureOpacity: false, follow: false, flow: 1 });
      S.opts.brush.brushId = S.brushes[S.brushes.length - 1].id; await saveUserBrushes(S.brushes); S.setTool('brush'); toast('Fırça eklendi ve seçildi.'); break; }
    case 'definePattern': { const crop = selectionCrop(true); if (!crop) return; const v = await dialog({ title: 'Seçimden desen', fields: [{ key: 'n', label: 'Desen adı', type: 'text', value: tr('Desenim') + ' ' + (S.patterns.filter(p => !p.builtin).length + 1) }] }); if (!v) return;
      /* pattern scales mean full-size texture pixels, so a tile cut from a Hafif (half-size) document is stored at full-texture size */
      const pr = S.doc.res || 1, src = pr === 1 ? crop : (() => { const c = canvas(Math.max(1, Math.round(crop.width / pr)), Math.max(1, Math.round(crop.height / pr))), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(crop, 0, 0, c.width, c.height); return c; })();
      const pt = { id: 'p' + Date.now(), name: v.n, tile: patternFromImage(src) }; S.patterns.push(pt); S.pattern = pt; await saveUserPatterns(S.patterns); S.brushTab = 'pattern'; buildBrushPanel(S); toast('Desen eklendi.'); break; }
    case 'importBrush': { const p = await api.dlg.open({ filters: [{ name: 'Fırça (PNG, JPG, Photoshop .abr)', extensions: ['abr', 'png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile', 'multiSelections'] }); if (p) await importBrushFiles(p); break; }
    case 'importPattern': { const p = await api.dlg.open({ filters: [{ name: 'Görseller', extensions: ['png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile', 'multiSelections'] }); if (!p) return; let n = 0;
      for (const q of p) { try { const img = await imageFromBytes(await api.fs.read(q), mimeOf(q)); const pt = { id: 'p' + Date.now() + Math.random(), name: q.split(/[\\/]/).pop().replace(/\.[^.]+$/, ''), tile: patternFromImage(img) }; S.patterns.push(pt); S.pattern = pt; n++; } catch (e) { console.error(e); toast('Açılamadı: ' + q.split(/[\\/]/).pop(), 3500); } }
      if (!n) return; await saveUserPatterns(S.patterns); S.brushTab = 'pattern'; buildBrushPanel(S); toast('Desen eklendi.'); break; }
    case 'mirrorSide': if (d.meta.custom) { toast('Boş resimde tek yüz var.'); return; } await mirrorSide(); break;
    case 'seamMatch': await seamMatch(); break;
    case 'toggleSide': if (!d.meta.custom) setSide(d.side === 'L' ? 'R' : 'L'); break;
    case 'layerNew': S.addLayer(); break;
    case 'layerDup': { if (!L) return; structural('Katmanı çoğalt', (ff) => { const [a, b] = blockOf(ff, L), map = new Map(); const copies = ff.layers.slice(a, b + 1).map(o => { const n = new Layer(o === L ? o.name + ' kopya' : o.name, d.W, d.H, o.kind || 'pixel'); map.set(o.id, n.id);
        if (isPixel(o) && !o.empty) n.ctx.drawImage(o.canvas, 0, 0); Object.assign(n, { visible: o.visible, opacity: o.opacity, blend: o.blend, clip: o.clip, lockAlpha: o.lockAlpha, material: { ...o.material }, style: JSON.parse(JSON.stringify(o.style || {})), text: o.text ? { ...o.text } : null, adj: o.adj ? JSON.parse(JSON.stringify(o.adj)) : null, collapsed: o.collapsed, maskOn: o.maskOn, parent: o.parent, ownName: o.ownName, noWear: o.noWear, bake: o.bake });
        if (o.mask) { n.addMask(false); n.mask.getContext('2d').drawImage(o.mask, 0, 0); n.maskOn = o.maskOn; } n.touch(); return n; });
      for (const n of copies) if (map.has(n.parent)) n.parent = map.get(n.parent); ff.layers.splice(b + 1, 0, ...copies); ff.active = b + copies.length; }); break; }
    case 'layerDel': { const m0 = S.multi && S.multi.size > 1 ? f.layers.filter(l => S.multi.has(l.id)) : [], multi = m0.length ? m0 : [L]; if (!multi[0]) return; if (f.layers.length - multi.length < 1) { toast('Son katman silinemez.'); return; }
      structural(multi.length > 1 ? 'Katmanları sil' : (isGroup(L) ? 'Grubu sil' : 'Katmanı sil'), (ff) => { for (const x of multi) { if (!ff.layers.includes(x)) continue; const [a, b] = blockOf(ff, x); ff.layers.splice(a, b - a + 1); }
        if (!ff.layers.length) ff.layers.push(new Layer('Katman 1', d.W, d.H)); ff.active = Math.min(ff.layers.length - 1, Math.max(0, ff.active - 1)); }); S.multi = null; S.maskEdit = false; break; }
    case 'layerClip': { if (!L) return; const sib = childrenOf(f.layers, L.parent ?? null); if (sib.indexOf(L) === 0 && !L.clip) { toast('En alttaki katman kırpılamaz.'); return; } S.setLayerProp(L, 'clip', !L.clip, L.clip ? 'Kırpma maskesini kaldır' : 'Kırpma maskesi'); break; }
    case 'layerMerge': {
      if (isGroup(L)) { structural('Grubu birleştir', (ff) => { const [a, b] = blockOf(ff, L), n = new Layer(L.name, d.W, d.H); composeFace(n.ctx, { layers: ff.layers.slice(a, b + 1).map(x => x === L ? Object.assign(Object.create(Object.getPrototypeOf(x)), x, { opacity: 1, blend: 'source-over', parent: null, clip: false, visible: true }) : x) }, d.W, d.H, null, null, d.W, d.H);
        /* the header copy is the root of that slice (parent: null), so a group nested in another group is drawn too */
        Object.assign(n, { parent: L.parent, opacity: L.opacity, blend: L.blend, visible: L.visible, clip: L.clip }); const first = ff.layers.slice(a, b).find(isPixel); if (first) n.material = { ...first.material }; n.touch(); ff.layers.splice(a, b - a + 1, n); ff.active = a; }); break; }
      const sib = childrenOf(f.layers, L.parent ?? null), si = sib.indexOf(L), lo = sib[si - 1]; if (!lo || !isPixel(lo) || !isPixel(L)) { toast('Altında birleştirilecek bir piksel katmanı yok.'); return; } if (!lo.visible) { toast('Alttaki katman gizli; önce onu göster.'); return; } if (!L.visible) { toast('Bu katman gizli; birleştirmeden önce onu göster.'); return; } const up = L; const tok = beginPixels(lo);
      // the lower layer is composed with its own opacity and mask, so the result looks as before; the merged layer then has opacity 100% and no mask (undo brings both back)
      const c2 = canvas(d.W, d.H, 'scratch'); composeFace(c2.getContext('2d'), { layers: [Object.assign(Object.create(Object.getPrototypeOf(lo)), lo, { blend: 'source-over', clip: false, style: {}, parent: null, visible: true }), Object.assign(Object.create(Object.getPrototypeOf(up)), up, { parent: null })] }, d.W, d.H, null, null, d.W, d.H);
      lo.ctx.clearRect(0, 0, d.W, d.H); lo.ctx.drawImage(c2, 0, 0); release(c2); const loOp = lo.opacity, loMask = lo.mask; lo.opacity = 1; lo.mask = null; lo.touch(); if (loMask) S.maskEdit = false; const pix = endPixels(tok, 'Aşağı birleştir'); const b0 = snapFace(f); f.layers.splice(f.layers.indexOf(up), 1); f.active = f.layers.indexOf(lo); const a0 = snapFace(f); dropPng(b0.layers, a0.layers);
      S.commit({ label: 'Aşağı birleştir', bytes: pix.bytes + layerBytes(up) + (loMask ? loMask.width * loMask.height * 4 : 0), undo() { pix.undo(); lo.opacity = loOp; lo.mask = loMask; lo.touch(); restoreFace(f, b0); }, redo() { pix.redo(); lo.opacity = 1; lo.mask = null; lo.touch(); restoreFace(f, a0); }, drop() { if (pix.drop) pix.drop(); } }); break; }
    case 'layerFlatten': { const vis = f.layers.filter(x => x.visible && ancestorsVisible(f.layers, x) && isPixel(x)); if (vis.length < 2) return; const n = new Layer('Birleştirilmiş', d.W, d.H); composeFace(n.ctx, f, d.W, d.H, null, null, d.W, d.H); n.material = { ...(vis[vis.length - 1].material) };
      // everything that is not drawn stays as it is: hidden layers and the whole content of hidden groups (with their tree)
      structural('Görünenleri birleştir', (ff) => { const keep = ff.layers.filter(x => !x.visible || !ancestorsVisible(ff.layers, x)); for (const k of keep) if (!keep.some(g => g.id === k.parent)) k.parent = null; ff.layers = [...keep, n]; ff.active = ff.layers.length - 1; }); break; }
    case 'layerGroup': S.groupLayers(S.multi && S.multi.size > 1 ? S.multi : null); S.multi = null; break;
    case 'layerUngroup': { const G = isGroup(L) ? L : f.layers.find(x => x.id === L.parent); if (!G) { toast('Seçili katman bir grupta değil.'); return; } S.ungroup(G); break; }
    case 'groupNew': S.addLayer('Grup ' + (f.layers.filter(isGroup).length + 1), null, { label: 'Yeni grup', kind: 'group' }); break;
    case 'maskAdd': S.addMask(false); break; case 'maskFromSel': if (!f.sel) { toast('Önce bir seçim yap.'); return; } S.addMask(true); break;
    case 'maskInvert': S.maskOp('invert'); break; case 'maskApply': S.maskOp('apply'); break; case 'maskDelete': S.maskOp('delete'); break; case 'maskToggle': S.maskOp('toggle'); break;
    case 'maskEdit': if (!L || !L.mask) { toast('Bu katmanda maske yok.'); return; } S.maskEdit = !S.maskEdit; buildLayers(S); buildOptions(S); toast(S.maskEdit ? 'Maske düzenleniyor: siyah gizler, beyaz gösterir.' : 'Katman pikselleri düzenleniyor.'); break;    case 'layerStyle': await layerStyleDialog(S); buildLayers(S); break;
    case 'layerMaterial': await materialDialog(S); break;
    case 'splitParts': await splitByParts(); break;
    case 'bake': await bakeCmd(); break;
    case 'layerViaCut': { if (!f.sel) { toast('Önce ayırmak istediğin yeri seç (Kement, Çerçeve ya da Parça Seç).'); return; } if (!L || L.locked) return; if (!isPixel(L)) { toast('Bu işlem piksel katmanları için.'); return; } const c2 = cutOut(L, f.sel, d.W, d.H), tok = beginPixels(L);
      const g2 = L.ctx; g2.save(); g2.globalCompositeOperation = 'destination-out'; g2.drawImage(f.sel, 0, 0); g2.restore(); L.touch(); const pix = endPixels(tok, 'Kes');
      /* the piece stays in the same group, right above its source */
      const n = new Layer(L.name + ' (kesilen)', d.W, d.H); Object.assign(n, { opacity: L.opacity, blend: L.blend, lockAlpha: L.lockAlpha, parent: L.parent ?? null, ownName: L.ownName, material: { ...L.material }, style: JSON.parse(JSON.stringify(L.style || {})) }); n.ctx.drawImage(c2, 0, 0); release(c2);
      const before = [...f.layers], ba = f.active; f.layers.splice(f.active + 1, 0, n); f.active++; const after = [...f.layers], aa = f.active;
      S.commit({ label: 'Seçimi yeni katmana kes', bytes: pix.bytes + layerBytes(n), undo() { pix.undo(); dropPng(f.layers, before); f.layers = [...before]; f.active = ba; }, redo() { pix.redo(); f.layers = [...after]; f.active = aa; }, drop() { if (pix.drop) pix.drop(); } }); break; }
    case 'layerViaCopy': { const c2 = cutOut(L, f.sel, d.W, d.H); S.addLayer(L.name + ' parça', (n) => { n.ctx.drawImage(c2, 0, 0); n.ownName = L.ownName; }, { label: 'Seçimi yeni katmana' }); release(c2); break; }
    case 'layerUp': { const sib = childrenOf(f.layers, L.parent ?? null), nx = sib[sib.indexOf(L) + 1]; if (nx) S.moveLayer(f.layers.indexOf(L), f.layers.indexOf(nx)); break; }
    case 'layerDown': { const sib = childrenOf(f.layers, L.parent ?? null), pv = sib[sib.indexOf(L) - 1]; if (pv) S.moveLayer(f.layers.indexOf(pv), f.layers.indexOf(L), null, L); break; }
    case 'selAll': S.setSel(maskFromPath(d.W, d.H, g => g.rect(0, 0, d.W, d.H)), 'Tümünü seç'); break;
    case 'selNone': if (f.sel) S.setSel(null, 'Seçimi kaldır'); break;
    case 'selInvert': { const before = selSnap(f); invertMask(f, d.W, d.H); pushSel(f, before, 'Seçimi ters çevir'); break; }
    /* the template mask itself becomes the selection (no copy): selections are immutable and never released, templates are never drawn into; 'Maskeyi seç' and 'Saydamlığı seç' still copy, because layer masks and layer pixels are mutable */
    case 'selGun': S.setSel(d.tpl[d.side].mask, 'Silahı seç'); break;
    case 'selLayer': if (!isPixel(L)) { toast('Piksel katmanı seç.'); return; } S.setSel(cloneCanvas(L.canvas, 'sel'), 'Saydamlığı seç'); break;
    case 'selGrow': case 'selShrink': case 'selFeather': { if (!f.sel) { toast('Önce bir seçim yap.'); return; } const v = await dialog({ title: { selGrow: 'Seçimi genişlet', selShrink: 'Seçimi daralt', selFeather: 'Seçimi yumuşat' }[c], fields: [{ key: 'r', label: 'Miktar (px)', type: 'range', min: 1, max: 200, value: pxDoc(10) }] }); if (!v) return;
      S.setSel(morphMask(f.sel, c === 'selShrink' ? -v.r : v.r, c === 'selFeather'), { selGrow: 'Genişlet', selShrink: 'Daralt', selFeather: 'Yumuşat' }[c]); break; }
    case 'zoomIn': S.view.zoomAt(1.25, S.view.cw / 2, S.view.ch / 2); break; case 'zoomOut': S.view.zoomAt(0.8, S.view.cw / 2, S.view.ch / 2); break;
    case 'zoomFit': S.view.fit(); break;
    case 'viewRulers': setView('rulers', !S.view.opts.rulers); S.view.fit(); break; case 'viewGuides': setView('guides', !S.view.opts.guides); break; case 'viewGrid': setView('grid', !S.view.opts.grid); break; case 'viewSnap': setView('snap', !S.view.opts.snap); toast(S.view.opts.snap ? 'Yapışma açık' : 'Yapışma kapalı'); break;
    case 'gridSize': { const v = await dialog({ title: 'Izgara aralığı', fields: [{ key: 'g', label: 'Aralık (px)', type: 'number', value: S.view.opts.gridSize, min: 2, max: 2000 }] }); if (v) { S.view.opts.gridSize = Math.max(2, +v.g); S.view.opts.grid = true; S.view.redrawOver(); saveSettings(); } break; }
    case 'guideNew': { const v = await dialog({ title: 'Yeni kılavuz', fields: [{ key: 'dir', label: 'Yön', type: 'select', value: 'v', options: [['v', 'Dikey'], ['h', 'Yatay']] }, { key: 'pos', label: 'Konum (px)', type: 'number', value: Math.round(d.W / 2), min: 0, max: 99999 }] }); if (v) { d.guides = d.guides || { v: [], h: [] }; d.guides[v.dir].push(+v.pos); S.view.opts.guides = true; S.view.redrawOver(); markDirty(); } break; }
    case 'guideClear': if (d.guides) { d.guides = { v: [], h: [] }; S.view.redrawOver(); markDirty(); } break;
    case 'viewRotReset': S.view.setRotation(0); break; case 'viewRotL': S.view.setRotation(S.view.rot - Math.PI / 2); break; case 'viewRotR': S.view.setRotation(S.view.rot + Math.PI / 2); break; case 'zoom100': S.view.setZoom(1); break;
    case 'viewLines': setView('lines', !S.view.opts.lines); break; case 'viewShade': setView('shade', !S.view.opts.shade); break; case 'viewParts': setView('parts', !S.view.opts.parts); break; case 'viewDim': setView('dim', !S.view.opts.dim); break;
    case 'view3d': toggle3d(); break;
    case 'perf:auto': case 'perf:normal': case 'perf:hafif': await setPerfSetting(c.slice(5)); break; case 'perfInfo': await perfDialog(); break;
    case 'help': helpDialog(); break; case 'lang:tr': case 'lang:en': case 'lang:ru': case 'lang:de': await changeLang(c.slice(5)); break; case 'keymap': await keymapDialog(); break;
    case 'checkUpdate': { S.manualUpdate = true; const r = await api.update.check(); if (r.state === 'dev') toast('Geliştirme sürümünde güncelleme denetlenmez.'); else if (r.state === 'unavailable') toast('Güncelleyici bulunamadı.'); else if (r.state === 'error') toast('Güncelleme denetlenemedi: ' + r.message, 4000); else toast('Güncelleme denetleniyor…'); break; } case 'shortcuts': helpDialog('shortcuts'); break;
    case 'openGuns': api.shell.open(await api.guns.dir()); break;
    case 'openPacks': api.shell.open(await api.guns.packDir()); break;
    /* template packs: a folder of template folders (or one template folder) is copied into the user's packs; already installed templates are skipped */
    case 'importPack': { const src = await api.dlg.dir({ title: 'Şablon paketinin klasörünü seç' }); if (!src) return; toast('Şablonlar kopyalanıyor…', 20000);
      const r = await api.guns.importPack(src); await S.reloadTemplates();
      toast(r.added.length ? (r.skipped.length ? `${r.added.length} şablon eklendi, ${r.skipped.length} şablon zaten kurulu.` : `${r.added.length} şablon eklendi.`) : r.skipped.length ? `Bu klasördeki ${r.skipped.length} şablon zaten kurulu.` : 'Bu klasörde şablon bulunamadı (her şablon klasöründe meta.json, id_L.png ve model.bin.gz olmalı).', 6000); break; }
    case 'palette': commandPalette(); break;
    case 'requestClose': await requestClose(); break;
  }
};
// opening a file replaces the open document: unsaved changes are never dropped without asking
/* unsaved work before New / Open: Kaydet, Kaydetme or İptal, as when closing the window; true = go on. 'Kaydetme' first puts a safety copy
   of the work aside (discardCopy: the last 5, offered on the home screen under Kurtarılabilir çalışmalar), so a wrong click loses nothing */
async function askUnsaved(title) { if (!(S.doc && (S.doc.dirty || floatPending()))) return true; let discard = false;
  const pr = dialog({ title, fields: [{ type: 'info', label: 'Kaydedilmemiş değişiklikler var. Kaydedilsin mi?' }], ok: 'Kaydet' }), mf = $('#modalRoot .back .mf');
  if (mf) mf.insertBefore(h('button', { class: 'btn discard', onclick: (e) => { discard = true; e.currentTarget.parentElement.querySelector('.btn:not(.accent):not(.discard)').click(); } }, 'Kaydetme'), mf.querySelector('.accent'));
  const v = await pr; if (v) return !!(await saveProject(false)); if (!discard) return false; await discardCopy(); return true; }
async function okToReplace() { return askUnsaved('Aç'); }
const DISCARD_KEEP = 5;
async function discardCopy() { const d = S.doc; if (!d) return; try { if (S.float) S.commitFloat('Taşı'); const name = d.path ? d.path.split(/[\\/]/).pop().replace(/\.kskin$/i, '') : (d.meta.custom ? d.meta.name : d.meta.name + ' skin');
    const file = (await api.user.path()) + '\\autosave\\atilan\\' + fileSafe(name) + '_' + Date.now() + '.kskin', json = await serialize(d, { ...projectExtra(d), fullResSource: !!d.fullResSource, fileRes: d.fileRes || null, minRes: d.minRes ?? null });
    await api.fs.write(file, await api.gz.pack(json)); const list = [{ path: file, name, time: Date.now() }, ...(await api.user.readJson('atilan.json', []) || [])];
    for (const old of list.slice(DISCARD_KEEP)) await api.fs.del(old.path).catch(() => {}); await api.user.writeJson('atilan.json', list.slice(0, DISCARD_KEEP)); } catch (e) { api.log('discard copy', e && e.message); } }
/* a safety copy opened from the home screen: the work comes back unsaved (Kaydet asks where). The copy and its file go only once the work is
   on screen and in the autosave slot; one that could not be opened stays where it is */
async function openDiscarded(it) { const missing = !(await api.fs.exists(it.path));
  if (!missing) { if (!(await openProject(it.path, { recent: false }))) return; S.doc.path = null; S.doc.dirty = true; updateTitle(); if (!(await autosaveNow())) return; }
  else toast(tr('Dosya bulunamadı (taşınmış ya da silinmiş olabilir):') + ' ' + it.name, 5000);
  const list = (await api.user.readJson('atilan.json', []) || []).filter(x => x.path !== it.path); await api.user.writeJson('atilan.json', list); await api.fs.del(it.path).catch(() => {}); if (missing) showHome(); }
// a file given at start (double-clicked .kskin) waits until the start is done: the home screen shown at the end of the start would close it again
let started = false, pendingOpen = null;
// a file handed over while a dialog is open (or a drag runs) waits too, and opens once the dialog has closed
api.onMenu(async (c, arg) => { if (c === 'devReload') { try { await autosaveNow(); } catch (e) { /* the reload goes ahead */ } location.reload(); return; } if (c === 'openPath') { if (!started) { pendingOpen = arg; return; } if ($('#modalRoot').children.length) { if (!pendingOpen) toast('Önce açık pencereyi kapat; dosya sonra açılacak.', 5000); pendingOpen = arg; return; } if (dragging()) { pendingOpen = arg; runPendingOpen(); return; } if (!(await okToReplace())) return; openProject(arg); } else S.cmd(c); });
let pendingTimer = null;
function runPendingOpen() { clearTimeout(pendingTimer); if (!started || !pendingOpen) return;
  /* a moment later: the code that closed the dialog may open the next one (or a native save box) right away */
  pendingTimer = setTimeout(async () => { if (!pendingOpen || $('#modalRoot').children.length) return; if (dragging()) { runPendingOpen(); return; } const p = pendingOpen; pendingOpen = null; if (await okToReplace()) await openProject(p); }, 400); }
new MutationObserver(() => { if (!$('#modalRoot').children.length) runPendingOpen(); }).observe($('#modalRoot'), { childList: true });
function setView(k, v) { S.view.opts[k] = v; const id = { lines: '#vLines', shade: '#vShade', parts: '#vParts', dim: '#vDim' }[k]; if (id) $(id).checked = v; S.view.redraw(); S.view.redrawOver(); saveSettings(); }
for (const [id, k] of [['#vLines', 'lines'], ['#vShade', 'shade'], ['#vParts', 'parts'], ['#vDim', 'dim']]) $(id).onchange = (e) => setView(k, e.target.checked);
$$('.side-tab').forEach(b => b.onclick = () => setSide(b.dataset.side));

// ---------- pointer input ----------
const viewEl = $('#view'); let spaceDown = false, panning = null, activePointer = null, altPick = false, sizeDrag = null, noCtxMenu = false;
// one pointer at a time: a palm or second finger during a stroke is ignored (a pointer whose capture is gone no longer counts)
const otherPointer = (e) => activePointer != null && e.pointerId !== activePointer && viewEl.hasPointerCapture(activePointer);
// a drag is running on the canvas (or a stroke on the 3D model): tools, sides and document commands wait until it ends
const dragging = () => (activePointer != null && viewEl.hasPointerCapture(activePointer)) || !!p3s;
viewEl.addEventListener('pointerdown', (e) => {
  if (!S.doc || $('#modalRoot').children.length || otherPointer(e)) return; viewEl.setPointerCapture(e.pointerId); activePointer = e.pointerId; let p = S.view.toDoc(e.offsetX, e.offsetY);
  const R = S.view.rulerPx(); if (R && e.button === 0 && (e.offsetY < R || e.offsetX < R) && !S.view.rot) { S.view.opts.guides = true; S.guideDrag = { dir: e.offsetY < R ? 'h' : 'v', pos: e.offsetY < R ? p[1] : p[0] }; return; }
  /* Ctrl drags a guide only for tools that have no Ctrl action of their own (straight line, anchor editing) */
  const G = S.doc.guides; if (e.button === 0 && G && S.view.opts.guides && (S.tool.id === 'move' || (e.ctrlKey && !['brush', 'eraser', 'clone', 'smudge', 'dodge', 'burn', 'pen'].includes(S.tool.id)))) { const tol = 4 / S.view.scale; let hit = null; G.v.forEach((x, i) => { if (Math.abs(p[0] - x) < tol) hit = { dir: 'v', i }; }); G.h.forEach((y, i) => { if (Math.abs(p[1] - y) < tol) hit = { dir: 'h', i }; });
    if (hit) { const arr = hit.dir === 'v' ? G.v : G.h; const pos = arr.splice(hit.i, 1)[0]; S.guideDrag = { dir: hit.dir, pos, orig: pos, fromDoc: true }; return; } }
  if (S.tool.snaps && !e.altKey) p = S.view.snap(p);
  if (e.button === 1 || spaceDown || (e.button === 0 && S.tool.id === 'hand')) { panning = [e.offsetX, e.offsetY]; S.setCursor('grabbing'); return; }
  /* Alt + right-drag (Photoshop style): left/right changes the brush size, up/down the hardness of a round brush; the ring stays where the drag started */
  if (e.button === 2 && e.altKey && S.tool.cursorRadius && S.opts[S.tool.id] && S.opts[S.tool.id].size != null) { const b = S.brushOf ? S.brushOf(S.tool.id) : null;
    sizeDrag = { x: e.clientX, y: e.clientY, size: S.opts[S.tool.id].size, b: b && b.kind === 'round' ? b : null, hard: b && b.kind === 'round' ? (b.hardness ?? 1) : null, mouse: [e.offsetX, e.offsetY] }; noCtxMenu = true; return; }
  if (e.button === 2) return;
  if (e.altKey && ['brush', 'eraser', 'gradient', 'bucket', 'shape', 'smudge', 'dodge', 'burn'].includes(S.tool.id)) { altPick = true; S.tools.eyedropper.down(e, p); return; }
  if (S.float && S.tool.id !== 'transform' && S.tool.id !== 'move') S.commitFloat('Taşı');
  S.tool.down && S.tool.down(e, p);
});
viewEl.addEventListener('pointermove', (e) => {
  if (!S.doc || otherPointer(e)) return; let p = S.view.toDoc(e.offsetX, e.offsetY); S.view.mouse = [e.offsetX, e.offsetY];
  if (S.guideDrag) { const q = S.view.snap(p); S.guideDrag.pos = Math.round(S.guideDrag.dir === 'v' ? q[0] : q[1]); S.view.redrawOver(); return; }
  if (S.tool.snaps && !e.altKey && e.buttons) p = S.view.snap(p);
  $('#stPos').textContent = `x ${Math.round(p[0])}  y ${Math.round(p[1])}`;
  if (panning) { S.view.pan(e.offsetX - panning[0], e.offsetY - panning[1]); panning = [e.offsetX, e.offsetY]; return; }
  if (sizeDrag) { const sd = sizeDrag, o = S.opts[S.tool.id]; if (!o) return; o.size = clamp(Math.round(sd.size + (e.clientX - sd.x) * 2 / S.view.scale), 1, 1500);
    if (sd.b) sd.b.hardness = Math.round(clamp(sd.hard - (e.clientY - sd.y) / 200) * 100) / 100; S.view.mouse = sd.mouse; S.view.redrawOver();
    $('#stPos').textContent = tr('Boyut') + ' ' + o.size + ' px' + (sd.b ? ' · ' + tr('Sertlik') + ' ' + Math.round(sd.b.hardness * 100) + '%' : ''); return; }
  if (altPick) { S.tools.eyedropper.move(e, p); return; }
  if (S.tool.move) S.tool.move(e, p); S.view.redrawOver();
});
// a guide dragged back onto the ruler is removed (and the document is changed); a cancelled drag puts a document guide back where it was
const endPointer = (e) => { if (otherPointer(e)) return; activePointer = null;
  if (S.guideDrag) { const gd = S.guideDrag, d = S.doc, R = S.view.rulerPx(); S.guideDrag = null; if (!d) return; const overRuler = R && (e.offsetY < R || e.offsetX < R); d.guides = d.guides || { v: [], h: [] };
    if (e.type !== 'pointerup') { if (gd.fromDoc) d.guides[gd.dir].push(gd.orig); } else if (!overRuler && gd.pos >= 0 && gd.pos <= (gd.dir === 'v' ? d.W : d.H)) { d.guides[gd.dir].push(gd.pos); markDirty(); } else if (gd.fromDoc) markDirty(); S.view.redrawOver(); return; }
  if (panning) { panning = null; setCursorForTool(); if (spaceDown) S.setCursor('grab'); return; } if (sizeDrag) { if (sizeDrag.b) saveBrushOverrides(S.brushes); sizeDrag = null; buildOptions(S); S.view.redraw(); return; } if (altPick) { altPick = false; return; } if (S.tool.up && S.doc) S.tool.up(e, S.view.toDoc(e.offsetX, e.offsetY)); };
viewEl.addEventListener('pointerup', endPointer); viewEl.addEventListener('pointercancel', endPointer);
/* capture lost without an up or a cancel (the drag pointer still counts as active): the drag is ended here (a dragged guide goes back), so nothing stays "down" */
viewEl.addEventListener('lostpointercapture', (e) => { if (e.pointerId === activePointer) endPointer(e); });
viewEl.addEventListener('pointerleave', () => { S.view.mouse = null; S.view.redrawOver(); });
viewEl.addEventListener('contextmenu', (e) => { e.preventDefault(); if (noCtxMenu) { noCtxMenu = false; return; } if (!S.doc) return; const p = S.view.toDoc(e.offsetX, e.offsetY);
  contextMenu(e.clientX, e.clientY, [{ label: 'Bu parçayı seç', fn: () => { const m = partMaskAt(p); if (m) S.applySel(m, 'new', 'Parça seç'); } }, { label: 'Parçayı seçime ekle', fn: () => { const m = partMaskAt(p); if (m) S.applySel(m, 'add', 'Parça ekle'); } }, { label: 'Seçimi kaldır', fn: () => S.cmd('selNone') }, '-',
    { label: 'Buradaki katmanı seç', fn: () => S.pickLayerAt(p) }, { label: 'Yeni katman', fn: () => S.cmd('layerNew') }, { label: 'Serbest dönüştür (Ctrl+T)', fn: () => S.cmd('transform') }, { label: 'Fotoğraf yerleştir…', fn: () => S.cmd('place') }, '-', { label: 'Ekrana sığdır', fn: () => S.view.fit() }]); });
import { partMask } from './paint.js';
const partMaskAt = (p) => partMask(S.doc.tpl[S.doc.side], S.doc.W, S.doc.H, p[0], p[1]);
viewEl.addEventListener('wheel', (e) => { if (!S.doc) return; e.preventDefault(); if (e.shiftKey) { S.view.pan(-e.deltaY, 0); return; } S.view.zoomAt(Math.pow(1.0015, -e.deltaY), e.offsetX, e.offsetY); $('#stZoom').textContent = Math.round(S.view.scale * 100) + '%'; }, { passive: false });
S.onViewChange = () => { $('#stZoom').textContent = Math.round(S.view.scale * 100) + '%' + (S.view.rot ? '  ·  ' + Math.round(S.view.rot * 180 / Math.PI) + '°' : ''); };

// ---------- keyboard ----------
let TOOL_KEYS = {}; function rebuildToolKeys() { TOOL_KEYS = {}; for (const t of Object.values(S.tools)) if (typeof t.key === 'string' && t.key && !t.hidden) (TOOL_KEYS[t.key.toLowerCase()] = TOOL_KEYS[t.key.toLowerCase()] || []).push(t.id); } rebuildToolKeys();
window.addEventListener('keydown', (e) => {
  if ($('#modalRoot').children.length || isTyping() || !S.doc || $('#editor').hidden) return;
  /* no tool switch, side switch or edit in the middle of a drag (the stroke would be lost); Tab must not move the focus either. Escape still reaches the tool (it drops a Ctrl straight line or a freehand lasso), except Free Transform, whose Escape cancels the float under the handle drag */
  if (dragging()) { if (e.key === 'Escape' && S.tool.id !== 'transform' && S.tool.onKey && S.tool.onKey(e)) { e.preventDefault(); return; } if (e.key === 'Tab') e.preventDefault(); return; }
  if (S.tool.onKey && S.tool.onKey(e)) { e.preventDefault(); return; }
  if (S.float && (e.key === 'Enter')) { S.commitFloat(S.float.kind === 'move' ? 'Taşı' : 'Serbest dönüştür'); e.preventDefault(); return; }
  if (S.float && e.key === 'Escape') { S.cancelFloat(); e.preventDefault(); return; }
  if (e.key === ' ' && !spaceDown) { spaceDown = true; S.setCursor('grab'); S.hideCursor = true; e.preventDefault(); return; }
  if (e.key === 'Tab') { e.preventDefault(); S.cmd('toggleSide'); return; }
  if (e.key === '\\') { e.preventDefault(); S.cmd('maskEdit'); return; }
  /* AltGr arrives as Ctrl + Alt: on Turkish Q / German keyboards [ ] { } are AltGr keys (only those pass, so Ctrl+Alt shortcuts never pick a tool) */
  if ((e.ctrlKey || e.metaKey) && !(e.getModifierState && e.getModifierState('AltGraph') && '[]{}'.includes(e.key))) return;
  /* Turkish Q: the key printed I types the dotless ı */
  const k = e.key === 'ı' || e.key === 'İ' ? 'i' : e.key.toLowerCase();
  // Delete works on the mask while the mask is edited (hiding there, like the eraser); a pending transform is applied first
  if (k === 'delete' || k === 'backspace') { const d = S.doc, L = d.layer; if (!L || L.locked) return; if (!d.face.sel) { toast('Silmek için önce seçim yap (ya da katmanı sil).'); return; } if (!S.maskTarget() && (!isPixel(L) || L.text)) { toast('Bir boya katmanı seç.'); return; } if (S.float) S.commitFloat(S.float.kind === 'move' ? 'Taşı' : 'Serbest dönüştür'); const T = S.maskTarget() || L; const tok = beginPixels(T, padBox(selBox(d.face.sel), 2, d.W, d.H));
    /* with the transparency lock on, Delete fills the selection with the background colour (like Photoshop) instead of removing pixels */
    if (T === L && L.lockAlpha) fillThrough(L, d.face.sel, { color: S.bg, W: d.W, H: d.H }); else { const g = T.ctx; g.save(); g.globalCompositeOperation = 'destination-out'; g.drawImage(d.face.sel, 0, 0); g.restore(); T.touch(); } S.commit(endPixels(tok, 'Sil')); return; }
  if (k.startsWith('arrow') && S.tool.id === 'move') { const s = e.shiftKey ? 10 : 1; const dx = k === 'arrowleft' ? -s : k === 'arrowright' ? s : 0, dy = k === 'arrowup' ? -s : k === 'arrowdown' ? s : 0; S.tools.move.nudge(dx, dy); e.preventDefault(); return; }
  /* [ ] size, Shift+[ ] hardness (Shift+[ types { on US keyboards, AltGr gives { } directly on Turkish Q) */
  /* 'Opaklık %50' in Turkish; other languages get the word translated and the number before the % sign (the toast's own lookup has no key for the glued form) */
  const pctMsg = (w, n) => currentLang() === 'tr' ? `${w} %${n}` : `${tr(w)} ${n}%`;
  const br = k === '[' || k === '{' ? -1 : k === ']' || k === '}' ? 1 : 0;
  if (br) { const o = S.opts[S.tool.id]; if (!o) return; if (e.shiftKey || k === '{' || k === '}') { /* only tools that paint with a brush (others would change the first brush's hardness) */ if (!('brushId' in o)) return; const b = S.brushOf(S.tool.id); if (b.kind === 'round') { b.hardness = clamp((b.hardness ?? 1) + br * 0.25); saveBrushOverrides(S.brushes); toast(pctMsg('Sertlik', Math.round(b.hardness * 100))); } } else if (o.size != null) { o.size = clamp(Math.round(o.size * (br > 0 ? 1.15 : 1 / 1.15) + br), 1, 1500); } buildOptions(S); S.view.redraw(); return; }
  if (/^[0-9]$/.test(k)) { const o = S.opts[S.tool.id]; if (o && o.opacity != null) { o.opacity = k === '0' ? 100 : +k * 10; buildOptions(S); toast(pctMsg('Opaklık', o.opacity)); } return; }
  if (k === 'x') { S.swapColors(); return; } if (k === 'd') { S.defaultColors(); return; }
  if (k === 'escape') { if (S.doc.face.sel) S.cmd('selNone'); return; }
  const ids = TOOL_KEYS[k]; if (ids) { let id = ids[0]; if (ids.includes(S.tool.id)) id = e.shiftKey ? ids[(ids.indexOf(S.tool.id) + 1) % ids.length] : S.tool.id; else { const grp = TOOL_ORDER.find(g => Array.isArray(g) && g.includes(ids[0])); if (grp && S.groupPick && S.groupPick[grp[0]] && ids.includes(S.groupPick[grp[0]])) id = S.groupPick[grp[0]]; } S.setTool(id); }
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; setCursorForTool(); } });
// focus lost while Space is held (Alt+Tab, a native dialog): its keyup never comes, so the hand would stick to every click
window.addEventListener('blur', () => { if (spaceDown) { spaceDown = false; setCursorForTool(); } panning = null; altPick = false; });

// ---------- drag & drop ----------
const stage = $('#stage');
stage.addEventListener('dragover', (e) => { e.preventDefault(); stage.classList.add('drop'); });
stage.addEventListener('dragleave', () => stage.classList.remove('drop'));
stage.addEventListener('drop', async (e) => { e.preventDefault(); stage.classList.remove('drop'); const paths = [...e.dataTransfer.files].map(f => api.filePath(f)).filter(Boolean); if (paths.length && S.doc) await openImageFiles(paths); });
document.addEventListener('dragover', (e) => e.preventDefault()); document.addEventListener('drop', async (e) => { e.preventDefault(); if (S.doc) return; const paths = [...e.dataTransfer.files].map(f => api.filePath(f)); const kp = paths.find(p => p.toLowerCase().endsWith('.kskin')); if (kp) openProject(kp); });

// ---------- 3D preview ----------
let P3 = null, p3timer = null, p3init = null, p3seq = 0; const maps3d = {};
// no usable WebGL (no GPU, a blocked driver): new Preview3D throws, P3 stays null and the caller keeps the panel closed
async function ensure3d() { if (P3) return P3; if (!p3init) p3init = (async () => { try { const { Preview3D } = await import('./preview3d.js'); P3 = new Preview3D($('#p3canvasWrap')); P3._aa = PERF.aa3d !== false; P3.setGame(!!S.ui.p3game); $('#p3game').classList.toggle('on', !!S.ui.p3game); /* a rebuilt preview keeps the chosen light and background */ try { applyLight(); await loadBgImage(); } catch (e) { console.warn('3D light', e); } } catch (e) { console.error('3D preview', e); P3 = null; } finally { p3init = null; } return P3; })(); return p3init; }
// the panel is shown only once the preview exists; a later call (open or close) wins over one still waiting
async function toggle3d(force) { const el = $('#preview3d'); const on = force ?? el.hidden; if (on && S.doc && S.doc.meta.custom) { toast('3D önizleme sadece silah skinlerinde var.'); return; } const seq = ++p3seq; if (on && el.hidden && force === undefined) await offerMirror('3d'); if (!on) { el.hidden = true; P3 && P3.show(false); return; }
  const p = await ensure3d(); if (seq !== p3seq) return; if (S.doc && S.doc.meta.custom) { el.hidden = true; return; } if (!p) { el.hidden = true; toast('3D önizleme bu bilgisayarda açılamıyor (WebGL yok).', 5000); return; }
  el.hidden = false; p.show(true); if (S.doc && p.gunId !== S.doc.meta.id) { const m = S.doc.meta; p.setGun(m, await api.guns.model(m.id)); p.gunId = m.id; maps3d.rev = {}; } update3d(true); }
// the 3D preview works on maps at most 2048 px wide (about 9x less to compose and upload than the full texture),
// only for the face that changed, and waits until painting pauses
S.schedule3d = () => { if (!P3 || $('#preview3d').hidden) return; clearTimeout(p3timer); p3timer = setTimeout(() => { if (S.live) { S.schedule3d(); return; } (window.requestIdleCallback || setTimeout)(() => update3d(), { timeout: 400 }); }, 350); };
/* scale of the 3D maps: the performance mode's size, or with 'Oyundaki gibi' the Roblox export's (1024 px atlas), so fine detail looks as it will in game */
const k3d = (d) => (S.ui.p3game ? Math.min(1, atlasLayout(d, 1024).k) : Math.min(1, PERF.max3d / d.W));
function update3d(all) { if (!P3 || !S.doc) return; const d = S.doc; maps3d.rev = maps3d.rev || {}; const k = k3d(d), w = Math.round(d.W * k), hh = Math.round(d.H * k);
  const changed = []; syncMirror();
  /* 🧵 Dikiş: the folded faces blend the two pages in the shader (kSeam) */
  P3.setSeam(seamOn(d));
  for (const s of ['L', 'R']) { if (!all && maps3d.rev[s] === S.faceRev[s] && maps3d[s]) continue; changed.push(s);
    /* the maps are drawn straight into the 3D canvases (no temporaries); a canvas that already feeds a texture is reused only at its own size (three.js texture storage cannot change size), otherwise a new set is made */
    const tgt = maps3d[s] && maps3d[s].color.width === w && maps3d[s].color.height === hh ? maps3d[s] : (maps3d[s] = { color: canvas(w, hh, '3d'), mtl: canvas(w, hh, '3d'), hei: canvas(w, hh, '3d'), emi: canvas(w, hh, '3d') });
    flattenFace(d, s, '#5b606a', k, null, tgt.color); for (const kind of ['mtl', 'hei', 'emi']) materialMap(d, s, k, kind, tgt[kind]);
    maps3d.rev[s] = S.faceRev[s]; }
  if (changed.length) P3.setMaps(maps3d, changed); }
// ---- 3D panel: paint on the model, still render, turntable video ----
/* like setSide: the face being left is mirrored first (a stroke across the seam onto a live-mirror face would otherwise break the link before the mirror got the source part) */
function sideNoAsk(s) { if (!S.doc || S.doc.side === s) return; syncMirror(); S.doc.side = s; S.multi = null; S.maskEdit = false; $$('.side-tab').forEach(b => b.classList.toggle('on', b.dataset.side === s)); buildLayers(S); S.view.antsKey = ''; S.view.redraw(); }
// a point on the model -> side page and pixel; faces that look up / down use the fold of the preview (fold.js): page by the half of the gun, v into the page
function hitToDoc(hit) { const d = S.doc, m = d.meta, hy = m.y[1] - m.y[0], k = foldWeight(hit.n.x), top = k >= 0.5 && Math.abs(hit.n.y) >= 0.05 && hit.ax != null;
  const side = top ? (hit.p.x >= hit.cx ? 'L' : 'R') : (hit.n.x >= 0 ? 'L' : 'R'), u = (m.z[0] - hit.p.z) / (m.z[0] - m.z[1]);
  const v = (m.y[1] - hit.p.y) / hy + (hit.ax != null ? foldDv(hit.ax, hit.p.x, hit.cx, hit.n.y, k, hy, ...(hit.rb ? [hit.p.y, hit.rb[0], hit.rb[1]] : [])) : 0); return { side, p: [(side === 'L' ? u : 1 - u) * d.W, v * d.H] }; }
S.hitToDoc = hitToDoc;
const fakeEv = (dp, e) => { const [sx, sy] = S.view.toScr(dp[0], dp[1]); return { offsetX: sx, offsetY: sy, pointerType: e.pointerType || 'mouse', pressure: e.pressure || 0.5, buttons: 1, detail: 1, shiftKey: false, altKey: false, ctrlKey: false, getCoalescedEvents: () => [] }; };
let p3s = null, p3live = 0;
function update3dLive() { if (!P3 || !S.doc || !S.live || performance.now() - p3live < 110) return; p3live = performance.now(); const d = S.doc, s = d.side, k = k3d(d); if (!maps3d[s]) return;
  /* the map may still have the size of an earlier mode (or document): the live colour is fitted to it */
  const c = maps3d[s].color, w = Math.max(1, Math.round(d.W * k)), hh = Math.max(1, Math.round(d.H * k));
  /* a map of the right size is drawn into directly; any other size keeps the fitted copy, so the texture's canvas never changes size */
  if (c.width === w && c.height === hh) flattenFace(d, s, '#5b606a', k, S.live, c);
  else { const col = flattenFace(d, s, '#5b606a', k, S.live), g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.drawImage(col, 0, 0, c.width, c.height); release(col); }
  P3.setMaps(maps3d, [s]); }
function wire3dPaint() { const dom = P3.renderer.domElement; if (dom._wired) return; dom._wired = true;
  dom.addEventListener('pointerdown', (e) => { if (!P3.paintMode || e.button !== 0 || !S.doc) return; const hit = P3.pick(e.clientX, e.clientY); if (!hit) return; e.preventDefault(); try { dom.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
    if (!['brush', 'eraser', 'clone', 'dodge', 'burn', 'smudge'].includes(S.tool.id)) S.setTool('brush'); const h3 = hitToDoc(hit); sideNoAsk(h3.side); p3s = { side: h3.side }; S.tool.down(fakeEv(h3.p, e), h3.p); update3dLive(); });
  dom.addEventListener('pointermove', (e) => { if (!p3s || !e.buttons) return; const hit = P3.pick(e.clientX, e.clientY); if (!hit) return; const h3 = hitToDoc(hit);
    if (h3.side !== p3s.side) { S.tool.up(); sideNoAsk(h3.side); p3s.side = h3.side; S.tool.down(fakeEv(h3.p, e), h3.p); } else S.tool.move(fakeEv(h3.p, e), h3.p); update3dLive(); });
  const end = () => { if (!p3s) return; p3s = null; S.tool.up(); maps3d.rev = {}; S.schedule3d(); }; dom.addEventListener('pointerup', end); dom.addEventListener('pointercancel', end); }
$('#p3paint').onclick = (e) => { if (!P3) return; P3.setPaintMode(!P3.paintMode); e.currentTarget.classList.toggle('on', P3.paintMode); wire3dPaint(); $('.p3-hint').textContent = P3.paintMode ? 'sol tık: boya · sağ tık: döndür · tekerlek: yakınlaş' : 'sol tık: döndür · sağ tık: kaydır · tekerlek: yakınlaş'; toast(P3.paintMode ? '3D boyama açık: sol tık boyar, sağ tık döndürür.' : '3D boyama kapalı.'); };
/* while a turntable video records, Render / Video / FPS / Sıfırla wait (they would change the size or the camera of the recording) */
const p3busy = () => { if (P3 && P3.recording) { toast('Video kaydediliyor; bitince tekrar dene.'); return true; } return false; };
$('#p3render').onclick = async () => { if (!P3 || p3busy()) return; const v = await dialog({ title: '3D Render', fields: [{ key: 'size', label: 'Boyut', type: 'select', value: '1920x1080', options: [['1920x1080', 'Full HD — 1920 × 1080'], ['2560x1440', '2K — 2560 × 1440'], ['3840x2160', '4K — 3840 × 2160'], ['2048x2048', 'Kare — 2048 × 2048']] }, { key: 'bg', label: 'Arka plan', type: 'select', value: 'scene', options: [['scene', 'Önizlemedeki gibi'], ['dark', 'Koyu'], ['light', 'Açık'], ['transparent', 'Saydam (PNG)']] }] }); if (!v) return;
  const [w, hh] = v.size.split('x').map(Number); const p = await api.dlg.save({ defaultPath: `${S.doc.meta.id}_render.png`, filters: [{ name: 'PNG', extensions: ['png'] }] }); if (!p) return; toast('Render alınıyor…');
  try { await api.fs.write(p, await P3.renderStill(w, hh, v.bg)); toast('Kaydedildi: ' + p.split(/[\\/]/).pop()); } catch (err) { toast(`Render alınamadı: ${err.message}`, 4000); } };
$('#p3video').onclick = async () => { if (!P3 || p3busy()) return; const v = await dialog({ title: 'Döner Tabla Videosu', fields: [{ key: 'sec', label: 'Süre (sn)', type: 'range', min: 3, max: 20, value: 6 }, { key: 'size', label: 'Boyut', type: 'select', value: '1920x1080', options: [['1280x720', '720p'], ['1920x1080', '1080p'], ['1080x1080', 'Kare 1080'], ['1080x1920', 'Dikey (telefon) 1080 × 1920']] }, { key: 'fps', label: 'Kare hızı', type: 'select', value: '30', options: [['30', '30 fps'], ['60', '60 fps']] }, { key: 'bg', label: 'Arka plan', type: 'select', value: 'scene', options: [['scene', 'Önizlemedeki gibi'], ['dark', 'Koyu'], ['light', 'Açık']] }] }); if (!v) return;
  const [w, hh] = v.size.split('x').map(Number); toast(`Video kaydediliyor… (${v.sec} sn)`, v.sec * 1000 + 12000); try { const out = await P3.recordTurntable({ seconds: +v.sec, w, h: hh, fps: +v.fps, bg: v.bg }); const p = await api.dlg.save({ defaultPath: `${S.doc.meta.id}_doner_tabla.${out.ext}`, filters: [{ name: out.ext.toUpperCase(), extensions: [out.ext] }] }); if (p) { await api.fs.write(p, out.buf); toast('Kaydedildi: ' + p.split(/[\\/]/).pop()); } } catch (err) { toast(err && err.message === 'WebGL yok' ? '3D önizleme bu bilgisayarda açılamıyor (WebGL yok).' : 'Video alınamadı: ' + err.message, err && err.message === 'WebGL yok' ? 5000 : 4000); } };
$('#p3game').onclick = (e) => { if (p3busy()) return; S.ui.p3game = !S.ui.p3game; e.currentTarget.classList.toggle('on', S.ui.p3game); if (P3) { P3.setGame(S.ui.p3game); update3d(true); } saveSettings(); toast(S.ui.p3game ? 'Oyundaki gibi: Roblox dokusunun netliği ve malzemeleri gösteriliyor.' : 'Önizleme tam netlikte.', 3000); };
$('#btn3d').onclick = () => toggle3d(); $('#p3close').onclick = () => toggle3d(false); $('#p3reset').onclick = () => P3 && !p3busy() && P3.reset(); $('#p3fps').onclick = () => P3 && !p3busy() && P3.fps();
/* 💡 Işık: key light direction / strength / colour, reflections, exposure and the background (a colour or the user's picture), kept in the settings */
const P3L_DEF = { preset: 'studio', az: 34, el: 48, key: 160, keyCol: '#ffffff', env: 100, envRot: 0, exp: 100, bgCol: '#16171b' };
const P3_PRESETS = { studio: { env: 100, key: 160, keyCol: '#ffffff', bgCol: '#16171b' }, dark: { env: 35, key: 220, keyCol: '#ffffff', bgCol: '#08090b' }, warm: { env: 80, key: 180, keyCol: '#ffd9a8', bgCol: '#1d1712' } };
const P3L_IDS = [['p3env', 'preset'], ['p3az', 'az'], ['p3el', 'el'], ['p3key', 'key'], ['p3keyCol', 'keyCol'], ['p3envI', 'env'], ['p3envRot', 'envRot'], ['p3exp', 'exp'], ['p3bgCol', 'bgCol']];
const p3l = () => (S.ui.p3light = { ...P3L_DEF, ...(S.ui.p3light || {}) });
function applyLight() { if (!P3) return; const L = p3l(); P3.setLight({ az: +L.az, el: +L.el, key: L.key / 100, keyCol: L.keyCol, env: L.env / 100, envRot: +L.envRot, exp: L.exp / 100 }); if (!P3.bgTex) P3.setBackground(L.bgCol, null); else P3.bgColor = L.bgCol; }
function syncLightUi() { const L = p3l(); for (const [id, k] of P3L_IDS) $('#' + id).value = L[k]; $('#p3bgClear').disabled = !S.ui.p3bg; }
/* the picture is read from its file each time the preview starts; a file that is gone is forgotten with a message */
async function loadBgImage() { if (!P3) return; const p = S.ui.p3bg; if (!p) { if (P3.bgTex) P3.setBackground(p3l().bgCol, null); return; }
  try { const buf = await api.fs.read(p), url = URL.createObjectURL(new Blob([buf])), img = new Image(); try { await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('resim okunamadı')); img.src = url; }); } finally { URL.revokeObjectURL(url); } P3.setBackground(p3l().bgCol, img); syncLightUi(); }
  catch (e) { toast(`Arka plan resmi açılamadı: ${e && e.message}`, 4000); S.ui.p3bg = null; saveSettings(); P3.setBackground(p3l().bgCol, null); syncLightUi(); } }
$('#p3lightBtn').onclick = (e) => { const pop = $('#p3light'); pop.hidden = !pop.hidden; e.currentTarget.classList.toggle('on', !pop.hidden); if (!pop.hidden) syncLightUi(); };
for (const [id, k] of P3L_IDS) $('#' + id).addEventListener('input', (e) => { const L = p3l(), v = e.target.value;
  if (k === 'preset') { if (P3_PRESETS[v]) Object.assign(L, P3_PRESETS[v]); L.preset = v; syncLightUi(); } else { L[k] = e.target.type === 'range' ? +v : v; if (['env', 'key', 'keyCol', 'bgCol'].includes(k)) { L.preset = 'custom'; $('#p3env').value = 'custom'; } }
  applyLight(); saveSettings(); });
$('#p3bgImg').onclick = async () => { const p = await api.dlg.open({ filters: [{ name: 'Görseller', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }], properties: ['openFile'] }); if (!p || !p[0]) return; S.ui.p3bg = p[0]; saveSettings(); await loadBgImage(); syncLightUi(); };
$('#p3bgClear').onclick = () => { S.ui.p3bg = null; saveSettings(); if (P3) P3.setBackground(p3l().bgCol, null); syncLightUi(); };
$('#p3lightReset').onclick = () => { S.ui.p3light = { ...P3L_DEF }; saveSettings(); applyLight(); syncLightUi(); };
S.p3light = { apply: applyLight, loadBg: loadBgImage, sync: syncLightUi };
{ const box = $('#preview3d'), head = $('.p3-head', box), rz = $('.p3-resize', box); let drag = null;
  head.addEventListener('pointerdown', (e) => { if (e.target.closest('button,select')) return; const r = box.getBoundingClientRect(), pr = box.parentElement.getBoundingClientRect(); drag = { mode: 'move', x: e.clientX, y: e.clientY, l: r.left - pr.left, t: r.top - pr.top }; head.setPointerCapture(e.pointerId); });
  rz.addEventListener('pointerdown', (e) => { const r = box.getBoundingClientRect(); drag = { mode: 'size', x: e.clientX, y: e.clientY, w: r.width, h: r.height, r: r.right, b: r.bottom }; rz.setPointerCapture(e.pointerId); e.stopPropagation(); });
  /* the panel always stays inside the editor: moves are clamped; the grip is the top-left corner, so after a move (left / top set)
     the bottom-right corner stays put while resizing; a smaller window pulls a moved panel back in */
  const moved = () => box.style.left && box.style.left !== 'auto';
  const clamp = () => { if (!moved() || box.hidden) return; const pr = box.parentElement.getBoundingClientRect(), r = box.getBoundingClientRect();
    box.style.left = Math.max(0, Math.min(parseFloat(box.style.left) || 0, pr.width - r.width)) + 'px'; box.style.top = Math.max(0, Math.min(parseFloat(box.style.top) || 0, pr.height - r.height)) + 'px'; };
  const mv = (e) => { if (!drag) return; const pr = box.parentElement.getBoundingClientRect();
    if (drag.mode === 'move') { box.style.left = (drag.l + e.clientX - drag.x) + 'px'; box.style.top = (drag.t + e.clientY - drag.y) + 'px'; box.style.right = 'auto'; box.style.bottom = 'auto'; clamp(); }
    else { const w = Math.max(320, Math.min(drag.w - (e.clientX - drag.x), drag.r - pr.left)), hh = Math.max(220, Math.min(drag.h - (e.clientY - drag.y), drag.b - pr.top)); box.style.width = w + 'px'; box.style.height = hh + 'px';
      if (moved()) { box.style.left = (drag.r - pr.left - w) + 'px'; box.style.top = (drag.b - pr.top - hh) + 'px'; } } };
  head.addEventListener('pointermove', mv); rz.addEventListener('pointermove', mv); head.addEventListener('pointerup', () => drag = null); rz.addEventListener('pointerup', () => drag = null); window.addEventListener('resize', clamp); }

// ---------- files ----------
async function saveProject(as, forcePath) { const d = S.doc; if (S.float) S.commitFloat('Taşı');
  // the file on disk is full resolution but the open copy was scaled down (Hafif mode): never overwrite it silently
  if (!as && !forcePath && d.path && d.fullResSource) { const v = await dialog({ title: 'Tam çözünürlüklü proje', ok: 'Devam', cancel: 'Vazgeç', fields: [
      { type: 'info', label: 'Bu proje dosyası tam çözünürlükte kaydedilmişti; açık belge onun küçültülmüş hâli. Üstüne yazarsan dosyadaki ayrıntı kalıcı olarak azalır. Önerilen: farklı bir adla kaydet.' },
      { key: 'over', label: 'Yine de aynı dosyanın üstüne yaz', type: 'check', value: false }] }); if (!v) return false; if (!v.over) as = true; }
  // Save As starts at the current file (a scaled-down copy of a full-resolution file: at a new name beside it, old name + _hafif); a plain image is offered under its own name (not "custom_skin" for every image)
  let p = forcePath || d.path; if (!forcePath && (as || !p)) { p = await api.dlg.save({ defaultPath: d.path && d.fullResSource ? d.path.replace(/(\.kskin)?$/i, '_hafif.kskin') : d.path || (d.meta.custom ? `${fileSafe(d.meta.name)}.kskin` : `${d.meta.id}_skin.kskin`), filters: [{ name: 'Iris projesi', extensions: ['kskin'] }] }); if (!p) return false;
    /* Save As picked the full-resolution file itself: the same question as for Ctrl+S */
    const same = (a, b) => String(a).replace(/\//g, '\\').toLowerCase() === String(b).replace(/\//g, '\\').toLowerCase();
    if (d.path && d.fullResSource && same(p, d.path) && !(await confirmBox('Tam çözünürlüklü proje', 'Seçtiğin dosya tam çözünürlükte kaydedilmiş projenin kendisi; açık belge onun küçültülmüş hâli. Üstüne yazarsan dosyadaki ayrıntı kalıcı olarak azalır. Yine de üstüne yazılsın mı?', 'Üstüne yaz'))) return false; }
  toast('Kaydediliyor…', 8000); syncMirror(); const c0 = d.changes || 0;
  try { const json = await serialize(d, projectExtra(d)); await api.fs.write(p, await api.gz.pack(json)); }
  catch (e) { console.error(e); toast(`Kaydedilemedi: ${e.message}`, 6000); return false; }
  /* an edit made while the file was being written is not in it: the document stays unsaved (and its autosave is kept) */
  d.path = p; d.fileRes = d.minRes = d.res || 1; d.dirty = (d.changes || 0) !== c0; d.fullResSource = false; updateTitle(); addRecent(p); saveThumb(d, p); if (!SELFTEST && !d.dirty) clearAutosave().catch(e => api.log('autosave', e && e.message)); toast('Kaydedildi: ' + p.split(/[\\/]/).pop()); return true; }
/* a small picture of the left face for the home screen's project cards (userData\thumbs\<projKey>.png; thumbs.json keeps the weapon name and the time) */
async function saveThumb(d, p) { try { const k = Math.min(1, 360 / d.W), c = flattenFace(d, 'L', '#5b606a', k), g = c.getContext('2d');
    if (!d.meta.custom && d.tpl.L && d.tpl.L.mask) { g.globalCompositeOperation = 'destination-in'; g.drawImage(d.tpl.L.mask, 0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; }
    const key = projKey(p); await api.fs.write((await api.user.path()) + '\\thumbs\\' + key + '.png', await canvasToPngBytes(c)); release(c);
    const idx = await api.user.readJson('thumbs.json', {}) || {}; idx[key] = { gun: d.meta.custom ? '' : d.meta.name, time: Date.now() }; await api.user.writeJson('thumbs.json', idx); } catch (e) { api.log('thumb', e && e.message); } }
const agoText = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? tr('az önce') : m < 60 ? tr('{0} dk önce').replace('{0}', m) : m < 1440 ? tr('{0} sa önce').replace('{0}', Math.round(m / 60)) : new Date(t).toLocaleDateString(); };
// a name usable as a Windows file name
const fileSafe = (s) => String(s || 'Adsız').replace(/[\\/:*?"<>|]/g, '_');
// the weapon template of a project; one that is not installed (e.g. a set the public build leaves out) gets a clear message instead of the raw IPC error
// (translated here: inside 'Açılamadı: ' + message the toast's own lookup cannot match the pattern)
async function gunMeta(id) { try { return await api.guns.meta(id); } catch (e) { api.log('guns.meta', id, e && e.message); const err = new Error(tr(`"${id}" silah şablonu bu sürümde yüklü değil.`)); err.noTemplate = true; throw err; } }
// true once the project is on screen; recent: false keeps it out of Son projeler (a safety copy)
async function openProject(p, { recent = true } = {}) { /* a file that was moved or deleted: a plain message, and it leaves the recent list */
  if (!(await api.fs.exists(p))) { toast(tr('Dosya bulunamadı (taşınmış ya da silinmiş olabilir):') + ' ' + p.split(/[\\/]/).pop(), 5000); if ((S.recent || []).includes(p)) { S.recent = S.recent.filter(x => x !== p); saveSettings(); if (!S.doc) showHome(); } return false; }
  try { toast('Açılıyor…', 8000); const json = await api.gz.unpack(await api.fs.read(p)); const pj = JSON.parse(json); const meta = pj.gun === 'custom' ? pj.meta : await gunMeta(pj.gun); const { doc, extra } = await deserialize(json, meta, await api.guns.dir(meta.id)); doc.path = p; doc.edits = { L: 1, R: 1 }; applyExtra(doc, extra); doc.fileRes = fileResOf(extra, doc); doc.minRes = Math.min(doc.fileRes, doc.res ?? 1); doc.fullResSource = fullResOf(doc); setDoc(doc); if (extra.fg) S.setFg(extra.fg); if (extra.bg) S.setBg(extra.bg); if (recent) addRecent(p);
    if (extra._scale < 1) toast('Bu proje tam çözünürlükte kaydedilmiş. Hafif modda yarım çözünürlükte açıldı; dosyadaki ayrıntıyı korumak için Farklı Kaydet kullan.', 8000);
    else if (extra._scale > 1) toast('Bu proje Hafif modda (yarım çözünürlük) kaydedilmiş; tam boyuta büyütülerek açıldı.', 6000);
    else toast('Açıldı: ' + p.split(/[\\/]/).pop()); return true; }
  catch (e) { console.error(e); toast('Açılamadı: ' + e.message, e && e.noTemplate ? 8000 : 4000); return false; } }
function addRecent(p) { S.recent = [p, ...(S.recent || []).filter(x => x !== p)].slice(0, 8); saveSettings(); }
// a fingerprint of the project file's full path (slashes and case normalized) for bilgi.json: two FNV-1a lanes, so an export folder tells this project apart from another one with the same file name without storing the path (which would show the user name)
const projKey = (p) => { if (!p) return ''; const s = p.replace(/\//g, '\\').toLowerCase(); let a = 0x811c9dc5, b = 0x9e3779b9; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b ^ c, 0x85ebca6b) + i) | 0; } return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'); };
async function exportMaps(dirArg) {
  const d = S.doc; if (S.float) S.commitFloat('Taşı'); if (!dirArg) await offerMirror('export'); const dir = dirArg || await api.dlg.dir({ title: 'Dokuların kaydedileceği klasörü seç' }); if (!dir) return;
  const base = dir.replace(/[\\/]+$/, '') + '\\'; const SN = { L: 'SOL', R: 'SAG' };
  // the file names are fixed (the Blender script expects them): an earlier export in the same folder is replaced only after a yes (scripted calls with a folder never ask)
  // "mine": this document already exported into this folder in this session, or the folder's bilgi.json names this weapon and this project file (projectKey, a fingerprint of the full path; an older bilgi.json without it asks): re-exporting your own skin does not ask
  if (!dirArg && (await api.fs.exists(base + 'skin_SOL.png') || await api.fs.exists(base + 'bilgi.json'))) { let prev = '', mine = d.exportDir === base; try { const j = JSON.parse(new TextDecoder().decode(await api.fs.read(base + 'bilgi.json'))); prev = String(j.name || j.id || ''); if (d.path && j.projectKey && j.projectKey === projKey(d.path) && j.id === d.meta.id) mine = true; } catch (e) { /* no or unreadable bilgi.json */ }
    if (!mine && !(await confirmBox('Klasörde önceki dışa aktarım var', prev ? `Bu klasörde "${prev}" için daha önce dışa aktarılmış dokular var. Üzerine yazılırsa eski dosyalar kaybolur. Devam edilsin mi? (Her skin için ayrı klasör seçmen önerilir.)` : 'Bu klasörde daha önce dışa aktarılmış dokular var. Üzerine yazılırsa eski dosyalar kaybolur. Devam edilsin mi? (Her skin için ayrı klasör seçmen önerilir.)', 'Üzerine yaz'))) return; }
  /* progress: the 10 maps (5 per side; 14 with the top pages) one by one, so a slow PC shows it is working */ const tops = seamOn(d), steps = tops ? 14 : 10; let step = 0; const tick = () => toast(`Dışa aktarılıyor… ${++step} / ${steps}`, 30000); tick(); step = 0;
  // maps are always written at the template's full size; a Hafif mode (half size) document is scaled up layer by layer
  const k = d.meta.custom ? 1 : d.meta.W / d.W;
  // the maps are written with awaits in between: a dimmed layer in #modalRoot blocks input like a dialog meanwhile, so no edit lands between two maps of the same face
  // (a pending live-mirror sync is done first for the same reason)
  const busy = h('div', { class: 'back' }); $('#modalRoot').append(busy);
  // the map in flight is released even when a write fails (each local is cleared once it has been released)
  let col = null, bl = null, mc = null;
  // a file that cannot be written (read-only folder, open in another program, disk full) is reported instead of failing silently
  // (the sync is inside the try too: whatever throws, the finally takes the blocking layer away again)
  try { if (syncMirror()) { buildLayers(S); S.view.redraw(); S.schedule3d(); }
  // one map at a time (peak memory): each is made, brought to full size, written and released before the next; a scaled-up map releases its smaller source at once
  const full = (c) => { const o = fullSize(c, d); if (o !== c) release(c); return o; };
  for (const s of ['L', 'R']) { tick(); col = full(flattenFace(d, s, '#5b606a', k));
    await api.fs.write(base + `skin_${SN[s]}.png`, await canvasToPngBytes(col)); bl = blurMap(col, d.tpl[s].mask, 16); release(col); col = null;
    tick(); await api.fs.write(base + `skin_bulanik_${SN[s]}.png`, await canvasToPngBytes(bl)); release(bl); bl = null;
    for (const [kind, nm] of [['mtl', 'mtl'], ['hei', 'yukseklik'], ['emi', 'isima']]) { tick(); mc = full(materialMap(d, s, k, kind)); await api.fs.write(base + `${nm}_${SN[s]}.png`, await canvasToPngBytes(mc)); release(mc); mc = null; }
    releaseScratch(); }
  /* 🧵 Dikiş: the folded faces' top pages, colour and material (the Blender script gives them to the UST_SOL / UST_SAG faces of the OBJ) */
  if (tops) for (const [kind, nm] of [['col', 'skin_ust'], ['mtl', 'mtl_ust']]) { const mk = (s) => full(kind === 'col' ? flattenFace(d, s, '#5b606a', k) : materialMap(d, s, k, kind)); const a = mk('L'), b = mk('R');
    try { for (const [s, own, oth] of [['L', a, b], ['R', b, a]]) { tick(); const t = topPage(d, s, own, oth); try { await api.fs.write(base + `${nm}_${SN[s]}.png`, await canvasToPngBytes(t)); } finally { release(t); } } } finally { release(a, b); } releaseScratch(); }
  // Blender script + the model as OBJ, so the folder works on its own
  const m = d.meta; let py = await api.app.text('blender/skin_uygula.py');
  py = py.replaceAll('__GUN_NAME__', m.name).replaceAll('__ID__', m.id.toUpperCase()).replace('__MODEL__', `weapon_${m.id}.obj`).replace('__U_Z__', `(${m.z[0]}, ${m.z[1]})`).replace('__V_Y__', `(${m.y[0]}, ${m.y[1]})`).replace('__ASPECT__', (m.H / m.W).toFixed(4));
  await api.fs.writeText(base + 'blender_uygula.py', py); await api.fs.writeText(base + `weapon_${m.id}.obj`, foldedObj(await api.guns.model(m.id), m, tops)); await api.fs.writeText(base + 'bilgi.json', JSON.stringify({ ...m, app: 'Iris', project: d.path ? d.path.split(/[\\/]/).pop() : '', projectKey: projKey(d.path), exported: new Date().toISOString() }, null, 2)); d.exportDir = base;
  } catch (e) { console.error(e); toast(`Dışa aktarılamadı: ${e.message}`, 6000); return false; }
  finally { release(col, bl, mc); releaseScratch(); busy.remove(); }
  toast(tr('Dışa aktarıldı →') + ' ' + dir, 4000); /* the folder path stays as it is: translated apart from it (a path with - or \ split the sentence) */ if (!dirArg) api.shell.open(dir); return true;
}
function blurMap(col, mask, B) { const W = col.width, H = col.height, w = Math.ceil(W / B), hh = Math.ceil(H / B); const t = canvas(W, H, 'scratch'), tg = t.getContext('2d'); tg.drawImage(col, 0, 0); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(mask, 0, 0, W, H);
  const s = canvas(w, hh, 'export'), sg = s.getContext('2d', { willReadFrequently: true }); sg.imageSmoothingQuality = 'high'; sg.drawImage(t, 0, 0, w, hh); release(t); const id = sg.getImageData(0, 0, w, hh), p = id.data;
  for (let pass = 0; pass < 40; pass++) { let any = false; const q = new Uint8ClampedArray(p); for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (q[i + 3] > 40) continue; let r = 0, g = 0, b = 0, n = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= hh) continue; const j = (yy * w + xx) * 4; if (q[j + 3] > 40) { r += q[j]; g += q[j + 1]; b += q[j + 2]; n++; } } if (n) { p[i] = r / n; p[i + 1] = g / n; p[i + 2] = b / n; p[i + 3] = 255; any = true; } } if (!any) break; }
  for (let i = 3; i < p.length; i += 4) p[i] = 255; sg.putImageData(id, 0, 0); return s; }
// a pending move / free transform that changed something is unsaved work too (it is not applied before the answer: Cancel keeps it editable, Save applies it)
const floatPending = () => { const F = S.float; return !!F && (F.mode === 'distort' || F.mode === 'warp' || F.cx !== F.x0 || F.cy !== F.y0 || F.sx !== 1 || F.sy !== 1 || F.rot !== 0); };
async function requestClose() { if (S.doc && (S.doc.dirty || floatPending())) { const r = await api.dlg.ask({ type: 'question', buttons: ['Kaydet', 'Kaydetme', 'İptal'].map(tr), defaultId: 0, cancelId: 2, title: 'Iris', message: tr('Değişiklikler kaydedilsin mi?') }); if (r === 2) return; if (r === 0 && !(await saveProject(false))) return; if (r === 1 && !SELFTEST) await discardCopy(); }
  /* an unanswered recovery question keeps its backup; settings still waiting in the debounce are written before the window goes */
  if (!SELFTEST && !S.recoveryPending) await clearAutosave().catch(e => api.log('autosave', e && e.message)); await flushSettings(); api.win.close(); }

// ---------- home / documents ----------
let GUNS = [];
let homeSeq = 0;
async function showHome() { const seq = ++homeSeq, stale = () => seq !== homeSeq || !!S.doc;   /* typing in the search starts a new one while this one still waits: only the newest fills the lists */
  /* the closed document's history, canvases and 3D maps are released (the largest avoidable memory on the home screen) */
  /* the layers panel is emptied too: its rows' handlers hold the layer objects, which kept the whole closed document (layers, masks, selection, templates) alive */
  $('#editor').hidden = true; $('#home').hidden = false; toggle3d(false); if (S.doc) { dropDocState(); delete maps3d.L; delete maps3d.R; maps3d.rev = {}; } S.doc = null; buildLayers(S); updateTitle();
  if (!GUNS.length) GUNS = await api.guns.list(); const dir = await api.guns.dir(), pdir = await api.guns.packDir(); if (stale()) return; const q = ($('#gunSearch').value || '').toLowerCase();
  const grid = $('#gunGrid'); grid.innerHTML = ''; const cats = ['Tüfek', 'Keskin Nişancı', 'Tabanca', 'Hafif Makineli', 'Pompalı', 'Ağır Makineli', 'Bıçak', 'Diğer'];
  const catOf = (g) => (cats.includes(g.category) ? g.category : 'Diğer'), match = (g) => !q || g.name.toLowerCase().includes(q) || g.id.includes(q);
  /* a card: click opens a new skin; the star keeps the template in "Favoriler" at the top (remembered) */
  const card = (g) => { const fav = (S.favGuns || []).includes(g.id);
    return h('div', { class: 'gun-card', onclick: () => newDoc(g.id) }, h('div', { class: 'im' }, h('img', { src: fileUrl(`${g.pack ? pdir : dir}/${g.id}/thumb.png`), loading: 'lazy' })),
      h('span', { class: 'fav' + (fav ? ' on' : ''), title: fav ? 'Favorilerden çıkar' : 'Favorilere ekle', onclick: (e) => { e.stopPropagation(); S.favGuns = fav ? S.favGuns.filter(x => x !== g.id) : [...(S.favGuns || []), g.id]; saveSettings(); showHome(); } }, fav ? '★' : '☆'),
      h('b', {}, g.name), h('small', {}, `${g.W} × ${g.H} px · iki yüz`)); };
  /* favorites and the recently used templates first (only while not searching) */
  if (!q) { const byId = new Map(GUNS.map(g => [g.id, g])), favs = (S.favGuns || []).map(id => byId.get(id)).filter(Boolean), rec = (S.recentGuns || []).map(id => byId.get(id)).filter(g => g && !favs.includes(g)).slice(0, 8);
    if (favs.length) grid.append(h('div', { class: 'cat-title' }, 'Favoriler'), h('div', { class: 'cat-grid' }, favs.map(card)));
    if (rec.length) grid.append(h('div', { class: 'cat-title' }, 'Son kullanılanlar'), h('div', { class: 'cat-grid' }, rec.map(card))); }
  // one block per template set: CS2 first, then each extra set (e.g. CB Models 2026, the user's template packs) under its own heading
  const sets = [...new Set(GUNS.map(g => g.set || ''))].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
  for (const st of sets) { const inSet = GUNS.filter(g => (g.set || '') === st); if (st) { const sn = (inSet[0] && inSet[0].setName) || st; if (inSet.some(match)) grid.append(h('div', { class: 'set-title', ...(st === 'pack' ? {} : { 'data-noi18n': '' }) }, sn)); }
  for (const c of cats) { const list = inSet.filter(g => catOf(g) === c && match(g)); if (!list.length) continue;
    grid.append(h('div', { class: 'cat-title' }, c), h('div', { class: 'cat-grid' }, list.map(card))); } }
  /* safety copies of work closed with 'Kaydetme' (askUnsaved) */
  { const dl = await api.user.readJson('atilan.json', []) || []; if (stale()) return; const el = $('#discarded') || (() => { const e = h('div', { id: 'discarded' }); $('#recent').after(e); return e; })(); el.innerHTML = '';
    if (dl.length) { el.append(h('span', { style: 'color:var(--dim);margin-right:4px' }, 'Kurtarılabilir çalışmalar:')); for (const it of dl) el.append(h('span', { class: 'rc', title: new Date(it.time).toLocaleString(), 'data-noi18n': '', onclick: () => openDiscarded(it) }, it.name)); } }
  /* recent projects as cards: the left face's picture (saved with the project), file name, weapon, when; ✕ takes one off the list */
  const idx = await api.user.readJson('thumbs.json', {}) || {}, tdir = (await api.user.path()) + '\\thumbs\\'; if (stale()) return;
  const rc = $('#recent'); rc.innerHTML = ''; if ((S.recent || []).length) {
    rc.append(h('div', { class: 'rc-head' }, 'Son projeler'));
    for (const p of S.recent) { const key = projKey(p), info = idx[key], img = h('img', { class: 'pc-img', src: fileUrl(tdir + key + '.png') + '?' + (info ? info.time : 0), alt: '' }); img.onerror = () => img.replaceWith(h('div', { class: 'pc-img pc-none' }, '◇'));
      rc.append(h('div', { class: 'pcard', title: p, onclick: () => openProject(p) }, img, h('div', { class: 'pc-n', 'data-noi18n': '' }, p.split(/[\\/]/).pop().replace(/\.kskin$/i, '')),
        h('div', { class: 'pc-s' }, info ? [info.gun ? h('span', { 'data-noi18n': '' }, info.gun + ' · ') : null, agoText(info.time)] : ''),
        h('button', { class: 'pc-x', title: 'Listeden kaldır', onclick: (e) => { e.stopPropagation(); S.recent = S.recent.filter(x => x !== p); saveSettings(); showHome(); } }, '✕'))); } }
}
$('#gunSearch').oninput = () => showHome(); $('#homeOpen').onclick = () => S.cmd('open'); $('#homeNewImage').onclick = () => S.cmd('newImage');
/* a template that cannot be read (a pack whose files were removed meanwhile) is reported instead of failing silently */
async function newDoc(id) { toast('Şablon yükleniyor…', 6000); let meta, doc; try { meta = await api.guns.meta(id); doc = new Doc(meta, await api.guns.dir(id)); await doc.loadTemplates(); } catch (e) { console.error(e); toast('Şablon açılamadı: dosyaları eksik ya da bozuk.', 6000); return; } noteRecentGun(id); doc.initBlank(); setDoc(doc); toast(`${meta.name} hazır. İpucu: W ile silahın bir parçasına tıkla.`, 3500); }
// the document name in the status bar (and on the tab of a plain image): a name the user typed or a file name is never translated
function showDocName(d) { const own = !!d.meta.custom && d.meta.name !== 'Adsız', nm = () => h('span', own ? { 'data-noi18n': '' } : {}, d.meta.name);
  $('#stDoc').replaceChildren(nm(), ` · ${d.W} × ${d.H} px`); if (d.meta.custom) $('#docName').replaceChildren(nm(), `  ·  ${d.W} × ${d.H} px`); else $('#docName').textContent = ''; }
// what belongs to the closed document goes with it: a stroke in progress, undo history, float, mask editing, multi-selection, the stroke scratch canvases
function dropDocState() { if (S.tool && S.tool.abort) S.tool.abort(); S.hist.clear(); S.float = null; S.live = null; S.maskEdit = false; S.multi = null; S.guideDrag = null; clearTimeout(mirrorTimer); lastAutoKey = ''; Stroke.release(); idleKick(); }
// ---------- wear levels (wear.js): one value per skin, a mask per face, nothing painted is changed ----------
function applyWear(d = S.doc) { if (!d) return; for (const s of ['L', 'R']) { const f = d.faces[s], key = d.meta.custom ? '' : `wear:${d.wear.toFixed(3)}:${d.W}x${d.H}`;
    if (f._wearKey === key) continue; f._wearKey = key; if (f.wearMask) release(f.wearMask); f.wearMask = d.meta.custom || !(d.wear > 0) ? null : wearMask(d.tpl[s] && d.tpl[s].lines, d.W, d.H, d.wear, 1, PERF.mode === 'hafif' ? 1280 : 2048); } }
function syncWearUi() { const d = S.doc, box = $('#wearBox'); if (!box) return; box.hidden = !d || !!d.meta.custom; if (!d) return; $('#wearR').value = Math.round((d.wear || 0) * 1000); $('#wearN').textContent = wearName(d.wear || 0); $('#wearV').textContent = (d.wear || 0).toFixed(2); }
/* a new wear value: masks rebuilt, the view and the 3D maps redrawn (the slider: live while dragging, one undo step when let go) */
function setWear(v, d = S.doc) { if (!d) return; d.wear = Math.max(0, Math.min(1, v)); applyWear(d); syncWearUi(); S.faceRev.L++; S.faceRev.R++; S.view.redraw(); S.schedule3d(); }
S.setWear = setWear; S.applyWear = applyWear;
/* 🧵 Dikiş: the automatic seam (doc.js seamOn): on / off and the band width, one undo step; the 3D maps and every export follow */
function syncSeamUi() { const d = S.doc, b = $('#seamBtn'); if (!b) return; b.hidden = !d || !!d.meta.custom; if (!d) return; b.classList.toggle('on', !!(d.seam && d.seam.on)); }
function setSeam(v, d = S.doc) { if (!d) return; d.seam = { ...v }; syncSeamUi(); S.faceRev.L++; S.faceRev.R++; maps3d.rev = {}; S.schedule3d(); }
async function seamDialog() { const d = S.doc; if (!d || d.meta.custom) return; const cur = d.seam || { on: true, w: 16 };
  const v = await dialog({ title: 'Dikiş', fields: [{ type: 'info', label: 'Silahın üstü ve altı, sol ve sağ yüzden katlanarak boyanır; iki yarı silahın orta çizgisinde buluşur. Açıkken bu yüzlerde iki yarı, kenardan ortaya doğru yumuşakça birbirine geçer: ortada sert bir dikiş çizgisi kalmaz. 3D önizleme, Roblox ve Blender dışa aktarımı aynısını yapar. Yan yüzler ve katmanlar değişmez.' },
    ...(d.seamLines && d.seamLines.length ? [] : [{ type: 'info', label: 'Bu şablonun modeli okunamadı; dikiş çizgileri bilinmiyor.' }]),
    { key: 'on', label: 'Yumuşak geçiş açık', type: 'check', value: cur.on !== false }], ok: 'Uygula' });
  if (!v) return; const old = { ...cur }, neu = { on: !!v.on, w: cur.w || 16 }; if (old.on === neu.on) return;
  setSeam(neu, d); S.commit({ label: 'Dikiş', bytes: 0, docWide: true, undo() { setSeam(old, d); }, redo() { setSeam(neu, d); } }); toast(neu.on ? 'Dikiş: üst ve alt yüzlerde iki yarı yumuşakça birleşir.' : 'Dikiş: yumuşak geçiş kapalı.', 3500); }
$('#seamBtn').onclick = () => seamDialog(); S.seamDialog = seamDialog;
/* the skin's maps at all five wear levels, one subfolder each (the value in the middle of each CS range); the wear is put back afterwards */
const WEAR_EXPORT = [[0.03, '1_Fabrikadan_Yeni'], [0.11, '2_Az_Kullanilmis'], [0.26, '3_Gorevde_Kullanilmis'], [0.41, '4_Epey_Asinmis'], [0.6, '5_Savas_Gormus']];
async function exportWearLevels(dirArg) { const d = S.doc; if (d.meta.custom) { toast('Aşınma seviyeleri silah skinlerinde çalışır.'); return; } if (S.float) S.commitFloat('Taşı'); if (!dirArg) await offerMirror('export');
  const dir = dirArg || await api.dlg.dir({ title: 'Aşınma seviyelerinin kaydedileceği klasör' }); if (!dir) return; const w0 = d.wear || 0, last = d.exportDir, root = dir.replace(/[\\/]+$/, '');
  if (!dirArg) { let old = false; for (const [, n] of WEAR_EXPORT) old = old || await api.fs.exists(`${root}\\${n}\\skin_SOL.png`);
    if (old && !(await confirmBox('Klasörde önceki dışa aktarım var', 'Bu klasörde daha önce dışa aktarılmış dokular var. Üzerine yazılırsa eski dosyalar kaybolur. Devam edilsin mi? (Her skin için ayrı klasör seçmen önerilir.)', 'Üzerine yaz'))) return; }
  /* the first level that cannot be written ends it (exportMaps has shown why); "export again" keeps its own folder, not the last level's */
  try { for (const [v, n] of WEAR_EXPORT) { setWear(v, d); if (!(await exportMaps(root + '\\' + n))) return; } } finally { setWear(w0, d); d.exportDir = last; }
  toast(tr('Beş aşınma seviyesi dışa aktarıldı →') + ' ' + root, 5000); if (!dirArg) api.shell.open(root); }
S.exportWearLevels = exportWearLevels;
{ const r = $('#wearR'); let w0 = null, raf = 0; r.addEventListener('pointerdown', () => { if (S.doc) w0 = S.doc.wear || 0; });
  r.addEventListener('input', () => { if (!S.doc) return; if (w0 == null) w0 = S.doc.wear || 0; const v = r.value / 1000; $('#wearN').textContent = wearName(v); $('#wearV').textContent = v.toFixed(2); cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setWear(v)); });
  r.addEventListener('change', () => { const d = S.doc; if (!d || w0 == null) return; const a = w0, b = r.value / 1000; w0 = null; setWear(b); if (a === b) return; S.commit({ label: 'Aşınma', bytes: 0, docWide: true, undo() { setWear(a, d); }, redo() { setWear(b, d); } }); }); }
function setDoc(doc) {
  dropDocState(); S.doc = doc; S.faceRev = { L: 1, R: 1 }; $('#home').hidden = true; $('#editor').hidden = false;
  $$('.side-tab').forEach(b => b.classList.toggle('on', b.dataset.side === doc.side)); showDocName(doc);
  $('#editor').classList.toggle('custom', !!doc.meta.custom); refreshSideTabs(); if (S.tool && S.tool.id === 'transform') S.setTool(S.prevTool || 'move');
  /* plain images: the wand's and bucket's 'part' mode already act as colour there (tools.js), so the saved options stay as they are for the next skin */ if (doc.meta.custom) { if (P3 && !$('#preview3d').hidden) toggle3d(false); buildOptions(S); }
  for (const [id, k] of [['#vLines', 'lines'], ['#vShade', 'shade'], ['#vParts', 'parts'], ['#vDim', 'dim']]) $(id).checked = !!S.view.opts[k];
  doc.wear = doc.wear || 0; applyWear(doc); syncWearUi(); syncSeamUi();
  requestAnimationFrame(() => { S.view.resize(); S.view.fit(); }); buildLayers(S); buildHistory(S); updateTitle(); if (P3 && !$('#preview3d').hidden) toggle3d(true);
}
// ---------- split a layer into weapon parts (stock, body, barrel, magazine…) ----------
// Parts come from the template id map (one colour per physical mesh piece). Names are guessed from where a piece
// sits on the gun; pieces that are too small are merged into one "Küçük parçalar" layer.
// Boxes and pixel counts come from the template (t.pbb, t.bbox). The names also need each part's centre of mass, which the template does not keep:
// one pass over the part map inside the silhouette's box, a run of equal indices at a time, adds the coordinate sums (exact integers, as before)
// and the order in which parts first appear in row order (the old colour Map's order, so parts of equal size keep their old order).
// c is the part's old colour word (t.pal[k]), k its index in t.part.
function partStats(d, side) {
  const t = d.tpl[side], P = t.part, W = d.W, H = d.H, bb = t.bbox, np = t.pal.length, sx = new Float64Array(np), sy = new Float64Array(np), seen = new Uint8Array(np), order = [];
  if (bb && P.length) for (let y = bb.y, ye = bb.y + bb.h; y < ye; y++) { const row = y * W, xe = bb.x + bb.w; let x = bb.x;
    while (x < xe) { const k = P[row + x]; let j = x + 1; while (j < xe && P[row + j] === k) j++;
      if (k) { if (!seen[k]) { seen[k] = 1; order.push(k); } const len = j - x; sx[k] += len * (x + j - 1) / 2; sy[k] += len * y; }
      x = j; } }
  let total = 0; const parts = order.map(k => { const b = t.pbb[k]; total += b.n; return { c: t.pal[k], k, n: b.n, x0: b.x, x1: b.x + b.w - 1, y0: b.y, y1: b.y + b.h - 1, sx: sx[k], sy: sy[k] }; });
  return { parts: parts.sort((a, b) => b.n - a.n), total, g: bb ? { x0: bb.x, x1: bb.x + bb.w - 1, y0: bb.y, y1: bb.y + bb.h - 1 } : { x0: W, x1: 0, y0: H, y1: 0 } };
}
function nameParts(st, side, keep, cat = '') {
  const g = st.g, gw = g.x1 - g.x0 + 1, gh = g.y1 - g.y0 + 1, used = {}, out = [], pistol = cat === 'Tabanca', sniper = cat === 'Keskin Nişancı', knife = cat === 'Bıçak';
  const big = st.parts.slice(0, keep);
  big.forEach((p, k) => {
    let cx = (p.sx / p.n - g.x0) / gw; if (side === 'R') cx = 1 - cx; const cy = (p.sy / p.n - g.y0) / gh, w = (p.x1 - p.x0 + 1) / gw, hh = (p.y1 - p.y0 + 1) / gh, asp = (p.x1 - p.x0 + 1) / (p.y1 - p.y0 + 1);
    const top = (p.y0 - g.y0) / gh, bottom = (p.y1 - g.y0) / gh; let n;
    if (knife) {  // tip on the left of the L page: blade towards the tip, handle behind
      if (asp < 0.6 && w < 0.12 && hh > 0.35) n = 'Siper'; else if (w < 0.08 && hh < 0.3) n = 'Vida / pim'; else if (cx < (k === 0 ? 0.55 : 0.5)) n = 'Ağız'; else n = 'Sap';
    } else if (k === 0) n = pistol && cy < 0.42 ? 'Sürgü (kızak)' : 'Gövde';
    else if (pistol) {
      if (cy < 0.42 && w > 0.45) n = 'Sürgü (kızak)'; else if (cy > 0.45 && hh > 0.3 && bottom > 0.85 && w < 0.35) n = 'Şarjör'; else if (cy > 0.45 && hh > 0.28) n = 'Kabza';
      else if (asp > 3 && cx < 0.4) n = 'Namlu'; else if (top < 0.15 && w < 0.15) n = 'Nişangah'; else if (cy > 0.4 && cx > 0.3 && cx < 0.7 && hh < 0.3) n = 'Tetik grubu'; else n = 'Parça';
    } else {
      if (sniper && cy < 0.35 && asp > 2.2 && w > 0.18) n = 'Dürbün';
      else if (cx < 0.42 && asp > 4.5 && cy < 0.6) n = 'Namlu';
      else if (sniper && cy > 0.45 && cx < 0.5 && asp > 2.5) n = 'Çatal ayak';
      else if (cx > 0.68 && w > 0.12) n = 'Dipçik';
      else if (cy > 0.5 && hh > 0.22 && cx > 0.25 && cx < 0.62 && asp < 1.5) n = 'Şarjör';
      else if (cy > 0.5 && hh > 0.18 && cx >= 0.5 && cx < 0.88 && asp < 1.5) n = 'Kabza';
      else if (cx < 0.6 && asp > 2 && cy > 0.2 && cy < 0.8) n = 'El kundağı';
      else if (top < 0.25 && w < 0.2) n = 'Nişangah';
      else if (top < 0.25) n = 'Üst parça';
      else n = 'Parça';
    }
    used[n] = (used[n] || 0) + 1; out.push({ ...p, name: n });
  });
  const seen = {}; for (const p of out) if (used[p.name] > 1) { seen[p.name] = (seen[p.name] || 0) + 1; p.name = `${p.name} ${seen[p.name]}`; }
  return out;
}// where the stock starts on guns whose stock is one mesh with the body (fraction of the gun length from the muzzle)
const STOCK_CUT = { awp: 83, ak47: 73, ssg08: 74, scar20: 76, g3sg1: 77, galilar: 72, m4a4: 75, m4a1_silencer: 78, famas: 70, aug: 72, sg556: 74, nova: 70, xm1014: 72, mag7: 75, sawedoff: 70, mp5sd: 76, ump45: 74, bizon: 74, mp7: 70, mp9: 74, p90: 72, mac10: 80, m249: 76, negev: 74 };
// The largest piece is often the whole gun in one mesh (receiver, barrel, grip and stock together), so it is cut further by its shape on
// the page: the barrel (thin columns from the muzzle), the stock (behind a cut line), the grip and other pieces hanging below the band
// of long rows, pieces above it, the handguard (in front of the magazine, or where the band gets lower) and on pistols the slide.
// t: the side's template (part, pbb, bbox); kb: the piece's index; o: { cat, stock, front (fractions, 0 = no cut, null = find), others }
// others: the other big pieces [{ cx, cy, x0, x1, y0, y1 }] in page pixels. Returns lab (one byte per pixel of the piece's box,
// 0 = not the piece, i = segs[i - 1]), the box and the cuts as fractions of the gun length from the muzzle.
function segmentBody(t, W, side, kb, o = {}) {
  const P = t.part, B = t.pbb[kb], g = t.bbox, gw = g.w, bx = B.x, by = B.y, bw = B.w, bh = B.h, cat = o.cat || '';
  const pistol = cat === 'Tabanca', knife = cat === 'Bıçak';
  const tOf = (x) => { const u = (x - g.x) / gw; return side === 'R' ? 1 - u : u; }, tc = (x) => tOf(bx + x);  // 0 at the muzzle, 1 at the butt
  const lab = new Uint8Array(bw * bh), segs = [], add = (name) => { segs.push({ name }); return segs.length; };
  const S_MAIN = add(knife ? 'Ağız' : 'Gövde');
  for (let y = 0; y < bh; y++) { const row = (by + y) * W + bx; for (let x = 0; x < bw; x++) if (P[row + x] === kb) lab[y * bw + x] = S_MAIN; }
  const out = { barrel: 0, front: 0, stock: 0 }, res = () => ({ lab, x0: bx, y0: by, w: bw, h: bh, segs, cuts: out });
  if (knife) return res();
  const med = (a) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s[s.length >> 1]; };
  const smooth = (v) => { const r = new Float64Array(bw), hw = Math.max(1, Math.round(gw * 0.006)); for (let x = 0; x < bw; x++) { const a = []; for (let k = Math.max(0, x - hw); k <= Math.min(bw - 1, x + hw); k++) a.push(v[k]); r[x] = med(a); } return r; };
  const top = new Int32Array(bw).fill(-1), bot = new Int32Array(bw).fill(-1), cnt = new Float64Array(bw), ext = new Float64Array(bw);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (lab[y * bw + x]) { if (top[x] < 0) top[x] = y; bot[x] = y; cnt[x]++; }
  for (let x = 0; x < bw; x++) ext[x] = top[x] < 0 ? 0 : bot[x] - top[x] + 1;
  const sm = smooth(cnt), sext = smooth(ext), cols = [...Array(bw).keys()].filter(x => cnt[x] > 0), medC = med(cols.map(x => cnt[x]));
  const order = side === 'R' ? [...Array(bw).keys()].reverse() : [...Array(bw).keys()];  // columns from the muzzle
  if (!pistol) {
    // barrel: thin columns from the muzzle end (short thick spikes such as a front sight are skipped)
    let i = 0; while (i < order.length && cnt[order[i]] === 0) i++; const start = i, spike = gw * 0.03; let lastThin = -1, thick = 0;
    for (; i < order.length; i++) { const x = order[i]; if (sm[x] <= medC * 0.36) { lastThin = i; thick = 0; } else if (++thick > spike) break; }
    if (lastThin >= 0) { const tb = tc(order[lastThin]); if (tb - tc(order[start]) >= 0.05) out.barrel = tb; }
    // stock: given, or the narrowest column behind 62 % of the gun
    if (o.stock != null) out.stock = o.stock; else { let best = -1, bv = Infinity; const recv = med(cols.filter(x => tc(x) > 0.35 && tc(x) < 0.6).map(x => sext[x]));
      for (const x of cols) { const tt = tc(x); if (tt < 0.62 || tt > 0.9) continue; if (sext[x] < bv) { bv = sext[x]; best = tt; } }
      out.stock = best > 0 && bv < recv * 0.85 ? best : 0.74; }
  }
  const inMid = (x) => { const tt = tc(x); return tt >= out.barrel && (!out.stock || tt < out.stock); };
  // band rows of the middle part: rows that run along most of it; below them hang the grip and friends
  const Lr = new Int32Array(bh); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (lab[y * bw + x] && inMid(x)) Lr[y]++;
  let maxL = 0; for (const v of Lr) if (v > maxL) maxL = v; let yT = -1, yB = -1; for (let y = 0; y < bh; y++) if (Lr[y] >= maxL * 0.4) { if (yT < 0) yT = y; yB = y; }
  if (yT < 0) { yT = 0; yB = bh - 1; }
  // connected pieces below the band and above it (middle part only)
  const comp = new Int32Array(bw * bh).fill(-1), comps = [];
  const isHang = (x, y) => y > yB && inMid(x) && lab[y * bw + x] === S_MAIN, isUp = (x, y) => y < yT && inMid(x) && lab[y * bw + x] === S_MAIN;
  for (const [test, kind] of [[isHang, 'down'], [isUp, 'up']]) for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = y * bw + x; if (comp[i] >= 0 || !test(x, y)) continue;
    const id = comps.length, st = [i]; comp[i] = id; let n = 0, sx = 0, x0 = x, x1 = x, y1 = y;
    while (st.length) { const j = st.pop(), jx = j % bw, jy = (j - jx) / bw; n++; sx += jx; if (jx < x0) x0 = jx; if (jx > x1) x1 = jx; if (jy > y1) y1 = jy;
      if (jx > 0 && comp[j - 1] < 0 && test(jx - 1, jy)) { comp[j - 1] = id; st.push(j - 1); } if (jx < bw - 1 && comp[j + 1] < 0 && test(jx + 1, jy)) { comp[j + 1] = id; st.push(j + 1); }
      if (jy > 0 && comp[j - bw] < 0 && test(jx, jy - 1)) { comp[j - bw] = id; st.push(j - bw); } if (jy < bh - 1 && comp[j + bw] < 0 && test(jx, jy + 1)) { comp[j + bw] = id; st.push(j + bw); } }
    const a = tc(x0), b = tc(x1); comps.push({ id, kind, n, t: tc(sx / n), t0: Math.min(a, b), t1: Math.max(a, b), h: y1 - y + 1 }); }
  const area = B.n, hang = comps.filter(c => c.kind === 'down' && c.n >= area * 0.02).sort((a, b) => b.n - a.n);
  const gripC = hang.find(c => c.h >= bh * 0.22) || null, ups = comps.filter(c => c.kind === 'up' && c.n >= area * 0.03);
  // a grip cut by the stock line keeps its back part: grow it deep below the band a little past the line, unless that runs on into the stock
  if (gripC && out.stock) { const lim = out.stock + 0.16, deep = yB + bh * 0.1, st = [], added = [];
    for (let i = 0; i < comp.length; i++) if (comp[i] === gripC.id) st.push(i);
    while (st.length) { const j = st.pop(), jx = j % bw, jy = (j - jx) / bw;
      for (const q of [jx > 0 ? j - 1 : -1, jx < bw - 1 ? j + 1 : -1, jy > 0 ? j - bw : -1, jy < bh - 1 ? j + bw : -1]) { if (q < 0 || comp[q] >= 0 || lab[q] !== S_MAIN) continue; const qx = q % bw, qy = (q - qx) / bw, tt = tc(qx);
        if (qy > deep && tt >= out.stock && tt < lim) { comp[q] = gripC.id; added.push(q); st.push(q); } } }
    let far = 0; for (const q of added) far = Math.max(far, tc(q % bw));
    if (added.length > gripC.n * 2.5 || far >= lim - 0.015) for (const q of added) comp[q] = -1; else { gripC.n += added.length; if (far > gripC.t1) gripC.t1 = far; } }
  const segOf = new Map(); if (gripC) segOf.set(gripC.id, add('Kabza')); for (const c of hang) if (c !== gripC) segOf.set(c.id, add('Alt parça')); for (const c of ups) segOf.set(c.id, add('Üst parça'));
  for (let i = 0; i < lab.length; i++) if (comp[i] >= 0 && segOf.has(comp[i])) lab[i] = segOf.get(comp[i]);
  if (pistol) { // slide: the top rows that run the full length, down to where the rows get clearly shorter (unless the slide is a piece of its own)
    if ((o.others || []).some(p => p.cy - by < yT + (yB - yT) * 0.35 && p.x1 - p.x0 >= gw * 0.5)) return res();
    const rows = []; for (let y = yT; y <= yB; y++) rows.push(Lr[y]); const ref = med(rows.slice(0, Math.max(1, rows.length >> 2)));
    let cut = -1; for (let y = yT + Math.round((yB - yT) * 0.25); y <= yB; y++) if (Lr[y] < ref * 0.78) { cut = y; break; }
    if (cut > 0 && cut - yT >= (yB - yT) * 0.2) { const sl = add('Sürgü (kızak)'); for (let y = 0; y < cut; y++) for (let x = 0; x < bw; x++) if (lab[y * bw + x] === S_MAIN) lab[y * bw + x] = sl; }
    return res();
  }
  // front of the receiver: the hanging thing just in front of the grip (usually the magazine) …
  let grip = gripC ? { t0: gripC.t0, t1: gripC.t1, t: gripC.t } : null;
  const things = hang.filter(c => c !== gripC).map(c => ({ t0: c.t0, t1: c.t1, t: c.t }));
  for (const p of o.others || []) { const a = tOf(p.x0), b = tOf(p.x1), q = { t0: Math.min(a, b), t1: Math.max(a, b), t: tOf(p.cx), tall: p.y1 - p.y0 >= bh * 0.22 };
    if (p.cy - by > yB && q.t > out.barrel && q.t < (out.stock || 1)) things.push(q); }
  if (!grip) { let r = null; for (const q of things) if (q.tall && (!r || q.t > r.t)) r = q; grip = r; }
  if (o.front != null) out.front = o.front; else {
    let best = null; if (grip) for (const q of things) if (q !== grip && q.t < grip.t - 0.06 && (!best || q.t > best.t)) best = q;
    if (best && best.t0 - out.barrel >= 0.07) out.front = best.t0;
    else { // … or where the band gets clearly lower in front of the grip …
      const bc = new Float64Array(bw); for (let y = yT; y <= yB; y++) for (let x = 0; x < bw; x++) if (lab[y * bw + x]) bc[x]++;
      const sb = smooth(bc), tg = grip ? grip.t0 : out.barrel + ((out.stock || 1) - out.barrel) * 0.6, ref = med(cols.filter(x => tc(x) > tg - 0.06 && tc(x) <= tg).map(x => sb[x]));
      const fwd = order.filter(x => tc(x) < tg && tc(x) > out.barrel).reverse(); let run = 0; const need = gw * 0.02;
      for (const x of fwd) { if (sb[x] < ref * 0.72) { if (++run >= need) { const f = tc(x) + run / gw; if (f - out.barrel >= 0.07 && tg - f >= 0.08) out.front = f; break; } } else run = 0; }
      // … or, when the body would still be long, a tenth of the gun in front of the grip
      if (!out.front && grip && (out.stock || 1) - out.barrel > 0.42 && grip.t0 - 0.1 - out.barrel >= 0.07) out.front = grip.t0 - 0.1; }
  }
  const S_BAR = out.barrel ? add('Namlu') : 0, S_FR = out.front ? add('El kundağı') : 0, S_ST = out.stock ? add('Dipçik') : 0;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = y * bw + x, l = lab[i]; if (!l) continue; const tt = tc(x);
    if (S_BAR && tt < out.barrel) lab[i] = S_BAR; else if (l === S_MAIN) { if (S_ST && tt >= out.stock) lab[i] = S_ST; else if (S_FR && tt < out.front) lab[i] = S_FR; } }
  return res();
}
async function splitByParts() {
  const d = S.doc, f = d.face, L = d.layer; if (d.meta.custom) { toast('Parçalara ayırma silah skinlerinde çalışır.'); return; } if (!L || L.locked) { toast('Katman kilitli.'); return; } if (!isPixel(L)) { toast('Bu işlem piksel katmanları için.'); return; } if (L.text) { toast('Metin katmanı: önce Rasterleştir.'); return; }
  if (S.float) S.commitFloat('Taşı'); const st = partStats(d, d.side); const minN = st.total * 0.003, bigCount = st.parts.filter(p => p.n >= minN).length, pistolCat = d.meta.category === 'Tabanca', knifeCat = d.meta.category === 'Bıçak';
  const tp = d.tpl[d.side], kb = st.parts.length ? st.parts[0].k : 0, tableCut = STOCK_CUT[d.meta.id.replace(/^cs13_/, '')];
  const others = st.parts.slice(1).filter(p => p.n >= st.total * 0.015).map(p => ({ cx: p.sx / p.n, cy: p.sy / p.n, x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1 }));
  const segment = (stock, front) => segmentBody(tp, d.W, d.side, kb, { cat: d.meta.category, stock, front, others });
  // the shape cut runs once before the dialog, so the cut sliders start where it found the stock and the handguard
  const seg0 = kb && !knifeCat && tp.bbox ? segment(tableCut != null ? tableCut / 100 : null, null) : null;
  const defStock = seg0 ? Math.round(seg0.cuts.stock * 100) : (tableCut ?? 74), defFront = seg0 ? Math.round(seg0.cuts.front * 100) : 0;
  const v = await dialog({ title: 'Silah Parçalarına Ayır — ' + L.name, width: 560, fields: [
    { type: 'info', label: `"${L.name}" katmanı silahın parçalarına göre ayrı katmanlara bölünecek (ör. Dipçik, Gövde, Namlu, Şarjör). Her parça kendi katmanında olur; renk, desen, malzeme ve efektleri ayrı ayrı verebilirsin. Bu yüzde ${st.parts.length} parça bulundu.` },
    { key: 'keep', label: 'Ayrı katman olacak parça sayısı', type: 'range', min: 2, max: Math.max(2, Math.min(16, st.parts.length)), value: Math.min(8, Math.max(2, bigCount)) },
    { key: 'small', label: 'Kalanları "Küçük parçalar" katmanında topla', type: 'check', value: true },
    ...(knifeCat ? [{ type: 'info', label: 'Ağız ile sap modelde tek parçaysa, aşağıdaki kesme noktasından Sap olarak ayrılır (0 = bölme). Değer uçtan sapa doğru bıçak boyunun yüzdesidir.' },
      { key: 'cutStock', label: 'Sap başlangıcı %', type: 'range', min: 0, max: 95, value: st.parts.length <= 3 ? 55 : 0 },
      { key: 'edge', label: 'Keskin kenarı ayrı katman yap', type: 'check', value: true },
      { key: 'edgeW', label: 'Keskin kenar genişliği %', type: 'range', min: 10, max: 80, value: 40 },
      { type: 'info', label: 'Keskin kenar, modelde ağzın inceldiği yerdir: sırt kalınlığının bu yüzdesinden ince olan ve ağzın kenarına değen bölge. Yüzde büyüdükçe şerit genişler.' }]
    : [{ key: 'auto', label: pistolCat ? 'Tek parça gelen gövdeyi de böl (sürgü, gövde, kabza)' : 'Tek parça gelen gövdeyi de böl (namlu, el kundağı, gövde, kabza, dipçik)', type: 'check', value: true },
      ...(pistolCat ? [] : [{ type: 'info', label: 'Gövde modelde tek parçaysa, aşağıdaki kesme noktalarıyla Dipçik ve Ön kundak olarak da bölünür (0 = bölme). Değerler namludan dipçiğe doğru silah boyunun yüzdesidir.' },
        { key: 'cutStock', label: 'Dipçik başlangıcı %', type: 'range', min: 0, max: 95, value: defStock }, { key: 'cutFront', label: 'Ön kundak bitişi %', type: 'range', min: 0, max: 70, value: defFront }])]),
    { type: 'info', label: 'İpucu: modelde birleşik gelen yerleri (ör. bazı silahlarda dipçik ile gövde tek parça) Kement ile seçip Katman → Seçimi yeni katmana kes (Ctrl+Shift+J) ile ayırabilirsin.' }] });
  if (!v) return; toast('Parçalara ayrılıyor…', 4000); await new Promise(r => setTimeout(r, 30));
  const named = nameParts(st, d.side, v.keep, d.meta.category), rest = st.parts.slice(v.keep);
  const groups = named.map(p => ({ name: p.name, parts: [p] })); if (rest.length) { if (v.small) groups.push({ name: 'Küçük parçalar', parts: rest }); else for (const p of rest) groups.push({ name: 'Parça', parts: [p] }); }
  // one pass over the part map writes every group's mask inside its own bounding box (gOf[k]: the group of part index k, -1 for none)
  const gOf = new Int32Array(d.tpl[d.side].pal.length).fill(-1); groups.forEach((gr, gi) => { gr.x0 = Math.min(...gr.parts.map(p => p.x0)); gr.y0 = Math.min(...gr.parts.map(p => p.y0)); gr.x1 = Math.max(...gr.parts.map(p => p.x1)); gr.y1 = Math.max(...gr.parts.map(p => p.y1)); gr.w = gr.x1 - gr.x0 + 1; gr.h = gr.y1 - gr.y0 + 1;
    if (!(gi === 0 && v.auto && seg0)) { gr.img = new ImageData(gr.w, gr.h); gr.u32 = new Uint32Array(gr.img.data.buffer); } for (const p of gr.parts) gOf[p.k] = gi; });
  const body = groups[0], g0 = st.g, gw0 = g0.x1 - g0.x0 + 1; const along = (x) => { const t = (x - g0.x0) / gw0; return d.side === 'R' ? 1 - t : t; };
  // shape cut of the body: one group per segment (segments under 0.4 % of the piece go to the largest one); the body group itself is replaced
  let seg = null, segG = null;
  if (v.auto && seg0) { seg = pistolCat || (v.cutStock === defStock && v.cutFront === defFront) ? seg0 : segment(v.cutStock / 100, v.cutFront / 100);
    const n = seg.segs.length, cnt = new Float64Array(n + 1), bb = Array.from({ length: n + 1 }, () => ({ x0: Infinity, y0: Infinity, x1: -1, y1: -1 }));
    for (let y = 0; y < seg.h; y++) for (let x = 0; x < seg.w; x++) { const l = seg.lab[y * seg.w + x]; if (!l) continue; cnt[l]++; const b = bb[l]; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; }
    let big = 1; for (let l = 2; l <= n; l++) if (cnt[l] > cnt[big]) big = l; const tiny = (l) => cnt[l] < body.parts[0].n * 0.004, dest = (l) => tiny(l) ? big : l;
    segG = new Array(n + 1).fill(null); const made = [];
    for (let l = 1; l <= n; l++) { if (!cnt[l] || tiny(l)) continue; const b = bb[l]; segG[l] = { name: seg.segs[l - 1].name, parts: [], x0: seg.x0 + b.x0, y0: seg.y0 + b.y0, x1: seg.x0 + b.x1, y1: seg.y0 + b.y1 }; made.push(segG[l]); }
    for (let l = 1; l <= n; l++) if (cnt[l] && tiny(l) && segG[big]) { const G = segG[big], b = bb[l]; G.x0 = Math.min(G.x0, seg.x0 + b.x0); G.y0 = Math.min(G.y0, seg.y0 + b.y0); G.x1 = Math.max(G.x1, seg.x0 + b.x1); G.y1 = Math.max(G.y1, seg.y0 + b.y1); segG[l] = G; }
    for (const G of made) { G.w = G.x1 - G.x0 + 1; G.h = G.y1 - G.y0 + 1; G.img = new ImageData(G.w, G.h); G.u32 = new Uint32Array(G.img.data.buffer); }
    for (let l = 1; l <= n; l++) if (!segG[l] && cnt[l]) segG[l] = segG[dest(l)];
    segG.made = made; }
  // without the shape cut the body can be cut into stock / front by distance along the gun
  const cutS = seg ? 0 : (v.cutStock || 0) / 100, cutF = seg ? 0 : (v.cutFront || 0) / 100;
  const subS = cutS > 0 ? { name: knifeCat ? 'Sap' : 'Dipçik', parts: [], ...bboxAlong(body, (x) => along(x) >= cutS) } : null, subF = cutF > 0 ? { name: 'Ön kundak', parts: [], ...bboxAlong(body, (x) => along(x) < cutF) } : null;
  function bboxAlong(gr, test) { let x0 = gr.x1, x1 = gr.x0; for (let x = gr.x0; x <= gr.x1; x++) if (test(x)) { if (x < x0) x0 = x; if (x > x1) x1 = x; } if (x1 < x0) return { empty: true }; const w = x1 - x0 + 1, img = new ImageData(w, gr.h); return { x0, x1, y0: gr.y0, y1: gr.y1, w, h: gr.h, img, u32: new Uint32Array(img.data.buffer) }; }
  for (const sg of [subS, subF]) if (sg && !sg.empty) groups.push(sg);
  if (subS && !subS.empty && knifeCat) for (const gr of groups) if (gr !== subS && /^Sap/.test(gr.name)) gr.name = gr.name.replace(/^Sap/, 'Sap parçası');
  if (subS && !subS.empty) for (const gr of groups) if (gr !== subS && /^Dipçik/.test(gr.name)) gr.name = gr.name.replace(/^Dipçik/, 'Dipçik ek parçası');
  /* only the silhouette's box can hold part pixels (index 0 = outside the weapon) */
  const P = tp.part, W = d.W, sb = tp.bbox; let last = 0, lg = null;
  if (sb) for (let y = sb.y, ye = sb.y + sb.h; y < ye; y++) { const row = y * W; for (let x = sb.x, xe = sb.x + sb.w; x < xe; x++) { const k = P[row + x]; if (!k) continue; if (k !== last) { const gi = gOf[k]; lg = gi < 0 ? null : groups[gi]; last = k; } if (!lg) continue;
    let tg = lg; if (lg === body) { if (seg) { tg = segG[seg.lab[(y - seg.y0) * seg.w + (x - seg.x0)]]; if (!tg) continue; } else { const t = along(x); if (subS && !subS.empty && t >= cutS) tg = subS; else if (subF && !subF.empty && t < cutF) tg = subF; } }
    tg.u32[(y - tg.y0) * tg.w + (x - tg.x0)] = 0xffffffff; } }
  // with the shape cut its segments take the body's place; a separate piece named like a segment gets a number (Kabza, Kabza 2)
  /* knives: the cutting edge (where the blade thins out, touching the blade's outline) leaves the blade group(s) for its own layer */
  if (knifeCat && v.edge && !seg) { try { const E = await knifeEdge(d, groups.filter(gr => /^Ağız/.test(gr.name) && gr.u32), (v.edgeW || 40) / 100); if (E) groups.push(E); } catch (e) { api.log('knife edge', e && e.message); } }
  const outG = seg ? [...segG.made, ...groups.slice(1)] : groups;
  if (seg) { const used = {}; for (const G of outG) { const base = G.name.replace(/\s+\d+$/, ''); used[base] = (used[base] || 0) + 1; if (used[base] > 1) G.name = `${base} ${used[base]}`; } }
  const nl = outG.map(gr => { const n = new Layer(gr.name, d.W, d.H); Object.assign(n, { opacity: L.opacity, blend: L.blend, lockAlpha: L.lockAlpha, material: { ...L.material }, style: JSON.parse(JSON.stringify(L.style || {})) });
    const m = canvas(gr.w, gr.h); m.getContext('2d').putImageData(gr.img, 0, 0); n.ctx.drawImage(L.canvas, gr.x0, gr.y0, gr.w, gr.h, gr.x0, gr.y0, gr.w, gr.h); n.ctx.globalCompositeOperation = 'destination-in'; n.ctx.drawImage(m, gr.x0, gr.y0); n.ctx.globalCompositeOperation = 'source-over'; n.touch(); return n; });
  structural('Parçalara ayır', (ff) => { const i = ff.layers.indexOf(L), G = new Layer('Parçalar — ' + L.name, d.W, d.H, 'group'); G.parent = L.parent ?? null; for (const n of nl) n.parent = G.id;
    if (L.mask) for (const n of nl) { n.addMask(false); n.mask.getContext('2d').drawImage(L.mask, 0, 0); n.maskOn = L.maskOn; }
    ff.layers.splice(i, 1, ...nl.slice().reverse(), G); ff.active = i + nl.length; });
  toast(`${nl.length} katmana ayrıldı: ${outG.map(g => g.name).join(', ')}`, 4500);
}
/* the cutting edge of a knife: in every blade group on its own, the pixels whose model thickness (fold.js thicknessPage) is under
   ratio x that blade's spine thickness (its 95th percentile), kept only where they connect to the blade's outline (a fuller in the middle stays).
   Only flat pieces count as blades: full thickness under 45 % of the piece's mean width (measured on 12 knives: blades 0.16 - 0.39, handle parts\n   0.57 and more; a rounded handle part named Ağız also thins out
   towards its outline and would get a false edge). The pixels move to one new group 'Keskin kenar'; null when no blade has an edge band
   of at least 0.5 % of its pixels */
async function knifeEdge(d, blades, ratio) {
  if (!blades.length) return null; const W = d.W, H = d.H, R = d.side === 'R', th = thicknessPage(await api.guns.model(d.meta.id), d.meta, W, H), tAt = (x, y) => th[y * W + (R ? W - 1 - x : x)];
  const ku = W / Math.abs(d.meta.z[1] - d.meta.z[0]), found = [];
  for (const g of blades) { const bw = g.w, bh = g.h, own = new Uint8Array(bw * bh), tv = []; let n = 0;
    for (let i = 0; i < bw * bh; i++) if (g.u32[i]) { own[i] = 1; n++; const v = tAt(g.x0 + i % bw, g.y0 + ((i / bw) | 0)); if (v > 0 && (n & 3) === 0) tv.push(v); }
    if (n < 50 || tv.length < 10) continue; tv.sort((p, q) => p - q); const spine = tv[Math.floor(tv.length * 0.95)]; if (!(spine > 0)) continue;
    const meanW = n / Math.max(bw, bh); if (2 * spine * ku > 0.45 * meanW) continue;   /* not flat: no blade */
    const lim = spine * ratio, thin = new Uint8Array(bw * bh); for (let i = 0; i < bw * bh; i++) if (own[i] && tAt(g.x0 + i % bw, g.y0 + ((i / bw) | 0)) < lim) thin[i] = 1;
    const edge = new Uint8Array(bw * bh), st = new Int32Array(bw * bh); let sp = 0, cnt = 0; const outside = (x, y) => x < 0 || y < 0 || x >= bw || y >= bh || !own[y * bw + x];
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = y * bw + x; if (thin[i] && (outside(x - 1, y) || outside(x + 1, y) || outside(x, y - 1) || outside(x, y + 1))) { edge[i] = 1; st[sp++] = i; cnt++; } }
    while (sp) { const i = st[--sp], x = i % bw; for (const j of [x > 0 ? i - 1 : -1, x < bw - 1 ? i + 1 : -1, i - bw, i + bw]) if (j >= 0 && j < bw * bh && thin[j] && !edge[j]) { edge[j] = 1; st[sp++] = j; cnt++; } }
    if (cnt >= n * 0.005) found.push({ g, edge, cnt }); }
  if (!found.length) return null;
  const x0 = Math.min(...found.map(f => f.g.x0)), y0 = Math.min(...found.map(f => f.g.y0)), x1 = Math.max(...found.map(f => f.g.x1)), y1 = Math.max(...found.map(f => f.g.y1)), w = x1 - x0 + 1, h = y1 - y0 + 1;
  const img = new ImageData(w, h), u32 = new Uint32Array(img.data.buffer); let px = 0;
  for (const { g, edge } of found) for (let i = 0; i < edge.length; i++) if (edge[i]) { const X = g.x0 + i % g.w, Y = g.y0 + ((i / g.w) | 0); u32[(Y - y0) * w + (X - x0)] = 0xffffffff; g.u32[i] = 0; px++; }
  return { name: 'Keskin kenar', parts: [], x0, y0, x1, y1, w, h, img, u32, px };
}
S.knifeEdge = knifeEdge;
// ---------- Bake (bake.js): shadow (AO + inner corners) and edge light from the 3D model, on both faces, as two layers on top ----------
/* not a group: a group is composed on its own, so its multiply / screen layers would blend with nothing and cover the paint */
/* the AO layer: grey = ao^contrast x (1 - cavity x k) (multiply), the edge layer: white with the blurred edge strength as alpha (screen).
   Both faces get their own maps (page R is the model seen from the other side). With the live mirror on, only the source face is baked and the
   mirror carries it over. d.bakeMaps keeps the raw maps for this session (Kenar Aşınması and Kir use them instead of the template lines) */
const BAKE_DEF = { q: 'normal', ao: 70, aoC: 2, cav: 60, edge: 30, edgeW: 2 };
async function bakeCmd() {
  const d = S.doc; if (!d) return; if (d.meta.custom) { toast('Bake silah şablonlarında çalışır.'); return; } if (S.float) S.commitFloat('Taşı');
  const o = { ...BAKE_DEF, ...(S.ui.bake || {}) };
  const v = await dialog({ title: 'Bake (gölge ve kenar)', width: 580, fields: [
    { type: 'info', label: 'Silahın 3D modelinden gölge (AO), iç köşe koyuluğu ve kenar ışığı hesaplanır, iki yüze de en üste iki "Bake" katmanı olarak eklenir. Dokular oyunda düz görünmez; gücü katmanların opaklığıyla sonradan da değişir. Kenar Aşınması ve Kir efektleri de bu kenarları kullanır.' },
    { key: 'q', label: 'Kalite', type: 'select', value: o.q, options: [['fast', 'Hızlı'], ['normal', 'Normal'], ['high', 'Yüksek (yavaş)']] },
    { key: 'ao', label: 'Gölge gücü %', type: 'range', min: 0, max: 100, value: o.ao },
    { key: 'aoC', label: 'Gölge yoğunluğu', type: 'range', min: 1, max: 4, step: 0.1, value: o.aoC },
    { key: 'cav', label: 'İç köşe koyuluğu %', type: 'range', min: 0, max: 100, value: o.cav },
    { key: 'edge', label: 'Kenar ışığı %', type: 'range', min: 0, max: 100, value: o.edge },
    { key: 'edgeW', label: 'Kenar ışığı genişliği (px)', type: 'range', min: 0, max: 20, step: 0.5, value: o.edgeW }], ok: 'Bake' });
  if (!v) return; S.ui.bake = { ...v }; saveSettings();
  const Q = { fast: { maxW: 768, dirs: 48 }, normal: { maxW: 1024, dirs: 96 }, high: { maxW: 2048, dirs: 160, shadow: 512 } }[v.q] || {};
  const sides = d.mirrorLink ? [d.mirrorLink.from] : ['L', 'R'];
  toast('Bake hesaplanıyor…', 60000); let r;
  try { r = await bakeModel(await api.guns.model(d.meta.id), d.meta, d.W, d.H, { ...Q, sides, onProgress: (f) => toast(`Bake hesaplanıyor… ${Math.round(f * 100)}%`, 60000) }); }
  catch (e) { api.log('bake', e && (e.stack || e.message)); toast('Bake yapılamadı: ' + (e && e.message), 6000); return; }
  if (S.doc !== d) return;
  d.bakeMaps = d.bakeMaps || {}; const W = d.W, H = d.H, before = {}, after = {};
  for (const s of sides) { const R0 = r[s], c = bakeCanvases(R0); d.bakeMaps[s] = c; const f = d.faces[s]; before[s] = snapFace(f);
    /* the AO grey at bake size, then scaled up smoothly */
    const t = canvas(R0.w, R0.h, 'tmp'), tg = t.getContext('2d'), id = tg.createImageData(R0.w, R0.h), u = new Uint32Array(id.data.buffer), kc = v.cav / 100;
    for (let i = 0; i < u.length; i++) { if (!R0.cov[i]) continue; const g = Math.round(255 * Math.pow(R0.ao[i] / 255, v.aoC) * (1 - kc * R0.cav[i] / 255)); u[i] = (255 << 24) | (g << 16) | (g << 8) | g; }
    tg.putImageData(id, 0, 0);
    const A = new Layer('Bake: gölge (AO)', W, H), E = new Layer('Bake: kenar ışığı', W, H);
    for (const L of [A, E]) { L.noWear = true; L.bake = true; } A.blend = 'multiply'; A.opacity = v.ao / 100; E.blend = 'screen'; E.opacity = v.edge / 100;
    { const g = A.ctx; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, W, H); g.globalCompositeOperation = 'destination-in'; g.drawImage(d.tpl[s].mask, 0, 0, W, H); g.globalCompositeOperation = 'source-over'; A.touch(); }
    { const g = E.ctx; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; if (v.edgeW > 0) g.filter = `blur(${v.edgeW * (d.res || 1)}px)`; g.drawImage(c.edge, 0, 0, W, H); g.filter = 'none'; if (v.edgeW > 0) { g.globalCompositeOperation = 'lighter'; g.drawImage(c.edge, 0, 0, W, H); g.globalCompositeOperation = 'source-over'; } g.globalCompositeOperation = 'destination-in'; g.drawImage(d.tpl[s].mask, 0, 0, W, H); g.globalCompositeOperation = 'source-over'; E.touch(); }
    release(t);
    /* a new bake replaces the old one; both layers go on top of the stack */
    const keep = f.layers.filter(l => !l.bake); f.layers = [...keep, A, E]; f.active = Math.min(f.active, f.layers.length - 1); after[s] = snapFace(f); }
  const bytes = sides.reduce((n, s) => n + onlyBytes(before[s].layers, after[s].layers), 0);
  S.commit({ label: 'Bake', bytes, docWide: true, undo() { for (const s of sides) restoreFace(d.faces[s], before[s]); }, redo() { for (const s of sides) restoreFace(d.faces[s], after[s]); } });
  for (const s of sides) S.faceRev[s]++; buildLayers(S); S.view.redraw(); update3d(true);
  toast(sides.length === 2 ? 'Bake iki yüze de eklendi (en üstte iki "Bake" katmanı).' : 'Bake eklendi; aynalı yüz canlı aynayla güncellenir.', 4500);
}
S.bakeCmd = bakeCmd;
S.splitByParts = splitByParts; S.partStats = partStats; S.nameParts = nameParts; S.segmentBody = segmentBody;

// ---------- autosave & crash recovery ----------
const AUTOSAVE_EVERY = 3 * 60 * 1000; let lastAutoKey = '', lastAutoAt = 0, autoRun = null;
const autoPaths = async () => { const u = (await api.user.path()) + '\\autosave'; return { file: u + '\\son_calisma.kskin', info: 'autosave.json' }; };
// S.autosaveHold: a backup that was not recovered (kept, or the recovery failed) and could not be copied aside stays untouched this session
// true when the work is in the slot; one run at a time (autoRun)
function autosaveNow() { const d = S.doc; if (!d || autoRun || S.live || S.float || S.autosaveHold) return Promise.resolve(false); return autoRun = writeAutosave(d).finally(() => { autoRun = null; }); }
async function writeAutosave(d) {
  try { const p = await autoPaths(), json = await serialize(d, { ...projectExtra(d), autosave: true, fullResSource: !!d.fullResSource, fileRes: d.fileRes || null, minRes: d.minRes ?? null }); await api.fs.write(p.file, await api.gz.pack(json));
    await api.user.writeJson(p.info, { time: Date.now(), name: d.path ? d.path.split(/[\\/]/).pop() : (d.meta.custom ? d.meta.name : d.meta.name + ' skin'), path: d.path || null }); return true; } catch (e) { api.log('autosave', e.message); return false; } finally { lastAutoAt = Date.now(); } }
async function clearAutosave() { if (S.autosaveHold) return; /* a backup still being written would land after the delete and be offered as lost work */ if (autoRun) await autoRun; const p = await autoPaths(); await api.fs.del(p.file); await api.user.writeJson(p.info, null); lastAutoKey = ''; }
setInterval(() => { if (SELFTEST || !S.doc || !S.doc.dirty || Date.now() - lastAutoAt < AUTOSAVE_EVERY) return; const key = S.hist.pos + ':' + S.faceRev.L + ':' + S.faceRev.R; if (key === lastAutoKey) return;
  /* the state counts as saved only after the write worked (a pending transform or a full disk: tried again) */
  requestIdleCallback(async () => { const d = S.doc; if (await autosaveNow() && S.doc === d) lastAutoKey = key; }, { timeout: 2000 }); }, 20000);
async function offerRecovery() { const p = await autoPaths(), info = await api.user.readJson(p.info, null); if (!info || !(await api.fs.exists(p.file))) return;
  const mins = Math.max(1, Math.round((Date.now() - info.time) / 60000)); S.recoveryPending = true; let ok;
  try { ok = await dialog({ title: 'Kaydedilmemiş çalışma bulundu', ok: 'Kurtar', cancel: 'Sil', fields: [{ type: 'info', label: `Uygulama son kapanışta düzgün kapanmamış. "${info.name}" çalışmasının ${mins} dakika önceki otomatik yedeği var. Kurtarılsın mı?` }] });
    // Esc or a click beside the box also answers null: the only copy of the work is deleted only after a second, explicit yes
    if (!ok) { if (await confirmBox('Yedeği sil', 'Otomatik yedek kalıcı olarak silinsin mi? Silmezsen ayrı bir proje dosyası olarak saklanır (Son projeler listesinde).', 'Sil')) { await clearAutosave(); return; } ok = 'keep'; } } finally { S.recoveryPending = false; }
  /* kept: the backup leaves the autosave slot (the next autosave or a normal close would overwrite or delete it) */
  if (ok === 'keep') { if (await keepBackup(p, null, info.name)) toast('Yedek bir proje dosyası olarak saklandı (Son projeler listesinde).', 6000); else toast('Yedek ayrı bir dosyaya kopyalanamadı; olduğu yerde kalıyor ve bir sonraki açılışta yine sorulur.', 8000); return; }
  let raw = null, gun = null, placed = false;
  try { raw = await api.fs.read(p.file); const json = await api.gz.unpack(raw), pj = JSON.parse(json); gun = pj.gun; const meta = pj.gun === 'custom' ? pj.meta : await gunMeta(pj.gun); const { doc, extra } = await deserialize(json, meta, await api.guns.dir(meta.id));
    /* the resolution of the file at info.path (autosaves before fileRes: the old full-resolution flag, else the backup's own resolution); the content went through the backup's resolution too */
    const bres = fileResOf(extra, doc); doc.path = info.path; doc.dirty = true; doc.edits = { L: 1, R: 1 }; applyExtra(doc, extra); doc.fileRes = typeof extra.fileRes === 'number' ? extra.fileRes : (extra.fullResSource || extra._scale < 1) ? 1 : bres;
    doc.minRes = Math.min(typeof extra.minRes === 'number' ? extra.minRes : bres, bres, doc.res ?? 1); doc.fullResSource = fullResOf(doc); setDoc(doc); placed = true; doc.dirty = true; if (extra.fg) S.setFg(extra.fg); if (extra.bg) S.setBg(extra.bg); updateTitle(); toast('Çalışma kurtarıldı. Ctrl+S ile kaydetmeyi unutma.', 4000); }
  catch (e) { const msg = e && e.message; api.log('recovery', msg);
    /* the work is already on screen (a later step failed): it is dirty and autosaved as usual */
    if (placed) { toast('Çalışma kurtarıldı. Ctrl+S ile kaydetmeyi unutma.', 4000); return; }
    // a recovery that failed for any reason never deletes the backup: if it could not even be read, it stays where it is and nothing overwrites or deletes it this session
    if (!raw) { S.recoveryPending = true; S.autosaveHold = true; toast(`Kurtarılamadı: ${msg} Yedek silinmedi; bir sonraki açılışta yine sorulur.`, 10000); return; }
    // otherwise it is kept as a project file of its own (listed under Son projeler; a missing template: opens once the template is back), so autosave goes on as usual
    if (!(await keepBackup(p, raw, (e && e.noTemplate && gun) || info.name))) toast(`Kurtarılamadı: ${msg} Yedek silinmedi; bir sonraki açılışta yine sorulur.`, 10000);
    else toast(e && e.noTemplate ? `Kurtarılamadı: ${msg} Yedek bir proje dosyası olarak saklandı (Son projeler listesinde); şablon yüklenince oradan açabilirsin.` : `Kurtarılamadı: ${msg} Yedek bir proje dosyası olarak saklandı (Son projeler listesinde).`, 10000); } }
// the autosave backup copied beside itself as a project file (added to Son projeler), then the autosave slot is cleared; true when that worked.
// if the copy cannot be made, the backup stays where it is and nothing overwrites or deletes it this session (asked again at the next start)
async function keepBackup(p, raw, name) { try { raw = raw || await api.fs.read(p.file); const dir = p.file.replace(/[\\/][^\\/]+$/, ''), keep = `${dir}\\${fileSafe(String(name || 'calisma').replace(/\.kskin$/i, ''))}_yedek_${Date.now()}.kskin`;
    await api.fs.write(keep, raw); addRecent(keep); /* the copy is safe now: a slot that cannot be cleared is only overwritten later */ await clearAutosave().catch(e3 => api.log('autosave', e3 && e3.message)); if (!S.doc && !$('#home').hidden) showHome(); return true; }
  catch (e2) { api.log('recovery keep', e2 && e2.message); S.recoveryPending = true; S.autosaveHold = true; return false; } }
// ---------- updates ----------
api.onUpdate((u) => { const st = $('#stUpdate'); if (!st) return;
  if (u.state === 'available') { st.textContent = `Güncelleme indiriliyor (v${u.version})…`; st.hidden = false; }
  else if (u.state === 'progress') { st.textContent = `Güncelleme indiriliyor… %${u.percent}`; st.hidden = false; }
  else if (u.state === 'ready') { st.innerHTML = ''; st.append(h('span', {}, `Yeni sürüm hazır (v${u.version}) ` ), h('button', { class: 'btn small accent', onclick: async () => { if (S.doc && (S.doc.dirty || floatPending()) && !(await saveProject(false))) return; await flushSettings(); api.update.install(); } }, 'Yeniden başlat ve güncelle')); st.hidden = false; }
  else if (u.state === 'error' && S.manualUpdate) { toast('Güncelleme denetlenemedi: ' + u.message, 4000); S.manualUpdate = false; }
  else if (u.state === 'none' && S.manualUpdate) { toast('En son sürümü kullanıyorsun.'); S.manualUpdate = false; } });
// ---------- shortcut customisation ----------
const CMD_KEYS = [['new', 'Yeni skin', 'CmdOrCtrl+N'], ['newImage', 'Yeni boş resim', 'CmdOrCtrl+Alt+N'], ['open', 'Aç', 'CmdOrCtrl+O'], ['save', 'Kaydet', 'CmdOrCtrl+S'], ['saveAs', 'Farklı kaydet', 'CmdOrCtrl+Shift+S'], ['place', 'Fotoğraf yerleştir', 'CmdOrCtrl+Shift+P'],
  ['export', 'Dışa aktar', 'CmdOrCtrl+E'], ['exportRoblox', 'Roblox için dışa aktar', 'CmdOrCtrl+Shift+R'], ['undo', 'Geri al', 'CmdOrCtrl+Z'], ['redo', 'Yinele', 'CmdOrCtrl+Shift+Z'], ['transform', 'Serbest dönüştür', 'CmdOrCtrl+T'], ['fill', 'Doldur', 'Shift+F5'],
  ['layerNew', 'Yeni katman', 'CmdOrCtrl+Shift+N'], ['layerDup', 'Katmanı çoğalt', 'CmdOrCtrl+J'], ['layerGroup', 'Grupla', 'CmdOrCtrl+G'], ['layerUngroup', 'Grubu çöz', 'CmdOrCtrl+Shift+G'], ['layerMerge', 'Aşağı birleştir', 'CmdOrCtrl+Shift+E'], ['layerClip', 'Kırpma maskesi', 'CmdOrCtrl+Alt+G'],
  ['splitParts', 'Parçalara ayır', 'CmdOrCtrl+Shift+K'], ['bake', 'Bake (gölge ve kenar)', ''], ['layerViaCut', 'Seçimi yeni katmana kes', 'CmdOrCtrl+Shift+J'], ['selAll', 'Tümünü seç', 'CmdOrCtrl+A'], ['selNone', 'Seçimi kaldır', 'CmdOrCtrl+D'], ['selInvert', 'Seçimi ters çevir', 'CmdOrCtrl+Shift+I'],
  ['adj:hs', 'Ton / doygunluk', 'CmdOrCtrl+U'], ['adj:levels', 'Düzeyler', 'CmdOrCtrl+L'], ['adj:invert', 'Negatif', 'CmdOrCtrl+I'], ['zoomFit', 'Ekrana sığdır', 'CmdOrCtrl+0'], ['zoom100', '%100', 'CmdOrCtrl+1'], ['viewRulers', 'Cetveller', 'CmdOrCtrl+R'], ['viewGrid', 'Izgara', "CmdOrCtrl+'"], ['view3d', '3D önizleme', 'F3']];
const accelFromEvent = (e) => { const k = e.key.length === 1 ? e.key.toUpperCase() : ({ ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', ' ': 'Space' }[e.key] || e.key); if (['Control', 'Shift', 'Alt', 'Meta'].includes(k)) return null; return [e.ctrlKey || e.metaKey ? 'CmdOrCtrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', k].filter(Boolean).join('+'); };
const pretty = (a) => (a || '—').replace('CmdOrCtrl', 'Ctrl');
async function keymapDialog() { const km = JSON.parse(JSON.stringify(S.keymap || { tools: {}, cmds: {} })); const body = h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:18px' });
  // only one button listens at a time, and the listener never outlives the dialog (it would swallow the next key in the app)
  let stopCap = null; const capture = (btn, onKey) => { btn.onclick = () => { if (stopCap) stopCap(true); btn.textContent = 'Tuşa bas…'; const stop = (reset) => { window.removeEventListener('keydown', k, true); if (stopCap === stop) stopCap = null; if (reset) onKey(undefined); };
    /* on window in the capture phase: it runs before the dialog's own key handler, so Esc cancels only this capture, not the whole dialog */
    const k = (e) => { e.preventDefault(); e.stopImmediatePropagation(); if (e.key === 'Escape') { onKey(undefined); } else { const a = onKey(e); if (a === false) return; } stop(false); }; stopCap = stop; window.addEventListener('keydown', k, true); }; };
  const toolBox = h('div', {}, h('b', {}, 'Araçlar (tek tuş)')), cmdBox = h('div', {}, h('b', {}, 'Komutlar'));
  for (const t of Object.values(S.tools)) { if (t.hidden) continue; const cur = km.tools[t.id] ?? t.key ?? ''; const b = h('button', { class: 'btn small', style: 'min-width:70px' }, cur || '—');
    capture(b, (e) => { if (!e) { b.textContent = (km.tools[t.id] ?? cur) || '—'; return; } if (e.key.length !== 1 || e.ctrlKey || e.altKey) return false; km.tools[t.id] = (e.key === 'ı' || e.key === 'İ' ? 'i' : e.key).toUpperCase(); b.textContent = km.tools[t.id]; });
    toolBox.append(h('div', { class: 'row two', style: 'grid-template-columns:1fr 80px' }, h('label', {}, t.name), b)); }
  for (const [c, label, def] of CMD_KEYS) { const cur = c in km.cmds ? km.cmds[c] : def; const b = h('button', { class: 'btn small', style: 'min-width:130px' }, pretty(cur));
    capture(b, (e) => { if (!e) { b.textContent = pretty(c in km.cmds ? km.cmds[c] : cur); return; } const a = accelFromEvent(e); if (!a) return false; km.cmds[c] = a; b.textContent = pretty(a); });
    cmdBox.append(h('div', { class: 'row two', style: 'grid-template-columns:1fr 140px' }, h('label', {}, label), b)); }
  body.append(toolBox, cmdBox);
  const v = await dialog({ title: 'Kısayolları Özelleştir', width: 760, body, fields: [{ type: 'info', label: 'Bir düğmeye tıkla, sonra yeni tuşa bas (Esc: vazgeç). Araçlar tek harf, komutlar Ctrl / Shift / Alt ile olabilir.' }, { key: 'reset', label: 'Hepsini varsayılana döndür', type: 'check', value: false }] }); if (stopCap) stopCap(false); if (!v) return;
  S.keymap = v.reset ? { tools: {}, cmds: {} } : km; applyKeymap(); saveSettings(); toast('Kısayollar kaydedildi.'); }
function applyKeymap() { const km = S.keymap || { tools: {}, cmds: {} }; for (const t of Object.values(S.tools)) { if (t._defKey === undefined) t._defKey = t.key; t.key = km.tools[t.id] ?? t._defKey; } rebuildToolKeys(); buildToolbar(S); sendMenu(); }
async function changeLang(code) { S.lang = code; S.menuLabels = await setLang(code, api.app.text); $('#homeLang').value = currentLang(); sendMenu(); updateTitle(); saveSettings(); if (S.doc) { buildLayers(S); buildOptions(S); } }
S.changeLang = changeLang;
function sendMenu() { const km = S.keymap || { cmds: {} }; api.menu.set(km.cmds || {}, S.menuLabels || {}); }
// ---------- Roblox export ----------
async function exportRoblox(dirArg, studsArg) { const d = S.doc; if (d.meta.custom) { toast('Roblox aktarımı silah skinlerinde çalışır.'); return; } if (S.float) S.commitFloat('Taşı');
  const defLen = { 'Tabanca': 1.6, 'Hafif Makineli': 3, 'Pompalı': 4, 'Tüfek': 4, 'Keskin Nişancı': 5, 'Ağır Makineli': 4.5, 'Bıçak': 1.3 }[d.meta.category] || 4;
  let studs = studsArg, size = 1024; if (!dirArg) { const v = await dialog({ title: 'Roblox için dışa aktar', fields: [{ type: 'info', label: 'Silahın modeli, 1024 px dokuya göre UV’lenmiş olarak ve SurfaceAppearance haritalarıyla (renk, metallik, pürüzlülük, normal) çıkar. Klasörde Türkçe kurulum notu da olur.' },
      { key: 'studs', label: 'Silah boyu (stud)', type: 'number', value: defLen, min: 0.2, max: 50, step: 0.1 }, { key: 'size', label: 'Doku boyutu', type: 'select', value: '1024', options: [['1024', '1024 px (en net)'], ['512', '512 px (hafif)']] }] }); if (!v) return; studs = +v.studs; size = +v.size; }
  if (!dirArg) await offerMirror('export'); const dir = dirArg || await api.dlg.dir({ title: 'Roblox dosyalarının kaydedileceği klasör' }); if (!dir) return; const base = dir.replace(/[\\/]+$/, '') + '\\' + d.meta.id;
  /* the file names are fixed per weapon: an earlier export of this weapon in the same folder is replaced only after a yes */
  if (!dirArg && await api.fs.exists(base + '_roblox.obj') && !(await confirmBox('Klasörde önceki dışa aktarım var', `Bu klasörde ${d.meta.name} için daha önce Roblox'a aktarılmış dosyalar var. Üzerine yazılırsa eski dosyalar kaybolur. Devam edilsin mi?`, 'Üzerine yaz'))) return;
  toast('Roblox için hazırlanıyor…', 15000); await new Promise(r => setTimeout(r, 30)); let A = null, obj = null;
  try { if (syncMirror()) { buildLayers(S); S.view.redraw(); S.schedule3d(); } A = buildAtlas(d, size); obj = robloxObj(await api.guns.model(d.meta.id), d.meta, A.lay, studs); for (const [k, c] of [['ColorMap', A.col], ['MetalnessMap', A.met], ['RoughnessMap', A.rou], ['NormalMap', A.nor], ['EmissiveMask', A.emi]]) if (c) await api.fs.write(`${base}_${k}.png`, await canvasToPngBytes(c));
    /* nothing glows any more: the mask of an earlier export must not stay beside the new maps */ if (!A.emi) await api.fs.del(base + '_EmissiveMask.png');
    await api.fs.writeText(base + '_roblox.obj', obj.text); { const tr0 = currentLang() === 'tr'; await api.fs.writeText(dir.replace(/[\\/]+$/, '') + (tr0 ? '\\ROBLOX_KURULUM.txt' : '\\ROBLOX_SETUP.txt'), (tr0 ? ROBLOX_README : ROBLOX_README_EN)(d.meta, obj.parts, studs, !!A.emi)); } }
  catch (e) { console.error(e); toast(`Dışa aktarılamadı: ${e.message}`, 6000); return; }
  finally { if (A) release(A.col, A.met, A.rou, A.nor, A.emi); releaseScratch(); }
  toast(`Roblox dosyaları hazır: ${obj.parts} parça, ${obj.tris} üçgen.`, 4000); if (!dirArg) api.shell.open(dir); return obj; }
// ---------- Substance Painter export (a folder Painter turns into a layered .spp: substance.js) ----------
async function exportSubstance(dirArg, sizeArg) { const d = S.doc; if (d.meta.custom) { toast('Substance Painter aktarımı silah skinlerinde çalışır.'); return; } if (S.float) S.commitFloat('Taşı');
  let size = sizeArg || 2048; if (!dirArg) { const v = await dialog({ title: 'Substance Painter İçin Dışa Aktar', fields: [{ type: 'info', label: '.spp, Adobe’nin kapalı biçimidir; onu yalnızca Painter yazabilir. Iris; modeli, her katmanı ayrı doku + maske olarak ve malzeme haritalarını bir klasöre koyar. Klasördeki betik Painter’da katmanlı projeyi kurup .spp olarak kaydeder.' },
      { key: 'size', label: 'Doku boyutu', type: 'select', value: '2048', options: [['2048', '2048 px'], ['4096', '4096 px (en net, yavaş)'], ['1024', '1024 px (hafif)']] }] }); if (!v) return; size = +v.size; }
  if (!dirArg) await offerMirror('export'); const root = dirArg || await api.dlg.dir({ title: 'Substance Painter klasörünün kaydedileceği yer' }); if (!root) return;
  const dir = root.replace(/[\\/]+$/, '') + '\\' + d.meta.id + '_substance';
  if (!dirArg && await api.fs.exists(dir + '\\iris_manifest.json') && !(await confirmBox('Klasörde önceki dışa aktarım var', `"${d.meta.id}_substance" klasörü zaten var. Üzerine yazılırsa içindeki dokular ve .spp dışındaki dosyalar yenilenir. Devam edilsin mi?`, 'Üzerine yaz'))) return;
  const busy = h('div', { class: 'back' }); $('#modalRoot').append(busy); toast('Substance Painter için hazırlanıyor…', 60000); await new Promise(r => setTimeout(r, 30));
  let man = null;
  try { if (syncMirror()) { buildLayers(S); S.view.redraw(); S.schedule3d(); }
    const model = await api.guns.model(d.meta.id), py = (await api.app.text('substance/iris_spp.py')).replace('__PKG__', () => dir).replace('__NAME__', () => d.meta.name);
    man = await exportSubstanceFolder(d, { size, script: py, objText: (lay) => robloxObj(model, d.meta, lay, 100, Infinity, 'Substance Painter export').text,
      names: { material: tr('Iris malzeme (metal, pürüzlülük, kabartma)'), merged: tr('Birleşik (ayar katmanıyla)'), L: tr('Sol yüz'), R: tr('Sağ yüz') },
      write: (f, b) => api.fs.write(dir + '\\' + f.replace(/\//g, '\\'), b), writeText: (f, t) => api.fs.writeText(dir + '\\' + f, t),
      progress: (i, n) => toast(`Substance Painter için hazırlanıyor… ${i} / ${n}`, 60000) });
    const tr0 = currentLang() === 'tr'; await api.fs.writeText(dir + (tr0 ? '\\OKU_SUBSTANCE.txt' : '\\README_SUBSTANCE.txt'), (tr0 ? SUBSTANCE_README : SUBSTANCE_README_EN)(d.meta, man)); }
  catch (e) { console.error(e); toast(`Dışa aktarılamadı: ${e.message}`, 6000); return; }
  finally { busy.remove(); releaseScratch(); }
  const n = man.groups.reduce((a, g) => a + g.layers.length, 0); toast(`Substance Painter klasörü hazır: ${n} katman. Betiği Painter’da çalıştırınca .spp oluşur.`, 6000); if (!dirArg) api.shell.open(dir); return man; }
S.exportSubstance = exportSubstance;
S.exportRoblox = exportRoblox; S.autosaveNow = autosaveNow; S.offerRecovery = offerRecovery; S.clearAutosave = clearAutosave; S.applyKeymap = applyKeymap;
// ---------- gradient presets (editable, saved in settings) ----------
const BUILTIN_GRADIENTS = [{ id: 'fgbg', name: 'Ön plan → Arka plan', dyn: true }, { id: 'fgt', name: 'Ön plan → Saydam', dyn: true }, { id: 'recent', name: 'Son kullanılan renkler', dyn: true },
  { id: 'rainbow', name: 'Gökkuşağı', stops: ['#ff0040', '#ff8a00', '#ffe600', '#22d36b', '#1f9dff', '#7a3cff', '#ff2bd6'].map((c, i, A) => [i / (A.length - 1), c, 1]) },
  { id: 'metal', name: 'Krom', stops: [[0, '#5b5f66', 1], [0.3, '#f2f4f7', 1], [0.5, '#8e939b', 1], [0.75, '#e3e6ea', 1], [1, '#4b4f56', 1]] },
  { id: 'gold', name: 'Altın', stops: [[0, '#6e4a12', 1], [0.35, '#f6d983', 1], [0.55, '#b9852e', 1], [0.8, '#ffe9a8', 1], [1, '#7a5216', 1]] },
  { id: 'sunset', name: 'Gün batımı', stops: [[0, '#2b1055', 1], [0.5, '#d53a9d', 1], [1, '#ffb347', 1]] }, { id: 'neon', name: 'Neon', stops: [[0, '#00e5ff', 1], [1, '#ff00e1', 1]] },
  { id: 'carbonfade', name: 'Siyah → Saydam', stops: [[0, '#000000', 1], [1, '#000000', 0]] },
  ...[['candy', 'Şeker', ['#ff5fa2', '#ffd1e8', '#7ad7ff', '#b388ff', '#fff36b']], ['fire', 'Ateş', ['#2b0000', '#a30000', '#ff4d00', '#ffb000', '#fff3b0']], ['ocean', 'Okyanus', ['#001b3a', '#004e92', '#00a6c0', '#7ff3e4']],
    ['toxic', 'Toksik', ['#0b1a00', '#3dff00', '#c6ff00', '#0b1a00']], ['vapor', 'Vaporwave', ['#ff71ce', '#01cdfe', '#05ffa1', '#b967ff', '#fffb96']], ['galaxy', 'Galaksi', ['#0b0033', '#3a0ca3', '#7209b7', '#f72585', '#4cc9f0']],
    ['ice', 'Buz', ['#e0f7ff', '#9be7ff', '#3fa9f5', '#1b4f9c']], ['lava', 'Lav', ['#1a0500', '#ff2a00', '#ff8c00', '#1a0500']], ['holo', 'Hologram', ['#ff9a9e', '#fad0c4', '#a1c4fd', '#c2e9fb', '#d4fc79', '#96e6a1']]]
    .map(([id, name, cs]) => ({ id, name, stops: cs.map((c, i) => [i / (cs.length - 1), c, 1]) })),
  /* hard stops: bands of colour with no blend */
  { id: 'camo', name: 'Kamuflaj', stops: [[0, '#2f3b1f', 1], [0.25, '#2f3b1f', 1], [0.25, '#5a6b34', 1], [0.5, '#5a6b34', 1], [0.5, '#8a8a5c', 1], [0.75, '#8a8a5c', 1], [0.75, '#3e2f1c', 1], [1, '#3e2f1c', 1]] }];
S.gradients = [...BUILTIN_GRADIENTS];
const rgba = (hx, a) => { const [r, g, b] = hex2rgb(hx); return `rgba(${r},${g},${b},${a})`; };
S.gradientStops = (id) => { const G = S.gradients.find(x => x.id === id) || S.gradients[0]; if (G.id === 'fgbg') return [[0, S.fg], [1, S.bg]]; if (G.id === 'fgt') return [[0, S.fg], [1, rgba(S.fg, 0)]]; if (G.id === 'recent') return recentStops().map(([p, c, a]) => [p, rgba(c, a)]); return G.stops.map(([p, c, a]) => [p, rgba(c, a ?? 1)]); };
/* 'Son kullanılan renkler': the recent colours (Renk panel) evenly spaced; with fewer than two, foreground → background */
const recentStops = () => { const cs = (S.recentColors || []).slice(0, 8); const L = cs.length >= 2 ? cs : [S.fg, S.bg]; return L.map((c, i) => [i / (L.length - 1), c, 1]); };
/* 'Rastgele renkler': 3 to 6 bright colours with random hues, kept as the 'Rastgele' entry (replaced on every click) */
S.randomGradient = () => { const n = 3 + Math.floor(Math.random() * 4), h0 = Math.random() * 360, cs = Array.from({ length: n }, (_, i) => { const hu = (h0 + i * (60 + Math.random() * 120)) % 360, s = 0.75 + Math.random() * 0.25, l = 0.45 + Math.random() * 0.2;
    const k = (q) => (q + hu / 30) % 12, aa = s * Math.min(l, 1 - l), f = (q) => Math.round(255 * (l - aa * Math.max(-1, Math.min(k(q) - 3, 9 - k(q), 1)))); return rgb2hex(f(0), f(8), f(4)); });
  const G = { id: 'random', name: 'Rastgele', stops: cs.map((c, i) => [i / (n - 1), c, 1]) }; S.gradients = [...S.gradients.filter(x => x.id !== 'random'), G]; S.opts.gradient.colors = 'random'; return G; };
async function gradientEditor() {
  const o = S.opts.gradient, G0 = S.gradients.find(x => x.id === o.colors) || S.gradients[0]; let stops = G0.dyn ? (G0.id === 'fgbg' ? [[0, S.fg, 1], [1, S.bg, 1]] : G0.id === 'recent' ? recentStops() : [[0, S.fg, 1], [1, S.fg, 0]]) : G0.stops.map(s => [...s]); let sel = 0;
  const bar = canvas(460, 30), barWrap = h('div', { style: 'position:relative;width:460px;height:52px;margin:6px 0' }), name = h('input', { type: 'text', value: G0.dyn ? 'Degradem' : G0.name + (G0.user ? '' : ' (kopya)'), style: 'width:220px' });
  const col = h('input', { type: 'color' }), op = h('input', { type: 'range', min: 0, max: 100 }), pos = h('input', { type: 'number', min: 0, max: 100, style: 'width:60px' });
  const draw = () => { stops.sort((a, b) => a[0] - b[0]); const g = bar.getContext('2d'); for (let x = 0; x < 460; x += 10) for (let y = 0; y < 30; y += 10) { g.fillStyle = (x + y) / 10 % 2 ? '#ccc' : '#fff'; g.fillRect(x, y, 10, 10); } const gr = g.createLinearGradient(0, 0, 460, 0); for (const [p, c, a] of stops) gr.addColorStop(p, rgba(c, a)); g.fillStyle = gr; g.fillRect(0, 0, 460, 30);
    barWrap.querySelectorAll('.gstop').forEach(e => e.remove()); stops.forEach((s, i) => { const m = h('div', { class: 'gstop', style: `position:absolute;top:32px;left:${s[0] * 460 - 7}px;width:14px;height:16px;background:${s[1]};border:2px solid ${i === sel ? '#2d8ceb' : '#fff'};border-radius:3px;cursor:ew-resize;box-shadow:0 0 0 1px #000` });
      /* draw() rebuilds the markers, so the drag lives on barWrap (a pointer capture on the removed marker failed and nothing moved) */
      m.onpointerdown = (e) => { e.preventDefault(); sel = i; dragStop = s; barWrap.setPointerCapture(e.pointerId); draw(); }; barWrap.append(m); });
    const s = stops[sel]; if (s) { col.value = s[1]; op.value = Math.round(s[2] * 100); pos.value = Math.round(s[0] * 100); } };
  let dragStop = null; barWrap.onpointermove = (ev) => { if (!dragStop) return; const r = barWrap.getBoundingClientRect(); dragStop[0] = Math.max(0, Math.min(1, (ev.clientX - r.left) / 460)); draw(); sel = stops.indexOf(dragStop); draw(); };
  barWrap.onpointerup = barWrap.onpointercancel = () => { dragStop = null; };
  bar.onclick = (e) => { const r = bar.getBoundingClientRect(), p = (e.clientX - r.left) / 460; const g = bar.getContext('2d'); const d = g.getImageData(Math.round(p * 459), 15, 1, 1).data; stops.push([p, rgb2hex(d[0], d[1], d[2]), 1]); sel = stops.length - 1; draw(); };
  col.oninput = () => { stops[sel][1] = col.value; draw(); }; op.oninput = () => { stops[sel][2] = op.value / 100; draw(); }; pos.onchange = () => { stops[sel][0] = Math.max(0, Math.min(1, pos.value / 100)); const cur = stops[sel]; draw(); sel = stops.indexOf(cur); };
  barWrap.append(bar); const del = h('button', { class: 'btn small', onclick: () => { if (stops.length > 2) { stops.splice(sel, 1); sel = 0; draw(); } } }, 'Durağı sil');
  const body = h('div', {}, h('div', { class: 'hint' }, 'Çubuğa tıkla: durak ekle · durağı sürükle: yerini değiştir · durak seçiliyken rengini / opaklığını ayarla'), barWrap,
    h('div', { class: 'row two' }, h('label', {}, 'Renk / opaklık / konum %'), h('span', { style: 'display:flex;gap:8px;align-items:center' }, col, op, pos, del)), h('div', { class: 'row two' }, h('label', {}, 'Ad'), name));
  draw(); const v = await dialog({ title: 'Degrade Düzenleyici', width: 560, body, ok: 'Kaydet ve kullan' }); if (!v) return;
  /* your own gradient is changed in place; a built-in or dynamic one is saved as a new gradient of yours */
  if (G0.user) { G0.name = name.value || G0.name; G0.stops = stops.map(s => [...s]); } else { const id = 'u' + Date.now(); S.gradients.push({ id, name: name.value || 'Degradem', stops: stops.map(s => [...s]), user: true }); o.colors = id; } saveSettings(); buildOptions(S); toast('Degrade kaydedildi.'); }
// ---------- vector path commands ----------
async function pathCmd(c) { const d = S.doc, f = d.face, P = f.path; if (c !== 'pathDelete' && (!P || P.pts.length < 2)) { toast('Önce Kalem (P) ile bir yol çiz.'); return; } const L = d.layer;
  if (c === 'pathDelete') { f.path = null; S.view.redrawOver(); return; }
  if (c === 'pathToSel') { S.applySel(maskFromPath(d.W, d.H, g => tracePath(g, { ...P, closed: true })), 'new', 'Yoldan seçim'); return; }
  if (c === 'pathShape') { S.addLayer('Şekil (yol)', (N) => { const g = N.ctx; g.beginPath(); tracePath(g, { ...P, closed: true }); g.fillStyle = S.fg; g.fill(); }, { label: 'Yoldan şekil katmanı' }); return; }
  if (c === 'pathText') { const o = S.opts.text, poly = samplePath(P); const t = await textDialog({ str: 'KONTRA', font: o.font, size: textSize(), color: S.fg, bold: o.bold, italic: o.italic, spacing: 0, align: 'center', x: P.pts[0].x, y: P.pts[0].y, path: poly }); if (!t || !t.str.trim()) return;
    S.addLayer(t.str.slice(0, 24) + ' (yol)', (N) => { N.text = { ...t, path: poly }; renderText(N); }, { label: 'Yola metin' }); return; }
  /* like the other paint commands: inside the selection, into the mask while it is edited (dark hides, light shows), the transparency lock kept (fillThrough), never into a text layer */
  const mt = S.maskTarget(); if (!L || L.locked || (!mt && (!isPixel(L) || L.text))) { toast('Bir boya katmanı seç.'); return; }
  const shp = canvas(d.W, d.H, 'tmp'), g = shp.getContext('2d'); g.beginPath();
  if (c === 'pathFill') { tracePath(g, { ...P, closed: true }); g.fillStyle = '#fff'; g.fill(); } else { tracePath(g, P); g.lineWidth = S.opts.pen.width; g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = '#fff'; g.stroke(); }
  if (d.face.sel) { g.globalCompositeOperation = 'destination-in'; g.drawImage(d.face.sel, 0, 0); g.globalCompositeOperation = 'source-over'; }
  const T = mt || L, tok = beginPixels(T), [r, g0, b] = hex2rgb(S.fg);
  if (mt && r * 0.3 + g0 * 0.59 + b * 0.11 < 128) { const mg = mt.ctx; mg.save(); mg.globalCompositeOperation = 'destination-out'; mg.drawImage(shp, 0, 0); mg.restore(); mt.touch(); }
  else fillThrough(T, shp, { color: mt ? '#ffffff' : S.fg, W: d.W, H: d.H });
  release(shp); S.commit(endPixels(tok, c === 'pathFill' ? 'Yolu doldur' : 'Yol konturu')); }
// ---------- plain images (any size, no weapon) ----------
const maxSide = () => (PERF.mode === 'hafif' ? 4096 : 8192);   /* Hafif mode: smaller plain images too */
function createImageDoc({ name, W, H, bgColor = '#ffffff', image = null }) {
  const meta = { id: 'custom', custom: true, name: name || 'Adsız', W, H }; const doc = new Doc(meta, null); doc.blankTemplates(); doc.initImage(image ? null : bgColor);
  if (image) { const L = doc.faces.L.layers[0]; L.name = name; L.ownName = true; L.ctx.imageSmoothingQuality = 'high'; L.ctx.drawImage(image, 0, 0, W, H); L.touch(); }
  setDoc(doc); return doc;
}
async function newImageDialog() {
  const presets = [['custom', 'Özel ölçü'], ['1920x1080', 'Full HD — 1920 × 1080'], ['3840x2160', '4K — 3840 × 2160'], ['2560x1440', 'QHD — 2560 × 1440'], ['1080x1080', 'Kare — 1080 × 1080'], ['2048x2048', '2048 × 2048'], ['4096x4096', '4096 × 4096'], ['1080x1920', 'Dikey (telefon) — 1080 × 1920'], ['1280x720', 'Küçük kapak — 1280 × 720'], ['2480x3508', 'A4, 300 dpi — 2480 × 3508'], ['512x512', 'Simge — 512 × 512']];
  const v = await dialog({ title: 'Yeni boş resim', width: 520, fields: [
    { key: 'name', label: 'Ad', type: 'text', value: tr('Adsız') }, { key: 'preset', label: 'Hazır ölçü', type: 'select', value: '1920x1080', options: presets },
    { key: 'W', label: 'Genişlik (px)', type: 'number', value: 1920, min: 1, max: maxSide() }, { key: 'H', label: 'Yükseklik (px)', type: 'number', value: 1080, min: 1, max: maxSide() },
    { key: 'bg', label: 'Arka plan', type: 'select', value: 'white', options: [['white', 'Beyaz'], ['transparent', 'Saydam'], ['black', 'Siyah'], ['fg', 'Ön plan rengi'], ['bgc', 'Arka plan rengi']] },
    { type: 'info', label: `En fazla ${maxSide()} × ${maxSide()} px. Sonradan Görüntü → Görüntü boyutu / Tuval boyutu ile değiştirebilirsin.` }],
    onChange: (vv) => { if (vv.preset && vv.preset !== 'custom' && vv._last !== vv.preset) { const [w, hh] = vv.preset.split('x').map(Number); vv.W = w; vv.H = hh; vv._last = vv.preset; const rows = document.querySelectorAll('.modal .row'); rows[2].querySelector('input').value = w; rows[3].querySelector('input').value = hh; } } });
  if (!v) return; const W = clamp(Math.round(+v.W), 1, maxSide()), H = clamp(Math.round(+v.H), 1, maxSide());
  const bg = { white: '#ffffff', black: '#000000', transparent: null, fg: S.fg, bgc: S.bg }[v.bg];
  if (!(await askUnsaved('Yeni resim'))) return;
  createImageDoc({ name: v.name || 'Adsız', W, H, bgColor: bg }); toast(`${W} × ${H} px boş resim hazır.`);
}
async function openImageAsDoc(p) { try { const img = await imageFromBytes(await api.fs.read(p), mimeOf(p)); let W = img.width, H = img.height; const k = Math.min(1, maxSide() / Math.max(W, H)); if (k < 1) { W = Math.round(W * k); H = Math.round(H * k); toast(`Resim çok büyüktü, ${W} × ${H} px'e küçültüldü.`, 3500); }
  createImageDoc({ name: p.split(/[\\/]/).pop().replace(/\.[^.]+$/, ''), W, H, image: img }); } catch (e) { toast('Resim açılamadı: ' + e.message, 3500); } }
async function exportImage() {
  const d = S.doc; if (S.float) S.commitFloat('Taşı');
  const v = await dialog({ title: 'Resim Olarak Kaydet', fields: [{ key: 'fmt', label: 'Biçim', type: 'select', value: 'png', options: [['png', 'PNG (saydamlık korunur)'], ['jpeg', 'JPG (küçük dosya)'], ['webp', 'WebP']] }, { key: 'q', label: 'Kalite (JPG / WebP)', type: 'range', min: 40, max: 100, value: 92 },
    ...(d.meta.custom ? [] : [{ type: 'info', label: `Şu anki yüz (${d.side === 'L' ? 'sol' : 'sağ'}) kaydedilir.` }])] }); if (!v) return;
  const ext = v.fmt === 'jpeg' ? 'jpg' : v.fmt, base = d.meta.custom ? fileSafe(d.meta.name) : `${d.meta.id}_${d.side === 'L' ? 'SOL' : 'SAG'}`;
  const p = await api.dlg.save({ defaultPath: `${base}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }); if (!p) return;
  /* a Hafif weapon document is composed layer by layer at the template's full size (like Dışa Aktar), not enlarged afterwards */
  const c = fullSize(flattenFaceAlpha(d, d.side, d.meta.custom ? 1 : d.meta.W / d.W), d); let out = c; if (v.fmt === 'jpeg') { out = canvas(c.width, c.height, 'export'); const g = out.getContext('2d'); g.fillStyle = d.meta.custom ? '#ffffff' : '#5b606a'; g.fillRect(0, 0, c.width, c.height); g.drawImage(c, 0, 0); }
  /* toBlob gives null when encoding fails (out of memory): the promise must still settle, and a failed write is reported */
  try { const buf = await new Promise((res, rej) => out.toBlob(b => b ? b.arrayBuffer().then(res, rej) : rej(new Error('PNG oluşturulamadı.')), 'image/' + v.fmt, v.q / 100)); await api.fs.write(p, buf); }
  catch (e) { console.error(e); toast(`Kaydedilemedi: ${e.message}`, 6000); return; }
  toast('Kaydedildi: ' + p.split(/[\\/]/).pop());
}
// image size (resample every layer) / canvas size (grow or crop around an anchor); plain images only
async function resizeDoc(kind) {
  const d = S.doc; if (!d.meta.custom) { toast('Skin şablonlarının boyutu sabittir (silahın dokusuna göre). Boş resimlerde kullanılabilir.', 3500); return; } if (S.float) S.commitFloat('Taşı');
  // an image made in Normal mode may be larger than the Hafif limit: it is never shrunk just because the limit fell
  const ratio = d.W / d.H, mxW = Math.max(maxSide(), d.W), mxH = Math.max(maxSide(), d.H); const fields = [{ key: 'W', label: 'Genişlik (px)', type: 'number', value: d.W, min: 1, max: mxW }, { key: 'H', label: 'Yükseklik (px)', type: 'number', value: d.H, min: 1, max: mxH }];
  if (kind === 'image') fields.push({ key: 'keep', label: 'Oranı koru', type: 'check', value: true }); else fields.push({ key: 'anchor', label: 'Sabit nokta', type: 'select', value: 'c', options: [['c', 'Orta'], ['tl', 'Sol üst'], ['t', 'Üst orta'], ['tr', 'Sağ üst'], ['l', 'Sol orta'], ['r', 'Sağ orta'], ['bl', 'Sol alt'], ['b', 'Alt orta'], ['br', 'Sağ alt']] });
  let lastW = d.W, lastH = d.H;
  const v = await dialog({ title: kind === 'image' ? 'Görüntü boyutu' : 'Tuval boyutu', fields, onChange: (vv) => { if (kind !== 'image' || !vv.keep) return; const rows = document.querySelectorAll('.modal .row');
    if (+vv.W !== lastW) { vv.H = Math.max(1, Math.round(vv.W / ratio)); rows[1].querySelector('input').value = vv.H; } else if (+vv.H !== lastH) { vv.W = Math.max(1, Math.round(vv.H * ratio)); rows[0].querySelector('input').value = vv.W; } lastW = +vv.W; lastH = +vv.H; } });
  if (!v) return; const NW = clamp(Math.round(+v.W), 1, mxW), NH = clamp(Math.round(+v.H), 1, mxH); if (NW === d.W && NH === d.H) return;
  const a = v.anchor || 'c', ox = a.includes('l') ? 0 : a.includes('r') ? NW - d.W : Math.round((NW - d.W) / 2), oy = a.includes('t') ? 0 : a.includes('b') ? NH - d.H : Math.round((NH - d.H) / 2);
  const kx = NW / d.W, ky = NH / d.H; const before = { W: d.W, H: d.H, meta: d.meta, tpl: d.tpl, layers: [] }, after = { W: NW, H: NH, meta: { ...d.meta, W: NW, H: NH }, layers: [] };
  before.masks = []; after.masks = [];
  /* undo brings the selection back (at the old size); apply and redo clear it as before */
  /* (by reference: selections are immutable) */
  before.sel = { L: d.faces.L.sel || null, R: d.faces.R.sel || null };
  /* guides and pen paths follow the pixels */
  const mx = kind === 'image' ? (x) => x * kx : (x) => x + ox, my = kind === 'image' ? (y) => y * ky : (y) => y + oy, pt = (q) => q && [mx(q[0]), my(q[1])];
  before.guides = d.guides; after.guides = d.guides && { v: d.guides.v.map(x => Math.round(mx(x))).filter(x => x >= 0 && x <= NW), h: d.guides.h.map(y => Math.round(my(y))).filter(y => y >= 0 && y <= NH) };
  const pathAt = (P) => P && { ...P, pts: P.pts.map(q => ({ ...q, x: mx(q.x), y: my(q.y), hi: pt(q.hi), ho: pt(q.ho) })) }; before.path = {}; after.path = {}; for (const s of ['L', 'R']) { before.path[s] = d.faces[s].path; after.path[s] = pathAt(d.faces[s].path); }
  for (const s of ['L', 'R']) for (const L of d.faces[s].layers) { if (L.mask) { before.masks.push([L, L.mask]); const mc = canvas(NW, NH, 'mask'), mg = mc.getContext('2d'); mg.imageSmoothingQuality = 'high'; if (kind === 'image') mg.drawImage(L.mask, 0, 0, NW, NH); else { mg.fillStyle = '#fff'; mg.fillRect(0, 0, NW, NH); mg.clearRect(ox, oy, d.W, d.H); mg.drawImage(L.mask, ox, oy); } after.masks.push([L, mc]); }
    if (!isPixel(L)) continue; if (L.empty && !L.text) { before.layers.push([L, null, null, null]); after.layers.push([L, null, null, null]); continue; } before.layers.push([L, L.canvas, L.ctx, L.text]); const c = canvas(NW, NH, 'layer'), g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    if (kind === 'image') g.drawImage(L.canvas, 0, 0, NW, NH); else g.drawImage(L.canvas, ox, oy);
    const t = L.text ? (kind === 'image' ? { ...L.text, x: L.text.x * kx, y: L.text.y * ky, size: Math.max(1, Math.round(L.text.size * Math.sqrt(kx * ky))) } : { ...L.text, x: L.text.x + ox, y: L.text.y + oy }) : null; after.layers.push([L, c, g, t]); }
  const put = (st) => { d.W = st.W; d.H = st.H; d.meta = st.meta; d.guides = st.guides; for (const s of ['L', 'R']) { d.faces[s].path = st.path[s]; d.faces[s].w = st.W; d.faces[s].h = st.H; d.faces[s].sel = (st.sel && st.sel[s]) || null; d.faces[s].selRev++; } for (const [L, c, g, t] of st.layers) { L.canvas = c; L.ctx = g; L.text = t; L.touch(); } for (const [L, m] of st.masks || []) { L.mask = m; L.touch(); } for (const s of ['L', 'R']) for (const L of d.faces[s].layers) { L.w = st.W; L.h = st.H; }
    if (st.tpl) d.tpl = st.tpl; else { d.blankTemplates(); st.tpl = d.tpl; } showDocName(d); S.view.invalidate(); S.view.fit(); };
  put(after); S.commit({ label: kind === 'image' ? 'Görüntü boyutu' : 'Tuval boyutu', bytes: NW * NH * 4 * before.layers.length, undo() { put(before); }, redo() { put(after); } });
}
S.createImageDoc = createImageDoc;
S.newDoc = newDoc; S.reloadTemplates = async () => { GUNS = []; if (!S.doc) await showHome(); }; S.showHome = showHome; S.setDoc = setDoc; S.setSide = setSide; S.exportTo = (dir) => exportMaps(dir); S.saveTo = (p) => saveProject(false, p); S.openProject = openProject; S.toggle3d = toggle3d; S.p3 = () => P3; S.showHome = showHome;

// ---------- start ----------
(async () => {
  await loadSettings(); applyUi(); addEventListener('resize', applyUi);
  { const sx = h('div', { class: 'split-x', title: 'Sürükle: panel genişliği · çift tık: varsayılan' }); $('#editor').append(sx); splitter(sx, 'x', 'panelW');
    const sy = h('div', { class: 'split-y', title: 'Sürükle: panel yüksekliği · çift tık: varsayılan' }); $('#pBrushes').append(sy); splitter(sy, 'y', 'brushH'); }
  setupPanels(S, saveSettings);
  await initPerf(); document.body.dataset.theme = S.theme || 'medium'; S.view.themeChanged();
  S.brushes = [...defaultBrushes(), ...(SELFTEST ? [] : await loadUserBrushes())]; S.patterns = [...defaultPatterns(), ...(SELFTEST ? [] : await loadUserPatterns())]; /* tests never see the user's own brushes */ S.pattern = S.patterns[0];
  buildToolbar(S); buildOptions(S); buildColor(S); buildBrushPanel(S); buildHistory(S); setCursorForTool();
  { const sel = $('#homeLang'); for (const [c, n] of LANGS) sel.append(h('option', { value: c }, n)); sel.onchange = () => changeLang(sel.value); S.menuLabels = await setLang(SELFTEST ? 'tr' : (S.lang || 'en'), api.app.text); /* first start: English */ sel.value = currentLang(); }
  applyKeymap();
  /* started only after the recovery question: a file opened meanwhile waits for it instead of being dropped by its dialog */
  await showHome(); if (!SELFTEST) await offerRecovery().catch(e => api.log('recovery', e && e.message)); started = true;
  if (pendingOpen) { const p = pendingOpen; pendingOpen = null; if (await okToReplace()) await openProject(p); }
  if (SELFTEST) { try { const mod = await import(ST_MODE === '1' ? './selftest.js' : `./${ST_MODE.replace(/[^\w-]/g, '')}.js`); (mod.runSelfTest || mod.run)(S).catch(e => { api.log('SELFTEST ERROR', e && e.stack || e); api.test.done(1); }); } catch (e) { api.log('SELFTEST ERROR', e && e.stack || e); api.test.done(1); } }
})();
window.addEventListener('error', (e) => { api.log('ERROR', e.message, e.filename, e.lineno); });
window.addEventListener('unhandledrejection', (e) => { api.log('REJECT', e.reason && (e.reason.stack || e.reason.message || e.reason)); });
export { S };
