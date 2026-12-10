// Interface languages. The app is written in Turkish; other languages translate the live DOM:
// every text node and title / placeholder attribute is looked up in a dictionary (i18n/<lang>.json,
// Turkish source -> translation). Strings built from templates match patterns ("Katman {0}").
// Turkish costs nothing: the observer is only connected while another language is on.
export const LANGS = [['tr', 'Türkçe'], ['en', 'English'], ['ru', 'Русский'], ['de', 'Deutsch']];
let lang = 'tr', exact = new Map(), patterns = [], cache = new Map(), observer = null;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CANVAS', 'svg', 'path']);
const ATTRS = ['title', 'placeholder', 'aria-label'];
const esc = (s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');

export const currentLang = () => lang;

// translate one string; returns the input when there is nothing to translate
export function tr(s) {
  if (lang === 'tr' || !s) return s;
  const hit = cache.get(s); if (hit !== undefined) return hit;
  const out = translate(s); if (cache.size > 4000) cache.clear(); cache.set(s, out); return out;
}
function translate(s) {
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0], core = s.trim();
  if (!core || !/[A-Za-zçğıöşüÇĞİÖŞÜ]/.test(core.replace(/\b[xyXY]\b/g, ''))) return s;
  let r = exact.get(core);
  if (r === undefined) for (const p of patterns) { const m = p.re.exec(core); if (m) { r = p.out.replace(/\{(\d+)\}/g, (_, i) => { const v = m[p.idx.indexOf(+i) + 1]; return exact.get(v) ?? v; }); break; } }
  if (r === undefined) r = bySegments(core);
  if (r === undefined) { const m = /^(.*\S)\s+(\d+)$/.exec(core); if (m && exact.has(m[1])) r = exact.get(m[1]) + ' ' + m[2]; }   // 'Fırçam ' + n, 'Katman ' + n
  return r === undefined ? s : lead + r + trail;
}
// fallback for strings glued from pieces ("Fırça (B) · sağ tık: grup")
function bySegments(core) {
  const parts = core.split(/(\s*[()·:—|/]\s*|\s+[–-]\s+)/); if (parts.length < 2) return undefined;
  let any = false; const out = parts.slice();
  for (let i = 0; i < out.length; i += 2) { const t = out[i].trim(); if (!t) continue; let v = exact.get(t);
    if (v !== undefined) { any = true; out[i] = out[i].replace(t, v); continue; }
    const sep = (out[i + 1] || '').trim(); if (sep && (v = exact.get(t + sep)) !== undefined) { any = true; const m = v.match(/^(.*?)(\s*\S)$/); out[i] = out[i].replace(t, m ? m[1] : v); out[i + 1] = out[i + 1].replace(sep, m ? m[2].trim() : ''); } }   // 'Kaydedildi: ' + name
  return any ? out.join('') : undefined;
}

function compile(dict) {
  exact = new Map(); patterns = []; cache = new Map();
  for (const [k, v] of Object.entries(dict || {})) {
    if (!/\{\d+\}/.test(k)) { exact.set(k, v); continue; }
    const idx = []; const re = '^' + k.split(/(\{\d+\})/).map(seg => { const m = /^\{(\d+)\}$/.exec(seg); if (m) { idx.push(+m[1]); return '(.+?)'; } return esc(seg); }).join('') + '$';
    patterns.push({ re: new RegExp(re), idx, out: v, lit: k.replace(/\{\d+\}/g, '').length });
  }
  patterns.sort((a, b) => b.lit - a.lit);  // most specific first
}

// ---- DOM ----
const skip = (el) => { for (let e = el; e; e = e.parentElement) { if (SKIP_TAGS.has(e.tagName) || (e.dataset && 'noi18n' in e.dataset) || e.isContentEditable) return true; } return false; };
function doText(n) {
  if (n.__trOut !== undefined && n.nodeValue === n.__trOut) return;   // our own write
  const src = n.nodeValue; if (!src || !src.trim()) return;
  if (n.parentElement && skip(n.parentElement)) return;
  const out = tr(src); n.__trSrc = src; n.__trOut = out; if (out !== src) n.nodeValue = out;
}
function doAttrs(el) {
  if (!el.getAttribute || skip(el)) return;
  for (const a of ATTRS) { const v = el.getAttribute(a); if (!v) continue; const key = '__tr_' + a;
    if (el[key] && el[key].out === v) continue; const out = tr(v); el[key] = { src: v, out }; if (out !== v) el.setAttribute(a, out); }
}
function walk(root) {
  if (root.nodeType === 3) { doText(root); return; }
  if (root.nodeType !== 1 || skip(root)) return;
  doAttrs(root);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: (n) => n.nodeType === 1 && (SKIP_TAGS.has(n.tagName) || 'noi18n' in (n.dataset || {})) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  for (let n = it.nextNode(); n; n = it.nextNode()) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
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
      else for (const n of m.addedNodes) walk(n);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
function disconnect() { if (observer) { observer.disconnect(); observer = null; } }

// load and apply a language; dict loader is passed in (reads app files through the main process)
export async function setLang(code, load) {
  if (!LANGS.some(l => l[0] === code)) code = 'tr';
  disconnect(); restore(document.body);
  let dict = {};
  if (code !== 'tr') { try { dict = JSON.parse(await load(`renderer/i18n/${code}.json`)); } catch (e) { console.warn('i18n', code, e); code = 'tr'; } }
  lang = code; compile(dict); document.documentElement.lang = code;
  if (code !== 'tr') { walk(document.body); connect(); }
  return dict;
}
