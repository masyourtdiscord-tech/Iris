// Clipboard check (--selftest=cliptest): writes a small image to the SYSTEM clipboard, reads it back, then drives the real
// Copy and Paste commands. It is not part of the self test because it replaces what is on the clipboard.
// Expected last line: [clip] RESULT {"write":true,"read":true,"pasted":true,"local":false}
// The texts here are for developers (log), never shown in the interface.
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[clip]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  try {
    const c = document.createElement('canvas'); c.width = 64; c.height = 48; const g = c.getContext('2d'); g.fillStyle = '#c03010'; g.fillRect(0, 0, 64, 48); g.fillStyle = '#10c030'; g.fillRect(10, 10, 20, 20);
    const url = c.toDataURL('image/png'); const w = await api.clip.writeImage(url); log('write returned', w);
    const back = await api.clip.image(); log('read back length', back ? back.length : null, 'written length', url.length);
    if (back) { const img = new Image(); await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = back; }); const t = document.createElement('canvas'); t.width = img.width; t.height = img.height; const tg = t.getContext('2d'); tg.drawImage(img, 0, 0);
      log('size', img.width + 'x' + img.height, 'pixel(5,5)', [...tg.getImageData(5, 5, 1, 1).data].join(','), 'pixel(15,15)', [...tg.getImageData(15, 15, 1, 1).data].join(',')); }
    // the real commands: paint a block, select it, Copy, Paste: a new layer with the piece at the same place
    await S.newDoc('ak47'); const d = S.doc, L = d.layer; L.ctx.fillStyle = '#2060ff'; L.ctx.fillRect(Math.round(d.W * 0.3), Math.round(d.H * 0.3), Math.round(d.W * 0.1), Math.round(d.H * 0.2)); L.touch();
    const n0 = d.face.layers.length; await S.cmd('selAll'); await S.cmd('copy'); await wait(600);
    log('after copy: S.clip', !!S.clip, 'local', S.clip && !!S.clip.local, 'len', S.clip && S.clip.len);
    await S.cmd('paste'); await wait(400);
    const nl = d.face.layers.length, top = d.face.layer; log('layers', n0, '->', nl, 'active layer', top && top.name);
    if (nl > n0) { const p = top.ctx.getImageData(Math.round(d.W * 0.35), Math.round(d.H * 0.4), 1, 1).data; log('pasted pixel at the original place', [...p].join(',')); }
    log('RESULT', JSON.stringify({ write: w, read: !!back, pasted: nl > n0, local: !!(S.clip && S.clip.local) }));
  } catch (e) { log('ERROR', e && (e.stack || e.message)); } finally { api.test.done(0); }
}
