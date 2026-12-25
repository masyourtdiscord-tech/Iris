// Performance mode. "Hafif" (light) mode is for weak PCs (little RAM, integrated or software GPU): weapon documents
// work at half resolution (exports are scaled back up), undo history and view caches get a smaller budget, and the
// 3D preview uses smaller textures. Custom image documents keep the size the user asked for.
// aa3d: antialiasing (MSAA) in the 3D preview; it costs a lot on integrated and software (SwiftShader) renderers.
// bgBytes: how much the open projects in background tabs may keep unpacked for quick switching (tabs.js).
// tmpBytes: byte budget of the compose scratch canvases (doc.js tmp()); idleMs: idle time after which scratch canvases are given back.
export const PERF = { mode: 'normal', res: 1, histSteps: 60, histBytes: 900 * 1024 * 1024, max3d: 2048, lightCache: false, dpr3d: 2, aa3d: true, tmpBytes: 192 * 1048576, idleMs: 30000, bgBytes: 256 * 1048576 };
const MODES = {
  normal: { res: 1, histSteps: 60, histBytes: 900 * 1024 * 1024, max3d: 2048, lightCache: false, dpr3d: 2, aa3d: true, tmpBytes: 192 * 1048576, idleMs: 30000, bgBytes: 256 * 1048576 },
  hafif: { res: 0.5, histSteps: 25, histBytes: 200 * 1024 * 1024, max3d: 1024, lightCache: true, dpr3d: 1, aa3d: false, tmpBytes: 48 * 1048576, idleMs: 5000, bgBytes: 0 },
};
export function applyMode(mode) { const ok = Object.prototype.hasOwnProperty.call(MODES, mode); Object.assign(PERF, ok ? MODES[mode] : MODES.normal, { mode: ok ? mode : 'normal' }); return PERF; }
// undo memory budget that follows the machine's RAM: 3% of it in Hafif, 6% in Normal, at least 96 MB, never above the
// mode's cap. Call it after applyMode; with no (or an invalid) totalmem the mode's cap stays. Returns the budget in bytes.
export function setHistBudget(totalmem) {
  const cap = (MODES[PERF.mode] || MODES.normal).histBytes, mem = Number(totalmem);
  PERF.histBytes = mem > 0 && Number.isFinite(mem) ? Math.min(cap, Math.max(96 * 1024 * 1024, Math.round(mem * (PERF.mode === 'hafif' ? 0.03 : 0.06)))) : cap;
  return PERF.histBytes; }

// What kind of GPU a WebGL renderer string names. Software: no real GPU (SwiftShader, llvmpipe, Microsoft Basic Render Driver).
// Integrated: Intel HD / UHD / Iris / Xe / Arc graphics inside the CPU (Meteor Lake "Arc(TM) Graphics", Lunar Lake "Arc(TM) 140V"),
// but not the discrete Arc cards (A380, A770, B580, Pro A60); AMD APU graphics ("Radeon(TM) Graphics", "Vega 8 Graphics",
// "Radeon 780M", "Radeon R5 Graphics"), but not discrete cards (RX 6600, Radeon Pro, FirePro); ARM laptop GPUs (Adreno, Mali).
export function gpuKind(renderer) {
  const r = String(renderer || ''), software = /SwiftShader|llvmpipe|softpipe|Basic Render|Basic Display|Software/i.test(r);
  let integrated = false;
  if (software) integrated = false;
  else if (/Intel/i.test(r)) integrated = !/Arc(?:\(TM\))?\s+(?:Pro\s+)?[AB]\d{2,3}/i.test(r);
  else if (/AMD|Radeon|ATI\b/i.test(r)) integrated = /Vega\s*\d{1,2}\s+Graphics/i.test(r) || (!/\bRX\b|Radeon(?:\(TM\))?\s+Pro\b|FirePro|\bW\d{4}\b/i.test(r) && /Radeon(?:\(TM\))?\s+(?:Graphics|\d{3,4}[MS]\b|R[2-7]\s+Graphics)/i.test(r));
  else integrated = /Adreno|Mali-|Mali\b|PowerVR/i.test(r);
  return { software, integrated };
}
// What the machine looks like: total RAM from the main process, GPU from WebGL. The test context is always released.
export function gpuInfo() {
  let gl = null;
  try { const c = document.createElement('canvas'); c.width = c.height = 1; gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return { renderer: 'none', maxTex: 0, software: true, integrated: false };
    // the unmasked name needs WEBGL_debug_renderer_info; without it (or when it is empty) RENDERER is the best there is
    const ext = gl.getExtension('WEBGL_debug_renderer_info'); let renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    if (!renderer) renderer = gl.getParameter(gl.RENDERER); renderer = String(renderer || 'unknown');
    const maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
    return { renderer, maxTex, ...gpuKind(renderer) };
  } catch (e) { return { renderer: 'error', maxTex: 0, software: true, integrated: false }; }
  finally { try { const lc = gl && gl.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext(); } catch (e) { /* already lost */ } }
}
// splits "a, b (c, d), e" at the commas outside brackets
const splitTop = (s) => { const out = []; let d = 0, from = 0; for (let i = 0; i < s.length; i++) { const ch = s[i]; if (ch === '(') d++; else if (ch === ')') d = Math.max(0, d - 1); else if (ch === ',' && !d) { out.push(s.slice(from, i)); from = i + 1; } } out.push(s.slice(from)); return out; };
// short GPU name for people: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x000028E1) Direct3D11 vs_5_0 ps_5_0, D3D11)" -> "NVIDIA GeForce RTX 4050 Laptop GPU";
// also the Vulkan form "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)" -> "SwiftShader Device (Subzero)"
// and the OpenGL form "ANGLE (NVIDIA Corporation, NVIDIA GeForce GTX 1060 6GB/PCIe/SSE2, OpenGL 4.5.0 ...)" -> "NVIDIA GeForce GTX 1060 6GB"
export function gpuName(gpu) {
  let r = String(gpu && gpu.renderer || '').trim(); const m = /^ANGLE \((.*)\)$/.exec(r);
  if (m) { const parts = splitTop(m[1]); r = (parts.length > 1 ? parts[1] : parts[0]).trim(); const v = /^Vulkan [\d.]+ \((.*)\)$/.exec(r); if (v) r = v[1].trim(); }
  r = r.replace(/\s*\(0x[0-9A-Fa-f]+\)/g, '').replace(/\s+(?:Direct3D|OpenGL|vs_\d|ps_\d).*$/, '').replace(/\/PCIe\/SSE2|\/SSE2/i, '').replace(/\((?:R|TM)\)/gi, '').replace(/\s{2,}/g, ' ').trim();
  return r || '?';
}
// automatic choice: below 8 GB RAM, or an integrated / software GPU, or a small max texture size -> hafif.
// A PC sold with 8 GB reports about 7.4 to 7.9 GB (firmware and integrated graphics keep a part), so "below 8 GB" is
// checked as below 7 GB: 4 and 6 GB machines (about 3.6 to 5.9 GB) are caught, 8 GB machines are not.
export function autoMode(sys, gpu) {
  const s = sys || {}, g = gpu || {}, gb = Math.max(0, Number(s.totalmem) || 0) / 1024 ** 3, maxTex = Number(g.maxTex) || 0, reasons = [];
  if (gb > 0 && gb < 7) reasons.push(`${gb.toFixed(1)} GB RAM`);
  if (g.software || s.nogpu) reasons.push('yazılım GPU'); else if (g.integrated) reasons.push('dahili GPU');
  if (maxTex > 0 && maxTex < 8192) reasons.push('küçük doku sınırı');
  return { mode: reasons.length ? 'hafif' : 'normal', reasons, gb };
}
