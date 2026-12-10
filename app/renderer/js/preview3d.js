// Live 3D preview with three.js. Same side projection as the Blender kits: texture x from object z, y from object y,
// the L and R maps mixed by the object-space normal.x, top/bottom faces read a blurred (mip-biased) colour.
import * as THREE from 'three';
// vendored from three/examples/jsm (electron-builder drops "examples" folders from node_modules)
import { OrbitControls } from '../vendor/OrbitControls.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';

export class Preview3D {
  constructor(wrap) {
    this.wrap = wrap; this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); this.ray = new THREE.Raycaster(); this.paintMode = false;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.toneMappingExposure = 1.0;  // Neutral keeps the painted colours saturated (AgX washed them out)
    wrap.append(this.renderer.domElement);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#16171b');
    const pm = new THREE.PMREMGenerator(this.renderer); this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environment = this.envTex;
    this.key = new THREE.DirectionalLight('#ffffff', 1.6); this.key.position.set(30, 40, 20); this.scene.add(this.key);
    this.rim = new THREE.DirectionalLight('#9fb8ff', 0.8); this.rim.position.set(-30, 10, -30); this.scene.add(this.rim);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 2000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement); this.controls.enableDamping = true; this.controls.addEventListener('change', () => this.need = true);
    this.mesh = null; this.tex = {}; this.need = true; this.visible = false;
    new ResizeObserver(() => this.resize()).observe(wrap); this.resize();
    const loop = () => { requestAnimationFrame(loop); if (!this.visible || this.recording) return; this.controls.update(); if (this.need) { this.need = false; this.renderer.render(this.scene, this.camera); } }; loop();
  }
  resize() { const r = this.wrap.getBoundingClientRect(); if (r.width < 2) return; this.renderer.setSize(r.width, r.height, false); this.camera.aspect = r.width / r.height; this.camera.updateProjectionMatrix(); this.need = true; }
  setEnv(kind) {
    const k = { studio: [1.0, 1.6, '#ffffff', '#16171b'], dark: [0.35, 2.2, '#ffffff', '#08090b'], warm: [0.8, 1.8, '#ffd9a8', '#1d1712'] }[kind] || [1, 1.6, '#fff', '#16171b'];
    this.scene.environmentIntensity = k[0]; this.key.intensity = k[1]; this.key.color.set(k[2]); this.scene.background = new THREE.Color(k[3]); this.need = true;
  }
  setGun(meta, buf) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    const dv = new DataView(buf), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true); let o = 12;
    const pos = new Float32Array(buf, o, nv * 3); o += nv * 12; const nor = new Int8Array(buf, o, nv * 3); o += nv * 3; o += (4 - (nv * 3) % 4) % 4; const idx = new Uint32Array(buf.slice(o, o + ni * 4));
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 3, true)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingBox(); this.meta = meta;
    this.mat = this.makeMaterial(meta); this.mesh = new THREE.Mesh(geo, this.mat); this.scene.add(this.mesh);
    this.box = geo.boundingBox; this.reset();
  }
  makeMaterial(meta) {
    const blank = (c) => { const t = new THREE.DataTexture(new Uint8Array(c), 1, 1); t.needsUpdate = true; return t; };
    const U = { cL: { value: blank([128, 128, 128, 255]) }, cR: { value: blank([128, 128, 128, 255]) }, mL: { value: blank([0, 140, 51, 255]) }, mR: { value: blank([0, 140, 51, 255]) },
      hL: { value: blank([128, 128, 128, 255]) }, hR: { value: blank([128, 128, 128, 255]) }, eL: { value: blank([0, 0, 0, 255]) }, eR: { value: blank([0, 0, 0, 255]) },
      win: { value: new THREE.Vector4(meta.z[0], meta.z[1], meta.y[0], meta.y[1]) }, bumpK: { value: 2.2 }, emitK: { value: 3.0 } };
    this.U = U;
    const m = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 1, clearcoat: 1, clearcoatRoughness: 0.08 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying vec3 vObjPos; varying vec3 vObjN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position; vObjN = normal;');
      sh.fragmentShader = `varying vec3 vObjPos; varying vec3 vObjN;
uniform sampler2D cL, cR, mL, mR, hL, hR, eL, eR; uniform vec4 win; uniform float bumpK, emitK;
vec2 kUV(vec3 p) { return vec2((win.x - p.z) / (win.x - win.y), (win.w - p.y) / (win.w - win.z)); }
float kH(vec2 uvl, float f) { return mix(texture2D(hR, vec2(1.0 - uvl.x, uvl.y)).r, texture2D(hL, uvl).r, f); }
vec3 kPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) { vec3 vSigmaX = dFdx(surf_pos); vec3 vSigmaY = dFdy(surf_pos); vec3 vN = surf_norm; vec3 R1 = cross(vSigmaY, vN); vec3 R2 = cross(vN, vSigmaX); float fDet = dot(vSigmaX, R1) * faceDir; vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2); return normalize(abs(fDet) * surf_norm - vGrad); }
` + sh.fragmentShader
        .replace('#include <map_fragment>', `vec3 kn = normalize(vObjN); vec2 uvL = kUV(vObjPos); vec2 uvR = vec2(1.0 - uvL.x, uvL.y);
float kf = smoothstep(-0.04, 0.04, kn.x); float kTop = 1.0 - smoothstep(0.22, 0.55, abs(kn.x)); float kBias = kTop * 4.5;
vec4 kCol = mix(texture2D(cR, uvR, kBias), texture2D(cL, uvL, kBias), kf);
vec4 kMtl = mix(texture2D(mR, uvR), texture2D(mL, uvL), kf);
vec4 kEmi = mix(texture2D(eR, uvR), texture2D(eL, uvL), kf);
diffuseColor.rgb *= kCol.rgb;`)
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * kMtl.r;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(0.04, roughness * kMtl.g);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = kEmi.rgb * emitK;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ float h0 = kH(uvL, kf); vec2 dx = dFdx(uvL), dy = dFdy(uvL); vec2 dH = vec2(kH(uvL + dx, kf) - h0, kH(uvL + dy, kf) - h0) * bumpK * (1.0 - kTop);
  normal = kPerturb(-vViewPosition, normal, dH, faceDirection); }`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = clearcoat * kMtl.b;\n#endif');
    };
    return m;
  }
  // maps: { L: {color, mtl, hei, emi}, R: {...} } canvases at texture size
  setMaps(maps, sides = ['L', 'R']) {
    for (const s of sides) for (const [k, u, srgb] of [['color', 'c', true], ['mtl', 'm', false], ['hei', 'h', false], ['emi', 'e', true]]) {
      const key = u + s, cnv = maps[s][k]; let t = this.tex[key];
      if (!t || t.image !== cnv) { if (t) t.dispose(); t = new THREE.CanvasTexture(cnv); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; this.tex[key] = t; this.U[key].value = t; }
      t.needsUpdate = true;
    }
    this.need = true;
  }
  reset() { if (!this.box) return; const b = this.box, c = new THREE.Vector3(); b.getCenter(c); const len = b.max.z - b.min.z;
    this.controls.target.copy(c); this.camera.position.set(c.x + len * 1.25, c.y + len * 0.28, c.z + len * 0.35); this.camera.fov = 30; this.camera.updateProjectionMatrix(); this.controls.update(); this.need = true; }
  fps() { if (!this.box) return; const b = this.box, len = b.max.z - b.min.z, hgt = b.max.y - b.min.y;
    this.camera.position.set(b.max.x + len * 0.22, b.max.y + hgt * 0.25, b.min.z - len * 0.22); this.controls.target.set(b.min.x - len * 0.05, b.min.y + hgt * 0.55, b.max.z + len * 0.25); this.camera.fov = 50; this.camera.updateProjectionMatrix(); this.controls.update(); this.need = true; }
  show(on) { this.visible = on; if (on) { this.resize(); this.need = true; } }
  capture() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }
  // ---- painting on the model: where on the gun (object space) is under the mouse ----
  pick(clientX, clientY) { if (!this.mesh) return null; const r = this.renderer.domElement.getBoundingClientRect(); const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera); const hit = this.ray.intersectObject(this.mesh, false)[0]; if (!hit) return null; return { p: hit.point.clone(), n: hit.face ? hit.face.normal.clone() : new THREE.Vector3(1, 0, 0) }; }
  setPaintMode(on) { this.paintMode = on; this.controls.mouseButtons = on ? { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }; this.renderer.domElement.style.cursor = on ? 'crosshair' : ''; }
  // ---- presentation output ----
  withSize(w, h, bg, fn) { const R = this.renderer, cv = R.domElement, oldPR = R.getPixelRatio(), oldW = cv.width, oldH = cv.height, oldAsp = this.camera.aspect, oldBg = this.scene.background;
    R.setPixelRatio(1); R.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (bg === 'transparent') { this.scene.background = null; R.setClearColor(0x000000, 0); } else if (bg === 'light') this.scene.background = new THREE.Color('#e9eaec'); else if (bg === 'dark') this.scene.background = new THREE.Color('#141518');
    const done = () => { this.scene.background = oldBg; R.setClearColor(0x000000, 1); R.setPixelRatio(oldPR); R.setSize(oldW / oldPR, oldH / oldPR, false); this.camera.aspect = oldAsp; this.camera.updateProjectionMatrix(); this.resize(); this.need = true; };
    return Promise.resolve(fn()).finally(done); }
  renderStill(w, h, bg) { return this.withSize(w, h, bg, () => { this.renderer.render(this.scene, this.camera); return new Promise(res => this.renderer.domElement.toBlob(b => b.arrayBuffer().then(res), 'image/png')); }); }
  // a full turn around the gun recorded from the canvas (MP4 when the platform can, WebM otherwise)
  // a hardware encoder can return nothing (busy GPU): then the next format is tried
  async recordTurntable(opts = {}, onProgress) {
    const types = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].filter(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)); if (!types.length) throw new Error('Video kaydı desteklenmiyor');
    for (const type of types) { const r = await this._record(opts, onProgress, type); if (r.buf.byteLength > 2000) return r; console.warn('turntable: empty video with', type); }
    throw new Error('Video kaydı boş çıktı'); }
  _record({ seconds = 6, w = 1920, h = 1080, fps = 30, bg = 'dark' } = {}, onProgress, type) {
    return this.withSize(w, h, bg, () => new Promise((resolve) => {
      const stream = this.renderer.domElement.captureStream(fps), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: w * h * 6 }), chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data); rec.onerror = () => { try { rec.stop(); } catch (e) { } };
      rec.onstop = async () => { stream.getTracks().forEach(t => t.stop()); const blob = new Blob(chunks, { type }); resolve({ buf: await blob.arrayBuffer(), ext: type.includes('mp4') ? 'mp4' : 'webm' }); };
      const t = this.controls.target.clone(), off = this.camera.position.clone().sub(t), r = Math.hypot(off.x, off.z), y = off.y, a0 = Math.atan2(off.x, off.z), start = performance.now(), dur = seconds * 1000; this.recording = true;
      rec.start(250); const step = () => { const k = Math.min(1, (performance.now() - start) / dur), a = a0 + k * Math.PI * 2; this.camera.position.set(t.x + Math.sin(a) * r, t.y + y, t.z + Math.cos(a) * r); this.camera.lookAt(t); this.renderer.render(this.scene, this.camera); onProgress && onProgress(k);
        if (k < 1) requestAnimationFrame(step); else { this.renderer.render(this.scene, this.camera); setTimeout(() => { try { rec.requestData(); } catch (e) { } setTimeout(() => { this.recording = false; rec.stop(); }, 350); }, 150); } }; requestAnimationFrame(step); })); }
}
