// Basic driving: find a Seed, find a way around things, keep out of other robots' way. Used by the autonomous routine, the menu picture, the tests, Easy driving (assist.js)
// and the computer drivers (driver.js). It fills the same input record a person does.
import { IN, clamp, wrap, hyp, side } from './util.js';
import { idle } from './bot.js';

const BLOCK = [[85, 123.5], [-85, -123.5]].map(([x, y]) => ({ x0: x - 40, x1: x + 40, y0: y - 18, y1: y + 18 }));
const grow = (b, m) => ({ x0: b.x0 - m, x1: b.x1 + m, y0: b.y0 - m, y1: b.y1 + m });
const cut = (a, b, r) => {                                                             // does segment a-b cross rectangle r?
  let t0 = 0, t1 = 1; for (const [p, d, lo, hi] of [[a[0], b[0] - a[0], r.x0, r.x1], [a[1], b[1] - a[1], r.y0, r.y1]]) { if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) return false; continue; } let u = (lo - p) / d, v = (hi - p) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false; } return true;
};
const BARNS = [{ x0: -343, x1: -303, y0: -98, y1: 98 }, { x0: 303, x1: 343, y0: -98, y1: 98 }], V = 4.45, inside = (p, r) => p[0] > r.x0 && p[0] < r.x1 && p[1] > r.y0 && p[1] < r.y1;
const FAN = [0, .3, -.3, .6, -.6, 1, -1, 1.45, -1.45, 2, -2, 2.6, -2.6, 3.14].flatMap(a => [[a, 1], [a, .55]]).concat([[0, 0]]);      // directions and speeds to try when another robot is in the way
export class Pilot {
  /** mode 'cycle' plays a match; 'auto' shoots the preload, leaves and waits by the chute; 'idle' does nothing. */
  constructor(mode = 'cycle', o = {}) { this.mode = mode; this.o = { climbAt: 17, range: [58, 92], speed: 1, target: 'silo', ...o }; this.t = 0; this.stuck = 0; this.mark = null; this.back = 0; this.skip = new Map(); this.way = null; this.free = false; this.bent = 0; }
  step(b, dt, sim) { const I = b.in = idle(); I.raw = true; this.t += dt; this.b = b; this.sim = sim; if (this.mode === 'idle') return; this.free = false; this.drive(I, b, dt, sim); if (!this.free) this.avoid(I); }
  drive(I, b, dt, sim) {
    const s = side(b.alliance), left = sim.phase === 'teleop' ? sim.clock : 999, near = (a, t) => hyp(a.x - t[0] * IN, a.y - t[1] * IN);
    if (this.back > 0) { this.back -= dt; I.vx = this.bx; I.vy = this.by; I.om = .3; return; }
    if (this.mode === 'auto' && !b.held.length) { this.to(I, [-205 * s + 25 * s, 62 * s], b.alliance === 'red' ? 2.4 : 2.4 - Math.PI, .8); return; }
    if (this.mode !== 'auto' && left < this.o.climbAt && sim.mode === 'match' || this.climbNow) return this.climb(I, s);
    I.target = this.o.target; const A = b.aim;
    if (b.held.length === 2 || (b.held.length && (this.firing || this.mode === 'auto' || !this.pick(false)))) {
      const o = b.aim?.o; if (!o) return; this.firing = true; const [lo, hi] = this.o.target === 'silo' ? this.o.range : [4, 22], front = b.D.FACE;
      let ax = b.p.x / IN - o.x / IN, ay = b.p.y / IN - o.y / IN, off = clamp(Math.atan2(ax * o.ny - ay * o.nx, ax * o.nx + ay * o.ny), -.6, .6); if (this.o.target === 'door') off = 0;
      const d = clamp(hyp(ax, ay), lo + front, hi + front), nx = o.nx * Math.cos(off) + o.ny * Math.sin(off), ny = o.ny * Math.cos(off) - o.nx * Math.sin(off), g = [o.x / IN + nx * d, o.y / IN + ny * d];
      const e = near(b.p, g); if (e > .3) this.to(I, g, b.aim.head, this.o.speed); I.shoot = e < .9 && A.gap < 140; if (I.shoot && e < .3) { I.vx = I.vy = 0; if (this.o.target === 'door') this.to(I, g, null, .4); }
      return this.watch(b, dt, hyp(I.vx, I.vy) > .3);
    }
    this.firing = false; const t = this.pick(true);
    if (!t) { this.to(I, [-262 * s, (b.p.y * s > 0 ? 92 : -92) * s], Math.atan2((b.p.y * s > 0 ? 1 : -1) * s, -.9 * s), .8); return; }      // wait by a chute
    this.fetch(I, t, dt);
  }
  /** Drive over one Seed, straight on when it lies near a wall or a Silo. */
  fetch(I, t, dt) {
    const b = this.b;
    let gx = t.p.x / IN + t.v.x * 10, gy = t.p.y / IN + t.v.y * 10; const dx = gx - b.p.x / IN, dy = gy - b.p.y / IN, d = hyp(dx, dy), a = Math.atan2(dy, dx);
    // come at Seeds near a wall straight on, so the bumper gap can reach them
    let wx = 0, wy = 0; if (Math.abs(gy) > 158.5 - 24) wy = Math.sign(gy); if (Math.abs(gx) > 345 - 24) wx = Math.sign(gx); const cor = (Math.abs(gx) - 277) * .5947 + (Math.abs(gy) - 158.5) * .8039; if (cor > -24) { wx = .5947 * Math.sign(gx); wy = .8039 * Math.sign(gy); }
    const bx = Math.abs(gx) - 85, by = 105.5 - Math.abs(gy); if (Math.sign(gx) === Math.sign(gy)) { if (Math.abs(bx) < 46 && by > -2 && by < 24) { wx = 0; wy = Math.sign(gy); } else if (by <= -2 && Math.abs(bx) >= 40 && Math.abs(bx) < 64) { wx = -Math.sign(bx) * Math.sign(gx); wy = 0; } }
    if (wx && !wy) gy = clamp(gy, -139, 139);                                                                   // along the guardrail the robot cannot get closer to it than this, but the gap is wide
    if (wx || wy) { const dy = gy - b.p.y / IN, L = hyp(wx, wy); wx /= L; wy /= L; const hd = Math.atan2(wy, wx), al = Math.abs(dx * wy - dy * wx); if (al > 5 || Math.abs(wrap(hd - b.yaw)) > .35) this.to(I, [gx - wx * 34, gy - wy * 34], hd, .8); else { I.vx = wx * .5 + (dx * wy - dy * wx) * wy * .08; I.vy = wy * .5 - (dx * wy - dy * wx) * wx * .08; I.heading = hd; } }
    else if (this.o.smooth) {                                                              // for a person watching: one even glide, slower only as far as the turn needs time
      const turn = Math.max(0, Math.abs(wrap(a - b.yaw)) - .25) / 3, f = clamp((d * IN - .45) / (turn + .01) / V, .14, this.o.speed); if (d > 45) this.to(I, [gx, gy], a, f, 0); else { I.vx = Math.cos(a) * f; I.vy = Math.sin(a) * f; I.heading = a; }
    } else if (d > 45) this.to(I, [gx, gy], a, this.o.speed, 0); else { const f = Math.abs(wrap(a - b.yaw)) < .3 ? .6 : .12; I.vx = Math.cos(a) * f; I.vy = Math.sin(a) * f; I.heading = a; }
    this.watch(b, dt, true); if (this.cur !== t) { this.cur = t; this.curT = 0; } else if ((this.curT += dt) > 3.5) { const n = t.fails = (t.fails ?? 0) + 1; this.skip.set(t, this.t + 5 * n); this.curT = 0; }
  }
  /** The nearest Seed worth going for. One that could not be reached before (jammed in a corner) counts as farther away. */
  pick(any) {
    const b = this.b, s = side(b.alliance); let best = null, bc = any ? 1e9 : 1.9;
    for (const e of this.sim.seeds) {
      if (e.state !== 'field' || e.p.z > .35 || (this.skip.get(e) ?? 0) > this.t) continue; const x = e.p.x / IN, y = e.p.y / IN; if (Math.abs(x) > 343 || (x * s > 300 && Math.abs(y) < 105) || (Math.abs(x) > 296 && Math.abs(y) < 108 && this.sim.field.terrain(x, y) > 0) || (x * s > 225 && !this.o.all) || (this.o.polite && x * s > 276 && Math.abs(y) < 134)) continue;
      const c = hyp(e.p.x - b.p.x, e.p.y - b.p.y) + Math.abs(wrap(Math.atan2(e.p.y - b.p.y, e.p.x - b.p.x) - b.yaw)) * .3 + (Math.abs(x) > 285 ? .5 : 0) + (e === this.cur ? this.sim.active.length > 1 ? -.9 : -.4 : 0) + 1.3 * (e.fails ?? 0) + this.taken(e); if (c < bc) { bc = c; best = e; }
    }
    return best;
  }
  /** How much a Seed is worth less because somebody else is after it. Teammates leave it to whoever said so first, and always to a person. */
  taken(e) {
    const b = this.b, A = this.sim.active; if (A.length < 2) return 0; const mine = hyp(e.p.x - b.p.x, e.p.y - b.p.y); let c = 0;
    for (const o of A) { if (o === b) continue; const d = hyp(e.p.x - o.p.x, e.p.y - o.p.y), his = o.plan.seed === e; if (his && o.alliance === b.alliance && !b.human) return 1e6; if (his && d < mine - .3) c += 1.8; else if (d < .8 && d < mine) c += 1.2;
      if (!his && o.plan.seed && !b.human) { const q = o.plan.seed.p, n = hyp(e.p.x - q.x, e.p.y - q.y); if (n < 1.2) c += (o.alliance === b.alliance ? 2 : 1) * (1.2 - n); } }      // two robots do not fit side by side at the same pile
    return c;
  }
  /** Shortest way over the corners of whatever is in the way: Silos, Barns and robots that stand still. Null: straight on. */
  route(a, g) {
    const m = 27, R = [...BLOCK, ...(this.o.barns ?? BARNS)]; for (const o of this.sim.active) if (o !== this.b && o.parked > .35) { const x = o.p.x / IN, y = o.p.y / IN; R.push({ x0: x - 17, x1: x + 17, y0: y - 17, y1: y + 17 }); }
    // room between a point and a block. Start and goal may be closer to a block than the way in between keeps
    const room = (p, r) => Math.max(r.x0 - p[0], p[0] - r.x1, r.y0 - p[1], p[1] - r.y1), node = p => ({ p, room: R.map(r => room(p, r)) }), hit = (p, q) => R.some((r, i) => cut(p.p, q.p, grow(r, Math.min(m - 5, p.room[i] - .5, q.room[i] - .5)))), A = node(a), G = node(g); if (!hit(A, G)) return null;
    const pts = [A, G]; for (const r of R) { const k = grow(r, m); for (const x of [k.x0, k.x1]) for (const y of [k.y0, k.y1]) if (Math.abs(x) < 320 && Math.abs(y) < 136) { const n = node([x, y]); if (n.room.every(v => v > 20)) pts.push(n); } }
    const D = pts.map(() => 1e9), P = pts.map(() => -1), done = new Set(); D[1] = 0;
    while (done.size < pts.length) { let u = -1; for (let i = 0; i < pts.length; i++) if (!done.has(i) && (u < 0 || D[i] < D[u])) u = i; if (D[u] > 1e8 || u === 0) break; done.add(u); for (let i = 0; i < pts.length; i++) if (!done.has(i)) { const p = pts[u].p, q = pts[i].p, c = D[u] + hyp(p[0] - q[0], p[1] - q[1]); if (c < D[i] && !hit(pts[u], pts[i])) { D[i] = c; P[i] = u; } } }
    return P[0] > 1 ? pts[P[0]].p : null;
  }
  /** Drive toward a point (inches), around the Silos and Barns. The way is planned four times a second. */
  to(I, g, heading, speed = 1, stop = 1) {
    const b = this.b, a = [b.p.x / IN, b.p.y / IN], w = this.way; if (!w || this.t > w.t || hyp(g[0] - w.g[0], g[1] - w.g[1]) > 6 || (w.next && hyp(w.next[0] - a[0], w.next[1] - a[1]) < 12)) this.way = { g, next: this.route(a, g), t: this.t + .25 };
    const next = this.way.next ?? g, dx = next[0] - a[0], dy = next[1] - a[1], full = hyp(g[0] - a[0], g[1] - a[1]), v = clamp(stop && next === g ? Math.sqrt(2 * 5 * full * IN) / V : 1, 0, 1) * speed, n = hyp(dx, dy) || 1;
    I.vx = dx / n * v; I.vy = dy / n * v; if (heading !== null) I.heading = heading; return full;
  }
  /** Who drives on when two partners meet: a person first, then whoever is lining up a shot, then the lower number. Between opponents only the shot counts. */
  rank(b) { return b.human ? 0 : (b.in.shoot && b.held.length ? 10 : 20) + b.id; }
  first(o) { const b = this.b, aims = r => r.in.shoot && r.held.length > 0; return o.alliance === b.alliance ? this.rank(b) < this.rank(o) : aims(b) && !aims(o); }
  /** The wish in I, or the closest thing to it that does not run into another robot, assuming the others keep going as they do now. */
  avoid(I) {
    const b = this.b, A = this.sim.active; if (A.length < 2) return; const wx = I.vx * V, wy = I.vy * V, want = hyp(wx, wy), near = [], T = .7;
    for (const o of A) { if (o === b) continue; const x = o.p.x - b.p.x, y = o.p.y - b.p.y, d = hyp(x, y); if (d < 3.2) near.push({ x, y, d, vx: o.v.x, vy: o.v.y, R: o.human && o.alliance === b.alliance ? 1.12 : this.sim.crew.up(o) ? 1.06 : 1, first: this.first(o) }); } if (!near.length) { this.bent = 0; return; }
    const price = (cx, cy) => {
      let c = 0; for (const o of near) {
        const x = cx - o.vx, y = cy - o.vy, toward = x * o.x + y * o.y; if (o.d < o.R) { if (toward > 0) c += .7 + toward / o.d; continue; }      // already close: anything but closer
        const vv = x * x + y * y, t = vv > 1e-4 ? clamp(toward / vv, 0, T) : 0, m = hyp(o.x - x * t, o.y - y * t); if (m > o.R + .2 || (o.first && t > .45)) continue; c += m < o.R ? 2.4 * (1.15 - t / T) * (1 + (o.R - m) / o.R) : .5 * (1.15 - t / T) * (o.R + .2 - m) / .2;
      } return c;
    };
    if (price(wx, wy) < .02) { this.bent = 0; return; } const base = want > .15 ? Math.atan2(wy, wx) : Math.atan2(-near[0].y, -near[0].x), top = Math.max(want, 1.6), X = b.p.x / IN, Y = b.p.y / IN, walls = BLOCK.map(r => grow(r, 19)).filter(r => !inside([X, Y], r)), barns = this.climbing ? [] : BARNS.map(r => grow(r, 24)); let best = null, bc = 1e9;
    for (const [a, k] of FAN) {
      const cx = Math.cos(base + a) * top * k, cy = Math.sin(base + a) * top * k; let c = hyp(cx - wx, cy - wy) / V + (a * this.bent < 0 ? .12 : 0) + price(cx, cy); if (c >= bc) continue;
      for (const t of [.25, .55]) { const q = [X + cx * t / IN, Y + cy * t / IN]; if (barns.some(r => inside(q, r)) && Math.abs(q[0]) > Math.abs(X)) c += 4;                    // nobody runs away up the ramp where somebody wants to climb
        if (walls.some(r => inside(q, r)) || (Math.abs(q[1]) > 139 && Math.abs(q[1]) > Math.abs(Y)) || (Math.abs(q[0]) > 326 && Math.abs(q[0]) > Math.abs(X))) c += 1.4; } if (c < bc) { bc = c; best = [cx, cy, a]; }
    }
    I.vx = best[0] / V; I.vy = best[1] / V; this.bent = Math.sign(best[2]);
  }
  /** Not getting anywhere: back out, away from the robot in the way if there is one, and leave that Seed alone for a while. */
  watch(b, dt, moving) {
    const m = this.mark; if (!moving || !m || hyp(b.p.x - m.x, b.p.y - m.y) > .2) { this.mark = { x: b.p.x, y: b.p.y }; this.stuck = 0; return; } if ((this.stuck += dt) <= 1.1) return; const r = this.sim.rand, near = this.sim.active.filter(o => o !== b && hyp(o.p.x - b.p.x, o.p.y - b.p.y) < 1.35), o = near[0], a = o ? Math.atan2(b.p.y - o.p.y, b.p.x - o.p.x) + r.range(-.8, .8) : b.yaw + Math.PI + r.range(-.9, .9);
    this.bx = Math.cos(a) * .6; this.by = Math.sin(a) * .6; this.back = o ? r.range(.45, .8) : .45; this.stuck = 0; this.way = null; if (this.cur) { this.cur.fails = (this.cur.fails ?? 0) + .5; for (const e of this.sim.seeds) if (e === this.cur || (e.state === 'field' && hyp(e.p.x - this.cur.p.x, e.p.y - this.cur.p.y) < .5)) this.skip.set(e, this.t + 4); }
  }
  climb(I, s) {
    const b = this.b, y = this.o.barnY ?? 0, hd = s > 0 ? 0 : Math.PI, x = b.p.x / IN * s; I.intake = 'off'; if (b.hooks.caught.every(Boolean)) { I.vx = 0; this.free = true; return; }
    if (!this.lined) { const e = this.to(I, [-252 * s, y * s], hd); I.hooks = e < 60; if (e < 7 && Math.abs(wrap(hd - b.yaw)) < .06 && b.hooks.out && b.hooks.a > -5) this.lined = true; return; }
    this.free = true; I.heading = hd; I.vx = -.62 * s; I.vy = clamp((y - b.p.y / IN * s) * .02, -.2, .2) * s; if (x < -335) this.lined = false;
  }
}
