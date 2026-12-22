// Boot, game loop and wiring between driver, simulation, picture, sound and HUD.
import * as THREE from 'three';
import RAPIER from '../../shared/vendor/rapier/rapier.mjs';
import { loadRobot } from '../../shared/robot.js';
import { setupRenderer } from '../../shared/look.js';
import { need3D, need3DCard, gpuInfo } from '../../shared/gpu.js';
import { Sim } from './sim.js';
import { Pilot } from './pilot.js';
import { Driver } from './driver.js';
import { Assist } from './assist.js';
import { idle } from './bot.js';
import { Arena } from './arena.js';
import { RobotModel, RobotView, AimView, Mark } from './view.js';
import { CameraRig, CAMS } from './camera.js';
import { Input } from './input.js';
import { Quality } from './quality.js';
import { openness } from './openness.js';
import { Hud, clock } from './hud.js';
import { Sound } from './sound.js';
import { DT, IN, clamp, hyp, wrap, store } from './util.js';

const Q = new URLSearchParams(location.search), $ = id => document.getElementById(id), never = () => new Promise(() => { });
const help = { picture: '../shared/hub/play.jpg', links: [['Robot', '../index.html'], ['Film', '../watch/index.html']] }; if (!need3D($('loading'), help)) await never();
const hud = new Hud(), sound = new Sound(), saved = (() => { try { return JSON.parse(store.get('play.opt')) ?? {}; } catch { return {}; } })(); delete saved.mouse; if (!['auto', 'best', 'fast'].includes(saved.quality)) delete saved.quality; saved.robots = { opponent: 'opponents', partner: 'teammates', both: 'full' }[saved.robots] ?? saved.robots; if (!['none', 'teammates', 'opponents', 'full'].includes(saved.robots)) delete saved.robots; if (!['relaxed', 'normal', 'strong'].includes(saved.skill)) delete saved.skill;
const opt = { drive: 'easy', auto: 'routine', robots: 'none', skill: 'normal', alliance: 'red', quality: 'auto', mouseTurn: false, ...saved }, base = Q.get('base') ?? '../build'; hud.screen('loading');

// ---------------------------------------------------------------- load
const camera = new THREE.PerspectiveCamera(52, 1, .05, 60); let renderer, robot, far, solid, sim, arena;
try {
  await RAPIER.init(); renderer = setupRenderer({ canvas: $('view'), exposure: 1.05, pixelRatio: 1, preserveDrawingBuffer: Q.has('keep') }); if (!need3DCard($('loading'), gpuInfo(renderer.getContext()), help)) { renderer.forceContextLoss(); await never(); }
  const part = [[0, 0], [0, 0]], bar = i => (n, all) => { part[i] = [n, all]; const [a, b] = part, v = a[1] ? (a[0] + b[0]) / (a[1] + b[1]) : 0; $('loadBar').style.setProperty('--v', v); $('loadText').textContent = a[1] ? `${Math.round(v * 100)}%` : 'Loading'; };
  const [near, away] = await Promise.all(['game', 'far'].map((level, i) => loadRobot({ level, lite: true, base, onProgress: bar(i) }))), man = near.man; robot = new RobotModel(near); far = new RobotModel(away, { number: false }); solid = { solid: far.solid };      // far: the other robots, solid: what throws the shadow of yours
  sim = new Sim(RAPIER, man, { seed: +(Q.get('seed') ?? Date.now() % 1e6) }); arena = new Arena(renderer, sim); await arena.load(base); $('loadText').textContent = 'Preparing';
} catch (e) { console.error(e); $('loadBar').classList.add('off'); $('loadText').textContent = `The game could not load (${e.message}). Reload the page to try again.`; await never(); }

const rig = new CameraRig(camera), aimView = new AimView(arena, sim), mark = new Mark(arena), assist = new Assist(), views = [], ui = { frame: 'field', assist: true, target: 'auto', intake: 'auto', manual: null, hooks: false, climb: false, script: null, still: 0 };
let paused = false, last = 0, acc = 0, lastV = null, lastCfg = null, fps = 0, busy = 0, hidden = false, dirty = true, frames = 0;
const me = () => sim.bots[0], field = a => a === 'red' ? 0 : Math.PI, playing = () => !paused && sim.phase !== 'menu' && sim.phase !== 'over';                                     // field(): direction away from the own wall

// ---------------------------------------------------------------- picture size and detail
renderer.shadowMap.autoUpdate = false;
const size = ratio => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); dirty = true; }, quality = new Quality(renderer, (l, ratio) => {
  const k = arena.look.key.shadow; if (k.mapSize.x !== l.shadow) { k.mapSize.set(l.shadow, l.shadow); k.map?.dispose(); k.map = null; } arena.crowd(l.crowd); arena.detail(l.fine);
  size(ratio); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}, size), fine = () => arena.prepare(camera); fine.ready = () => !!arena.ready;
addEventListener('resize', () => quality.resized()); addEventListener('keydown', e => { if (e.key === 'Tab') document.body.classList.add('tab'); }); $('view').addEventListener('webglcontextlost', () => pause(true)); $('view').addEventListener('webglcontextrestored', () => location.reload());      // the graphics card was reset or switched

// ---------------------------------------------------------------- keys and buttons
const SAY = { keyboard: { act: 'Space', climb: 'E' }, gamepad: { act: 'RT', climb: 'Y' }, touch: { act: 'the button', climb: 'Climb', touch: true } };
const input = new Input($('view'), press, { stick: $('stick'), knob: $('knob'), act: $('tAct'), climb: $('tClimb') });
function press(code, e) {
  if (code === 'device') return mode(); if (code === 'unlock') { press.lost = performance.now(); return pause(true); } if (code === 'wheel') return rig.wheel(e); sound.start(); const run = playing(), easy = input.easy, b = me();
  if (code === 'KeyM') { sound.mute(!sound.muted); hud.toast(sound.muted ? 'Sound off' : 'Sound on'); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; }
  if (code === 'KeyP' || code === 'Escape') { if (run) pause(true); else if (paused && sim.phase !== 'menu' && !(code === 'Escape' && performance.now() - (press.lost ?? -1e9) < 500)) pause(false); } if (!run) return;
  if (/^Digit[1-5]$/.test(code)) { const m = CAMS[+code[5] - 1][0]; if (m === 'chase' && rig.mode === m) rig.recenter(input.mouseTurn ? field(b.alliance) : b.yaw); else camSet(m); } else if (code === 'back') rig.recenter(b.yaw); else if (code === 'cam') camSet(CAMS[(CAMS.findIndex(c => c[0] === rig.mode) + 1) % 5][0]); else if (code === 'KeyH') $('hint').classList.toggle('off'); else if (code === 'Backspace') b.upright();
  if (easy) {
    if (code === 'KeyE' || code === 'climb') { if (sim.phase === 'teleop' && sim.clock > 45 && !b.hooks.out && !assist.climbing && !armed()) hud.toast(`Climbing ends your scoring. Press ${SAY[input.device].climb} again to climb now`); else ui.climb = true; }
  } else if (code === 'KeyV') { ui.frame = ui.frame === 'field' ? 'robot' : 'field'; hud.toast(ui.frame === 'field' ? 'Camera relative' : 'Robot relative'); if (ui.frame === 'robot') rig.recenter(b.yaw); }
  else if (code === 'KeyG') { ui.assist = !ui.assist; ui.manual = null; hud.toast(ui.assist ? 'Auto-aim on' : 'Auto-aim off: you turn the robot'); }
  else if (code === 'KeyT') { ui.target = { auto: 'silo', silo: 'door', door: 'auto' }[ui.target]; hud.toast({ auto: 'Target: automatic', silo: 'Target: Silo', door: 'Target: Barn Door' }[ui.target]); }
  else if (code === 'KeyF') { ui.intake = ui.intake === 'auto' ? 'off' : 'auto'; hud.toast(ui.intake === 'auto' ? 'Intake on' : 'Intake off'); }
  else if (code === 'KeyC') { if (b.hooks.out && sim.mode === 'practice') { b.latch(); hud.toast('Hooks latched again'); } else if (sim.phase === 'teleop' && sim.clock > 30 && !b.hooks.out && !armed()) hud.toast('Hooks cannot be stowed again in a match. Press again to release'); else ui.hooks = true; }
}
/** Second press within 3 seconds? */
function armed() { const t = performance.now(), ok = t - (ui.armed || -1e9) < 3000; ui.armed = ok ? 0 : t; return ok; }
/** Driving mode and device decide which keys work and which are shown. Touch is always Easy. */
function mode() {
  const touch = input.device === 'touch', easy = opt.drive === 'easy' || touch; if (input.easy !== easy) assist.reset(); input.easy = easy; input.mouseTurn = !easy && opt.mouseTurn; document.body.classList.toggle('easy', easy); document.body.classList.toggle('touch', touch); hud.keys(easy ? 'easy' : 'full', input.mouseTurn); show();
}
function camSet(m) { rig.set(m); hud.toast(CAMS.find(c => c[0] === m)[1]); }
function pause(on) { if (sim.phase === 'menu' || sim.phase === 'over' || paused === on) return; paused = on; hud.screen(on ? 'pause' : null); if (on) sound.rest(); else { $('view').focus(); quality.settle(500); } input.play(!on); last = 0; dirty = true; }
document.addEventListener('visibilitychange', () => { hidden = document.hidden; if (hidden) { if (!ui.script) pause(true); sound.rest(); } else quality.settle(); last = 0; dirty = true; });

// ---------------------------------------------------------------- start a game
function start(kind, extra = {}) {
  const a = opt.alliance, f = a === 'red' ? 'blue' : 'red', mates = opt.robots === 'teammates' || opt.robots === 'full', foes = opt.robots === 'opponents' || opt.robots === 'full', robots = [{ alliance: a, human: true, number: 'OPUS' }];
  if (mates) for (const i of [1, 2]) robots.push({ alliance: a, number: ['HAIKU', 'SONNET'][i - 1], pilot: new Driver({ slot: i }) }); if (foes) for (const i of [0, 1, 2]) robots.push({ alliance: f, number: ['FABLE', 'VERSE', 'PROSE'][i], pilot: new Driver({ slot: i, guard: i === 2, skill: opt.skill }) });
  quality.between(); lastCfg = [kind, extra]; Object.assign(ui, { hooks: false, climb: false, manual: null, target: 'auto', intake: 'auto', script: null, armed: 0, still: 0, autoPilot: kind === 'match' && opt.auto === 'routine' ? robots.length > 1 ? new Driver({ slot: 0 }) : new Pilot('auto') : null }); mode(); assist.reset();
  sim.start({ mode: kind, robots, preload: 1, floor: kind === 'practice' ? 14 : 0, ...extra }); const fresh = cast();
  paused = false; last = 0; acc = 0; lastV = null; if (rig.mode === 'free') rig.mode = 'chase'; rig.home(field(a)); rig.ahead = 1; ui.yaw = me().yaw; hud.clear(); arena.signs(sim.active); hud.screen(null); $('view').focus(); for (const p of sim.active) p.in = idle(); quality.apply(); if (fresh) quality.time(2); quality.settle(900); input.play(true);      // fresh: robots seen for the first time go to the graphics card now, not during the countdown
  const k = SAY[input.device], end = kind === 'match' ? ', last 20 s' : '', up = !input.easy ? `Barn: climb${end}` : `Barn: ${k.touch ? 'Climb button' : k.climb}${end}`; hud.goal(`Silos: ${a} rings  ·  ${up}`, kind === 'match' ? 9000 : 7000);
}
/** One view for each robot in the game. With the top look every robot is as detailed as yours, otherwise the others are simpler. Decided here, never during a game. */
const casts = { near: [], far: [] };
function cast() {
  let fresh = false;   const kind = quality.look.all ? 'near' : 'far', model = kind === 'near' ? robot : far; for (const v of [...casts.near, ...casts.far]) v?.show(false); views.length = 1; views[0].show(true);
  for (let i = 1; i < sim.active.length; i++) { const v = casts[kind][i] ??= (fresh = true, new RobotView(arena, sim.bots[i], model, { robot: model.another(), shadow: far, number: String(sim.bots[i].number) })); v.show(true, sim.bots[i].number); views.push(v); }
  return fresh;
}
function finish() { hud.summary(sim, me()); hud.screen('over'); sound.rest(); input.play(false); }
function menu() { quality.between(); attract(); hud.screen('menu'); sound.rest(); input.play(false); mode(); }
/** Behind the menu a robot plays by itself. */
function attract() { sim.start({ mode: 'practice', robots: [{ alliance: 'red', number: 'OPUS', pilot: new Pilot('cycle', { speed: .75 }) }], preload: 2, floor: 14 }); arena.signs(sim.active); sim.phase = 'menu'; if (!views.length) views.push(new RobotView(arena, sim.bots[0], robot, { shadow: solid })); cast(); paused = false; rig.first = true; quality.apply(); }

// ---------------------------------------------------------------- driver -> robot
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.1), hitP = new THREE.Vector3(), ndc = new THREE.Vector2();
function drive(dt) {
  const b = me(), d = input.read(dt), home = field(b.alliance); ui.say = ''; rig.turn(d.lookX, d.lookY); if (sim.phase === 'menu') return;
  if (sim.phase === 'auto' && ui.autoPilot) { sim.pilots.set(b, ui.autoPilot); ui.say = 'Autonomous: the robot drives itself'; if (input.easy) rig.ease(home, dt); return; } if (ui.pilot) { sim.pilots.set(b, ui.pilot); return; } sim.pilots.delete(b);
  if (ui.script) { b.in = { ...idle(), ...ui.script }; return; }
  b.plan.own = input.easy; if (!input.easy) b.plan.lane = null; const robot = !input.easy && (rig.mode === 'front' || ui.frame === 'robot'), a = robot ? 0 : rig.forward(b.yaw, home), vx = Math.cos(a) * d.fwd - Math.sin(a) * d.left, vy = Math.sin(a) * d.fwd + Math.cos(a) * d.left;
  if (input.easy) { assist.step(b, dt, sim, { x: vx, y: vy, act: d.shoot, climb: ui.climb, look: rig.sight }); ui.climb = false; follow(b, dt, vx, vy); if (sim.phase === 'practice' || sim.phase === 'teleop' || sim.phase === 'auto') ui.say = assist.prompt(b, sim, SAY[input.device]); return; }
  if (ui.frame === 'robot' && rig.mode === 'chase') rig.yaw = wrap(rig.yaw + wrap(b.yaw - ui.yaw)); ui.yaw = b.yaw; let heading = null;                                      // robot relative: the camera rides along
  if (input.mouse.aim && input.mouseTurn && !robot && rig.mode !== 'free' && !input.mouse.look && Math.abs(d.turn) < .02) { ndc.set(input.mouse.x / innerWidth * 2 - 1, 1 - input.mouse.y / innerHeight * 2); ray.setFromCamera(ndc, camera); if (ray.ray.intersectPlane(plane, hitP)) { const dx = hitP.x - b.p.x, dy = -hitP.z - b.p.y; if (hyp(dx, dy) > .35) heading = Math.atan2(dy, dx); } }
  if (d.hood || d.rpm) { ui.manual ??= { hood: b.hoodSet, rpm: b.aim ? b.aim.rpm : 2500 }; ui.manual.hood = clamp(ui.manual.hood + d.hood * 28 * dt, 12, 68); ui.manual.rpm = clamp(ui.manual.rpm + d.rpm * 1100 * dt, 800, 4500); }
  b.in = { ...idle(), vx, vy, raw: true, om: d.turn, heading, frame: robot ? 'robot' : 'field', slow: d.slow, shoot: d.shoot, intake: d.intakeOff ? 'off' : ui.intake, eject: d.reverse, hooks: ui.hooks, xlock: d.lock, target: ui.target, look: input.mouseTurn ? null : rig.sight, assist: ui.assist, manual: ui.manual && { ...ui.manual, spin: true } }; if (b.hooks.out || b.hooks.trip) ui.hooks = false;
}
/** Easy: where the camera swings when the driver leaves it alone. */
function follow(b, dt, vx, vy) {
  const m = hyp(vx, vy), go = Math.atan2(vy, vx), o = b.aim?.o; ui.still = m > .15 ? 0 : ui.still + dt; rig.ahead = assist.climbing ? .3 : 1;
  if (assist.climbing) { const wall = field(b.alliance) + Math.PI, s = b.p.y * Math.cos(wall) > 0 ? 1 : -1; rig.ease(wall + s * .95, dt, 2.6, 3); }                          // from the field side, a quarter around, so the hooks show
  else if (o && (assist.doing === 'shoot' || assist.doing === 'range')) rig.ease(Math.atan2(o.y - b.p.y, o.x - b.p.x), dt, 1.3, 1.6);
  else if (assist.doing === 'fetch') rig.ease(b.yaw, dt, .9, 1.1);
  else if (m > .15) { if (Math.abs(wrap(go - rig.yaw)) < 2) rig.ease(go, dt, 1.1, 1.2); else rig.w = 0; }                                          // driving toward the camera: leave it, or the robot would turn in circles
  else if (ui.still > .9) rig.ease(b.yaw, dt, 1.3, 1.6);
}

// ---------------------------------------------------------------- events -> toasts and sound
sim.on((t, d) => {
  if (sim.phase === 'menu' || ui.quiet) return; const b = me(), mine = d?.bot === b || d === b;
  if (t === 'shot' && mine) { sound.play('shot'); input.rumble(.25, .4, 60); } else if (t === 'intake' && mine) sound.play('intake'); else if (t === 'hit' && mine) { if (d.o.kind === 'silo') sound.play('hit'); } else if (t === 'miss' && mine && d === b) { } else if (t === 'release') sound.play('release'); else if (t === 'hooks' && mine) sound.play('hooks'); else if (t === 'caught' && mine) { sound.play('caught'); input.rumble(.7, .3, 160); }
  else if (t === 'score' && d.alliance === b.alliance) { const who = d.at?.number && d.at !== b ? d.at.number + ' ' : '', cap = t => who ? who + t : t[0].toUpperCase() + t.slice(1), n = { siloTele: 'Silo released', siloAuto: 'Silo released in auto', door: d.pts < 0 ? 'Seed returned to play' : 'Barn Door', leave: cap('left the starting area'), barn: cap(d.pts > 2 ? 'on the Barn' : 'touching the Barn') }[d.key]; hud.toast(`${d.pts > 0 ? '+' : ''}${d.pts}  ${n}`, b.alliance); if (d.key === 'door' && d.pts > 0) sound.play('point'); if (d.key === 'barn') sound.play('release'); }
  else if (t === 'second') { if (sim.phase === 'countdown') { $('count').textContent = d > 0 ? d : ''; if (d > 0) sound.play('tick'); } if (sim.phase === 'teleop' && d === 20) { sound.play('warn'); hud.toast(input.easy ? '20 seconds left: time to climb' : '20 seconds: head for the Barn'); } if (sim.phase === 'teleop' && d <= 5 && d > 0) sound.play('tick'); }
  else if (t === 'phase') { $('count').textContent = d === 'countdown' ? '3' : ''; if (d === 'auto' || d === 'teleop') sound.play('go'); if (d === 'gap' || d === 'settle') sound.play('end'); if (d === 'over') setTimeout(() => { if (sim.phase === 'over') { finish(); } }, ui.script || ui.pilot ? 0 : 1100); }
  else if (t === 'upright' && mine) hud.toast('Robot tipped over and was set upright'); else if (t === 'respawn' && mine) hud.toast('Robot put back on the field');
});
function bumps() { const b = me(); if (lastV) { const j = hyp(b.v.x - lastV.x, b.v.y - lastV.y); if (j > .75 && sim.time - (bumps.t ?? -1) > .18) { bumps.t = sim.time; sound.play('bump', clamp(j / 3, .25, 1)); input.rumble(clamp(j / 3, .2, 1), .3, 110); rig.shake = Math.min(1.5, j * .5); } } lastV = b.v; }

// ---------------------------------------------------------------- loop
function tick(n) { for (let i = 0; i < n; i++) { sim.step(); if (sim.phase !== 'menu') bumps(); } }
const quat = new THREE.Quaternion(); let calls = 0, hudAt = 0, framed = '';
/** In the menu the robot stands next to the choices, not behind them. */
function frameMenu(on) {
  const w = innerWidth, h = innerHeight, k = on ? `${w}x${h}` : ''; if (k === framed) return; framed = k; if (!on) camera.clearViewOffset(); else if (w > 900 || w > h) camera.setViewOffset(w, h, -w * (w > 900 ? .19 : .2), 0, w, h); else camera.setViewOffset(w, h, 0, h * .2, w, h);
}
function draw(alpha, dt) {
  quality.flush(); const b = me(); if (!b || !views.length) return; for (let i = 0; i < sim.active.length; i++) views[i].update(alpha, dt, !paused, i && !quality.look.all ? camera.position : null, frames); const h = views[0].holder, inMenu = sim.phase === 'menu', cam = rig.mode; quat.copy(h.quaternion); if (inMenu) { rig.mode = 'free'; rig.free.yaw += dt * .07; rig.free.pitch = .42; rig.free.d = 3.6; }
  frameMenu(inMenu); rig.update(dt, h.position, quat, b.alliance); if (inMenu) rig.mode = cam; const p = h.position; mark.update(p, !inMenu && sim.active.length > 1 && b.climb === 'none' && b.up?.z > .97); arena.light(p.x, p.y, quality.look.field || rig.mode === 'top' || rig.mode === 'station'); arena.target = inMenu ? null : b.aim?.o; const st = aimView.update(b, !inMenu && sim.phase !== 'over'); arena.update(alpha, dt, camera, p);
  const m = sim.mode === 'match'; arena.board(m ? clock(sim.phase === 'teleop' || sim.phase === 'auto' || sim.phase === 'countdown' ? sim.clock : 0) : inMenu ? '' : clock(sim.time), inMenu ? '' : { auto: 'Autonomous', teleop: 'Teleop', practice: 'Practice', countdown: 'Get ready' }[sim.phase] ?? 'Scoring', sim.total('red'), sim.total('blue'), !sim.active.some(r => r.alliance === 'blue'));
  const now = performance.now(); if (!inMenu && (now - hudAt > 45 || dirty || ui.manualLoop)) { hudAt = now;                                       // 20 times a second is enough for numbers, and page layout is not free
    hud.update(sim, b, { state: st, assist: ui.assist, frame: rig.mode === 'front' ? 'robot' : ui.frame, cam: rig.mode, easy: input.easy }); hud.prompt(input.easy ? ui.say ?? '' : '', SAY[input.device]); if (input.device === 'touch') hud.touch(b.held.length ? 'Shoot' : 'Get Seed', assist.phase === 'hang' ? sim.mode === 'practice' ? 'Down' : 'Up' : assist.climbing ? 'Stop' : 'Climb'); }
  renderer.shadowMap.needsUpdate = quality.shadows() || dirty; dirty = false; quality.timer.begin(); renderer.render(arena.scene, camera); quality.timer.end(); calls = renderer.info.render.calls; frames++;
}
/** The menu film stops after a while without a hand on the mouse, and the result page right after the robot has come to rest: a laptop on a table should stay cool. */
let touched = performance.now(), screen = ''; for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, () => { touched = performance.now(); }, { passive: true, capture: true });
const asleep = t => { const s = document.body.dataset.screen; if (s !== screen) { screen = s; touched = Math.max(touched, t); } return s !== 'play' && t - touched > (s === 'over' ? 4000 : 40000); };
function frame(t) {
  requestAnimationFrame(frame); if (hidden || ui.manualLoop) { last = 0; return; } const live = document.body.dataset.screen === 'play';
  if (!live) input.menu(() => { sound.start(); $(document.body.dataset.screen).querySelector('[data-first]')?.click(); });
  if ((paused || asleep(t)) && !dirty) { last = 0; return; } const rate = live ? 60 : 24; if (!quality.due(t, rate)) return;                                                          // nothing moves while paused, and the menu needs no 60 fps
  const raw = last ? (t - last) / 1000 : 1 / 60, dt = Math.min(raw, .1), c0 = performance.now(); last = t; if (raw < .5) fps += (1 / Math.max(raw, .001) - fps) * .04;
  if (!paused) { drive(dt); acc += dt; const n = Math.min(12, Math.floor(acc / DT)); let k = 0; while (k < n) { tick(1); k++; if (performance.now() - c0 > 14) break; } acc = Math.min(acc - k * DT, 6 * DT); if (playing()) sound.update(me()); }      // a short hiccup is caught up; a processor that cannot keep up gets a slightly slower game, not a slideshow
  draw(clamp(acc / DT, 0, 1), paused ? 0 : dt); const js = performance.now() - c0; busy += (js - busy) * .05; if (!paused) quality.tell(raw * 1000, js, rate);
  if ($('fps').dataset.on) $('fps').textContent = `${fps.toFixed(0)} fps  ${busy.toFixed(1)} ms  ${calls} calls  ${(renderer.info.render.triangles / 1e6).toFixed(2)}M tris  x${renderer.getPixelRatio().toFixed(2)}  ${quality.look.name}${quality.k < 1 ? ` ${Math.round(quality.k * 100)}%` : ''}${quality.timer.ms === null ? '' : `  card ${quality.timer.ms.toFixed(1)} ms`}`;
}

// ---------------------------------------------------------------- menu
/** Mark the chosen options. */
function show() { for (const s of document.querySelectorAll('[data-opt]')) for (const b of s.querySelectorAll('button')) b.setAttribute('aria-pressed', String(String(opt[s.dataset.opt]) === b.value)); document.body.classList.toggle('vs', opt.robots === 'opponents' || opt.robots === 'full'); }
for (const s of document.querySelectorAll('[data-opt]')) { const k = s.dataset.opt; for (const b of s.querySelectorAll('button')) b.onclick = () => { opt[k] = b.value === 'true' ? true : b.value === 'false' ? false : b.value; store.set('play.opt', JSON.stringify(opt)); mode(); if (k === 'quality') { quality.set(opt.quality); if (quality.look.fine) fine().then(() => { if (!playing()) quality.apply(); }); } sound.start(); sound.play('ui'); }; }
const on = (id, f) => { $(id).onclick = () => { sound.start(); f(); }; }; on('goMatch', () => start('match')); on('goPractice', () => start('practice')); on('resume', () => pause(false)); on('restart', () => start(...lastCfg)); on('toMenu', menu); on('again', () => start(...lastCfg)); on('toMenu2', menu); on('tPause', () => pause(true)); on('endPractice', () => { sim.phase = 'over'; paused = false; finish(); });
on('mute', () => { sound.mute(!sound.muted); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; }); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; if (Q.has('fps')) $('fps').dataset.on = 1; addEventListener('keydown', e => { if (e.code === 'F2') { const f = $('fps'); if (f.dataset.on) { delete f.dataset.on; f.textContent = ''; } else f.dataset.on = 1; } });
const pads = () => { const p = [...(navigator.getGamepads?.() ?? [])].find(Boolean); $('padName').textContent = p ? p.id.replace(/\s*\(.*$/, '') : 'Gamepad'; }; addEventListener('gamepadconnected', pads); addEventListener('gamepaddisconnected', pads); pads();

if (matchMedia('(hover: none) and (pointer: coarse)').matches) input.device = 'touch'; quality.set(opt.quality); menu(); hud.screen('loading'); views[0].pose(); far.open = solid.open = views[0].batch.u.uOpen.value = openness(renderer, views[0].caster); const plate = far.number('HAIKU'); arena.scene.add(plate); await renderer.compileAsync(arena.scene, camera).catch(() => { }); plate.removeFromParent(); await quality.probe(() => draw(1, 0), fine); hud.screen('menu'); requestAnimationFrame(frame);
// ---------------------------------------------------------------- hooks for tests and for the film
window.game = { get models() { return { robot, far }; },
  sim, rig, renderer, arena, views, ui, opt, controls: input, assist, quality, Pilot, Driver, start, menu, pause, mode, camera: camSet, base, get bot() { return me(); }, get fps() { return fps; }, get paused() { return paused; }, get frames() { return frames; },
  /** Scripted driver: the same fields as bot.js idle(). null gives control back. */ input(o) { ui.script = o; }, pilot(p) { ui.pilot = p; if (!p) sim.pilots.delete(me()); },
  /** Stop the clock-driven loop and advance by hand: step(120) is one second. */ manual(on = true) { ui.manualLoop = on; last = 0; }, step(n = 1, picture = true) { for (let i = 0; i < n; i++) { drive(DT); tick(1); } if (picture) draw(1, Math.min(.1, n * DT)); return this.state(); }, draw: (dt = 1 / 60) => draw(1, dt),
  state() { const b = me(); return { phase: sim.phase, mode: sim.mode, clock: +sim.clock.toFixed(2), score: sim.total(b.alliance), parts: { ...sim.score[b.alliance] }, held: b.held.length, x: b.p.x / IN, y: b.p.y / IN, z: b.p.z / IN, yaw: b.yaw * 180 / Math.PI, v: hyp(b.v.x, b.v.y) / IN / 12, hood: b.hood, rpm: b.drum * 9.5493, ready: b.ready, why: b.why, climb: b.climb, hooks: { ...b.hooks }, stats: { ...b.stats }, seeds: sim.seeds.reduce((a, s) => (a[s.state] = (a[s.state] || 0) + 1, a), {}), openings: sim.field.openings.map(o => ({ alliance: o.alliance, name: o.name, count: o.count, need: o.need, releases: o.releases })), screen: document.body.dataset.screen }; }
};
document.body.dataset.ready = '1';
