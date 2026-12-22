// Things drawn over the model at true scale: rule limits, center of mass, Seed path, shot arc, measurements, cut plane outline. Units: inches, robot frame.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { fly } from './cycle.js';
import { IN } from './scene.js';
const V = THREE.Vector3;

const fat = (pts, color, o = {}) => { const g = new LineSegmentsGeometry().setPositions(pts.flat()), m = new LineMaterial({ color: new THREE.Color(color).multiplyScalar(o.k || 1.4), linewidth: o.w || 1.8, transparent: true, opacity: o.a ?? 1, depthTest: o.depth !== false, depthWrite: false, dashed: !!o.dash, dashSize: o.dash || 1, gapSize: (o.dash || 1) * .7 }), l = new LineSegments2(g, m); if (o.dash) l.computeLineDistances(); l.renderOrder = 30; l.frustumCulled = false; return l; };
const chain = (p, close) => { const o = []; for (let i = 0; i + 1 < p.length; i++) o.push([...p[i], ...p[i + 1]]); if (close) o.push([...p.at(-1), ...p[0]]); return o; };
const fill = (g, color, a) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: a, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 28; m.frustumCulled = false; return m; };
export const COLORS = { perimeter: '#4cc3ff', bumper: '#ff9a52', start: '#67d68f', extension: '#c79bff', com: '#ffd24a', path: '#ff9448' };

export class Overlays {
  constructor(scene3) {
    this.s = scene3; this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; this.on = {}; this.items = {}; this.labels = []; const L = scene3.man.limits, [fl, fw] = L.frame, x = fl / 2, y = fw / 2, C = COLORS, G = () => new THREE.Group(), rect = (z, d = 0) => [[x + d, -y - d, z], [x + d, y + d, z], [-x - d, y + d, z], [-x - d, -y - d, z]];
    const per = G(); per.add(fat(chain(rect(.08), true), C.perimeter, { w: 2.4 }), fat(rect(0).map((p, i) => [...p, ...rect(16)[i]]), C.perimeter, { dash: .7, a: .7 }));
    const bz = G(), ring = z => rect(z, L.bumper_t), sh = new THREE.Shape(ring(0).map(p => new THREE.Vector2(p[0], p[1]))); sh.holes.push(new THREE.Path(rect(0).map(p => new THREE.Vector2(p[0], p[1])))); const eg = new THREE.ExtrudeGeometry(sh, { depth: 3.25, bevelEnabled: false }); eg.translate(0, 0, 2.5); bz.add(fill(eg, C.bumper, .13), fat([...chain(ring(2.5), true), ...chain(ring(5.75), true)], C.bumper));
    const st = G(), h = L.start_h, bg = new THREE.BoxGeometry(fl, fw, h); bg.translate(0, 0, h / 2); st.add(fill(bg, C.start, .035), fat([...chain(rect(0), true), ...chain(rect(h), true), ...rect(0).map((p, i) => [...p, ...rect(h)[i]])], C.start));
    const ex = G(), r = L.ext, H = L.match_h, out = []; for (const [cx, cy, a0] of [[x, y, 0], [-x, y, 90], [-x, -y, 180], [x, -y, 270]]) for (let k = 0; k <= 12; k++) { const a = (a0 + k * 7.5) * Math.PI / 180; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    const es = new THREE.Shape(out.map(p => new THREE.Vector2(...p))), eg2 = new THREE.ExtrudeGeometry(es, { depth: H, bevelEnabled: false }); ex.add(fill(eg2, C.extension, .03), fat([...chain(out.map(p => [...p, .05]), true), ...chain(out.map(p => [...p, H]), true), ...out.filter((_, i) => i % 13 === 0 || i % 13 === 12).map(p => [...p, 0, ...p, H])], C.extension));
    const com = G(), ball = new THREE.Mesh(new THREE.SphereGeometry(.55, 32, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(C.com), depthTest: false, transparent: true })); ball.renderOrder = 33; com.add(ball, fat([[-2.2, 0, 0, 2.2, 0, 0], [0, -2.2, 0, 0, 2.2, 0], [0, 0, -2.2, 0, 0, 2.2]], C.com, { depth: false, w: 1.6 })); this.drop = fat([[0, 0, 0, 0, 0, -10]], C.com, { depth: false, dash: .5, w: 1.6 }); com.add(this.drop);
    const sp = scene3.man.seed_path.map(([a, b]) => new V(a, 0, b)), pa = G(); { const c = new THREE.CatmullRomCurve3(sp, false, 'chordal'), q = c.getSpacedPoints(120).map(p => [p.x, 0, p.z]); pa.add(fat(chain(q), C.path, { depth: false, dash: .5, w: 2.4 })); }
    Object.assign(this.items, { perimeter: per, bumper: bz, start: st, extension: ex, com, path: pa }); for (const g of Object.values(this.items)) { g.visible = false; this.root.add(g); } this.arc = null; this.marks = new THREE.Group(); this.root.add(this.marks);
  }
  toggle(k, v) { this.on[k] = v ?? !this.on[k]; this.items[k].visible = this.on[k]; return this.on[k]; }
  /** Shot arc of a state { shot: { target, gap, th, v } }, or null. */
  setArc(shot) { if (this.arc) { this.arc.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.root.remove(this.arc); this.arc = null; } if (!shot) return; const f = fly(this.s.man, shot.th, shot.v, this.s.dims.FACE + shot.gap + 5).filter((_, i) => i % 8 === 0).map(p => [p[0], 0, p[1]]); if (f.length > 1) this.root.add(this.arc = fat(chain(f), COLORS.path, { dash: 1.6, w: 2.6 })); }
  setMarks(list) { for (const m of [...this.marks.children]) { m.geometry?.dispose(); m.material?.dispose(); this.marks.remove(m); } const seg = list.filter(m => m.b).map(m => [...m.a, ...m.b]); if (seg.length) this.marks.add(fat(seg, '#ffffff', { depth: false, w: 1.8, k: 2 })); for (const m of list) for (const p of [m.a, m.b]) if (p) { const s = fat([[p[0] - .18, p[1], p[2], p[0] + .18, p[1], p[2]], [p[0], p[1] - .18, p[2], p[0], p[1] + .18, p[2]], [p[0], p[1], p[2] - .18, p[0], p[1], p[2] + .18]], '#ffb224', { depth: false, w: 2.4, k: 2 }); this.marks.add(s); } }
  update() { this.root.matrix.copy(this.s.poseM); this.root.matrixWorldNeedsUpdate = true; if (this.on.com) { const c = this.com = this.s.comRobot(); this.items.com.position.copy(c); this.drop.scale.z = c.z / 10; } }
  resolution(w, h) { this.root.traverse(o => o.material?.resolution?.set(w, h)); }
  /** Text anchors: [robot-frame point, text, color]. */
  texts(checks) {
    const o = [], L = this.s.man.limits, x = L.frame[0] / 2, y = L.frame[1] / 2, on = this.on; if (on.perimeter) o.push([[x, -y, 16], `Frame perimeter ${(2 * (L.frame[0] + L.frame[1])).toFixed(1)} in`, `limit ${L.perimeter}`, COLORS.perimeter, 2 * (L.frame[0] + L.frame[1]) <= L.perimeter]);
    if (on.bumper) o.push([[-x - L.bumper_t, -y - L.bumper_t, 5.75], 'Bumper zone 2.5 to 5.75 in', `covered ${L.bumper_z[0]} to ${L.bumper_z[1]}`, COLORS.bumper, L.bumper_z[0] <= 2.5 && L.bumper_z[1] >= 5.75]);
    if (on.start) o.push([[x, y, L.start_h], `Start height ${checks?.start ?? ''} in`, `limit ${L.start_h}`, COLORS.start, (checks?.start ?? 0) <= L.start_h]); if (on.extension) o.push([[-x - L.ext, 0, 0], `Extension ${checks?.ext ?? ''} in`, `limit ${L.ext}`, COLORS.extension, (checks?.ext ?? 0) <= L.ext]);
    if (on.com && this.com) o.push([[this.com.x, this.com.y, this.com.z + 1.2], `Center of mass ${this.com.z.toFixed(1)} in high`, `${this.com.x.toFixed(1)} fwd, ${this.com.y.toFixed(1)} left`, COLORS.com]); return o;
  }
}
export { IN };
