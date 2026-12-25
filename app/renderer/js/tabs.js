// Open projects. S always holds the project on screen (S.doc, S.hist, S.faceRev, S.view ...); a tab in the background keeps its own copies of those
// here, so nothing else in the app has to know that other projects exist. The bar itself is drawn by doctabs.js.
//   leaving a tab: a running stroke, a pending transform and the live mirror are finished first, then its state is put away
//   a background tab with unsaved work is backed up (its own autosave slot, app.js), then its pixels are packed: every canvas it owns becomes a PNG in
//   place (width = height = 0), so layers and history steps keep the same canvas objects and get their pixels back when the tab is opened again.
//   PERF.bgBytes: how much the tabs used last may keep unpacked for quick switching (0 in Hafif)
import { $, h, release, canvasToPngBlob, toast } from './util.js';
import { Layer, flattenFaceAlpha, packParts, unpackParts, releaseScratch } from './doc.js';
import { History } from './history.js';
import { PERF } from './perf.js';
import { pathKey } from './osdep.js';
import { tr, currentLang } from './i18n.js';
import { projectTabs, tabThumb } from './doctabs.js';

export const MAX_TABS = 20;
const SMALL = 4096;   /* canvases of fewer pixels are not worth packing */
const pause = (ms) => new Promise(r => setTimeout(r, ms));

/* every canvas that belongs to one document and its history: Map(canvas -> its PNG from the last save, when that is still the current state).
   A history step lists what it holds with cvs() (canvases or layers); one that forgets to would only stay in memory */
export function canvasesOf(d, hist) {
  const out = new Map();
  const one = (c, blob) => { if (c instanceof HTMLCanvasElement && c.width * c.height > SMALL && !(out.has(c) && !blob)) out.set(c, blob || null); };
  const add = (x) => { if (!x) return; if (Array.isArray(x)) { x.forEach(add); return; }
    if (x instanceof Layer) { const ok = x._pngRev === x.rev && x._pngW === x.cw; one(x._c, ok && x._pngBlob); one(x.mask, ok && x._maskBlob); } else one(x); };
  if (d) { for (const s of ['L', 'R']) { const f = d.faces[s], t = d.tpl[s], b = d.bakeMaps && d.bakeMaps[s]; add(f.layers); add(f.sel); if (t) add([t.id, t.lines, t.mask]); if (b) add(Object.values(b)); }
    if (d.mirrorLink && d.mirrorLink.map) add([...d.mirrorLink.map.values()]); }
  if (hist) for (const it of hist.items) if (it.cvs) add(it.cvs());
  return out; }

/* io (app.js): settle() ends what is in progress, stow() forgets the live state, home() the weapon picker, show(doc, st) puts a document back on screen,
   p3() the state of the 3D panel, blocked() a dialog or a drag, running() a command at work, floatPending(), askUnsaved(title), askClose(name),
   backup(t), clearBackup(t), menu */
export function setupTabs(S, io) {
  let seq = 0, tick = 0, moving = false, request = 0, tidyTimer = 0, thumbTimer = 0, shown = '', job = Promise.resolve(), homeShown = null;
  const make = (hist) => ({ id: 'p' + (++seq), doc: null, hist, st: null, pack: new Map(), packed: false, gen: 0, at: 0, thumb: null, slot: null, autoKey: '', autoAt: 0, autoP: null, clearP: null });
  let cur = make(S.hist); const tabs = [cur];
  const docOf = (t) => (t === cur ? S.doc : t.doc), tabOf = (d) => tabs.find(t => docOf(t) === d) || null;
  const homeTab = () => tabs.find(t => !docOf(t)) || null;
  const byPath = (p, but = null) => tabs.find(t => { const d = docOf(t); return t !== but && d && d.path && pathKey(d.path) === pathKey(p); }) || null;
  const nameOf = (d) => (!d ? tr('Yeni proje') : d.path ? d.path.split(/[\\/]/).pop().replace(/\.kskin$/i, '') : d.meta.custom ? (d.meta.name === 'Adsız' ? tr('Adsız') : d.meta.name) : tr('Adsız skin'));
  const dirtyOf = (t) => { const d = docOf(t); return !!d && (d.dirty || (t === cur && io.floatPending())); };
  /* the colours belong to the project (they are saved in its file): a background project is written with its own */
  const colors = (d) => { const t = d === S.doc ? null : tabOf(d); return t && t.st ? { fg: t.st.fg, bg: t.st.bg } : { fg: S.fg, bg: S.bg }; };
  /* the state an autosave would write */
  const keyOf = (t) => { const r = t === cur ? S.faceRev : t.st && t.st.faceRev; return r ? `${t.hist.pos}:${r.L}:${r.R}` : ''; };

  // ---------- the bar ----------
  const bar = projectTabs($('#projTabs'), { menu: io.menu, onAdd: () => S.cmd('new'), onPick: (id) => pick(byId(id)), onClose: (id) => close(byId(id)),
    onMove: (id, to) => { const t = byId(id); if (!t) return; tabs.splice(tabs.indexOf(t), 1); tabs.splice(to, 0, t); render(); } });
  const byId = (id) => tabs.find(t => t.id === id) || null;
  function render() {
    const list = tabs.map(t => { const d = docOf(t); return d ? { id: t.id, name: nameOf(d), dirty: !!d.dirty, meta: d.meta.custom ? `${d.W} × ${d.H} px` : d.meta.name, thumb: t.thumb } : { id: t.id, name: nameOf(null), home: true }; });
    const key = currentLang() + cur.id + JSON.stringify(list.map((x, i) => [x.id, x.name, x.dirty, x.meta, tabs[i].thumbN || 0])); if (key === shown) return; shown = key; bar.update(list, cur.id); }
  function thumbOf(t, d) { if (!d) return; try { const k = Math.min(1, 256 / d.W), c = flattenFaceAlpha(d, 'L', k), g = c.getContext('2d');
    if (!d.meta.custom && d.tpl.L && d.tpl.L.mask) { g.globalCompositeOperation = 'destination-in'; g.drawImage(d.tpl.L.mask, 0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; }
    t.thumb = tabThumb(c); t.thumbN = (t.thumbN || 0) + 1; release(c); } catch (e) { console.warn('tab picture', e); } }
  /* something about the open project changed (its name, the unsaved mark, its paint): the picture follows a moment later */
  function changed() { render(); if (tabs.length < 2 || !S.doc) return; clearTimeout(thumbTimer);
    thumbTimer = setTimeout(() => { if (tabs.length < 2 || !S.doc) return; if (S.live || S.float || io.blocked()) { changed(); return; } thumbOf(cur, S.doc); render(); }, cur.thumb ? 1500 : 100); }

  // ---------- packing ----------
  const bytesOf = (t) => { let n = 0; const d = docOf(t); for (const c of canvasesOf(d, t.hist).keys()) n += c.width * c.height * 4; if (d) for (const s of ['L', 'R']) { const p = d.tpl[s]; if (p && p.part) n += p.part.byteLength; } return n; };
  /* gen: a tab that was opened meanwhile (even if it was left again) ends the packing; a picture encoded before that is never used.
     d._io: a save that is still reading the layers */
  async function pack(t) {
    const d = t.doc, gen = t.gen, still = () => t !== cur && t.gen === gen && t.doc === d && !d._io; if (!d || !still()) return false;
    d.dropShade(); for (const s of ['L', 'R']) { const f = d.faces[s]; if (f.wearMask) { release(f.wearMask); f.wearMask = null; } f._wearKey = null; }
    for (const [c, have] of canvasesOf(d, t.hist)) { const w = c.width, hh = c.height; let blob = have;
      if (!blob) { try { blob = await canvasToPngBlob(c); } catch (e) { continue; } if (!still()) return false; }
      if (c.width !== w || c.height !== hh) continue; t.pack.set(c, { blob, w, h: hh }); release(c); }
    if (!still()) return false; packParts(d); t.packed = true; return true; }
  /* throws when a picture cannot be read back: what is still packed stays packed, nothing is lost */
  async function unpack(t) {
    t.gen++; t.packed = false; const list = [...t.pack]; let i = 0, bad = null;
    const work = async () => { while (i < list.length && !bad) { const [c, e] = list[i++]; let b = null;
      try { b = await createImageBitmap(e.blob); if (b.width !== e.w || b.height !== e.h) throw new Error('resim okunamadı'); c.width = e.w; c.height = e.h; if (c.width !== e.w || c.height !== e.h) throw new Error('bellek yetmedi');
        const g = c.getContext('2d'); g.save(); g.imageSmoothingEnabled = false; g.drawImage(b, 0, 0); g.restore(); t.pack.delete(c); }
      catch (err) { release(c); bad = err; } finally { if (b) b.close(); } } };
    await Promise.all([work(), work(), work(), work()]); if (bad) throw bad; if (t.doc) unpackParts(t.doc); }

  /* background work, one piece at a time: unsaved projects are backed up, then the ones used longest ago are packed until the rest fits the budget.
     A project whose backup failed (disk full) stays unpacked, so that the next try can still write it */
  const needsBackup = (t) => t !== cur && !!t.doc && t.doc.dirty && !t.packed && t.autoKey !== keyOf(t) && io.backupOn();
  async function sweep() {
    for (const t of tabs.filter(needsBackup)) if (needsBackup(t)) await io.backup(t);
    let sum = 0; for (const t of tabs.filter(x => x !== cur && x.doc).sort((a, b) => b.at - a.at)) { if (t === cur || !t.doc || t.packed) continue; sum += bytesOf(t); if (sum > PERF.bgBytes && !needsBackup(t)) await pack(t); } }
  const settle = () => { clearTimeout(tidyTimer); return job = job.then(sweep).catch(e => console.warn('tabs', e)); };
  function tidy(ms = 1200) { clearTimeout(tidyTimer); tidyTimer = setTimeout(settle, ms); }

  // ---------- switching ----------
  /* the one place where the project on screen is put away */
  function leave() {
    const t = cur, d = S.doc; io.settle(); const v = S.view;
    t.doc = d; t.at = ++tick; t.st = d ? { faceRev: S.faceRev, maskEdit: S.maskEdit, multi: S.multi, fg: S.fg, bg: S.bg, cloneSrc: S.cloneSrc, cloneOff: S.cloneOff, p3: io.p3(), fit: false, view: { scale: v.scale, ox: v.ox, oy: v.oy, rot: v.rot, cw: v.cw, ch: v.ch } } : null;
    if (d) thumbOf(t, d); io.stow(); v.dropCache(); v.dropSt(); releaseScratch(); }
  /* t.doc is emptied: from here on S.doc is the only one that counts (a document that is replaced or closed must not be held here) */
  function enter(t) {
    cur = t; t.gen++; S.hist = t.hist; const d = t.doc, st = t.st; t.doc = t.st = null; S.doc = d; S.maskEdit = !!(st && st.maskEdit); S.multi = st ? st.multi : null; S.faceRev = st ? st.faceRev : { L: 0, R: 0 };
    if (!d) { io.home(); render(); return; }
    S.fg = st.fg; S.bg = st.bg; S.cloneSrc = st.cloneSrc; S.cloneOff = st.cloneOff; S.hist.trim(); io.show(d, st); render(); }
  /* false when its pixels could not be brought back: the open project stays on screen */
  async function ready(t) { t.gen++; if (!t.pack.size && !t.packed) return true;
    const busy = h('div', { class: 'back' }); $('#modalRoot').append(busy);
    try { await unpack(t); return true; } catch (e) { console.error(e); toast(`Sekme açılamadı: ${tr((e && e.message) || '')}`, 6000); return false; } finally { busy.remove(); } }
  async function go(t) { if (t === cur) return true; if (!tabs.includes(t) || !(await ready(t)) || !tabs.includes(t)) return false; leave(); enter(t); tidy(); return true; }
  /* one switch, open or close at a time: one that is still going on and a command at work (a save, a bake) are waited for, a dialog or a drag refuses.
     Of several switches the last one counts; every close counts (each) */
  async function turn(fn, each = false) { const mine = each ? 0 : ++request; let told = false; const t0 = performance.now();
    for (;;) { if ((!each && mine !== request) || io.blocked()) return false; if (!moving && !io.running()) break; if (!told && performance.now() - t0 > 500) { told = true; toast('Süren işlem bitince sekme değişecek.', 3000); } await pause(40); }
    moving = true; try { return await fn(); } finally { moving = false; } }
  const pick = (t) => (t ? turn(() => go(t)) : Promise.resolve(false));
  const step = (n) => pick(tabs[(tabs.indexOf(cur) + n + tabs.length) % tabs.length]);
  /* a new empty tab at the end takes over; the caller fills it */
  function open() { leave(); cur = make(new History(io.histChanged)); tabs.push(cur); S.hist = cur.hist; S.doc = null; S.faceRev = { L: 0, R: 0 }; S.maskEdit = false; S.multi = null; S.cloneSrc = S.cloneOff = null; S.view.rot = 0; tidy(); }
  const room = () => { if (!S.doc || tabs.length < MAX_TABS) return true; toast(`En çok ${MAX_TABS} sekme açılabilir. Önce birini kapat.`, 4000); return false; };
  /* the weapon picker as a tab (one is enough) */
  const home = () => { const t = homeTab(); if (t === cur) { io.home(); return Promise.resolve(true); } if (t) return pick(t); if (!room()) return Promise.resolve(false); return turn(() => { open(); io.home(); render(); return true; }); };
  /* a file that was loading for a while: waits until nothing is in the way, then goes back to the empty tab it was opened from */
  async function place(from) { while (moving || io.blocked() || io.running()) await pause(60); if (!from || from === cur || !tabs.includes(from) || docOf(from)) return; moving = true; try { await go(from); } finally { moving = false; } }

  // ---------- closing ----------
  /* its canvases are given back at once (the garbage collector may take long); the clipboard has copies of its own */
  const drop = (t, d, canvases) => { t.gen++; if (!(d && d._io)) release(...canvases); t.thumb = null; if (t === cur) return; t.pack.clear(); t.hist.clear(); t.doc = t.st = null; };
  /* back: the project that was on screen before this one was brought up for its question. The backup goes before the tab: until the tab is gone nobody else can
     get its slot (t.closing: nothing is written into it any more) */
  async function remove(t, back) { const i = tabs.indexOf(t), next = t === cur && tabs.length > 1 ? (back && back !== t && tabs.includes(back) ? back : tabs[i + 1] || tabs[i - 1]) : null; if (next && !(await ready(next))) return false;
    t.closing = true; try { await io.clearBackup(t); const d = docOf(t), all = canvasesOf(d, t.hist).keys();
      if (t !== cur) { tabs.splice(i, 1); drop(t, d, [...all]); }
      else if (!next) { const l = [...all]; homeShown = io.home(); drop(t, d, l); }
      else { io.settle(); io.stow(); const l = [...all]; S.doc = null; tabs.splice(i, 1); enter(next); drop(t, d, l); } } finally { t.closing = false; }
    render(); tidy(); return true; }
  /* the weapon picker still fills its lists when the last project is gone: that is waited for outside the turn, so a tab opened meanwhile can be used at once */
  const close = async (t = cur) => { const ok = await closeOne(t), p = homeShown; homeShown = null; if (p) await p; return ok; };
  const closeOne = (t) => (!t || (tabs.length === 1 && !S.doc) ? Promise.resolve(false) : turn(async () => { if (!tabs.includes(t) || (tabs.length === 1 && !S.doc)) return false; const back = cur; if (dirtyOf(t) && (!(await go(t)) || !(await io.askUnsaved('Sekmeyi kapat')))) return false; return remove(t, back); }, true));
  /* before the window closes: every unsaved project is shown and asked about, the open one first; false = stay */
  async function askAll() { if (moving) { toast('Önce açık pencereyi kapat.', 4000); return false; } const list = tabs.filter(dirtyOf).sort((a, b) => (b === cur) - (a === cur)); if (!list.length) return true;
    if (list.some(t => t !== cur) && io.blocked()) { toast('Önce açık pencereyi kapat.', 4000); return false; }
    request++; moving = true; try { for (const t of list) { if (!(await go(t)) || !(await io.askClose(nameOf(S.doc), list.length))) return false; } return true; } finally { moving = false; } }

  return { list: () => [...tabs], cur: () => cur, docOf, tabOf, byPath, colors, keyOf, changed, render, pick, step, open, room, home, place, close, askAll, dirtyOf, nameOf, tidy, settle, needsBackup, bytesOf, pack, busy: () => moving };
}
