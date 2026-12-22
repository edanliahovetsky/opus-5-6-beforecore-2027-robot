// Everything that is not the robot: carpet, field elements (field.glb), venue, lights, Seeds. World = three.js meters, Y up; "inch" is the field frame: inches, Z up.
// What stands still or fades together is one mesh, so the whole field takes about 30 draw calls with shadows. The venue has its light painted in.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadGLB } from '../../shared/robot.js';
import { setupLook } from '../../shared/look.js';
import { detailTexture } from '../../shared/materials.js';
import { Batch, Palette, Sink } from './batch.js';
import { IN, rng } from './util.js';

const rand = rng(77), RED = '#c8372b', BLUE = '#2f63c9';
export const COLORS = { red: RED, blue: BLUE };
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const M4 = THREE.Matrix4, PLASTIC = 'Field plastic', ALU = '6061, clear anodize', CLEAR = 'Polycarbonate, clear', quad = (w, h, at, turn = 0) => new THREE.PlaneGeometry(w, h).applyMatrix4(new M4().makeRotationY(turn).setPosition(...at));
/** Light that reaches a matte surface facing n (world, Y up) in the arena look: lamps above, a little from the sides, two lamps with a direction. Measured from look.js. */
const KEY = new THREE.Vector3(.45, 1.5, .55).normalize(), RIM = new THREE.Vector3(-.6, 1.2, -.5).normalize(), AMBIENT = [.822, .794, .757];
function lit(n) { const y = n.y, e = y > 0 ? .256 + .52 * y + .045 * y * y : .256 + .195 * y, k = 2.6 / Math.PI * Math.max(0, n.dot(KEY)), r = 1.2 / Math.PI * Math.max(0, n.dot(RIM)); return [e + k + .776 * r, e * .97 + .922 * k + .847 * r, e * .94 + .839 * k + r]; }
/** Paint a geometry with a color and the light on it. f(x, y, z) darkens. s: the sheen that every surface has. */
function paint(g, color, f = null, light = true) {
  const c = new THREE.Color(color), p = g.attributes.position, q = g.attributes.normal, a = new Float32Array(p.count * 3), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const L = light ? lit(n.fromBufferAttribute(q, i)) : [1, 1, 1], k = f ? f(p.getX(i), p.getY(i), p.getZ(i)) : 1, s = light ? .022 : 0; a[3 * i] = (c.r + s) * L[0] * k; a[3 * i + 1] = (c.g + s) * L[1] * k; a[3 * i + 2] = (c.b + s) * L[2] * k; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const bare = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; };
/** A picture on flat panels: lit from behind, no reflections. */
const screen = (geo, map, k = 1, x = {}) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(k, k, k), transparent: true, ...x }));
const fader = m => ({ fade(o) { m.visible = o > .02; m.material.opacity = o; m.material.depthWrite = o === 1; } });

// Shadows end softly at the border of the shadow map. When the map travels with the robot, the shadow of a Silo comes in slowly instead of jumping in.
{ const C = THREE.ShaderChunk, k = 'shadowmap_pars_fragment', end = 'return mix( 1.0, shadow, shadowIntensity );', i = C[k].indexOf(end, C[k].indexOf('getShadow( sampler2DShadow')); if (i > 0) C[k] = C[k].slice(0, i) + 'vec2 rim = min( shadowCoord.xy, 1.0 - shadowCoord.xy ); shadow = mix( 1.0, shadow, smoothstep( 0.0, shadowMapSize.x > 3000.0 ? .025 : .14, min( rim.x, rim.y ) ) ); ' + C[k].slice(i); }
export class Arena {
  constructor(renderer, sim) {
    this.sim = sim; this.r = renderer; const s = this.scene = new THREE.Scene(); s.background = new THREE.Color('#0b0d10'); s.fog = new THREE.Fog('#0b0d10', 16, 40);
    this.zup = new THREE.Group(); this.zup.rotation.x = -Math.PI / 2; s.add(this.zup); this.inch = new THREE.Group(); this.inch.scale.setScalar(IN); this.zup.add(this.inch); this.fades = [];
    this.look = setupLook(renderer, s, { preset: 'arena', floor: false, shadowSize: 2048, rimShadow: false }); s.environmentIntensity = .7; s.background = new THREE.Color('#0b0d10'); this.look.key.shadow.radius = 2.4; this.batches = []; detailTexture().anisotropy = 4;
    // Shadows are thrown by simpler shapes. They exist only while the shadow map is drawn.
    this.casters = []; const sm = renderer.shadowMap, render = sm.render; sm.render = (...a) => { const on = this.casters.filter(c => c.userData.on); for (const c of on) c.visible = true; render.apply(sm, a); for (const c of on) c.visible = false; };
  }
  /** Keep the sharp shadow box where the camera looks: tight around the robot, or the whole field. */
  light(x, y, wide) { const k = this.look.key.shadow, r = wide ? 9.4 : 5.2, q = r / 64, grain = 2 * r / k.mapSize.x; this.look.follow(this.at.set(wide ? 0 : Math.round(x / q) * q, 0, wide ? 0 : -Math.round(y / q) * q), r); k.normalBias = Math.max(.016, 3.5 * grain); k.bias = -.0004; }
  at = new THREE.Vector3();
  /** share: 0 to 1 of the people in the stands. */
  crowd(share) { if (this.stands) this.stands.geometry.setDrawRange(0, this.standsN + Math.round(this.crowdN * share) * this.personN); }
  /** fine: the materials for strong graphics cards. They have to be prepared first, see prepare(). */
  detail(fine) { for (const b of this.batches) b.look(!!fine && !!this.ready); }
  /** Compile the fine materials without stopping the picture. */
  prepare(camera) {
    if (this.making) return this.making; const g = new THREE.Group(); for (const b of this.batches) for (const m of b.meshes) { const c = m.clone(); c.material = b.material(m.userData.glass, true); g.add(c); }
    return this.making = this.r.compileAsync(g, camera, this.scene).catch(() => { }).then(() => { this.ready = true; });
  }
  async load(base) {
    const [f, seed] = await Promise.all([loadGLB(`${base}/field.glb`), loadGLB(`${base}/seed.glb`)]); this.field(f.scene); this.venue(); this.makeSeeds(seed.scene);
  }
  // ---------------------------------------------------------------- field elements
  /** Parts that are drawn together. put(): from field.glb, box(): made here, both in field inches. */
  piece() {
    const pal = new Palette(), solid = new Sink(), clear = new Sink(), self = this, P = {
      pal, row: (color, name = PLASTIC, x) => pal.add(name, new THREE.Color(color), x),
      put(name, row, { bone = 0, glass = false } = {}) { const n = self.by[name]; if (!n) { console.warn('field part missing', name); return null; } const to = bone ? n.matrixWorld.clone().invert() : self.toInch; n.traverse(o => { if (o.isMesh) (glass ? clear : solid).add(o.geometry, new M4().multiplyMatrices(to, o.matrixWorld), bone, row); }); return n; },
      box(row, w, d, h, x, y, z, at = null) { const g = new THREE.BoxGeometry(w, d, h).translate(x, y, z); solid.add(g, at, 0, row); },
      done(cast = true) { const b = new Batch(pal); if (solid.nv) self.inch.add(b.mesh(solid.geometry(), { cast })); if (clear.nv) { const m = b.mesh(clear.geometry(), { glass: true, receive: false }); m.renderOrder = 2; self.inch.add(m); } self.batches.push(b); return b; }
    }; return P;
  }
  field(root) {
    const F = this.sim.field, by = this.by = {}; root.traverse(o => { const n = o.userData?.name || o.name; if (n && !o.isLineSegments) by[n.replace(/_/g, ' ')] ??= o; }); root.updateMatrixWorld(true); this.scene.updateMatrixWorld(true); this.toInch = this.inch.matrixWorld.clone().invert();
    const still = this.piece(), barn = still.row('#cfa634'), rail = still.row('#b9bdc2', ALU), pane = still.row('#d6e4ec', CLEAR); this.ends = {}; still.pal.rows[pane].glass = .11;
    for (const [a, col, light, sx, k] of [['Red', '#a4392d', RED, -1, 2], ['Blue', '#274f9e', BLUE, 1, 1]]) {
      still.put(`${a} Barn`, barn); still.put(`Guardrail frame ${k}`, rail); still.put(`Guardrail panel ${k}`, pane, { glass: true });
      // the end wall with its shelf and light strip
      const x = F.WX, e = this.piece(), dark = e.row('#1f2226', 'dark', { rough: .6 }), M = v => v / IN, wx = v => sx * (x + M(v)); e.put(`Alliance wall base ${k}`, e.row('#9ea3a9', ALU)); e.put(`Alliance wall frame ${k}`, e.row('#b9bdc2', ALU)); const wp = e.row('#cfe0ea', CLEAR); e.pal.rows[wp].glass = .075; e.put(`Alliance wall glass ${k}`, wp, { glass: true });
      e.box(e.row(light, 'strip', { rough: .4, glow: 1.3, own: true }), M(.03), M(5.44), M(.035), wx(.01), 0, M(2.045)); e.box(dark, M(.34), M(5.3), M(.03), wx(.24), 0, M(.94)); for (let i = -1; i <= 1; i++) e.box(dark, M(.28), M(.36), M(.2), wx(.24), -M(i * 1.85), M(1.05));
      const c = canvas(512, 384, () => { }), map = tex(c), signs = screen(mergeGeometries([-1, 0, 1].map(i => { const g = quad(.9, .225, [sx * x * IN - sx * .012, 1.82, i * 1.85], -sx * Math.PI / 2), uv = g.attributes.uv; for (let j = 0; j < 4; j++) uv.setY(j, (1 - i + uv.getY(j)) / 3); return g; })), map, .8); this.scene.add(signs); this.ends[a] = { c, map };
      const w = [sx > 0 ? x : -x - 2, -107.8, 0, sx > 0 ? x + 2 : -x, 107.8, 82]; this.fades.push({ list: [e.done(), fader(signs)], boxes: [w], end: sx, o: 1, t: 1 });
      // the two Barn Doors
      const d = this.piece(), wall = d.row(col), chute = d.row('#b9bdc2'), tray = d.row(new THREE.Color(col).multiplyScalar(.5)), white = d.row('#e4e6e8', 'trim', { rough: .6 }), black = d.row('#2a2d31', 'trim', { rough: .6 }), doors = F.doors.filter(q => q.sx === sx);
      for (const sd of ['far side', 'table side']) { d.put(`${a} Barn Door ${sd} wall`, wall); d.put(`${a} Barn Door ${sd} chute`, chute); d.put(`${a} Barn Door ${sd} catch tray`, tray); } for (const q of doors) this.doorTrim(d, q, white, black);
      this.fades.push({ list: [d.done()], boxes: doors.map(q => ({ door: q })), near: sx, o: 1, t: 1 });
    }
    still.done(); this.traps = []; this.counters = []; this.rings = [];
    for (const sd of ['blue', 'red']) {
      const sg = sd === 'blue' ? 1 : -1, silo = F.silos.find(q => q.sg === sg), p = this.piece(), at = new M4().makeRotationZ(silo.fr.rz).setPosition(silo.fr.W(0, 0)[0], silo.fr.W(0, 0)[1], 0), box = p.row('#15171a', 'trim', { rough: .5 }), rings = []; p.put(`Silo shell ${sd} side`, p.row('#6f9d98')); p.put(`Release ramp ${sd} side`, p.row('#5c8782'));
      for (const a of ['Red', 'Blue']) { const r = p.row(a === 'Red' ? RED : BLUE, 'ring', { rough: .35, glow: .2, own: true }); p.put(`${a} opening ${sd} side`, r); rings.push({ r, o: silo.openings.find(q => q.alliance === a.toLowerCase()) }); }
      const flap = p.row('#b8ab85'), traps = silo.openings.map((o, i) => { const n = p.put(`Trapdoor ${sd} side ${i + 1}`, flap, { bone: i + 1 }); p.box(box, 21, 1, 8.5, o.s * 20.5, -.05, 32, at); return { o, bone: i + 1, a: null, base: new M4().multiplyMatrices(this.toInch, n.matrixWorld).multiply(new M4().makeTranslation(0, 34, 39)) }; });
      this.trim(p, at); const c = canvas(256, 192, () => { }), map = tex(c), g = mergeGeometries(silo.openings.map((o, i) => { const q = new THREE.PlaneGeometry(20, 7.5).rotateX(Math.PI / 2).translate(o.s * 20.5, -.6, 32).applyMatrix4(at), uv = q.attributes.uv; for (let j = 0; j < 4; j++) uv.setY(j, (1 - i + uv.getY(j)) / 2); this.counters.push({ o, c, map, y: i * 96, last: '' }); return q; })), shown = screen(g, map, 1.1); this.inch.add(shown);
      const b = p.done(); for (const r of rings) this.rings.push({ ...r, pal: b.palette }); for (const r of traps) this.traps.push({ ...r, b }); this.fades.push({ list: [b, fader(shown)], boxes: [[sg * 85 - 40, Math.min(sg * 105.5, sg * 141.5), 0, sg * 85 + 40, Math.max(sg * 105.5, sg * 141.5), 74]], o: 1, t: 1 });
    }
    this.carpet(by['Carpet']); this.by = null;
  }
  trim(p, at) {
    const edge = p.row('#3f5c59', 'trim', { rough: .5 }), add = (x, y, z, w, d, h) => p.box(edge, w, d, h, x, y, z, at);
    for (const x of [-40, 40]) for (const y of [0, 36]) add(x, y, 37, 1.6, 1.6, 74); for (const y of [0, 36]) add(0, y, 74, 81.6, 1.6, 1.6); for (const x of [-40, 40]) add(x, 18, 74, 1.6, 36, 1.6);
    for (const sx of [1, -1]) { add(sx * 26.5, -.2, 13.6, 22, .8, 1.2); for (const e of [1, -1]) add(sx * 26.5 + e * 10.6, -.2, 6.8, 1.2, .8, 13.6); } add(0, -.2, 57, 1.4, .6, 34);
  }
  /** Small count displays under the openings. */
  updateCounters() {
    for (const k of this.counters) {
      const s = `${k.o.count}|${k.o.open > 0 ? 1 : 0}`; if (s === k.last) continue; k.last = s; const c = k.c.getContext('2d'), col = k.o.alliance === 'red' ? '#ff6a57' : '#78a4ff'; c.save(); c.translate(0, k.y); c.fillStyle = '#07080a'; c.fillRect(0, 0, 256, 96);
      c.fillStyle = col; c.font = '700 66px "Segoe UI", Arial, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(k.o.open > 0 ? 'OPEN' : String(k.o.count), 16, 52);
      if (!(k.o.open > 0)) for (let i = 0; i < 12; i++) { c.globalAlpha = i < k.o.count ? 1 : i < 10 ? .2 : .1; c.fillRect(104 + (i % 6) * 23, 24 + (i > 5 ? 26 : 0), 17, 20); } c.globalAlpha = 1; c.restore(); k.map.needsUpdate = true;
    }
  }
  doorTrim(p, d, white, dark) {
    const F = this.sim.field, [x, y] = d.fr.W(0, 0), at = new M4().makeRotationZ(d.fr.rz).setPosition(x, y, 0), add = (x, z, w, h, row, y = -.35, dp = .5) => p.box(row, w, dp, h, x, y, z, at);
    for (const q of d.ports) { const px = q.s * F.portOff; for (const s of [1, -1]) add(px + s * 7.1, 9, 1.2, 13.4, white); add(px, 15.6, 15.4, 1.2, white); add(px, 2.4, 15.4, 1.2, white); }
    add(0, 22.4, 82, 1, dark); add(0, 35.6, 82, 1, dark); add(0, 48, F.doorLen, 1.4, dark, 1, 2.6); for (const s of [1, -1]) add(s * 40.2, 29, 1.2, 14, dark);
  }
  // ---------------------------------------------------------------- carpet
  carpet(node) {
    const F = this.sim.field, P = F.F, k = 5.8, W = Math.round(2 * F.WX * k), H = Math.round(2 * F.SY * k), X = x => (x + F.WX) * k, Y = y => (F.SY - y) * k;
    const c = canvas(W, H, g => {
      g.fillStyle = '#6a6e73'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 260; i++) { const x = rand() * W, y = rand() * H, r = 60 + rand() * 260, q = g.createRadialGradient(x, y, 0, x, y, r), l = rand() < .5; q.addColorStop(0, l ? 'rgba(135,140,146,.07)' : 'rgba(40,42,46,.07)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
      // carpet rolls are 12 ft wide; seams run across the field and are taped
      for (let x = -288; x <= 288; x += 144) { g.fillStyle = 'rgba(30,32,35,.55)'; g.fillRect(X(x) - 1, 0, 2, H); g.fillStyle = 'rgba(86,90,95,.75)'; g.fillRect(X(x) - 5.8, 0, 11.6, H); g.fillStyle = 'rgba(40,42,45,.6)'; g.fillRect(X(x) - 5.8, 0, 1, H); g.fillRect(X(x) + 5, 0, 1, H); }
      const tape = (col, x0, y0, x1, y1) => { g.fillStyle = col; const l = Math.min(X(x0), X(x1)), t = Math.min(Y(y0), Y(y1)); g.fillRect(l, t, Math.abs(X(x1) - X(x0)), Math.abs(Y(y1) - Y(y0))); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(l, t + Math.abs(Y(y1) - Y(y0)) - 1, Math.abs(X(x1) - X(x0)), 1); };
      for (const [s, col] of [[1, '#b8392c'], [-1, '#2f57a8']]) { const S = v => v * s; tape(col, S(-217.5), S(-158.5), S(-215.5), S(91)); tape(col, S(-217.5), S(89), S(-140.5), S(91)); tape(col, S(-142.5), S(89), S(-140.5), S(158.5)); }
      tape('#26282b', -1, -158.5, 1, 158.5);
      // soft contact shading next to everything that stands on the carpet
      g.save(); g.filter = 'blur(26px)'; g.fillStyle = 'rgba(0,0,0,.5)'; for (const s of [1, -1]) { g.fillRect(X(s * 85 - 42), Y(s > 0 ? 143 : -103), 84 * k, 40 * k); g.fillRect(s > 0 ? X(301) : X(-343), Y(100), 42 * k, 200 * k); g.fillRect(0, s > 0 ? 0 : H - 14, W, 14); g.fillRect(s > 0 ? W - 14 : 0, 0, 14, H); }
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.beginPath(); g.moveTo(X(sx * 272), Y(sy * 160)); g.lineTo(X(sx * 347), Y(sy * 104)); g.lineTo(X(sx * 360), Y(sy * 170)); g.fill(); } g.restore();
    });
    // Matte and always facing up, so the light on it is one number: far cheaper than the full material, and it fills half the picture.
    const m = new THREE.MeshLambertMaterial({ map: tex(c) }); m.onBeforeCompile = s => {
      s.uniforms.uSurf = { value: detailTexture() }; s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vIn;\nvoid main() { vIn = position.xy;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec2 vIn; uniform highp sampler2DArray uSurf; uniform mat3 normalMatrix;\nvoid main() { vec4 pile = texture( uSurf, vec3( vIn * .22, 4.0 ) );')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= 1.0 + ( pile.z - .5 ) * 1.1;').replace('#include <normal_fragment_maps>', 'normal = normalize( normal + ( normalize( normalMatrix[ 0 ] ) * ( pile.x * 2.0 - 1.0 ) + normalize( normalMatrix[ 1 ] ) * ( pile.y * 2.0 - 1.0 ) ) * .55 );')
        .replace('#include <lights_fragment_maps>', `irradiance += vec3( ${AMBIENT.map(v => (v * Math.PI).toFixed(3)).join(', ')} ); float graze = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 ); reflectedLight.indirectDiffuse += .35 * graze * irradiance * RECIPROCAL_PI * ( diffuseColor.rgb * 2.0 + .02 );`);
    }; m.customProgramCacheKey = () => 'carpet';
    const sink = []; node.traverse(o => { if (o.isMesh) sink.push(o.geometry.clone().applyMatrix4(new M4().multiplyMatrices(this.toInch, o.matrixWorld))); }); const g = sink[0], p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[2 * i] = (p.getX(i) + F.WX) / (2 * F.WX); uv[2 * i + 1] = (p.getY(i) + F.SY) / (2 * F.SY); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; this.inch.add(mesh);
  }
  // ---------------------------------------------------------------- venue
  venue() {
    const s = this.scene, parts = [], tint = (g, color, f, light) => { parts.push(bare(paint(g.index ? g.toNonIndexed() : g, color, f, light))); }, box = (w, h, d, color, x, y, z) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
    tint(new THREE.PlaneGeometry(60, 44).rotateX(-Math.PI / 2).translate(0, -.012, 0), '#23262a');
    const drape = tex(canvas(1024, 256, (g, w, h) => { for (let x = 0; x < w; x++) { const v = 20 + 11 * Math.sin(x * .19) + 6 * Math.sin(x * .071 + 1) + 4 * rand(); g.fillStyle = `rgb(${v},${v + 2},${v + 6})`; g.fillRect(x, 0, 1, h); } const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(0,0,0,.85)'); q.addColorStop(.6, 'rgba(0,0,0,.15)'); q.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = q; g.fillRect(0, 0, w, h); })); drape.wrapS = THREE.RepeatWrapping;
    s.add(new THREE.Mesh(mergeGeometries([[0, -11.6, 0, 34], [0, 11.6, Math.PI, 34], [-15.5, 0, Math.PI / 2, 24], [15.5, 0, -Math.PI / 2, 24]].map(([x, z, ry, w]) => { const g = paint(quad(w, 7.5, [x, 3.6, z], ry), '#fff'), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setX(i, uv.getX(i) * w / 6); return g; })), new THREE.MeshBasicMaterial({ map: drape, vertexColors: true })));
    // stands with people on both long sides
    const seat = [], dim = (l, k) => l.map(c => new THREE.Color(c).multiplyScalar(k)), shirts = dim(['#5b6470', '#6e4441', '#445370', '#7c8086', '#4c5a4a', '#75694c', '#2f3338', '#5f5666'], .32), skin = dim(['#c99b7a', '#8d5f43', '#e0b797', '#5f4030'], .4);
    for (const sz of [1, -1]) for (let r = 0; r < 6; r++) { const z = sz * (7.4 + r * .62), y = .28 + r * .34; box(17, .1, .56, '#1d2024', 0, y, z); box(17, y, .06, '#1a1c20', 0, y / 2 - .05, z - sz * .28); for (let x = -8.2; x < 8.3; x += .46) if (rand() < .8) seat.push([x + (rand() - .5) * .12, y + .05, z + (rand() - .5) * .08, sz]); }
    for (let i = seat.length - 1, mix = rng(5); i > 0; i--) { const j = Math.floor(mix() * (i + 1)); [seat[i], seat[j]] = [seat[j], seat[i]]; }      // mixed order, so a smaller crowd is thinner everywhere
    // truss, lamps, scoreboard housings
    const bar = (r, l) => new THREE.CylinderGeometry(r, r, l, 5, 1, true); for (const z of [-3.2, 3.2]) { for (const [dy, dz] of [[0, -.15], [0, .15], [.28, 0]]) tint(bar(.024, 22).rotateZ(Math.PI / 2).translate(0, 6.6 + dy, z + dz), '#4a4f55'); for (let x = -11; x < 11; x += .55) { tint(bar(.012, .44).rotateZ(.66).translate(x + .13, 6.74, z - .08), '#4a4f55'); tint(bar(.012, .44).rotateZ(-.66).translate(x + .4, 6.74, z + .08), '#4a4f55'); } for (let x = -9; x <= 9; x += 3) { tint(new THREE.CylinderGeometry(.1, .15, .3, 10).translate(x, 6.38, z), '#1b1d20'); tint(new THREE.CircleGeometry(.135, 12).rotateX(Math.PI / 2).translate(x, 6.225, z), '#fff6e6', null, false); } }
    for (const sx of [-1, 1]) box(.12, 1.6, 4.8, '#121417', sx * 11.68, 5.35, 0); this.standsN = parts.reduce((a, g) => a + g.attributes.position.count, 0);
    // a person is about 110 triangles: far away and in the dark, nobody counts them
    const body = new THREE.LatheGeometry([[.14, .02], [.172, .32], [.13, .5], [.045, .6]].map(p => new THREE.Vector2(...p)), 8), head = new THREE.SphereGeometry(.102, 8, 5).translate(0, .72, 0), m = new M4(), q = new THREE.Quaternion(), e = new THREE.Euler(), shade = y0 => (x, y) => .62 + .38 * Math.min(1, (y - y0) / .45);
    seat.forEach(([x, y, z, sz]) => { e.set((rand() - .3) * .2 * -sz, rand() * .8, (rand() - .5) * .12); const k = .92 + rand() * .16; m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e), new THREE.Vector3(k, k, k)); tint(body.clone().applyMatrix4(m), shirts[Math.floor(rand() * shirts.length)], shade(y)); tint(head.clone().applyMatrix4(m), skin[Math.floor(rand() * skin.length)]); });
    this.crowdN = seat.length; this.personN = parts.at(-1).attributes.position.count + parts.at(-2).attributes.position.count; const g = mergeGeometries(parts); g.computeBoundingSphere(); this.stands = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true })); s.add(this.stands);
    // hanging scoreboard at both ends
    const c = this.boardC = canvas(1024, 320, () => { }), t = this.boardT = tex(c); s.add(new THREE.Mesh(mergeGeometries([-1, 1].map(sx => quad(4.6, 1.44, [sx * 11.6, 5.35, 0], -sx * Math.PI / 2))), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }))); this.boardLast = ''; this.signs([]);
  }
  /** Driver station signs: every robot's number hangs on its own wall, in the order the robots start in. */
  signs(bots) {
    const row = b => { const y = b.p.y / IN; return y > 36 ? 0 : y < -36 ? 2 : 1; };
    for (const [n, { c, map }] of Object.entries(this.ends)) { const g = c.getContext('2d'), w = c.width, h = c.height / 3, say = [1, 2, 3].map(i => `${n} ${i}`); for (const b of bots) if (b.alliance === n.toLowerCase()) say[row(b)] = String(b.number); g.fillStyle = '#0a0b0d'; g.fillRect(0, 0, w, 3 * h); g.fillStyle = '#c9ced3'; g.font = '700 92px "Segoe UI", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 3; i++) g.fillText(say[i], w / 2, h * i + h / 2 + 6); map.needsUpdate = true; }
  }
  board(time, phase, red, blue, solo) {
    const k = `${time}${phase}${red}${blue}${solo}`; if (k === this.boardLast) return; this.boardLast = k; const g = this.boardC.getContext('2d'); g.fillStyle = '#090a0c'; g.fillRect(0, 0, 1024, 320); g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillStyle = '#f2f3f4'; g.font = '600 150px "Segoe UI", Arial'; g.fillText(time, 512, 140); g.font = '400 44px "Segoe UI", Arial'; g.fillStyle = '#8b929a'; g.fillText(phase, 512, 260);
    for (const [x, col, v] of [[150, RED, red], [874, BLUE, solo ? '' : blue]]) { if (v === '') continue; g.fillStyle = col; g.fillRect(x - 130, 40, 260, 240); g.fillStyle = '#fff'; g.font = '700 150px "Segoe UI", Arial'; g.fillText(v, x, 168); } this.boardT.needsUpdate = true;
  }
  // ---------------------------------------------------------------- Seeds
  makeSeeds(gl) {
    const S = this.sim.man.seed, A = S.L / 2, Bq = S.D / 2, R = (A * A + Bq * Bq) / (2 * Bq), cols = {}; gl.traverse(o => { if (o.isMesh) cols[o.material.name] = o.material.color.clone(); }); const foam = cols['Seed foam'] ?? new THREE.Color('#8a5328'), lace = cols['Seed lace'] ?? new THREE.Color('#eee');
    const shape = (round, long) => { const prof = []; for (let i = 0; i <= long; i++) { const y = -A * Math.cos(Math.PI * i / long * .92 + Math.PI * .04) / Math.cos(Math.PI * .04), yy = Math.min(Math.abs(y), A); prof.push(new THREE.Vector2(Math.max(Math.sqrt(R * R - yy * yy) - (R - Bq), 0), y)); } return new THREE.LatheGeometry(prof, round); };
    const pal = new Palette(), f = pal.add('Seed foam', foam), l = pal.add('Seed lace', lace), sink = new Sink().add(shape(14, 10), null, 0, f).add(new THREE.BoxGeometry(.1, 3.8, .12).translate(0, 0, Bq), null, 0, l); for (let i = 0; i < 6; i++) sink.add(new THREE.BoxGeometry(.64, .12, .14).translate(0, -1.6 + .64 * i, Bq - .01), null, 0, l);
    const n = this.sim.seeds.length, b = new Batch(pal), inst = (g, cast) => { const src = b.mesh(g, { cast }), m = new THREE.InstancedMesh(g, src.material, n); m.userData.glass = false; m.castShadow = cast; m.receiveShadow = true; m.customDepthMaterial = b.depth(); m.frustumCulled = false; b.meshes[b.meshes.indexOf(src)] = m; this.zup.add(m); return m; }; this.batches.push(b);
    this.seedMesh = inst(sink.geometry(), false); this.seedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); const low = inst(new Sink().add(shape(8, 5), null, 0, f).geometry(), true); low.instanceMatrix = this.seedMesh.instanceMatrix; this.casters.push(b.caster(low));
    this.m4 = new M4(); this.v3 = new THREE.Vector3(); this.q4 = new THREE.Quaternion(); this.q5 = new THREE.Quaternion(); this.one = new THREE.Vector3(IN, IN, IN); this.turn = new M4(); this.up = new THREE.Vector3(0, 0, 1); this.slot = new Map();
  }
  update(alpha, dt, cam, focus) {
    const { m4, v3, q4, q5, one, slot } = this, sim = this.sim; slot.clear();
    sim.seeds.forEach((s, i) => {
      if (s.state === 'stash') {                                                        // waiting in the human player's bin
        const d = s.where, k = (slot.get(d) ?? 0); slot.set(d, k + 1); const [x, y] = d.fr.W(-30 + (k % 6) * 12, 34 + (k % 12 > 5 ? 9 : 0)); v3.set(x * IN, y * IN, (6 + Math.floor(k / 12) * 5) * IN); m4.compose(v3, q4.setFromAxisAngle(this.up, d.fr.rz + (i % 5) * .4 - .8), one);
      } else if (s.state === 'off') m4.makeTranslation(0, 0, -5);
      else { v3.set(s.pp.x + (s.p.x - s.pp.x) * alpha, s.pp.y + (s.p.y - s.pp.y) * alpha, s.pp.z + (s.p.z - s.pp.z) * alpha); q4.set(s.pq.x, s.pq.y, s.pq.z, s.pq.w).slerp(q5.set(s.q.x, s.q.y, s.q.z, s.q.w), alpha); m4.compose(v3, q4, one); }
      this.seedMesh.setMatrixAt(i, m4);
    }); this.seedMesh.instanceMatrix.needsUpdate = true;
    for (const t of this.traps) { const a = t.o.trap * 1.25; if (a === t.a) continue; t.a = a; t.b.bone(t.bone, m4.multiplyMatrices(t.base, this.turn.makeRotationX(a)).multiply(this.turn.makeTranslation(0, -34, -39))); }
    for (const r of this.rings) r.pal.glow(r.r, r.o === this.target ? .55 : r.o.open > 0 ? .8 + .5 * Math.sin(performance.now() * .02) : .18);
    this.updateCounters(); this.occlusion(dt, cam, focus);
  }
  /** Anything between the camera and the robot turns see-through. */
  occlusion(dt, cam, f) {
    const a = [cam.position.x / IN, -cam.position.z / IN, cam.position.y / IN], b = [f.x / IN, f.y / IN, f.z / IN + 6];
    const cross = (r, p = a, q = b) => { let t0 = 0, t1 = 1; for (let i = 0; i < 3; i++) { const d = q[i] - p[i], lo = r[i] - 1, hi = r[i + 3] + 1; if (Math.abs(d) < 1e-6) { if (p[i] < lo || p[i] > hi) return false; continue; } let u = (lo - p[i]) / d, v = (hi - p[i]) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false; } return true; };
    const out = Math.abs(a[0]) > this.sim.field.WX - 18 && !cam.userData.station ? Math.sign(a[0]) : 0;            // camera is behind an end wall
    for (const k of this.fades) {
      let hit = out && (k.end === out || k.near === out); for (const x of k.boxes) if (x.door) { const L = p => { const [u, v] = x.door.fr.L(p[0], p[1]); return [u, v, p[2]]; }; hit ||= cross([-44, 0, 0, 44, 22, 48], L(a), L(b)); } else hit ||= cross(x);
      k.t = hit ? k.end ? cam.userData.station ? .9 : 0 : .16 : 1; if (Math.abs(k.o - k.t) < .002 && k.o === k.t) continue; k.o += (k.t - k.o) * Math.min(1, dt * 9); if (Math.abs(k.o - k.t) < .01) k.o = k.t;
      for (const x of k.list) x.fade(k.o);
    }
  }
}
