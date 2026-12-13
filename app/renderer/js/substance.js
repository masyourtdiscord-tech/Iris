// Substance Painter export. Skins in Painter live in .spp projects, Adobe's own closed format that only Painter can write, so Iris
// writes a folder Painter turns into a layered .spp itself: the weapon as an OBJ with atlas UVs (left face in the top half, right
// face below, the same folding as the Roblox export), the finished material maps (base colour, metallic, roughness, normal, glow)
// and every top-level layer of each face as a colour texture + mask in that atlas, plus a Painter Python script (app/substance)
// that makes the project from them, keeps the layer names, order, opacity, blend mode and visibility, and saves it as an .spp.
import { canvas, release, canvasToPngBytes } from './util.js';
import { composeFace, materialMap, childrenOf, descendantIds, isAdj } from './doc.js';
import { atlasLayout, buildAtlas } from './roblox.js';

// canvas blend modes -> Painter's BlendingMode names (the script falls back to Normal for a name its Painter does not know)
const SP_BLEND = { 'source-over': 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten', 'color-dodge': 'ColorDodge',
  'color-burn': 'ColorBurn', 'hard-light': 'HardLight', 'soft-light': 'SoftLight', lighter: 'LinearDodge', difference: 'Difference', exclusion: 'Exclusion',
  hue: 'Hue', saturation: 'Saturation', color: 'Color', luminosity: 'Value' };

// the layers Painter gets for one face, bottom to top: each top-level layer or group with the layers clipped to it. An adjustment
// layer works on everything below it, which Painter cannot redo, so it and everything under it become one merged layer
export function faceUnits(face) {
  const top = childrenOf(face.layers, null), units = [];
  for (let i = 0; i < top.length;) {
    let j = i + 1; while (j < top.length && top[j].clip && !isAdj(top[j])) j++;
    if (isAdj(top[i])) { units.length = 0; units.push({ merged: true, nodes: top.slice(0, j) }); } else units.push({ merged: false, nodes: top.slice(i, j) });
    i = j;
  }
  return units;
}
// one unit at the document's size; a single layer is drawn at full opacity with the normal blend (Painter gets those as settings)
function renderUnit(doc, face, u) {
  const ids = new Set(); for (const n of u.nodes) { ids.add(n.id); for (const k of descendantIds(face.layers, n.id)) ids.add(k); }
  const base = u.nodes[0], layers = face.layers.filter(l => ids.has(l.id)).map(l => (!u.merged && l === base ? Object.assign(Object.create(l), { opacity: 1, blend: 'source-over', visible: true }) : l));
  const c = canvas(doc.W, doc.H, 'export'); composeFace(c.getContext('2d'), { layers }, doc.W, doc.H, null, null, doc.W, doc.H); return c;
}
// the colour (opaque: empty pixels take the nearest painted colour, so texture filtering at soft edges never pulls in black) and the coverage mask
function colourAndMask(src) {
  const W = src.width, H = src.height, m = canvas(W, H, 'export'), mg = m.getContext('2d'), sd = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const mid = mg.createImageData(W, H), md = mid.data; let any = false;
  for (let i = 0; i < sd.length; i += 4) { const a = sd[i + 3]; md[i] = md[i + 1] = md[i + 2] = a; md[i + 3] = 255; if (a) any = true; }
  mg.putImageData(mid, 0, 0);
  const c = canvas(W, H, 'export'), g = c.getContext('2d'); g.drawImage(src, 0, 0);
  if (any) { const t = canvas(W, H, 'tmp'), tg = t.getContext('2d'); g.globalCompositeOperation = 'destination-over';
    for (const r of [1, 2, 4, 8, 16]) { tg.clearRect(0, 0, W, H); tg.drawImage(c, 0, 0); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) g.drawImage(t, dx * r, dy * r); }
    release(t); }
  g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#808080'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
  return { col: c, mask: m, any };
}
// face canvas (document size) -> its place in a size x size atlas
function toAtlas(lay, s, src) { const a = canvas(lay.W, lay.H, 'export'), g = a.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, lay.top[s], lay.w, lay.h); return a; }

const safe = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 60) || 'Layer';

// writes the whole folder; write(name, bytes) / writeText(name, text) are relative to it. Returns the manifest
export async function exportSubstanceFolder(doc, { size = 2048, objText, script, names, write, writeText, progress = () => {} }) {
  const m = doc.meta, id = m.id, lay = atlasLayout(doc, size, true, false);
  /* no top pages here: each layer is placed per face, so the folded faces keep reading the side pages */
  const A = buildAtlas(doc, size, true, false);
  const mat = { name: names.material, color: `${id}_BaseColor.png`, metal: `${id}_Metallic.png`, rough: `${id}_Roughness.png`, normal: `${id}_Normal.png`, emissive: null };
  try { for (const [f, c] of [[mat.color, A.col], [mat.metal, A.met], [mat.rough, A.rou], [mat.normal, A.nor]]) await write(f, await canvasToPngBytes(c)); }
  finally { release(A.col, A.met, A.rou, A.nor, A.emi); }
  // glow only when some layer glows
  const glows = ['L', 'R'].some(s => doc.faces[s].layers.some(l => l.material && l.material.glow > 0));
  if (glows) { const e = canvas(lay.W, lay.H, 'export'), eg = e.getContext('2d'); eg.fillStyle = '#000'; eg.fillRect(0, 0, lay.W, lay.H);
    for (const s of ['L', 'R']) { const em = materialMap(doc, s, 1, 'emi'); eg.drawImage(em, 0, lay.top[s], lay.w, lay.h); release(em); }
    mat.emissive = `${id}_Emissive.png`; try { await write(mat.emissive, await canvasToPngBytes(e)); } finally { release(e); } }
  const groups = [], total = ['L', 'R'].reduce((n, s) => n + faceUnits(doc.faces[s]).length, 0); let done = 0;
  for (const s of ['L', 'R']) {
    const face = doc.faces[s], units = faceUnits(face), out = [];
    for (let i = 0; i < units.length; i++) {
      const u = units[i], b = u.nodes[0], full = renderUnit(doc, face, u), at = toAtlas(lay, s, full); release(full);
      const { col, mask } = colourAndMask(at); release(at);
      const stem = `layers/${s}_${String(i + 1).padStart(2, '0')}`;
      try { await write(stem + '_color.png', await canvasToPngBytes(col)); await write(stem + '_mask.png', await canvasToPngBytes(mask)); } finally { release(col, mask); }
      out.push({ name: u.merged ? names.merged : safe(b.name), color: stem + '_color.png', mask: stem + '_mask.png',
        opacity: u.merged ? 1 : Math.round(b.opacity * 1000) / 1000, blend: u.merged ? 'Normal' : (SP_BLEND[b.blend] || 'Normal'), visible: u.merged ? true : !!b.visible });
      progress(++done, total);
    }
    groups.push({ name: names[s], layers: out });
  }
  const manifest = { app: 'Iris', format: 1, weapon: m.name, id, mesh: `${id}_iris.obj`, spp: `${id}_iris.spp`, resolution: size, normal: 'OpenGL', material: mat, groups };
  await writeText(manifest.mesh, objText(lay));
  await writeText('iris_manifest.json', JSON.stringify(manifest, null, 2));
  await writeText(`iris_${id}_spp.py`, script);
  return manifest;
}

export const SUBSTANCE_README = (m, man) => `IRIS — SUBSTANCE PAINTER (.spp) (${m.name})
================================================================

.spp, Adobe'nin kapalı proje biçimidir; onu yalnızca Substance Painter yazabilir. Bu yüzden Iris, Painter'ın
katmanlı .spp projesini kendisinin kurması için gereken her şeyi bu klasöre koyar:

  ${man.mesh}                 silah modeli; UV'leri aşağıdaki dokulara göre (üst yarı sol yüz, alt yarı sağ yüz)
  ${man.material.color}, _Metallic, _Roughness, _Normal${man.material.emissive ? ', _Emissive' : ''}   bitmiş malzeme haritaları (${man.resolution} px)
  layers\\                      her Iris katmanı ayrı: _color.png (renk) + _mask.png (nerede olduğu)
  iris_${m.id}_spp.py            Painter betiği: projeyi kurar ve ${man.spp} olarak bu klasöre kaydeder
  iris_manifest.json            katman adları, sırası, opaklık, karışım modu, görünürlük

.spp'yi oluşturmak (Substance 3D Painter 8 ya da yenisi, açık proje olmadan):
  1) Python menüsü → Plugins Folder → iris_${m.id}_spp.py dosyasını açılan klasöre kopyala.
  2) Python menüsü → Reload Plugins Folder, sonra aynı menüde iris_${m.id}_spp eklentisini işaretle.
  3) File menüsü → "Iris: build .spp" → proje kurulur, katmanlar eklenir ve ${man.spp} bu klasöre kaydedilir.
  (Ya da Painter'ın Python konsolunda: exec(open(r"<bu klasör>\\iris_${m.id}_spp.py", encoding="utf-8").read()) )

Painter'da her Iris katmanı "Sol yüz" / "Sağ yüz" klasörlerinde bir dolgu katmanıdır (yalnızca renk); en alttaki katman
metallik / pürüzlülük / kabartmayı taşır. Katmanların maskelerini, opaklığını ya da sırasını Painter'da değiştirebilirsin.

Elle kurmak istersen: File → New → ${man.mesh} (Normal Map Format: OpenGL), sonra dört haritayı ya da layers\\ içindeki
renk + maske çiftlerini dolgu katmanı olarak ver (UV Projection).
`;
export const SUBSTANCE_README_EN = (m, man) => `IRIS — SUBSTANCE PAINTER (.spp) (${m.name})
================================================================

.spp is Adobe's closed project format; only Substance Painter can write it. So Iris puts everything Painter needs to build
the layered .spp project itself into this folder:

  ${man.mesh}                 the weapon model; UVs laid out for the textures below (top half left side, bottom half right side)
  ${man.material.color}, _Metallic, _Roughness, _Normal${man.material.emissive ? ', _Emissive' : ''}   finished material maps (${man.resolution} px)
  layers\\                      every Iris layer on its own: _color.png (colour) + _mask.png (where it is)
  iris_${m.id}_spp.py            Painter script: builds the project and saves it as ${man.spp} in this folder
  iris_manifest.json            layer names, order, opacity, blend mode, visibility

To make the .spp (Substance 3D Painter 8 or newer, no project open):
  1) Python menu → Plugins Folder → copy iris_${m.id}_spp.py into the folder that opens.
  2) Python menu → Reload Plugins Folder, then tick the iris_${m.id}_spp plugin in the same menu.
  3) File menu → "Iris: build .spp" → the project is built, the layers are added and ${man.spp} is saved in this folder.
  (Or in Painter's Python console: exec(open(r"<this folder>\\iris_${m.id}_spp.py", encoding="utf-8").read()) )

In Painter every Iris layer is a fill layer (colour only) inside the "Left side" / "Right side" folders; the bottom layer carries
metallic / roughness / relief. You can change the masks, opacity or order in Painter.

To set it up by hand: File → New → ${man.mesh} (Normal Map Format: OpenGL), then use the four maps or the colour + mask pairs
in layers\\ as fill layers (UV Projection).
`;
