// Field: collision shapes, Silo and Barn Door sensors, trapdoors, human players. Geometry follows robot/field.py; numbers come from manifest.field.
import { IN, D2R, G, clamp, qaxis, qmul, hyp, other } from './util.js';

// collision groups
const g = (m, f) => ((m << 16) | f) >>> 0;
export const B = { CARPET: 1, FIELD: 2, ROBOT: 4, SEED: 8, INNER: 16, FLAP: 32, BOTWALL: 64, BARN: 128 };
export const GRP = {
  carpet: g(B.CARPET, B.ROBOT | B.SEED | B.INNER), field: g(B.FIELD, B.SEED | B.INNER), flap: g(B.FLAP, B.INNER), botwall: g(B.BOTWALL, B.ROBOT), barn: g(B.BARN, B.ROBOT | B.SEED | B.INNER),
  robot: g(B.ROBOT, B.CARPET | B.BOTWALL | B.BARN | B.SEED | B.ROBOT), seed: g(B.SEED, B.CARPET | B.FIELD | B.BARN | B.ROBOT | B.SEED | B.INNER),
  fresh: g(B.SEED, B.CARPET | B.FIELD | B.BARN | B.SEED | B.INNER), inner: g(B.INNER, B.CARPET | B.FIELD | B.BARN | B.SEED | B.INNER | B.FLAP), wheel: g(B.ROBOT, B.CARPET | B.BARN), exit: g(B.FIELD, B.SEED)
};
export const RELEASE_MIN = 10, RELEASE_MAX = 12;          // manual 5.3: "typically 10-12, number can change"

export class FieldSim {
  constructor(sim) {
    this.sim = sim; const F = this.F = sim.man.field, R = sim.R, w = sim.world;
    this.WX = F.FIELD_L / 2; this.SY = F.FIELD_W / 2;
    this.doorA = [277, this.SY]; this.doorB = [this.WX, 107.8];                      // corner wall ends, robot/field.py
    this.doorLen = hyp(this.doorB[0] - this.doorA[0], this.doorB[1] - this.doorA[1]);
    this.doorAng = Math.atan2(this.doorA[1] - this.doorB[1], this.doorB[0] - this.doorA[0]);
    this.portOff = .3 * this.doorLen; this.siloY = this.SY - F.SILO_GUARD_GAP - F.SILO_D;
    const add = (desc, grp, x, y, z, rot, fr = .5, re = .25) => {
      desc.setTranslation(x * IN, y * IN, z * IN).setCollisionGroups(grp).setFriction(fr).setRestitution(re); if (rot) desc.setRotation(rot); return w.createCollider(desc);
    };
    this.at = (fx, fy, rz) => {                                                      // places boxes given in a local frame (inches)
      const c = Math.cos(rz), s = Math.sin(rz), q = qaxis(0, 0, 1, rz), W = (x, y) => [fx + c * x - s * y, fy + s * x + c * y];
      return {
        W, rz, L: (x, y) => [c * (x - fx) + s * (y - fy), -s * (x - fx) + c * (y - fy)],
        box: (x0, x1, y0, y1, z0, z1, grp = GRP.field, tilt = 0, fr, re) => add(R.ColliderDesc.cuboid((x1 - x0) / 2 * IN, (y1 - y0) / 2 * IN, (z1 - z0) / 2 * IN), grp, ...W((x0 + x1) / 2, (y0 + y1) / 2), (z0 + z1) / 2, tilt ? qmul(q, qaxis(1, 0, 0, tilt)) : q, fr, re),
        hull: (pts, grp = GRP.field, fr, re) => { const a = []; for (const [x, y, z] of pts) { const [X, Y] = W(x, y); a.push(X * IN, Y * IN, z * IN); } return add(R.ColliderDesc.convexHull(new Float32Array(a)), grp, 0, 0, 0, null, fr, re); }
      };
    };
    const o = this.at(0, 0, 0);
    this.carpet = o.box(-900, 900, -700, 700, -40, 0, GRP.carpet, 0, .9, .45);
    // perimeter: thick walls for robots, true walls for Seeds
    for (const s of [1, -1]) {
      const y = this.SY, x = this.WX, yy = (a, b) => s > 0 ? [a, b] : [-b, -a];
      o.box(-360, 360, ...yy(y, y + 40), 0, 60, GRP.botwall, 0, .3, .15); o.box(-277, 277, ...yy(y, y + 1.5), 0, 20);
      o.box(...yy(x, x + 40), -170, 170, 0, 80, GRP.botwall, 0, .3, .15); o.box(...yy(x, x + 2), -107.8, 107.8, 0, 79.5);
    }
    this.barns = {}; for (const a of ['red', 'blue']) this.barns[a] = this.barn(a);
    this.silos = [this.silo(1), this.silo(-1)];
    this.openings = this.silos.flatMap(s => s.openings);
    this.doors = [[-1, 1], [-1, -1], [1, 1], [1, -1]].map(([sx, sy]) => this.door(sx, sy));
    this.ports = this.doors.flatMap(d => d.ports);
  }
  /** Ramp surface height at a field point, inches. */
  terrain(x, y) {
    const F = this.F, u = this.WX - F.BARN_GAP - Math.abs(x), hw = F.BARN_W / 2, fw = F.BARN_FLAT_W / 2; y = Math.abs(y);
    if (u < 0 || u > F.BARN_D || y > hw) return 0;
    return clamp(Math.min(F.BARN_H * (1 - u / F.BARN_D), F.BARN_H * (hw - y) / (hw - fw) - F.BARN_H * u / F.BARN_D), 0, F.BARN_H);
  }
  barn(alliance) {
    const F = this.F, hw = F.BARN_W / 2, fw = F.BARN_FLAT_W / 2, s = alliance === 'red' ? 0 : Math.PI, x = this.WX - F.BARN_GAP;
    const f = this.at(alliance === 'red' ? -x : x, 0, s);
    const c = f.hull([[0, -hw, 0], [0, hw, 0], [F.BARN_D, fw, 0], [F.BARN_D, -fw, 0], [0, -fw, F.BARN_H], [0, fw, F.BARN_H]], GRP.barn, .35, .1);
    return { alliance, collider: c, x: alliance === 'red' ? -x : x, foot: alliance === 'red' ? -x + F.BARN_D : x - F.BARN_D, half: fw, dir: alliance === 'red' ? 1 : -1 };
  }
  silo(sg) {
    const F = this.F, w = F.SILO_W / 2, h = F.SILO_H, d = F.SILO_D, t = F.SILO_T, hz = F.SILO_HOLE_Z, hy = F.SILO_HOLE_Y, r = F.SILO_HOLE_D / 2, [ew, eh] = F.SILO_EXIT, exc = w - t - 1.5 - ew / 2;
    const fr = this.at(sg * F.SILO_X, sg * this.siloY, sg > 0 ? 0 : Math.PI), q = 13;
    // front wall with two round openings and two floor exits
    fr.box(-(exc - ew / 2), exc - ew / 2, 0, t, 0, eh); for (const s of [1, -1]) fr.box(...(s > 0 ? [exc + ew / 2, w] : [-w, -exc - ew / 2]), 0, t, 0, eh);
    fr.box(-w, w, 0, t, eh, hz - q); fr.box(-w, w, 0, t, hz + q, h); fr.box(-(hy - q), hy - q, 0, t, hz - q, hz + q);
    for (const s of [1, -1]) {
      fr.box(...(s > 0 ? [hy + q, w] : [-w, -hy - q]), 0, t, hz - q, hz + q);
      for (let i = 0; i < 24; i++) {                                                 // ring between the round opening and a square
        const p = a => { const c = Math.cos(a), n = Math.sin(a), k = q / Math.max(Math.abs(c), Math.abs(n)); return [[s * hy + r * c, hz + r * n], [s * hy + k * c, hz + k * n]]; };
        const a = p(i * Math.PI / 12), b = p((i + 1) * Math.PI / 12);
        fr.hull([...a, ...b].flatMap(([x, z]) => [[x, 0, z], [x, t, z]]), GRP.field, .4, .35);
      }
    }
    fr.box(-w, w, d - t, d, 0, h); fr.box(-w, -w + t, 0, d, 0, h); fr.box(w - t, w, 0, d, 0, h); fr.box(-w, w, 0, d, h - t, h); fr.box(-1, 1, t, d - t, 38, h - t);
    fr.box(-w + t, w - t, d / 2 - (d - 2 * t) * .525, d / 2 + (d - 2 * t) * .525, 7.25, 7.75, GRP.field, 24 * D2R, .15, .1);              // release ramp
    fr.hull([[-exc + ew / 2, t, 0], [exc - ew / 2, t, 0], [0, 27, 0], [-exc + ew / 2, t, 30], [exc - ew / 2, t, 30], [0, 27, 30]], GRP.field, .1, .2);   // splitter toward the two exits
    fr.box(-w, w, 0, d, 0, h, GRP.botwall, 0, .3, .15); fr.box(-w, w, 0, t, 0, eh, GRP.exit);          // Seeds leave through the exits but cannot be pushed back in
    const openings = [1, -1].map(s => {
      const [x, y] = fr.W(s * hy, 0), alliance = s * sg > 0 ? 'blue' : 'red';
      const door = fr.box(s * 20 - 18.7, s * 20 + 18.7, t + .2, d - t - .2, 38, 40), flap = fr.box(s * hy - q, s * hy + q, t, t + 1, hz - q, hz + q, GRP.flap);
      return { kind: 'silo', alliance, silo: sg > 0 ? 'blue' : 'red', name: (alliance === (sg > 0 ? 'blue' : 'red')) ? 'Near Silo' : 'Far Silo', s, fr, x: x * IN, y: y * IN, z: hz * IN, nx: 0, ny: -sg, door, flap, seeds: [], count: 0, need: 11, open: 0, wait: 0, trap: 0, total: 0, releases: 0 };
    });
    return { sg, fr, openings };
  }
  door(sx, sy) {
    const F = this.F, L = this.doorLen / 2, a = this.doorAng, cx = (this.doorA[0] + this.doorB[0]) / 2, cy = (this.doorA[1] + this.doorB[1]) / 2;
    const rz = sx > 0 ? (sy > 0 ? -a : Math.PI + a) : (sy > 0 ? a : Math.PI - a), fr = this.at(sx * cx, sy * cy, rz), P = this.portOff, pw = F.PORT_W / 2, z0 = F.PORT_Z, z1 = z0 + F.PORT_H, T = 2, cz = F.CHUTE_Z, cw = F.CHUTE_W / 2;
    fr.box(-L - 6, L + 6, 0, 40, 0, 60, GRP.botwall, 0, .3, .15);
    fr.box(-L, L, 0, T, 0, z0); fr.box(-L, -P - pw, 0, T, z0, z1); fr.box(-P + pw, P - pw, 0, T, z0, z1); fr.box(P + pw, L, 0, T, z0, z1); fr.box(-L, L, 0, T, z1, cz);
    fr.box(-L, -cw, 0, T, cz, cz + F.CHUTE_H); fr.box(cw, L, 0, T, cz, cz + F.CHUTE_H); fr.box(-L, L, 0, T, cz + F.CHUTE_H, F.DOOR_H);
    fr.box(-L, L, T, 24, .5, 1.5, GRP.field, 0, .8, .1); fr.box(-L, L, 20, 21, 1, 21, GRP.field, 0, .5, .1);
    fr.box(-cw, cw, T + 7 - 8.5, T + 7 + 8.5, cz + 4.25, cz + 4.75, GRP.field, 32 * D2R, .3, .2);
    const alliance = sx < 0 ? 'red' : 'blue', [n0x, n0y] = fr.W(0, 0), [n1x, n1y] = fr.W(0, -1), nx = n1x - n0x, ny = n1y - n0y;
    const d = { sx, sy, fr, alliance, nx, ny, stock: [], banked: [], tray: [], t: 0, x: n0x * IN, y: n0y * IN, feed: true };
    // tight: the Barn is in the way of a square approach to this port
    d.ports = [1, -1].map(s => { const [x, y] = fr.W(s * P, 0); fr.box(s * P - pw - 1, s * P + pw + 1, T, T + .6, 1, z1 + 2, GRP.flap); return { kind: 'door', alliance, door: d, s, x: x * IN, y: y * IN, z: (z0 + F.PORT_H / 2) * IN, nx, ny, name: 'Barn Door', total: 0, tight: Math.abs(y) < 130 }; });
    return d;
  }
  reset() {
    const r = this.sim.rand;
    for (const o of this.openings) { Object.assign(o, { seeds: [], count: 0, need: RELEASE_MIN + Math.floor(r() * (RELEASE_MAX - RELEASE_MIN + 1)), open: 0, wait: 0, trap: 0, total: 0, releases: 0 }); o.door.setEnabled(true); }
    for (const d of this.doors) { d.stock = []; d.banked = []; d.tray = []; d.t = 0; } for (const p of this.ports) p.total = 0;
  }
  /** Sensors, trapdoors and human players. Runs once per physics step. */
  step(dt) {
    const sim = this.sim, F = this.F, live = sim.scoring;
    for (const s of sim.seeds) {
      if (s.state !== 'field') continue; const p = s.p, xi = p.x / IN, yi = p.y / IN, zi = p.z / IN;
      if (zi > 40 && zi < 74) for (const si of this.silos) {
        const [lx, ly] = si.fr.L(xi, yi); if (ly < 5.4 || ly > F.SILO_D || Math.abs(lx) > 39) continue;
        const o = si.openings[lx > 0 ? 0 : 1]; s.state = 'inner'; s.where = o; s.t = 0; sim.group(s, GRP.inner); o.seeds.push(s); if (!live) break;
        o.count++; o.total++; sim.hit(s, o); break;
      }
      if (s.state === 'field' && zi < 17) for (const d of this.doors) {
        const [lx, ly] = d.fr.L(xi, yi); if (ly < 4.6 || ly > 24 || Math.abs(lx) > 43) continue;
        const pt = d.ports[lx > 0 ? 0 : 1]; s.state = 'inner'; s.where = d; s.t = 0; sim.group(s, GRP.inner); d.tray.push(s); s.scored = live;
        if (live) { pt.total++; sim.hit(s, pt); sim.add(d.alliance, 'door', 1, pt); }
      }
    }
    for (const o of this.openings) {
      if (o.count >= o.need && !o.open && !o.wait) o.wait = .5;
      if (o.wait > 0 && (o.wait -= dt) <= 0) {
        o.wait = 0; o.open = 1.6; o.door.setEnabled(false); const n = o.count; o.count = 0; o.need = RELEASE_MIN + Math.floor(sim.rand() * (RELEASE_MAX - RELEASE_MIN + 1)); o.releases++;
        const auto = sim.autoScoring; sim.add(o.alliance, auto ? 'siloAuto' : 'siloTele', auto ? 22 : 11, o); sim.emit('release', { o, n });
        for (const s of o.seeds) s.body.wakeUp();
      }
      o.trap += clamp((o.open > 0 ? 1 : 0) - o.trap, -dt / .3, dt / .12);
      if (o.open > 0 && (o.open -= dt) <= 0) { o.open = 0; o.door.setEnabled(true); }
      for (let i = o.seeds.length - 1; i >= 0; i--) {
        const s = o.seeds[i], [lx, ly] = o.fr.L(s.p.x / IN, s.p.y / IN), z = s.p.z / IN;
        if (z > 36 && !o.open) { s.t = 0; continue; }
        s.t += dt;
        if (ly < -5.4 || (ly < -3 && s.t > 1.5) || s.t > 6) {                                                    // rolled out in front, or helped out if it jammed
          if (ly > -3) { const [x, y] = o.fr.W(o.s * 26 + sim.rand.range(-4, 4), -6); sim.place(s, x * IN, y * IN, .1, 0); s.body.setLinvel({ x: 0, y: o.ny * 1.2, z: 0 }, true); }
          s.state = 'field'; s.where = null; s.shot = null; s.t = 0; sim.group(s, GRP.seed); o.seeds.splice(i, 1);
        } else if (z < 34 && ly > 1 && Math.abs(s.v.y) < .35) { const [vx, vy] = [Math.cos(o.fr.rz), Math.sin(o.fr.rz)], k = (lx > 0 ? 1 : -1) * (Math.abs(lx) < 17 ? .02 : 0); s.body.applyImpulse({ x: k * vx, y: k * vy + o.ny * .012, z: .004 }, true); }
      }
    }
    for (const d of this.doors) {
      for (let i = d.tray.length - 1; i >= 0; i--) { const s = d.tray[i]; if ((s.t += dt) > 1.1) { d.tray.splice(i, 1); sim.stash(s, d, s.scored && sim.mode === 'match' ? 'banked' : 'stock'); } }
      if (!sim.feeding(d) || (d.t -= dt) > 0) continue;
      const near = sim.seeds.reduce((n, s) => n + (s.state === 'field' && hyp(s.p.x - d.x - d.nx * .9, s.p.y - d.y - d.ny * .9) < 1.7 ? 1 : 0), 0);
      if (near >= 5) { d.t = .4; continue; }
      let s = d.stock.pop();
      if (!s && d.banked.length && sim.starved(d.alliance)) { s = d.banked.pop(); sim.add(d.alliance, 'door', -1, d.ports[0]); sim.emit('return', d); }
      if (!s) { d.t = 1; continue; }
      d.t = sim.rand.range(.8, 1.3); const lx = sim.rand.range(-28, 28), [x, y] = d.fr.W(lx, 7), v = sim.rand.range(.8, 1.7), side = sim.rand.range(-.3, .3);
      sim.place(s, x * IN, y * IN, (F.CHUTE_Z + 8.2) * IN, d.fr.rz + Math.PI / 2 + sim.rand.range(-.5, .5)); s.state = 'field';
      s.body.setLinvel({ x: d.nx * v - d.ny * side, y: d.ny * v + d.nx * side, z: 0 }, true); sim.emit('feed', d);
    }
  }
}
