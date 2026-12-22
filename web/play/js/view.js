// Draws one robot from its simulation state: real CAD joints, belts, contact shade, aim ring and predicted flight.
// The whole robot is one mesh (plus one for the clear plastic): the 27 moving groups are matrices the vertex shader looks up. A much simpler model throws the shadow.
import * as THREE from 'three';
import { Robot } from '../../shared/robot.js';
import { runBelts } from '../../shared/belts.js';
import { Batch, Palette, Sink } from './batch.js';
import { IN, D2R, R2D, RPM, lerp, hyp } from './util.js';

const BLUE = new THREE.Color(.012, .07, .36), TOOTH = 5 / 25.4, BUMPER = 'Cordura, red', M4 = THREE.Matrix4, BALL = new THREE.Sphere(new THREE.Vector3(0, 0, 14), 40);
/** Fewer triangles: all corners in the same small cube become one. Good enough for the shadow of a robot that is not yours. */
function coarse(g, cell) {
  const p = g.attributes.position.array, d = g.attributes.aId.array, ix = g.index.array, at = new Map(), to = new Uint32Array(p.length / 3), sum = [], id = [], out = [];
  for (let i = 0; i < to.length; i++) { const k = `${d[4 * i]},${Math.round(p[3 * i] / cell)},${Math.round(p[3 * i + 1] / cell)},${Math.round(p[3 * i + 2] / cell)}`; let j = at.get(k); if (j === undefined) { at.set(k, j = sum.length); sum.push([0, 0, 0, 0]); id.push(d[4 * i], 0, 0, 0); } const s = sum[j]; for (let a = 0; a < 3; a++) s[a] += p[3 * i + a]; s[3]++; to[i] = j; }
  const seen = new Set(); for (let t = 0; t < ix.length; t += 3) { const a = to[ix[t]], b = to[ix[t + 1]], c = to[ix[t + 2]]; if (a === b || b === c || a === c) continue; const k = [a, b, c].sort((x, y) => x - y).join(); if (seen.has(k)) continue; seen.add(k); out.push(a, b, c); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sum.flatMap(s => [s[0] / s[3], s[1] / s[3], s[2] / s[3]])), 3)); o.setAttribute('aId', new THREE.BufferAttribute(new Uint8Array(id), 4)); o.setIndex(out); o.boundingSphere = BALL.clone(); return o;
}
/** A curved sheet on every bumper side that carries a robot's name, so another robot can wear its own. It follows the round bumper like the real vinyl does. */
function sheet(list) {
  const v = new THREE.Vector3(), all = new THREE.Box3(), pts = [], N = 8, pos = [], nor = [], uv = [], ix = []; for (const [g, m] of list) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (m) v.applyMatrix4(m); all.expandByPoint(v); pts.push(v.clone()); } }
  const z0 = all.min.z, h = all.max.z - z0, face = []; for (const a of ['x', 'y']) for (const s of [1, -1]) { const e = s > 0 ? all.max[a] : all.min[a], l = pts.filter(q => Math.abs(q[a] - e) < 1.2), b = new THREE.Box3().setFromPoints(l.filter(q => Math.abs(q[a] - e) < .02)); if (b.max.z - b.min.z > 1.5) face.push({ a, s, e, l, w: Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / 2 + .15 }); }
  const cut = Array.from({ length: N + 1 }, (_, i) => { const z = z0 + h * i / N; return Math.min(...face.flatMap(f => f.l.filter(q => Math.abs(q.z - z) < h / N * .6).map(q => Math.abs(q[f.a] - f.e)))); }).map(d => isFinite(d) ? d : 0);
  for (const f of face) for (let i = 0; i <= N; i++) for (const t of [-1, 1]) { const o = f.s * (Math.abs(f.e) - cut[i] + .03), k = pos.length / 3; pos.push(...(f.a === 'x' ? [o, t * f.w * f.s, z0 + h * i / N] : [-t * f.w * f.s, o, z0 + h * i / N])); nor.push(...(f.a === 'x' ? [f.s, 0, 0] : [0, f.s, 0])); uv.push((t + 1) / 2, i / N); if (i < N && t > 0) ix.push(k - 1, k, k + 2, k - 1, k + 2, k + 1); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setIndex(ix); o.boundingSphere = BALL.clone(); return o;
}
const groupOf = o => { for (; o; o = o.parent) { const n = o.userData?.name || o.name; if (n.startsWith('group')) return [n.replace(/^group:?/, ''), o]; } return ['chassis', null]; };

/** One level of the CAD model as geometry that every robot shares. The tree of moving groups stays and carries the joints. number: false leaves our team number off. */
export class RobotModel {
  constructor(robot, { number = true } = {}) {
    this.robot = robot; const man = robot.man; this.names = Object.keys(man.groups).sort((a, b) => (a === 'chassis' ? -1 : b === 'chassis' ? 1 : 0)); this.palette = new Palette(); this.belts = null; try { this.belts = runBelts(robot); } catch (e) { console.warn('belts', e); }
    const solid = new Sink(), clear = new Sink(), meshes = [], cord = robot.cord?.node; robot.root.traverse(o => { if (o.isMesh) meshes.push(o); });
    for (const o of meshes) {
      const name = o.material.name, [g, node] = groupOf(o), bone = Math.max(0, this.names.indexOf(g)); const vinyl = name.startsWith('White vinyl') && g === 'bumpers', row = this.palette.add(name, o.material.color, { metal: o.material.metalness, rough: o.material.roughness });
      let m = null; for (let p = o; p && p !== node; p = p.parent) { p.updateMatrix(); m = m ? m.premultiply(p.matrix) : p.matrix.clone(); } let c = false; for (let p = o; p; p = p.parent) c ||= p === cord; if (cord && c) { (this.cord ||= []).push({ g: o.geometry, m, row }); continue; } if (vinyl) { (this.vinyl ||= []).push([o.geometry, m]); if (!number) continue; }
      const belt = this.belts?.meshes.includes(o) ? o.geometry.attributes.beltId.array : null; (name.startsWith('Polycarbonate') ? clear : solid).add(o.geometry, m, vinyl ? this.names.length : bone, row, { belt });      // our number has its own bone, so that another robot can go without it
    }
    if (this.vinyl) { this.sheet = sheet(this.vinyl); this.vinyl = null; }
    for (const o of meshes) { o.removeFromParent(); if (!this.cord?.some(c => c.g === o.geometry)) o.geometry.dispose(); }
    this.solid = solid.geometry(); this.clear = clear.nv ? clear.geometry() : null; for (const g of [this.solid, this.clear]) if (g) { g.boundingSphere = BALL.clone(); g.boundingBox = null; } this.triangles = (solid.ni + clear.ni) / 3; if (!number) this.low = coarse(this.solid, 1);
  }
  /** The number on the bumpers, drawn on the sheet. */
  number(text) {
    const c = document.createElement('canvas'), m = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), transparent: true, roughness: .55, depthWrite: false }); c.width = 512; c.height = 146; m.map.colorSpace = THREE.SRGBColorSpace; m.map.anisotropy = 4; const o = new THREE.Mesh(this.sheet, m); o.receiveShadow = true; o.userData.write = t => { if (o.userData.text === t) return; o.userData.text = t; const g = c.getContext('2d'); g.clearRect(0, 0, 512, 146); g.fillStyle = g.strokeStyle = '#eceef0'; g.lineWidth = 5; g.lineJoin = 'round'; g.font = '700 190px Arial, "Helvetica Neue", sans-serif'; g.textBaseline = 'alphabetic'; g.textAlign = 'center'; const k = 500 / g.measureText(t).width, y = Math.min(1, k * 1.45); g.setTransform(k, 0, 0, y, 256, 73 * (1 - y)); g.fillText(t, 0, 141); g.strokeText(t, 0, 141); g.resetTransform(); m.map.needsUpdate = true; }; o.userData.write(text); return o;
  }
  /** Another robot with its own joints. */
  another() {
    const root = this.robot.root.clone(true), c = this.robot.cord; if (this.cord && c) root.traverse(o => { if (o.userData?.id !== c.id) return; for (const { base } of c.sets) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3)); o.add(new THREE.Mesh(g, this.plain ??= new THREE.MeshStandardMaterial())); } });      // the hook cord bends, so every robot needs its own
    return new Robot({ scene: root }, this.robot.man);
  }
}
export class RobotView {
  /** shadow: the RobotModel that throws the shadow, usually the simplest one. */
  constructor(arena, bot, model, { robot = model.robot, shadow = model, number = null } = {}) {
    this.bot = bot; this.robot = robot; this.holder = new THREE.Group(); arena.zup.add(this.holder); this.roll = [0, 0, 0, 0]; const body = new THREE.Group(); body.scale.setScalar(IN); this.holder.add(body);
    const B = model.belts; this.A = B ? B.A.map(v => v.clone()) : null; this.B = B?.B; const b = this.batch = new Batch(model.palette.copy(), { belts: B && { A: this.A, B: this.B }, open: shadow.open }); arena.batches.push(b); body.add(b.mesh(model.solid)); if (model.clear) { const m = b.mesh(model.clear, { glass: true }); m.renderOrder = 3; body.add(m); }
    const own = robot !== model.robot && robot.cord ? robot.cord.sets : null; for (const [k, c] of (model.cord ?? []).entries()) { const n = c.g.attributes.position.count, g = new THREE.BufferGeometry(), id = new Uint8Array(n * 4); for (let i = 0; i < n; i++) id.set([0, c.row, 0, 255], 4 * i); g.setAttribute('position', (own?.[k] ? own[k].o.geometry : c.g).attributes.position.setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', c.g.attributes.normal); g.setAttribute('aId', new THREE.BufferAttribute(id, 4)); g.setIndex(c.g.index); g.boundingSphere = BALL.clone(); const m = b.mesh(g); if (c.m) c.m.decompose(m.position, m.quaternion, m.scale); body.add(m); }
    if (number) body.add(this.number = model.number(number)); const dark = this.caster = b.mesh(shadow.low ?? shadow.solid, { cast: true }); b.caster(dark); body.add(dark); arena.casters.push(dark);
    this.bones = model.names.map(n => ({ node: robot.groups[n], up: -1, m: new M4() })); this.bones.forEach(q => { q.up = q.node?.parent ? this.bones.findIndex(p => p.node === q.node.parent) : -1; }); this.order = this.bones.map((q, i) => i).sort((i, j) => this.deep(i) - this.deep(j));
    b.bone(model.names.length, number ? new M4().multiplyScalar(0) : new M4()); this.red = b.palette.rows.map((r, i) => r.name === BUMPER ? i : -1).filter(i => i >= 0); this.redColor = this.red.map(i => b.palette.rows[i].color.clone());
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.filter = 'blur(6px)'; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(20, 20, 88, 88); this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.22), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); this.shade.renderOrder = 1; arena.zup.add(this.shade); this.q = new THREE.Quaternion(); this.setAlliance(bot.alliance);
  }
  deep(i) { let n = 0; while ((i = this.bones[i].up) >= 0) n++; return n; }
  show(on, number) { if (on && this.number) this.number.userData.write(String(number)); this.holder.visible = on; this.caster.userData.on = on; if (!on) this.shade.visible = false; }
  setAlliance(a) { this.alliance = a; this.red.forEach((i, k) => this.batch.palette.color(i, a === 'blue' ? BLUE : this.redColor[k])); }
  /** Moving groups and belts from the model tree to the graphics card. */
  pose() {
    for (const i of this.order) { const q = this.bones[i], n = q.node; if (!n) continue; q.m.compose(n.position, n.quaternion, n.scale); if (q.up >= 0) q.m.premultiply(this.bones[q.up].m); this.batch.bone(i, q.m); }
    if (this.A) this.robot.man.belts.slice(0, this.A.length).forEach((b, i) => { const s = -(this.robot.q[b.group] || 0) * D2R * this.B[i].z; this.A[i].w = ((s % TOOTH) + TOOTH) % TOOTH; });
  }
  /** eye: position of the camera. The joints of a robot far away move every third picture. */
  update(alpha, dt, run, eye = null, n = 0) {
    const b = this.bot, h = this.holder; if (this.alliance !== b.alliance) this.setAlliance(b.alliance);
    h.position.set(lerp(b.pp.x, b.p.x, alpha), lerp(b.pp.y, b.p.y, alpha), lerp(b.pp.z, b.p.z, alpha)); h.quaternion.set(b.pq.x, b.pq.y, b.pq.z, b.pq.w).slerp(this.q.set(b.q.x, b.q.y, b.q.z, b.q.w), alpha);
    this.shade.visible = b.p.z < .06 && b.up?.z > .98; this.shade.position.set(h.position.x, h.position.y, .004); this.shade.rotation.z = b.yaw;
    this.late = (this.late ?? 0) + dt; if (eye && (n + b.id) % 3 && hyp(eye.x - h.position.x, -eye.z - h.position.y) > 4.5) return; dt = this.late; this.late = 0;
    const r = this.robot; if (!(Math.abs(r.q.hood - b.hood) < .01)) r.setJoints({ hood: b.hood }); r.setJoints({ hooks: b.hooks.a }); r.swerve(b.mod.map(m => m.a * R2D), b.mod.map((m, i) => { const d = (m.roll - this.roll[i]) * R2D; this.roll[i] = m.roll; return d % 360; })); if (run) r.spin({ drum: b.drum * RPM, kicker: b.kicker, rollers: b.rollers }, dt); this.pose();
  }
}
/** A quiet ring on the floor under your own robot, shown when there are others. */
export class Mark {
  constructor(arena) { this.o = new THREE.Mesh(new THREE.RingGeometry(.725, .765, 72), new THREE.MeshBasicMaterial({ color: '#eef1f4', transparent: true, opacity: .4, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); this.o.renderOrder = 1; this.o.visible = false; arena.zup.add(this.o); }
  update(p, on) { this.o.visible = on && p.z < .5; this.o.position.set(p.x, p.y, .006); }
}
/** Ring on the target and dotted flight line for the player's robot. */
export class AimView {
  constructor(arena, sim) {
    this.sim = sim; this.mat = new THREE.MeshBasicMaterial({ color: '#8a929b', transparent: true, opacity: .9, toneMapped: false, depthWrite: false }); this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, .035, 8, 64), this.mat); this.square = new THREE.Mesh(this.frame(), this.mat); arena.zup.add(this.ring, this.square);
    this.n = 30; this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(.017, 20, 14), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: .5, toneMapped: false, depthWrite: false }), this.n); this.dots.frustumCulled = false; arena.zup.add(this.dots); this.m = new THREE.Matrix4(); this.show = true;
  }
  frame() { const s = new THREE.Shape(); s.moveTo(-7.2, -6.7); s.lineTo(7.2, -6.7); s.lineTo(7.2, 6.7); s.lineTo(-7.2, 6.7); s.lineTo(-7.2, -6.7); const h = new THREE.Path(); h.moveTo(-6.5, -6); h.lineTo(-6.5, 6); h.lineTo(6.5, 6); h.lineTo(6.5, -6); h.lineTo(-6.5, -6); s.holes.push(h); return new THREE.ShapeGeometry(s).scale(IN, IN, IN); }
  update(b, on) {
    const A = b.aim, live = on && this.show && A && b.enabled; this.ring.visible = this.square.visible = this.dots.visible = false; if (!live) return null; const o = A.o, has = b.held.length > 0, st = !has ? 'idle' : b.ready ? 'ready' : A.why ? 'no' : 'wait';
    this.mat.color.set({ idle: '#7d858e', ready: '#46d07a', no: '#d9584a', wait: '#e6b04a' }[st]); const t = A.kind === 'silo' ? this.ring : this.square; t.visible = true; t.position.set(o.x + o.nx * .03, o.y + o.ny * .03, o.z); t.rotation.set(Math.PI / 2, Math.atan2(o.ny, o.nx) + Math.PI / 2, 0, 'ZXY'); t.rotation.set(0, 0, 0); t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(o.nx, o.ny, 0)); if (A.kind === 'door') t.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-o.ny, o.nx, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-o.ny * 0 + o.nx, o.ny, 0)));
    if (A.kind === 'silo') t.scale.setScalar(12.6 * IN);
    const man = b.in.manual; if (!has || (!man && (A.gap > 150 || Math.abs(A.err) > .3))) return st; this.dots.visible = true;
    const th = man ? b.hood : A.th, v = man ? man.rpm / RPM * b.D.DRUM_R * IN * this.sim.man.shots.exit_ratio : A.v, [rx, rz] = b.release(th), p = b.toWorld(rx * IN, 0, rz * IN), c = Math.cos(th * D2R) * v; let x = p.x, y = p.y, z = p.z, vx = c * Math.cos(b.yaw) + b.v.x, vy = c * Math.sin(b.yaw) + b.v.y, vz = v * Math.sin(th * D2R); const k = this.sim.drag, dt = .008; let acc = 0, i = 0;
    for (let j = 0; j < 400 && i < this.n; j++) { const s = Math.hypot(vx, vy, vz); vx -= k * s * vx * dt; vy -= k * s * vy * dt; vz -= (9.81 + k * s * vz) * dt; x += vx * dt; y += vy * dt; z += vz * dt; acc += s * dt; if (z < .05 || (!man && (x - o.x) * o.nx + (y - o.y) * o.ny < 0)) break; if (acc > .17) { acc = 0; this.dots.setMatrixAt(i++, this.m.makeTranslation(x, y, z)); } }
    this.dots.count = i; this.dots.instanceMatrix.needsUpdate = true; return st;
  }
}
