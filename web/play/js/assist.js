// Easy driving: turns one direction, one "do it" button and one climb button into robot commands. No three.js in here, so tune.mjs can test it.
import { IN, clamp, wrap, hyp } from './util.js';
import { idle } from './bot.js';
import { Pilot } from './pilot.js';
import { NEXT } from './crew.js';

export const EASY = { speed: .84, shootSpeed: .48, own: .62, turn: 3,  reach: 1.85, cone: 50 * Math.PI / 180, pull: .55, near: 1.5 };      // own, turn: how fast it drives (share of full speed) and turns (rad/s) by itself, calm enough to follow; reach m, cone rad, pull: most sideways steering as a share of speed
export class Assist {
  constructor(nav = new Pilot('idle', { all: true, speed: EASY.own, smooth: true })) { this.nav = nav; this.reset(); }
  reset() { this.job = null; this.phase = null; this.laneY = 0; this.t = 0; this.seed = null; this.bend = 0; this.dry = 0; this.fired = 0; this.moving = false; this.doing = null; this.goal = null; this.nav.back = 0; this.nav.stuck = 0; this.nav.skip.clear(); this.nav.cur = this.nav.way = null; this.old = null; this.side = null; this.one = 0; this.ax = this.ay = 0; }
  get climbing() { return this.phase !== null; }

  /** c = { x, y: wanted direction on the field, length 0 to 1; act: button held; climb: pressed just now; look: camera direction } */
  step(b, dt, sim, c) {
    const I = b.in = idle(), n = this.nav, m = Math.min(1, hyp(c.x, c.y)), bn = sim.field.barns[b.alliance]; I.raw = true; I.look = c.look; I.target = 'auto'; n.b = b; n.sim = sim; n.t += dt; this.doing = null; this.bend = 0; const P = b.plan; n.o.polite = sim.active.some(o => o.alliance !== b.alliance);                      // nobody may touch the opponents' Barn
    P.own = true; P.seed = P.spot = null; if (!this.phase) P.lane = null;
    if (!b.enabled) { this.phase = null; return; }
    if (c.climb) { this.press(b, sim, bn); this.old = { x: c.x, y: c.y, m, t: 1.6 }; }
    // the stick cancels the climb. A stick that was already held when the button was pressed counts only once it moves or stays there for long
    const o = this.old; if (o && ((o.t -= dt) < 0 || m < .25 || (c.x * o.x + c.y * o.y) < .7 * m * o.m || m > o.m + .3)) this.old = null;
    if (this.phase) { if (m > .35 && !this.old && this.phase !== 'hang' && this.phase !== 'down') this.phase = null; else { P.lane = this.laneY; const held = this.phase !== 'go'; this.climb(I, b, dt, sim, bn); if (!held && this.phase === 'go') { n.climbing = true; n.avoid(I); n.climbing = false; } return; } }
    if (!c.act) { this.job = null; this.dry = 0; } else if (!this.job) this.job = b.held.length ? 'shoot' : 'fetch';
    let ax = 0, ay = 0, head = null;                                                       // what the robot would do by itself
    if (this.job) {
      I.omMax = EASY.turn; const seed = b.held.length < 2 ? this.closest(b, n) : null; this.one = this.job === 'fetch' && b.held.length ? this.one + dt : 0; if (this.job === 'shoot' && !b.held.length) this.job = 'fetch'; else if (this.job === 'fetch' && (b.held.length === 2 || (b.held.length && (this.one > 2 || !seed || hyp(seed.p.x - b.p.x, seed.p.y - b.p.y) > EASY.near)))) this.job = 'shoot';
      if (n.back > 0) { n.back -= dt; ax = n.bx; ay = n.by; }
      else if (this.job === 'shoot') { this.aim(I, b, n, dt, m); ax = I.vx; ay = I.vy; head = I.heading; }
      else if (seed) { const J = idle(); n.fetch(J, seed, dt); ax = J.vx; ay = J.vy; head = J.heading; this.seed = seed; this.doing = 'fetch'; }
      else this.doing = 'none';
      if (sim.active.length > 1) { const J = { vx: ax, vy: ay }; n.avoid(J); ax = J.vx; ay = J.vy; }                 // the robot's own plan keeps clear of the others; the stick may push
    }
    { const f = hyp(ax, ay) < hyp(this.ax, this.ay) ? 4 : 2.4, dx = ax - this.ax, dy = ay - this.ay, d = hyp(dx, dy), k = d > f * dt ? f * dt / d : 1; ax = this.ax += dx * k; ay = this.ay += dy * k; }      // no jerk when it sets off
    // the stick always wins: it fades the robot's own plan out, and the two together are never faster than the stick asks
    const own = this.job ? 1 - clamp(m * 1.6, 0, 1) : 0, top = this.job === 'shoot' && I.shoot ? EASY.shootSpeed : EASY.speed; let sx = c.x * top, sy = c.y * top;
    if (m > .12 && this.job !== 'shoot' && b.held.length < 2) [sx, sy] = this.steer(b, sim, sx, sy); else if (!this.job) this.seed = null;
    if (this.seed) P.seed = this.seed; I.vx = ax * own + sx; I.vy = ay * own + sy; { const v = hyp(I.vx, I.vy), most = Math.max(EASY.own * own, m * EASY.speed); if (v > most) { I.vx *= most / v; I.vy *= most / v; } } I.heading = own > .5 ? head : m > .12 ? Math.atan2(sy, sx) : null;
    if (I.heading !== null && this.seed && own <= .5 && this.bend) { const s = this.seed, dx = s.p.x - b.p.x, dy = s.p.y - b.p.y; if (hyp(dx, dy) < 1.1) I.heading = Math.atan2(dy, dx); }      // last bit: point the mouth at it
  }

  closest(b, n) { const p = n.pick(true); if (p) n.cur ??= p; return p; }

  /** Bend the driver's line toward a Seed that is roughly ahead, by at most about 30 degrees. */
  steer(b, sim, vx, vy) {
    const v = hyp(vx, vy) * 4.45, ux = vx * 4.45 / v, uy = vy * 4.45 / v; let best = null, bc = 9;
    for (const s of sim.seeds) {
      if (s.state !== 'field' || s.p.z > .2 || s.fresh > 0) continue; const dx = s.p.x + s.v.x * .2 - b.p.x, dy = s.p.y + s.v.y * .2 - b.p.y, ahead = dx * ux + dy * uy, lat = dy * ux - dx * uy, d = hyp(dx, dy), a = Math.atan2(Math.abs(lat), ahead); if (d > EASY.reach || ahead < .2 || a > EASY.cone) continue;
      if (Math.abs(lat) > .16 && Math.abs(lat) > (ahead - .36) * 1.1) continue;                              // too late for this one
      const c = d + a * 1.3 - (s === this.seed ? .35 : 0); if (c < bc) { bc = c; best = { s, ahead, lat, a, d }; }
    }
    this.seed = best?.s ?? null; if (!best) return [vx, vy]; const fade = clamp((EASY.cone - best.a) / .2, 0, 1), slow = best.d < .95 && Math.abs(best.lat) > .1 ? .62 : 1, sp = v * slow, t = Math.max(.1, (best.ahead - .38) / sp), side = clamp(best.lat / t * 1.25, -EASY.pull * sp, EASY.pull * sp) * fade, fwd = Math.sqrt(sp * sp - side * side);
    this.bend = Math.atan2(side, fwd); return [(ux * fwd - uy * side) / 4.45, (uy * fwd + ux * side) / 4.45];
  }

  /** Turn to the target, drive into range if it is too far or too steep, and fire everything. */
  aim(I, b, n, dt, m, sim = n.sim) {
    if (b.stats.shots !== this.fired) { this.fired = b.stats.shots; this.dry = 0; } if ((this.dry += dt) > 4 && m < .1) { b.kind = 'silo'; if (this.dry > 5) { this.dry = 0; n.bx = (b.p.x > 0 ? -.5 : .5); n.by = (b.p.y > 0 ? -.3 : .3); n.back = .7; } }      // no shot for a while: go somewhere else
    const A = b.aim; I.shoot = true; this.doing = 'shoot'; if (!A) return; const o = A.o, silo = A.kind === 'silo', lo = (silo ? 24 : 5) + b.D.FACE, hi = (silo ? 118 : 16) + b.D.FACE, px = b.p.x / IN - o.x / IN, py = b.p.y / IN - o.y / IN, d = hyp(px, py), off = Math.atan2(px * o.ny - py * o.nx, px * o.nx + py * o.ny);
    const far = d > hi + (this.moving ? -14 : 8), steep = Math.abs(off) > (silo ? this.moving ? .5 : .62 : this.moving ? .78 : .95), line = !silo && Math.abs(A.lat) > .022; this.moving = far || steep; I.wait = silo && Math.abs(off) > .62 && m < .1; if (!this.moving && !line) return;      // wait: from a steep angle the ring is narrow, so go around first
    let a = silo ? clamp(off, -.6, .6) : 0; if (silo && sim.active.length > 1) a = this.clear(b, sim, o, a, clamp(d, lo, hi - 20)); const q = clamp(d, lo, hi - 20), nx = o.nx * Math.cos(a) + o.ny * Math.sin(a), ny = o.ny * Math.cos(a) - o.nx * Math.sin(a); if (this.moving) this.doing = 'range'; b.plan.spot = { x: o.x + nx * q * IN, y: o.y + ny * q * IN }; const e = n.to(I, [o.x / IN + nx * q, o.y / IN + ny * q], null, line && !this.moving ? .4 : EASY.own); if (m < .1) n.watch(b, dt, e > 6);
  }

  /** The angle nearest to the wanted one where no other robot stands in the shooting place. */
  clear(b, sim, o, want, q) {
    let best = want, bc = 1e9; for (const a of [want, want - .3, want + .3, want - .6, want + .6, want - .9, want + .9]) { if (Math.abs(a) > .75) continue; const x = o.x + (o.nx * Math.cos(a) + o.ny * Math.sin(a)) * q * IN, y = o.y + (o.ny * Math.cos(a) - o.nx * Math.sin(a)) * q * IN; let c = Math.abs(a - want) + (a === this.side ? -.2 : 0); for (const r of sim.active) if (r !== b) { const d = hyp(r.p.x - x, r.p.y - y); if (d < 1.25) c += 2 * (1.25 - d) + .4; } if (c < bc) { bc = c; best = a; } }
    this.side = best; return best;
  }

  // ---------------------------------------------------------------- climb: one press does it all
  press(b, sim, bn) {
    if (this.phase === 'hang') { if (sim.mode === 'practice') { b.latch(); this.phase = 'down'; this.t = 0; } return; }
    if (this.phase) { this.phase = null; return; } this.phase = 'go'; this.t = 0; this.job = null; this.laneY = this.lane(b, sim); this.nav.back = 0; this.nav.stuck = 0;
  }
  /** Alone: straight back from where the robot is. With partners: the free lane next to it. */
  lane(b, sim) { return sim.active.some(o => o !== b && o.alliance === b.alliance) ? sim.crew.lane(b) : clamp(b.p.y / IN, -44, 44); }
  climb(I, b, dt, sim, bn) {
    const s = bn.dir, hd = s > 0 ? 0 : Math.PI, u = s * (bn.foot - b.p.x / IN), y = b.p.y / IN, err = Math.abs(wrap(hd - b.yaw)), n = this.nav; this.t += dt; this.doing = 'climb'; I.intake = 'off'; I.heading = null; const hung = b.hooks.caught.every(Boolean);      // u: inches past the foot of the ramp
    if (hung && this.phase !== 'down') { this.phase = 'hang'; return; }
    if (this.phase === 'hang') { this.phase = 'go'; this.t = 0; }                          // knocked off: try again
    if (this.phase === 'down') { I.vx = s * .34; I.heading = hd; if (u < -44) this.phase = null; return; }
    if (this.phase === 'go') {
      if (b.human && sim.active.some(o => o !== b && o.alliance === b.alliance && sim.crew.up(o) && Math.abs(o.p.y / IN - this.laneY) < NEXT)) this.laneY = this.lane(b, sim);      // a partner is there already
      const ramp = u > -34 && Math.abs(y) < 118, crooked = ramp && (err > .5 || Math.abs(y - this.laneY) > 12); if (n.back > 0) { n.back -= dt; I.vx = n.bx; I.vy = n.by; return; }
      if (crooked && Math.abs(y) < 96) { I.vx = s * .5; I.heading = b.yaw; return; }        // on the ramp the wrong way round: come down first
      const e = n.to(I, [bn.foot + s * 56, this.laneY], hd, .85, u < -130 ? 0 : 1); n.watch(b, dt, e > 8);
      if (u > -96 && Math.abs(y - this.laneY) < 30) I.hooks = true; if (u > -90 && Math.abs(y - this.laneY) < 12 && err < .3) { this.phase = 'back'; this.t = 0; } return;
    }
    if (b.human && this.t > .7 && !hung && sim.active.some(o => o !== b && o.alliance === b.alliance && sim.crew.up(o) && Math.abs(o.p.y / IN - this.laneY) < NEXT - 6) && u < 6) { this.laneY = this.lane(b, sim); this.phase = 'go'; this.t = 0; }      // somebody else is on this part of the Barn
    I.hooks = true; I.vx = -s; if (this.t > 6 && this.t < 6.8) { I.vx = s * .5; } else if (this.t >= 6.8) { this.phase = 'go'; this.t = 0; if (b.human) this.laneY = sim.active.length > 1 ? this.lane(b, sim) : clamp(this.laneY * .5, -44, 44); }      // bot.js squares up, holds speed and waits for the hooks
  }

  /** One short line for the HUD. k = names of the two buttons on the device in use; touch: they are drawn on the screen. */
  prompt(b, sim, k) {
    if (!b.enabled) return ''; const prac = sim.mode === 'practice';
    if (this.phase === 'hang') return !prac ? 'Hanging on the Barn. Stay here' : k.touch ? 'Hanging on the Barn' : `Hanging. Press ${k.climb} to come down`; if (this.phase === 'down') return 'Coming down'; if (this.phase) return 'Climbing. Move to cancel';
    if (sim.phase === 'teleop' && sim.clock < 25 && !this.job) return k.touch ? 'Time to climb' : `Press ${k.climb} to climb`;
    if (this.doing === 'shoot') return 'Shooting'; if (this.doing === 'range') return 'Driving into range'; if (this.doing === 'fetch') return 'Getting a Seed'; if (this.doing === 'none') return 'No Seed within reach yet';
    if (k.touch) return '';                                                                // the button itself says it
    return b.held.length ? `Hold ${k.act} to shoot` : `Hold ${k.act} to get a Seed`;
  }
}
