// Live 3D preview with three.js. Same side projection as the Blender kits: texture x from object z, y from object y,
// the L and R maps mixed by the object-space normal.x; top / bottom faces read the side page folded over the edge (fold.js),
// faces that look along the barrel a blurred (mip-biased) colour.
import { PERF } from './perf.js';
import { foldData, glassSet } from './fold.js';
import * as THREE from 'three';
// vendored from three/examples/jsm (electron-builder drops "examples" folders from node_modules)
import { OrbitControls } from '../vendor/OrbitControls.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';

export class Preview3D {
  constructor(wrap) {
    this.wrap = wrap; this.ray = new THREE.Raycaster(); this.paintMode = false; this.mesh = null; this.tex = {}; this.visible = false; this.lost = false; this.disposed = false; this._raf = 0; this._hold = false; this._need = true;
    // no usable WebGL (no GPU, blocked driver, a crashed GPU process): one clean Error('WebGL yok'), nothing left in the wrap, no loop running
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: PERF.aa3d !== false, preserveDrawingBuffer: true, alpha: true }); const gl = this.renderer.getContext(); if (!gl || gl.isContextLost()) throw new Error('WebGL context lost at start');
      this.renderer.setPixelRatio(Math.min(PERF.dpr3d, window.devicePixelRatio || 1)); this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.toneMappingExposure = 1.0;  // Neutral keeps the painted colours saturated (AgX washed them out)
      wrap.append(this.renderer.domElement);
      this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#16171b');
      this._makeEnv();
      this.key = new THREE.DirectionalLight('#ffffff', 1.6); this.key.position.set(30, 40, 20); this.scene.add(this.key);
      this.rim = new THREE.DirectionalLight('#9fb8ff', 0.8); this.rim.position.set(-30, 10, -30); this.scene.add(this.rim);
      this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 2000);
      this.controls = new OrbitControls(this.camera, this.renderer.domElement); this.controls.enableDamping = true; this.controls.addEventListener('change', () => this.need = true);
      // a lost context (driver reset, GPU memory pressure on weak PCs): stop drawing; on restore three.js rebuilds its GL state, the environment map is made again and every map is uploaded again
      const cv = this.renderer.domElement;
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; } });
      cv.addEventListener('webglcontextrestored', () => { this.lost = false; if (this.disposed) return; try { this._makeEnv(); } catch (e) { console.warn('3D: environment after restore', e); } for (const t of Object.values(this.tex)) t.needsUpdate = true; if (this.U) for (const u of Object.values(this.U)) if (u.value && u.value.isTexture) u.value.needsUpdate = true; this.need = true; });
      this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(wrap); this.resize();
    } catch (e) { console.error('Preview3D: WebGL init failed', e); this.dispose(); const err = new Error('WebGL yok'); err.cause = e; throw err; }
  }
  // the render loop runs only while the panel is visible and something moves: setting need = true wakes it, it stops by itself when the view is still
  get need() { return this._need; }
  set need(v) { this._need = v; if (v) this._kick(); }
  _kick() { if (!this._raf && this.visible && !this.recording && !this.lost && !this.disposed) this._raf = requestAnimationFrame(() => this._tick()); }
  _tick() { this._raf = 0; if (!this.visible || this.recording || this.lost || this.disposed) return; const moved = this.controls.update(); if (this._need) { this._need = false; this.renderer.render(this.scene, this.camera); } if (moved) this._kick(); }
  _makeEnv() { const pm = new THREE.PMREMGenerator(this.renderer), room = new RoomEnvironment();
    try { const rt = pm.fromScene(room, 0.04); if (this.envRT) this.envRT.dispose(); this.envRT = rt; this.envTex = rt.texture; this.scene.environment = this.envTex; } finally { room.dispose(); pm.dispose(); } }
  resize() { if (this._hold || this.disposed) return; const r = this.wrap.getBoundingClientRect(); if (r.width < 2) return; const pr = Math.min(PERF.dpr3d, window.devicePixelRatio || 1); if (this.renderer.getPixelRatio() !== pr) this.renderer.setPixelRatio(pr); this.renderer.setSize(r.width, r.height, false); this.camera.aspect = r.width / r.height; this.camera.updateProjectionMatrix(); this._fitBg(); this.need = true; }
  // frees everything (GPU maps, geometry, environment, context) and takes the canvas out of the page
  dispose() { this.disposed = true; this.visible = false; if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; } const q = (f) => { try { f(); } catch (e) { console.warn('Preview3D dispose', e); } };
    if (this.renderer) q(() => this.renderer.domElement.remove()); if (this.ro) q(() => this.ro.disconnect()); if (this.controls) q(() => this.controls.dispose());
    if (this.mesh) q(() => { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }); if (this.mat) q(() => this.mat.dispose()); if (this.glassMat) q(() => this.glassMat.dispose());
    for (const t of Object.values(this.tex)) q(() => t.dispose()); this.tex = {}; if (this.U) for (const u of Object.values(this.U)) if (u.value && u.value.isTexture) q(() => u.value.dispose());
    if (this.envRT) q(() => this.envRT.dispose()); if (this.bgTex) q(() => this.bgTex.dispose()); if (this.renderer) { q(() => this.renderer.dispose()); q(() => this.renderer.forceContextLoss()); } }
  /* 'Oyundaki gibi': materials as the Roblox export makes them (the caller also builds the maps at the export's size) */
  setGame(on) { this.game = !!on; if (this.U && this.U.kGame) this.U.kGame.value = this.game ? 1 : 0; this.need = true; }
  /* 🧵 Dikiş: folded faces blend the two pages across their width (doc.js topPage does the same for the exports) */
  setSeam(on) { on = !!on; if (this.seam === on) return; this.seam = on; if (this.U && this.U.kSeam) this.U.kSeam.value = on ? 1 : 0; this.need = true; }
  setEnv(kind) {
    const k = { studio: [1.0, 1.6, '#ffffff', '#16171b'], dark: [0.35, 2.2, '#ffffff', '#08090b'], warm: [0.8, 1.8, '#ffd9a8', '#1d1712'] }[kind] || [1, 1.6, '#fff', '#16171b'];
    this.setLight({ ...(this.light || {}), env: k[0], key: k[1], keyCol: k[2] }); if (!this.bgTex) this.setBackground(k[3], null); else this.bgColor = k[3];
  }
  /* the user's light (💡 Işık): key light direction around the gun (azimuth and elevation in degrees), strength and colour,
     the reflections' strength and turn, exposure */
  setLight(L) { this.light = { ...L }; const c = this.box ? this.box.getCenter(new THREE.Vector3()) : new THREE.Vector3(), r = 60, az = (L.az ?? 34) * Math.PI / 180, el = (L.el ?? 48) * Math.PI / 180;
    this.key.position.set(c.x + r * Math.cos(el) * Math.cos(az), c.y + r * Math.sin(el), c.z + r * Math.cos(el) * Math.sin(az)); this.key.target.position.copy(c); this.key.target.updateMatrixWorld();
    this.key.intensity = L.key ?? 1.6; this.key.color.set(L.keyCol || '#ffffff'); this.scene.environmentIntensity = L.env ?? 1;
    if (this.scene.environmentRotation) this.scene.environmentRotation.set(0, (L.envRot || 0) * Math.PI / 180, 0);
    this.renderer.toneMappingExposure = L.exp ?? 1; this.need = true; }
  /* background: a colour, or the user's picture (img) fitted like CSS background-size: cover */
  setBackground(color, img) { if (this.bgTex) { this.bgTex.dispose(); this.bgTex = null; } this.bgColor = color || '#16171b';
    if (img) { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; this.bgTex = t; this.scene.background = t; this._fitBg(); }
    else this.scene.background = new THREE.Color(this.bgColor);
    this.need = true; }
  _fitBg() { const t = this.bgTex; if (!t || !t.image) return; const cv = this.renderer.domElement, ca = cv.width / Math.max(1, cv.height), ia = t.image.width / Math.max(1, t.image.height);
    if (ca > ia) { t.repeat.set(1, ia / ca); t.offset.set(0, (1 - ia / ca) / 2); } else { t.repeat.set(ca / ia, 1); t.offset.set((1 - ca / ia) / 2, 0); } }
  setGun(meta, buf) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; }
    // the old material and its 1 px placeholder maps go too (the painted maps in this.tex are kept: setMaps reuses them)
    if (this.mat) this.mat.dispose(); if (this.U) for (const u of Object.values(this.U)) if (u.value && u.value.isDataTexture) u.value.dispose();
    const dv = new DataView(buf), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true); let o = 12;
    const pos = new Float32Array(buf, o, nv * 3); o += nv * 12; const nor = new Int8Array(buf, o, nv * 3); o += nv * 3; o += (4 - (nv * 3) % 4) % 4; const idx = new Uint32Array(buf.slice(o, o + ni * 4));
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 3, true)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingBox(); this.meta = meta; this.cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) / 2;
    /* half width and the part's band in y at each vertex, for the fold (fold.js) */
    const fd = foldData(pos, idx, this.cx); geo.setAttribute('aXs', new THREE.BufferAttribute(fd.XS, 1)); geo.setAttribute('aRb', new THREE.BufferAttribute(fd.RB, 2));
    this.mat = this.makeMaterial(meta);
    /* the scope's lenses (meta.glass, tools/lens.mjs) are dark glass, whatever is painted: their triangles go last and get a material of their own */
    const gl = glassSet(meta); if (gl) { const paint = [], glass = []; for (let i = 0; i < ni; i += 3) (gl.has(i / 3) ? glass : paint).push(idx[i], idx[i + 1], idx[i + 2]); geo.setIndex(new THREE.BufferAttribute(new Uint32Array(paint.concat(glass)), 1)); geo.addGroup(0, paint.length, 0); geo.addGroup(paint.length, glass.length, 1);
      if (!this.glassMat) this.glassMat = new THREE.MeshPhysicalMaterial({ color: '#0a1220', metalness: 0, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.3 }); }
    this.mesh = new THREE.Mesh(geo, gl ? [this.mat, this.glassMat] : this.mat); this.scene.add(this.mesh);
    this.box = geo.boundingBox; this.reset(); if (this.light) this.setLight(this.light);
  }
  // kGame (setGame): 1 shows the materials the way the Roblox export makes them
  makeMaterial(meta) {
    const blank = (c) => { const t = new THREE.DataTexture(new Uint8Array(c), 1, 1); t.needsUpdate = true; return t; };
    const U = { cL: { value: blank([128, 128, 128, 255]) }, cR: { value: blank([128, 128, 128, 255]) }, mL: { value: blank([0, 140, 51, 255]) }, mR: { value: blank([0, 140, 51, 255]) },
      hL: { value: blank([128, 128, 128, 255]) }, hR: { value: blank([128, 128, 128, 255]) }, eL: { value: blank([0, 0, 0, 255]) }, eR: { value: blank([0, 0, 0, 255]) }, nL: { value: blank([128, 128, 255, 255]) }, nR: { value: blank([128, 128, 255, 255]) }, kEng: { value: 0 },  /* engraving normals (engrave.js), kEng 1 when a face has any */
      win: { value: new THREE.Vector4(meta.z[0], meta.z[1], meta.y[0], meta.y[1]) }, bumpK: { value: 2.2 }, emitK: { value: 3.0 }, kcx: { value: this.cx || 0 }, kFold: { value: 1 }, kGame: { value: this.game ? 1 : 0 }, kSeam: { value: this.seam ? 1 : 0 } };  // kFold 0: the old stretched top (tests compare with it)
    this.U = U;
    const m = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 1, clearcoat: 1, clearcoatRoughness: 0.08 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'attribute float aXs; attribute vec2 aRb; varying vec3 vObjPos; varying vec3 vObjN; varying float vAX; varying vec2 vRb;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position; vObjN = normal; vAX = aXs; vRb = aRb;');
      sh.fragmentShader = `varying vec3 vObjPos; varying vec3 vObjN; varying float vAX; varying vec2 vRb;
uniform sampler2D cL, cR, mL, mR, hL, hR, eL, eR; uniform vec4 win; uniform float bumpK, emitK, kcx, kFold, kGame, kSeam, kEng; uniform sampler2D nL, nR;
/* slope of an engraved wall (page right, page down) from its normal */
vec2 kSlope(vec4 t) { vec3 n = (t.xyz * 255.0 - 128.0) / 127.0; return vec2(-n.x, n.y) / max(n.z, 0.12); }
float kRefl(float t, vec2 r) { float h = r.y - r.x; if (h <= 0.0 || (t >= r.x && t <= r.y)) return t; float q = mod(t - r.x, 2.0 * h); return r.x + (q <= h ? q : 2.0 * h - q); }
vec2 kUV(vec3 p) { return vec2((win.x - p.z) / (win.x - win.y), (win.w - p.y) / (win.w - win.z)); }
float kH(vec2 uvl, float f) { return mix(texture2D(hR, vec2(1.0 - uvl.x, uvl.y)).r, texture2D(hL, uvl).r, f); }
vec3 kPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) { vec3 vSigmaX = dFdx(surf_pos); vec3 vSigmaY = dFdy(surf_pos); vec3 vN = surf_norm; vec3 R1 = cross(vSigmaY, vN); vec3 R2 = cross(vN, vSigmaX); float fDet = dot(vSigmaX, R1) * faceDir; vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2); return normalize(abs(fDet) * surf_norm - vGrad); }
` + sh.fragmentShader
        .replace('#include <map_fragment>', `vec3 kn = normalize(vObjN); vec2 uvL = kUV(vObjPos);
float kTop = 1.0 - smoothstep(0.22, 0.55, abs(kn.x));
/* fold (fold.js): faces that look up / down read the band inside the edge, mirrored, and the half of the gun picks the page; a fold that
   would leave the part's band (vRb) is folded back at its edge */
float kUp = kFold * step(0.05, abs(kn.y));
if (kFold > 0.5) { float ky = vObjPos.y - sign(kn.y) * kTop * max(0.0, vAX - abs(vObjPos.x - kcx)); uvL.y = (win.w - kRefl(ky, vRb)) / (win.w - win.z); } vec2 uvR = vec2(1.0 - uvL.x, uvL.y);
/* 🧵 kSeam: the two halves of a folded face blend across its whole width (0.5 at the centre line, the own page at its outer edge) like the exports' top pages, instead of meeting at a hard step */
float kHalf = mix(smoothstep(-0.01, 0.01, vObjPos.x - kcx), clamp(0.5 + 0.5 * (vObjPos.x - kcx) / max(vAX, 1e-3), 0.0, 1.0), kSeam);
float kf = mix(smoothstep(-0.04, 0.04, kn.x), kHalf, kTop * kUp); float kBias = kTop * mix(4.5, 1.2, kUp);
vec4 kCol = mix(texture2D(cR, uvR, kBias), texture2D(cL, uvL, kBias), kf);
vec4 kMtl = mix(texture2D(mR, uvR), texture2D(mL, uvL), kf);
vec4 kEmi = mix(texture2D(eR, uvR), texture2D(eL, uvL), kf);
diffuseColor.rgb *= kCol.rgb;`)
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * kMtl.r;')
        /* as in game (kGame): no clear coat, lacquer folded into the roughness like the Roblox export (roblox.js splitMtl) */
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(0.04, mix(roughness * kMtl.g, 0.12, kMtl.b * kGame));')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = kEmi.rgb * emitK;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
vec2 kED = vec2(0.0);
{ float h0 = kH(uvL, kf); vec2 dx = dFdx(uvL), dy = dFdy(uvL); vec2 dH = vec2(kH(uvL + dx, kf) - h0, kH(uvL + dy, kf) - h0) * bumpK * (1.0 - kTop);
  /* engraving: real slopes, so the height steps are in model units (page x and y in inches); they follow the uv, also on the folded faces.
     The lacquer over a groove follows it too */
  if (kEng > 0.5) { vec2 sL = kSlope(texture2D(nL, uvL)), sR = kSlope(texture2D(nR, uvR)); sR.x = -sR.x; vec2 sl = mix(sR, sL, kf) * vec2(abs(win.x - win.y), abs(win.w - win.z)); kED = vec2(dot(sl, dx), dot(sl, dy)); dH += kED; }
  normal = kPerturb(-vViewPosition, normal, dH, faceDirection); }`)
        .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n#ifdef USE_CLEARCOAT\nif (kEng > 0.5) clearcoatNormal = kPerturb(-vViewPosition, clearcoatNormal, kED, faceDirection);\n#endif')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = clearcoat * kMtl.b * (1.0 - kGame);\n#endif');
    };
    return m;
  }
  // maps: { L: {color, mtl, hei, emi}, R: {...} } canvases at texture size
  // Hafif mode: anisotropy 2 instead of 8, and no mipmaps for the metal and glow maps (the colour map keeps them for the blurred
  // top faces, the height map for a calm bump); this saves upload and sampling work on integrated and software GPUs
  setMaps(maps, sides = ['L', 'R']) {
    if (!this.U) return; const lite = PERF.mode === 'hafif';
    for (const s of sides) for (const [k, u, srgb] of [['color', 'c', true], ['mtl', 'm', false], ['hei', 'h', false], ['emi', 'e', true]]) {
      const key = u + s, cnv = maps[s][k]; let t = this.tex[key];
      if (!t || t.image !== cnv) { if (t) t.dispose(); t = new THREE.CanvasTexture(cnv); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; this.tex[key] = t; }
      const mip = !lite || u === 'c' || u === 'h'; t.anisotropy = lite ? 2 : 8; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      // always point the uniform at the map: after setGun the new material starts with placeholders even when the canvas is the same
      this.U[key].value = t; t.needsUpdate = true;
    }
    /* engraving normals: only a face that has some brings a map; without any the shader skips them */
    for (const s of sides) { const key = 'n' + s, cnv = maps[s].eng || null; let t = this.tex[key];
      if (t && t.image !== cnv) { t.dispose(); delete this.tex[key]; t = null; } if (!cnv) { if (!this.U[key].value.isDataTexture) { const b = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); b.needsUpdate = true; this.U[key].value = b; } continue; }
      if (!t) { t = this.tex[key] = new THREE.CanvasTexture(cnv); t.flipY = false; t.colorSpace = THREE.NoColorSpace; } t.anisotropy = lite ? 2 : 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; this.U[key].value = t; t.needsUpdate = true; }
    this.U.kEng.value = maps.L && maps.L.eng || maps.R && maps.R.eng ? 1 : 0;
    this.need = true;
  }
  reset() { if (!this.box) return; const b = this.box, c = new THREE.Vector3(); b.getCenter(c); const len = b.max.z - b.min.z;
    this.controls.target.copy(c); this.camera.position.set(c.x + len * 1.25, c.y + len * 0.28, c.z + len * 0.35); this.camera.fov = 30; this.camera.updateProjectionMatrix(); this.controls.update(); this.need = true; }
  fps() { if (!this.box) return; const b = this.box, len = b.max.z - b.min.z, hgt = b.max.y - b.min.y;
    this.camera.position.set(b.max.x + len * 0.22, b.max.y + hgt * 0.25, b.min.z - len * 0.22); this.controls.target.set(b.min.x - len * 0.05, b.min.y + hgt * 0.55, b.max.z + len * 0.25); this.camera.fov = 50; this.camera.updateProjectionMatrix(); this.controls.update(); this.need = true; }
  // hidden: no loop at all, and the painted maps leave the GPU (three.js uploads them again from their canvases on the next draw)
  show(on) { this.visible = on; if (on) { this.resize(); this.need = true; } else { if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; } for (const t of Object.values(this.tex)) t.dispose(); } }
  capture() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }
  // ---- painting on the model: where on the gun (object space) is under the mouse ----
  pick(clientX, clientY) { if (!this.mesh) return null; const r = this.renderer.domElement.getBoundingClientRect(); const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera); const hit = this.ray.intersectObject(this.mesh, false)[0]; if (!hit || (hit.face && hit.face.materialIndex === 1)) return null;   /* a scope's lens (material 1) takes no paint */
    /* ax: |x - cx| interpolated from the triangle's corners, for the fold of top / bottom faces (fold.js) */
    /* rb: the part's band in y there (fold.js foldRuns), interpolated like the shader's vRb */
    let ax = null, rb = null; if (hit.face) { const ga = this.mesh.geometry.attributes, pa = ga.position, xs = ga.aXs, ra = ga.aRb, f = hit.face, A = new THREE.Vector3().fromBufferAttribute(pa, f.a), B = new THREE.Vector3().fromBufferAttribute(pa, f.b), C = new THREE.Vector3().fromBufferAttribute(pa, f.c), w = new THREE.Vector3();
      if (THREE.Triangle.getBarycoord(hit.point, A, B, C, w)) { const ip = (at, get) => w.x * get(at, f.a) + w.y * get(at, f.b) + w.z * get(at, f.c); ax = ip(xs, (a, i) => a.getX(i)); rb = [ip(ra, (a, i) => a.getX(i)), ip(ra, (a, i) => a.getY(i))]; } }
    return { p: hit.point.clone(), n: hit.face ? hit.face.normal.clone() : new THREE.Vector3(1, 0, 0), ax, rb, cx: this.cx }; }
  setPaintMode(on) { this.paintMode = on; this.controls.mouseButtons = on ? { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }; this.renderer.domElement.style.cursor = on ? 'crosshair' : ''; }
  // ---- presentation output ----
  // size, pixel ratio, background and clear colour always come back (finally), also when fn throws or its promise rejects;
  // panel resizes wait meanwhile (_hold) so a recording keeps one size
  async withSize(w, h, bg, fn) { const R = this.renderer, cv = R.domElement, oldPR = R.getPixelRatio(), oldW = cv.width, oldH = cv.height, oldAsp = this.camera.aspect, oldBg = this.scene.background, oldCC = R.getClearColor(new THREE.Color()), oldCA = R.getClearAlpha(); this._hold = true;
    try {
      /* bg 'scene' keeps the preview's own background (the user's colour or picture) */
      R.setPixelRatio(1); R.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this._fitBg();
      if (bg === 'transparent') { this.scene.background = null; R.setClearColor(0x000000, 0); } else if (bg === 'light') this.scene.background = new THREE.Color('#e9eaec'); else if (bg === 'dark') this.scene.background = new THREE.Color('#141518');
      return await fn();
    } finally { this._hold = false; this.scene.background = oldBg; R.setClearColor(oldCC, oldCA); R.setPixelRatio(oldPR); R.setSize(oldW / oldPR, oldH / oldPR, false); this.camera.aspect = oldAsp; this.camera.updateProjectionMatrix(); this.resize(); this.need = true; } }
  // toBlob gives null when the canvas cannot be read (too big for a weak GPU, lost context): reject instead of hanging
  renderStill(w, h, bg) { if (this.lost) return Promise.reject(new Error('WebGL yok')); return this.withSize(w, h, bg, () => { this.renderer.render(this.scene, this.camera); return new Promise((res, rej) => this.renderer.domElement.toBlob(b => b ? b.arrayBuffer().then(res, rej) : rej(new Error('PNG oluşturulamadı.')), 'image/png')); }); }
  // a full turn around the gun recorded from the canvas (MP4 when the platform can, WebM otherwise)
  // a hardware encoder can return nothing (busy GPU): then the next format is tried
  async recordTurntable(opts = {}, onProgress) {
    const types = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].filter(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)); if (!types.length) throw new Error('Video kaydı desteklenmiyor');
    if (this.lost) throw new Error('WebGL yok');
    // a format whose recorder cannot even start is skipped like an empty one; a lost context ends everything
    // a file below about 2.5 KB per second is a cut-off or frameless recording (a 2 s VP9 of 4 KB held almost no turn): it counts as empty and the next format is tried
    let failed = 0; const min = Math.max(2000, (+opts.seconds || 6) * 2500);
    for (const type of types) { let r; try { r = await this._record(opts, onProgress, type); } catch (e) { if (e && e.message === 'WebGL yok') throw e; console.warn('turntable: recorder failed with', type, e); failed++; continue; } if (r.buf.byteLength > min) return r; console.warn('turntable: empty or too small video with', type, r.buf.byteLength, 'bytes'); }
    throw new Error(failed === types.length ? 'Video kaydı desteklenmiyor' : 'Video kaydı boş çıktı'); }
  // every way out (normal stop, recorder error, a stop that never comes, lost context, an exception) settles the promise once,
  // stops the tracks, puts the camera back and releases the render loop; the turn follows the wall clock, so slow software frames only mean fewer frames
  // the recorder is stopped once (halt: flag + state guard); a recorder error or a format that never delivers data gives an empty result (bad), so the next format is tried
  _record({ seconds = 6, w = 1920, h = 1080, fps = 30, bg = 'dark' } = {}, onProgress, type) {
    return this.withSize(w, h, bg, () => new Promise((resolve, reject) => {
      const cam = this.camera.position.clone(), quat = this.camera.quaternion.clone(), chunks = []; let stream = null, rec = null, over = false, dog = 0, stopping = false, ready = false, bad = false, t0 = 0;
      const halt = () => { if (stopping) return; stopping = true; try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) { } };
      const finish = (err, out) => { if (over) return; over = true; clearTimeout(dog); this.recording = false; halt(); try { if (stream) stream.getTracks().forEach(t => t.stop()); } catch (e) { } this.camera.position.copy(cam); this.camera.quaternion.copy(quat); if (err) reject(err); else resolve(out); };
      const collect = async () => { try { const blob = new Blob(bad ? [] : chunks, { type }); finish(null, { buf: await blob.arrayBuffer(), ext: type.includes('mp4') ? 'mp4' : 'webm' }); } catch (e) { finish(e); } };
      // the watchdog is generous: a software encoder on a weak CPU can still be flushing long after stop()
      const stopRec = (ms = 20000 + seconds * 1000) => { if (stopping || over) return; dog = setTimeout(collect, ms); halt(); };
      // rAF does not run while the window is hidden or minimised: a timer takes the step then
      const next = (f) => { let ran = false; const g = () => { if (!ran) { ran = true; f(); } }; requestAnimationFrame(g); setTimeout(g, 250); };
      const t = this.controls.target.clone(), off = cam.clone().sub(t), r = Math.hypot(off.x, off.z), y = off.y, a0 = Math.atan2(off.x, off.z), dur = seconds * 1000; let start = 0;
      const step = () => { if (over || stopping) return; if (this.lost) { stopRec(); finish(new Error('WebGL yok')); return; }
        try {
          /* a hardware encoder (Intel H.264, sometimes VP9) can take 2 to 5 s before its first data and drops the frames before that: the start pose is shown until data has come out, then the whole turn runs; no data within 8 s = this format does not work here */
          if (!start) { if (!ready) { if (performance.now() - t0 < 8000) { this.renderer.render(this.scene, this.camera); next(step); return; } console.warn('turntable: no data within 8 s with', type); bad = true; stopRec(3000); return; } start = performance.now(); }
          const k = Math.min(1, (performance.now() - start) / dur), a = a0 + k * Math.PI * 2; this.camera.position.set(t.x + Math.sin(a) * r, t.y + y, t.z + Math.cos(a) * r); this.camera.lookAt(t); this.renderer.render(this.scene, this.camera); onProgress && onProgress(k);
          if (k < 1) next(step); else { this.renderer.render(this.scene, this.camera); setTimeout(() => { if (stopping || over) return; try { rec.requestData(); } catch (e) { } setTimeout(() => stopRec(), 350); }, 150); } } catch (e) { stopRec(); finish(e); } };
      try {
        this.recording = true; stream = this.renderer.domElement.captureStream(fps); rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: w * h * 6 });
        rec.ondataavailable = (e) => { if (e.data.size) { chunks.push(e.data); ready = true; } }; rec.onerror = (e) => { console.warn('turntable: recorder error', type, e.error || e); bad = true; stopRec(3000); }; rec.onstop = collect;
        // one frame before the clock starts: on software rendering the first draw compiles the shaders and can take longer than the whole turn
        this.renderer.render(this.scene, this.camera); rec.start(250); t0 = performance.now(); next(step);
      } catch (e) { finish(e); } })); }
}
