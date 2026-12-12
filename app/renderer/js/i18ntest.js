// Language check (--selftest=i18ntest): switches the interface to English, then opens the home screen, a weapon document, every
// tool's options, every side-panel tab, the layer context menu, every menu command (with its dialogs; native file dialogs are not
// shown in this mode, main.js logs their texts) and every pane of the layer style window, and reports text that is still Turkish:
//   [i18n] FOUND <where> :: <text>        and at the end        [i18n] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[i18n]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  /* letters only Turkish has (ö and ü are German too); the word list catches Turkish written without them */
  const TR_CHARS = /[çğışÇĞİŞ]/;
  const TR_WORDS = /\b(ve|ile|için|bir|seç|yeni|katman|kaydet|aç|sil|tamam|iptal|kapalı|açık|yok|desen|fırça|renk|boyut|opaklık|parça|yüz|sol|sağ|silah|bıçak|kopya|aynalı|kesilen|ayarlama|görüntü|seçim|grup|dolgu|gölge|ışıma)\b/i;   /* not "maske" / "kontur": German uses the same words */
  const found = new Map(), seen = new Set(); let where = 'start';
  const isTr = (s) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > 1 && (TR_CHARS.test(t) || TR_WORDS.test(t)); };
  const note = (s, kind) => { const t = s.replace(/\s+/g, ' ').trim(); const key = t + '|' + kind; if (seen.has(key)) return; seen.add(key); if (!found.has(where)) found.set(where, []); found.get(where).push(kind + ': ' + t); log('FOUND', where, '::', kind + ':', t); };
  const skip = (el) => { for (let e = el; e; e = e.parentElement) { if (e.dataset && 'noi18n' in e.dataset) return true; if (e.tagName === 'SCRIPT' || e.tagName === 'STYLE') return true; } return false; };
  const visible = (el) => { if (!el) return false; if (el.closest && el.closest('[hidden]')) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
  const scan = (root = document.body) => { if (!root) return;
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = it.nextNode(); n; n = it.nextNode()) {
      if (n.nodeType === 3) { const p = n.parentElement; if (!p || skip(p) || !visible(p)) continue; if (isTr(n.nodeValue)) note(n.nodeValue, 'text'); }
      else { if (skip(n) || !visible(n)) continue; for (const a of ['title', 'placeholder', 'aria-label']) { const v = n.getAttribute(a); if (v && isTr(v)) note(v, a); } } } };
  const toastText = () => { const t = document.getElementById('toast'); if (t && t.classList.contains('show') && isTr(t.textContent)) note(t.textContent, 'toast'); };
  const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const modalRoot = () => document.getElementById('modalRoot');
  const closeAll = async () => { for (let i = 0; i < 6 && (modalRoot().children.length || document.getElementById('ctxMenu')); i++) { esc(); const m = document.getElementById('ctxMenu'); if (m) m.remove(); await wait(120); }
    /* a modal that ignores Escape (a busy layer): remove it */
    for (const c of [...modalRoot().children]) { const btn = [...c.querySelectorAll('.mf button')].find(b => !b.classList.contains('accent')); if (btn) btn.click(); else c.remove(); } await wait(80); };
  const ensureDoc = async () => { if (!S.doc) { await S.newDoc('knife_karambit'); await wait(300); } };
  const timeout = (p, ms) => Promise.race([Promise.resolve(p).catch(e => log('cmd error', where, e && e.message)), wait(ms)]);
  try {
    /* the test language (--testlang=de, default English), the way the user switches it (home screen selector) */
    const LANG = new URLSearchParams(location.search).get('testlang') || 'en'; log('language', LANG); const sel = document.getElementById('homeLang'); sel.value = LANG; sel.dispatchEvent(new Event('change')); await wait(800);
    where = 'home'; scan(); toastText();
    /* a knife document: its part names are among the generated layer names */
    where = 'document'; await S.newDoc('knife_karambit'); await wait(500); scan();
    where = 'splitParts'; { const p = S.cmd('splitParts'); await wait(500); scan(modalRoot()); const ok = modalRoot().querySelector('.mf .accent'); if (ok) ok.click(); await timeout(p, 8000); await wait(300); scan(); toastText(); await closeAll(); }
    /* a gun too: its part names differ from the knife's */
    where = 'splitParts gun'; { await S.newDoc('ak47'); await wait(400); const p = S.cmd('splitParts'); await wait(500); const ok = modalRoot().querySelector('.mf .accent'); if (ok) ok.click(); await timeout(p, 8000); await wait(300); scan(); toastText(); await closeAll(); }
    for (const id of Object.keys(S.tools)) { where = 'tool ' + id; try { S.setTool(id); await wait(120); scan(document.getElementById('optionsBar')); scan(document.getElementById('status')); } catch (e) { log('tool error', id, e.message); } }
    S.setTool('brush');
    for (const b of document.querySelectorAll('#pBrushes .ph button')) { where = 'panel ' + (b.dataset.t || b.textContent); b.click(); await wait(150); scan(document.getElementById('pBrushes')); }
    where = 'whole window'; scan();
    /* layer context menu */
    { const row = document.querySelector('#pLayers .lyr:not(.lyr-top):not(.lyr-bottom)'); if (row) { where = 'layer menu'; row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 300 })); await wait(200); scan(document.getElementById('ctxMenu')); await closeAll(); } }
    /* layer style: every pane */
    { where = 'layer style'; const p = S.cmd('layerStyle'); await wait(400); const m = modalRoot().firstElementChild;
      if (m) { scan(m); const items = [...m.querySelectorAll('div[style*="cursor:pointer"]')]; for (const it of items) { it.click(); await wait(80); scan(modalRoot()); } } await closeAll(); await timeout(p, 3000); }
    /* material */
    { where = 'material'; const p = S.materialDialog(); await wait(300); scan(modalRoot()); await closeAll(); await timeout(p, 3000); }
    /* every menu command; a selection first so the selection commands open their dialogs */
    const SKIP = new Set(['new', 'openGuns', 'checkUpdate', 'hafif', 'normal', 'auto', 'theme:dark', 'theme:light', 'theme:medium']);
    /* the commands of the application menu (app/main.js) */
    const cmds = ('adj:balance adj:bc adj:bw adj:hs adj:invert adj:levels adj:posterize adj:threshold adj:tint canvasSize copy cut defineBrush definePattern export exportRoblox exportSubstance exportWear exportSide fill flipH flipV ' +
      'flt:blur flt:edges flt:emboss flt:glitch flt:grime flt:motion flt:noise flt:pixelate flt:sharpen flt:wave flt:wear gridSize groupNew guideClear guideNew help imageSize importBrush importPattern keymap ' +
      'layerClip layerDup layerFlatten layerGroup layerMaterial layerMerge layerNew layerStyle layerUngroup layerUp layerDown layerViaCopy layerViaCut maskAdd maskApply maskDelete maskEdit maskFromSel maskInvert maskToggle ' +
      'mirrorSide open paste perfInfo place redo save saveAs selAll selFeather selGrow selGun selInvert selLayer selNone selShrink shortcuts splitParts strokeSel toggleSide transform transformDistort transformWarp undo ' +
      'view3d viewDim viewGrid viewGuides viewLines viewParts viewRotL viewRotR viewRotReset viewRulers viewShade viewSnap zoom100 zoomFit zoomIn zoomOut layerDel').split(' ');
    for (const c of cmds) { if (SKIP.has(c)) continue; await ensureDoc(); where = 'cmd ' + c;
      try { await S.cmd('selAll'); } catch (e) { /* no selection support here */ }
      const p = S.cmd(c); await wait(450); scan(modalRoot()); scan(document.getElementById('ctxMenu')); toastText();
      /* dialogs with tabs or panes: click their small buttons that do not close the dialog would be risky; the first view is scanned */
      await closeAll(); await timeout(p, 4000); await wait(100); toastText(); }
    where = 'after commands'; await ensureDoc(); scan();
    log('RESULT ' + JSON.stringify({ places: found.size, texts: [...found.values()].reduce((a, v) => a + v.length, 0), commands: cmds.length }));
  } catch (e) { log('ERROR', e && (e.stack || e.message)); }
  finally { api.test.done(0); }
}
