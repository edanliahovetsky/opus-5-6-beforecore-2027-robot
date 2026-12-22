// The other robots' drivers. They fill the same input record as a person, 30 times a second, with a person's delays, shaky aim and no knowledge a driver would not have.
import { IN, clamp, wrap, hyp, side } from './util.js';
import { idle } from './bot.js';
import { Pilot } from './pilot.js';
import { Assist } from './assist.js';
import { LANES } from './crew.js';

/** speed: share of full speed, think: seconds between two jobs, react: seconds from being in range to the shot, spread: times the robot's own shot spread, roll: shoots while driving, guard: how often the third one defends */
export const SKILL = {
  partner: { speed: .8, think: [.3, .8], react: [.15, .45], spread: 2.2, roll: false, guard: 0 },
  relaxed: { speed: .65, think: [.6, 1.4], react: [.3, .7], spread: 3, roll: false, guard: 0 },
  normal: { speed: .85, think: [.2, .6], react: [.15, .4], spread: 2.2, roll: true, guard: 1 },
  strong: { speed: 1, think: [.03, .12], react: [.02, .08], spread: 1.3, roll: true, guard: 1.6 } };
const SPOTS = [0, .3, -.3, .55, -.55].flatMap(a => [80, 98, 116].map(d => [a, d])), FAR = 5.7, TURN = 6, GRIP = 9;                                 // m from the middle where the Barn zones start, rad/s of the wanted heading, m/s2 of the stick
const zone = s => s > 0 ? { x0: 262, x1: 345, y0: -114, y1: 114 } : { x0: -345, x1: -262, y0: -114, y1: 114 }, own = s => s > 0 ? { x0: -343, x1: -303, y0: -98, y1: 98 } : { x0: 303, x1: 343, y0: -98, y1: 98 };

export class Driver extends Pilot {
  /** o: { skill, guard: defends now and then, slot: number of the robot, for the start and the order of thinking } */
  constructor(o = {}) {
    super('cycle', { ...(SKILL[o.skill] ?? SKILL.partner), guards: !!o.guard, slot: o.slot ?? 0 }); this.n = this.o.slot; this.help = new Assist(this); this.rest = 0; this.at = null; this.look = 0; this.aimed = 0; this.duty = 0; this.pause = 9; this.up = false; this.laneT = 0; this.shy = null; this.vx = this.vy = 0; this.firing = false; this.shots = 0; this.dry = 0; this.held = 0; this.shift = 0;
  }
  step(b, dt, sim) {
    if (this.n++ % 4) return; dt *= 4; const I = idle(), P = b.plan, s = side(b.alliance), r = this.o; I.raw = true; this.t += dt; this.b = b; this.sim = sim; this.s = s; this.r = sim.rand; this.free = this.climbing = false; P.own = true; P.seed = null; this.o.barns ??= [own(s), zone(s)];
    this.decide(I, b, dt, sim, s); if (!this.free) { this.keepOff(I, b, dt, sim); this.avoid(I); }
    // a hand on a stick: no jumps in speed, and the robot turns no faster than a person would ask for
    const dx = I.vx - this.vx, dy = I.vy - this.vy, d = hyp(dx, dy), m = GRIP * dt / 4.45; if (d > m && !this.free) { this.vx += dx / d * m; this.vy += dy / d * m; } else { this.vx = I.vx; this.vy = I.vy; } I.vx = this.vx; I.vy = this.vy;
    if (I.heading !== null && !this.free) { const e = wrap(I.heading - b.yaw); I.heading = b.yaw + clamp(e, -TURN * .3, TURN * .3); } b.in = I;
  }
  decide(I, b, dt, sim, s) {
    const auto = sim.phase === 'auto', left = sim.phase === 'teleop' ? sim.clock : 999, n = b.held.length; if (b.stats.shots !== this.shots) { this.shots = b.stats.shots; this.dry = 0; }
    if (this.back > 0) { this.back -= dt; I.vx = this.bx; I.vy = this.by; this.job = 'back'; return; }
    if (this.room(b, sim)) { I.vx = this.bx; I.vy = this.by; this.job = 'make room'; return; }
    if (this.up || left < 9 + hyp(b.p.x + 6.4 * s, b.p.y) / 2.4 + this.o.slot % 3) { this.job = 'climb'; return this.hang(I, b, dt, sim, s); }
    if (this.rest > 0) { this.rest -= dt; this.job = 'think'; return; } b.plan.lane = null;
    if (this.o.guards && this.defend(I, b, dt, sim, left)) { this.job = 'defend'; return; }
    if (this.held !== n) { if (this.held && !n) { this.firing = false; this.at = null; this.rest = this.r.range(...this.o.think); } this.held = n; }
    if (auto && !n) { b.plan.spot = null; this.to(I, [-178 * s, [0, -62, 66][this.o.slot % 3] * s], null, .6); return; }
    if (n === 2 || (n && (this.firing || auto || !this.close()))) return this.shoot(I, b, dt, sim, s);
    this.firing = false; b.plan.spot = null; const t = this.pick(true); if (t && this.taken(t) < 1e5) { b.plan.seed = t; this.job = 'fetch'; return this.fetch(I, t, dt); } if (n) return this.shoot(I, b, dt, sim, s);
    this.job = 'wait';      // nothing to get: wait near the human player with the fewest robots
    const w = [1, -1].map(k => ({ x: -236 * s, y: 100 * k * s })).concat({ x: -150 * s, y: 0 }).map(q => ({ ...q, c: hyp(q.x - b.p.x / IN, q.y - b.p.y / IN) + sim.active.reduce((c, o) => c + (o !== b && hyp(o.p.x / IN - q.x, o.p.y / IN - q.y) < 60 ? 260 : 0), 0) })).reduce((a, q) => q.c < a.c ? q : a); this.to(I, [w.x, w.y], w.y ? Math.atan2(Math.sign(w.y), -.9 * s) : null, .7);
  }
  /** Somebody next to us has been trying to get through for a second: step aside. */
  room(b, sim) {
    if (this.up || this.t < this.shift) return false; for (const o of sim.active) { if (o === b || o.jam < 1) continue; const dx = b.p.x - o.p.x, dy = b.p.y - o.p.y, d = hyp(dx, dy); if (d > 1.5 || (o.in.vx * dx + o.in.vy * dy) / d < .08) continue; const a = Math.atan2(dy, dx) + this.r.range(-.5, .5); this.bx = Math.cos(a) * .7; this.by = Math.sin(a) * .7; this.back = this.r.range(.5, .8); this.shift = this.t + 2; if (this.cur) this.skip.set(this.cur, this.t + 3); return true; } return false;
  }
  /** A second Seed close enough to be worth the detour. */
  close() { const e = this.pick(false); return e && this.taken(e) < 1; }

  // ---------------------------------------------------------------- shooting
  /** Places to shoot from: both own openings, five angles, three distances. Best is near, away from everybody else, and at the opening that is almost full. */
  choose(b, sim, s) {
    const auto = sim.phase === 'auto', X = b.p.x / IN, Y = b.p.y / IN, now = this.at; let best = null, bc = 1e9;
    for (const o of sim.field.openings) {
      if (o.alliance !== b.alliance) continue; const ox = o.x / IN, oy = o.y / IN; if (auto && ox * s > 0) continue;
      const rx = X - ox, ry = Y - oy, here = [Math.atan2(rx * o.ny - ry * o.nx, rx * o.nx + ry * o.ny), hyp(rx, ry)], spots = SPOTS.slice(); if (Math.abs(here[0]) < .62 && here[1] > 44 && here[1] < 134) spots.push(here);      // often the robot can shoot from where it is
      for (const [a, d] of spots) {
        const x = ox + (o.nx * Math.cos(a) + o.ny * Math.sin(a)) * d, y = oy + (o.ny * Math.cos(a) - o.nx * Math.sin(a)) * d; if (Math.abs(y) > 132 || x * s > 215 || (auto && x * s > -24)) continue;
        let c = hyp(x - X, y - Y) + (now && now.o === o && hyp(now.x - x, now.y - y) < 8 ? -32 : 0) - 5 * o.count + (o.open || o.wait ? 20 : 0) + 14 * Math.abs(a);
        for (const q of sim.active) { if (q === b) continue; const P = q.plan.spot ?? q.p, e = hyp(P.x / IN - x, P.y / IN - y), f = hyp(q.p.x / IN - x, q.p.y / IN - y); if (e < 52) c += (q.human ? 260 : q.plan.spot && this.rank(q) > this.rank(b) ? 60 : 150) * (1.3 - e / 52); if (f < 46) c += 90; }
        if (c < bc) { bc = c; best = { o, a, d, x, y }; }
      }
    } return best;
  }
  shoot(I, b, dt, sim, s) {
    if (!this.firing) { this.firing = true; this.look = 0; this.dry = 0; } if ((this.look -= dt) <= 0 || !this.at) { const was = this.at; this.at = this.choose(b, sim, s) ?? was; this.look = .5; if (this.at !== was && (!was || was.x !== this.at.x || was.y !== this.at.y)) this.aimed = this.r.range(...this.o.react); }
    const q = this.at; if (!q) return; const e = hyp(q.x - b.p.x / IN, q.y - b.p.y / IN), A = b.aim; b.plan.spot = { x: q.x * IN, y: q.y * IN }; I.at = q.o; this.job = e > 22 ? 'to the spot' : 'aim'; I.target = 'silo'; if (e > 9) this.to(I, [q.x, q.y], A ? A.head : null, this.o.speed);
    const can = A && A.o === q.o && (e < 24 || (this.o.roll && A.gap < 112 && Math.abs(A.off) < .62)); if (can) this.aimed -= dt; I.shoot = can && this.aimed <= 0; if (I.shoot) { const k = e < 24 ? .35 : .5; I.vx *= k; I.vy *= k; }
    if ((this.dry += e < 40 ? dt : 0) > 3.5) { this.dry = 0; this.at = null; this.look = 0; const a = this.r.range(-3.1, 3.1); this.bx = Math.cos(a) * .4; this.by = Math.sin(a) * .4; this.back = .5; } this.watch(b, dt, e > 24);
  }

  // ---------------------------------------------------------------- defense
  /** Now and then stand between the person on the other side and the opening, for a few seconds. Never near a Barn, never late, and gently. */
  defend(I, b, dt, sim, left) {
    const f = sim.bots[0]; if (!f || f.alliance === b.alliance || sim.phase === 'auto' || !this.o.guard) return false; this.pause -= dt; const s = side(f.alliance), can = left > 32 && f.held.length && f.climb === 'none' && !f.hooks.out && f.p.x * s > -FAR + .6 && f.p.x * s < FAR && f.aim;
    if (this.duty <= 0) { if (this.pause > 0 || !can || hyp(f.p.x - b.p.x, f.p.y - b.p.y) > 5.5) return false; this.duty = this.r.range(3.5, 6); }
    this.duty -= dt; if (!can || this.duty <= 0) { this.duty = 0; this.pause = this.r.range(12, 22) / this.o.guard; this.rest = this.r.range(...this.o.think); return false; }
    const o = f.aim.o, S = f.plan.spot ?? f.p, D = hyp(S.x - o.x, S.y - o.y) || 1, d = clamp(D - (f.plan.spot && hyp(f.p.x - S.x, f.p.y - S.y) > 1.3 ? 0 : 1.15), 1.5, 3), x = o.x + (S.x - o.x) / D * d, y = o.y + (S.y - o.y) / D * d; b.plan.spot = { x, y }; this.to(I, [x / IN, y / IN], Math.atan2(f.p.y - b.p.y, f.p.x - b.p.x), this.o.speed); return true;
  }
  /** Contact rules: let go of an opponent well before 3 s, then stay about 6 ft away for a while. Nobody touches an opponent at its own Barn. */
  keepOff(I, b, dt, sim) {
    if (this.shy && (this.shy.t -= dt) <= 0) this.shy = null;
    for (const f of sim.active) {
      if (f.alliance === b.alliance) continue; const dx = b.p.x - f.p.x, dy = b.p.y - f.p.y, d = hyp(dx, dy) || 1; if (sim.crew.touching(b, f) > 1.6) { this.shy = { f, t: 4 }; this.duty = 0; this.pause = Math.max(this.pause, 10); }
      const home = f.p.x * side(f.alliance) < -FAR || f.climb !== 'none', near = home ? 1.7 : this.shy?.f === f ? 1.9 : 0; if (d < near) { const to = -(I.vx * dx + I.vy * dy) / d; if (to > 0) { I.vx += dx / d * to; I.vy += dy / d * to; } if (d < near - .25) { I.vx += dx / d * .55; I.vy += dy / d * .55; } }
    }
  }

  // ---------------------------------------------------------------- Barn
  hang(I, b, dt, sim, s) {
    const c = sim.crew, H = this.help, P = b.plan; this.climbing = true; I.intake = 'off'; P.spot = null; if (!this.up) { this.up = true; H.reset(); H.phase = 'go'; H.t = 0; this.stuck = 0; }
    if (!c.up(b) && (this.laneT -= dt) <= 0) { this.laneT = .3; const l = c.lane(b); if (l !== P.lane) { P.lane = l; if (H.phase === 'back') H.phase = 'go'; this.way = null; } } H.laneY = P.lane ?? 0; if (!H.phase) H.phase = 'go'; H.climb(I, b, dt, sim, sim.field.barns[b.alliance]); this.free = H.phase !== 'go' || (this.back <= 0 && c.up(b)); if (H.phase === 'go') { I.vx *= this.o.speed; I.vy *= this.o.speed; }
  }
}
export { LANES };
