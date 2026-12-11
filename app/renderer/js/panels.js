// Side panels the user can arrange: every panel (Renk, Fırçalar / Desenler, Katmanlar) can be
//  - dragged by its header out of the right column into a floating window (moved by its header, resized from its corner),
//  - dropped back onto the column (at the place it is dropped: this also reorders the docked panels),
//  - collapsed to its header,
// and the arrangement is remembered (S.ui.layout). Right-click on a header: the same actions plus "reset the layout".
// A panel keeps its element and id wherever it is, so the code that fills it (ui.js) does not change.
import { h, clamp } from './util.js';
import { contextMenu } from './ui.js';

const IDS = ['pColor', 'pBrushes', 'pLayers'];
const MIN_W = 220, MIN_H = 90;

export function setupPanels(S, save) {
  const col = document.getElementById('panels'), editor = document.getElementById('editor');
  const L0 = () => ({ order: [...IDS], float: {}, collapsed: {} });
  const lay = () => { const l = S.ui.layout || (S.ui.layout = L0()); l.order = (l.order || []).filter(id => IDS.includes(id)); for (const id of IDS) if (!l.order.includes(id)) l.order.push(id); l.float = l.float || {}; l.collapsed = l.collapsed || {}; return l; };
  const el = (id) => document.getElementById(id);
  /* keeps a floating panel reachable: its header always stays inside the window */
  const fitBox = (f) => { const w = clamp(f.w || 320, MIN_W, Math.max(MIN_W, innerWidth - 20)), hh = clamp(f.h || 360, MIN_H, Math.max(MIN_H, innerHeight - 20));
    return { x: clamp(f.x ?? innerWidth - w - 40, 0, Math.max(0, innerWidth - 80)), y: clamp(f.y ?? 80, 0, Math.max(0, innerHeight - 40)), w, h: hh }; };

  function apply() {
    const l = lay();
    for (const id of l.order) { const p = el(id); if (!p) continue; const f = l.float[id];
      p.classList.toggle('collapsed', !!l.collapsed[id]);
      if (f) { const b = fitBox(f); Object.assign(f, b); if (p.parentElement !== editor) editor.append(p); p.classList.add('float'); Object.assign(p.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: l.collapsed[id] ? '' : b.h + 'px' }); }
      else { p.classList.remove('float'); p.style.left = p.style.top = p.style.width = p.style.height = ''; col.append(p); } }
    /* the split handle of the brushes panel only makes sense while it is docked */
    const sy = el('pBrushes') && el('pBrushes').querySelector('.split-y'); if (sy) sy.hidden = !!l.float.pBrushes;
    /* the column disappears when no panel is docked in it; the last docked panel grows to fill it */
    const docked = l.order.filter(id => !l.float[id]); editor.classList.toggle('nodock', !docked.length);
    for (const id of IDS) el(id) && el(id).classList.remove('fill'); const last = docked.filter(id => !l.collapsed[id]).pop(); if (last && !docked.includes('pLayers')) el(last).classList.add('fill');
    dispatchEvent(new Event('resize'));
  }
  const commit = () => { apply(); save(); };
  S.panelLayout = { apply, reset: () => { S.ui.layout = L0(); commit(); },
    float: (id, on, box) => { const l = lay(); if (on) l.float[id] = { ...(l.float[id] || {}), ...(box || {}) }; else delete l.float[id]; commit(); },
    collapse: (id, on) => { const l = lay(); l.collapsed[id] = on ?? !l.collapsed[id]; commit(); } };

  /* header buttons: collapse and float / dock */
  for (const id of IDS) { const p = el(id), ph = p && p.querySelector('.ph'); if (!ph) continue;
    const tools = h('span', { class: 'ptools' },
      h('button', { class: 'pt-col', title: 'Daralt / genişlet', onclick: (e) => { e.stopPropagation(); S.panelLayout.collapse(id); } }, '▾'),
      h('button', { class: 'pt-float', title: 'Paneli ayır / yerleştir', onclick: (e) => { e.stopPropagation(); const l = lay(); if (l.float[id]) S.panelLayout.float(id, false); else { const r = p.getBoundingClientRect(); S.panelLayout.float(id, true, { x: r.left - 40, y: r.top + 20, w: r.width, h: Math.max(240, r.height) }); } } }, '⧉'));
    ph.append(tools); ph.title = 'Sürükle: paneli taşı (sağ sütuna bırakınca yerleşir) · sağ tık: panel menüsü';
    ph.oncontextmenu = (e) => { e.preventDefault(); const l = lay();
      contextMenu(e.clientX, e.clientY, [{ label: l.float[id] ? 'Paneli sağ sütuna yerleştir' : 'Paneli ayır (yüzen pencere)', fn: () => tools.querySelector('.pt-float').click() },
        { label: l.collapsed[id] ? 'Genişlet' : 'Daralt', fn: () => S.panelLayout.collapse(id) }, '-', { label: 'Panel düzenini sıfırla', fn: () => S.panelLayout.reset() }]); };
    /* dragging the header: the panel floats while it moves; released over the right column it docks there, at the drop height */
    ph.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button,input,select')) return;
      const l = lay(), r0 = p.getBoundingClientRect(), sx = e.clientX, sy = e.clientY; let moved = false, dx = sx - r0.left, dy = sy - r0.top;
      const mv = (ev) => { if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        if (!moved) { moved = true; if (!l.float[id]) { l.float[id] = { w: r0.width, h: Math.max(240, r0.height) }; dx = Math.min(dx, r0.width - 30); } p.classList.add('dragging'); }
        l.float[id].x = ev.clientX - dx; l.float[id].y = ev.clientY - dy; apply();
        const cr = col.getBoundingClientRect(); col.classList.toggle('drop', !editor.classList.contains('nodock') ? ev.clientX >= cr.left : ev.clientX >= innerWidth - 60); };
      const up = (ev) => { removeEventListener('pointermove', mv, true); removeEventListener('pointerup', up, true); col.classList.remove('drop'); p.classList.remove('dragging'); if (!moved) return;
        const cr = col.getBoundingClientRect(), overCol = editor.classList.contains('nodock') ? ev.clientX >= innerWidth - 60 : ev.clientX >= cr.left;
        if (overCol) { delete l.float[id]; const others = l.order.filter(x => x !== id && !l.float[x]); let at = others.length;
          for (let i = 0; i < others.length; i++) { const rr = el(others[i]).getBoundingClientRect(); if (ev.clientY < rr.top + rr.height / 2) { at = i; break; } }
          const rest = l.order.filter(x => x !== id); const before = others[at]; rest.splice(before ? rest.indexOf(before) : rest.length, 0, id); l.order = rest; }
        commit(); };
      addEventListener('pointermove', mv, true); addEventListener('pointerup', up, true); });
    /* a floating panel resized from its corner keeps the new size */
    new ResizeObserver(() => { const l = lay(), f = l.float[id]; if (!f || !p.classList.contains('float') || l.collapsed[id]) return; const r = p.getBoundingClientRect(); if (Math.abs(r.width - f.w) > 1 || Math.abs(r.height - f.h) > 1) { f.w = Math.round(r.width); f.h = Math.round(r.height); clearTimeout(p._sv); p._sv = setTimeout(save, 400); } }).observe(p);
  }
  addEventListener('resize', () => { const l = lay(); for (const id of IDS) { const f = l.float[id], p = el(id); if (!f || !p) continue; const b = fitBox(f); if (b.x !== f.x || b.y !== f.y) { Object.assign(f, b); p.style.left = b.x + 'px'; p.style.top = b.y + 'px'; } } });
  apply();
}
