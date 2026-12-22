// Five cameras. The chase camera orbits the robot: the driver turns it, and in Easy it swings back behind the robot when left alone.
import * as THREE from 'three';
import { IN, clamp, wrap, side } from './util.js';
export const CAMS = [['chase', 'Chase'], ['station', 'Driver station'], ['top', 'Top down'], ['front', 'Robot front'], ['free', 'Free']];
const V = (x, y, z) => new THREE.Vector3(x, z, -y), UP = new THREE.Vector3(0, 1, 0), HOME = .31;                                       // V: field meters -> three.js
export class CameraRig {
  constructor(cam) { this.cam = cam; this.mode = 'chase'; this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.piv = new THREE.Vector3(); this.fov = 52; this.zoom = 1; this.yaw = 0; this.pitch = HOME; this.free = { yaw: -2.5, pitch: .5, d: 3.2 }; this.first = true; this.shake = 0; this.idle = 9; this.w = 0; this.goal = null; this.from = null; this.blend = 1; this.ahead = this.lead = 1; }
  set(m) {
    if (!CAMS.some(c => c[0] === m)) return; if (m === this.mode) return; if (m === 'free') Object.assign(this.free, { yaw: this.yaw, pitch: Math.max(.2, this.pitch) }); if (this.mode === 'free' && m === 'chase') this.yaw = this.free.yaw;
    if (!this.first) { this.from = { pos: this.pos.clone(), look: this.look.clone(), fov: this.fov }; this.blend = 0; } this.mode = m;
  }
  /** Start of a game: look the way given. */
  home(yaw) { this.yaw = yaw; this.pitch = HOME; this.zoom = clamp(this.zoom, .7, 1.5); this.first = true; this.idle = 9; this.w = 0; this.goal = null; this.blend = 1; }
  /** Driver looks around: dx right, dy down, radians. */
  turn(dx, dy) { if (!dx && !dy) return; this.idle = 0; this.w = 0; this.goal = null; if (this.mode === 'free') { this.free.yaw = wrap(this.free.yaw - dx); this.free.pitch = clamp(this.free.pitch + dy, -.05, 1.5); } else if (this.mode === 'chase') { this.yaw = wrap(this.yaw - dx); this.pitch = clamp(this.pitch + dy, -.03, 1.3); } }
  /** Swing toward a direction by itself, softly, and only when the driver has not looked around for a while. */
  ease(goal, dt, max = 1.5, k = 2.2) { if (this.mode !== 'chase' || this.idle < 1.5) { this.w = 0; return; } this.w = Math.min(1, this.w + dt / .6); const e = wrap(goal - this.yaw); this.yaw = wrap(this.yaw + clamp(e * k, -max, max) * dt * this.w); }
  recenter(yaw) { this.goal = yaw; this.pitch = HOME; this.zoom = 1; }
  wheel(d) { const k = Math.exp(clamp(d, -240, 240) * .0011); if (this.mode === 'free') this.free.d = clamp(this.free.d * k, .7, 14); else this.zoom = clamp(this.zoom * k, .45, 2.4); }
  /** The direction the stick's "forward" means on the field. base: away from the driver's own wall. */
  forward(robot, base) { return this.mode === 'front' ? robot : this.mode === 'chase' ? this.yaw : this.mode === 'free' ? this.free.yaw : base; }
  /** Where the driver looks, or null when the camera does not turn with the driver. */
  get sight() { return this.mode === 'chase' ? this.yaw : this.mode === 'free' ? this.free.yaw : null; }
  update(dt, p, q, alliance) {
    const s = side(alliance), W = 345.44 * IN; let pos, look, fov = 52, up = UP; this.cam.userData.station = this.mode === 'station'; this.idle += dt;
    if (this.goal !== null) { const e = wrap(this.goal - this.yaw); this.yaw = wrap(this.yaw + e * (1 - Math.exp(-dt * 9))); if (Math.abs(e) < .01) this.goal = null; }
    if (this.first) this.piv.copy(p); else this.piv.lerp(p, 1 - Math.exp(-dt / .085)); const g = this.piv;
    this.lead += (this.ahead - this.lead) * (1 - Math.exp(-dt / .4));                                              // how far in front of the robot the camera aims: less when the robot itself is the thing to watch
    if (this.mode === 'chase') {
      const a = this.yaw, cp = Math.cos(this.pitch), D = 4.09 * this.zoom, f0 = 1.2 * cp * Math.min(1, this.zoom) * this.lead; let cx = g.x + Math.cos(a) * (f0 - D * cp), cy = g.y + Math.sin(a) * (f0 - D * cp); const lim = W + .9, ox = Math.max(0, Math.abs(cx) - lim), oy = Math.max(0, Math.abs(cy) - 6.2), o = ox + oy; cx = clamp(cx, -lim, lim); cy = clamp(cy, -6.2, 6.2);
      pos = V(cx, cy, Math.max(.3, .48 + D * Math.sin(this.pitch) + o * .75)); const f = Math.max(.2, f0 - o * .55); look = V(g.x + Math.cos(a) * f, g.y + Math.sin(a) * f, .42 * f + g.z);
    } else if (this.mode === 'station') { pos = V(-s * (W + 1.15), 0, 1.78); look = V(g.x * .92 + s * .3, g.y * .92, .5); fov = clamp(74 - (Math.hypot(g.x + s * W, g.y) + 1.1) * 4.4, 27, 62) * this.zoom; }
    else if (this.mode === 'top') { const h = 6.6 * this.zoom, x = clamp(g.x + s * .7, -7, 7); pos = V(x, g.y * .8, h); look = V(x, g.y * .8, 0); up = new THREE.Vector3(s, 0, 0); fov = 50; }
    else if (this.mode === 'front') { const o = new THREE.Vector3(6.5 * IN, 0, 21.5 * IN).applyQuaternion(q), l = new THREE.Vector3(1.6, 0, .12).applyQuaternion(q); pos = V(p.x + o.x, p.y + o.y, p.z + o.z); look = V(p.x + l.x, p.y + l.y, p.z + l.z); fov = 82; }
    else { const f = this.free, c = Math.cos(f.pitch); pos = V(g.x - Math.cos(f.yaw) * c * f.d, g.y - Math.sin(f.yaw) * c * f.d, Math.max(.06, .25 + g.z + Math.sin(f.pitch) * f.d)); look = V(g.x, g.y, .22 + g.z); }
    const A = this.cam.aspect; if (A < 1.1) fov = Math.max(fov, Math.min(92, 2 * Math.atan(Math.tan(.42) / A) * 180 / Math.PI));                                    // phone held upright
    if (this.blend < 1 && this.from) { this.blend = Math.min(1, this.blend + dt / .5); const k = this.blend * this.blend * (3 - 2 * this.blend), F = this.from; pos.lerpVectors(F.pos, pos, k); look.lerpVectors(F.look, look, k); fov = F.fov + (fov - F.fov) * k; this.fov = fov; }
    this.fov = this.first ? fov : this.fov + (fov - this.fov) * (1 - Math.exp(-dt / .15)); this.first = false; this.pos.copy(pos); this.look.copy(look);
    this.cam.up.copy(up); this.cam.position.copy(pos); if (this.shake > .001) { this.shake *= Math.exp(-dt * 9); const n = this.shake * .02; this.cam.position.x += Math.sin(performance.now() * .09) * n; this.cam.position.y += Math.sin(performance.now() * .113) * n; }
    this.cam.lookAt(look); if (Math.abs(this.cam.fov - this.fov) > .01) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
  }
}
