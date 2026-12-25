// File paths on both systems, for the main process. The interface joins its paths with a backslash (Windows); every path it hands over
// passes sysPath once, in main.js, so nothing else has to know the system. Checked by tools/check-paths.mjs.
const path = require('node:path');
/* Windows: unchanged. Elsewhere a backslash is an ordinary letter of a file name, so it becomes the separator (a file whose own name holds a backslash cannot be opened) */
const sysPath = (p, platform = process.platform) => (platform === 'win32' || typeof p !== 'string' ? p : p.replace(/\\/g, '/'));
/* the Linux save box returns the name as typed: the extension of the chosen file type is added when it has none of the allowed ones */
function withExt(p, filters, platform = process.platform) { if (platform !== 'linux' || !p) return p; const ext = ((filters && filters[0] && filters[0].extensions) || []).filter(e => e && e !== '*'); if (!ext.length) return p;
  const has = path.posix.extname(p).slice(1).toLowerCase(); return ext.some(e => e.toLowerCase() === has) ? p : p + '.' + ext[0]; }
module.exports = { sysPath, withExt };
