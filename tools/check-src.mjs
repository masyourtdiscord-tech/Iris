// Source check, run before the self test (npm test): every app script must parse, and no line comment may be
// hiding code. The app's files use long one-line statements, so a `// note` dropped into the middle of a line
// silently comments out the rest of it (this happened three times). Suspicious comments fail the check.
//   node tools/check-src.mjs
import fs from 'node:fs'; import path from 'node:path'; import * as acorn from 'acorn';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const files = [...fs.readdirSync(path.join(ROOT, 'app/renderer/js')).filter(f => f.endsWith('.js')).map(f => 'app/renderer/js/' + f), 'app/main.js', 'app/preload.js',
  ...fs.readdirSync(path.join(ROOT, 'tools')).filter(f => f.endsWith('.mjs')).map(f => 'tools/' + f)];
// code-like text inside a comment: a statement end followed by more code, or the comment ending like a statement
const CODE = [/[;})\]]\s+(?:const|let|var|if|for|while|return|await|else|switch|try|function)\b/, /[;})]\s+[\w$.[\]'"]+\s*(?:=(?!=)|\(|\.\w+\()/, /;\s*\}?\s*$/, /\)\s*;/, /[^\s]\s*\}\s*$/];
let bad = 0;
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8'), comments = []; const isModule = f.endsWith('.mjs') || /^\s*(import|export)\b/m.test(src);
  try { acorn.parse(src, { ecmaVersion: 'latest', sourceType: isModule ? 'module' : 'script', allowHashBang: true, allowReturnOutsideFunction: !isModule, locations: true, onComment: (block, text, start, end, loc) => { if (!block) comments.push({ text, line: loc.line, col: loc.column }); } }); }
  catch (e) { console.error(`PARSE ERROR ${f}: ${e.message}`); bad++; continue; }
  const lines = src.split('\n');
  for (const c of comments) {
    const before = lines[c.line - 1].slice(0, c.col).trim(); if (!before) continue;            // a comment on its own line is always fine
    if (CODE.some(re => re.test(c.text))) { console.error(`SUSPICIOUS COMMENT ${f}:${c.line}  //${c.text.slice(0, 110)}`); bad++; }
  }
}
// template literals must not have lost their ${...} to a shell: "(` " or "${}" are the usual marks
for (const f of files.filter(f => f.startsWith('app/'))) { const src = fs.readFileSync(path.join(ROOT, f), 'utf8'); src.split('\n').forEach((l, i) => { if (/\$\{\s*\}/.test(l) || /toast\(` [a-zçğıöşü]/.test(l)) { console.error(`BROKEN TEMPLATE ${f}:${i + 1}`); bad++; } }); }
// a name used in an app module but declared nowhere in it: usually an import lost when code moved between files (it would fail only when that line runs)
const WEB = new Set(`window document location localStorage self alert screen devicePixelRatio innerWidth innerHeight requestAnimationFrame cancelAnimationFrame requestIdleCallback
  addEventListener removeEventListener dispatchEvent matchMedia getComputedStyle createImageBitmap Image ImageData ImageBitmap OffscreenCanvas Path2D DOMMatrix FontFace FileReader File MediaRecorder
  Node NodeFilter Element HTMLElement HTMLCanvasElement HTMLInputElement CanvasRenderingContext2D MutationObserver ResizeObserver KeyboardEvent PointerEvent MouseEvent DragEvent WheelEvent
  DataTransfer ClipboardItem DOMParser XMLSerializer CSS arguments undefined`.split(/\s+/));
for (const f of files.filter(f => f.startsWith('app/renderer/'))) {
  let tree; try { tree = acorn.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', locations: true }); } catch { continue; }   // reported above
  const known = new Set(), used = new Map();
  const names = (n) => { if (!n) return; if (n.type === 'Identifier') known.add(n.name); else if (n.type === 'ObjectPattern') n.properties.forEach(p => names(p.value || p.argument)); else if (n.type === 'ArrayPattern') n.elements.forEach(names); else if (n.type === 'AssignmentPattern') names(n.left); else if (n.type === 'RestElement') names(n.argument); };
  const walk = (n, up, key) => {
    if (/^Import.*Specifier$/.test(n.type)) { known.add(n.local.name); return; }
    if (n.type === 'VariableDeclarator' || /^Class/.test(n.type)) names(n.id); else if (/Function/.test(n.type)) { names(n.id); n.params.forEach(names); } else if (n.type === 'CatchClause') names(n.param);
    if (n.type === 'Identifier') { const label = (up.type === 'MemberExpression' && key === 'property' && !up.computed) || (key === 'key' && !up.computed && !up.shorthand) || /Label|Break|Continue|ExportSpec/.test(up.type); if (!label && !used.has(n.name)) used.set(n.name, n.loc.start.line); return; }
    for (const k in n) { const v = n[k]; for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c.type === 'string') walk(c, n, k); } };
  walk(tree, {}, ''); for (const [name, line] of used) if (!known.has(name) && !(name in globalThis) && !WEB.has(name)) { console.error(`UNKNOWN NAME ${f}:${line}  ${name}`); bad++; }
}
if (bad) { console.error(`check-src: ${bad} problem(s)`); process.exit(1); }
console.log(`check-src: ${files.length} files ok`);
