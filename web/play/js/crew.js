// What several robots have to know about each other: who goes for which Seed, who shoots from where, who climbs in which lane, who touches whom. Also the referee's notes.
import { IN, hyp, side } from './util.js';

export const LANES = [-54, 0, 54], NEXT = 39;                        // climbing lanes, inches from the middle of the Barn, and how far apart two robots must be there at least
/** Space between two robots seen from above, in inches. Below zero they overlap. */
export function gap(a, b) {
  const dx = (b.p.x - a.p.x) / IN, dy = (b.p.y - a.p.y) / IN, X = a.D.FACE, Y = a.SY, c = Math.abs(Math.cos(a.yaw - b.yaw)), s = Math.abs(Math.sin(a.yaw - b.yaw)); let most = -1e9;
  for (const o of [a, b]) { const u = Math.cos(o.yaw), v = Math.sin(o.yaw); most = Math.max(most, Math.abs(dx * u + dy * v) - X - X * c - Y * s, Math.abs(dy * u - dx * v) - Y - Y * c - X * s); }
  return most;
}
export class Crew {
  constructor(sim) { this.sim = sim; this.reset(); }
  reset() { this.n = 0; this.pairs = new Map(); this.fouls = []; this.last = new Map(); }
  get many() { return this.sim.active.length > 1; }
  key(a, b) { return Math.min(a.id, b.id) * 16 + Math.max(a.id, b.id); }
  /** Seconds two robots have been pushing against each other. */
  touching(a, b) { return this.pairs.get(this.key(a, b))?.t ?? 0; }
  step(dt) {
    const A = this.sim.active; if (A.length < 2 || this.n++ % 4) return; dt *= 4;
    for (const b of A) { const slow = hyp(b.v.x, b.v.y) < .25; b.parked = slow ? b.parked + dt : 0; b.jam = slow && b.enabled && b.climb === 'none' && hyp(b.in.vx, b.in.vy) > .2 ? b.jam + dt : Math.max(0, b.jam - 3 * dt); if (b.human) this.guess(b); this.barn(b); }
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      const a = A[i], b = A[j], k = this.key(a, b); let c = this.pairs.get(k); if (hyp(a.p.x - b.p.x, a.p.y - b.p.y) > 1.4) { if (c) { c.off += dt; if (c.off > .5) c.t = c.pin = 0; } continue; }
      const g = gap(a, b); if (!c) this.pairs.set(k, c = { t: 0, off: 9, pin: 0, least: 9 }); c.least = Math.min(c.least, g); if (g > .5) { c.off += dt; if (c.off > .5) c.t = c.pin = 0; continue; } c.off = 0; c.t += dt; if (a.alliance !== b.alliance) this.watch(a, b, c, dt);
    }
  }
  /** A person's plan is not known. Guess the Seed in front, so that nobody takes it away. */
  guess(b) {
    const P = b.plan; if (P.own) return; P.seed = null; const v = hyp(b.v.x, b.v.y); P.spot = b.held.length && b.in.shoot ? { x: b.p.x, y: b.p.y } : null; if (v < .6 || b.held.length > 1) return; let bc = 2.6;
    for (const s of this.sim.seeds) { if (s.state !== 'field' || s.p.z > .3) continue; const dx = s.p.x - b.p.x, dy = s.p.y - b.p.y, d = hyp(dx, dy); if (d < bc && dx * b.v.x + dy * b.v.y > .8 * d * v) { bc = d; P.seed = s; } }
  }
  // ---------------------------------------------------------------- climbing lanes
  /** On the ramp, or right in front of it with the hooks out. */
  up(b) { return b.climb !== 'none' || (b.hooks.out && Math.abs(b.p.x / IN) > 278 && b.p.x * side(b.alliance) < 0); }
  /** The free lane nearest to a robot. A person comes first: the lane Climb picked, or the one the person is nearest to, stays free. */
  lane(b) {
    const y = b.p.y / IN, near = l => LANES.reduce((m, v) => Math.abs(v - l) < Math.abs(m - l) ? v : m, 0), used = [];
    for (const o of this.sim.active) { if (o === b || o.alliance !== b.alliance) continue; if (this.up(o)) used.push(o.p.y / IN); else if (b.human) continue; else if (o.plan.lane !== null) used.push(o.plan.lane); else if (o.human) used.push(near(o.p.y / IN)); }
    const free = l => used.every(u => Math.abs(u - l) >= NEXT), best = l => l.filter(free).reduce((m, v) => m === null || Math.abs(v - y) < Math.abs(m - y) ? v : m, null); let any = best(LANES); if (any !== null) return any;
    any = best(Array.from({ length: 21 }, (_, i) => (i - 10) * 6)); return any ?? near(y);
  }
  // ---------------------------------------------------------------- referee: notes only, no points
  foul(b, rule) { const k = b.id + rule, t = this.sim.time; if (t - (this.last.get(k) ?? -9) > 3) this.fouls.push({ t: +t.toFixed(1), id: b.id, human: !!b.human, rule }); this.last.set(k, t); }
  /** Nobody may touch the opponents' Barn (G404, G416). */
  barn(b) { const s = side(b.alliance); if (b.p.x * s < 6.6) return; const F = this.sim.field; for (const x of [b.D.FACE, -b.D.FACE]) for (const y of [b.SY, -b.SY]) { const p = b.toWorld(x * IN, y * IN, 0); if (F.terrain(p.x / IN, p.y / IN) > 3) return this.foul(b, "touches the opponents' Barn"); } }
  watch(a, b, c, dt) {
    const sim = this.sim, slow = o => hyp(o.v.x, o.v.y) < .35, to = (o, q) => { const dx = q.p.x - o.p.x, dy = q.p.y - o.p.y; return (o.in.vx * dx + o.in.vy * dy) / (hyp(dx, dy) || 1); }; c.pin = slow(a) && slow(b) ? c.pin + dt : Math.max(0, c.pin - dt);
    for (const [x, y] of [[a, b], [b, a]]) {
      if (c.pin > 3 && x.enabled && to(x, y) > .1) this.foul(x, 'pins an opponent for more than 3 s');
      if (sim.mode === 'match' && (sim.phase === 'settle' || (sim.phase === 'teleop' && sim.clock < 20)) && y.climb !== 'none') this.foul(x, 'touches an opponent on the Barn in the last 20 s');
      if (sim.phase === 'auto' && x.p.x * side(x.alliance) > x.D.FACE * IN) this.foul(x, 'touches an opponent across the middle in auto');
    }
  }
}
