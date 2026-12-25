// Check of the CS:GO 2013 template set (--selftest=cs13test): the home screen lists it under its own heading, every template opens
// and shows its model in 3D, and a painted skin splits into parts, exports (Blender, Roblox, Substance), saves and reopens.
// The set is a local add-on (tools/cs13-models.mjs); without it only the CS2 list is checked. Pictures go to <userdata>\cs13test\.
//   [cs13] CASE <name> ok|FAIL ...     [cs13] RESULT {json}
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[cs13]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms));
  const OUT = (await api.user.path()) + '\\cs13test\\', res = [];
  const kase = async (name, fn) => { try { const r = await fn(); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const shot = async (n) => { await wait(700); await api.test.capture(OUT + n + '.png'); };
  const paint = (d) => { for (const s of ['L', 'R']) { const L = d.faces[s].layers.find(l => l.ctx) , g = L.ctx, k = d.W / 24; const gr = g.createLinearGradient(0, 0, d.W, 0); gr.addColorStop(0, '#d4452a'); gr.addColorStop(1, '#2a6ed4'); g.fillStyle = gr; g.fillRect(0, 0, d.W, d.H); g.fillStyle = 'rgba(255,255,255,.75)'; for (let x = 0; x < 24; x += 2) g.fillRect(x * k, 0, k, d.H); L.touch(); } S.faceRev.L++; S.faceRev.R++; S.view.redraw(); };
  const all = await api.guns.list(), set = all.filter(g => g.set === 'cs13');
  try {
    await kase('cs2_untouched', async () => { must(all.filter(g => !g.set).length === 57, 'CS2 templates ' + all.filter(g => !g.set).length); });
    if (!set.length) log('the 2013 set is not installed, the rest is skipped');
    else {
      await kase('home', async () => { await S.showHome(); const t = [...document.querySelectorAll('#gunGrid .set-title')].find(e => e.textContent === 'CS:GO 2013'); must(t, 'no heading'); t.scrollIntoView(); await shot('00_home'); must(set.length === 38, 'templates ' + set.length); });
      for (const g of set) await kase(g.id, async () => { await S.newDoc(g.id); const d = S.doc; must(d && d.meta.id === g.id, 'opened ' + (d && d.meta.id)); must(d.tpl.L.part && d.tpl.R.part, 'part map'); must(d.seamLines && d.seamLines.length, 'model not read');
        if (/ak47|elite|m4a1|usp|knife_karambit|negev/.test(g.id)) { paint(d); await S.toggle3d(true); const P = S.p3(); must(P && P.mesh, '3D'); await wait(1200); await shot(g.id); await S.toggle3d(false); } });
      for (const id of ['cs13_m4a1_silencer', 'cs13_elite', 'cs13_knife_m9']) {
        const dir = OUT + id;
        await kase('split_' + id, async () => { await S.newDoc(id); await wait(200); paint(S.doc); S.select(0); const f = S.doc.face; const n0 = f.layers.length, p = S.splitByParts(); await wait(500); document.querySelector('#modalRoot .mf .accent').click(); await p; must(f.layers.length > n0 + 1, 'layers'); return f.layers.map(l => l.name).join(', '); });
        await kase('export_' + id, async () => { await S.exportTo(dir); for (const f of ['skin_SOL.png', 'skin_SAG.png', 'blender_uygula.py', `weapon_${id}.obj`]) must(await api.fs.exists(dir + '\\' + f), f); });
        await kase('roblox_' + id, async () => { const r = await S.exportRoblox(dir + '\\roblox', 4); must(r.tris > 1000 && await api.fs.exists(`${dir}\\roblox\\${id}_ColorMap.png`), 'ColorMap'); return `${r.parts} parts, ${r.tris} triangles`; });
        await kase('substance_' + id, async () => { const m = await S.exportSubstance(dir, 1024); must(m, 'manifest'); });
        await kase('save_' + id, async () => { const n = S.doc.faces.L.layers.length, f = dir + '\\proje.kskin'; await S.saveTo(f); await S.newDoc('ak47'); await S.openProject(f); await wait(500); must(S.doc.meta.id === id && S.doc.faces.L.layers.length === n, 'reopened ' + S.doc.meta.id); });
      }
    }
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
