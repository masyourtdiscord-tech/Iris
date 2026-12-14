# Memory plan (next round)

**Status (2026-12-14, release 0.5.0).** Steps 0 to 9 are done; 0-5, 7 and 8 were measured for 0.4.1 (see "Bellek ölçümleri" in the README).
- Step 9 (0.5.0): empty pixel layers have no canvas (doc.js Layer: canvas / ctx getters, empty, cw / chh, Layer.lazyAllocs); compose, material maps, save, thumbnails, mirror, duplicate, pick and resize skip them; history keeps before = null for them. Checked by `--selftest=releasetest`.
- Step 6 (0.5.0), as built: selections carry _bb (alpha > 0 box: combineSel, partMask, maskFromAlphaArray, invertMask, morphMask; selBox() scans any other canvas once); Fill, Stroke, Delete, Paint Bucket, Gradient and Shape undo only the selection / part box + 2 px; fillThrough fills only that box for Normal-blend colour and untransformed-pattern fills (a transformed pattern, another blend mode or the transparency lock keep the full-size fill, which rounds differently in a box); the free transform keeps no base copy and no snapshot while floating and takes its undo rectangle at commit. Not built: cropped selection snapshots in history.
- Not done: step 10 (parking the hidden face) and steps 11 and 12 (Phase C), left for after 0.5.
- Differences from the text below:
  - step 2: the view keeps the below / above composites between strokes in both modes and frees them 5 s after the last live frame; the stroke scratch of the symmetry slot is freed by the idle timer, not after every stroke;
  - step 4 (d): templates are decoded at full size with createImageBitmap and closed at once (no resized decode);
  - step 4 (b): partStats still makes one pass inside the silhouette box (it needs each part's centre of mass);
  - step 7: one map at a time lowers the export peak but makes export slower on weak hardware (about 6.5 s to 10 s without a GPU on the reference document).
- Measured on the reference document, Hafif mode without a GPU, committed memory of all processes: at rest 1120 -> 836 MB, export peak 1462 -> 946 MB, open peak 1480 -> 1113 MB.
- Found by the fuzz test and fixed: the closed document stayed alive on the home screen through the layers panel.

Written on 2026-12-10 by a design panel (three independent studies and a judge) after reading the code of that day.
It is a plan, not a measurement: every number below is an estimate from the code until the measurement harness of step 0 confirms it.
Reference document: AK-47, 5120 x 1530 px per side, two sides, 10 pixel layers per side (3 with masks), a selection, 25 undo steps, 3D closed.

## Iris memory, round 2: the single plan (checked against the code as of 2026-12-10)

Units: F = 31.3 MB (one AK-47 RGBA bitmap at full size, 5120 x 1530) and H = 7.8 MB (the same at half size). I re-read doc.js, history.js, paint.js, view.js, perf.js and the relevant parts of app.js as they are now. Several fixes the first plan proposed have already landed in the working tree:
- the stroke backup is the layer itself (paint.js:24);
- mreg and texreg are merged (paint.js:96-97);
- t.mask = t.id (doc.js:72);
- the overlay is built without a temporary canvas (view.js:57);
- view caches are dropped on a document switch (view.js:63);
- the marching-ants buffers are dropped when there is no selection (view.js:95);
- the export scratch is freed when k > 1 (doc.js:218).

**Where the memory goes today (reference document)**
- Full size, Normal mode: about 47 document-size bitmaps at once (1.47 GB), plus about 0.77 GB of undo history, plus up to about 0.19 GB of decoded template images, plus base64 strings. That is about 2.5 GB.
- After a "Diğer yüze aynala", up to about 0.8 GB more is held by history and never counted.
- Half size, Hafif mode: about 51 half-size bitmaps (0.40 GB) plus about 0.19 GB of history. That is about 0.6 GB.
- Layer pixels and masks are only about a third of this. The rest is overhead: caches, scratch canvases, double undo copies, template copies.

**The plan, in order**
- **Phase A (steps 0-8, about 43 h, low to medium risk):** remove the overhead without touching the layer model. Steady state goes from about 2.5 GB to about 1.2 GB at full size, and from about 600 MB to about 300 MB in Hafif. The transform peak roughly halves, the export peak drops by about 94 MB in both modes, and the open-project peak drops by up to about 0.8 GB (full) or 0.2 GB (half).
- **Phase B (steps 9-10, about 26 h):** empty layers cost nothing, and the face you are not looking at is parked as PNG Blobs on PCs under 8 GB. Hafif comes down to about 180 MB.
- **Phase C (steps 11-12):** only runs if the measurements after Phase B still demand it. It holds compressed cold history and bounding-box layers.

**Tiled layers: not worth doing in this code base.**
- The AK-47 silhouette's bounding box covers 93.5% of the canvas, while its 256 px tiles cover 52.5%. Averaged over the 97 templates it is 95% versus 60%. So tiles beat a bounding box only on whole-gun layers, and only by about 40%.
- After Phase B that is worth about 20-25 MB in Hafif and about 100 MB at full size.
- The cost: 60-90 h, scaling seams in the screen, 3D and k=2 export paths, about 60 draw calls per layer per composite on integrated GPUs, and every style, filter, wand, float and export still materializes a full-size copy, so peaks do not change.

## Where the memory goes

| What | Size | Evidence |
|---|---|---|
| Pixel layer canvases: 10 per side, both sides, full size even when empty | 20 units = 626 MB full / 157 MB half | doc.js:32 Layer constructor canvas(w, h) for every pixel layer. Also allocated by doc.js:92/95 initBlank ('Katman 1' is empty on both sides), app.js:165 addLayer, app.js:202 mirroredCopy, doc.js:279 deserialize. |
| Layer masks: 3 per side, full size; a new mask is a full white canvas | 6 units = 188 MB full / 47 MB half | doc.js:37 Layer.addMask; app.js:186 S.addMask; app.js:204 mirroredCopy |
| Per-layer masked cache ly._masked, one full-size canvas per masked layer, never released | 6 units (3 on the face shown + 3 once the other face is shown, flattened or sampled) = 188 MB full / 47 MB half | doc.js:161-166 maskedSrc. Reached through composeNodes from the 'all' cache rebuild, flattenFace, the eyedropper (app.js:150 composes the whole face just to read n x n pixels) and the 3D preview. It stays after 'Maskeyi sil' or 'Maskeyi uygula' (app.js:190/192), because maskedSrc then returns early and never clears it. |
| Undo history (25 steps; mix: 12 strokes of 1200 x 400 at full size, 5 selection steps, 4 fills, 2 moves, 1 layer delete, 1 new layer) | About 765 MB full / 191 MB half. Selections alone take 10 units but are counted as 5. | history.js:25 and 29 keep a BEFORE and an AFTER copy (bytes r.w*r.h*8).  Whole-layer snapshots (beginPixels with no rect): tools.js:218/232/256, app.js:254 (float), 374/377/508, adjust.js:77/83, app.js:191/192.  Selections: pushSel (app.js:142-143) clones before and after, counts W*H*4, and clones again on every undo/redo. This is needed only because combineSel draws into face.sel in place (paint.js:130-131).  Group move keeps 2 full copies per item (app.js:243/246).  Budget: perf.js:7-8 (900 / 200 MB), the same on a 4 GB PC. |
| History that is held but counted as 0 bytes | Worst case after 'Diğer yüze aynala' plus painting every layer: 13 + 13 units = 814 MB full / 204 MB half. Each layer delete adds 1 unit plus its mask. | app.js:159 layerItem and app.js:160 structural report bytes: 0.  mirrorSide (app.js:324-328) keeps two things alive: - the replaced face (`before`); - `nl`, the first mirror copies. syncMirror (app.js:335) later swaps these for NEW Layer objects, so history keeps stale copies.  Mask delete reports bytes: 0 (app.js:190). |
| Stroke and float scratch canvases Stroke._c, kept for the life of the app | buf + live + mreg (when there is a selection) + fill + floatLive = 5 units = 157 MB full / 39 MB half. Face symmetry adds 3 more. Clone and smudge are 4 MB each. | paint.js:22, 97, 109 and 182; app.js:269. Stroke.release() exists (paint.js:45) but nothing calls it. |
| View composites | Normal mode, full size: all + below + above + ov = 4 units = 125 MB. Hafif, half size: all + ov = 2 units = 16 MB. | view.js:47 cached() is used for 'all' (view.js:77), 'below' (83) and 'above' (85), plus the ov overlay (view.js:55). In Normal mode below and above stay after the stroke. Hafif drops them on the first frame without a stroke (view.js:77), but it only drops the reference (it does not set width = 0), so the memory waits for GC. invalidate() and the document switch (view.js:41/63) do the same. |
| Template data | Full size: t.outside 2 units + idData (Uint32, CPU) 2 units = 125 MB, plus 6 decoded id/lines/shade Images of about 188 MB (Blink image memory, purgeable; to be measured). Half size: id, lines and shade half-size canvases 6 + outside 2 + idData 2 = 10 units = 78 MB. | doc.js:64 decodes 3 images per side. doc.js:67 makes the half-size canvases, including shade, which is off by default. doc.js:69 builds idData at 4 bytes per pixel, although AK-47 has 34 part colours and no template has more than 182. doc.js:73 builds t.outside, whose only reader is view.js:57. |
| Compose scratch tmpCache | acc0 = 1 unit (31 MB full / 8 MB half) whenever any mask exists (masks force the non-simple path). Layer styles add 4-10 units. | doc.js:105 tmp(): the key ignores the size. acc0 is therefore re-allocated every time it alternates between document size (cached rebuild), screen size (painting on a masked stack, view.js:81) and n x n (the eyedropper, app.js:150). At more than 48 entries it calls clear(), which only drops references. |
| Selection and marching ants | face.sel: 1 unit (31 / 8 MB). Ants: 3 screen-size canvases, about 25 MB at 1080p. | paint.js:134/135/161; view.js:161 |
| Saved-PNG base64 strings on every layer and mask (renderer V8 heap), also on layers that only history holds | Estimated 30-80 MB full / 8-20 MB half | doc.js:262 ly._png / ly._maskPng |
| Transient peaks (what kills a 4 GB PC) | - Free transform: about 7 units = 219 MB full / 55 MB half. - Export: about 6 FULL-size units = 188 MB in BOTH modes. - Part select: about 2 units. - Project open: up to 26 decoded layer and mask images lingering until GC (up to about 800 / 200 MB). - Live mirror: 1 new unit per changed layer on every sync. - Every readPixels: 1 copy canvas plus the ImageData. | - Free transform: app.js:251-254 (cutOut content, base clone, maskBBox read-back copy plus ImageData, sel0 clone, whole-layer tok) and app.js:269 floatLive. - Export: app.js:589-592 (col + mtl + hei + emi + materialMaps t + blurMap t), because Hafif also exports at full template size. - Part select: paint.js:161 (canvas + full ImageData). - Project open: doc.js:281-282 imageFromBytes per layer and mask. - Live mirror: app.js:335. - readPixels: util.js:18 never releases its copy. |

## Steps

### 0. Measurement harness: an exact bitmap ledger, per-process and GPU counters, and a fixed reference scenario

**How.** **Ledger.** util.js canvas(w, h, tag = 'misc') adds every canvas of 0.5 Mpx or more to a Set of WeakRef with its tag: layer, mask, sel, hist, scratch, view, tpl, tmp, export, 3d. memLedger() drops dead refs and sums w*h*4 per tag over canvases with width > 0. history.js snap() and util.readPixels go through canvas() with tags 'hist' and 'tmp'. doc.js exports scratchStats() for the tmpCache and rfCache bytes.

**Test-only switches (SELFTEST only).**
- main.js: app.commandLine.appendSwitch('js-flags', '--expose-gc').
- A new ipc 'sys:gpumem' runs typeperf once: "\GPU Process Memory(pid_<gpuPid>*)\Shared Usage" and "Dedicated Usage", with the pid taken from app.getAppMetrics(). If the counter name is localized, fall back to Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory.
- preload.js exposes it as api.sys.gpumem.

**memtest.js (new self-test mode, --selftest=memtest).** It builds the reference deterministically on AK-47. Per side:
- Zemin, 3 part fills, 1 camo pattern fill, 3 strokes, 1 text layer, 1 empty layer;
- masks on 3 layers, each with a black stroke;
- a lasso selection;
- the fixed 25-step mix (12 strokes, 5 selection operations, 4 fills, 2 moves, 1 layer delete, 1 new layer).

It visits R, comes back to L, and prints '[mem] RESULT {json}' at each checkpoint of the protocol.

**tools/mem-run.mjs (new).** A copy of the perf-run.mjs spawn loop with --selftest=memtest, for the configurations gpu-normal, gpu-hafif, igpu-normal, igpu-hafif and nogpu-hafif, 3 runs each, reporting the median.

**Files.** util.js, history.js, doc.js (export only), main.js, preload.js, app/renderer/js/memtest.js (new), tools/mem-run.mjs (new)

**Saving.** 0 / 0. It is the yardstick for every step.

**Effort.** 5 h

**Risk.** None for users: the ledger only holds WeakRefs, and gc() and typeperf exist only in SELFTEST builds. typeperf takes about 1 s per call, so it is used only at checkpoints.

**Test.** The ledger for the reference must match the whereMemoryGoes table within 5%: about 47 F at full size and about 51 H at half size, without history. Store each run's JSON as the baseline.

### 1. Remove the per-layer masked cache ly._masked

**How.** In doc.js maskedSrc() no longer stores anything on the layer. Two cases:

**Full-resolution or export compose** (xf == null, or xf[3] set). Draw src into the shared tmp('m' + key, src.width, src.height) and apply destination-in with the mask. The key is the drawStyled key ('a'/'b'/'c' + depth), so nested and clipped uses never collide; the result is consumed at once by drawStyled. Exports keep exactly today's operation order, so they stay byte-identical.

**Screen compose** (xf set, not export, unstyled layer). Draw the layer scaled into a screen-size tmp('ms' + key, tw, th), then destination-in drawLayerImage(mask, xf), the same way group masks already work (doc.js:182). Styled masked layers keep the full-resolution path.

Also:
- delete every ly._masked;
- the live masked layer now costs 2 screen-size draws per frame instead of 2 full-resolution draws;
- the eyedropper (app.js:150) now allocates nothing at document size.

**Files.** app/renderer/js/doc.js

**Saving.** 188 MB full / 47 MB half (6 units). It also stops the leak after a mask delete or apply.

**Effort.** 3 h

**Risk.** Low.
- Each rebuild of the 'all' cache does 2 extra document-size draws per masked layer, but only after a change: about 2-4 ms each at full size on an integrated GPU, a quarter of that at half size.
- On screen, masking after scaling differs from scaling after masking only in sub-pixel edge filtering.
- Exports, 3D maps and flatten at k=1 or k=2 use the full-resolution path, so they stay identical.

**Test.** Self test:
- flattenFace hashes at k=1, k=2 (Hafif export) and k=0.4 (3D) on a document with masked, clipped-on-masked, grouped-masked and styled-masked layers must equal golden hashes recorded before the change (k=1 and k=2 exactly).
- Ledger tag 'layer-cache' = 0.
- Delete a mask, then gc(): ledger unchanged.
- perftest fpsPaint on a masked layer must be at least as high as before.

### 2. Release discipline: free temporaries at once and give back scratch canvases when idle

**How.** **The rule.** util.js release(...cs) sets c.width = c.height = 0. Release only locals, or canvases owned by a cache or a history item. Never release anything reachable from doc.faces, tpl, S.live, S.float, S.clip or maps3d.

**Transients released at once:**
- util.readPixels: its copy;
- paint.js morphMask: the intermediate canvases;
- app.js: cutOut results in beginFloat, copySel, selectionCrop, layerViaCut and layerMerge; strokeSel ring, outer and inner (the morph results only);
- tools.js: the gradient t, shape t and bucket t2;
- adjust.js: the processed and viaPixels intermediates;
- blurMap: its t;
- doc.js materialMaps: its t.

**Stroke scratch:**
- 'fill' at the end of fillThrough;
- 'floatLive' in commitFloat and cancelFloat;
- slot '2' and 'mreg' + slot after Stroke.end;
- buf and live through an idle timer in app.js: Stroke.release() after 5 s (Hafif) or 30 s (Normal) with no S.live, S.float or pointer down. The buf._used === undefined path (paint.js:26) already clears a fresh buffer.

**doc.js tmp():**
- key = name + '|' + w + 'x' + h, which ends the acc0 re-allocation churn;
- a Map kept in LRU order with byte accounting against PERF.tmpBytes (Normal 192 MB, Hafif 48 MB);
- eviction and clear() call release;
- new export releaseScratch() for tmpCache and rfCache, called by the same idle timer.

**view.js:**
- invalidate(), the document switch and the Hafif drop release the old 'all', 'below', 'above' and 'ov' canvases instead of only dropping them;
- in Normal mode, below and above are released 3 s after the last live frame.

**Files.** util.js, paint.js, doc.js, view.js, app.js, tools.js, adjust.js

**Saving.** At rest: stroke scratch 157 / 39, plus below and above 63 / 0, plus acc0 31 / 8. Total about 251 MB full / 47 MB half.
Peaks: GC-lag garbage disappears, about 60-250 MB less at full size (15-60 MB at half) during fills, selections, transform and export.

**Effort.** 5 h

**Risk.** Low to medium. Releasing a canvas that is still referenced draws nothing (a blank preview or layer), hence the strict ownership rule. The first stroke after idle allocates and clears 2 canvases (a few ms).

**Test.** Self test:
- For fill, gradient, shape, wand, part select, transform commit, merge and export: the ledger count and MB return to their pre-operation values WITHOUT gc().
- After pool.flush() / 12 s idle: ledger 'scratch' and 'tmp' = 0.
- A stroke after idle gives the same pixel hash as the same stroke before idle.
- perftest fpsPaint stays within 5%.

### 3. Undo history: one copy per step, copy-on-write selections, honest byte counts, a budget that follows RAM

**How.** **history.js endPixels** keeps only before. Because the history is linear, the layer rectangle holds exactly the state on the other side of the item:
- undo(): aft = snap(layer, r); put(before); release(before); before = null.
- redo(): the same with the roles swapped.
- bytes = r.w * r.h * 4.
- Items get drop(), which releases what they hold; History calls it in trim() (shift and pop), when push() truncates the redo tail, and in clear().

**Selections become immutable (paint.js combineSel never draws into face.sel).**
- add: draw face.sel source-over onto the new shapeMask.
- int: shapeMask destination-in face.sel.
- sub: cloneCanvas(face.sel), then destination-out the shape.
- The result becomes the new face.sel.

**app.js:**
- selSnap(f) = f.sel (no clone);
- pushSel stores references, and undo/redo assign them with no cloneCanvas;
- bytes = W*H*4 only when before is not null;
- 'Silahı seç' references tpl.mask instead of cloning it;
- commitFloat (app.js:278-279) stores references;
- 'Maskeyi seç' and 'Saydamlığı seç' still clone, because masks and layers are mutable;
- endGroupMove keeps only the snaps and swaps on undo/redo the same way, bytes = items x W x H x 4.

**Honest bytes:**
- layerBytes(L) = canvas + mask;
- structural(), layerItem() and mirrorSide count the layers present on only one side of before/after;
- mask delete counts the mask, and 'Maskeyi uygula' counts pix plus the mask.

**Budget.** perf.js gains setHistBudget(totalmem): PERF.histBytes = min(mode cap, max(96 MB, totalmem x 3% in Hafif or x 6% in Normal)). It is called wherever applyMode runs with S.sys (initPerf, setPerfSetting). On a 4 GB PC that gives about 120 MB in Hafif and about 245 MB in Normal.

**Files.** history.js, paint.js (combineSel), app.js (selSnap, pushSel, applySel, setSel, commitFloat, endGroupMove, structural, layerItem, mirrorSide, maskOp, selGun), perf.js

**Saving.** For the reference mix:
- pixel items 421 -> 210 MB;
- selections 313 -> 157 MB;
- total -367 MB full / -92 MB half.

Up to 814 / 204 MB of retention that was counted as 0 (mirrorSide, layer delete) now falls under the budget. On a 4 GB PC the budget itself caps history at about 120 MB (Hafif) or about 245 MB (Normal).

**Effort.** 7 h

**Risk.** Medium.
- If anything wrote a layer outside history between commit and undo, redo would now return that state instead of the original 'after'. I checked the paths: syncMirror replaces mirror layers (and after step 5 rewrites only linked mirror targets, which never have their own pixel items while linked), filter previews draw into S.live, and renderText only runs inside committed operations.
- Any future in-place write to face.sel would corrupt history. Today the only one is paint.js:130-131; grep 'sel.getContext' in review.
- Fewer undo steps on small PCs is an accepted trade-off.

**Test.** New self test. For each operation (stroke, erase, bucket, part fill, gradient, shape, text edit, filter, mask invert, mask apply, Delete, group move, transform with a selection, selection new/add/sub/int, layer delete, merge, mirrorSide):
- hash flattenFaceAlpha before and after, and the selection hash;
- undo all and compare in reverse, then redo all and compare forward;
- jump(0) and jump(n), repeated 3 times.

Also:
- Ledger 'hist' MB equals the sum of item.bytes within 1%.
- After mirrorSide, the last item's bytes are at least 10 x W x H x 4.
- With PERF.histBytes forced to 3 units, 3 fills plus a mirrorSide trim the oldest steps and undo still works.

### 4. Lean templates: no outside canvas, a 1-byte part map, shade only when shown, a resized decode in Hafif

**How.** **(a) Drop t.outside.** view.js overlayImg:
1. fillRect the stage colour at globalAlpha 0.8;
2. destination-out drawImage(t.mask) at alpha 1;
3. draw the lines as today.

The result is the same alpha, 0.8 x (1 - a). Delete doc.js:73 and 'outside' in blankTemplates, and remove 'outside' from the key list at selftest.js:269.

**(b) Part index instead of idData.** loadTemplates makes one pass over the read-back words and builds:
- t.part: Uint8Array(W*H), 0 = outside (Uint16Array if a template ever has more than 255 colours);
- t.pal: the colour of each part;
- t.pbb: bbox and pixel count of each part;
- t.bbox: the silhouette bbox.

Callers:
- paint.js partMask loops only over t.pbb[k] and puts a bbox-sized ImageData at (x, y), instead of a W x H ImageData;
- partStats (app.js:635) becomes O(parts) from t.pbb;
- splitByParts (app.js:695) uses t.part;
- placeImage (app.js:293) uses t.bbox instead of maskBBox(tpl.mask), which avoids a full read-back;
- selftest.js lines 21, 142, 144, 269, 270 and perftest.js line 21 change to t.part[i].

**(c) Shade on demand.** shade is loaded only while view.opts.shade is on (doc.ensureShade(s), a lazy promise, with a redraw when it arrives). In Hafif it is released when the option goes off.

**(d) Hafif decode.** Decode with createImageBitmap(blob, { resizeWidth: W, resizeHeight: H, resizeQuality: 'pixelated' for id, 'high' for lines and shade }), draw into the canvas, then close(). If the id hash differs from today's nearest-neighbour drawImage, use createImageBitmap at full size plus drawImage plus an immediate close() instead.

**Files.** doc.js, view.js, paint.js, app.js (partStats, splitByParts, placeImage), selftest.js, perftest.js

**Saving.** - Full: outside 63 + idData 47 = 110 MB, plus up to 63 MB if Blink keeps the decoded shade images resident.
- Half: outside 16 + idData 12 + shade 16 = 44 MB.
- Hafif open peak: about 190 MB lower (the full-size decodes no longer linger).

**Effort.** 5 h

**Risk.** Low for (a), (c) and (d). Medium for (b), because it touches selftest.js and perftest.js, which others are editing: land (b) as its own commit.

**Test.** Self test:
- The overlayImg hash at the two stage colours equals golden within 1 LSB.
- partMask at 10 gun points equals the old colour-based mask (hash).
- PARCALAR names for AK-47 and the 5 knives are unchanged.
- Part counts from splitByParts are unchanged on ak47 and 3 more templates.
- Ledger 'tpl' matches the expected values.
- memtest open-peak sample in Hafif.

### 5. Live mirror updates the mirrored layers in place

**How.** app.js gets mirrorInto(n, L):
- **Pixel layers:** setTransform(1, 0, 0, 1, 0, 0), clearRect, translate(W, 0), scale(-1, 1), drawImage(L.canvas).
- **Text layers:** copy and mirror the text the way mirroredCopy does, then renderText(n).
- **Masks:** if L.mask and n.mask both exist, redraw it flipped. If only L.mask exists, n.addMask(false) and draw. If only n.mask exists, release it and set n.mask = null.
- Then n.touch().

syncMirror (app.js:335) calls mirrorInto when n exists with the same kind and size. mirroredCopy is used only for new layers or a changed kind. n keeps its identity, so the `nl` array in the mirrorSide history item stays the live objects instead of stale copies.

**Files.** app/renderer/js/app.js

**Saving.** - Transient: 1 unit less per changed layer on every sync (31-94 MB full / 8-23 MB half of peak), and less GC jank.
- Retained: up to 13 units (407 MB full / 102 MB half) of stale first mirror copies that mirrorSide's history kept after painting.

**Effort.** 2.5 h

**Risk.** Low. After undo and redo of mirrorSide, the mirror layers show the current mirrored content, which is the intended live-mirror behaviour.

**Test.** Self test:
- mirrorSide, then 10 strokes on L, then wait 300 ms: the R layer objects are === the ones in the history item, and their hashes equal flipped L.
- Ledger count stays flat over the 10 strokes.
- Undo and redo of mirrorSide restore the right faces (hash).
- Text stays readable (re-rendered, not flipped).

### 6. Tight undo rectangles, cropped selection snapshots, and a transform without full copies

**How.** **Selection bounding boxes.** Every selection canvas carries c._bb, which is valid because selections are immutable since step 3:
- maskFromPath: path bounds plus feather;
- partMask: t.pbb;
- floodMask: tracked in its loop;
- combineSel: union or intersection of the operand boxes;
- invertMask and morphMask: the full canvas, or the box +/- r;
- unknown: maskBBox once, then memoized.

**Tight rectangles.** history.js adds alphaBBox(c) (alpha > 0, for feathered edges) as a fallback.
- bucket and part fill (tools.js:232): beginPixels(L, part or selection box + 2 px);
- fill and selection stroke (app.js:374/377), Delete (app.js:508), gradient (tools.js:218) and shape (tools.js:256): the selection box + 2 px when there is a selection; shape without a selection uses the path box + line width;
- fillThrough draws into a canvas the size of the mask box, translated, so the full-size 'fill' scratch is gone;
- anything unknown stays whole-layer, never smaller.

**Selection items are one-copy and cropped.**
- push: store crop(before to before._bb) as { c, x, y } and release the full before canvas if it is no face's sel and is selection-owned (c._own; never tpl.mask);
- undo: aft = crop(face.sel); face.sel = expand(stored), which allocates W x H and draws the crop;
- redo: the reverse.

**Float (app.js:249-283).**
- content is released right after img is cropped from it;
- no base clone: updateFloat draws L.canvas, then destination-out F.sel0 (or clears bb when there is no selection), then drawFloat;
- F.sel0 = face.sel by reference;
- no F.tok at begin; commitFloat calls beginPixels(L, bb U bbox(floatCorners(), or the warp/distort control points) + 2 px) just before writing, because L is untouched while floating.

**Files.** history.js, paint.js (partMask, floodMask, fillThrough, combineSel, maskFromPath, morphMask), tools.js (bucket, gradient, shape), app.js (fill, strokeSel, Delete key, pushSel, beginFloat, updateFloat, commitFloat)

**Saving.** History after step 3:
- fills 125 -> about 25 MB;
- moves 63 -> about 19 MB;
- selections 157 -> about 39 MB (assuming selections cover about 25% of the canvas);
- total about -262 MB full / -65 MB half.

Peaks: transform 7 -> 3 units (-125 / -31 MB), part fill -1 unit.

**Effort.** 8 h

**Risk.** Medium. A rectangle that is too small leaves pixels behind after undo. Mitigations:
- alpha > 0 boxes plus a 2 px margin;
- the warp/distort box comes from the control points, since a Bezier patch stays inside them;
- 'unknown' always means the whole layer.

**Test.** Self test, hash before, after, undo and redo, for:
- a part fill;
- a feathered-selection fill;
- a bucket fill with a selection;
- moves with and without a selection;
- rotate, distort and warp;
- a text edit;
- Delete;
- a shape with a thick stroke at the document edge;
- selection add/sub/int with undo and redo.

Also: the part fill's bytes must be < 0.3 x W x H x 4, and the memtest transform-peak sample.

### 7. Export one map at a time; the 3D update draws straight into its maps

**How.** **doc.js:** materialMap(doc, s, k, kind, out = null) builds one of mtl, hei or emi with one shared scratch t, which it releases. materialMaps stays as a wrapper so other callers keep working. flattenFace gains an optional out canvas.

**app.js exportMaps, per side:**
1. col: write skin, then blurMap(col): write, release; release col.
2. Then mtl, hei and emi one by one: compute, fullSize, write, release.
3. releaseScratch() after each side.

**update3d and update3dLive** draw straight into maps3d[s].color, mtl, hei and emi, so no col or mm temporaries are made.

**Files.** doc.js, app.js (exportMaps, blurMap, update3d, update3dLive); roblox.js if it calls materialMaps

**Saving.** - Export peak: about -94 MB in BOTH modes (6 -> 3 full-size units; Hafif exports at full size).
- 3D: -25 MB full / -6 MB half per side per refresh (0 for the reference, where 3D is closed).

**Effort.** 3 h

**Risk.** Low. The layer stack is walked 3 times instead of once (small CPU cost, the same GPU draws in total).

**Test.** Self test: export into a temp folder and compare the decoded hashes of all 10 PNGs with golden files written by the build before the change. memtest export-peak sample (every 100 ms).

### 8. Opening and saving without lingering decodes and pinned base64 strings

**How.** **deserialize.** Decode each layer and mask with bmp = await createImageBitmap(new Blob([b64ToBytes(l.png)], { type: 'image/png' })), drawImage with high quality, then bmp.close(). Set l.png = l.mask = null as each one is consumed, so the parsed strings become collectable one by one.

**serialize** caches ly._pngBlob and ly._maskBlob (from toBlob) instead of base64 strings. When the JSON is built, each Blob becomes base64 natively with FileReader.readAsDataURL (strip the prefix), per layer, and is dropped right after. Layers that leave every face (structural removal, mirror replacement) lose their Blob cache.

The file format and older readers are unchanged.

**Files.** doc.js (serialize, deserialize), util.js (blobToB64)

**Saving.** - Steady: 30-80 MB full / 8-20 MB half leave the renderer heap (Blob storage lives in the browser process and can page to disk).
- Open peak: up to about -800 MB full / -200 MB half (26 lingering decoded images).

**Effort.** 4 h

**Risk.** Low to medium. createImageBitmap must give the same premultiplied pixels as Image for PNG (checked by hash). Autosave spends a few ms per unchanged layer on readAsDataURL: measure it, and the budget is 150 ms per autosave on the weakest PC.

**Test.** Self test:
- save, reopen and compare hashes of all layers and masks;
- open a file written by the previous version;
- autosave twice: the second run calls toBlob only for changed layers;
- crash recovery.

memtest: open-peak and save-peak samples.

### 9. (Phase B) Empty layers have no canvas until something is painted

**How.** doc.js Layer:
- _c = null for pixel layers;
- get canvas() and get ctx() allocate on first access (the safe default for every writer) and count the call site in test builds;
- set canvas(c) and set ctx (resize, app.js:848);
- get empty().

Readers skip empty layers without touching .canvas:
- the composeFace fast path and composeNodes render (an empty clip base skips its clip group);
- materialMap content;
- serialize (png: null, which deserialize already handles);
- mirroredCopy, layerDup and mirrorInto copy them as empty;
- pickLayerAt and hitText return false;
- Stroke: when the layer is empty, live is cleared instead of copied.

history.js beginPixels and pixelsFromBackup use layer.w and layer.h, and keep before = null for an empty layer (put(null) is a clearRect).

**Files.** doc.js, history.js, paint.js (Stroke constructor), app.js (mirroredCopy, layerDup, pickLayerAt, hitText, resize), ui.js (thumbnails)

**Saving.** 63 MB full / 16 MB half in the reference (1 empty layer per side), plus 31 / 8 MB for every new layer until it is painted.

**Effort.** 4 h

**Risk.** Medium-low. A reader that touches .canvas only allocates (correct, but wasteful); the call-site counter finds those readers.

**Test.** Self test:
- After newDoc, 'Katman 1' is empty on both faces and the ledger has no canvas for it.
- Paint, undo, redo, save and reopen: hashes match.
- The allocation counter is 0 for the standard memtest flow.
- A project with png null opens in the old version too, because it checks if (l.png).

### 10. (Phase B) Park the face not shown as PNG Blobs on PCs under 8 GB

**How.** **pixstore.js (new):** toBlob(c), and restore(blob, w, h) via createImageBitmap, drawImage and close().

**Parked layers.** A Layer gains a parked state: _c = null, plus _blob (and _maskBlob) for its current rev.

**When to park.** An idle job parks the face being left 1.5 s after setSide: all its layers, masks and face.sel. Parking is on when PERF.park is set (Hafif, or totalmem < 8 GB). It never runs while S.live or S.float is set, during an export, or while the 3D panel is open.

**Mirror.** While the mirror target is parked and 3D is closed, syncMirror only marks ln.dirty. The gates below unpark first and then sync.

**Async gates:**
- setSide awaits unpark and shows a toast if it takes more than 150 ms;
- exportMaps unparks a side, exports, and parks it again;
- toggle3d unparks before update3d(true);
- serialize uses the Blobs directly (no re-encode);
- copyLayerToOtherSide awaits unpark;
- turning face symmetry on unparks and blocks parking while it is on;
- S.cmd undo/redo and S.histJump await unpark of item.sides. S.commit tags each item with the current side, and cross-face operations add the other side.

A synchronous access to a parked canvas (the step 9 getter) logs 'PARK MISS' with the stack, and the self test fails on it.

**Files.** pixstore.js (new), doc.js (Layer), app.js (setSide, syncMirror, scheduleMirror, exportMaps, toggle3d, update3d, S.commit, S.cmd, S.histJump, copyLayerToOtherSide), tools.js (face symmetry), history.js (item.sides), perf.js (park flag)

**Saving.** 407 MB full / 102 MB half (13 units of the other face). Layers that only history holds after a layer delete or mirrorSide can be parked too: up to 407 / 102 MB more.

**Effort.** 22 h

**Risk.** Medium-high.
- A side switch takes about 0.5-1.5 s at full size and 0.2-0.4 s at half size.
- A missed gate shows a wrong picture.
- Ship it for Hafif only first, behind PERF.park, then enable it below 8 GB once a release has run clean.

**Test.** Self test with PERF.park forced and delay 0:
- paint L and R, switch L -> R -> L: every layer hash equals its pre-park hash;
- the export equals an unparked export (hashes);
- undo of a symmetry stroke and of 'Diğer yüze kopyala' while parked;
- mirrorSide plus 5 strokes, then switch: R equals flipped L;
- save and reopen;
- the PARK MISS count must be 0.

memtest: -13 units 2 s after a switch.

### 11. (Phase C, gated) Pack cold history into PNG Blobs

**How.** Do this only if the after-Phase-B memtest on the 4 GB profile shows history above 20% of the steady total.
- Items 3 or more steps from pos are packed in idle time through pixstore, and their canvases are released.
- History gains undoAsync, redoAsync and jumpAsync, which await unpack and run serialized on one promise chain.
- The sync undo() throws on a packed item, so the self test catches any caller that skipped the gate.
- Item.bytes becomes the Blob size once packed.

**Files.** history.js, app.js (S.cmd, S.histJump, fresh-adjustment cancel), pixstore.js, selftest.js

**Saving.** After steps 3 and 6 history is about 137 MB full / 34 MB half, so this saves about 110 / 27 MB.

**Effort.** 7 h

**Risk.** Medium: async undo (a double Ctrl+Z, the history panel jump). Undoing an old step waits 50-150 ms.

**Test.** 25 mixed steps, then idle: at least 20 items are packed. jump(0) and jump(25) give matching hashes. 5 undo commands fired without awaiting give the same state as 5 sequential undos.

### 12. (Phase C, gated) Bounding-box layers: a canvas the size of the painted box plus an offset

**How.** Do this only if both hold:
- the census of real .kskin projects shows a median layer bbox below 50% of the document;
- Hafif steady state is still above 250 MB after Phase B.

**Design.** A Bits class behind Layer: { W, H, r, c, def } with drawTo(g, xf), ensure(rect) (64 px aligned, a 2 px transparent border), snap/put, toCanvas(), mirrored(), clone(), translate() and readPixel(). The canvas getter falls back to a full-size 'promotion', counted in test builds.

**Masks** get def = 255 (white): they must be clipped to r before a destination-in, because canvas destination-in, source-in and copy are unbounded.

**Files.** Keep writing full-size PNGs for old readers, and add rect, maskRect and maskDef fields.

**Conversion.** Convert, in this order: compose, Stroke, history, fillThrough, renderText, mirror and duplicate, deserialize, then filters with their reach margins, merges and the float.

**Files.** doc.js (Bits, Layer, compose, serialize, deserialize), paint.js, history.js, app.js, tools.js, adjust.js, view.js, ui.js, selftest.js

**Saving.** On the face shown (after step 10): about 250 MB full / 63 MB half. About double that without parking.

**Effort.** 50 h

**Risk.** High: about 60 call sites, the unbounded composite operators, filter and style growth beyond the box, and the file format.

**Test.** Run with a debug flag that forces dense layers: A/B byte comparison of flattenFace at k = 1, 0.4 and 2, and of materialMaps. Promotions must be 0 in memtest. Save and reopen in both formats.

## Measure first

- Run step 0 on the current tree for gpu-normal, gpu-hafif, igpu-normal, igpu-hafif and nogpu-hafif (3 runs each, median). Check that the ledger matches the whereMemoryGoes table within 5% (about 47 F at full size and 51 H at half size, without history) before trusting any number below.
- Does width = height = 0 free memory at once? Allocate 10 document-size canvases, draw into them, then release 5 with width 0 and drop 5 without releasing. Read the GPU-process Shared and Dedicated counters, mem().gpu and mem().private immediately and 10 s later. If the explicit release is not immediate, step 2's idle timer also needs a settle and the savings show up late.
- Where canvases are counted: run the same allocation on --igpu and on --nogpu. Software canvases land in the renderer, accelerated ones in the GPU process as shared system memory. Find out whether api.sys.mem() (working set and private bytes) sees the integrated-GPU allocations at all. If it does not, the GPU counter is the ground truth for the 4 GB target.
- Does Electron 45 still stop accelerating new 2D canvases after a global GPU-memory budget? This was claimed (about 400 MB) but is not provable from this code. Allocate canvases in 1-unit steps and time a full-size drawImage on each new one: a jump to CPU timing marks the limit. If it exists, step 2 matters for speed too.
- Are the decoded full-size template Images (id, lines, shade) resident after load and after 60 s idle? Measure with shade on and off. This fixes the real saving of step 4 (c) at full size (0 to 63 MB).
- Pixel equality of a createImageBitmap resize ('pixelated') of id_L.png against today's nearest-neighbour drawImage in Hafif. This decides step 4 (d).
- Offline census of real .kskin projects (new tools script, pure Node and zlib, as the first engineer did for the template maps): per layer bbox fraction and 256 px tile occupancy. This is the gate for step 12. Template result already known: AK-47 cover 28%, bbox 93.5%, tiles 52.5%; average over the 97 templates 37% / 95% / 60%.
- The real history mix: log S.hist.items labels and bytes in a real session, to confirm the 12 strokes / 5 selections / 4 fills / 2 moves assumption behind steps 3 and 6.
- Timing on the weakest machine: readAsDataURL of all cached Blobs per autosave (step 8), PNG decode of 13 layers per side switch (step 10), and one full-size readPixels plus alpha scan (maskBBox fallback, step 6).

## Notes

**Measurement protocol (run before and after every step)**
1. Run `node tools/mem-run.mjs` for gpu-normal, gpu-hafif, igpu-normal, igpu-hafif and nogpu-hafif, 3 runs each. Then run `node tools/perf-run.mjs` for the fps regression check, and `npm test` for the self test.
2. Settle at each checkpoint: 2 rAF, gc(), 50 ms, gc(), wait 1500 ms, then 3 samples 500 ms apart; take the median. Peaks: sample every 100 ms during the operation and keep the maximum.
3. Checkpoints:
   - C0: home screen;
   - C1: reference built;
   - C2: after the 25 steps;
   - C3: after 12 s idle (scratch released);
   - C4: export peak;
   - C5: free-transform peak (with a selection);
   - C6: save peak, then open peak (reopen the saved file);
   - C7: 2 s after L -> R -> L.
4. Record at each checkpoint:
   - api.sys.mem() { total, renderer, gpu, browser, private };
   - the GPU-process Shared and Dedicated counters (test builds only);
   - ledger MB per tag and the canvas count;
   - history bytes per label;
   - scratchStats();
   - from perf-run: fpsPaint, fpsHover and the export time.
5. A step passes when all of these hold:
   - the ledger delta matches the step's expected units within 10% (at C3 for steady savings, at C4 / C5 / C6 for peaks);
   - the GPU counter (on --nogpu: renderer private) falls by at least 70% of the ledger delta after settle;
   - fps does not regress by more than 10%;
   - every self-test check passes, including the new hash checks;
   - exported PNG hashes equal the golden files (steps 1, 4 and 7).
6. Keep the JSON of every run next to perf-run's results, named after the step, so the steps can be compared.

**Expected result**
- After Phase A (steps 0-8, about 43 h):
  - Full size, Normal: about 2.5 GB down to about 1.2 GB: 29 F of bitmaps (908 MB) + part index 16 MB + about 125 MB of decoded template images if resident + about 137 MB of history.
  - Half size, Hafif: about 600 MB down to about 300 MB: 33.5 H (262 MB) + about 34 MB of history.
  - Peaks: transform 219 -> 94 MB full (55 -> 24 half); export -94 MB in both modes; open up to -800 / -200 MB.
- After Phase B (+26 h): Hafif about 180 MB; full size with parking (PCs under 8 GB) about 0.75 GB.
- Savings are not fully additive:
  - the RAM-based history budget caps what steps 3 and 6 can show on small PCs;
  - step 12 saves about half as much after step 10.

**Why this order**
MB per hour at low risk:
- step 1: 63 / 16;
- step 2: 50 / 9;
- step 3: 52 / 13;
- step 4: 22 / 9;
- step 5: conditional, but 2.5 h;
- step 6: 33 / 8;
- step 7: a peak cut in both modes;
- step 8: a peak cut.

Step 0 comes first because every other step is checked against it. Steps 9 and 10 need the Layer canvas getter and Blob plumbing, and step 10 builds on step 9. Step 11 is probably not needed once history is one-copy and cropped. Step 12 is only for the case the measurements demand.

**Claims I rejected or corrected after reading the code**
1. Plan 1, steps 2 and 3 (a stroke reading the layer instead of a backup, texreg merged into mreg) are already in paint.js:24 and 96-97. Its "about 54 bitmaps" includes canvases that no longer exist; the real count is about 47 F.
2. The overlay temporary (plan 1) and the separate t.mask copy are already gone (view.js:57, doc.js:72).
3. Plan 2 said Hafif drops below / above only when the next stroke starts. In fact view.js:77 drops them on the first frame without a stroke, but only by reference: the memory waits for GC. Step 2 fixes that.
4. Plan 2 wanted to keep _masked for the face shown. Rejected: masking at screen scale makes painting cheaper, and the full-resolution path keeps exports identical. Plan 3's removal wins.
5. Plan 3's claim of a Blink accelerated-canvas budget of about 400 MB is not visible in this code. It is a Chromium internal, so it is to be measured, not assumed.
6. Stroke.release() exists (paint.js:45) but has no caller: confirmed. Step 2 wires it.
7. One-copy undo and copy-on-write selections are kept from all three plans. The only in-place writer of face.sel is paint.js:130-131.
8. Deferred from the plans: streaming the save through main (a new format writer in main), a virtual flip-on-draw mirror face, and screen-resolution view caches. Their risk or effort is high for the MB they give, and steps 5 and 10 cover most of the mirror case.

**Tiles, decisively: no**
- A bounding-box layer already captures nearly all the gain for local layers (strokes, decals, text, part fills).
- Tiles help only whole-gun layers, by about 40%. After Phase B that is about 20-25 MB in Hafif, for 60-90 h of work.
- They add seam risk in three scaled paths (screen, 3D k=0.4, Hafif export k=2), multiply draw calls on integrated GPUs, and leave every peak unchanged, because styles, filters, wand, float, export and 3D all materialize full-size copies.
- If step 12 is ever built, its Bits class can take a tile backend later without touching callers. Nothing in the data suggests it will be needed.

**Coordination**
- Every step touches files other engineers are editing right now (doc.js, paint.js, view.js, history.js, app.js, perf.js, selftest.js, perftest.js).
- Land each step as one small commit after rebasing on their work.
- Land step 4 (b) separately.
- Keep the width = height = 0 release rule and its ownership limits everywhere.

I edited no file, did not start the app, did not run npm test, and used only read-only tools.
