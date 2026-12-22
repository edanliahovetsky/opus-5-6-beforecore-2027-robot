// The robot as data: parts, tree, joints, explode, focus modes, highlights, wires, Seeds, field. No DOM in here.
import * as THREE from 'three';
import { loadGLB, loadManifest, packInfo, packed, Robot } from '../shared/robot.js';
import { runBelts } from '../shared/belts.js';
import { PartBatch, creases } from './batch.js';
import { say } from './names.js';

export const IN = .0254, D2R = Math.PI / 180;
export const KINDS = { power: ['Power', '#ff5b3a'], battery: ['Battery', '#ff9a1f'], can: ['CAN', '#e9d11c'], data: ['Data', '#2f9bff'], camera: ['Camera', '#b98aff'] };
const FIELD_BASE = 20000, SEEDS = 6, V = THREE.Vector3, clamp01 = v => Math.min(1, Math.max(0, v)), smooth = t => t * t * (3 - 2 * t);
const TO_WORLD = new THREE.Matrix4().set(IN, 0, 0, 0, 0, 0, IN, 0, 0, -IN, 0, 0, 0, 0, 0, 1);             // field inches (Z up) -> meters (Y up)
export const toWorld = (x, y, z, v = new V()) => v.set(x * IN, z * IN, -y * IN);
// Exploded view: what comes off first, the film's build order backwards. Later stages wait until earlier ones are out of the way.
const STAGES = [[/bumper/i, 'Bumpers'], [/^under cover$/i, 'Under cover'], [/hook|climb/i, 'Hooks'], [/hood/i, 'Hood'], [/intake/i, 'Intake'], [/shoot/i, 'Shooter'], [/lane|index|kicker/i, 'Lane'], [/electr|wiring|control/i, 'Electrical'], [/drive|swerve/i, 'Drivetrain'], [/chassis|frame/i, 'Chassis']];
const POWER_TRAIN = /kraken|motor|belt|pulley|gear|pinion|shaft|axle|roller|wheel(?! guard)|drum|disc|sector|sprocket|fork|sleeve|hub|bearing|collar|flywheel|kicker/i, NOT_TRAIN = /bumper|cover|bracket|plate(?! sector)|latch|hook|torsion|trip|shim/i;
const SHELL = /plate|bumper|cover|pan\b|rail|gusset|guard|wall|tray|floor|foam|plywood|cordura|sheet|liner|panel|tube(?! shaft)|bracket/i;

export class Scene3 {
  constructor(onDirty = () => {}) { for (const k of ['moved', 'styled', 'marked', 'wiresMoved']) { let v = false; Object.defineProperty(this, k, { get: () => v, set: x => { v = x; if (x) onDirty(); } }); }      // any change wakes the frame loop
    this.explode = 0; this.eExplode = 0; this.mode = 'model'; this.isolate = null; this.xray = false; this.sel = new Set(); this.hover = -1; this.moved = true; this.styled = true; this.kindOn = new Set(Object.keys(KINDS)); this.byKind = true; this.lit = null; this.pose = null; this.ghostK = 0; this.ghostTo = 0; this.fieldOn = false; }

  /** progress(text, 0..1). full: start with full detail instead of the light model. */
  async load(base, progress = () => {}, full = false) {
    if (!globalThis.early) progress('Reading the parts list', .06);
    const man = this.man = await loadManifest(`${base}/manifest.json`), pack = this.pack = await packInfo(base, man).catch(() => null); this.full = full || !pack; const names = [full ? 'robot' : 'robot_light', 'field', 'seed'], size = pack ? [full ? pack.robot : pack.light, pack.field, pack.seed].map(q => q.bytes) : [], sum = size.reduce((a, v) => a + v, 0), got = [0, 0, 0], mb = v => (v / 1e6).toFixed(1);
    const seen = i => n => { got[i] = n; const g = got.reduce((a, v) => a + v, 0); progress(`Loading the robot, ${mb(g)} of ${mb(sum)} MB`, .1 + .7 * g / sum); }; if (!pack) progress('Loading the robot', .3);
    const [rg, fg, sg] = await Promise.all(pack ? names.map((n, i) => packed(`${pack.dir}/${n}.bin?v=${pack.key}`, { onBytes: seen(i), size: size[i] })) : ['robot', 'field', 'seed'].map(n => loadGLB(`${base}/${n}.glb`)));
    progress('Preparing the model', .84); await new Promise(r => setTimeout(r));
    const src = new Map(); rg.scene.traverse(o => { if (o.isMesh) src.set(o, o.material); }); fg.scene.traverse(o => { if (o.isMesh) o.userData.src = o.material; }); sg.scene.traverse(o => { if (o.isMesh) o.userData.src = o.material; });
    const robot = this.robot = new Robot(rg, man); for (const [o, m] of src) o.userData.src = m; this.belts = runBelts(robot);
    // ---- parts
    for (const p of man.parts) { p.path = say(p.path); p.name = say(p.name); } for (const r of man.bom) { r.name = say(r.name); r.sub = say(r.sub); }
    this.parts = []; this.byId = new Map(); const items = [], nameTo = new Map();
    for (const p of man.parts) {
      const node = robot.parts.get(p.id), [sub, asm = ''] = p.path.split('/'); if (!node || sub === 'Field' || sub === 'Seed') continue;
      const i = this.parts.length, part = { ...p, i, sub, asm, node, pos0: node.position.clone(), ex: new V(...(p.explode || [0, 0, 0])), off: new V(), vis: true, ghost: 0, ghostTo: 0, stage: 0 };
      this.parts.push(part); this.byId.set(p.id, part); if (man.cord?.part === p.name) { this.cord = part; part.cord = true; } items.push({ node, wire: part.cord ? { pts: man.cord.pts } : p.wire }); if (!nameTo.has(p.name)) nameTo.set(p.name, part);
    }
    const subs = [...new Set(this.parts.map(p => p.sub))], rank = s => { const k = STAGES.findIndex(([re]) => re.test(s)); return k < 0 ? 5.5 : k; }, rankOf = p => rank(p.group === 'undercover' ? 'Under cover' : p.sub);
    this.stages = [...new Set(this.parts.map(rankOf))].sort((a, b) => a - b); for (const p of this.parts) { p.stage = this.stages.indexOf(rankOf(p)); if (rank(p.sub) === 0) p.ex.add(new V(11, 0, -21)); }   /* the bumper ring drops under the stack instead of hiding it */ this.stageNames = this.stages.map(k => STAGES[k]?.[1] || subs.find(s => rank(s) === k));
    // ---- Seeds ride in the robot batch so they are shaded, shadowed and picked the same way
    const seedNode = [...sg.scene.children[0].children].find(n => n.userData.id !== undefined) || sg.scene.children[0].children[0]; this.seedBase = items.length; this.seeds = [];
    const seedMan = man.parts.find(p => p.path.split('/')[0] === 'Seed');
    for (let k = 0; k < SEEDS; k++) { const n = seedNode.clone(), was = []; seedNode.traverse(o => was.push(o.userData.src)); let q = 0; n.traverse(o => { o.userData = { src: was[q++] }; }); items.push({ node: n, noEdges: true }); this.seeds.push({ on: false, m: new THREE.Matrix4() }); }
    for (const { o, base } of robot.cord?.sets || []) { const q = o.geometry.attributes.position; q.array.set(base); q.needsUpdate = true; }   // back to the modeled shape: the batch does its own bending
    this.again = rg.part; const batch = this.batch = new PartBatch(items, { belts: this.belts, shape: i => this.again?.(this.parts[i].id) });
    // ---- field
    const fNodes = [], fParts = []; this.fieldParts = fParts; fg.scene.updateMatrixWorld(true); fg.scene.traverse(o => { if (o.userData?.id !== undefined) { fNodes.push(o); fParts.push(man.parts.find(p => p.id === o.userData.id)); } });
    this.field = new PartBatch(fNodes.map(node => ({ node, noEdges: true })), { idBase: FIELD_BASE }); fNodes.forEach((n, i) => { this.field.matrix(i, n.matrixWorld); if (/carpet/i.test(fParts[i]?.name)) this.field.state(i, 1, 0, 0); }); this.field.commit(); this.field.group.visible = false; this.fieldNodes = fNodes;
    // ---- wires
    this.wires = []; this.badWires = [];
    for (const w of batch.wires) {
      if (this.parts[w.part].cord) { this.cordRun = { w, a: nameTo.get('Trip cord ferrule'), b: nameTo.get('Hook release and reset lever') }; continue; }
      const p = this.parts[w.part], q = p.wire, find = n => nameTo.get(n) || this.parts.find(o => !o.wire && o.name.toLowerCase() === String(n).toLowerCase()) || this.parts.find(o => !o.wire && o.name.toLowerCase().startsWith(String(n).toLowerCase()));
      const a = find(q.a), b = find(q.b); if (!a || !b) this.badWires.push(`${p.name}: ${!a ? q.a : q.b}`); p.run = { p, w, a, b, kind: KINDS[q.kind] ? q.kind : 'data', gauge: q.gauge || '', breaker: q.breaker || '' }; this.wires.push(p.run);
    }
    this.device = new Set(this.wires.flatMap(w => [w.a, w.b]).filter(Boolean));
    for (const p of this.parts) { p.elec = /electr|wiring|control/i.test(p.sub) || !!p.wire || this.device.has(p); p.cover = p.group === 'undercover' || (/electr|chassis/i.test(p.sub) && /cover/i.test(p.name) && !/belt|bay/i.test(p.name)); if (p.group === 'undercover') p.elec = false; const g = man.groups[p.group]?.kind, spin = g === 'spin';
      p.train = !/wiring/i.test(p.sub) && (spin || (POWER_TRAIN.test(p.name) && !NOT_TRAIN.test(p.name)) || p.mat === 'HTD belt'); p.shell = !spin && (SHELL.test(p.name) || p.mat === 'White vinyl'); p.motor = /kraken x\d+/i.test(p.name) && !/mount|bracket|pulley|pinion|screw|bolt|spacer/i.test(p.name); }
    // ---- boxes for framing, colors for bumpers
    const bx = new THREE.Box3(), b1 = new THREE.Box3(), im = new THREE.Matrix4();
    for (const p of this.parts) { bx.makeEmpty(); p.node.updateMatrix(); im.copy(p.node.matrix).invert(); p.node.traverse(o => { if (!o.isMesh) return; o.geometry.boundingBox || o.geometry.computeBoundingBox(); b1.copy(o.geometry.boundingBox); if (o !== p.node) { o.updateMatrix(); b1.applyMatrix4(o.matrix); } bx.union(b1); }); p.box = bx.clone(); p.red = batch.partMat[p.i].some(m => m?.name === 'Cordura, red'); p.tris = 0; }
    if (this.again) for (const p of this.parts) if (!p.wire && !p.cord) p.node.traverse(o => { if (o.isMesh && !o.geometry.attributes.beltId) { for (const a of Object.values(o.geometry.attributes)) a.array = null; o.geometry.index.array = null; } });      // the graphics card and the packed file have them
    this.mass = {}; for (const p of this.parts) { const g = this.mass[p.group] ||= { w: 0, c: new V() }; g.w += p.lb; g.c.addScaledVector(new V(...p.c), p.lb); }
    this.tris = Math.round(batch.tris); this.home = man.states[0]; this.setPose(this.home.pose); this.setJoints(this.home.joints);
    return this;
  }
  get dims() { return this.man.dims; }
  /** Add or drop the full model, which is drawn when the picture rests. Built in small steps, so nothing stutters. onBytes(got, total) while it downloads. */
  async setDetail(full, onBytes) {
    const { pack, batch } = this; if (!pack || full === this.full) return; if (!full) { batch.dropFine(); this.fine = null; this.full = false; this.tris = Math.round(batch.tris); this.styled = true; return; } const { fetchBytes, unpack, partGeometry, partShapes } = await import('../shared/pack.js'), K = await unpack(await fetchBytes(`${pack.dir}/robot.bin?v=${pack.key}`, onBytes, pack.robot.bytes)), swap = new Map(); let t = performance.now();
    const pause = () => performance.now() - t < 7 ? null : new Promise(r => setTimeout(() => { t = performance.now(); r(); }, 9));
    for (const [id, geos] of partGeometry(K)) { await pause(); const p = this.byId.get(id); if (!p || p.wire || p.cord) continue; const ms = []; p.node.traverse(o => { if (o.isMesh) ms.push(o); }); ms.forEach((o, i) => { if (geos[i] && !o.geometry.attributes.beltId) swap.set(o.geometry, geos[i]); }); }
    await batch.setFine(swap, pause); this.fine = partShapes(K); this.full = full; this.tris = Math.round(batch.fineTris); this.styled = true;
  }
  /** Corner candidates of part i for measuring, in the part's frame. */
  corner(i) { const p = this.parts[i], out = [], own = !p.wire && !p.cord && (this.fine || this.again)?.(p.id); if (own) return own.map(creases); p.node.traverse(o => { if (o.isMesh) out.push(creases(o.geometry)); }); return out; }

  // ---------------------------------------------------------------- motion
  setPose(p) { this.pose = { ...p }; this.robot.setPose(this.pose); this.poseM = TO_WORLD.clone().multiply(Robot.poseMatrix(this.pose)); this.moved = true; }
  setJoints(j) { this.robot.setJoints(j); this.moved = true; }
  get joints() { return this.robot.q; }
  spin(rpm, dt) { this.robot.spin(rpm, dt); this.moved = true; }
  setExplode(k) { this.explode = clamp01(k); this.moved = this.wiresMoved = true; }
  setElecExplode(k) { this.eExplode = clamp01(k); this.moved = this.wiresMoved = true; }
  _stage(p, k) { const n = this.stages.length, w = n > 1 ? .42 : 1, s = n > 1 ? p.stage / (n - 1) * (1 - w) : 0; return smooth(clamp01((k - s) / w)); }
  /** i-th Seed: matrix from a seed record { x, y, z, yaw, pitch } in the robot frame or the field frame. */
  placeSeed(i, s, frame = 'robot') { const q = this.seeds[i]; if (!q) return; q.on = !!s; if (s) q.m.copy(frame === 'robot' ? this.poseM : TO_WORLD).multiply(Robot.poseMatrix({ yaw: 0, pitch: 0, ...s })); this.moved = true; }
  setSeeds(list) { for (let i = 0; i < SEEDS; i++) this.placeSeed(i, list[i], list[i]?.frame || 'robot'); }
  comRobot(v = new V()) { let w = 0; v.set(0, 0, 0); const t = new V(), o = new V(); for (const [g, m] of Object.entries(this.mass)) { this.groupMatrix(g); t.copy(m.c).divideScalar(m.w || 1).applyMatrix4(this._gm); o.addScaledVector(t, m.w); w += m.w; } return v.copy(o).divideScalar(w || 1); }
  groupMatrix(g) { const m = this._gm ||= new THREE.Matrix4(), q = this.robot.q[g] || 0, G = this.man.groups[g], loc = new THREE.Matrix4(), o = new V(...G.origin), ax = new V(...G.axis); m.identity(); if (G.parent && G.parent !== 'chassis') { const up = this.groupMatrix(G.parent).clone(); m.copy(up); } if (G.kind === 'slide') loc.makeTranslation(ax.multiplyScalar(q)); else loc.makeTranslation(o).multiply(new THREE.Matrix4().makeRotationAxis(ax, q * D2R)).multiply(new THREE.Matrix4().makeTranslation(o.negate())); return m.multiply(loc); }

  // ---------------------------------------------------------------- look: focus, visibility, highlight
  /** 'model' | 'electronics' | 'power' */
  setMode(m) { this.mode = m; this.styled = this.moved = true; if (m !== 'electronics') this.lit = null; }
  setIsolate(ids) { this.isolate = ids ? new Set(ids) : null; this.styled = this.moved = true; }
  setVisible(list, on) { for (const p of list) p.vis = on; this.styled = true; }
  select(list) { this.sel = new Set(list); this.marked = true; }
  /** One part, or a set of parts with a name for it. */
  setHover(i, set = null, key = null) { if (i === this.hover && key === this.hovKey) return false; this.hover = i; this.hov = set; this.hovKey = key; this.marked = true; return true; }
  light(run) { this.lit = run; this.styled = true; }
  _style() {
    const { batch, mode, isolate, lit, xray } = this, C = this._c ||= Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, new THREE.Color(v[1])])), blue = this._blue ||= new THREE.Color().setRGB(.006, .032, .24);
    let any = false, act = 0;
    for (const p of this.parts) {
      let g = 0, vis = p.vis;
      if (isolate) g = isolate.has(p.i) ? 0 : 1; else if (mode === 'electronics') { g = p.elec ? 0 : 1; if (p.cover) g = p.group === 'undercover' && !this.coverGone ? 0 : 1; if (p.wire && !this.kindOn.has(p.run?.kind)) vis = false; } else if (mode === 'power') g = p.train ? 0 : 1; else if (xray) g = p.shell ? 1 : 0;
      if (this.sel.has(p.i) && mode === 'model' && xray) g = 0;
      p.show = vis; p.ghostTo = g; if (g) any = true;
      const hl = !vis ? 0 : this.sel.has(p.i) ? 2 : p.i === this.hover || this.hov?.has(p.i) ? 1 : 0; if (hl) act++; batch.state(p.i, vis ? 1 : 0, p.ghost, hl);
      const run = p.run, onRun = lit && (run === lit || lit.a === p || lit.b === p);
      if (run && mode === 'electronics' && this.byKind) batch.tint(p.i, C[run.kind], .86); else if (p.red && this.blue) batch.tint(p.i, blue, 1); else batch.tint(p.i, null);
      if (lit && mode === 'electronics') onRun ? batch.glow(p.i, run === lit ? C[run.kind] : C[lit.kind], run === lit ? 1.1 : .05) : batch.glow(p.i, null, 0, .80); else batch.glow(p.i, null);
    }
    this.whole = !any && this.parts.every(p => p.show); this.ghostTo = any ? (isolate ? .42 : xray ? .8 : 1) : 0; if (any) this.ghostK = Math.max(this.ghostK, .01); this.marks = act > 0;
  }
  /** Advance fades and push everything that changed to the GPU. Returns { scene, marks }: picture changed / only outlines changed. */
  update(dt) {
    let changed = false, marks = false;
    if (this.styled || this.marked) { this._style(); marks = true; changed = this.styled; this.styled = this.marked = false; this.fading = true; this.batch.commit(); }
    if (this.fading) { const k = Math.min(1, dt * 7); let live = false; for (const p of this.parts) if (p.ghost !== p.ghostTo) { p.ghost += (p.ghostTo - p.ghost) * k; if (Math.abs(p.ghost - p.ghostTo) < .012) p.ghost = p.ghostTo; else live = true; this.batch.data[this.batch.at(p.i, 3) + 1] = p.ghost; changed = true; }
      this.ghostK += (this.ghostTo - this.ghostK) * k; if (Math.abs(this.ghostK - this.ghostTo) < .012) this.ghostK = this.ghostTo; else { live = true; changed = true; } this.fading = live; this.batch.commit(); }
    if (this.moved) { this._move(); this.moved = false; changed = true; }
    return { scene: changed, marks };
  }
  /** Draw lists for what is really on the screen: solid parts, glass parts, outlined parts. closed: the whole robot, seen from outside, has its own short list. */
  cuts(closed) {
    if (this.fading) return; const { batch, seedBase: n, seeds, parts } = this, of = i => i < n ? parts[i].show ? parts[i].ghost ? 2 : 1 : 0 : +seeds[i - n].seen, mark = `${[...this.sel]}|${this.hover}|${this.hovKey}`; let key = ''; if (!closed) for (let i = 0; i < n + SEEDS; i++) key += of(i);
    if (key !== this._cut) { this._cut = key; for (const [pass, k] of [['gb', 1], ['shadow', 1], ['ghost', 2]]) batch.cut(pass, closed ? null : i => of(i) === k); }
    if (mark !== this._mark && this.marks) { this._mark = mark; batch.cut('mask', i => this.sel.has(i) || i === this.hover || !!this.hov?.has(i)); }
  }
  _move() {
    const { batch, robot } = this, k = this.explode, e = this.eExplode, b = this.belts; b?.update();
    if (this.wiresMoved || this._first !== false) { for (const p of this.parts) { const f = p.run || p.cord ? 0 : Math.max(k ? this._stage(p, k) : 0, e && /electr/i.test(p.sub) ? smooth(e) * .6 : 0); p.off.copy(p.ex).multiplyScalar(f); p.node.position.copy(p.pos0).add(p.off); p.node.updateMatrix(); p.node.matrixAutoUpdate = false; } }
    robot.root.updateMatrixWorld(true); for (const p of this.parts) batch.matrix(p.i, p.node.matrixWorld);
    if (this.wiresMoved || this._first !== false) { for (const w of this.wires) batch.bend(w.w, this._endOff(w.a || w.b, 0), this._endOff(w.b || w.a, 1)); this._cordAt = null; this.wiresMoved = false; this._first = false; }
    if (this.cordRun) { const h = robot.q.hood, l = robot.q.latch || 0, c = this.cordRun; if (this._cordAt !== `${h},${l}`) { this._cordAt = `${h},${l}`; batch.bend(c.w, this._endOff(c.a || c.b, 0), this._endOff(c.b || c.a, 1), robot.cordLine(h, l)); } }
    this.seeds.forEach((s, i) => { const on = s.on && k < .02 && e < .02 && this.mode === 'model' && !this.isolate; s.seen = on; batch.state(this.seedBase + i, on ? 1 : 0, 0, 0); if (on) batch.matrix(this.seedBase + i, s.m); }); batch.commit();
  }
  /** Boxes of the tall field elements in field inches, for the directed camera. */
  fieldBoxes() { const b = new THREE.Box3(), t = new THREE.Box3(), out = []; this.fieldNodes.forEach((n, i) => { const p = this.fieldParts[i]; if (!p || /floor|perimeter/i.test(p.path) || /\/barn$/i.test(p.path)) return; b.makeEmpty(); n.traverse(o => { if (!o.isMesh) return; o.geometry.boundingBox || o.geometry.computeBoundingBox(); b.union(t.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); }); if (b.max.y < .3) return; out.push([b.min.x / IN, -b.max.z / IN, b.min.y / IN, b.max.x / IN, -b.min.z / IN, b.max.y / IN]); }); return out; }
  /** How far the part at a wire's end has moved in the exploded view, in the robot frame: parts on a moving group slide along turned axes. */
  _endOff(p, k) { const o = (this._eo ||= [new V(), new V()])[k]; if (!p) return o.set(0, 0, 0); o.copy(p.off); if (p.group !== 'chassis' && o.lengthSq()) o.transformDirection(this.groupMatrix(p.group)).multiplyScalar(p.off.length()); return o; }
  /** World corner points of parts, for framing. */
  corners(list) { const out = [], v = new V(); for (const p of list) { const { min, max } = p.box; if (min.x > max.x) continue; for (let c = 0; c < 8; c++) { v.set(c & 1 ? max.x : min.x, c & 2 ? max.y : min.y, c & 4 ? max.z : min.z).applyMatrix4(p.node.matrixWorld); out.push(v.x, v.y, v.z); } } return out; }
  shown() { return this.parts.filter(p => p.vis && (this.isolate ? this.isolate.has(p.i) : this.mode === 'electronics' ? p.elec && !p.motor : this.mode === 'power' ? p.train : true)); }
  /** Ids from the pick pass -> what it is. */
  resolve(id) { if (id >= FIELD_BASE) return { kind: 'field', part: this.fieldParts[id - FIELD_BASE] }; if (id >= this.seedBase) return { kind: 'seed' }; return { kind: 'part', part: this.parts[id] }; }
}
