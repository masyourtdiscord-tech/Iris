// Gradient presets (built in and your own, saved in settings) and their editor.
import { h, canvas, dialog, toast, hex2rgb, rgb2hex } from './util.js';
import { buildOptions } from './ui.js';

const BUILTIN_GRADIENTS = [{ id: 'fgbg', name: 'Ön plan → Arka plan', dyn: true }, { id: 'fgt', name: 'Ön plan → Saydam', dyn: true }, { id: 'recent', name: 'Son kullanılan renkler', dyn: true },
  { id: 'rainbow', name: 'Gökkuşağı', stops: ['#ff0040', '#ff8a00', '#ffe600', '#22d36b', '#1f9dff', '#7a3cff', '#ff2bd6'].map((c, i, A) => [i / (A.length - 1), c, 1]) },
  { id: 'metal', name: 'Krom', stops: [[0, '#5b5f66', 1], [0.3, '#f2f4f7', 1], [0.5, '#8e939b', 1], [0.75, '#e3e6ea', 1], [1, '#4b4f56', 1]] },
  { id: 'gold', name: 'Altın', stops: [[0, '#6e4a12', 1], [0.35, '#f6d983', 1], [0.55, '#b9852e', 1], [0.8, '#ffe9a8', 1], [1, '#7a5216', 1]] },
  { id: 'sunset', name: 'Gün batımı', stops: [[0, '#2b1055', 1], [0.5, '#d53a9d', 1], [1, '#ffb347', 1]] }, { id: 'neon', name: 'Neon', stops: [[0, '#00e5ff', 1], [1, '#ff00e1', 1]] },
  { id: 'carbonfade', name: 'Siyah → Saydam', stops: [[0, '#000000', 1], [1, '#000000', 0]] },
  ...[['candy', 'Şeker', ['#ff5fa2', '#ffd1e8', '#7ad7ff', '#b388ff', '#fff36b']], ['fire', 'Ateş', ['#2b0000', '#a30000', '#ff4d00', '#ffb000', '#fff3b0']], ['ocean', 'Okyanus', ['#001b3a', '#004e92', '#00a6c0', '#7ff3e4']],
    ['toxic', 'Toksik', ['#0b1a00', '#3dff00', '#c6ff00', '#0b1a00']], ['vapor', 'Vaporwave', ['#ff71ce', '#01cdfe', '#05ffa1', '#b967ff', '#fffb96']], ['galaxy', 'Galaksi', ['#0b0033', '#3a0ca3', '#7209b7', '#f72585', '#4cc9f0']],
    ['ice', 'Buz', ['#e0f7ff', '#9be7ff', '#3fa9f5', '#1b4f9c']], ['lava', 'Lav', ['#1a0500', '#ff2a00', '#ff8c00', '#1a0500']], ['holo', 'Hologram', ['#ff9a9e', '#fad0c4', '#a1c4fd', '#c2e9fb', '#d4fc79', '#96e6a1']]]
    .map(([id, name, cs]) => ({ id, name, stops: cs.map((c, i) => [i / (cs.length - 1), c, 1]) })),
  /* hard stops: bands of colour with no blend */
  { id: 'camo', name: 'Kamuflaj', stops: [[0, '#2f3b1f', 1], [0.25, '#2f3b1f', 1], [0.25, '#5a6b34', 1], [0.5, '#5a6b34', 1], [0.5, '#8a8a5c', 1], [0.75, '#8a8a5c', 1], [0.75, '#3e2f1c', 1], [1, '#3e2f1c', 1]] }];

export function setupGradients(S) {
  S.gradients = [...BUILTIN_GRADIENTS];
  const rgba = (hx, a) => { const [r, g, b] = hex2rgb(hx); return `rgba(${r},${g},${b},${a})`; };
  S.gradientStops = (id) => { const G = S.gradients.find(x => x.id === id) || S.gradients[0]; if (G.id === 'fgbg') return [[0, S.fg], [1, S.bg]]; if (G.id === 'fgt') return [[0, S.fg], [1, rgba(S.fg, 0)]]; if (G.id === 'recent') return recentStops().map(([p, c, a]) => [p, rgba(c, a)]); return G.stops.map(([p, c, a]) => [p, rgba(c, a ?? 1)]); };
  /* 'Son kullanılan renkler': the recent colours (Renk panel) evenly spaced; with fewer than two, foreground → background */
  const recentStops = () => { const cs = (S.recentColors || []).slice(0, 8); const L = cs.length >= 2 ? cs : [S.fg, S.bg]; return L.map((c, i) => [i / (L.length - 1), c, 1]); };
  /* 'Rastgele renkler': 3 to 6 bright colours with random hues, kept as the 'Rastgele' entry (replaced on every click) */
  S.randomGradient = () => { const n = 3 + Math.floor(Math.random() * 4), h0 = Math.random() * 360, cs = Array.from({ length: n }, (_, i) => { const hu = (h0 + i * (60 + Math.random() * 120)) % 360, s = 0.75 + Math.random() * 0.25, l = 0.45 + Math.random() * 0.2;
      const k = (q) => (q + hu / 30) % 12, aa = s * Math.min(l, 1 - l), f = (q) => Math.round(255 * (l - aa * Math.max(-1, Math.min(k(q) - 3, 9 - k(q), 1)))); return rgb2hex(f(0), f(8), f(4)); });
    const G = { id: 'random', name: 'Rastgele', stops: cs.map((c, i) => [i / (n - 1), c, 1]) }; S.gradients = [...S.gradients.filter(x => x.id !== 'random'), G]; S.opts.gradient.colors = 'random'; return G; };
  S.gradientEditor = async () => {
    const o = S.opts.gradient, G0 = S.gradients.find(x => x.id === o.colors) || S.gradients[0]; let stops = G0.dyn ? (G0.id === 'fgbg' ? [[0, S.fg, 1], [1, S.bg, 1]] : G0.id === 'recent' ? recentStops() : [[0, S.fg, 1], [1, S.fg, 0]]) : G0.stops.map(s => [...s]); let sel = 0;
    const bar = canvas(460, 30), barWrap = h('div', { style: 'position:relative;width:460px;height:52px;margin:6px 0' }), name = h('input', { type: 'text', value: G0.dyn ? 'Degradem' : G0.name + (G0.user ? '' : ' (kopya)'), style: 'width:220px' });
    const col = h('input', { type: 'color' }), op = h('input', { type: 'range', min: 0, max: 100 }), pos = h('input', { type: 'number', min: 0, max: 100, style: 'width:60px' });
    const draw = () => { stops.sort((a, b) => a[0] - b[0]); const g = bar.getContext('2d'); for (let x = 0; x < 460; x += 10) for (let y = 0; y < 30; y += 10) { g.fillStyle = (x + y) / 10 % 2 ? '#ccc' : '#fff'; g.fillRect(x, y, 10, 10); } const gr = g.createLinearGradient(0, 0, 460, 0); for (const [p, c, a] of stops) gr.addColorStop(p, rgba(c, a)); g.fillStyle = gr; g.fillRect(0, 0, 460, 30);
      barWrap.querySelectorAll('.gstop').forEach(e => e.remove()); stops.forEach((s, i) => { const m = h('div', { class: 'gstop', style: `position:absolute;top:32px;left:${s[0] * 460 - 7}px;width:14px;height:16px;background:${s[1]};border:2px solid ${i === sel ? '#2d8ceb' : '#fff'};border-radius:3px;cursor:ew-resize;box-shadow:0 0 0 1px #000` });
        /* draw() rebuilds the markers, so the drag lives on barWrap (a pointer capture on the removed marker failed and nothing moved) */
        m.onpointerdown = (e) => { e.preventDefault(); sel = i; dragStop = s; barWrap.setPointerCapture(e.pointerId); draw(); }; barWrap.append(m); });
      const s = stops[sel]; if (s) { col.value = s[1]; op.value = Math.round(s[2] * 100); pos.value = Math.round(s[0] * 100); } };
    let dragStop = null; barWrap.onpointermove = (ev) => { if (!dragStop) return; const r = barWrap.getBoundingClientRect(); dragStop[0] = Math.max(0, Math.min(1, (ev.clientX - r.left) / 460)); draw(); sel = stops.indexOf(dragStop); draw(); };
    barWrap.onpointerup = barWrap.onpointercancel = () => { dragStop = null; };
    bar.onclick = (e) => { const r = bar.getBoundingClientRect(), p = (e.clientX - r.left) / 460; const g = bar.getContext('2d'); const d = g.getImageData(Math.round(p * 459), 15, 1, 1).data; stops.push([p, rgb2hex(d[0], d[1], d[2]), 1]); sel = stops.length - 1; draw(); };
    col.oninput = () => { stops[sel][1] = col.value; draw(); }; op.oninput = () => { stops[sel][2] = op.value / 100; draw(); }; pos.onchange = () => { stops[sel][0] = Math.max(0, Math.min(1, pos.value / 100)); const cur = stops[sel]; draw(); sel = stops.indexOf(cur); };
    barWrap.append(bar); const del = h('button', { class: 'btn small', onclick: () => { if (stops.length > 2) { stops.splice(sel, 1); sel = 0; draw(); } } }, 'Durağı sil');
    const body = h('div', {}, h('div', { class: 'hint' }, 'Çubuğa tıkla: durak ekle · durağı sürükle: yerini değiştir · durak seçiliyken rengini / opaklığını ayarla'), barWrap,
      h('div', { class: 'row two' }, h('label', {}, 'Renk / opaklık / konum %'), h('span', { style: 'display:flex;gap:8px;align-items:center' }, col, op, pos, del)), h('div', { class: 'row two' }, h('label', {}, 'Ad'), name));
    draw(); const v = await dialog({ title: 'Degrade Düzenleyici', width: 560, body, ok: 'Kaydet ve kullan' }); if (!v) return;
    /* your own gradient is changed in place; a built-in or dynamic one is saved as a new gradient of yours */
    if (G0.user) { G0.name = name.value || G0.name; G0.stops = stops.map(s => [...s]); } else { const id = 'u' + Date.now(); S.gradients.push({ id, name: name.value || 'Degradem', stops: stops.map(s => [...s]), user: true }); o.colors = id; } S.saveSettings(); buildOptions(S); toast('Degrade kaydedildi.'); };
}
