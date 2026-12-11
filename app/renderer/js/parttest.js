// Check of "Silah Parçalarına Ayır" with the shape cut (--selftest=parttest): on guns whose largest mesh piece is nearly the whole gun,
// the split must give real parts (no layer holds most of the gun), keep every painted pixel exactly once, and undo in one step.
// It also writes one picture per gun (each new layer in its own colour) to <userdata>\parttest\.
//   [part] CASE <name> ok|FAIL ...     [part] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[part]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const OUT = (await api.user.path()) + '\\parttest\\'; const res = []; let n = 0;
  const kase = async (name, fn) => { n++; try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const COL = ['#f0f0f0', '#e65046', '#50c85a', '#fac828', '#3c96f0', '#c85adc', '#28d2d2', '#fa8c28', '#966e46', '#a0a0ff', '#ff80c0', '#80ff80'];
  /* alpha pixel count of a layer at 1/4 scale */
  const SC = 4; const count = (L, d) => { const c = document.createElement('canvas'); c.width = Math.ceil(d.W / SC); c.height = Math.ceil(d.H / SC); const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(L.canvas, 0, 0, c.width, c.height);
    const a = g.getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < a.length; i += 4) if (a[i] > 127) k++; return k; };
  const save = async (name, layers, d) => { const c = document.createElement('canvas'); c.width = Math.ceil(d.W / SC); c.height = Math.ceil(d.H / SC); const g = c.getContext('2d'); g.fillStyle = '#1e1e1e'; g.fillRect(0, 0, c.width, c.height);
    layers.forEach((L, i) => { const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const tg = t.getContext('2d'); tg.drawImage(L.canvas, 0, 0, t.width, t.height); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = COL[i % COL.length]; tg.fillRect(0, 0, t.width, t.height); g.drawImage(t, 0, 0); });
    const blob = await new Promise(r => c.toBlob(r, 'image/png')); await api.fs.write(OUT + name + '.png', new Uint8Array(await blob.arrayBuffer())); };
  const split = async () => { const p = S.splitByParts(); await wait(400); const ok = document.querySelector('#modalRoot .mf .accent'); must(ok, 'dialog'); ok.click(); await p; await wait(200); };
  // guns whose largest piece covers 54-88 % of the gun; [id, names that must appear]
  const GUNS = [['ak47', ['Namlu', 'El kundağı', 'Gövde', 'Dipçik']], ['mp5sd', ['Kabza', 'El kundağı', 'Dipçik']], ['xm1014', ['Kabza', 'El kundağı', 'Dipçik']], ['nova', ['El kundağı', 'Dipçik']],
    ['g3sg1', ['Namlu', 'Kabza', 'El kundağı', 'Dipçik']], ['galilar', ['Namlu', 'Kabza', 'El kundağı']], ['mac10', ['Kabza', 'Namlu']], ['scar20', ['Kabza', 'El kundağı', 'Dipçik']],
    ['ump45', ['El kundağı', 'Dipçik']], ['deagle', ['Kabza']], ['glock18', ['Kabza']], ['taser', ['Kabza', 'Sürgü (kızak)']]];
  try {
    for (const [id, names] of GUNS) await kase(id, async () => {
      await S.newDoc(id); await wait(300); const d = S.doc, f = d.face; S.select(0); const L = d.layer; L.ctx.fillStyle = '#808080'; L.ctx.fillRect(0, 0, d.W, d.H); L.touch();
      /* only the gun's own pixels count (the layer is filled everywhere, the split keeps the silhouette) */
      const n0 = f.layers.length, t0 = performance.now(); await split(); const ms = Math.round(performance.now() - t0);
      const made = f.layers.filter(l => l.parent != null && f.layers.find(g => g.id === l.parent && g.kind === 'group' && /^Parçalar/.test(g.name)));
      must(f.layers.length > n0, 'no layers'); const counts = made.map(l => count(l, d)), tot = counts.reduce((a, b) => a + b, 0), top = Math.max(...counts);
      const nm = made.map(l => l.name); for (const want of names) must(nm.some(x => x === want || x.startsWith(want + ' ')), `missing ${want} in ${nm.join(', ')}`);
      /* the Zeus is one boxy mesh: its top box alone is most of it */
      must(top / tot < (id === 'taser' ? 0.65 : 0.5), `largest layer ${(top / tot * 100).toFixed(0)} % of the gun (${nm[counts.indexOf(top)]})`);
      /* every gun pixel lands in exactly one layer: the sum equals the silhouette */
      const sil = document.createElement('canvas'); sil.width = Math.ceil(d.W / SC); sil.height = Math.ceil(d.H / SC); { const g = sil.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(d.tpl[d.side].mask, 0, 0, sil.width, sil.height); const a = g.getImageData(0, 0, sil.width, sil.height).data; let k = 0; for (let i = 3; i < a.length; i += 4) if (a[i] > 127) k++; must(Math.abs(k - tot) <= k * 0.03, `pixels ${tot} vs silhouette ${k}`); }
      await save(id, made, d);
      await S.cmd('undo'); await wait(150); must(f.layers.length === n0, 'undo in one step');
      return `${made.length} layers in ${ms} ms, largest ${(top / tot * 100).toFixed(0)} %: ${nm.map((x, i) => x + ' ' + (counts[i] / tot * 100).toFixed(0) + '%').join(', ')}`; });
    // the cut sliders still rule: stock 0 and front 0 leave no Dipçik / El kundağı from the shape cut
    await kase('sliders_zero', async () => { await S.newDoc('ak47'); await wait(300); const d = S.doc, f = d.face; S.select(0); d.layer.ctx.fillStyle = '#808080'; d.layer.ctx.fillRect(0, 0, d.W, d.H); d.layer.touch();
      const p = S.splitByParts(); await wait(400); const r = [...document.querySelectorAll('#modalRoot input[type=range]')]; must(r.length >= 3, 'sliders ' + r.length);
      for (const el of r.slice(1)) { el.value = 0; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); } document.querySelector('#modalRoot .mf .accent').click(); await p; await wait(200);
      const nm = f.layers.map(l => l.name); must(!nm.includes('El kundağı') && !nm.some(x => /^Dipçik$/.test(x)), 'still cut: ' + nm.join(', ')); return nm.join(', '); });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
