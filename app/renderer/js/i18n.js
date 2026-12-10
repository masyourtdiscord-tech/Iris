// Interface languages. The app is written in Turkish; other languages translate the live DOM:
// every text node and title / placeholder attribute is looked up in a dictionary (i18n/<lang>.json,
// Turkish source -> translation). Strings built from templates match patterns ("Katman {0}").
// Turkish costs nothing: the observer is only connected while another language is on.
export const LANGS = [['tr', 'Türkçe'], ['en', 'English'], ['ru', 'Русский'], ['de', 'Deutsch']];
let lang = 'tr', exact = new Map(), patterns = [], cache = new Map(), observer = null;
/* gen: bumped on every language switch, so a node translated under an older language (for example detached while switching) is redone from its Turkish source. seq / curDict: the newest setLang call wins. */
let gen = 0, seq = 0, curDict = {};
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CANVAS', 'svg', 'path']);
const ATTRS = ['title', 'placeholder', 'aria-label'];
const esc = (s) => s.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
const WORD = /[A-Za-zçğıöşüÇĞİÖŞÜ]/, XY = /\b[xyXY]\b/g;

export const currentLang = () => lang;

// translate one string; returns the input when there is nothing to translate
// strings without words (status bar coordinates, zoom %) are answered without touching the cache, so they never push real UI strings out of it
export function tr(s) {
  if (lang === 'tr' || !s) return s;
  const hit = cache.get(s); if (hit !== undefined) return hit;
  if (!WORD.test(s.replace(XY, ''))) return s;
  const out = translate(s); if (cache.size > 4000) cache.clear(); cache.set(s, out); return out;
}
function translate(s) {
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0], core = s.trim();
  if (!core) return s;
  let r = exact.get(core);
  if (r === undefined) for (const p of patterns) { if (!fits(core, p)) continue; const m = p.re.exec(core); if (m) { r = p.out.replace(/\{(\d+)\}/g, (_, i) => { const v = m[p.idx.indexOf(+i) + 1]; return exact.get(v) ?? v; }); break; } }
  if (r === undefined) r = bySegments(core);
  if (r === undefined) { const m = /^(.*\S)\s+(\d+)$/.exec(core); if (m && exact.has(m[1])) r = exact.get(m[1]) + ' ' + m[2]; }   // 'Fırçam ' + n, 'Katman ' + n
  return r === undefined ? s : lead + r + trail;
}
// cheap prefilter: a pattern can only match a string that starts / ends with its literal ends (or holds its longest literal piece); skips the regex and its backtracking on long strings
function fits(s, p) { return (!p.pre || s.startsWith(p.pre)) && (!p.suf || s.endsWith(p.suf)) && (!p.mid || s.includes(p.mid)); }
// fallback for strings glued from pieces ("Fırça (B) · sağ tık: grup")
function bySegments(core) {
  const parts = core.split(/(\s*[()·:—|/]\s*|\s+[–-]\s+)/); if (parts.length < 2) return undefined;
  let any = false; const out = parts.slice();
  for (let i = 0; i < out.length; i += 2) { const t = out[i].trim(); if (!t) continue; let v = exact.get(t);
    if (v !== undefined) { any = true; const w = v; out[i] = out[i].replace(t, () => w); continue; }
    const sep = (out[i + 1] || '').trim(); if (sep && (v = exact.get(t + sep)) !== undefined) { any = true; const m = v.match(/^(.*?)(\s*\S)$/), w = m ? m[1] : v; out[i] = out[i].replace(t, () => w); out[i + 1] = out[i + 1].replace(sep, m ? m[2].trim() : ''); } }   // 'Kaydedildi: ' + name
  return any ? out.join('') : undefined;
}

function compile(dict) {
  exact = new Map(); patterns = []; cache = new Map();
  for (const [k, v] of Object.entries(dict || {})) {
    if (!/\{\d+\}/.test(k)) { exact.set(k, v); continue; }
    const idx = [], segs = k.split(/(\{\d+\})/); const re = '^' + segs.map(seg => { const m = /^\{(\d+)\}$/.exec(seg); if (m) { idx.push(+m[1]); return '(.+?)'; } return esc(seg); }).join('') + '$';
    const lits = segs.filter((s, i) => i % 2 === 0 && s), pre = segs[0] || '', suf = segs[segs.length - 1] || '', mid = pre || suf ? '' : lits.reduce((a, s) => s.length > a.length ? s : a, '');
    patterns.push({ re: new RegExp(re), idx, pre, suf, mid, out: v, lit: k.replace(/\{\d+\}/g, '').length });
  }
  patterns.sort((a, b) => b.lit - a.lit);  // most specific first
}

// ---- DOM ----
// contenteditable is read as an attribute: el.isContentEditable makes the browser recompute styles on every call (the app has no editable elements, so the result is the same)
const skipEl = (e) => SKIP_TAGS.has(e.tagName) || (e.dataset && 'noi18n' in e.dataset) || (e.hasAttribute && e.hasAttribute('contenteditable'));
const skip = (el) => { for (let e = el; e; e = e.parentElement) { if (skipEl(e)) return true; } return false; };
// ok = the caller already checked the ancestors (tree walk), so the per-node ancestor climb is skipped
function doText(n, ok) {
  let src = n.nodeValue;
  /* our own write: nothing to do, unless it was written under an older language; then start again from the Turkish source */
  if (n.__trOut !== undefined && src === n.__trOut) { if (n.__trGen === gen) return; src = n.__trSrc; }
  if (!src || !src.trim()) return;
  if (!ok && n.parentElement && skip(n.parentElement)) return;
  const out = tr(src); n.__trSrc = src; n.__trOut = out; n.__trGen = gen; if (out !== n.nodeValue) n.nodeValue = out;
}
function doAttrs(el, ok) {
  if (!el.getAttribute || (!ok && skip(el))) return;
  for (const a of ATTRS) { const cur = el.getAttribute(a); if (!cur) continue; const key = '__tr_' + a, r = el[key]; let v = cur;
    if (r && r.out === cur) { if (r.gen === gen) continue; v = r.src; } const out = tr(v); el[key] = { src: v, out, gen }; if (out !== cur) el.setAttribute(a, out); }
}
function walk(root) {
  if (root.nodeType === 3) { doText(root); return; }
  if (root.nodeType !== 1 || skip(root)) return;
  doAttrs(root, true);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: (n) => n.nodeType === 1 && skipEl(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  for (let n = it.nextNode(); n; n = it.nextNode()) { if (n.nodeType === 3) doText(n, true); else doAttrs(n, true); }
}
// put the Turkish source back everywhere (switching back to Turkish or to another language)
function restore(root) {
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = it.nextNode(); n; n = it.nextNode()) {
    if (n.nodeType === 3) { if (n.__trSrc !== undefined && n.nodeValue === n.__trOut) n.nodeValue = n.__trSrc; n.__trSrc = n.__trOut = undefined; }
    else for (const a of ATTRS) { const r = n['__tr_' + a]; if (r) { if (n.getAttribute(a) === r.out) n.setAttribute(a, r.src); n['__tr_' + a] = undefined; } }
  }
}
function connect() {
  if (observer) return;
  observer = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doAttrs(m.target);
      else for (const n of m.addedNodes) { if (n.isConnected) walk(n); }
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
function disconnect() { if (observer) { observer.disconnect(); observer = null; } }

// load and apply a language; dict loader is passed in (reads app files through the main process)
// the dictionary is loaded first while the old language stays fully active (observer on, tr() consistent); the switch itself is synchronous, and when calls overlap only the newest one applies
export async function setLang(code, load) {
  if (!LANGS.some(l => l[0] === code)) code = 'tr';
  const my = ++seq;
  let dict = {};
  if (code !== 'tr') { try { dict = JSON.parse(await load(`renderer/i18n/${code}.json`)) || {}; } catch (e) { console.warn('i18n', code, e); code = 'tr'; dict = {}; } }
  if (my !== seq) return curDict;
  disconnect(); restore(document.body); gen++;
  lang = code; curDict = dict; compile(dict); document.documentElement.lang = code;
  if (code !== 'tr') { walk(document.body); connect(); }
  return dict;
}
