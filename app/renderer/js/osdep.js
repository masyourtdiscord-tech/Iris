// What differs between Windows and Linux in the interface (no page or canvas needed, so tools/check-paths.mjs can load it). On Windows every answer is the one it always was.
const HERE = (globalThis.window && window.api && window.api.platform) || 'win32';
/* a file path as a URL for <img>; a Linux path already starts with the slash */
export function fileUrl(p) { const s = p.replace(/\\/g, '/'), u = s.split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:'); return (/^\/[^/]/.test(s) ? 'file://' : 'file:///') + u; }
/* the same file gives the same key: slashes alike, and on Windows upper and lower case too (Linux keeps A.kskin and a.kskin apart) */
export const pathKey = (p, platform = HERE) => { const s = String(p).replace(/\//g, '\\'); return platform === 'win32' ? s.toLowerCase() : s; };
/* a CSS font family. Linux has none of the Windows fonts: families with the same widths or look that distributions ship come next, then the system's own choice */
const SANS = ['Noto Sans', 'DejaVu Sans', 'Liberation Sans'], ALT = {
  'Segoe UI': [...SANS, 'sans-serif'], 'Bahnschrift': ['Roboto Condensed', 'Noto Sans', 'DejaVu Sans Condensed', 'sans-serif'], 'Impact': ['Anton', 'Oswald', 'DejaVu Sans Condensed', 'sans-serif'], 'Arial Black': ['Noto Sans Black', 'DejaVu Sans', 'sans-serif'],
  'Arial': ['Liberation Sans', 'Arimo', 'sans-serif'], 'Georgia': ['Gelasio', 'DejaVu Serif', 'serif'], 'Times New Roman': ['Liberation Serif', 'Tinos', 'serif'], 'Consolas': ['Inconsolata', 'DejaVu Sans Mono', 'monospace'], 'Courier New': ['Liberation Mono', 'Cousine', 'monospace'],
  'Trebuchet MS': ['Fira Sans', 'Ubuntu', 'sans-serif'], 'Verdana': ['DejaVu Sans', 'sans-serif'], 'Tahoma': ['DejaVu Sans Condensed', 'sans-serif'], 'Comic Sans MS': ['Comic Neue', 'cursive'], 'Segoe Script': ['Z003', 'cursive'], 'Gabriola': ['Z003', 'cursive'], 'Stencil': ['DejaVu Serif', 'serif'] };
const GENERIC = new Set(['sans-serif', 'serif', 'monospace', 'cursive']);
export const fontFamily = (name, platform = HERE) => (platform === 'win32' ? `"${name}"` : [name, ...(ALT[name] || [...SANS, 'sans-serif'])].map(f => (GENERIC.has(f) ? f : `"${f}"`)).join(', '));
/* the canvas font of a text layer */
export const textFont = (t, platform = HERE) => `${t.italic ? 'italic ' : ''}${t.bold ? '700 ' : '400 '}${t.size}px ${fontFamily(t.font, platform)}`;
