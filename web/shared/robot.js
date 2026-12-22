// Loads the robot built by robot/export.py and moves its joints. Units inside the model: inches, Z up (the GLB root converts to meters, Y up).
import * as THREE from 'three';
import { dressMaterials } from './materials.js';

const D2R = Math.PI / 180;
/** True in the shared site (tools/build_share.py): only the packed .bin models exist there, and GLTFLoader is left out. */
const PACKED = typeof __PACKED__ !== 'undefined';
let loader; const glb = async url => { if (typeof __PACKED__ !== 'undefined') throw new Error(`${url}: no packed model`); else return (await (loader ||= import('three/addons/loaders/GLTFLoader.js').then(m => new m.GLTFLoader()))).loadAsync(url); };
/** Load a packed .bin made by tools/web/pack.mjs. */
export const packed = async (url, o) => (await import('./pack.js')).loadPack(url, o);
/** Load a .glb. The shared site has the same model as a much smaller .bin next to it. */
export const loadGLB = (url, o) => PACKED ? packed(url.replace(/\.glb$/, '.bin'), o) : glb(url);
/** Paths are relative to the page, so the site works from any folder of any host. */
export const loadManifest = async (url = '../build/manifest.json') => globalThis.early?.[url] ? JSON.parse(new TextDecoder().decode(await globalThis.early[url].bytes)) : fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); });

export class Robot {
  constructor(gltf, man, opts = {}) {
    this.man = man; this.root = gltf.scene; this.groups = {}; this.parts = new Map(); this.q = {}; this._ax = {}; this._o = {};
    this.root.traverse(o => {
      const n = o.userData?.name || o.name;                       // GLTFLoader strips ':' from o.name
      if (n.startsWith('group:') || n.startsWith('group')) { const k = n.replace(/^group:?/, ''); if (man.groups[k]) { this.groups[k] = o; this._o[k] = o.position.clone(); } }
      if (o.userData?.id !== undefined) this.parts.set(o.userData.id, o);
    });
    for (const [k, g] of Object.entries(man.groups)) this._ax[k] = new THREE.Vector3(...g.axis);
    dressMaterials(this.root, opts); this._initCord();
    this.setJoints({ hood: man.dims.HOOD_MAX, hooks: man.dims.HOOK_STOW, bumpers: 0 });
  }
  /** Set real joints (degrees, or inches for 'bumpers'). Gear-coupled hood shafts follow by themselves. */
  setJoints(j) {
    for (const k in j) this._set(k, j[k]);
    if ('hood' in j) for (const [g, [drv, r]] of Object.entries(this.man.ratio)) if (drv === 'hood') this._set(g, r * (j.hood - this.man.dims.HOOD_MAX));
    if ('hood' in j) { const c = this.man.cord; if (c && this.groups.latch) this._set('latch', c.pull * Math.min(1, Math.max(0, (c.taut - j.hood) / (c.taut - this.man.dims.HOOD_TRIP)))); this._moveCord(); }
  }
  /** Center line of the hook trip cord (robot inches) for a hood angle: slack when stowed, straight when the hood trips the latch. */
  cordLine(hood = this.q.hood, latch = this.q.latch || 0) {
    const c = this.man.cord, G = this.man.groups, turn = (p, o, deg) => { const a = deg * D2R, x = p[0] - o[0], z = p[2] - o[2]; return [o[0] + x * Math.cos(a) - z * Math.sin(a), p[1], o[2] + x * Math.sin(a) + z * Math.cos(a)]; };
    const P = c.pts, A = turn(P[0], G.hood.origin, hood - c.hood), E = G.latch ? turn(P.at(-1), G.latch.origin, latch) : P.at(-1), da = A.map((v, i) => v - P[0][i]), de = E.map((v, i) => v - P.at(-1)[i]);
    const w = Math.min(1, Math.max(0, (c.hood - hood) / (c.hood - c.taut))), k = w * w * (3 - 2 * w), L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(...P[i].map((v, j) => v - P[i - 1][j])));
    return P.map((p, i) => { const s = L[i] / L.at(-1); return p.map((v, j) => { const slack = v + da[j] * (1 - s) + de[j] * s, line = A[j] + (E[j] - A[j]) * s; return slack + (line - slack) * k; }); });
  }
  _initCord() {
    const c = this.man.cord, part = c && this.man.parts.find(p => p.name === c.part), n = part && this.parts.get(part.id); if (!n) return;
    const near = (P, x, y, z) => { let b = [0, 0, 1e9]; for (let k = 0; k + 1 < P.length; k++) { const a = P[k], d = P[k + 1].map((v, j) => v - a[j]), f = Math.min(1, Math.max(0, ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2))), e = Math.hypot(x - a[0] - d[0] * f, y - a[1] - d[1] * f, z - a[2] - d[2] * f); if (e < b[2]) b = [k, f, e]; } return b; };
    this.cord = { id: part.id, node: n, sets: [] };
    n.traverse(o => { const q = o.geometry?.attributes.position; if (!q) return; const base = Float32Array.from({ length: q.count * 3 }, (_, i) => q.getComponent(Math.floor(i / 3), i % 3)), at = []; for (let i = 0; i < q.count; i++) at.push(near(c.pts, ...[0, 1, 2].map(j => base[3 * i + j] + n.position.getComponent(j)))); o.geometry.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3)); o.frustumCulled = false; this.cord.sets.push({ o, base, at }); });
  }
  _moveCord() {
    if (!this.cord) return; const P0 = this.man.cord.pts, P = this.cordLine(), D = P.map((p, i) => p.map((v, j) => v - P0[i][j]));
    for (const { o, base, at } of this.cord.sets) { const q = o.geometry.attributes.position; at.forEach(([k, f], i) => { for (let j = 0; j < 3; j++) q.array[3 * i + j] = base[3 * i + j] + D[k][j] + (D[k + 1][j] - D[k][j]) * f; }); q.needsUpdate = true; }
  }
  _set(k, v) {
    this.q[k] = v; const n = this.groups[k]; if (!n) return;
    if (this.man.groups[k].kind === 'slide') n.position.copy(this._o[k]).addScaledVector(this._ax[k], v);
    else n.quaternion.setFromAxisAngle(this._ax[k], v * D2R);
  }
  /** Advance spinning shafts. rpm: {drum, kicker, rollers} = shaft speeds; positive feeds Seeds up and out. */
  spin(rpm, dt) {
    for (const [g, [drv, r]] of Object.entries(this.man.ratio)) if (drv in rpm && rpm[drv]) this._set(g, ((this.q[g] || 0) + rpm[drv] * r * 6 * dt) % 360);
  }
  /** Swerve: arrays in order fl, fr, rl, rr. steer in degrees (robot frame, CCW from forward), roll = wheel angle step in degrees. */
  swerve(steer, rollStep) {
    ['fl', 'fr', 'rl', 'rr'].forEach((n, i) => { this._set(`steer_${n}`, steer[i]); this._set(`wheel_${n}`, ((this.q[`wheel_${n}`] || 0) + rollStep[i]) % 360); });
  }
  /** Field pose in the robot-file convention: inches, degrees, field frame X toward the blue wall, Y toward the scoring table, Z up. */
  static poseMatrix(p) {
    const m = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
    m.multiply(new THREE.Matrix4().makeRotationZ(p.yaw * D2R)); return m.multiply(new THREE.Matrix4().makeRotationY(p.pitch * D2R));
  }
  /** Place the robot by wrapping it: returns a holder in meters/Y-up whose matrix is the field pose. */
  setPose(p) {
    const base = this._base ||= this.root.children[0].matrix.clone().premultiply(this.root.matrix);
    const n = this.root.children[0]; n.matrixAutoUpdate = false; n.matrix.copy(base).multiply(Robot.poseMatrix(p)); n.matrixWorldNeedsUpdate = true; this.pose = p;
  }
}
/** Where the packed models are and how big: { dir, robot: { bytes, tris }, light, game, far, seed, field }. Null when tools/web/pack.mjs has not run on this build. */
export async function packInfo(base, man) {
  if (man.pack) return { dir: base, ...man.pack }; if (PACKED) return null;
  const i = await fetch(`${base}/web/info.json`).then(r => r.ok ? r.json() : null).catch(() => null); if (!i) return null;
  const s = JSON.stringify(man.parts.map(p => [p.id, p.name, p.group, p.mat, p.c, p.lb])); let a = 0x811c9dc5, b = 0x1b873593; for (let k = 0; k < s.length; k++) { const c = s.charCodeAt(k); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519) ^ (b >>> 13); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) === i.key ? { dir: `${base}/web`, ...i } : null;       // an older pack than the CAD is not used
}
/** level picks a model by how close it is seen (tools/web/pack.mjs makes them, info.json and manifest.pack hold the real sizes):
 *    'full'   every part by itself. Outside the shared site this is the plain robot.glb, which the film is drawn from
 *    'lite'   (or lite: true) one mesh per moving group and material, without small hardware
 *    'game'   the same, about 110,000 triangles: for one robot followed by a camera. What nobody can see from outside is left out
 *    'far'    the same, about 28,000 triangles: for robots seen from 3 m and more. Its belts do not run
 *  onProgress(got, total) gets real bytes. Other options go to dressMaterials. Without packed models it falls back to the plain .glb files. */
export async function loadRobot({ lite = false, level = lite ? 'lite' : 'full', base = '../build', onProgress, ...opts } = {}) {
  const man = await loadManifest(`${base}/manifest.json`), pack = level !== 'full' || PACKED ? await packInfo(base, man) : null, key = { full: 'robot', lite: 'light' }[level] || level, merge = level !== 'full'; if (!pack?.[key]) return new Robot(await glb(`${base}/${merge ? 'robot_lite' : 'robot'}.glb`), man, opts);
  const small = new Set(man.parts.filter(p => p.path.includes('Hardware')).map(p => p.id)), cord = man.parts.find(p => p.name === man.cord?.part)?.id, file = key === 'robot' ? key : `robot_${key}`;
  return new Robot(await packed(`${pack.dir}/${file}.bin?v=${pack.key}`, { onBytes: onProgress, size: pack[key].bytes, merge, skip: i => small.has(i), keep: i => i === cord }), man, opts);
}
