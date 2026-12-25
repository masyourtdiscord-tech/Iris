<p align="center"><img src="app/icon.png" width="128" alt="Iris logo"></p>

<p align="center"><b>English</b> · <a href="README.tr.md">Türkçe</a></p>

# Iris

Iris is a Photoshop-like desktop painting app for Kontra weapon and knife skins (Windows, Electron).
It comes with the templates of 35 CS2 weapons and 22 CS2 knives (a local install can also hold the 40 templates of CB Models 2026). You paint with layers, add photos and your own brushes, and see the result live in 3D.
When you are done, you export texture maps that are ready for Blender (or for Roblox).

## Features

- **Templates for every weapon and knife.** 35 weapons and 22 knives (Karambit, M9 Bayonet, Butterfly, Talon…), each with a left and a right side. Every side has three layers:
  - a part map: click a part to select it;
  - template lines;
  - a shadow view.
- **Layers.**
  - 17 blend modes, opacity, show / hide, lock, transparency lock;
  - clipping masks; merge down, merge visible;
  - reorder by dragging;
  - layer styles (see below).
- **Materials.** Every layer has a material: paint, lacquer, metal, gold inlay, chrome, rubber, wood, engraving, neon or custom.
  Materials show in the 3D preview and are written into the exported maps:
  - metal / roughness / varnish,
  - relief,
  - glow.
- **Tools.** The shortcuts are the same as in Photoshop.

  | Group | Tools |
  |---|---|
  | Painting | brush (B), eraser (E), clone stamp (S), smudge, dodge / burn (O) |
  | Fill | gradient and paint bucket (G): color, pattern or a whole part |
  | Selection | rectangle / ellipse (M), free and polygonal lasso (L), part select / magic wand (W) |
  | Editing | move (V), free transform (Ctrl+T) |
  | Other | eyedropper (I), text (T), shape (U), pen (P), hand (H), zoom (Z), rotate view (R) |
- **Lock to part.** The brush stays inside the weapon part where you started painting.
- **Brushes.**
  - 13 built-in brushes;
  - brushes from PNG / JPG;
  - Photoshop **.abr** import (tested with v1, v2, v6 and v10 sample brushes);
  - "define brush from selection";
  - brush settings: spacing, angle, roundness, size / angle / opacity jitter, scatter, pen pressure.
- **Patterns.** 10 built-in patterns (carbon fiber, honeycomb, camo, brushed metal, diamond plate…). New patterns can be made from an image or from a selection.
- **Painting with patterns.** The brush **Source** option paints with the **Color**, with the selected **Pattern** in its own colors, or with **Pattern + color** (the pattern tinted with your foreground color), at any **Pattern scale**.
- **Adjustments and filters.** All with a live preview.
  - Adjustments: brightness / contrast, hue / saturation, levels, color balance, black & white, invert, tint.
  - Filters: Gaussian blur, sharpen, noise, emboss, pixelate.
- **Adding photos.** Drag and drop, Ctrl+V or File → Place Photo. The photo becomes a new layer and free transform opens.
- **Mirroring between sides.** Mirror the left side onto the right, or copy a single layer to the other side. Text is not flipped.
- **Live 3D preview (F3).** Uses the same projection as the Blender kit. FPS view and three lighting options.
- **History and projects.** Go back to any step from the History panel. Projects are saved as `.kskin` files; layers are kept.
- **Split into weapon parts (Ctrl+Shift+K).** Splits a layer into separate layers: stock, body, barrel, magazine, grip, scope, slide… A stock that is one piece with the body in the model is split off at an adjustable cut point. To split off another area, use Cut Selection to New Layer (Ctrl+Shift+J).
- **Layer style.** An effect list like Photoshop's, each effect with its own settings:
  - bevel and emboss, stroke (outside / inside / center);
  - inner shadow, inner glow;
  - color, gradient and pattern overlay;
  - outer glow, drop shadow;
  - presets: gold, chrome, neon, engraved, sticker.
- **Brush effects.**
  - Mode: blend modes such as multiply, overlay, color.
  - Color dynamics: hue, saturation, brightness and foreground / background jitter.
  - Texture: a pattern-textured brush.
- **More filters.**
  - Motion blur, wave, glitch, find edges, posterize, threshold.
  - Skin-specific edge wear and dirt / aging.
- **Plain images.** File → New Blank Image opens a document of any size (up to 8192 px), with preset sizes and a background choice. Image files can be opened directly. Image Size and Canvas Size change the size. The result is saved as PNG, JPG or WebP.
- **Customizable workspace.**
  - Drag the Color, Brushes / Patterns and Layers panels by their header to detach them into floating windows; move them, resize them from the corner, or drop them back on the right column (in any order). Collapse panels with ▾, detach or dock them with ⧉, and right-click a header to reset the layout. The layout is remembered.
  - Drag the edge of the right column or of the Brushes panel to resize them (double-click resets).
  - Every dialog can be resized from its bottom-right corner.
  - Hide brushes and patterns you don't use (built-in ones too); **Show hidden** brings them back.
- **Theme.** Medium gray (classic Photoshop, default), dark or light.
- **Export.** These files are written:
  - the `skin`, `mtl`, `yukseklik` (height), `isima` (glow) and `skin_bulanik` (blurred skin) maps, each in a `_SOL` (left) and `_SAG` (right) version;
  - `blender_uygula.py` (the Blender apply script);
  - the model as OBJ.

  The folder works on its own in Blender.

### New in v0.3

- **Layer groups, layer masks and adjustment layers.**
  - Groups can be nested. Ctrl+click selects several layers; drag layers into a group; groups open and close.
  - A mask hides with black and shows with white. The `\` key edits the mask; masks can be enabled / disabled, applied or deleted.
  - Adjustment layers change everything below them without destroying it: hue / saturation, levels, brightness / contrast, color balance, black & white, invert, posterize, threshold. Their settings can be changed later.
- **Transform.** Besides free transform there are perspective and warp (4×4 grid, arch / flag / bulge presets).
- **Pen tool (P).** Draws Bezier paths. A path can be stroked, filled, turned into a selection, or used for text on a path.
- **Gradient editor.** Drag the stops, set color and opacity stops, save presets and your own gradients.
- **View.** Canvas rotation (R), rulers (Ctrl+R), guides (drag from the ruler), grid (Ctrl+') and snapping to all of them.
- **Live symmetry.** The brush paints mirrored on the same side, on the other side, or on both.
- **Painting on the 3D model.** With "Paint" on in the 3D preview, the brush works directly on the model.
- **Render and turntable video.** A transparent PNG render and an MP4 / WebM turntable video from the 3D preview.
- **Export for Roblox (Ctrl+Shift+R).**
  - Both sides are packed into one atlas (1024 or 512 px).
  - SurfaceAppearance maps: ColorMap, MetalnessMap, RoughnessMap, NormalMap.
  - The OBJ's UVs match this atlas. The mesh is split automatically for Roblox's 20,000 triangle limit.
  - The size is set in studs. A setup guide is written into the folder, in English (`ROBLOX_SETUP.txt`) or, with the Turkish interface, in Turkish (`ROBLOX_KURULUM.txt`).
- **Autosave and recovery.** A backup is made in the background every few minutes. If the app did not close properly, recovery is offered at the next start.
- **Automatic updates.** The installed app downloads new versions from GitHub Releases and offers "Restart and update". Help → Check for Updates checks by hand.
  - This needs a public repository and a release that includes `latest.yml`: after `npm run dist`, add the installer `.exe`, the `.blockmap` and `latest.yml` from `dist/` to the release. In a private repository the updater cannot see releases.
- **Languages.** English, Deutsch, Русский, Türkçe (View → Language or the home screen). The choice is remembered.
- **Custom shortcuts.** Help → Customize Shortcuts: tool keys and menu shortcuts can be changed.

### New in v0.5

- **Wear levels.** The Wear slider in the document bar wears the paint from Factory New to Battle-Scarred, edges first, then surfaces; no pixel is deleted. File → Export all wear levels… writes the five levels to separate folders.
- **🧵 Seam (soft join).** On the top and bottom faces of the gun the left and right halves no longer meet in a hard line in the middle; they blend softly. The 3D preview, the Roblox atlas and the Blender export carry the same blend; the side faces and the layers do not change.
- **💡 Light and your own background in 3D.** Light direction, strength, colour, reflections and exposure, with presets. Your own PNG / JPG behind the model; renders and videos can use it.
- **Bake (shadow and edges).** Image → Bake… computes shadow (AO), inner corners and edge light from the weapon's 3D model and adds them to both sides as layers, so textures do not look flat in the game.
- **Cutting edge on knives.** Split into parts finds the blade's cutting edge from the model and puts it on its own "Cutting edge" layer; the band width can be set.
- **Material on the brush.** Pick Chrome, Gold, Neon… in the brush and the stroke goes to a layer of that material.
- **Engraving.** Layer → Engraving… cuts the drawing, text, pattern or picture of a layer into the surface. Depth, edge softness and edge shape can be changed at any time; the pixels stay as they are. The walls catch the light in the 3D preview and go into the Roblox, Blender and Substance exports as a normal map.
- **Export for Substance Painter (.spp)**, pattern angle and 🎲 random placement, "🎮 As in game" in 3D, project cards on the home screen.
- **Roblox glow** is written as a grey EmissiveMask (EmissiveMaskContent).
- **Less memory.** An empty layer holds no memory until something is painted on it. Fill, Delete, Stroke, Paint Bucket, Gradient and Shape keep only the box of the selection or part for undo. Free transform no longer copies the whole layer when it starts.
- **Accessibility.** Dialogs are announced as dialogs, Tab stays inside the open dialog; a focus ring shows while you move with the keyboard; "reduce motion" in the system turns transitions off; the layout tightens in narrow windows.
- **Translation** also covers placeholders, image descriptions, option groups and button values; menu names use one style ("New layer").
- Everything that changed: [CHANGELOG.md](CHANGELOG.md).

### New in v0.4.2

- **Command search (Ctrl+K).** Type part of a command's name in your language (blur, layer, mirror…), pick it with the arrow keys and press Enter. Every menu command is there, with its shortcut.
- **Recent colors.** The colors you painted, filled or drew with appear under the color picker. Click one to use it again; right-click removes it.
- **Favorite and recent weapons.** Click the star on a weapon card to keep it under Favorites at the top of the home screen. The weapons you opened last are listed under Recently used.
- **Export again (Ctrl+Alt+Shift+E).** Writes the textures again into the folder you exported to last, with no folder dialog.
- **Brush size by dragging.** Hold Alt and drag with the right mouse button: left/right changes the size, up/down the hardness of a round brush (as in Photoshop).
- **Template packs.** Help → Add Template Pack… copies a folder of templates into your user folder. Packs stay after every update and show up in their own section on the home screen.

### New in v0.3.1

- **Linked mirror.** When you mirror one side onto the other, that side becomes a live mirror: everything you do on the source side reaches the 3D preview, the export and the save automatically. If you edit the mirrored side yourself, the link is removed and that side becomes independent. The link is saved with the project.
- **Straight lines.** With the brush, eraser and similar tools, Ctrl + drag draws a straight line (Shift: 45° steps). Shift + click continues a straight line from the last point.
- **Paste into selection.** A photo added while a selection exists fills the selection and gets a layer mask from it (like Photoshop's "Paste Into").
- **Magic wand.** Samples all layers by default. If the active layer is empty where you click, it samples all layers by itself.
- **3D colors.** The 3D preview uses "Neutral" tone mapping, so saturated colors no longer look washed out.
- **CB Models 2026.** 33 weapons and 7 knives in their own section. They are made from Roblox viewmodels with `tools/roblox-viewmodels.mjs` (knives are aligned automatically). These models belong to another game, so they are not in the repository (`.gitignore`); the app does not list templates whose folder is missing.
- **CS:GO 2013.** The 2013 models of 31 weapons and 7 knives under their own heading (USP-S and M4A1-S with their silencers). Made with `tools/cs13-models.mjs` and `tools/make-templates.mjs`. Publishing them is not cleared, so they are not in the repository or the public build (`assets/guns/cs13_*`).
- **Language.** The interface starts in English. The text extractor now parses the JavaScript (acorn), so no string is missed.
- **Turntable video.** If the hardware encoder returns an empty video, it retries with WebM.
- **New logo.**
- **Focused tests.** `electron . --selftest=<name>` runs only the `run(S)` test in `app/renderer/js/<name>.js`.

### New in v0.4

- **Light mode for weak PCs** (see below).
- **Much lower memory use and faster painting** on integrated graphics and PCs without a GPU.
- **Painting with patterns**, **hiding brushes and patterns**, **detachable and resizable panels**, **resizable dialogs**.
- **Copy / Cut / Paste work again**, safer saving and crash recovery, and many fixes.
- English, German and Russian are complete. See [CHANGELOG.md](CHANGELOG.md) for the full list (in Turkish) or the release notes on GitHub.

The translations are in `app/renderer/i18n/`. After adding interface text, `node tools/i18n-extract.mjs` refreshes the string list (`source.json`); missing translations are added to `en/ru/de.json`.

## Light mode

Light mode ("Hafif mod" in the code) is for weak computers: little RAM, integrated graphics, or no graphics card at all.

**What it does**
- Weapon documents work at half resolution. Memory use and processing load drop noticeably.
- Exported textures are still written at the template's full size.
- Undo history keeps fewer steps and less memory.
- The canvas view keeps fewer intermediate copies.
- The 3D preview uses smaller textures.
- Plain images (File → New Blank Image) keep the size you ask for; the maximum is 4096 px.

**When it switches on by itself**
- When the computer has less than 8 GB of RAM.
- When the graphics are integrated (Intel HD / UHD / Iris / Xe, AMD Radeon Graphics / Vega processor graphics).
- When there is no graphics card at all, or drawing is done in software.
- When the graphics card's texture limit is small.
- Computers sold as 8 GB count as 8 GB, even if Windows reports a little less.
- The first time Light mode switches on by itself, the app tells you once, with the reason.

**How to change it**
- From View → Performance, or by clicking "Light mode" / "Normal mode" in the status bar.
- View → Performance → Performance Info… shows this computer's RAM, processor cores and graphics card.
- There are three choices: Automatic (based on the computer), Normal, Light. The choice is remembered.
- If a weapon document is open, the app offers to convert it to the new mode. Converting clears the undo history.
- If you don't convert, the open document stays as it is; only newly opened documents use the new mode.

**A project saved in one mode and opened in the other**
- A `.kskin` file knows the resolution it was saved at.
- A project saved in Normal mode opens in Light mode scaled down to half resolution.
- If you then save over the same file, the app asks first, because the detail in the file would be reduced for good.
- The recommended way: Save As under a new name.
- A project saved in Light mode opens in Normal mode scaled up to full size.
- Scaling up adds no detail; whatever you paint from then on is at full resolution.
- Layers, text and guides are scaled along.
- Work recovered from an autosave opens with the same rules.

**Measurements** (`npm run perf -- --repeat=3`, December 11, 2026, version 0.4.1)

Measured on one laptop: a 12-thread Intel processor, 16 GB RAM, a 144 Hz screen. The same machine was run in three ways: with its RTX 4050, with its integrated Intel UHD, and with the graphics card switched off completely.
Scene: an AK-47 skin with 5 layers (template 5120 × 1530 px). Every setting was run three times; the table shows the median.

| Setup | Painting | Navigation | Zoom | Undo | Export | 3D update | Memory |
|---|---|---|---|---|---|---|---|
| RTX 4050, Normal | 143 fps | 144 fps | 143 fps | 3 ms | 0.8 s | 6 ms | 1858 MB |
| RTX 4050, Light | 143 fps | 143 fps | 143 fps | 7 ms | 0.9 s | 7 ms | 1077 MB |
| Intel UHD, Normal | 103 fps | 143 fps | 142 fps | 7 ms | 1.9 s | 7 ms | 1694 MB |
| Intel UHD, Light | 136 fps | 143 fps | 138 fps | 5 ms | 1.7 s | 5 ms | 986 MB |
| No GPU, Normal | 82 fps | 136 fps | 89 fps | 543 ms | 2.1 s | 180 ms | 1324 MB |
| No GPU, Light | 65 fps | 127 fps | 88 fps | 128 ms | 4.1 s | 49 ms | 620 MB |

- 143 fps is this screen's limit; the RTX rows hit it.
- Memory is the private memory of all of the app's processes (after painting).
- Light mode cuts memory by roughly 40 to 50 percent in every setup.
- On integrated graphics, painting gets about a third faster.
- Without a GPU, Light mode does not speed up painting (Normal mode already draws from reduced copies); it gains memory, four times faster undo and four times faster 3D updates. Export takes longer (4.1 s instead of 2.1 s), because every layer is scaled up to full size.
- Compared with 0.4.0, weak hardware got faster (same test, same machine): without a GPU, painting 54 → 82 fps (Normal) and 45 → 65 fps (Light), navigation 76 → 136 fps; on integrated Intel, painting 85 → 103 fps (Normal) and 116 → 136 fps (Light).
- Other hardware gives other numbers; measure your own machine with `npm run perf`.

**Memory measurements** (`npm run mem`, December 11, 2026; 0.4.0 → 0.4.1)

Two versions measured with the same test on the same laptop (0.4.0 through a source copy of that version with `--app=`).
The scene is a heavy document: an AK-47 with both sides painted, 10 layers per side (3 of them masked), a selection and 25 undo steps.
The numbers are the committed memory of all of the app's processes (MB). Every setup was run once; two runs differ by a few tens of MB.

| Setup | Idle | Export peak | Transform peak | Save peak | Open peak |
|---|---|---|---|---|---|
| Light, no GPU | 1120 → 836 | 1462 → 946 | 1286 → 988 | 1264 → 938 | 1480 → 1113 |
| Light, Intel UHD | 1439 → 1137 | 2117 → 1645 | 1633 → 1399 | 1645 → 1363 | 2160 → 1564 |
| Light, RTX 4050 | 1543 → 1207 | 2405 → 2016 | 2401 → 1476 | 1847 → 1401 | 2190 → 1737 |
| Normal, RTX 4050 | 3523 → 2498 | 4292 → 3438 | 4188 → 2958 | 4284 → 2919 | 5368 → 4530 |

- "Idle": after the 25 steps, while the app waits. The home screen itself takes about 220 to 350 MB.
- Where the gain comes from: one copy per undo step, smaller template data, no per-layer mask cache, temporary canvases released when a job ends and when the app is idle, and an export that builds one map at a time.
- The cost: export takes longer on weak hardware, because the maps are built one after another. With this document it took about 10 s instead of 6.5 s without a GPU, and 3.5 s instead of 2.5 s on integrated Intel; no difference on the RTX.
- Exported textures did not change: `npm run gold` gives a bit-identical result to 0.4.0.
- In 0.5 empty layers hold no canvas and undo steps cover only the selection's box (steps 9 and 6 of the memory plan). The next step is in `docs/memory-plan.md`: keeping the hidden side compressed on PCs under 8 GB.
- 0.4.1 → 0.5.0 (`npm run mem`, December 14, 2026, private MB, one run each): Light, no GPU: idle 836 → 657, export peak 946 → 918, transform peak 988 → 860, save peak 938 → 785, open peak 1113 → 939. Light, Intel UHD: idle 1137 → 815, export peak 1645 → 1452, transform peak 1399 → 969, save peak 1363 → 922, open peak 1564 → 1473. The speed table above is still the 0.4.1 measurement: 0.5.0 paints and exports at the same speed as the commit before it (same test run alone, no GPU, Normal: 51 fps painting, 7.7 s export).

### For developers: test flags

Flags go after `npm start --` or `npx electron .` (for example `npm start -- --lowend`).

| Flag | What it does |
|---|---|
| `--lowend` | Light mode without a graphics card: the worst case. |
| `--nogpu` | Switches the graphics card off; everything is drawn on the processor. The mode follows the saved setting (Light if it is Automatic). |
| `--igpu` | Runs the app on a laptop's integrated graphics. |
| `--perf=normal`, `--perf=hafif` | Forces the mode (`hafif` = Light). Does not change the saved setting. |
| `--selftest=perftest` | Runs only the performance test (`app/renderer/js/perftest.js`). |
| `--userdata=DIR` | Uses another profile folder for settings, backups and (in the installed app) test output (several tests side by side). |
| `--testlang=de` | The language that `--selftest=i18ntest`, `usertest` and `paneltest` switch to. |

- `npm run perf` runs the performance test in six setups one after another (GPU / integrated GPU / no GPU, each in Normal and Light) and prints a table; the raw results go to `selftest/perf.json`. To run only some: `npm run perf -- --only=gpu-normal,nogpu-hafif`. `--repeat=3` runs each setup three times and shows the median.
- `npm run mem` runs the memory test (`app/renderer/js/memtest.js`) in five setups: it builds a fixed document, then measures memory at opening, painting, idle, export, transform, save and reopen. The raw results go to `selftest/mem.json`. `--app=FOLDER` measures an older version's source folder with the same test (before / after comparisons).
- `npm run gold -- --save=FILE` saves a fingerprint of every output of a fixed document (composited texture, material maps, layers after save and reopen); `npm run gold -- --against=FILE` compares the current code with it. This is how we prove that a memory or speed change did not change the pixels. `--perf=hafif` runs it in Light mode.
- `npm run fuzz` runs the random operation test (`app/renderer/js/fuzztest.js`): with fixed seeds it paints, selects, edits layers and masks, transforms, undoes and redoes at random; after every step it compares a fingerprint of the document with the expected one and checks that no canvas was released while still in use. A failure can be reproduced from its seed and step number. It also runs in the other setups with `npm run fuzz -- --perf=hafif` or `-- --lowend`.
- `--selftest=i18ntest` opens every menu command, tool, panel and dialog in another language and lists any text that is still Turkish. `--selftest=usertest` walks through 51 real user steps and takes a screenshot after each. `--selftest=paneltest` and `--selftest=mirrortest` check the panel layout and the live mirror.
- Flags can be combined: `--lowend --perf=normal` tries Normal mode without a graphics card.
- The self test (`npm test`) runs in Normal mode; add `--perf=hafif` to run it in Light mode.

## Download

To use Iris, download `Iris-Setup-<version>.exe` from the [Releases](https://github.com/masyourtdiscord-tech/Iris/releases) page on GitHub and install it. There is also `Iris-<version>-Portable.exe`, which needs no installation. The installed app downloads new versions by itself.

Running from source needs Node.js 20 or newer. Electron downloads itself during the first `npm start` or `npm test`:

```powershell
git clone https://github.com/masyourtdiscord-tech/Iris.git
cd Iris
npm install
npm start
```

### Publishing a new version

1. Raise `version` in `package.json` (for example 0.4.1 → 0.4.2) and run `npm test`.
2. Run `npm run dist`.
3. On GitHub, open Releases → Draft a new release. Use the tag `v<version>` (for example `v0.4.2`).
4. Add these three files from `dist/` to the release: `Iris-Setup-<version>.exe`, `Iris-Setup-<version>.exe.blockmap` and `latest.yml`. You can also add the portable `Iris-<version>-Portable.exe`.
5. Publish. Installed copies find the new version at startup, download it and offer "Restart and update".

Note: automatic updates only work while the repository is public. In a private repository the app cannot see releases.

## Running

```powershell
npm install
npm start
```

## Testing

```powershell
npm test
```

`npm test` first runs the source check (every script is parsed; comments that swallow the rest of a line are caught), then opens the app and runs the self test. The self test uses its own profile and never touches your settings or backups. For a weak computer: `npm test -- --lowend`.

For the translations, `npm run check-i18n`: `source.json` must match the texts in the code, and `en.json`, `de.json` and `ru.json` must match `source.json` (no missing, stale, empty or placeholder-mismatched keys). CI runs it on every push. Before a release, run in this order: `npm test`, `npm run check-assets`, `npm run check-i18n`, `npm run mem`, `npm run perf`, then `npm run dist`.

The test drives the app with its real tools:
- bucket, part select, brush, eraser, smudge;
- text, clipping masks, photo + transform;
- undo / redo, mirroring, 3D preview;
- export, save and reopen;
- reading `.abr` files;
- groups, masks, adjustment layers, perspective / warp, pen and text on a path;
- rulers, guides, grid snapping, canvas rotation, symmetry;
- painting on 3D, render, turntable video, Roblox export;
- autosave and recovery, custom shortcuts, four languages;
- pattern brush, hiding brushes, a 27-step undo round trip;
- speed (painting, cursor and zoom fps).

Screenshots are written to the `selftest/` folder.

## Building the installer

```powershell
npm run dist
```

This writes the installer (`Iris-Setup-<version>.exe`, NSIS) and the portable `Iris-<version>-Portable.exe` to `dist/`.

- Before building, the source check (`tools/check-src.mjs`) and the template check (`tools/check-assets.mjs`) run by themselves; if either fails, the build stops.
- `npm run dist` builds the **public** version: the CB Models 2026 templates (`assets/guns/cb_*`) are not included. Only this version goes to GitHub Releases.
- `npm run dist:full` builds a **private** version that also contains the CB templates on this machine. Its file names end in `-Full` and it goes to `dist-full/`. At its first start it copies the CB templates into the user's template packs, so it can update itself to the public version and keep them. This version is never published; those models belong to another game.
- To build while the app is open, choose another folder: `node tools/dist.mjs --out=dist-new`.
- To check the templates by hand: `node tools/check-assets.mjs`. In a freshly cloned repository the CB templates are counted as "not installed"; that is not an error.

The installer's images are in the `build/` folder. Settings, brushes and backups are stored in `%APPDATA%\Iris Skin Studio`; an old `Kontra Skin Studio` folder is copied there at the first start. Self tests use a separate profile so they never touch the user's settings and autosave: `%APPDATA%\Iris Skin Studio-selftest` (`--userdata=DIR` chooses another folder). If the app is started a second time while it is already open (for example by double-clicking a `.kskin` file), no new window opens; the file opens in the running window.

## Templates

Each `assets/guns/<weapon>/` folder contains:
- `meta.json`: texture size and projection window;
- `id_L/R.png`: part map;
- `lines_L/R.png`, `shade_L/R.png`, `thumb.png`;
- `model.bin.gz`: the 3D preview model.

To rebuild them from Valve's CS2 weapon OBJs:

```powershell
node tools/make-templates.mjs "C:\path\weapon_obj_folder"
```

**Mapping rule** (the same as the Kontra Blender kits):
- In the OBJ, X is the side, Y is up, Z points along the barrel.
- Texture x comes from z: the muzzle is on the left of the left page.
- Texture y comes from y.
- The **left** page (`SOL`) is the weapon's +X side. The **right** page (`SAG`) is the −X side, drawn as seen from the right (muzzle on the right).

AK-47, AWP and M4A1-S use exactly the windows of the existing kits, so they stay compatible with them.

The knives come from the file cs2_bicaklar.blend. A Blender script exports every knife posed, centered and in inches as an OBJ. The knives are rotated 180° around the Z axis, so the spine is up and the tip points to +Z like a barrel:

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b "C:\path\cs2_bicaklar.blend" --python tools/knives-from-blend.py -- "C:\path\obj_inch"
node tools/make-templates.mjs "C:\path\obj_inch"
```

The script writes the OBJs to the folder given after `--`; without one, it uses an `obj_inch` folder next to the .blend file. `index.json` is merged when it is updated, so weapons and knives can be generated separately.

## Credits

Special thanks to **sapphirey** for the logo.

## Copyright

The weapon and knife templates (`assets/guns`) were made from Valve's Counter-Strike 2 models. The rights to these models belong to Valve Corporation. Iris is not a Valve product and is not affiliated with Valve. If the rights holder asks, these files will be removed from the repository.
