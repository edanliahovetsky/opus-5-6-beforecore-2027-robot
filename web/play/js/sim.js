// The whole game without graphics: physics world, 60 Seeds, robots, rules and clock. Runs in the browser and in Node (see tune.mjs).
import { IN, DT, G, rng, qaxis, hyp, clamp, side } from './util.js';
import { FieldSim, GRP } from './fieldsim.js';
import { Bot, idle } from './bot.js';
import { Crew } from './crew.js';

export const TOTAL = 60, TIMES = { countdown: 3, auto: 15, gap: 3, teleop: 135, settle: 3, endgame: 20 };
const K_AIR = .5 * 1.2 * .55 * Math.PI / 4, zero = () => ({ leave: 0, siloAuto: 0, siloTele: 0, door: 0, barn: 0 });

export class Sim {
  constructor(R, man, opts = {}) {
    this.R = R; this.man = man; this.rand = rng(opts.seed ?? 1); this.listeners = []; const w = this.world = new R.World({ x: 0, y: 0, z: -G }); w.timestep = DT;
    this.field = new FieldSim(this); this.drag = K_AIR * man.seed.L * man.seed.D * IN * IN / (man.seed.lb * .45359); this.seedR = man.seed.D / 2 * IN; this.time = 0;
    this.seeds = Array.from({ length: TOTAL }, (_, i) => this.makeSeed(i)); this.bots = []; this.phase = 'menu'; this.mode = 'menu'; this.clock = 0; this.score = { red: zero(), blue: zero() }; this.log = []; this.pilots = new Map(); this.active = []; this.crew = new Crew(this);
  }
  on(f) { this.listeners.push(f); }
  emit(type, data) { for (const f of this.listeners) f(type, data); }
  makeSeed(i) {
    const R = this.R, m = this.man.seed.lb * .45359, a = this.man.seed.L / 2 * IN, b = this.man.seed.D / 2 * IN;
    const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(i * .5, 30, -20).setCcdEnabled(true).setEnabled(false).setAdditionalMassProperties(m, { x: 0, y: 0, z: 0 }, { x: .2 * m * (a * a + b * b), y: .4 * m * b * b, z: .2 * m * (a * a + b * b) }, { x: 0, y: 0, z: 0, w: 1 }));
    // football from five balls that touch the real profile (circular arc meridian): it rocks and wobbles like one
    const L = this.man.seed.L / 2, Bq = this.man.seed.D / 2, Rm = (L * L + Bq * Bq) / (2 * Bq), cols = [0, 1.7, -1.7, 3.3, -3.3].map(c => this.world.createCollider(R.ColliderDesc.ball((Rm - Math.hypot(c, Rm - Bq)) * IN).setTranslation(0, c * IN, 0).setDensity(0).setFriction(.75).setRestitution(.5).setCollisionGroups(GRP.seed), body));
    const p = { x: 0, y: 0, z: -9 }, q = { x: 0, y: 0, z: 0, w: 1 };
    return { i, body, cols, state: 'off', where: null, p, q, pp: p, pq: q, v: { x: 0, y: 0, z: 0 }, t: 0, fresh: 0, shot: null, idle: 0 };
  }
  group(s, g) { for (const c of s.cols) c.setCollisionGroups(g); }
  place(s, x, y, z, yaw = 0, q = null) {
    q ||= qaxis(0, 0, 1, yaw); const b = s.body; b.setEnabled(true); b.setTranslation({ x, y, z }, true); b.setRotation(q, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); b.setLinearDamping(0);
    s.p = s.pp = { x, y, z }; s.q = s.pq = q; s.v = { x: 0, y: 0, z: 0 }; s.fresh = 0; s.t = 0; s.idle = 0; this.group(s, GRP.seed);
  }
  stash(s, d, to = 'stock') { if (s.state === 'held') s.where?.free?.(s.where.held.find(h => h.seed === s)); s.state = 'stash'; s.where = d; s.shot = null; s.body.setEnabled(false); s.p = s.pp = { x: 0, y: 0, z: -9 }; d[to].push(s); }

  // ---------------------------------------------------------------- set-up
  /** cfg: { mode: 'match' | 'practice', robots: [{ alliance, pilot, human }], preload, floor }. human: other robots give way to this one. */
  start(cfg) {
    this.cfg = cfg; this.mode = cfg.mode; if (cfg.seed !== undefined) this.rand = rng(cfg.seed); this.time = 0; this.log = []; this.score = { red: zero(), blue: zero() }; this.field.reset(); this.pilots.clear(); this.crew.reset();
    for (const s of this.seeds) { if (s.body.isEnabled()) s.body.setEnabled(false); s.state = 'off'; s.where = null; s.shot = null; s.fails = 0; s.p = s.pp = { x: 0, y: 0, z: -9 }; }
    const slots = [[-228, 10], [-228, -62], [-228, 72]], n = { red: 0, blue: 0 };                                    // front bumper across the starting line (G303)
    cfg.robots.forEach((r, i) => {
      if (!this.bots[i]) this.bots[i] = new Bot(this, i, r.alliance); const b = this.bots[i]; b.alliance = r.alliance; b.body.setEnabled(true); b.human = r.human ?? !r.pilot; b.number = r.number ?? 'OPUS'; b.spread = r.pilot?.o?.spread ?? 1; const s = slots[n[r.alliance]++].map(v => v * side(r.alliance));
      b.held = []; b.feeding = null; b.in = idle(); b.reset({ x: s[0] * IN, y: s[1] * IN, yaw: r.alliance === 'red' ? 0 : Math.PI }); if (r.pilot) this.pilots.set(b, r.pilot);
    });
    for (let i = cfg.robots.length; i < this.bots.length; i++) { const b = this.bots[i]; b.held = []; b.reset({ x: 20 + i * 2, y: 20, yaw: 0 }); b.body.setEnabled(false); }
    this.active = this.bots.slice(0, cfg.robots.length); const pool = [...this.seeds];
    for (const b of this.active) for (let k = 0; k < (cfg.preload ?? 1); k++) { const s = pool.pop(), sp = k ? b.s2 : b.s1; s.state = 'held'; s.where = b; b.held.push({ seed: s, s: sp, v: 0, oy: 0, oz: 0, qr: { x: 0, y: 0, z: 0, w: 1 }, spin: 0, rel: { x: 0, y: 0, z: 0 } }); }
    for (let k = 0; k < (cfg.floor ?? 0); k++) { const s = pool.pop(), a = this.rand.range(-Math.PI, Math.PI); s.state = 'field'; this.place(s, this.rand.range(-190, 60) * IN, this.rand.range(-70, 70) * IN, .3 + k * .02, a); }
    let k = 0; while (pool.length) this.stash(pool.pop(), this.field.doors[k++ % 4]);
    this.go(cfg.mode === 'practice' ? 'practice' : 'countdown'); this.syncSeeds();
  }
  go(phase) {
    this.phase = phase; this.clock = TIMES[phase] ?? 0; const run = phase === 'auto' || phase === 'teleop' || phase === 'practice'; for (const b of this.active ?? []) b.enabled = run;
    if (phase === 'gap') this.leave(); if (phase === 'over') this.finish(); this.emit('phase', phase);
  }
  get scoring() { return this.phase !== 'over' && this.phase !== 'countdown' && this.phase !== 'menu'; }
  get autoScoring() { return this.phase === 'auto' || this.phase === 'gap'; }
  feeding(d) { return this.mode === 'practice' ? true : this.phase === 'teleop' && this.active.some(b => b.alliance === d.alliance); }      // releases in auto cost a point, so nobody does it
  /** Nothing left to pick up on an alliance's side: the human players give scored Seeds back (1 point each). */
  starved(a) { return this.field.doors.every(d => d.alliance !== a || !d.stock.length) && !this.seeds.some(s => s.state === 'field' && s.p.z < .4); }
  add(alliance, key, pts, at) { this.score[alliance][key] += pts; this.log.push({ t: this.matchTime, alliance, key, pts }); this.emit('score', { alliance, key, pts, at }); }
  total(a) { return Object.values(this.score[a]).reduce((x, y) => x + y, 0); }
  hit(s, o) {
    const sh = s.shot; if (!sh) return; const st = sh.bot.stats; st[o.kind]++; st.far = Math.max(st.far, sh.D / IN); if (st.tLast !== null) st.cycles.push(this.time - st.tLast); st.tLast = this.time; s.shot = null; this.emit('hit', { bot: sh.bot, o, D: sh.D });
  }
  leave() {
    const inside = (x, y) => x < -216.5 || (x < -141.5 && y > 90);                                      // red alliance area from the tape lines; blue is the same turned 180 degrees
    for (const b of this.active) { const s = side(b.alliance); let out = true; for (const cx of [b.D.FACE, -b.D.FACE]) for (const cy of [b.SY, -b.SY]) { const p = b.toWorld(cx * IN, cy * IN, 0); if (inside(p.x / IN * s, p.y / IN * s)) out = false; } if (out) this.add(b.alliance, 'leave', 2, b); }
  }
  finish() { for (const b of this.active) { const pts = b.climb === 'supported' ? 10 : b.climb === 'touching' ? 2 : 0; b.barnPts = pts; if (pts) this.add(b.alliance, 'barn', pts, b); } }
  get matchTime() { return this.phase === 'auto' ? 15 - this.clock : this.phase === 'gap' ? 15 : this.phase === 'teleop' ? 150 - this.clock : this.phase === 'countdown' ? 0 : 150; }

  // ---------------------------------------------------------------- one fixed step
  step() {
    const dt = DT; this.time += dt;
    if (this.mode === 'match' && this.phase !== 'over') { const c0 = this.clock; this.clock -= dt; if (Math.ceil(c0) !== Math.ceil(this.clock)) this.emit('second', Math.ceil(this.clock)); if (this.clock <= 0) this.go({ countdown: 'auto', auto: 'gap', gap: 'teleop', teleop: 'settle', settle: 'over' }[this.phase]); }
    this.crew.step(dt); for (const [b, p] of this.pilots) if (b.enabled) p.step(b, dt, this);
    for (const b of this.active ?? []) b.step(dt);
    for (const s of this.seeds) {
      if (s.state !== 'field' && s.state !== 'inner') continue; const b = s.body; if (b.isSleeping()) continue; const v = s.v, sp = hyp(v.x, v.y, v.z);
      if (s.p.z > .11 || v.z > .4) { if (sp > .5) { const k = this.drag * sp * dt * .1588; b.applyImpulse({ x: -v.x * k, y: -v.y * k, z: -v.z * k }, false); } b.setAngularDamping(.15); }
      else { const h = hyp(v.x, v.y), k = h > .02 ? Math.min(h, .55 * dt) / h * .1588 : 0; b.applyImpulse({ x: -v.x * k, y: -v.y * k, z: 0 }, false); b.setAngularDamping(1.6); }
    }
    this.world.step(); this.syncSeeds(); this.field.step(dt); this.guard(dt);
  }
  syncSeeds() {
    for (const s of this.seeds) { if (s.state !== 'field' && s.state !== 'inner') continue; const p = s.body.translation(), q = s.body.rotation(), v = s.body.linvel(); s.pp = s.p; s.pq = s.q; s.p = { x: p.x, y: p.y, z: p.z }; s.q = { x: q.x, y: q.y, z: q.z, w: q.w }; s.v = { x: v.x, y: v.y, z: v.z }; }
  }
  /** Nothing may stay lost: bad numbers, Seeds outside the field, in dead corners or trapped under a robot all come back. */
  guard(dt) {
    const F = this.field;
    for (const s of this.seeds) {
      if (s.state !== 'field') continue; const p = s.p, xi = Math.abs(p.x) / IN, yi = Math.abs(p.y) / IN, z = p.z / IN;
      if (s.fresh > 0 && (s.fresh -= dt) <= 0) { if (this.active.some(b => hyp(p.x - b.p.x, p.y - b.p.y) < .75 && z < 20)) s.fresh = .05; else { s.fresh = 0; this.group(s, GRP.seed); } }
      if (s.shot && !s.shot.landed && this.time - s.shot.t > .3 && z < 4.5) { s.shot.landed = true; s.shot.bot.stats.miss++; this.emit('miss', s.shot.bot); }
      if (s.shot && this.time - s.shot.t > 5) s.shot = null;
      const bad = !isFinite(p.x + p.y + p.z + s.v.x + s.v.y + s.v.z), corner = (xi - 277) * .5947 + (yi - 158.5) * .8039;      // corner > 0 is behind a Barn Door
      const out = bad || z < -4 || xi > F.WX + 1 || yi > F.SY + 1.6 || (corner > 24 && z < 60) || hyp(s.v.x, s.v.y, s.v.z) > 40, slow = hyp(s.v.x, s.v.y, s.v.z) < .25;
      const dead = (Math.abs(xi - 85) < 42 && yi > F.siloY + 6 && z > 60) || (Math.abs(xi - 85) < 50 && yi > 141) || (Math.abs(xi - 85) < 39.5 && yi > F.siloY + 1 && z < 36) || (xi > F.WX - 6 && z < 60) || (z > 8 && slow && !(corner > -4));
      const pinned = this.active.some(b => { const dx = p.x - b.p.x, dy = p.y - b.p.y; if (dx * dx + dy * dy > .16) return false; const c = Math.cos(b.yaw), n = Math.sin(b.yaw); return Math.abs(c * dx + n * dy) < 13 * IN && Math.abs(c * dy - n * dx) < 14 * IN && z < 8; });
      s.idle = out ? s.idle + dt * 3 : dead || pinned ? s.idle + dt : 0; if (s.idle < 2.4 && !bad) continue;
      s.idle = 0; if (bad) s.body.setTranslation({ x: 0, y: 0, z: -9 }, true); const doors = F.doors.filter(d => this.mode === 'practice' || d.alliance === (this.active[0]?.alliance ?? 'red') || this.active.some(b => b.alliance === d.alliance));
      const d = doors.reduce((a, c) => hyp(c.x - p.x, c.y - p.y) < hyp(a.x - p.x, a.y - p.y) ? c : a, doors[0]); this.stash(s, d); this.emit('back', d);
    }
    for (const b of this.active ?? []) { b.tipT = b.up && b.up.z < .4 ? (b.tipT || 0) + dt : 0; if (b.tipT > 1.5) { b.tipT = 0; b.upright(); this.emit('upright', b); } }
    for (const b of this.active ?? []) if (!isFinite(b.p.x + b.p.y + b.p.z + b.v.x + b.w.z) || Math.abs(b.p.x) > 11 || Math.abs(b.p.y) > 6 || b.p.z < -.5 || b.p.z > 3) { b.reset({ x: -6.3 * side(b.alliance), y: 0, yaw: b.alliance === 'red' ? 0 : Math.PI }); b.enabled = true; this.emit('respawn', b); }
  }
}
export { Bot, idle };
