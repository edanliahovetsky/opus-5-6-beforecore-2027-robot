// One swerve robot: rigid body on four sprung wheels, motor and grip limits, rollers, kicker, drum, hood and ramp hooks.
import { IN, D2R, R2D, G, RPM, clamp, lerp, wrap, hyp, approach, qrot, qconj, qmul, qaxis, qslerp, yawOf, row, side } from './util.js';
import { GRP } from './fieldsim.js';

// MK5n R1 7.03:1, Kraken X60, tread friction 1.3, 0.9 on the ramp (mockup/climb.py). Weight, center of mass and inertia come from the CAD, see fit().
export const SPEC = {
  mass: 112.6 * .45359, cg: [-1.72 * IN, -1.16 * IN, 5.1 * IN], inertia: { x: 3.2, y: 2.9, z: 5.3 },
  // driver aids, each can be switched off by tune.mjs to see what it does
  aid: { hold: true, traction: true, square: true, speed: true, center: true, rock: true },
  vFree: 6000 / 7.03 / 60 * 2 * Math.PI * 2 * IN,
  driveStall: 9.37 * 7.03 / (2 * IN) * .93, driveLimit: 80 * .0194 * 7.03 / (2 * IN) * .93, supplyW: 60 * 11.5, vMax: 4.45, omMax: 9.5, muCarpet: 1.3, muRamp: .9, muSlide: .88,
  steerRate: 24, steerAcc: 650, drumJ: 14 * 2.9264e-4, drumLimit: 2 * 80 * .0194 * 1.25, drumStall: 2 * 9.37 * 1.25, drumFree: 6000 / 1.25 / RPM, hoodRate: 330, hoodAcc: 2600,
  rollerRpm: 2900, kickerRpm: 2600, laneV: 3.4, kickV: 2.6, speedNoise: .011, yawNoise: .45 * D2R
};
const DOWN = { x: 0, y: 0, z: -1 }, S = SPEC, NAMES = ['fl', 'fr', 'rl', 'rr'], RW = 2 * IN; let K_SUS, C_SUS;
/** Weight, center of mass and inertia of the finished robot from build/manifest.json. */
export function fit(man) {
  const c = man.checks ?? {}, lb = .45359, w = c.weight?.total, g = c.states?.hooks_out?.cg ?? c.states?.start?.cg, P = (man.parts ?? []).filter(p => p.lb && p.c && !/^(Field|Seed)/.test(p.path ?? '')), W = P.reduce((a, p) => a + p.lb, 0);
  if (w) S.mass = w * lb; if (g) S.cg = g.map(v => v * IN);
  if (W > 60) { const m = [0, 1, 2].map(i => P.reduce((a, p) => a + p.lb * p.c[i], 0) / W), I = [0, 1, 2].map(i => 1.18 * lb * IN * IN * P.reduce((a, p) => a + p.lb * p.c.reduce((q, v, j) => j === i ? q : q + (v - m[j]) ** 2, 0), 0)); S.inertia = { x: I[0], y: I[1], z: I[2] }; }      // 1.18: the parts' own size
  K_SUS = S.mass * G / 4 / .0032; C_SUS = 2 * .62 * Math.sqrt(K_SUS * S.mass / 4);
}
export const idle = () => ({ vx: 0, vy: 0, om: 0, heading: null, frame: 'field', slow: false, shoot: false, intake: 'auto', eject: false, hooks: false, xlock: false, target: 'silo', assist: true, manual: null, look: null, wait: false, at: null });

export class Bot {
  constructor(sim, id, alliance) {
    this.sim = sim; this.id = id; this.alliance = alliance; this.human = false; this.spread = 1; this.D = sim.man.dims; fit(sim.man); const D = this.D, R = sim.R, w = sim.world;
    this.body = w.createRigidBody(R.RigidBodyDesc.dynamic().setCanSleep(false).setAdditionalSolverIterations(2)
      .setAdditionalMassProperties(S.mass, { x: S.cg[0], y: S.cg[1], z: S.cg[2] }, S.inertia, { x: 0, y: 0, z: 0, w: 1 }));
    const add = (x0, x1, y0, y1, z0, z1, r, fr, re) => w.createCollider((r ? R.ColliderDesc.roundCuboid((x1 - x0) / 2 * IN - r, (y1 - y0) / 2 * IN - r, (z1 - z0) / 2 * IN - r, r) : R.ColliderDesc.cuboid((x1 - x0) / 2 * IN, (y1 - y0) / 2 * IN, (z1 - z0) / 2 * IN))
      .setTranslation((x0 + x1) / 2 * IN, (y0 + y1) / 2 * IN, (z0 + z1) / 2 * IN).setDensity(0).setCollisionGroups(GRP.robot).setFriction(fr).setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(re), this.body);
    const f = D.FACE, sy = D.HY + (D.FACE - D.HX), r = .014, m = D.MOUTH; this.SY = sy;
    this.bumpers = [add(-f, f, D.HY + .1, sy, 2.5, 7, r, .35, .2), add(-f, f, -sy, -D.HY - .1, 2.5, 7, r, .35, .2), add(-f, -D.HX - .1, -D.HY - .1, D.HY + .1, 2.5, 7, r, .35, .2),
      add(D.HX + .1, f, m, D.HY + .1, 2.5, 7, r, .35, .2), add(D.HX + .1, f, -D.HY - .1, -m, 2.5, 7, r, .35, .2)];
    this.solid = [...this.bumpers, add(-D.HX, 13.2, -D.HY, D.HY, 1.7, 7, 0, .15, .1), add(-13.8, 3, -7, 7, 7, 18.5, 0, .3, .3)];
    this.hookCols = [1, -1].map(s => add(-34.5, -17.5, s * 8.05 - .5, s * 8.05 + .5, 4, 8, 0, .2, .1)); this.hookCols.forEach(c => c.setEnabled(false));
    this.mod = NAMES.map((n, i) => ({ n, x: (i < 2 ? 1 : -1) * D.WX * IN, y: (i % 2 ? -1 : 1) * D.WY * IN, a: 0, w: 0, v: 0, roll: 0, load: 0, comp: 0, on: null, slip: 0 }));
    // Seed path: manifest points up to the drum, then the arc around the drum to the release point of the current hood angle
    const sp = sim.man.seed_path; this.path = sp.slice(0, 5); this.arc0 = 254; this.cum = [0];
    const a0 = [D.FW[0] + D.RHO * Math.cos(this.arc0 * D2R), D.FW[1] + D.RHO * Math.sin(this.arc0 * D2R)]; this.path.push(a0);
    for (let i = 1; i < this.path.length; i++) this.cum.push(this.cum[i - 1] + hyp(this.path[i][0] - this.path[i - 1][0], this.path[i][1] - this.path[i - 1][1]));
    this.s2 = this.cum[2]; this.s1 = this.cum[3]; this.sW = this.cum[5]; this.pitchSeeds = this.s1 - this.s2;
    { const x = (D.L1[0] + D.L2[0]) / 2, i = this.path.findIndex(p => p[0] < x), [a, b] = [this.path[i - 1], this.path[i]]; this.sHold = this.cum[i - 1] + (this.cum[i] - this.cum[i - 1]) * (a[0] - x) / (a[0] - b[0]); }      // halfway between L1 and L2 the hold stage takes over
    this.wheelShape = new R.Ball(RW); this.in = idle(); this.held = []; this.reset({ x: 0, y: 0, yaw: 0 });
  }
  reset(p) {
    const q = qaxis(0, 0, 1, p.yaw); this.body.setTranslation({ x: p.x, y: p.y, z: .002 }, true); this.body.setRotation(q, true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.p = { x: p.x, y: p.y, z: .002 }; this.q = q; this.v = { x: 0, y: 0, z: 0 }; this.w = { x: 0, y: 0, z: 0 }; this.pp = this.p; this.pq = q; this.yaw = p.yaw; this.hold = p.yaw; this.holdT = 0;
    for (const m of this.mod) Object.assign(m, { a: 0, w: 0, v: 0, load: S.mass * G / 4, comp: .0032, on: null, slip: 0 });
    this.drum = 0; this.drumSet = 0; this.hood = this.D.HOOD_MAX; this.hoodV = 0; this.hoodSet = this.D.HOOD_MAX; this.kicker = 0; this.rollers = 0;
    this.hooks = { a: this.D.HOOK_STOW, v: 0, trip: false, out: false, caught: [false, false], over: [-9, -9], load: 0 }; this.hookCols.forEach(c => c.setEnabled(false));
    this.aim = null; this.ready = false; this.since = 9; this.stable = 0; this.climb = 'none'; this.aid = null; this.relax = false; this.load = S.mass * G; this.enabled = false; this.sat = 0; this.accel = { x: 0, y: 0 }; this.lock = null; this.kind = null; this.last = null; this.why = ''; this.plan = { seed: null, spot: null, lane: null, own: false }; this.parked = this.jam = 0;
    this.stats = { shots: 0, silo: 0, door: 0, miss: 0, collected: 0, dist: 0, vmax: 0, far: 0, cycles: [], tLast: null };
  }
  /** Seed center on its path: s in inches, returns robot-frame [x, z] in inches. */
  at(s) {
    if (s >= this.sW) { const a = (this.arc0 - (s - this.sW) / this.D.RHO * R2D) * D2R; return [this.D.FW[0] + this.D.RHO * Math.cos(a), this.D.FW[1] + this.D.RHO * Math.sin(a)]; }
    let i = 1; while (i < this.cum.length - 1 && s > this.cum[i]) i++;
    const t = (s - this.cum[i - 1]) / (this.cum[i] - this.cum[i - 1]), a = this.path[i - 1], b = this.path[i]; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  }
  sEnd(th) { return this.sW + this.D.RHO * (this.arc0 - 90 - th) * D2R; }
  release(th) { const a = (90 + th) * D2R; return [this.D.FW[0] + this.D.RHO * Math.cos(a), this.D.FW[1] + this.D.RHO * Math.sin(a)]; }
  toWorld(x, y, z) { const r = qrot(this.q, x, y, z); return { x: this.p.x + r.x, y: this.p.y + r.y, z: this.p.z + r.z }; }
  velAt(r) { const w = this.w, v = this.v, c = this.com; const x = r.x - c.x, y = r.y - c.y, z = r.z - c.z; return { x: v.x + w.y * z - w.z * y, y: v.y + w.z * x - w.x * z, z: v.z + w.x * y - w.y * x }; }

  // ---------------------------------------------------------------- aiming
  /** True when the driver looks right at this opening or port. */
  seen(o) { const l = this.in.look; return l !== null && l !== undefined && Math.abs(wrap(Math.atan2(o.y - this.p.y, o.x - this.p.x) - l)) < .2; }
  /** Silo, unless a port of our own Barn Door is right in front of the robot or is what the driver looks at from close by. */
  pickKind() {
    if (this.in.shoot && this.kind && this.held.length) return this.kind; const near = (l, f) => l.reduce((m, o) => o.alliance === this.alliance && !o.tight ? Math.min(m, hyp(o.x - this.p.x, o.y - this.p.y) - (f && this.seen(o) ? .9 : 0)) : m, 99), F = this.sim.field;
    return near(F.ports, true) < (this.kind === 'door' ? 1.7 : 1.45) && near(F.openings) > 2.2 ? 'door' : 'silo';
  }
  /** Picks the opening or port, then hood, drum speed and heading from the shot tables. Leads for the robot's own motion. */
  solveAim(kind) {
    if (kind === 'auto') kind = this.kind = this.pickKind();
    const sim = this.sim, F = sim.field, list = kind === 'door' ? F.ports : F.openings, face = this.D.FACE, tab = sim.man.shots[kind]; let best = null, bc = 1e9;
    for (const o of list) {
      if (o.alliance !== this.alliance || (this.in.at && kind === 'silo' && this.in.at !== o)) continue; const dx = this.p.x - o.x, dy = this.p.y - o.y, d = hyp(dx, dy), front = dx * o.nx + dy * o.ny, off = Math.abs(Math.atan2(dx * o.ny - dy * o.nx, front));
      const c = d + (off > 1 ? 4 * (off - 1) : 0) + (o.tight ? 1.2 : 0) - (this.lock === o ? (this.in.shoot ? 9 : .5) : 0) - (this.seen(o) ? 4.5 : 0); if (c < bc) { bc = c; best = { o, d, off, front }; }
    }
    if (!best) return null; this.lock = best.o; const { o, off } = best;
    let tx = o.x, ty = o.y, r, D = best.d, th = 60;
    for (let i = 0; i < 4; i++) {
      D = hyp(tx - this.p.x, ty - this.p.y); r = row(tab, D / IN - face); th = r[1];
      const v = this.v, t = (D - this.release(th)[0] * IN) / (r[2] * Math.cos(th * D2R)) * 1.04; tx = o.x - v.x * t; ty = o.y - v.y * t;
    }
    let head = Math.atan2(ty - this.p.y, tx - this.p.x), gap = D / IN - face, lat = 0; const max = tab[tab.length - 1][0];
    if (kind === 'door') { lat = (this.p.x - o.x) * o.ny - (this.p.y - o.y) * o.nx; gap = best.front / IN - face; r = row(tab, gap); const n = Math.atan2(-o.ny, -o.nx); head = n + clamp(wrap(head - n), -.09, .09); }
    const err = wrap(head - this.yaw), rim = kind === 'silo' ? Math.max(1.2, 11 * Math.cos(off) - 4.6) : 1.4, tol = Math.atan2(rim * IN * .8, D);
    const why = gap > max + 6 ? 'too far' : off > 1.12 ? 'bad angle' : kind === 'door' && Math.abs(lat) > 1.3 * IN ? 'line up' : '';
    const ax = tx - this.p.x, ay = ty - this.p.y, turn = kind === 'silo' ? (ay * this.v.x - ax * this.v.y) / (ax * ax + ay * ay + .1) : 0;            // heading rate needed to stay on target while driving
    return { o, kind, D, gap, off, head, err, tol, turn, th: r[1], v: r[2], rpm: r[3], lat, why };
  }

  // ---------------------------------------------------------------- one physics step
  step(dt) {
    const sim = this.sim, b = this.body, D = this.D, I = this.enabled ? this.in : idle(), st = this.stats;
    this.pp = this.p; this.pq = this.q; const p = b.translation(), q = b.rotation(); this.p = { x: p.x, y: p.y, z: p.z }; this.q = { x: q.x, y: q.y, z: q.z, w: q.w };
    const v = b.linvel(), w = b.angvel(); this.accel = { x: lerp(this.accel.x, (v.x - this.v.x) / dt, .2), y: lerp(this.accel.y, (v.y - this.v.y) / dt, .2) }; this.v = { x: v.x, y: v.y, z: v.z }; this.w = { x: w.x, y: w.y, z: w.z };
    const c = b.worldCom(); this.com = { x: c.x, y: c.y, z: c.z }; this.yaw = yawOf(this.q); const up = qrot(this.q, 0, 0, 1); this.up = up;
    const spd = hyp(v.x, v.y); st.dist += spd * dt; st.vmax = Math.max(st.vmax, spd);
    this.aim = this.solveAim(I.target); const A = this.aim;

    // driver command -> chassis speeds in the robot frame
    let cx = I.vx, cy = I.vy; const n = hyp(cx, cy); if (n > 1) { cx /= n; cy /= n; }
    const k = S.vMax * (I.slow ? .35 : 1), cyaw = Math.cos(this.yaw), syaw = Math.sin(this.yaw); cx *= k; cy *= k;
    if (I.frame === 'field') { const s = I.raw ? 1 : side(this.alliance); cx *= s; cy *= s; } else [cx, cy] = [cx * cyaw - cy * syaw, cx * syaw + cy * cyaw];
    let om = I.om * S.omMax * (I.slow ? .45 : 1), goal = I.heading; const aiming = I.shoot && I.assist && this.held.length && A && !I.manual;
    if (aiming) { goal = A.head; if (A.kind === 'door' && A.gap < 60 && Math.abs(A.lat) < 1.1) { const t = clamp(-A.lat * 7, -1.4, 1.4), cur = cx * A.o.ny - cy * A.o.nx; cx += (t - cur) * A.o.ny; cy -= (t - cur) * A.o.nx; } }
    const aid = aiming ? null : this.climbAid(dt, I, cx, cy); this.aid = aid; if (aid) { cx = aid.x; cy = aid.y; if (aid.head !== null) goal = aid.head; }
    if (Math.abs(I.om) > .02 && !aiming && !(aid && aid.head !== null)) { goal = null; this.holdT = .22; this.hold = this.yaw; }
    else if (goal === null) { if ((this.holdT -= dt) > 0) { this.hold = this.yaw; om = 0; } else goal = this.hold; }
    // while coasting to a stop the wheels stay straight: turning them for a small heading error would twist the robot
    if (goal !== null) { const e = wrap(goal - this.yaw); om = Math.sign(e) * Math.min(11 * Math.abs(e), Math.sqrt(2 * 30 * Math.abs(e)), I.omMax ?? S.omMax); if (aiming) om += A.turn; else if (Math.abs(e) < .006 || (I.heading === null && !aid && hyp(cx, cy) < .05 && hyp(this.v.x, this.v.y) > .25 && Math.abs(e) < .26)) om = 0; if (I.heading !== null || aiming || aid) this.hold = this.yaw; }
    let fx = cx * cyaw + cy * syaw, fy = -cx * syaw + cy * cyaw;                      // field -> robot
    { const h = -om * dt, ch = Math.cos(h), sh = Math.sin(h); [fx, fy] = [fx * ch - fy * sh, fx * sh + fy * ch]; }      // turning while translating: small lead so the path stays straight
    const still = hyp(fx, fy) < .03 && Math.abs(om) < .04; let top = 0; const want = this.mod.map(m => { const x = fx - om * m.y, y = fy + om * m.x, s = hyp(x, y); top = Math.max(top, s); return { a: Math.atan2(y, x), s }; });
    const scale = top > S.vMax ? S.vMax / top : 1, held = Math.max(this.load, S.mass * G * .6); let sat = 0, load = 0;

    const flat = Math.abs(p.x) < 7.05;                                                  // far from both Barns there is only flat carpet: no need to ask the physics engine
    this.mod.forEach((m, i) => {
      let a = want[i].a, s = want[i].s * scale;
      if (I.xlock && still) { a = Math.atan2(m.y, m.x); s = 0; } else if (still) { a = m.a; s = 0; }
      let e = wrap(a - m.a); if (Math.abs(e) > Math.PI / 2) { e = wrap(e + Math.PI); s = -s; }
      const wt = this.enabled ? clamp(e * 45, -S.steerRate, S.steerRate) : 0; m.w = approach(m.w, wt, S.steerAcc * dt); m.a = wrap(m.a + m.w * dt); s *= Math.max(0, Math.cos(e)) ** 1.5;
      // suspension: sweep a wheel-size ball down from above
      const o = this.toWorld(m.x, m.y, RW + .05), h = flat ? up.z > .3 && o.z - RW < .08 * up.z ? { time_of_impact: Math.max(0, (o.z - RW) / up.z), normal2: DOWN, collider: sim.field.carpet } : null : sim.world.castShape(o, { x: 0, y: 0, z: 0, w: 1 }, { x: -up.x, y: -up.y, z: -up.z }, this.wheelShape, 0, .08, true, undefined, GRP.wheel);
      m.on = null; m.load = 0; m.slip = 0; const zc = h ? .05 + RW - h.time_of_impact : -1, comp = h ? zc - RW + .0032 : -1;
      if (comp > 0) {
        const nx = -h.normal2.x, ny = -h.normal2.y, nz = -h.normal2.z, cp = { x: o.x - up.x * h.time_of_impact - nx * RW, y: o.y - up.y * h.time_of_impact - ny * RW, z: o.z - up.z * h.time_of_impact - nz * RW }, vc = this.velAt(cp);
        const vn = vc.x * nx + vc.y * ny + vc.z * nz, N = clamp(K_SUS * comp - C_SUS * vn, 0, S.mass * G * 2.5); m.load = N; m.on = h.collider.handle === sim.field.carpet.handle ? 'carpet' : 'barn'; load += N;
        const d = qrot(this.q, Math.cos(m.a), Math.sin(m.a), 0), dn = d.x * nx + d.y * ny + d.z * nz; let ux = d.x - dn * nx, uy = d.y - dn * ny, uz = d.z - dn * nz; const L = 1 / (hyp(ux, uy, uz) || 1); ux *= L; uy *= L; uz *= L;
        const lx = ny * uz - nz * uy, ly = nz * ux - nx * uz, lz = nx * uy - ny * ux, vl = vc.x * ux + vc.y * uy + vc.z * uz, vs = vc.x * lx + vc.y * ly + vc.z * lz; m.v = vl;
        const ks = S.mass / 4 / dt, part = S.mass * G * Math.min(.6, N / held); let F;      // part: this wheel's share of the weight
        if (this.enabled) { const lim = Math.min(S.driveLimit, S.supplyW / Math.max(.4, Math.abs(vl))), volt = S.driveStall; F = clamp((s - vl) * ks * .3 + (S.aid.hold && !this.relax ? part * uz : 0), -lim, lim); F = clamp(F, volt * (-1 - vl / S.vFree), volt * (1 - vl / S.vFree)); }
        else F = -vl * S.driveStall / S.vFree;                                       // motors in brake mode, no power
        let T = -vs * ks * .4 + (S.aid.hold ? part * lz : 0); const mu = m.on === 'carpet' ? S.muCarpet : S.muRamp, cap = mu * N;
        // slip control: a wheel never gets more drive than its grip leaves after holding the robot sideways
        if (S.aid.traction && this.enabled) { T = clamp(T, -cap, cap); const room = .97 * Math.sqrt(Math.max(0, cap * cap - T * T)); m.limit = Math.abs(F) > room; F = clamp(F, -room, room); }
        const f = hyp(F, T); if (f > cap * 1.0001) { const g = cap * (f > cap * 1.35 ? S.muSlide : 1) / f; F *= g; T *= g; m.slip = Math.min(1, f / cap - 1); }
        sat = Math.max(sat, m.slip); const J = dt;
        b.applyImpulseAtPoint({ x: (nx * N + ux * F + lx * T) * J, y: (ny * N + uy * F + ly * T) * J, z: (nz * N + uz * F + lz * T) * J }, cp, true);
        m.roll += (vl + clamp(s - vl, -2, 2) * m.slip * .5) * dt / RW;
      } else { m.v = lerp(m.v, s, .1); m.roll += m.v * dt / RW; }
      m.comp = comp;
    });
    this.sat = lerp(this.sat, sat, .1); this.load = load;
    // beached on a Barn corner with no wheel loaded: a light push along the stick frees it, as a real robot would rock itself off
    if (this.enabled && !aid && load < S.mass * G * .12 && hyp(cx, cy) > .4 && spd < .5) this.beach = Math.min(1, (this.beach || 0) + dt * 2); else this.beach = 0;
    if (this.beach > .3) { const h = S.mass * 7 * this.beach * dt / hyp(cx, cy); b.applyImpulse({ x: cx * h, y: cy * h, z: S.mass * 2 * dt }, true); }
    this.mechanisms(dt, I, A); this.climbing(dt, I); this.seeds(dt, I, A);
  }

  /**
   * Climb help, the way a real robot would do it with its gyro and wheel encoders: square up before the bumper touches the ramp, hold one speed, stay on the flat part,
   * stop at the top and wait for the hooks, then settle back onto them. Takes and returns field speeds in m/s; null means the driver has the robot.
   * Works while the driver pushes toward the wall with the back of the robot, or rests on the ramp.
   */
  climbAid(dt, I, cx, cy) {
    const bn = this.sim.field.barns[this.alliance], H = this.hooks, hd = bn.dir > 0 ? 0 : Math.PI, u = bn.dir * (bn.foot - this.p.x / IN), y = this.p.y / IN, err = wrap(hd - this.yaw), e = Math.abs(err), A = S.aid; this.relax = false;      // u: inches the robot's center is past the foot of the ramp
    const push = -bn.dir * cx, on = this.up.z < .985 && u > -20 && Math.abs(y) < 100, n = hyp(cx, cy), idleStick = n < .06, edge = bn.half - 14; if (!on && u < -90 || Math.abs(y) > bn.half + 22) { this.rock = 0; return null; }
    if (H.caught[0] && H.caught[1]) {                                                     // both hooks are over the top edge: roll back until they carry the robot, then let go of the wheels
      const slack = Math.max(H.over[0], H.over[1]); this.relax = slack < .06; return { x: slack > .06 ? bn.dir * clamp(slack * .5, .12, .35) : 0, y: 0, head: this.relax ? null : hd, phase: 'hang' };
    }
    if (on && idleStick && e < 1) return { x: 0, y: 0, head: A.square ? hd : null, phase: 'hold' };
    if (push < .12 || push < Math.abs(cy) * .7 || (e > 1.25 && !(H.out || H.trip))) { this.rock = 0; return null; }
    if (e > .6 && u > -36 && A.square) return { x: bn.dir * 1.3, y: 0, head: u > -28 ? this.yaw : hd, phase: 'turn' };           // wrong way round on or at the ramp: come off it first
    const touch = -13.8 - u, top = 14.4; let v = A.speed ? 1.5 : push;                     // touch: inches until the bumper reaches the ramp; top: hooks are past the edge here
    if (A.speed && touch > 0) v = Math.min(Math.max(push, 1.7), Math.sqrt(1.7 * 1.7 + 2 * 5 * touch * IN)); if (A.square && touch > 0 && e > .05) v = Math.min(v, Math.max(.0, touch - 3) * IN / (.12 + e * .55));
    const off = Math.abs(y) - edge; let side = clamp(cy, -.5, .5); if (!A.center) side = cy; else if (off > 0) { side = -Math.sign(y) * clamp(off * .09, .12, 1.3); if (touch > 0) v = Math.min(v, Math.max(0, touch - 3) * IN / (.1 + off * IN / 1)); } else if (touch < 0) side = clamp(cy, -.2, .2);
    if (A.speed && u > top - 14) v = Math.min(v, Math.sqrt(2 * 3 * Math.max(0, top - u) * IN)); if (A.speed && u > top + .4) v = -.25;
    // stopped where the front bumper drags on the carpet: the ramp has too little grip to start again there, so back off and take a run at it
    if (A.rock) { const stuck = u > -16 && u < 12 && Math.abs(this.v.x) < .1 && !(this.rock > 0); this.still = stuck ? (this.still || 0) + dt : 0; if (this.still > .3) { this.rock = 1.2; this.still = 0; } if (this.rock > 0) { this.rock = u < -34 ? 0 : this.rock - dt; v = -1.6; } else if (u > -40 && touch > 0 && push > 0) v = Math.min(v, 1.9); }
    return { x: -bn.dir * v, y: side, head: A.square ? hd : null, phase: u > top - 2 ? 'top' : 'up' };
  }

  mechanisms(dt, I, A) {
    const man = I.manual, D = this.D, H = this.hooks; let rpm = 0, th = this.hoodSet;
    if (man) { rpm = man.spin || I.shoot ? man.rpm : 0; th = man.hood; }
    else if (A && this.held.length) { const near = A.gap < 170; rpm = I.shoot ? A.rpm : near && this.enabled ? Math.min(1500, A.rpm * .75) : 0; if (near) th = A.th; } else if (this.since > .4) th = D.HOOD_MAX;
    if (!this.enabled) rpm = 0; if (H.trip) th = D.HOOD_TRIP; this.hoodSet = th;
    // drum: two X60 at 80 A, belt 1.25:1, 14 lb-in2 on the shaft
    this.drumSet = rpm; const W = rpm / RPM, w = this.drum, lim = Math.min(S.drumLimit, S.drumStall * Math.max(0, 1 - w / S.drumFree)); this.drum = Math.max(0, w + (rpm ? clamp((W - w) * .16, -lim * .5, lim) : -.12 - w * .0012) / S.drumJ * dt);
    // hood: trapezoid profile
    if (this.enabled) { const e = th - this.hood, vt = Math.sign(e) * Math.min(S.hoodRate, Math.sqrt(2 * S.hoodAcc * .8 * Math.abs(e)), Math.abs(e) * 40); this.hoodV = approach(this.hoodV, vt, S.hoodAcc * dt); this.hood += this.hoodV * dt; }
    const room = this.held.length < 2 && I.intake !== 'off', on = this.enabled && (room || I.eject || this.feeding || this.held.some((s, i) => s.s < (i ? this.s2 : this.s1) - .3));
    // two stages: the intake stage (R1, R2, L1) runs whenever there is room; the hold stage (L2, kicker) only until Seed 1 is parked, so it never rubs a parked Seed
    const hold = this.enabled && !!this.held[0] && this.held[0].s < this.s1 - .02;
    this.rollers = approach(this.rollers, on ? (I.eject ? -1 : 1) * S.rollerRpm : 0, 16000 * dt); this.kicker = approach(this.kicker, !this.enabled ? 0 : I.eject ? -S.rollerRpm : this.feeding ? S.kickerRpm : hold ? S.rollerRpm : 0, 26000 * dt); this.ejecting = I.eject && this.enabled;
    this.intaking = this.enabled && room && !I.eject && this.rollers > S.rollerRpm * .5;
  }

  seeds(dt, I, A) {
    const sim = this.sim, D = this.D, held = this.held; this.since += dt;
    // ready to fire?
    const man = I.manual, W = this.drumSet / RPM, spun = this.drumSet > 0 && Math.abs(this.drum - W) < W * .016, hoodOk = Math.abs(this.hood - this.hoodSet) < .6 && !this.hooks.trip;
    const flat = this.up.z > .985, aimed = man || !I.assist || (A && Math.abs(A.err) < A.tol && Math.abs(this.w.z - A.turn) < 1.2), loaded = held.length && held[0].s > this.s1 - .4; this.why = !held.length ? 'no Seed' : man ? '' : A ? A.why : '';
    this.stable = spun && hoodOk && aimed && flat && loaded && !I.wait && (man || !A.why) ? this.stable + dt : 0; this.ready = this.stable > .03;
    if (this.enabled && I.shoot && this.ready && !this.feeding && this.since > .16) { this.feeding = held[0]; this.stable = 0; }
    if (this.feeding && !held.includes(this.feeding)) this.feeding = null;
    // held Seeds move along the path
    const end = this.sEnd(this.hood), lane = S.laneV / IN * this.rollers / S.rollerRpm, pull = S.laneV / IN * this.kicker / S.rollerRpm;
    for (let i = 0; i < held.length; i++) {
      const h = held[i]; let vt = 0;
      if (h === this.feeding) { const ve = this.drum * D.DRUM_R * IN * sim.man.shots.exit_ratio / IN; vt = h.s < this.sW ? S.kickV / IN : lerp(S.kickV / IN, ve, clamp((h.s - this.sW) / (end - this.sW) * 1.3, 0, 1)); h.v = vt; h.s += vt * dt; if (h.s >= end) { this.fire(h, end); i--; continue; } }
      else if (this.ejecting) { h.v = h.s > this.sHold ? pull : lane; h.s += h.v * dt; const front = i + 1 < held.length ? held[i + 1].s + this.pitchSeeds : -99; h.s = Math.max(h.s, front); if (this.path[0][0] - h.s > 17.6) { this.drop(h); i--; continue; } }
      else { const stop = i ? Math.min(this.s2, held[i - 1].s - this.pitchSeeds) : this.s1; if (h.s < stop) { h.v = Math.max(h.s > this.sHold ? pull : lane, 0); h.s = Math.min(stop, h.s + h.v * dt); } else { h.v = 0; if (h.s > stop + .5) h.s = stop; } }
      const mv = Math.abs(h.v) * dt; h.oy *= Math.exp(-mv / 2.4); h.oz *= Math.exp(-mv / 1.6); h.spin += h.v * dt / 2.825 * (h.s > this.sW ? -1 : 1); const ax = qrot(h.qr, 0, 1, 0), tq = qmul(qaxis(0, 1, 0, h.spin), ax.y < 0 ? qaxis(0, 0, 1, Math.PI) : { x: 0, y: 0, z: 0, w: 1 }); h.qr = qslerp(h.qr, tq, 1 - Math.exp(-mv / 2));
      const [x, z] = this.at(h.s); h.rel = { x: x * IN, y: h.oy * IN, z: (z + h.oz) * IN };
      const s = h.seed; s.pp = s.p; s.pq = s.q; s.p = this.toWorld(h.rel.x, h.rel.y, h.rel.z); s.q = qmul(this.q, h.qr); s.v = { ...this.v };
    }
    // pick up what touches the front roller
    if (this.intaking && held.length < 2 && (!held.length || held[held.length - 1].s > this.s2 - 7)) for (const s of sim.seeds) {
      if (s.state !== 'field' || s.fresh > 0) continue; const dx = s.p.x - this.p.x, dy = s.p.y - this.p.y; if (dx * dx + dy * dy > .4) continue;
      const r = qrot(qconj(this.q), dx, dy, s.p.z - this.p.z), x = r.x / IN, y = r.y / IN, z = r.z / IN; if (x > 16.4 || x < 11 || Math.abs(y) > 7.8 || z > 5.2) continue;
      const s0 = this.path[0][0] - x, h = { seed: s, s: s0, v: 0, oy: y, oz: z - this.at(s0)[1], qr: qmul(qconj(this.q), s.q), spin: 0, rel: r };
      s.state = 'held'; s.where = this; s.shot = null; s.body.setEnabled(false); held.push(h); this.stats.collected++; sim.emit('intake', this); break;
    }
  }
  free(h) { this.held.splice(this.held.indexOf(h), 1); if (this.feeding === h) this.feeding = null; const s = h.seed; s.state = 'field'; s.where = null; s.body.setEnabled(true); return s; }
  drop(h) { const s = this.free(h), d = qrot(this.q, 1, 0, 0); this.sim.place(s, s.p.x, s.p.y, Math.max(s.p.z, .073), 0, s.q); s.body.setLinvel({ x: this.v.x + d.x * 1.6, y: this.v.y + d.y * 1.6, z: 0 }, true); s.fresh = .5; }
  fire(h, end) {
    const sim = this.sim, D = this.D, s = this.free(h), wild = this.spread, th = this.hood + sim.rand.gauss() * .35 * wild, w = this.drum, v = w * D.DRUM_R * IN * sim.man.shots.exit_ratio * (1 + sim.rand.gauss() * S.speedNoise * wild), [x, z] = this.release(this.hood);
    const yaw = sim.rand.gauss() * S.yawNoise * wild, ct = Math.cos(th * D2R), dir = qrot(this.q, ct * Math.cos(yaw), ct * Math.sin(yaw), Math.sin(th * D2R)), p = this.toWorld(x * IN, h.oy * IN, z * IN), vr = this.velAt(p);
    sim.place(s, p.x, p.y, p.z, 0, qmul(this.q, h.qr)); s.body.setLinvel({ x: vr.x + dir.x * v, y: vr.y + dir.y * v, z: vr.z + dir.z * v + G * sim.world.timestep / 8 }, true);
    const sp = qrot(this.q, 0, -1, 0), sr = v / (2.825 * IN) * .55; s.body.setAngvel({ x: sp.x * sr + sim.rand.gauss() * .8, y: sp.y * sr + sim.rand.gauss() * .8, z: sp.z * sr + sim.rand.gauss() * .8 }, true);
    s.fresh = .45; sim.group(s, GRP.fresh); s.shot = { bot: this, t: sim.time, D: this.aim ? this.aim.D : 0, kind: this.aim?.kind, landed: false }; this.stats.shots++; this.last = { t: sim.time, v, th: this.hood, rpm: w * RPM };
    this.drum = Math.sqrt(Math.max(0, w * w - 2 * 1.5 * .1588 * v * v / S.drumJ)); this.since = 0; const f = dir, imp = .1588 * v; this.body.applyImpulseAtPoint({ x: -f.x * imp, y: -f.y * imp, z: -f.z * imp }, p, true); sim.emit('shot', { bot: this, v });
  }

  // ---------------------------------------------------------------- hooks and Barn
  climbing(dt, I) {
    const sim = this.sim, H = this.hooks, D = this.D, F = sim.field.F, bn = sim.field.barns[this.alliance];
    if (I.hooks && !H.out && !H.trip) { H.trip = true; sim.emit('trip', this); }
    if (H.trip && this.hood < 9) { H.trip = false; H.out = true; H.v = 60; sim.emit('hooks', this); }
    const px = this.p.x / IN, py = this.p.y / IN, atBarn = bn.dir * (px - bn.foot) < 40 && Math.abs(py) < 120;
    if (H.out) {
      // springs swing the arms over; near the ramp the slider rides on its surface
      H.v += (900 - H.v * 2.2) * dt * 4; let a = H.a + H.v * dt; let stop = 0;
      if (atBarn && a > -80 && !H.caught[0] && !H.caught[1]) for (let i = 0; i < 24; i++) { const c = Math.cos(stop * D2R), s = Math.sin(stop * D2R), rx = D.RIDGE[0] - D.HPIV[0], rz = D.RIDGE[1] - D.HPIV[1], t = this.toWorld((D.HPIV[0] + rx * c - rz * s) * IN, 0, (D.HPIV[1] + rx * s + rz * c) * IN); if (t.z / IN >= sim.field.terrain(t.x / IN, t.y / IN) - .05) break; stop -= 1.5; }
      if (a >= stop) { if (H.v > 90 && a - H.v * dt < stop) sim.emit('hookstop', this); a = stop; H.v = H.v > 90 ? -H.v * .22 : 0; } H.a = a;
      const use = !atBarn && H.a > -30; if (this.hookCols[0].isEnabled() !== use) this.hookCols.forEach(c => c.setEnabled(use));
      if (H.a > -8 && this.up.z < .97) for (let k = 0; k < 2; k++) {
        const y = (k ? -1 : 1) * 8.05, tip = this.toWorld(D.RIDGE[0] * IN, y * IN, 0), e = { x: bn.x * IN - this.p.x, y: tip.y - this.p.y, z: F.BARN_H * IN - this.p.z }, r = qrot(qconj(this.q), e.x, e.y, e.z), over = r.x / IN - D.RIDGE[0];   // + when the hook is past the top edge
        H.over[k] = over; if (!H.caught[k]) { if (over > .15 && Math.abs(tip.y) < bn.half * IN && Math.abs(r.z / IN) < 2.5 && H.a > -4) { H.caught[k] = true; sim.emit('caught', this); } continue; }
        if (over < 0) { const dir = qrot(this.q, -1, 0, 0), vv = this.velAt(tip), u = vv.x * dir.x + vv.y * dir.y + vv.z * dir.z, f = clamp(-over * IN * 45000 - u * 1500, 0, 4000); this.body.applyImpulseAtPoint({ x: dir.x * f * dt, y: dir.y * f * dt, z: dir.z * f * dt }, tip, true); H.load = f; }
        if (over < -4 || r.z / IN < -6) H.caught[k] = false;
      }
      if (this.up.z > .985) H.caught[0] = H.caught[1] = false;
    } else { H.a = D.HOOK_STOW; }
    // status for scoring: is anything on the Barn, is anything still on the carpet?
    let barn = this.mod.some(m => m.on === 'barn') || H.caught.some(Boolean), floor = this.mod.some(m => m.on === 'carpet');
    if (!barn && atBarn) for (const c of this.solid) sim.world.contactPair(c, bn.collider, m => { if (m.numContacts() > 0) barn = true; });
    if (barn && !floor) for (const x of [D.FACE, -D.FACE]) for (const y of [this.SY, -this.SY]) if (this.toWorld((x - Math.sign(x) * .3) * IN, y * IN, 2.62 * IN).z < .004) floor = true;
    this.climb = barn ? floor ? 'touching' : 'supported' : 'none';
  }
  /** Practice only: puts the hooks back in their latch, which on the real robot is a hand lever. */
  latch() { Object.assign(this.hooks, { a: this.D.HOOK_STOW, v: 0, trip: false, out: false, caught: [false, false], over: [-9, -9], load: 0 }); this.hookCols.forEach(c => c.setEnabled(false)); this.relax = false; }
  upright() { const y = this.yaw; this.body.setTranslation({ x: this.p.x, y: this.p.y, z: .05 + sim_terrain(this) }, true); this.body.setRotation(qaxis(0, 0, 1, y), true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }
}
const sim_terrain = b => b.sim.field.terrain(b.p.x / IN, b.p.y / IN) * IN;
