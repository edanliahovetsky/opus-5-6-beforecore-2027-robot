// Keyboard, mouse, gamepad and touch become one driver record per frame. The device used last wins.
import { clamp } from './util.js';
const DRIVE = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [1, 1], KeyD: [1, -1] }, MOUSE = [.0028, .0022], STICK = [2.9, 1.7], THUMB = .0062;                // radians per pixel, radians per second, radians per pixel
/** Key lists for the menu and the HUD, by driving mode. */
export const KEYS = {
  easy: [['W A S D', 'Drive'], ['Mouse', 'Look'], ['Space / click', 'Hold: shoot / get Seed'], ['E', 'Climb'], ['Wheel', 'Zoom'], ['Esc', 'Pause']],
  full: [['W A S D', 'Drive'], ['Mouse', 'Look'], ['Q / E', 'Turn'], ['Space / click', 'Hold: aim and shoot'], ['Shift', 'Slow'], ['C', 'Release hooks'], ['T', 'Target'], ['F', 'Intake auto / off'], ['R', 'Reverse rollers'], ['X', 'Lock wheels'], ['V', 'Camera / robot frame'],
    ['G', 'Auto-aim on / off'], ['Arrows', 'Hood and drum speed'], ['1 - 5', 'Cameras'], ['Wheel', 'Zoom'], ['Backspace', 'Upright'], ['M, H', 'Mute, key list'], ['P / Esc', 'Pause']] };
export const PADS = {
  easy: [['Left stick', 'Drive'], ['Right stick', 'Look'], ['Right trigger', 'Hold: shoot / get Seed'], ['Y', 'Climb'], ['Menu', 'Pause']],
  full: [['Left stick', 'Drive'], ['Right stick', 'Turn, camera height'], ['R3', 'Camera behind'], ['Right trigger', 'Hold: aim and shoot'], ['Left bumper', 'Slow'], ['Right bumper', 'Target'], ['A', 'Auto-aim on / off'], ['B', 'Reverse rollers'], ['X', 'Lock wheels'], ['Y', 'Release hooks'], ['D-pad', 'Hood and drum speed'], ['Left trigger', 'Intake off while held'], ['View / Menu', 'Camera / pause']] };
export const TOUCH = [['Left thumb', 'Drive'], ['Right thumb', 'Look'], ['Big button', 'Hold: shoot / get Seed'], ['Climb', 'Climb']];
const pads = () => [...(navigator.getGamepads?.() ?? [])].filter(g => g?.connected);

export class Input {
  /** on(code, event) hears single presses. ui: the touch elements { stick, knob, act, climb }. */
  constructor(el, on, ui) {
    this.el = el; this.on = on; this.keys = new Set(); this.sx = 0; this.sy = 0; this.so = 0; this.pad = null; this.prev = []; this.device = 'keyboard'; this.easy = true; this.mouseTurn = false; this.playing = false; this.locked = false; this.lx = 0; this.ly = 0;
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, look: false, aim: false, acc: 0 }; this.touch = { drive: null, look: null, act: false }; const m = this.mouse;
    addEventListener('keydown', e => { if (e.target.closest?.('input,select')) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && !e.target.closest?.('button,a')) e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); this.use('keyboard'); if (e.code === 'KeyQ' || e.code === 'KeyE') m.aim = false; on(e.code, e); } });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.clear());
    addEventListener('pointerdown', e => this.use(e.pointerType === 'touch' ? 'touch' : 'keyboard'), true);
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return this.thumb(e); if (e.button === 0) m.down = true; if (e.button === 2) { m.look = true; if (!this.locked) el.setPointerCapture(e.pointerId); } if (this.playing && !this.locked) this.capture(); });
    addEventListener('pointerup', e => { if (e.pointerType === 'touch') return; if (e.button === 0) m.down = false; if (e.button === 2) m.look = false; });
    addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return; const dx = clamp(e.movementX, -600, 600), dy = clamp(e.movementY, -600, 600); m.x = e.clientX; m.y = e.clientY; if (!this.playing) return; if (this.device === 'touch' && !dx && !dy) return;
      if (this.mouseTurn && !m.look) { m.acc += Math.abs(dx) + Math.abs(dy); if (m.acc > 60) m.aim = true; } else { this.lx += dx * MOUSE[0]; this.ly += dy * MOUSE[1]; }
    });
    el.addEventListener('wheel', e => { e.preventDefault(); on('wheel', e.deltaMode ? e.deltaY * 33 : e.deltaY); }, { passive: false }); el.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === el; if (was && !this.locked && this.playing && !this.mouseTurn) on('unlock'); }); document.addEventListener('pointerlockerror', () => { });
    this.thumbs(ui);
  }
  use(d) { if (this.device === d) return; this.device = d; this.on('device', d); }
  clear() { this.keys.clear(); this.mouse.down = this.mouse.look = false; this.lx = this.ly = 0; const t = this.touch; t.drive = t.look = null; t.act = false; this.draw?.(); }
  /** During play the mouse belongs to the game. If the browser refuses (right after Esc it does for a second) looking around still works with the free pointer. */
  play(on) {
    this.playing = on; this.mouse.aim = false; this.lx = this.ly = 0; if (!on) this.clear(); if (on && !this.mouseTurn) this.capture(); else if (document.pointerLockElement) document.exitPointerLock();
  }
  async capture(again = true) {
    if (this.mouseTurn || this.device !== 'keyboard' || !this.el.requestPointerLock || document.pointerLockElement === this.el) return;
    try { await this.el.requestPointerLock(); if (!this.playing) document.exitPointerLock(); } catch { if (again) setTimeout(() => this.playing && !this.locked && this.capture(false), 1400); }
  }

  // ---------------------------------------------------------------- touch: left half drives, right half looks, two buttons
  thumbs({ stick, knob, act, climb }) {
    const T = this.touch, R = 52, end = e => { if (T.drive?.id === e.pointerId) T.drive = null; if (T.look?.id === e.pointerId) T.look = null; this.draw(); };
    this.draw = () => { const d = T.drive; stick.classList.toggle('on', !!d); if (d) { const l = Math.hypot(d.dx, d.dy), k = l > R ? R / l : 1; stick.style.left = d.x + 'px'; stick.style.top = d.y + 'px'; knob.style.transform = `translate(${d.dx * k}px, ${d.dy * k}px)`; } else { stick.style.left = stick.style.top = knob.style.transform = ''; } };
    this.thumb = e => { e.preventDefault(); if (e.clientX < innerWidth * .45) { if (!T.drive) T.drive = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; } else if (!T.look) T.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { this.el.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ } this.draw(); };
    this.el.addEventListener('pointermove', e => {
      if (e.pointerType !== 'touch') return; const d = T.drive, l = T.look; if (d?.id === e.pointerId) { d.dx = e.clientX - d.x; d.dy = e.clientY - d.y; const n = Math.hypot(d.dx, d.dy); if (n > R * 1.5) { const k = 1 - R * 1.5 / n; d.x += d.dx * k; d.y += d.dy * k; d.dx = e.clientX - d.x; d.dy = e.clientY - d.y; } this.draw(); }      // the ring follows a thumb that slides away
      if (l?.id === e.pointerId) { this.lx += (e.clientX - l.x) * THUMB; this.ly += (e.clientY - l.y) * THUMB * .7; l.x = e.clientX; l.y = e.clientY; }
    });
    for (const n of ['pointerup', 'pointercancel']) this.el.addEventListener(n, e => { if (e.pointerType === 'touch') end(e); });
    const hold = on => e => { e.preventDefault(); T.act = on; act.classList.toggle('on', on); }; act.addEventListener('pointerdown', e => { hold(true)(e); act.setPointerCapture(e.pointerId); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) act.addEventListener(n, hold(false));
    climb.addEventListener('pointerdown', e => { e.preventDefault(); this.on('climb'); }); for (const b of [act, climb]) b.addEventListener('contextmenu', e => e.preventDefault());
  }

  /** Returns { fwd, left, turn, slow, shoot, reverse, lock, intakeOff, hood, rpm, lookX, lookY }: sticks in -1..1, look in radians since the last call. */
  read(dt) {
    const k = this.keys, ax = [0, 0]; for (const c in DRIVE) if (k.has(c)) ax[DRIVE[c][0]] += DRIVE[c][1]; const t = this.easy ? 0 : (k.has('KeyQ') ? 1 : 0) - (k.has('KeyE') ? 1 : 0), slew = (v, g) => { const r = (Math.abs(g) < Math.abs(v) || g * v < 0 ? 11 : 7.5) * dt; return v < g ? Math.min(g, v + r) : Math.max(g, v - r); };
    this.sx = slew(this.sx, ax[0]); this.sy = slew(this.sy, ax[1]); this.so = slew(this.so, t); this.mouse.acc *= Math.exp(-dt * 4); const n = Math.max(1, Math.hypot(this.sx, this.sy)), full = !this.easy, T = this.touch;
    const o = { fwd: this.sx / n, left: this.sy / n, turn: this.so * .5, slow: full && (k.has('ShiftLeft') || k.has('ShiftRight')), shoot: k.has('Space') || this.mouse.down || T.act, reverse: full && k.has('KeyR'), lock: full && k.has('KeyX'), intakeOff: false, hood: full ? (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0) : 0, rpm: full ? (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0) : 0, lookX: this.lx, lookY: this.ly }; this.lx = this.ly = 0;
    if (T.drive) { const l = Math.hypot(T.drive.dx, T.drive.dy), s = l < 7 ? 0 : Math.min(1, (l - 7) / 45) / l; o.fwd = -T.drive.dy * s; o.left = -T.drive.dx * s; }
    const all = pads(), p = all.find(g => g.mapping === 'standard') ?? all[0]; this.pad = p ?? null;
    if (p) {
      const dz = (x, y) => { const r = Math.hypot(x, y); if (r < .1) return [0, 0]; const n = Math.min(1, (r - .1) / .87), s = (n * n * .65 + n * .35) / r; return [x * s, y * s]; }, b = i => p.buttons[i]?.value ?? 0, [lx, ly] = dz(p.axes[0] ?? 0, p.axes[1] ?? 0), [rx, ry] = dz(p.axes[2] ?? 0, p.axes[3] ?? 0);
      if (lx || ly || rx || ry || p.buttons.some(q => q.pressed)) { this.use('gamepad'); this.mouse.aim = false; }
      if (this.device === 'gamepad') { if (lx || ly) { o.fwd = -ly; o.left = -lx; } o.shoot ||= b(7) > .4; o.lookY += ry * STICK[1] * dt; if (this.easy) o.lookX += rx * STICK[0] * dt; else { if (rx) o.turn = -rx * .78; o.intakeOff = b(6) > .4; o.slow ||= b(4) > .5; o.reverse ||= b(1) > .5; o.lock ||= b(2) > .5; o.hood ||= b(12) - b(13); o.rpm ||= b(15) - b(14); } }
      const edge = this.easy ? { 3: 'climb', 8: 'cam', 9: 'KeyP', 11: 'back' } : { 0: 'KeyG', 3: 'KeyC', 5: 'KeyT', 8: 'cam', 9: 'KeyP', 10: 'KeyV', 11: 'back' }; for (const i in edge) { const d = b(+i) > .5; if (d && !this.prev[i]) this.on(edge[i]); this.prev[i] = d; }
    }
    return o;
  }
  /** Buttons while a menu is open: A or Menu presses the main button. */
  menu(click) { const p = pads()[0]; if (!p) return; for (const i of [0, 9]) { const d = p.buttons[i]?.value > .5; if (d && !this.prev['m' + i] && !this.prev[i]) { this.use('gamepad'); click(); } this.prev['m' + i] = d; this.prev[i] = d; } }
  rumble(s = .4, w = .2, ms = 90) { this.device === 'gamepad' && this.pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(s, 0, 1), weakMagnitude: clamp(w, 0, 1) }).catch(() => { }); }
}
