// Camera: orbit, pan, zoom to the pointer, eased moves between views, perspective <-> parallel. World is meters, Y up.
// yaw is measured in the field plane from +X toward +Y (counter-clockwise from above), pitch up from the floor; both in degrees.
import * as THREE from 'three';
const D2R = Math.PI / 180, FOV = 26, TF = Math.tan(FOV / 2 * D2R), ease = t => t < .5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const dirOf = (yaw, pitch, v = new THREE.Vector3()) => v.set(Math.cos(pitch * D2R) * Math.cos(yaw * D2R), Math.sin(pitch * D2R), -Math.cos(pitch * D2R) * Math.sin(yaw * D2R));
export const VIEWS = { iso: [-38, 24], front: [0, 0], back: [180, 0], left: [90, 0], right: [-90, 0], top: [-90, 89.9], bottom: [-90, -89.9], rear: [142, 24], low: [-38, -22] };

export class Rig {
  constructor(el, { onChange, onClick, onDouble, onHover, onGrab }) {
    this.el = el; this.persp = new THREE.PerspectiveCamera(FOV, 1, .05, 50); this.par = new THREE.OrthographicCamera(-1, 1, 1, -1, .05, 50); this.cam = this.persp;
    this.goal = { yaw: -38, pitch: 24, d: 2.6, t: new THREE.Vector3(0, .25, 0) }; this.cur = { yaw: -38, pitch: 24, d: 2.6, t: new THREE.Vector3(0, .25, 0) };
    this.ortho = false; this.fov = FOV; this.w = this.h = 1; this.bound = { c: new THREE.Vector3(), r: 2 }; this.changed = true; this.tween = null; this.cb = { onChange, onClick, onDouble, onHover, onGrab }; this.limit = [.08, 26]; this._bind();
  }
  size(w, h) { this.w = w; this.h = h; this.changed = true; }
  _grab() { if (this.tween) { this.tween = null; Object.assign(this.goal, { yaw: this.cur.yaw, pitch: this.cur.pitch, d: this.cur.d }); this.goal.t.copy(this.cur.t); } this.cb.onGrab?.(); }
  _bind() {
    const el = this.el, P = new Map(); let mode = null, moved = 0, last = null, pinch = 0, downAt = 0, lastClick = 0, lx = 0, ly = 0; const xy = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    el.style.touchAction = 'none'; el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); P.set(e.pointerId, xy(e)); mode = P.size > 1 ? 'two' : e.button === 0 && !e.shiftKey ? 'orbit' : 'pan'; if (P.size === 1) { moved = 0; downAt = performance.now(); } if (P.size > 1) moved = 99; last = this._mid(P); pinch = this._span(P); });
    el.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) { this.cb.onHover?.(...xy(e)); return; } P.set(e.pointerId, xy(e)); const m = this._mid(P), dx = m[0] - last[0], dy = m[1] - last[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved < 4) return; last = m;
      if (moved < 50 && !this._g) { this._g = 1; this._grab(); this.cb.onHover?.(null); }
      if (mode === 'orbit') { this.goal.yaw -= dx * .32; this.goal.pitch = clamp(this.goal.pitch + dy * .32, -89.9, 89.9); } else { this._pan(dx, dy); if (mode === 'two') { const s = this._span(P); if (pinch && s) this._zoom(pinch / s, ...m); pinch = s; } } this.changed = true;
    });
    const up = e => { if (!P.delete(e.pointerId)) return; this._g = 0; last = this._mid(P); pinch = this._span(P); if (P.size) { mode = 'orbit'; return; } if (e.type !== 'pointerup') return;
      if (moved < 4 && performance.now() - downAt < 600) { const [x, y] = xy(e), n = performance.now(); if (n - lastClick < 380 && Math.hypot(x - lx, y - ly) < 8) { lastClick = 0; this.cb.onDouble?.(x, y, e); } else { lastClick = n; lx = x; ly = y; if (e.button === 0) this.cb.onClick?.(x, y, e); } } };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => { if (!P.size) this.cb.onHover?.(null); });
    el.addEventListener('wheel', e => { e.preventDefault(); this._grab(); const k = e.deltaMode ? 24 : 1; this._zoom(Math.exp(clamp(e.deltaY * k, -240, 240) * .0011), ...xy(e)); }, { passive: false });
  }
  _mid(P) { let x = 0, y = 0; for (const p of P.values()) { x += p[0]; y += p[1]; } const n = P.size || 1; return [x / n, y / n]; }
  _span(P) { const a = [...P.values()]; return a.length > 1 ? Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) : 0; }
  _basis(g = this.goal) { const f = dirOf(g.yaw, g.pitch), r = new THREE.Vector3(Math.sin(g.yaw * D2R), 0, Math.cos(g.yaw * D2R)).negate(), u = new THREE.Vector3().crossVectors(f, r); return { f, r, u }; }
  _pan(dx, dy) { const { r, u } = this._basis(), k = 2 * this.goal.d * TF / this.h; this.goal.t.addScaledVector(r, dx * k * -1).addScaledVector(u, dy * k); }
  _zoom(s, x, y) { const g = this.goal, d = clamp(g.d * s, ...this.limit), k = 1 - d / g.d, { r, u } = this._basis(), q = 2 * g.d * TF / this.h; g.t.addScaledVector(r, (x - this.w / 2) * q * k).addScaledVector(u, -(y - this.h / 2) * q * k); g.d = d; this.changed = true; }
  zoomBy(s) { this._zoom(s, this.w / 2, this.h / 2); }
  /** Ease to a view. Any of { yaw, pitch, d, t } */
  to(v, time = .9) {
    const g = this.goal; if (v.yaw !== undefined) g.yaw = this.cur.yaw + ((v.yaw - this.cur.yaw) % 360 + 540) % 360 - 180; if (v.pitch !== undefined) g.pitch = v.pitch; if (v.d !== undefined) g.d = clamp(v.d, ...this.limit); if (v.t) g.t.copy(v.t);
    if (time <= 0) { this.tween = null; Object.assign(this.cur, { yaw: g.yaw, pitch: g.pitch, d: g.d }); this.cur.t.copy(g.t); } else this.tween = { k: 0, T: time, a: { yaw: this.cur.yaw, pitch: this.cur.pitch, d: this.cur.d, t: this.cur.t.clone() } };
    this.changed = true;
  }
  /** Move with the robot without easing. */
  carry(delta) { this.goal.t.add(delta); this.cur.t.add(delta); this.tween?.a.t.add(delta); this.changed = true; }
  /** Direct setting, used by the directed camera of the full cycle. */
  set(yaw, pitch, d, t) { this.tween = null; for (const q of [this.goal, this.cur]) { q.yaw = yaw; q.pitch = pitch; q.d = d; q.t.copy(t); } this.changed = true; }
  /** Distance and target that frame a set of points seen from (yaw, pitch). pts: flat xyz array in meters. pad: room around them, one number or [across, up and down]. */
  frame(pts, yaw, pitch, pad = 1.08) {
    const { f, r, u } = this._basis({ yaw, pitch }), a = this.w / this.h, [px, py] = Array.isArray(pad) ? pad : [pad, pad], tv = TF / py, th = TF * a / px, c = new THREE.Vector3(), n = pts.length / 3; if (!n) return { yaw, pitch };
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; const q = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const X = pts[i * 3], Y = pts[i * 3 + 1], Z = pts[i * 3 + 2], x = X * r.x + Y * r.y + Z * r.z, y = X * u.x + Y * u.y + Z * u.z, z = X * f.x + Y * f.y + Z * f.z; q[i * 3] = x; q[i * 3 + 1] = y; q[i * 3 + 2] = z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; const cz = (z0 + z1) / 2; let d = 1;
    for (let it = 0; it < 6; it++) { let L = 1e9, R = -1e9, B = 1e9, T = -1e9; d = .05; for (let i = 0; i < n; i++) { const x = q[i * 3] - cx, y = q[i * 3 + 1] - cy, z = q[i * 3 + 2] - cz; d = Math.max(d, z + Math.abs(x) / th, z + Math.abs(y) / tv); }
      for (let i = 0; i < n; i++) { const k = 1 / Math.max(.02, d - (q[i * 3 + 2] - cz)), x = (q[i * 3] - cx) * k, y = (q[i * 3 + 1] - cy) * k; L = Math.min(L, x); R = Math.max(R, x); B = Math.min(B, y); T = Math.max(T, y); } cx += (L + R) / 2 * d; cy += (B + T) / 2 * d; }
    c.addScaledVector(r, cx).addScaledVector(u, cy).addScaledVector(f, cz); return { yaw, pitch, d, t: c };
  }
  setOrtho(on) { this.ortho = on; this.changed = true; }
  update(dt) {
    const g = this.goal, c = this.cur, was = this.changed; let go = false;
    if (this.tween) { const w = this.tween; w.k = Math.min(1, w.k + dt / w.T); const e = ease(w.k); c.yaw = w.a.yaw + (g.yaw - w.a.yaw) * e; c.pitch = w.a.pitch + (g.pitch - w.a.pitch) * e; c.d = Math.exp(Math.log(w.a.d) + (Math.log(g.d) - Math.log(w.a.d)) * e); c.t.lerpVectors(w.a.t, g.t, e); if (w.k >= 1) this.tween = null; go = true; }
    else { const k = 1 - Math.exp(-dt * 20), dy = g.yaw - c.yaw, dp = g.pitch - c.pitch, dd = g.d / c.d, dt2 = c.t.distanceTo(g.t); if (Math.abs(dy) + Math.abs(dp) > .01 || Math.abs(dd - 1) > 3e-4 || dt2 > c.d * 2e-4) { c.yaw += dy * k; c.pitch += dp * k; c.d *= Math.pow(dd, k); c.t.lerp(g.t, k); go = true; } }
    const fg = this.ortho ? 1 : FOV; if (Math.abs(this.fov - fg) > .02) { this.fov = Math.exp(Math.log(this.fov) + (Math.log(fg) - Math.log(this.fov)) * (1 - Math.exp(-dt * 11))); if (Math.abs(this.fov - fg) < .03) this.fov = fg; go = true; }
    if (go || was) this._apply(); this.changed = false; return go || was;
  }
  _apply() {
    const c = this.cur, flat = this.ortho && this.fov < 1.05, D = flat ? 12 : c.d * TF / Math.tan(this.fov / 2 * D2R), cam = this.cam = flat ? this.par : this.persp, v = dirOf(c.yaw, c.pitch); cam.position.copy(c.t).addScaledVector(v, D); cam.up.set(0, 1, 0); cam.lookAt(c.t);
    const off = c.t.distanceTo(this.bound.c) + this.bound.r; cam.near = Math.max(flat ? -20 : .015 * Math.max(1, D * .4), D - off); cam.far = Math.max(cam.near + .1, D + off);
    if (flat) { const hh = c.d * TF; cam.top = hh; cam.bottom = -hh; cam.left = -hh * this.w / this.h; cam.right = -cam.left; } else { cam.fov = this.fov; cam.aspect = this.w / this.h; } if (cam.view?.enabled) cam.view.enabled = false; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
}
