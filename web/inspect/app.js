// Boot, frame loop, picking, sections, measuring, states, URL hash, test hooks. What is around the model is in interface.js.
import * as THREE from 'three';
import { setupRenderer, setupLook } from '../shared/look.js';
import { gpuInfo, need3D, need3DCard, Pace, PHONE } from '../shared/gpu.js';
import { detailTexture } from '../shared/materials.js';
import { Scene3, KINDS, IN, toWorld } from './scene.js';
import { Rig, VIEWS } from './camera.js';
import { Studio } from './studio.js';
import { Overlays } from './overlays.js';
import { Cycle, VIS } from './cycle.js';
import { $, h, btn, ic } from './ui.js';
import { makeInterface } from './interface.js';
import { OLD } from './names.js';

const REV = 4, SCREEN4K = 8.3e6, Q = new URLSearchParams(location.search), base = Q.get('base') || '../build', V = THREE.Vector3, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => t < .5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2;
const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches, T0 = performance.now(), canvas = $('#gl'), view = $('#view');
export const A = { at: null, stage: null, only: null, axis: 'y', wide: false, state: null, t: 0, playing: false, speed: 1, cycle: false, directed: true, field: 'auto', edges: false, run: { rollers: false, kicker: false, drum: false, drive: false }, rpm: { rollers: 0, kicker: 0, drum: 0, drive: 0 }, measure: { on: false, list: [], a: null }, clip: { x: { on: false, v: 0, flip: false }, y: { on: false, v: 0, flip: false }, z: { on: false, v: 10, flip: false } }, steer: 0, ready: false, low: false, busy: null, frames: [], under: 0, quality: 'auto', best: false, cap: SCREEN4K, probe: 0, k: 1 };
let run = 0, calm = 0, last = 0; const kick = () => { calm = 0; if (!run && A.ready) { last = performance.now() - 16; run = requestAnimationFrame(tick); } };      // the frame loop sleeps when nothing changes; any input or change wakes it
const S = new Scene3(kick), pace = new Pace(), store = { get: k => { try { return localStorage.getItem(`robot-${k}`); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(`robot-${k}`, v); } catch { /* private window */ } } }; let renderer, gpu, look, studio, rig, ov, cyc, ui, tween = null, exTween = null, cover = null, hoverAt = null, lastHover = 0, forced = true, cubeEl, labelEls = [], lastHash = '', W = 1, H = 1;
const wake = () => { forced = true; kick(); }; let turned = false;      // turned: only the camera moved, shadows stay

// ---------------------------------------------------------------- boot
let far = 0; const say = (t, k) => { if (globalThis.early) early.taken = true; far = k && Math.max(far, k, (parseFloat($('#loadbar').style.width) || 0) / 100); $('#loadmsg').textContent = t; $('#loadbar').style.width = `${far * 100}%`; }, rest = () => new Promise(r => setTimeout(r));
async function boot() {
  const help = { picture: '../shared/hub/start.jpg', links: [['Film', '../watch/index.html'], ['Write-up', '../how/index.html']] }, flat = () => { document.body.classList.add('no3d'); }; if (!need3D(view, help)) return flat();
  const scene = new THREE.Scene(); if (!globalThis.early) say('Starting', .03);
  renderer = setupRenderer({ canvas, antialias: false, pixelRatio: 1, powerPreference: 'default' }); gpu = gpuInfo(renderer.getContext()); if (!need3DCard(view, gpu, help)) { flat(); return renderer.forceContextLoss(); } A.low = Q.has('low') || gpu.weak; const ask = Q.get('quality') || { full: 'best', light: 'light' }[Q.get('detail')] || store.get('quality'); if (ask === 'best' || ask === 'light') A.quality = ask;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(run); A.ready = false; view.append(h('div', { id: 'lost' }, h('div', {}, h('p', {}, 'The graphics driver was reset, so the picture is gone.'), btn('Load again', () => location.reload())))); });
  look = setupLook(renderer, scene, { shadowSize: 1536 }); studio = new Studio(renderer, scene, look);
  await S.load(base, say); say('Preparing the picture', .9); await rest();
  studio.add(S.batch, S.field); S.field.group.visible = false; ov = new Overlays(S); scene.add(ov.root); cyc = new Cycle(S.man);
  rig = new Rig(canvas, { onChange: () => { turned = true; kick(); }, onClick: click, onDouble: dbl, onHover: (x, y) => { hoverAt = x == null ? null : [x, y]; if (x == null) { tip(null); point(null); } }, onGrab: () => { A.fitted = null; if (A.cycle) { A.directed = false; ui.sync(); } } });
  tools(); cube(); ui = makeInterface(API); new ResizeObserver(resize).observe(view); addEventListener('resize', resize); resize(); readHash(true); setEdges(A.edges);
  const intro = !A.at.id && !location.hash.slice(1) && !reduce && !Q.has('still'), end = { ...rig.goal, t: rig.goal.t.clone() }; if (intro) rig.to({ yaw: end.yaw - 34, pitch: 8, d: end.d * 1.3 }, 0);
  A.best = A.quality === 'best' || (A.quality === 'auto' && !A.low); studio.best = A.best; resize(); rig.update(0); S.update(1); lights(); await studio.compile(rig.cam); studio.frame(rig.cam, { moving: true, shadows: true }); const sure = store.get('auto') === device(); judge(probe(), sure); say('Ready', 1);
  detailTexture().image.data = null;                                // the graphics card has it
  A.ready = true; resize(); A.loadMs = Math.round(performance.now() - T0); $('#load').classList.add('done'); setTimeout(() => $('#load').remove(), 700); if (intro) { rig.to(end, 2.1); rig.goal.t.copy(end.t); } planCycle();
  if (S.badWires.length) console.warn(`Wires with an unknown end part: ${S.badWires.join('; ')}`);
  addEventListener('hashchange', () => { if (location.hash !== lastHash) readHash(); }); addEventListener('keydown', keys);
  for (const e of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'click', 'input', 'change', 'hashchange', 'resize']) addEventListener(e, kick, { capture: true, passive: true }); wake();
  if (A.best) setTimeout(() => setDetail(true), 250); else if (A.quality === 'auto' && !A.low) setTimeout(retry, 900);
  syncTools();
}
// Quality. Best: the detailed model and every pixel of the window, moving or not. Light: the light model, cheaper occlusion, and on a slow machine fewer pixels
// while something moves. Auto picks one of them at the start, from the time a frame takes at the window's own size, and then stays with it.
const device = () => `${REV}|${gpu.name}|${screen.width}x${screen.height}x${devicePixelRatio || 1}`;
/** Milliseconds for one moving frame of the current view, measured on the graphics card. best: in the best look at the full size of the window. */
function probe(best = A.best) {
  const was = studio.best, g = renderer.getContext(), px = new Uint8Array(4), run = n => { const a = performance.now(); for (let i = 0; i < n; i++) studio.frame(rig.cam, { moving: true, closed: closed() }); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return (performance.now() - a) / n; };
  studio.best = best; studio.scale = 1; run(1); let ms = run(2); const k = best ? wantPixels(SCREEN4K) / (studio.W * studio.H) : 1, t = performance.now(); if (ms < 40) ms = Math.min(run(6), run(6));
  while (best && !quick(ms * k) && ms < 150 && performance.now() - t < 450) ms = Math.min(ms, run(4));      // an idle graphics chip runs at a low clock: give it time to wake up before calling it slow
  studio.best = was; return ms * k;
}
const wantPixels = top => { const pr = Math.min(devicePixelRatio || 1, 2); return Math.min(top, W * H * pr * pr); };
/** sure: this computer was quick enough before, one slow reading does not count. */
function judge(ms, sure = false) {
  A.probe = ms; if (A.quality === 'auto' && A.best && !sure && !quick(ms)) { A.best = false; ms = A.probe = probe(false) * (studio.W * studio.H > 4.2e6 ? .6 : 1); }
  A.cap = A.best ? clamp(wantPixels(SCREEN4K) * 10 / ms, 3e6, SCREEN4K) : A.low ? 2.1e6 : 4.2e6; if (PHONE) A.cap = Math.min(A.cap, 1.6e6); A.low ||= !A.best && ms > 24;
  A.k = pace.scale = A.best ? 1 : clamp(Math.sqrt(Math.max(11 - .2 * ms, 1) / (.8 * ms)), .5, 1); studio.max = A.best ? 64 : Math.round(clamp(500 / Math.max(ms, 4), 16, A.low ? 24 : 48)); studio.best = A.best; A.trial = []; resize();
}
/** Is there room to spare for 60 frames a second, at least at three quarters of the window's lines? */
const quick = ms => ms <= 10 || (wantPixels(SCREEN4K) > 4e6 && ms <= 17);
/** A computer that is busy while the page loads can look slow: test again twice, in a quiet moment. */
function retry(n = 0, good = 0) { if (A.quality !== 'auto' || A.best || n > 4) return; if (run) return setTimeout(retry, 1500, n, good); const ms = probe(true); wake(); if (!quick(ms)) return setTimeout(retry, 2500, n + 1, 0); if (!good) return setTimeout(retry, 1500, n + 1, 1); A.best = true; judge(ms, true); setDetail(true); }
/** Auto only: once the detailed model is there, one last test, and one look at the frames of the first turns. Too slow after all: go to the light look at rest, once, and remember it. */
function check(ms) { if (A.quality !== 'auto' || !A.best) return; if (quick(ms)) return store.set('auto', device()); store.set('auto', ''); A.best = false; judge(probe(false)); setDetail(false); }
function setQuality(v) { if (v === A.quality) return; A.quality = v; store.set('quality', v); A.best = v === 'best' || (v === 'auto' && !gpu.weak && !Q.has('low')); A.low = !A.best && (gpu.weak || Q.has('low')); judge(probe(), v === 'auto' && store.get('auto') === device()); setDetail(A.best); syncTools(); }
async function setDetail(full) {
  if (!S.pack) return; if (A.busy) { A.busy.next = full; return; } if (full === S.full) return syncTools(); A.busy = { full, k: 0 }; if (!full) studio.fine = false; syncTools(); const b = A.busy;
  try { await S.setDetail(full, (a, c) => { b.k = a / c; syncTools(); }); A.size = ''; } catch (e) { console.warn(e); A.failed = true; } A.busy = null; wake(); syncTools(); ui.sync(); if ('next' in b && b.next !== full) setDetail(b.next);
}
function resize() { const r = view.getBoundingClientRect(); W = Math.max(2, r.width); H = Math.max(2, r.height); const pr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(A.cap / (W * H))); studio.setSize(W, H, pr, A.ready); rig.size(W, H); ov.resolution(W, H); if (A.fitted && !A.cycle && A.ready) fit(rig.goal.yaw, rig.goal.pitch, 0, A.fitted); wake(); }

// ---------------------------------------------------------------- frame loop: render only when something changed or the picture is still settling
let shownRun = null;
function tick(now) {
  run = requestAnimationFrame(tick); pace.step = 1000 / (A.best && A.probe < 6.5 && !(A.playing && A.directed) ? 120 : 60); if (!pace.due(now)) return; const raw = Math.max(1, now - last), dt = Math.min(raw / 1000, .05); last = now; step(dt);
  const cam = rig.update(dt), u = S.update(dt), lit = lights(); ov.update(); if (A.planes?.length && u.scene) clipUniforms();
  const moving = cam || u.scene || lit || turned, whole = closed(); studio.ghost = S.ghostK; let drew = true; if (moving || forced || !studio.resting || u.marks) S.cuts(whole && !studio.best);
  if (moving || forced) { if (hoverAt && moving) tip(null); studio.scale = A.k = A.best ? 1 : Math.abs(pace.scale - A.k) < .004 ? pace.scale : A.k + (pace.scale - A.k) * .08; studio.frame(rig.cam, { moving: true, shadows: u.scene || lit || forced, turned: u.scene, mask: S.marks, closed: whole, fading: S.fading }); forced = turned = false; labels(); cubeTurn(); if (u.scene) ui.tick(); if (moving) { if (!A.best) pace.tell(raw); A.frames.push(raw); if (A.frames.length > 240) A.frames.shift(); if (cam && !A.playing && studio.fine && raw < 250 && A.trial.length < 120) A.trial.push(raw); } }
  else if (S.pack && S.full !== studio.fine && !A.busy) { studio.fine = S.full; studio.reset(); if (S.full) A.tested = false; }      // the other model comes in while nothing moves, and fades in
  else if (!studio.resting) studio.frame(rig.cam, { mask: S.marks, closed: whole });
  else if (studio.fine && !A.tested) { A.tested = true; check(probe()); wake(); } else if (A.trial.length === 120) { const f = A.trial.sort((a, b) => a - b)[60]; A.trial.push(0); if (f > 24) { check(probe()); wake(); } }      // slow frames alone prove nothing: battery savers hold every browser at 30 a second
  else if (u.marks) studio.present(rig.cam, S.marks); else drew = false;
  if (S.lit !== shownRun) { shownRun = S.lit; labels(); }
  if (hoverAt && !moving && now - lastHover > 40) { lastHover = now; hover(...hoverAt); hoverAt = null; drew = true; }
  const live = drew || hoverAt || tween || exTween || cover || rig.tween || S.fading || A.playing || Object.keys(A.run).some(k => A.run[k] || A.rpm[k]); calm = live ? 0 : calm + 1; if (calm > 3) { cancelAnimationFrame(run); run = 0; }
}
/** Is the robot in one piece and seen from outside? Then what lies inside need not be drawn while it turns. */
function closed() { const j = S.joints, e = rig.cam.position; return S.whole && S.explode < 1e-4 && S.eExplode < 1e-4 && !S.fading && !A.planes?.length && Math.abs(j.undercover || 0) < .2 && Math.abs(j.bumpers || 0) < .2 && !rig.ortho && Math.hypot(e.x - rig.bound.c.x, e.z - rig.bound.c.z) > .55; }
function step(dt) {
  if (tween) { tween.k = Math.min(1, tween.k + dt / tween.T); tween.f(ease(tween.k)); if (tween.k >= 1) { const w = tween; tween = null; w.done?.(); } }
  if (exTween) { const e = exTween; e.k = Math.min(1, e.k + dt / e.T); e.set(e.a + (e.b - e.a) * (e.T > 1.5 ? e.k : ease(e.k))); if (e.k >= 1) exTween = null; ui.tick(); }
  if (cover) { const c = cover; c.k = Math.min(1, c.k + dt / c.T); S.setJoints({ undercover: c.a + (c.b - c.a) * ease(c.k) }); if (c.k >= 1) { cover = null; c.done(); ui.sync(); } ui.tick(); }
  if (A.playing) { A.t += dt * A.speed; if (A.t >= cyc.T) { A.t = cyc.T; A.playing = false; ui.sync(); } showCycle(); }
  let turn = false; const full = { rollers: 760, kicker: 760, drum: 2200, drive: 300 }; for (const k in A.run) { const to = A.run[k] ? full[k] : 0; if (A.rpm[k] !== to) { A.rpm[k] += (to - A.rpm[k]) * Math.min(1, dt * 3.5); if (Math.abs(A.rpm[k] - to) < 4) A.rpm[k] = to; } if (A.rpm[k]) turn = true; }
  if (turn && !A.cycle) { S.spin({ rollers: A.rpm.rollers * VIS, kicker: A.rpm.kicker * VIS, drum: A.rpm.drum * VIS }, dt); if (A.rpm.drive) S.robot.swerve(Array(4).fill(A.steer), Array(4).fill(A.rpm.drive * 6 * dt * .25)); }
}
/** Shadow box, floor height, field on or off, light from below when looking up. True when shadows must be redrawn. */
function lights() {
  const p = S.pose, st = S.man.states.find(s => s.id === A.state), far = A.cycle || p.x !== S.home.pose.x || p.y !== S.home.pose.y, off = p.pitch || p.z ? 0 : -(S.joints.undercover || 0), want = S.mode !== 'model' || S.isolate || S.explode > .01 || off > .3 || rig.cur.pitch < -3 ? false : A.field === 'on' || (A.field === 'auto' && (far || st?.id === 'intake'));
  const under = want ? 0 : clamp((-rig.cur.pitch - 1) / 16, 0, 1), drop = Math.max(S.explode * 26, S.eExplode * 8, off + (off > .3 ? .6 : 0)), key = [want, under.toFixed(2), drop.toFixed(2), p.x.toFixed(1), p.y.toFixed(1), S.robot.q.hooks > -90, S.explode.toFixed(2)].join(); if (key === A.lightKey) return false; A.lightKey = key;
  if (want !== S.field.group.visible) { S.field.group.visible = want; look.setPreset(want ? 'arena' : 'studio'); studio.aoRadius = want ? .2 : .11; studio.exposure = want ? 1.3 : 1; }
  const c = toWorld(p.x, p.y, Math.max(9, p.z + 7)); look.follow(c, want ? 1.75 : .72 + (S.robot.q.hooks > -90 ? .25 : 0) + S.explode * .75, (-drop - .02) * IN); look.under(under * under * (3 - 2 * under)); rig.bound = { c: want ? new V(c.x, .8, c.z) : c, r: want ? 19 : 3.6 }; rig.changed = true; return true;
}

// ---------------------------------------------------------------- states, cycle, explode, focus
const VIEW_OF = { start: [-38, 22], intake: [-30, 16], hold: [-66, 14], silo_near: [-132, 14], silo_far: [-118, 12], door: [-128, 16], hooks_out: [-128, 18], climbed: [-72, 10], bumper_swap: [-42, 22], service: [-24, 8] };
function subject() { S.update(0); S.robot.root.updateMatrixWorld(true); wake(); const list = S.shown(); return S.corners(list.length ? list : S.parts); }
/** Free room around the model: above for the title and below for the dock. */
function room() { if (W < 640) return [1.05, H / (H - 2 * Math.min(118, H * .3))]; const x = Math.min(44, W * .2), y = H < 460 ? (A.at?.view ? 44 : 14) : Math.min(84, H * .15); return [W / (W - 2 * x), H / (H - 2 * y)]; }
/** Frame what is shown. A resize frames it again until the person moves the camera. */
function fit(yaw = rig.goal.yaw, pitch = rig.goal.pitch, time = .8, extra = []) { A.fitted = extra; rig.to(rig.frame([...subject(), ...extra], yaw, pitch, room()), reduce ? 0 : time); wake(); }
/** The same, for the model as it will be when parts have come back together or apart. */
function aim(yaw, pitch, time, ex = 0, elec = 0) { const a = S.explode, b = S.eExplode; S.setExplode(ex); S.setElecExplode(elec); fit(yaw, pitch, time); S.setExplode(a); S.setElecExplode(b); S.update(0); }
function closer(parts, pad = 1.6, near = 0) { A.fitted = null; const g = rig.frame(S.corners(parts), rig.goal.yaw, rig.goal.pitch, pad); g.d = Math.max(g.d, near); rig.to(g, reduce ? 0 : .8); wake(); }
function setView(name, time) { const v = VIEWS[name]; if (!v) return; A.view = name; const flat = name === 'top' || name === 'bottom'; fit(v[0] + S.pose.yaw * (flat ? 1 : 1), v[1], time); }
function carryPose(p) { const a = toWorld(S.pose.x, S.pose.y, S.pose.z), b = toWorld(p.x, p.y, p.z); S.setPose(p); rig.carry(b.sub(a)); }
async function setState(id, { instant = false, move = true } = {}) {
  const st = S.man.states.find(s => s.id === id); if (!st) return false; cover = null; leaveCycle(); const j0 = { ...S.joints }, p0 = { ...S.pose }, far = Math.hypot(st.pose.x - p0.x, st.pose.y - p0.y) > 60; A.state = id; S.setSeeds([]); ov.setArc(null); if (S.explode && !S.eExplode) explodeTo(0, .6, false, false);
  const settle = () => { S.setSeeds(st.seeds); ov.setArc(st.shot); ov.resolution(W, H); wake(); ui.sync(); }, arc = () => { if (!st.shot) return []; const m = S.poseM, o = [], z = st.shot.target === 'silo' ? 60 : 20; for (const x of [S.dims.FACE + st.shot.gap]) for (const s of [-14, 14]) for (const h of [z - 20, z + 14]) o.push(...new V(x, s, h).applyMatrix4(m).toArray()); return o; };
  const aim = time => { const v = VIEW_OF[id] || [-38, 22]; if (move) { rig.w = W; fit(v[0] + st.pose.yaw, v[1], time, arc()); } };
  if (instant || reduce || far) { if (far && !instant) { /* cut across the field, then ease the mechanisms */ carryPose(st.pose); aim(.01); tween = { k: 0, T: .9, f: e => { const j = {}; for (const k in st.joints) j[k] = j0[k] + (st.joints[k] - j0[k]) * e; S.setJoints(j); }, done: () => { settle(); A.done?.(); } }; ui.sync(); return true; } carryPose(st.pose); S.setJoints(st.joints); settle(); S.update(0); aim(0); return true; }
  ui.sync(); const dy = ((st.pose.yaw - p0.yaw) % 360 + 540) % 360 - 180; let aimed = false;
  tween = { k: 0, T: 1.15, f: e => { const j = {}; for (const k in st.joints) j[k] = (j0[k] ?? 0) + (st.joints[k] - (j0[k] ?? 0)) * e; S.setJoints(j); const p = {}; for (const k of ['x', 'y', 'z', 'pitch']) p[k] = p0[k] + (st.pose[k] - p0[k]) * e; p.yaw = p0.yaw + dy * e; S.setPose(p); if (e > .45 && !aimed) { aimed = true; const keep = { ...S.pose }, kj = { ...S.joints }; S.setPose(st.pose); S.setJoints(st.joints); S.robot.root.updateMatrixWorld(true); aim(.8); S.setPose(keep); S.setJoints(kj); } }, done: settle }; return true;
}
const frameZoom = () => Math.round(clamp(1.3 * H / W, 1, 2.6) * 10) / 10, camArgs = z => [S.fieldBoxes(), [S.man.field.FIELD_L / 2 - 9, S.man.field.FIELD_W / 2 - 9], z];
/** Plans the camera of the match cycle in short pieces after the start, so pressing play does not have to wait for it. */
function planCycle() { const z = frameZoom(); if (cyc.zoom === z) return; const g = cyc.plan(...camArgs(z)), go = () => { const t = performance.now(); while (performance.now() - t < 6) if (g.next().done || cyc.zoom === z) return; setTimeout(go, 20); }; setTimeout(go, 400); }
function showCycle() { const f = cyc.at(A.t); carryPose(f.pose); S.setJoints(f.joints); const r = S.robot, R = S.man.ratio; for (const [g, [d, k]] of Object.entries(R)) if (d !== 'hood') r._set(g, (f[d] * k) % 360); r._set('kicker', f.kicker % 360); ['fl', 'fr', 'rl', 'rr'].forEach((n, i) => { r._set(`steer_${n}`, f.steer[i]); r._set(`wheel_${n}`, f.wheel[i] % 360); }); S.setSeeds(f.seeds.map(s => ({ ...s, frame: 'field' }))); if (A.directed) { const z = frameZoom(); if (cyc.zoom !== z) cyc.direct(...camArgs(z)); const c = cyc.camera(A.t), q = f.pose; rig.set(c.yaw, c.pitch, c.d, toWorld(q.x + c.x, q.y + c.y, q.z + c.z)); } ui.time(); wake(); }
function enterCycle(play = true) { if (!A.cycle) { tween = null; exTween = null; cover = null; S.setExplode(0); S.setElecExplode(0); clearClip(); setMode('model', false); S.setIsolate(null); A.state = null; ov.setArc(null); A.cycle = true; A.directed = true; } if (A.t >= cyc.T - .01 && play) A.t = 0; A.playing = play; showCycle(); ui.sync(); }
function leaveCycle() { if (!A.cycle) return; A.cycle = false; A.playing = false; S.robot.swerve([0, 0, 0, 0], [0, 0, 0, 0]); ui.sync(); }
function seek(t) { A.t = clamp(t, 0, cyc.T); if (!A.cycle) enterCycle(false); else showCycle(); ui.sync(); }
/** Back to the robot as it starts: whole, uncut, nothing hidden, picked or turning. next: the view that comes now. */
function plain(next) {
  A.done = null; A.wide = false; for (const k in A.run) A.run[k] = false; if (A.measure.on) setMeasure(false); if (A.measure.list.length) clearMeasure(); clearClip(); for (const k in ov.on) if (ov.on[k]) ov.toggle(k, false);
  const j = S.home.joints, bent = Object.keys(j).some(k => k !== 'undercover' && Math.abs((S.joints[k] || 0) - j[k]) > .05); if (A.steer) { A.steer = 0; S.robot.swerve([0, 0, 0, 0], [0, 0, 0, 0]); S.moved = true; } if (A.cycle || A.state !== 'start' || bent) { leaveCycle(); setState('start', { instant: true, move: false }); }
  if (S.mode !== 'model' && next !== 'electronics' && next !== 'power-train') setMode('model'); if (S.explode && next !== 'exploded') explodeTo(0, .9, false, false);
}
const ANGLE = { '': [-38, 20], exploded: [-38, 22], section: [90, 6], electronics: [-62, -40], 'power-train': [-42, 24], parts: [-38, 20], rules: [-38, 20], positions: [-38, 20] };
/** Go to a place: '' is the whole robot, then assemblies, their groups and the views. turn: false keeps the direction we look from. */
function go(id = '', { push = true, first = false, turn = true } = {}) {
  const to = ui.place(id), was = A.at, same = was?.id === to.id; if (same && !first && !S.sel.size && !A.stage && !A.only && to.view) return; const T = first ? 0 : 1; clear(); A.only = null; A.at = to; A.view = null; A.went = performance.now(); tip(null); point(null);
  if (!same && !first && (was.view || to.view)) plain(to.view); for (const p of S.parts) p.vis = true; S.setIsolate(to.list ? to.list.map(p => p.i) : null); const v = to.view, a = to.type === 'asm' ? to.a.view : to.type === 'group' ? [rig.goal.yaw, rig.goal.pitch] : ANGLE[v || ''], [yaw, pitch] = turn && a ? a : [rig.goal.yaw, rig.goal.pitch];
  if (same) { if (!v) aim(yaw, pitch, .8); } else if (v === 'exploded') { if (first) { setExplode(1); fit(yaw, pitch, 0); } else { aim(yaw, pitch, 2.2, 1); explodeTo(1, 2.8, false, false); } } else if (v === 'match-cycle') enterCycle(!first);
  else { if (v === 'section') { A.axis = 'y'; setClip('y', { on: true, v: 0, flip: false }); } if (v === 'electronics' || v === 'power-train') setMode(v === 'electronics' ? 'electronics' : 'power', !first); aim(yaw, pitch, T && (v === 'electronics' ? 1.4 : 1)); if (v === 'rules') for (const k of ['perimeter', 'com']) limit(k, true, false); }
  ui.arrive(); A.lightKey = ''; wake(); hash(push && !same);
}
/** One level up. */
function up(id) { if (id !== undefined && id !== A.at.id) return go(id, { turn: false }); if (S.sel.size || A.stage || A.pin) return clear(true); if (A.only) { A.only = null; S.setIsolate(A.at.list ? A.at.list.map(p => p.i) : null); fit(); return ui.sync(); } if (A.at.type === 'group') return go(A.at.a.id, { turn: false }); if (A.at.type === 'asm') return go('', { turn: false }); }
function clear(tell) { A.stage = null; A.pin = null; S.light(null); ui.lit(null); if (S.sel.size) S.select([]); wakeMarks(); if (tell) { ui.draw(); ui.sync(); wake(); hash(); } }
/** Show one part where it belongs, close enough to see it. */
function show(p) { const a = ui.placeOf(p).a; if (A.at.a !== a) go(a.id); const d = rig.goal.d; select([p.i]); closer([p], 2.2, Math.min(d, 1.3) * .42); }
function only(p) { A.only = p; S.setIsolate([p.i]); select([p.i]); closer([p], 1.7); }
function hide(list) { S.setVisible(list, false); clear(true); }
function unhide() { S.setVisible(S.parts.filter(p => !p.vis), true); ui.draw(); ui.sync(); wake(); }
function stage(name) { const q = ui.STAGE.find(k => k.name === name); if (A.stage === name) return clear(true); clear(); S.select(q.list.map(p => p.i)); A.stage = name; ui.draw(); ui.sync(); wakeMarks(); wake(); }
/** Rule limits drawn at true size. */
function limit(k, v, move = true) { ov.toggle(k, v); ov.resolution(W, H); wake(); if (!move || (k !== 'extension' && k !== 'start')) return; const M = S.man.limits, o = []; for (const q of ['extension', 'start']) if (ov.on[q]) { const [l, w] = M.frame, e = q === 'extension' ? M.ext : 0, t = q === 'start' ? M.start_h : 30; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [0, t]) o.push(...new V(x * (l / 2 + e), y * (w / 2 + e), z).applyMatrix4(S.poseM).toArray()); } fit(undefined, undefined, .9, o); }
function homeIfNeeded() { if (A.cycle || (A.state !== 'start' && A.state !== 'hold')) { leaveCycle(); setState('start', { instant: true, move: false }); } }
function explodeTo(v, T = 3.2, elec = false, frame = true) {
  if (v > 0) homeIfNeeded(); const a = elec ? S.eExplode : S.explode, set = x => elec ? S.setElecExplode(x) : S.setExplode(x);
  if (frame && a !== v) { set(v); const g = rig.frame(subject(), rig.goal.yaw, rig.goal.pitch, room()); set(a); S.update(0); rig.to(g, reduce ? 0 : Math.max(.6, T * Math.abs(v - a))); }
  exTween = { k: 0, T: Math.max(.3, T * Math.abs(v - a)), a, b: v, set: x => { elec ? S.setElecExplode(x) : S.setExplode(x); } }; if (reduce) { exTween.set(v); exTween = null; ui.sync(); } wake(); }
function setExplode(v, elec = false) { exTween = null; if (v > 0) homeIfNeeded(); elec ? S.setElecExplode(v) : S.setExplode(v); wake(); }
/** The under cover of the belly pan: it drops off for the electronics view and goes back on afterwards. */
const DROP = -14; function coverTo(v, slow = true) { cover = null; const g = S.man.groups.undercover, a = S.joints.undercover || 0, gone = q => { S.coverGone = q; S.styled = true; }; if (!g) return; if (a === v) return gone(v < -13); if (!slow || reduce) { S.setJoints({ undercover: v }); gone(v < -13); } else { cover = { k: 0, T: 1.3, a, b: v, done: () => gone(v < -13) }; gone(false); } wake(); }      // clear while it moves, only an outline once it is off
function setMode(m, slow = true) {
  const was = S.mode; if (m === was) return; if (m !== 'model') { homeIfNeeded(); S.setIsolate(null); if (S.explode) explodeTo(0, .8, false, false); clearClip(); } if (m !== 'electronics' && S.eExplode) explodeTo(0, .8, true, false); if ((m === 'electronics') !== (was === 'electronics')) coverTo(m === 'electronics' ? DROP : S.man.states.find(s => s.id === A.state)?.joints.undercover || 0, slow); S.setMode(m); wake();
}
// ---------------------------------------------------------------- selection
function select(ids) { A.stage = null; S.select(ids); ui.draw(); ui.sync(); wakeMarks(); wake(); hash(); }
const wakeMarks = () => { S.marked = true; };
/** What the pointer is on, in the model or in the index: outlined here, and lit up there. */
function point(key, list) { if (S.setHover(-1, list ? new Set(list.map(p => p.i)) : null, key)) { wakeMarks(); wake(); } }
function pickAt(x, y) { const elec = S.mode === 'electronics', q = studio.hit(rig.cam, x, y, W, H, elec ? id => !!S.parts[id]?.wire : null); return q ? { ...q, ...S.resolve(q.id) } : null; }
const stageOf = p => ui.STAGE.find(q => q.list.includes(p));
function hover(x, y) {
  const q = pickAt(x, y), p = q?.kind === 'part' ? q.part : null, at = A.at; if (A.measure.on) { const s = q && snap(q, x, y); A.measure.hot = s; tip(x, y, s ? (s.snapped ? 'Corner' : 'Surface') : null, s ? `${s.r.map(v => v.toFixed(2)).join(', ')} in` : ''); return point(p ? `part:${p.i}` : null, p && [p]); }
  if (S.mode === 'electronics' && !A.pin) { const r = p?.run || null; if (S.lit !== r) { S.light(r); ui.lit(r); } }
  canvas.style.cursor = p && !A.cycle ? 'pointer' : ''; if (!p) { point(null); return q?.kind === 'field' && q.part ? tip(x, y, q.part.name) : q?.kind === 'seed' ? tip(x, y, 'Seed') : tip(null); }
  if (at.type === 'robot') { const a = ui.placeOf(p).a; point(`sub:${a.sub}`, a.list); return tip(x, y, a.sub); } if (at.view === 'power-train') { const g = stageOf(p); point(g ? g.key : `part:${p.i}`, g ? g.list : [p]); return tip(x, y, p.name); }
  point(`part:${p.i}`, [p]); tip(x, y, p.name);
}
function click(x, y) {
  tip(null); const q = pickAt(x, y); if (A.measure.on) return measureClick(q, x, y); const p = q?.kind === 'part' ? q.part : null, at = A.at; $('#more').hidden = true; if (!p) return up(); if (at.type === 'robot') return go(ui.placeOf(p).a.id, { turn: false }); if (at.view === 'match-cycle') return;
  if (at.view === 'power-train') { const g = stageOf(p); return g ? stage(g.name) : clear(true); } if (S.sel.size === 1 && S.sel.has(p.i)) return clear(true); if (S.mode === 'electronics') { A.pin = p.run || null; S.light(A.pin); ui.lit(A.pin, true); } select([p.i]);
}
function dbl(x, y) { if (A.measure.on || performance.now() - A.went < 700) return; const q = pickAt(x, y); if (q?.kind !== 'part') return fit(); if (A.at.type !== 'robot' && !A.cycle) { select([q.part.i]); closer([q.part], 1.8, .3); } }
function tip(x, y, a, b) { const e = $('#tip'); if (x == null || !a || matchMedia('(hover: none)').matches) { e.style.opacity = 0; return; } e.replaceChildren(a, b ? h('small', {}, b) : ''); const w = e.offsetWidth; e.style.transform = `translate(${Math.min(x + 14, W - w - 8)}px,${Math.max(6, y - 38)}px)`; e.style.opacity = 1; }
// ---------------------------------------------------------------- section and measure
function setClip(k, o) { Object.assign(A.clip[k], o); const on = ["x", "y", "z"].filter(q => A.clip[q].on), pl = on.map(q => { const c = A.clip[q], n = new V(+(q === 'x'), +(q === 'y'), +(q === 'z')).multiplyScalar(c.flip ? 1 : -1); return new THREE.Plane(n, -c.v * (c.flip ? 1 : -1)); }); S.batch.setSection(!!on.length); A.planes = pl; clipUniforms(); wake(); hash(); }
function clipUniforms() { const m = S.poseM, q = new THREE.Plane(); for (const b of [S.batch]) { b.u.uClipN.value = A.planes?.length || 0; (A.planes || []).forEach((p, i) => { q.copy(p).applyMatrix4(m); b.u.uClip.value[i].set(q.normal.x, q.normal.y, q.normal.z, q.constant); }); } S.field.u.uClipN.value = 0; }
function clearClip() { if (['x', 'y', 'z'].some(k => A.clip[k].on)) { for (const k of ['x', 'y', 'z']) A.clip[k].on = false; setClip('x', {}); } }
const toRobot = p => p.clone().applyMatrix4(S.poseM.clone().invert());
function snap(q, x, y) {                                               // nearest edge end point within 12 px, else the surface point
  let best = null, bd = 12; const c = rig.cam, v = new V(), m = q.kind === 'part' && S.parts[q.part.i].node.matrixWorld; if (m) for (const a of S.corner(q.part.i)) for (let i = 0; i < a.length; i += 3) { v.fromArray(a, i).applyMatrix4(m); if (v.distanceToSquared(q.p) > .012) continue; const w = v.clone().project(c), d = Math.hypot((w.x + 1) / 2 * W - x, (1 - w.y) / 2 * H - y); if (d < bd) { bd = d; best = v.clone(); } }
  const p = best || q.p; return { p, r: toRobot(p).toArray(), snapped: !!best };
}
function measureClick(q, x, y) { const M = A.measure; if (!q) return; const s = snap(q, x, y); if (!M.a) { M.a = s.r; ov.setMarks([...M.list, { a: s.r }]); } else { M.list.push({ a: M.a, b: s.r }); M.a = null; ov.setMarks(M.list); } ov.resolution(W, H); ui.sync(); wake(); }
function clearMeasure() { A.measure.list = []; A.measure.a = null; ov.setMarks([]); ui.sync(); wake(); }
function setMeasure(on) { A.measure.on = on; A.measure.a = null; view.classList.toggle('pick', on); ov.setMarks(A.measure.list); ov.resolution(W, H); point(null); wakeMarks(); wake(); }
const dist = m => Math.hypot(...m.a.map((v, i) => v - m.b[i]));

// ---------------------------------------------------------------- overlay labels, view cube, toolbar
function labels() {
  const box = $('#labels'), ch = S.man.checks.states, st = ch[A.state] || ch.start, list = ov.texts({ start: ch.start?.height, ext: st?.extension }).map(([p, a, b, c, ok]) => ({ p, a, b: ok === undefined ? b : `${b}, ${ok ? 'pass' : 'fail'}`, c, bad: ok === false }));
  for (const m of A.measure.list) list.push({ p: m.a.map((v, i) => (v + m.b[i]) / 2), a: `${dist(m).toFixed(3)} in`, b: m.a.map((v, i) => Math.abs(v - m.b[i]).toFixed(2)).join(' / '), c: '#fff8' });
  if (ov.arc && A.state) { const s = S.man.states.find(q => q.id === A.state)?.shot; if (s) list.push({ p: [S.dims.FACE + s.gap * .55, 0, s.target === 'silo' ? 66 : 26], a: `Hood ${s.th}°, ${(s.v * 3.281).toFixed(1)} ft/s`, b: '', c: '#ff944880' }); }
  const L0 = S.lit; if (L0?.w.path && S.mode === 'electronics') { const P = L0.w.path, c = KINDS[L0.kind][1], m = P[P.length >> 1]; list.push({ p: P[0].toArray(), a: L0.a?.name || L0.p.wire.a, b: '', c }, { p: P.at(-1).toArray(), a: L0.b?.name || L0.p.wire.b, b: '', c }); const t = [L0.gauge, L0.breaker].filter(Boolean).join(', '); if (t && P[0].distanceTo(P.at(-1)) > 5) list.push({ p: m.toArray(), a: t, b: '', c }); }
  while (labelEls.length < list.length) labelEls.push(box.appendChild(h('div'))); const v = new V(), used = []; labelEls.forEach((e, i) => { const L = list[i]; if (!L) { e.style.display = 'none'; return; } v.set(...L.p).applyMatrix4(S.poseM).project(rig.cam); const off = v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05; e.style.display = off ? 'none' : ''; if (off) return; if (e._t !== L.a + L.b) { e._t = L.a + L.b; e.replaceChildren(L.a, ' ', h('small', {}, L.b)); e.style.setProperty('--c', L.bad ? 'var(--bad)' : L.c); } const w = e.offsetWidth, x = clamp((v.x + 1) / 2 * W - w / 2, 4, W - w - 4); let y = clamp((1 - v.y) / 2 * H - 24, 48, H - 28); for (let k = 0; k < 6; k++) { const hit = used.find(r => x < r[1] + 4 && x + w > r[0] - 4 && Math.abs(y - r[2]) < 25); if (!hit) break; y = hit[2] - 26 < 48 ? hit[2] + 26 : hit[2] - 26; } used.push([x, x + w, y]); e.style.transform = `translate(${x}px,${y}px)`; });
}
function cube() {
  const c = cubeEl = h('div', { class: 'c' }), s = view.clientWidth < 600 ? 22 : 29, F = [['Front', 'rotateY(0deg)', (u, v) => [1, u, v]], ['Left', 'rotateY(90deg)', (u, v) => [-u, 1, v]], ['Back', 'rotateY(180deg)', (u, v) => [-1, -u, v]], ['Right', 'rotateY(-90deg)', (u, v) => [u, -1, v]], ['Top', 'rotateX(90deg)', (u, v) => [-v, u, 1]], ['Bottom', 'rotateX(-90deg)', (u, v) => [v, u, -1]]];
  for (const [name, tr, f] of F) { const e = h('div', { class: 'f', style: `transform:${tr} translateZ(${s}px)` }, h('span', {}, name)); for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) { const d = f(q - 1, 1 - r); e.append(h('button', { 'aria-label': r === 1 && q === 1 ? `${name} view` : 'Corner view', tabindex: r === 1 && q === 1 ? 0 : -1, onclick: () => { const yaw = Math.abs(d[0]) + Math.abs(d[1]) < .1 ? rig.goal.yaw - ((rig.goal.yaw - S.pose.yaw) % 90 + 135) % 90 + 45 : Math.atan2(d[1], d[0]) * 180 / Math.PI + S.pose.yaw; A.view = null; fit(yaw, clamp(Math.atan2(d[2], Math.hypot(d[0], d[1])) * 180 / Math.PI, -89.9, 89.9), .7); } })); } c.append(e); } $('#cube').append(c);
}
function cubeTurn() { cubeEl.style.transform = `rotateX(${-rig.cur.pitch}deg) rotateY(${-(rig.cur.yaw - S.pose.yaw)}deg)`; }
function setEdges(v) { A.edges = v; S.batch.setEdges(v); wake(); syncTools(); }
function setOrtho(v) { rig.setOrtho(v); wake(); syncTools(); }
function setXray(v) { S.xray = v; S.styled = true; wake(); syncTools(); }
let toolBtns = {}, rows = [];
function tools() {
  const T = (k, icon, title, on) => toolBtns[k] = ic(icon, title, on), row = (name, list, get, set) => { const bs = list.map(([v, n]) => h('button', { class: 'chip', onclick: () => { set(v); syncTools(); } }, n)), e = h('div', { class: 'row' }, h('span', {}, name), h('div', { class: 'seg' }, bs)); rows.push(() => bs.forEach((b, i) => b.classList.toggle('on', list[i][0] === get()))); return e; }, more = $('#more');
  $('#tools').append(T('fit', 'fit', 'Fit (F)', () => (S.sel.size === 1 ? closer([...S.sel].map(i => S.parts[i])) : fit())), T('xray', 'xray', 'X-ray (X)', () => setXray(!S.xray)), T('edges', 'edges', 'Edges (E)', () => setEdges(!A.edges)), T('more', 'more', 'Display', () => { more.hidden = !more.hidden; syncTools(); }));
  more.append(row('Quality', [['auto', 'Auto'], ['best', 'Best'], ['light', 'Light']], () => A.quality, setQuality), row('Camera', [[false, 'Perspective'], [true, 'Parallel']], () => rig.ortho, setOrtho), row('Field', [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']], () => A.field, v => { A.field = v; A.lightKey = ''; wake(); })); more.firstChild.hidden = true;
}
function syncTools() { const on = (k, v) => toolBtns[k]?.classList.toggle('on', !!v), m = $('#more'); on('xray', S.xray); on('edges', A.edges); on('more', !m.hidden); m.firstChild.hidden = !S.pack; m.firstChild.firstChild.textContent = A.busy?.full ? `Loading ${Math.round(A.busy.k * 100)}%` : 'Quality'; for (const f of rows) f(); }
// ---------------------------------------------------------------- keys, hash, test hooks
function keys(e) {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') { if (e.key === 'Escape') e.target.blur(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(), names = ['iso', 'front', 'back', 'left', 'right', 'top', 'bottom'];
  const plainPlace = A.at.type !== 'view', step = d => go(ui.beside(d)); if (k === '/') ui.focusFind(); else if (k === 'escape') { if (document.body.classList.contains('nav')) document.body.classList.remove('nav'); else if (!$('#more').hidden) { $('#more').hidden = true; syncTools(); } else if (A.measure.on) { setMeasure(false); ui.sync(); } else if (A.at.view && !S.sel.size && !A.stage && !A.pin) ui.pane === 'joints' || ui.pane === 'connections' ? ui.shut() : go(''); else up(); } else if (plainPlace && (k === 'arrowright' || k === 'arrowleft')) step(k === 'arrowright' ? 1 : -1); else if (A.cycle && (k === 'arrowright' || k === 'arrowleft')) seek(A.t + (k === 'arrowright' ? .5 : -.5)); else if (k === 'f') { const a = [...S.sel].map(i => S.parts[i]); a.length ? closer(a) : fit(); } else if (k === 'x') setXray(!S.xray); else if (k === 'e') setEdges(!A.edges); else if (k === 'o') setOrtho(!rig.ortho); else if (k === 'm') { if (A.at.view !== 'section') go('section'); setMeasure(!A.measure.on); ui.sync(); } else if (k === 'i' && S.sel.size === 1) only(S.parts[[...S.sel][0]]); else if (k === 'h' && S.sel.size) hide([...S.sel].map(i => S.parts[i])); else if (k === ' ' && A.cycle) { A.playing ? (A.playing = false) : enterCycle(); ui.sync(); } else if (+k >= 1 && +k <= 7) setView(names[+k - 1]); else return; e.preventDefault();
}
let hashT = 0;
/** The address of what is on the screen: #shooter, #shooter/drum, #section&cutx=2.50 ... */
function address() { const q = [], add = (k, v) => q.push(`${k}=${encodeURIComponent(v).replace(/%20/g, '+')}`), v = A.at.view; if (A.at.id) q.push(A.at.id); if (S.sel.size === 1) add('part', S.parts[[...S.sel][0]].name); if (v === 'positions' && A.state !== 'start') add('state', A.state); if (v === 'match-cycle' && !A.playing) add('t', A.t.toFixed(2)); if (v === 'exploded' && S.explode < .995) add('explode', S.explode.toFixed(2)); if (v === 'section') for (const k of ['x', 'y', 'z']) if (A.clip[k].on && (k !== 'y' || A.clip.y.v || A.clip.y.flip)) add(`cut${k}`, `${A.clip[k].v}${A.clip[k].flip ? 'f' : ''}`); if (A.view) add('view', A.view); return q.length ? `#${q.join('&')}` : ''; }
function hash(push) { clearTimeout(hashT); const go = () => { const to = address(); lastHash = to; if (location.hash !== to) history[push ? 'pushState' : 'replaceState'](null, '', location.pathname + location.search + to); }; if (push) go(); else hashT = setTimeout(go, 250); }
function find(name) { const n = name.toLowerCase(), sub = S.parts.filter(p => p.sub.toLowerCase() === n); if (sub.length) return [sub, sub[0].sub]; const asm = S.parts.filter(p => `${p.sub}/${p.asm}`.toLowerCase() === n || p.asm.toLowerCase() === n); if (asm.length) return [asm, asm[0].asm]; const p = S.parts.filter(q => q.name.toLowerCase() === n); if (p.length) return [p, p[0].name]; const q = S.parts.filter(r => r.name.toLowerCase().includes(n)); return [q, name]; }
function readHash(first) {
  const raw = location.hash.slice(1), o = new URLSearchParams(raw), head = raw.split('&')[0]; lastHash = location.hash; let id = head.includes('=') ? '' : decodeURIComponent(head); if (!id) { const p = o.get('panel'), m = o.get('mode'); id = p in OLD && OLD[p] ? OLD[p] : m === 'electronics' ? 'electronics' : m === 'power' ? 'power-train' : o.has('t') ? 'match-cycle' : o.has('explode') ? 'exploded' : ['x', 'y', 'z'].some(k => o.has(`cut${k}`)) ? 'section' : o.has('state') ? 'positions' : ''; if (!id && o.has('isolate')) { const [l] = find(o.get('isolate')); if (l.length) { const q = ui.placeOf(l[0]); id = l.every(p => ui.placeOf(p) === q) && l.length < q.a.list.length ? q.id : q.a.id; } } }
  if (first) setState('start', { instant: true, move: false }); go(id, { push: false, first }); const now = first || reduce, st = o.get('state'); if (st && A.at.view === 'positions' && S.man.states.some(s => s.id === st)) setState(st, { instant: now });
  if (o.has('explode') && A.at.view === 'exploded') { exTween = null; setExplode(+o.get('explode') || 0); S.update(0); fit(-38, 22, 0); } const cuts = ['x', 'y', 'z'].filter(k => o.has(`cut${k}`)); if (cuts.length && A.at.view === 'section') { clearClip(); for (const k of cuts) { const v = o.get(`cut${k}`); A.axis = k; setClip(k, { on: true, v: parseFloat(v) || 0, flip: v.endsWith('f') }); } }
  if (o.has('part')) { const [l] = find(o.get('part')); if (l.length) { if (A.at.type === 'robot') show(l[0]); else select([l[0].i]); if (first) { rig.update(9); } } } if (o.has('view')) setView(o.get('view'), first ? 0 : undefined); if (o.has('t')) seek(+o.get('t') || 0); A.lightKey = ''; ui.dock(); ui.sync();
}
export const API = { A, S, get rig() { return rig; }, get studio() { return studio; }, get ov() { return ov; }, get cyc() { return cyc; }, get ui() { return ui; }, go, up, show, only, hide, unhide, look: closer, point, stage, limit, setState, setView, fit, enterCycle, leaveCycle, seek, explodeTo, setExplode, coverTo, coverOff: () => (cover ? cover.b : S.joints.undercover || 0) < -7, select, setClip, clearClip, setMeasure, clearMeasure, dist, setEdges, setOrtho, setXray, syncTools, wake, closed, hash, find, wakeMarks, resize };

window.inspector = {
  get ready() { return A.ready; }, app: API, parts: () => S.parts.map(p => ({ i: p.i, name: p.name, sub: p.sub, asm: p.asm })), go, state: async (id, o) => { if (A.at.view !== 'positions') go('positions'); return setState(id, o); }, view: setView, mode: m => go(m === 'electronics' ? 'electronics' : m === 'power' ? 'power-train' : ''), explode: (v, elec) => { if (v && !elec && A.at.view !== 'exploded') go('exploded'); exTween = null; setExplode(v, elec); ui.sync(); }, seek, play: () => enterCycle(), pause: () => { A.playing = false; ui.sync(); }, panel: id => go(OLD[id] ?? id),
  select: n => { const [l] = find(n); select(l.map(p => p.i)); return l.length; }, isolate: n => { if (!n) return go(''); const [l] = find(n); if (l.length === 1) { show(l[0]); only(l[0]); } else if (l.length) { const q = ui.placeOf(l[0]); go(l.every(p => ui.placeOf(p) === q) && l.length < q.a.list.length ? q.id : q.a.id); } return l.length; }, pick: (x, y) => { const q = pickAt(x, y); return q ? { kind: q.kind, name: q.part?.name, p: q.p.toArray() } : null; }, cut: (k, v, flip = false) => { if (v != null && A.at.view !== 'section') { go('section'); clearClip(); } A.axis = k; setClip(k, v == null ? { on: false } : { on: true, v, flip }); ui.dock(); ui.sync(); },
  light: n => { const w = n && S.wires.find(q => q.p.name.toLowerCase().includes(n.toLowerCase())); A.pin = w || null; S.light(A.pin); ui.lit(A.pin, true); wake(); return w?.p.name; },
  /** Resolves when nothing moves and the picture has settled. */
  setDetail, setQuality, get gpu() { return { ...gpu, low: A.low, quality: A.quality, best: A.best, fine: studio.fine, probe: A.probe, scale: A.k, samples: studio.max, size: [studio.W, studio.H] }; }, get asleep() { return !run; },
  settle: () => new Promise(r => { const f = () => A.ready && !A.busy && (!S.pack || S.full === studio.fine) && (A.tested || !studio.fine) && !tween && !exTween && !cover && !rig.tween && !S.fading && !A.playing && studio.resting ? r(true) : setTimeout(f, 30); setTimeout(f, 60); }), orbit: (yaw, pitch, d) => { rig.to({ yaw, pitch, ...(d ? { d } : {}) }, 0); wake(); },
  stats: () => { const f = [...A.frames].sort((a, b) => a - b), n = f.length; return { loadMs: A.loadMs, parts: S.parts.length, triangles: S.tris, drawCalls: studio.stats?.calls, frames: n, fpsMedian: n ? +(1000 / f[n >> 1]).toFixed(1) : 0, ms95: n ? +f[Math.floor(n * .95)].toFixed(1) : 0, badWires: S.badWires }; }, resetStats: () => { A.frames.length = 0; }, joints: () => ({ ...S.joints }), com: () => S.comRobot().toArray(),
  /** True cost of one orbit frame in ms: draws n frames back to back and waits for the GPU each time. */
  bench: (n = 60, shadows = false) => { const g = renderer.getContext(), px = new Uint8Array(4), y0 = rig.goal.yaw, t = []; for (let i = 0; i < n; i++) { rig.to({ yaw: y0 + i * 6 }, 0); rig.update(0); const a = performance.now(); studio.frame(rig.cam, { moving: true, shadows, mask: S.marks, closed: closed() }); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); t.push(performance.now() - a); } rig.to({ yaw: y0 }, 0); wake(); t.sort((a, b) => a - b); return { median: +t[n >> 1].toFixed(1), p95: +t[Math.floor(n * .95)].toFixed(1) }; },
  project: n => { const [l] = find(n); if (!l.length) return null; const b = l[0].box.getCenter(new V()).applyMatrix4(l[0].node.matrixWorld).project(rig.cam); return [(b.x + 1) / 2 * W, (1 - b.y) / 2 * H]; },
};
boot().catch(e => { console.error(e); say(`Could not load the model: ${e.message}`, 0); });
