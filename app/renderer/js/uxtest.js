// Checks of the usability round (--selftest=uxtest): New with unsaved work offers Kaydetme and keeps a safety copy that the home
// screen lists; an error toast stays when an info toast follows; a saved project gets a picture card on the home screen; the options
// bar shows its › button when it does not fit; "Oyundaki gibi" switches the 3D preview to the game's materials.
//   [ux] CASE <name> ok|FAIL ...     [ux] RESULT {json}
// The texts here are for developers (log), never shown in the interface.
import { toast } from './util.js';
export async function run(S) {
  const api = window.api, log = (...a) => api.log('[ux]', ...a), wait = (ms) => new Promise(r => setTimeout(r, ms)); const res = [];
  const kase = async (name, fn) => { try { const r = await fn(); if (r === false) throw new Error('check failed'); res.push([name, 'ok']); log('CASE', name, 'ok', typeof r === 'string' ? r : ''); } catch (e) { res.push([name, String(e && e.message)]); log('CASE', name, 'FAIL', String(e && (e.stack || e.message)).split('\n').slice(0, 2).join(' | ')); } };
  const must = (c, msg) => { if (!c) throw new Error(msg); };
  const OUT = (await api.user.path()) + '\\uxtest\\';
  try {
    await S.newDoc('ak47'); await wait(400);
    await kase('options_bar_arrows', async () => { const bar = document.getElementById('optionsBar'); S.setTool('brush'); await wait(100); const w0 = bar.style.width; bar.style.width = '500px'; await wait(250); bar._upd && bar._upd();
      const r = bar.querySelector('.ob-r'), l = bar.querySelector('.ob-l'); const ok = r && !r.hidden && l && l.hidden; bar.scrollLeft = bar.scrollWidth; bar._upd(); const lOn = !l.hidden; bar.style.width = w0; await wait(200); bar._upd(); must(ok && lOn, `right ${r && !r.hidden}, left at start ${l && !l.hidden}, left at end ${lOn}`);
      must(!bar.querySelector('.ob-r') || bar.querySelector('.ob-r').hidden || bar.scrollWidth > bar.clientWidth + 2, 'arrow stays when everything fits'); return 'arrows'; });
    await kase('face_names_are_never_cut', async () => { const bar = document.getElementById('docTabs'), sel = document.getElementById('homeLang'), out = [], w0 = Math.round(bar.getBoundingClientRect().width), lang = async (l) => { sel.value = l; sel.dispatchEvent(new Event('change')); await wait(400); };
      try { for (const l of ['tr', 'en', 'de', 'ru']) { await lang(l); for (const w of [1500, 1200, 1050, w0, 860, 760]) { bar.style.width = w + 'px'; await wait(60); const b = [...bar.querySelectorAll('.side-tab')]; if (b.some(e => e.scrollWidth > e.clientWidth)) out.push(l + ' ' + w); if (w === 1500) must(b[0].querySelector('small').offsetWidth > 0, l + ': the hint is hidden although there is room'); } } }
      finally { bar.style.width = ''; await lang('tr'); } must(!out.length, 'cut at ' + out.join(', ')); return 'width now ' + w0; });
    await kase('error_toast_stays', async () => { toast('Kaydedilemedi: deneme'); toast('Bilgi mesajı'); await wait(50); const b = document.getElementById('toastErr'); must(b && b.textContent.includes('Kaydedilemedi'), 'no error box'); b.querySelector('.te-x').click(); must(!document.getElementById('toastErr'), 'not closed'); return 'kept until closed'; });
    await kase('thumb_card', async () => { const p = OUT + 'kart_deneme.kskin'; const f = S.doc.faces.L, L = f.layers[f.layers.length - 1]; L.ctx.fillStyle = '#20a0ff'; L.ctx.fillRect(0, 0, S.doc.W, S.doc.H); L.touch(); S.doc.edits.L++;
      await S.saveTo(p); await wait(800); S.doc.dirty = false; await S.cmd('new'); await wait(600); const card = [...document.querySelectorAll('#recent .pcard')].find(c => c.title === p); must(card, 'no card');
      const img = card.querySelector('img.pc-img'); await wait(300); must(img && img.complete && img.naturalWidth > 50, 'no picture ' + (img && img.naturalWidth)); must(/AK-47/.test(card.textContent), 'weapon name ' + card.textContent); await api.test.capture(OUT + 'home.png'); return card.textContent.trim(); });
    await kase('dont_save_keeps_copy', async () => { await S.newDoc('ak47'); await wait(400); const L = S.addLayer('X', (l) => { l.ctx.fillStyle = '#f00'; l.ctx.fillRect(0, 0, 100, 100); }); S.doc.dirty = true;
      const p = S.cmd('closeTab'); await wait(400); const dz = document.querySelector('#modalRoot .mf .discard'); must(dz, 'no Kaydetme button'); must(document.querySelector('#modalRoot .mf .accent'), 'no Kaydet button'); dz.click(); await p; await wait(600); /* another project is still open: the weapon picker is one tab away */ if (S.doc) { await S.cmd('new'); await wait(600); }
      must(!document.getElementById('home').hidden, 'not on the home screen'); const list = await api.user.readJson('atilan.json', []); must(list && list.length >= 1 && await api.fs.exists(list[0].path), 'no safety copy'); const chip = document.querySelector('#discarded .rc'); must(chip, 'not listed on home');
      chip.click(); /* the copy leaves the list last, after the work is on screen and backed up: waited for, a busy PC takes seconds */ for (let i = 0; i < 100; i++) { await wait(100); if (!(await api.user.readJson('atilan.json', [])).some(x => x.path === list[0].path)) break; } must(S.doc && S.doc.path == null && S.doc.dirty && S.doc.faces.L.layers.some(l => l.name === 'X'), 'copy not reopened as unsaved work'); const after = await api.user.readJson('atilan.json', []); must(!after.some(x => x.path === list[0].path), 'still listed'); return 'kept and reopened'; });
    await kase('in_game_preview', async () => { await S.toggle3d(true); await wait(2000); const P = S.p3(); if (!P) return 'no WebGL'; const btn = document.getElementById('p3game'); const was = !!S.ui.p3game; btn.click(); await wait(300); const on = P.U.kGame.value; btn.click(); await wait(300); const off = P.U.kGame.value; await S.toggle3d(false);
      must(on === (was ? 0 : 1) && off === (was ? 1 : 0), `kGame ${on} then ${off}`); return 'toggles'; });
  } catch (e) { log('ERROR', e && (e.stack || e.message)); res.push(['run', String(e && e.message)]); }
  const bad = res.filter(r => r[1] !== 'ok'); log('RESULT', JSON.stringify({ cases: res.length, failed: bad.length, bad }));
  api.test.done(bad.length ? 1 : 0);
}
