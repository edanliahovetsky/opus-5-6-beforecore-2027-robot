// Offline-quality renderer for the film: every output frame averages many sub-frames with a moving shutter, a real lens aperture,
// area lights and a shadow-casting sky, which gives motion blur, depth of field, soft shadows and ambient occlusion at once.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
export const IN = .0254, D2R = Math.PI / 180;
export const W = (x, y, z) => new THREE.Vector3(x * IN, z * IN, -y * IN);          // robot or field inches (Z up) -> world meters (Y up)
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Stage {
  constructor(canvas, w, h) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    r.setPixelRatio(1); r.localClippingEnabled = true; r.setSize(w, h, false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.w = w; this.h = h; this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(30, w / h, .02, 60);
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(studio(), .025).texture;
    this.sun = light(this.scene, 4096); this.sky = light(this.scene, 2048); this.rim = light(this.scene, 0);
    const f = { type: THREE.HalfFloatType, samples: 4 }; this.rt = new THREE.WebGLRenderTarget(w, h, f);
    this.acc = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.LinearFilter }); this.bl = [0, 1].map(() => new THREE.WebGLRenderTarget(w >> 2, h >> 2, { type: THREE.HalfFloatType }));
    this.add = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: VS, fragmentShader: 'uniform sampler2D t; uniform float k; varying vec2 v; void main(){ gl_FragColor = vec4(min(texture2D(t, v).rgb, vec3(12.)) * k, 1.); }', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true }));
    this.blur = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, cut: { value: 0 } }, vertexShader: VS, fragmentShader: BLUR, depthTest: false }));
    this.cap = document.createElement('canvas'); this.cap.width = w; this.cap.height = h; this.capTex = new THREE.CanvasTexture(this.cap); this.capTex.colorSpace = THREE.SRGBColorSpace;
    this.out = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: this.acc.texture }, b: { value: this.bl[0].texture }, c: { value: this.capTex }, ca: { value: 0 }, cd: { value: 0 }, fade: { value: 1 }, ex: { value: 1 }, seed: { value: 0 }, res: { value: new THREE.Vector2(w, h) } }, vertexShader: VS, fragmentShader: OUT, depthTest: false }));
    this.mrt = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { type: THREE.HalfFloatType, samples: 4 }); this.mcam = new THREE.PerspectiveCamera(30, w / h, .02, 60); this.mirror = null;
    this.mu = { mT: { value: this.mrt.texture }, mM: { value: new THREE.Matrix4() }, mK: { value: 0 }, mJ: { value: new THREE.Vector2() } };
    this.look = { sun: 3, sky: 1.2, env: .5, rim: 0, sunDir: [.5, .55, .8], center: [0, 0, 6], radius: 40, ex: 1, sunSize: .06 };
  }
  /** Satin floor: reflects the scene, blurred by moving the lookup a little in every sub-frame. */
  mirrorFloor(mesh) {
    this.mirror = mesh; mesh.material.onBeforeCompile = s => { Object.assign(s.uniforms, this.mu); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mM; varying vec4 mP;').replace('#include <project_vertex>', '#include <project_vertex>\nmP = mM * modelMatrix * vec4(transformed, 1.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D mT; uniform float mK; uniform vec2 mJ; varying vec4 mP;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\nfloat mF = .05 + .95 * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 4.); gl_FragColor.rgb += min(texture2D(mT, mP.xy / mP.w * .5 + .5 + mJ).rgb, vec3(4.)) * mF * mK;'); };
  }
  setLook(l) { Object.assign(this.look, l); }
  /** place(time) must put the scene and camera ({pos, at, fov, focus, ap}) at an absolute time. */
  frame(place, t, { n = 16, shutter = 1 / 120, fade = 1, caption = 0, seed = 0 } = {}) {
    const { r, cam, scene } = this, ac = r.autoClear; r.setRenderTarget(this.acc); r.setClearColor(0, 1); r.clear();
    this.add.material.uniforms.k.value = 1 / n;
    for (let i = 0; i < n; i++) {
      const c = place(t + (i + halton(i + 1, 7)) / n * shutter), L = this.look, a = halton(i + 1, 2), b = halton(i + 1, 3), g = halton(i + 1, 5);
      const th = 2 * Math.PI * b, rr = Math.sqrt(a) * (c.ap || 0) * IN, fwd = c.at.clone().sub(c.pos).normalize(), rt = new THREE.Vector3().crossVectors(fwd, cam.up).normalize(), up = new THREE.Vector3().crossVectors(rt, fwd);
      const fd = (c.focus || c.at).clone().sub(c.pos).dot(fwd), ox = rr * Math.cos(th), oy = rr * Math.sin(th);
      cam.fov = c.fov; cam.position.copy(c.pos); cam.lookAt(c.at); cam.position.addScaledVector(rt, ox).addScaledVector(up, oy); cam.near = Math.max(.01, fd * .02); cam.far = 80; cam.updateProjectionMatrix();
      const e = cam.projectionMatrix.elements, s = 1 / Math.tan(c.fov * D2R / 2);                         // shift the frustum so the focus plane stays put
      e[8] += -ox / fd * s / cam.aspect + (halton(i + 1, 11) - .5) * 2 / this.w; e[9] += -oy / fd * s + (halton(i + 1, 13) - .5) * 2 / this.h;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const C = W(...L.center), R = L.radius * IN, sd = W(...L.sunDir).normalize(), j = new THREE.Vector3(halton(i + 1, 3) - .5, halton(i + 1, 5) - .5, halton(i + 1, 2) - .5).multiplyScalar(2 * L.sunSize);
      aim(this.sun, C, sd.add(j).normalize(), R, L.sun);
      const phi = 2 * Math.PI * g, cz = L.below ? 1 - 2 * a : Math.sqrt(1 - a * .92), sn = Math.sqrt(1 - cz * cz);
      aim(this.sky, C, new THREE.Vector3(sn * Math.cos(phi), cz, sn * Math.sin(phi)), R, L.sky); aim(this.rim, C, W(...(L.rimDir || [-1, .4, .5])).normalize(), R, L.rim);
      scene.environmentIntensity = L.env; r.autoClear = true; r.shadowMap.autoUpdate = true;
      if (this.mirror?.visible && (L.mirror ?? 0) > 0) {
        const m = this.mcam; m.fov = c.fov * 1.12; m.aspect = cam.aspect; m.near = cam.near; m.far = cam.far; m.up.set(0, -1, 0); m.position.copy(cam.position).setY(-cam.position.y); m.lookAt(m.position.x + fwd.x, m.position.y - fwd.y, m.position.z + fwd.z); m.updateProjectionMatrix(); m.updateMatrixWorld();
        this.mu.mM.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse); this.mu.mK.value = L.mirror; this.mu.mJ.value.set((halton(i + 1, 17) - .5) * .008 / cam.aspect, (halton(i + 1, 3) - .5) * .022);
        this.mirror.visible = false; r.setRenderTarget(this.mrt); r.setClearColor(L.bg ?? 0x0b0c0e, 1); r.render(scene, m); this.mirror.visible = true; r.shadowMap.autoUpdate = false;
      } else this.mu.mK.value = 0;
      r.setRenderTarget(this.rt); r.setClearColor(L.bg ?? 0x0b0c0e, 1); r.render(scene, cam);
      r.autoClear = false; this.add.material.uniforms.t.value = this.rt.texture; r.setRenderTarget(this.acc); this.add.render(r);
    }
    const u = this.blur.material.uniforms, q = (src, dst, x, y, cut) => { u.t.value = src; u.d.value.set(x, y); u.cut.value = cut; r.setRenderTarget(dst); this.blur.render(r); };
    q(this.acc.texture, this.bl[0], 0, 0, 1.1); for (const k of [1, 2.2, 4]) { q(this.bl[0].texture, this.bl[1], k * 4 / this.w, 0, 0); q(this.bl[1].texture, this.bl[0], 0, k * 4 / this.h, 0); }
    const o = this.out.material.uniforms; o.ca.value = caption; o.cd.value = this.dark ?? 0; o.fade.value = fade; o.ex.value = this.look.ex; o.seed.value = seed; r.setRenderTarget(null); this.out.render(r); r.autoClear = ac;
  }
  /** Screen positions for labels [{ at: world point, text, dx, dy (px at 1080p), a: opacity, small }] seen by camera c. */
  project(c, L) {
    const k = new THREE.PerspectiveCamera(c.fov, this.w / this.h, .01, 100); k.position.copy(c.pos); k.lookAt(c.at); k.updateMatrixWorld(true); k.updateProjectionMatrix();
    return L.filter(l => l && (l.a ?? 1) > .01).map(l => { const v = l.at.clone().project(k); return { ...l, x: (v.x * .5 + .5) * this.w, y: (.5 - v.y * .5) * this.h, a: l.a ?? 1 }; });
  }
  caption(title, lines = [], side = 'left', a = 1, labels = []) {
    const k = `${title}|${lines}|${side}|${a.toFixed(3)}|${labels.map(l => [l.text, l.x.toFixed(1), l.y.toFixed(1), l.a.toFixed(2)])}`; if (k === this._k) return; this._k = k; this.dark = title ? a : 0;
    const g = this.cap.getContext('2d'), s = this.h / 1080; g.clearRect(0, 0, this.w, this.h); g.textBaseline = 'alphabetic';
    const x = side === 'left' ? 96 * s : side === 'center' ? this.w / 2 : this.w - 96 * s; g.textAlign = side === 'left' ? 'left' : side === 'center' ? 'center' : 'right';
    const y = this.h - (96 + 34 * lines.length) * s; g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 18 * s; g.globalAlpha = a;
    if (title) { g.font = `600 ${40 * s}px "Segoe UI", Inter, sans-serif`; g.fillStyle = '#f3f4f6'; g.fillText(title, x, y); }
    g.font = `400 ${24 * s}px "Segoe UI", Inter, sans-serif`; g.fillStyle = '#b9bec7'; lines.forEach((l, i) => g.fillText(l, x, y + (38 + 34 * i) * s));
    for (const l of labels) {
      const ex = l.x + (l.dx ?? 80) * s, ey = l.y + (l.dy ?? -60) * s, rt = (l.dx ?? 80) >= 0; g.globalAlpha = l.a; g.shadowBlur = 8 * s; g.strokeStyle = 'rgba(243,244,246,.75)'; g.lineWidth = 1.6 * s; g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(ex, ey); g.lineTo(ex + (rt ? 16 : -16) * s, ey); g.stroke();
      g.fillStyle = '#f3f4f6'; g.beginPath(); g.arc(l.x, l.y, 4 * s, 0, 7); g.fill(); g.textAlign = rt ? 'left' : 'right'; g.textBaseline = 'middle'; g.shadowBlur = 14 * s; g.font = `600 ${25 * s}px "Segoe UI", Inter, sans-serif`; const tx = ex + (rt ? 26 : -26) * s; g.fillText(l.text, tx, ey + (l.sub ? -13 * s : 0)); if (l.sub) { g.font = `400 ${20 * s}px "Segoe UI", Inter, sans-serif`; g.fillStyle = '#b9bec7'; g.fillText(l.sub, tx, ey + 15 * s); } g.textBaseline = 'alphabetic';
    }
    g.globalAlpha = 1; this.capTex.needsUpdate = true;
  }
}
const VS = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const BLUR = `uniform sampler2D t; uniform vec2 d; uniform float cut; varying vec2 v; void main(){ if (cut > 0.) { vec3 c = texture2D(t, v).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(cut, cut * 3., l), 1.); return; }
 vec3 s = texture2D(t, v).rgb * .227; s += (texture2D(t, v + d * 1.385).rgb + texture2D(t, v - d * 1.385).rgb) * .316; s += (texture2D(t, v + d * 3.231).rgb + texture2D(t, v - d * 3.231).rgb) * .0703; gl_FragColor = vec4(s, 1.); }`;
const OUT = `uniform sampler2D t, b, c; uniform float ca, cd, fade, ex, seed; uniform vec2 res; varying vec2 v;
 vec3 agx(vec3 x) { const mat3 a = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104);
  x = a * x; x = clamp((log2(max(x, 1e-10)) + 12.47393) / 16.5, 0., 1.); vec3 x2 = x * x, x4 = x2 * x2; x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232;
  float l = dot(x, vec3(.2126, .7152, .0722)); x = pow(max(x, 0.), vec3(1.12)); x = l + (x - l) * 1.28;
  const mat3 i = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116); return i * x; }
 float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
 void main(){ vec3 x = texture2D(t, v).rgb + texture2D(b, v).rgb * .22; vec2 q = v - .5; x *= ex * (1. - dot(q, q) * .55); vec3 o = clamp(agx(x), 0., 1.) * fade;
  o += (h(v * res) - .5) * .012; o *= 1. - cd * .55 * smoothstep(.34, 0., v.y) * smoothstep(1., .25, v.x); vec4 k = texture2D(c, v); k.rgb = pow(max(k.rgb, 0.), vec3(1. / 2.2)); o = mix(o, k.rgb, k.a * ca); gl_FragColor = vec4(o, 1.); }`;
function light(s, size) { const l = new THREE.DirectionalLight('#fff', 1); if (size) { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -.0002; l.shadow.normalBias = .0015; l.shadow.radius = 1.5; } s.add(l, l.target); return l; }
function aim(l, c, d, R, k) { l.intensity = k; l.visible = k > 0; l.target.position.copy(c); l.position.copy(c).addScaledVector(d, R * 3); if (l.castShadow) { const s = l.shadow.camera; s.left = s.bottom = -R; s.right = s.top = R; s.near = R * .5; s.far = R * 6; s.updateProjectionMatrix(); } l.updateMatrixWorld(); l.target.updateMatrixWorld(); }
function studio() {                                                                      // softboxes on black, for clean highlights on metal
  const s = new THREE.Scene(); s.background = new THREE.Color(.012, .013, .016);
  const box = (x, y, z, w, h, k, c = '#fff') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  box(0, 5, 0, 5, 3, 7); box(4.5, 2.4, 2.5, 1.2, 4, 9, '#fff6ea'); box(-4.5, 2, 2, 1, 4, 5, '#e6efff'); box(-2.5, 1.8, -4.5, 4, .7, 8, '#dfeaff'); box(3, .6, -4.6, 1, 3, 4); box(0, 1.2, 5.5, 5, .35, 4); box(0, -4, 0, 9, 9, .10);
  return s;
}
export { THREE };
