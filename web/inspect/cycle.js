// The full match cycle as one table over time, so it can be scrubbed to any instant: drive in, collect two Seeds, turn, spin up, move the hood,
// shoot twice into the Silo, drive back, release the hooks, climb the Barn. Everything comes from the manifest: shot table, lane path, field sizes.
const D2R = Math.PI / 180, DT = 1 / 120, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const VIS = .14;                                               // shafts are drawn slower than they turn, or the picture strobes; ratios stay true

/** Seed flight with drag, robot side view: same model as robot/ballistics.py. Points every dt until past x = xEnd or on the floor. */
export function fly(man, th, v, xEnd, dt = .002) {
  const { L, D, lb } = man.seed, I = .0254, K = .5 * 1.2 * .55 * Math.PI / 4 * L * D * I * I / (lb * .45359), [fx, fz] = man.dims.FW, a = (90 + th) * D2R, out = [];
  let x = (fx + man.dims.RHO * Math.cos(a)) * I, z = (fz + man.dims.RHO * Math.sin(a)) * I, vx = v * Math.cos(th * D2R), vz = v * Math.sin(th * D2R); out.push([x / I, z / I, vx / I, vz / I]);
  while (x < xEnd * I && z > .05 && out.length < 4000) { const s = Math.hypot(vx, vz); vx -= K * s * vx * dt; vz -= (9.81 + K * s * vz) * dt; x += vx * dt; z += vz * dt; out.push([x / I, z / I, vx / I, vz / I]); }
  return out;
}
/** Center line of a Seed inside the robot from the carpet to release at launch angle th. */
export function lanePath(man, th) {
  const p = man.seed_path.slice(0, 5), [fx, fz] = man.dims.FW, r = man.dims.RHO; for (let a = 270 - man.dims.ALPHA; a > 90 + th; a -= 4) p.push([fx + r * Math.cos(a * D2R), fz + r * Math.sin(a * D2R)]);
  p.push([fx + r * Math.cos((90 + th) * D2R), fz + r * Math.sin((90 + th) * D2R)]); return poly(p);
}
function poly(p) { const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return { L: s.at(-1), at(q) { q = clamp(q, 0, s.at(-1)); let i = 1; while (i < s.length - 1 && s[i] < q) i++; const t = (q - s[i - 1]) / (s[i] - s[i - 1] || 1); return [lerp(p[i - 1][0], p[i][0], t), lerp(p[i - 1][1], p[i][1], t)]; }, near(x, z) { let b = 0, bd = 1e9; for (let q = 0; q <= s.at(-1); q += .1) { const [a, c] = this.at(q), d = (a - x) ** 2 + (c - z) ** 2; if (d < bd) { bd = d; b = q; } } return b; } }; }
/** Monotone cubic through keys [t, value]: no overshoot, still where two keys are equal. */
function pchip(k) {
  const n = k.length, h = [], d = [], m = Array(n).fill(0); for (let i = 0; i < n - 1; i++) { h[i] = k[i + 1][0] - k[i][0]; d[i] = (k[i + 1][1] - k[i][1]) / h[i]; }
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  return t => { if (t <= k[0][0]) return k[0][1]; if (t >= k[n - 1][0]) return k[n - 1][1]; let i = 0; while (t > k[i + 1][0]) i++; const s = (t - k[i][0]) / h[i], a = s * s * (3 - 2 * s), b = s * (1 - s) * (1 - s), c = -s * s * (1 - s); return k[i][1] * (1 - a) + k[i + 1][1] * a + h[i] * (b * m[i] + c * m[i + 1]); };
}

// Side view of the robot, robot frame in inches, taken from the CAD: underside of bumpers and chassis (corners that can touch the ground), and the outline of
// a hook arm in its deployed position. tools/web/clash.mjs tests the real parts against the field, so it tells when these need an update.
const BODY = [[-17.19, 4.48], [-17.14, 3.1], [-17.08, 2.82], [-16.95, 2.69], [-16.8, 2.59], [-13.53, 1.38], [-11.36, .99], [10.22, .36], [13.64, 1.31], [16.82, 2.61], [17.02, 2.76], [17.09, 2.95], [17.17, 4.91]], CG = [-1.5, 6.5];
const HOOK = [[-34.81, -1.15], [-35.8, .09], [-35.86, .24], [-35.79, .46], [-34.98, 1.23], [-34.83, 1.27], [-31.73, 1.37], [-18.08, 8.4], [-12.87, 8.43], [-12.4, 6.53], [-13, 5.95], [-13.7, 6.52], [-13.96, 7.46], [-16.82, 7.44], [-31.67, .39], [-31.62, .29], [-31.64, .16], [-31.96, .02], [-34, .02], [-34.17, .27], [-34.36, .36], [-34.52, .29], [-34.62, .13], [-34.59, -.04], [-33.89, -.96], [-33.68, -1.13], [-33.61, -1.37], [-33.65, -1.55], [-33.76, -1.71], [-33.92, -1.8], [-34.23, -1.79], [-34.43, -1.64], [-34.5, -1.46], [-34.59, -1.14]];

export class Cycle {
  constructor(man) {
    this.man = man; const d = man.dims, F = man.field, WALL = F.FIELD_L / 2, siloY = F.FIELD_W / 2 - F.SILO_GUARD_GAP - F.SILO_D, gap = 72, row = man.shots.silo.find(r => r[0] === gap) || man.shots.silo.at(-1), th = row[1], v = row[2], rpm = row[3];
    const home = man.states[0].pose, shootX = F.SILO_X - F.SILO_HOLE_Y, shootY = siloY - gap - d.FACE, A = [home.x + 72, home.y, 24], B = [home.x + 138, home.y + 4, -18];                                                                        // two Seeds on the carpet: x, y, yaw
    const t0 = .9, tTurn = 4.3, tShoot = 6.5, s1 = 8.2, s2 = 9.35, tBack = 10.4, tBarn = 13.6, tHook = 13.8, tClimb = 15.6, tEnd = 19.6; this.T = tEnd + 2;
    const X = pchip([[0, home.x], [t0, home.x], [2.2, A[0] + 4], [3.3, B[0] + 2], [tTurn, home.x + 190], [tShoot, shootX], [tBack, shootX], [tBarn, -WALL + F.BARN_GAP + F.BARN_D + 41]]), Y = pchip([[0, home.y], [t0, home.y], [2.2, A[1]], [3.3, B[1]], [tShoot, shootY], [tBack, shootY], [tBarn, 0]]), W = pchip([[0, 0], [3.5, 0], [tShoot - .1, 90], [tBack + .2, 90], [tBarn - .5, 0]]);
    // ---- climb: at every place on the way up the robot lies as low as the ramp lets it, on wheels or on the edge of a bumper
    const a = d.BARN_A * D2R, tan = Math.tan(a), foot = -WALL + F.BARN_GAP + F.BARN_D, top = -WALL + F.BARN_GAP, peak = F.BARN_D * tan, R = d.WHEEL_R, SKIN = .015, ground = x => x > foot ? 0 : (foot - x) * tan;
    const lift = (x, p) => { const c = Math.cos(p), s = Math.sin(p); let z = -1e9; for (const [u, w] of BODY) z = Math.max(z, ground(x + u * c + w * s) + SKIN + u * s - w * c); for (const u of [-d.WX, d.WX]) { const q = x + u * c + R * s; z = Math.max(z, Math.max(R, R / Math.cos(a) + (foot - q) * tan) + u * s - R * c); } return z; };
    const settle = x => { const h = p => lift(x, p) - CG[0] * Math.sin(p) + CG[1] * Math.cos(p); let b = 0; for (let p = -.05; p < a + .06; p += .02) if (h(p) < h(b)) b = p; let lo = b - .02, hi = b + .02; for (let i = 0; i < 40; i++) { const m = lo + (hi - lo) * .382, n = lo + (hi - lo) * .618; h(m) < h(n) ? hi = n : lo = m; } const p = (lo + hi) / 2; return { x, y: 0, z: lift(x, p), yaw: 0, pitch: p / D2R }; };
    const park = foot - d.PARK_S * Math.cos(a), over = park - 1.0 * Math.cos(a), xAt = pchip([[tClimb, X(tBarn)], [tClimb + 1.3, foot + 20], [tEnd - .9, over], [tEnd - .6, over], [tEnd, park]]);       // an inch further so the hooks drop behind the top edge, then back onto them; at 1.3 they would touch the wall
    // ---- hooks ride on whatever is under them: carpet, ramp, and the top edge of the ramp
    const hp = d.HPIV, clear = (q, P) => {
      const c = Math.cos(-q * D2R), s = Math.sin(-q * D2R), cp = Math.cos(P.pitch * D2R), sp = Math.sin(P.pitch * D2R); let odd = false, u, w; const at = ([x, z]) => { const dx = x - hp[0], dz = z - hp[1], rx = hp[0] + dx * c + dz * s, rz = hp[1] - dx * s + dz * c; return [P.x + rx * cp + rz * sp, P.z - rx * sp + rz * cp]; };
      [u, w] = at(HOOK.at(-1)); for (const k of HOOK) { const [x, z] = at(k); if (z < .005 || (x > top && z < ground(x) + .005) || x < -WALL + .05) return false; if ((z > peak) !== (w > peak) && top < x + (peak - z) / (w - z) * (u - x)) odd = !odd; u = x; w = z; } return !odd; };
    const hoodAt = pchip([[0, d.HOOD_MAX], [6.6, d.HOOD_MAX], [7.6, th], [tBack + .1, th], [tBack + 1.0, d.HOOD_MAX], [tHook, d.HOOD_MAX], [tHook + .7, d.HOOD_TRIP], [tHook + 1.1, d.HOOD_TRIP], [tHook + 1.9, d.HOOD_MAX]]);
    // ---- integrate
    const n = this.n = Math.ceil(this.T / DT) + 1, keys = ['x', 'y', 'z', 'yaw', 'pitch', 'hood', 'hooks', 'drum', 'kick', 'roll', 'st0', 'st1', 'st2', 'st3', 'wh0', 'wh1', 'wh2', 'wh3']; this.c = Object.fromEntries(keys.map(k => [k, new Float32Array(n)])); const c = this.c;
    const mods = [[1, 1], [1, -1], [-1, 1], [-1, -1]], st = [0, 0, 0, 0], wh = [0, 0, 0, 0], poseAt = t => t < tClimb ? { x: X(t), y: Y(t), z: 0, yaw: W(t), pitch: 0 } : settle(xAt(t)); let hk = d.HOOK_STOW, hv = 0, q = poseAt(0);
    const raise = (k, P) => { let hi = k; while (k > -80 && !clear(k, P)) { hi = k; k -= .1; } for (let i = 0; i < 5; i++) { const m = (k + hi) / 2; clear(m, P) ? k = m : hi = m; } return k; };      // the nearest angle that is free
    for (let i = 0; i < n; i++) {
      const t = i * DT, p = q; q = poseAt(t + DT); c.x[i] = p.x; c.y[i] = p.y; c.z[i] = p.z; c.yaw[i] = p.yaw; c.pitch[i] = p.pitch; c.hood[i] = hoodAt(t);
      if (t > tHook + .72) { const P = p; if (hk < -1 || hv) { hv += (900 * (hk < -90 ? 1 : .55) - hv * 1.5) * DT; let k = hk + hv * DT; if (k > 0) { k = 0; hv = 0; } if (k > -80 && !clear(k, P)) { k = raise(k, P); hv = Math.min(hv, 40); } hk = k; } else if (!clear(hk, P)) { hk = raise(hk, P); hv = 1; } } c.hooks[i] = hk;
      const cy = Math.cos(p.yaw * D2R), sy = Math.sin(p.yaw * D2R), vx = (q.x - p.x) / DT, vy = (q.y - p.y) / DT, vz = (q.z - p.z) / DT, om = (q.yaw - p.yaw) * D2R / DT, along = t < tClimb ? 0 : -Math.hypot(vx, vz), bx = t < tClimb ? vx * cy + vy * sy : along, by = t < tClimb ? -vx * sy + vy * cy : 0;
      mods.forEach(([sx, sy2], k) => { const ux = bx - om * sy2 * d.WY, uy = by + om * sx * d.WX, sp = Math.hypot(ux, uy); if (sp > 1.5) { let g = Math.atan2(uy, ux) / D2R, e = ((g - st[k]) % 180 + 270) % 180 - 90; st[k] += clamp(e, -720 * DT, 720 * DT); } const s = ux * Math.cos(st[k] * D2R) + uy * Math.sin(st[k] * D2R); wh[k] += s * DT / R / D2R; c[`st${k}`][i] = st[k]; c[`wh${k}`][i] = wh[k]; });
    }
    // ---- Seeds: carpet -> lane -> held -> kicked -> flight -> Silo
    const lane = lanePath(man, th), q0 = lane.near(...d.S1), q1 = lane.near(...d.S2), row0 = i => ({ x: c.x[i], y: c.y[i], yaw: c.yaw[i] }), r = man.seed.D / 2, floorZ = 40 + r, backX = d.FACE + gap + F.SILO_D - F.SILO_T - r, parked = [[], []]; this.seedT = [0, 1].map(() => ({ x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), yaw: new Float32Array(n), roll: new Float32Array(n) }));
    [[A, q0, s1], [B, q1, s2]].forEach(([S, stop, shot], k) => {
      const T = this.seedT[k]; let mode = 0, q = 0, roll = 0, yaw = S[2], off = 0, sp = 0, f = null, fi = 0, flat = 0, b = null, wx = S[0], wy = S[1], wz = r, stopQ = stop;
      const F2 = fly(man, th, v, d.FACE + gap + 1);
      for (let i = 0; i < n; i++) {
        const t = i * DT, P = row0(i), cy = Math.cos(P.yaw * D2R), sy = Math.sin(P.yaw * D2R); let rx, rz, ry = off;
        if (mode === 0) { const dx = wx - P.x, dy = wy - P.y, lx = dx * cy + dy * sy; off = -dx * sy + dy * cy; if (t > t0 && lx < d.R1[0] + 3.0) { mode = 1; q = 0; let bd = 1e9; for (let z = 0; z < lane.L; z += .05) { const e = Math.abs(lane.at(z)[0] - lx); if (e < bd) { bd = e; q = z; } } sp = 40; } }
        if (mode === 1) { sp = lerp(sp, 95, .08); const room = stopQ - q; q += Math.min(sp, Math.max(room * 9, 0)) * DT; roll -= Math.min(sp, Math.max(room * 9, 0)) * DT / r / D2R; off *= .965; yaw *= .94;
          if (room < .12 && parked[k].length < (stopQ === stop ? 1 : 2)) parked[k].push(t); if (k === 1 && t > s1 + .1) stopQ = q0; if (t >= shot) { mode = 2; sp = 25; } }
        if (mode === 2) { sp = Math.min(sp + 1500 * DT, v / .0254 * .72); q += sp * DT; roll += sp * DT / r / D2R * .5; if (q >= lane.L) { mode = 3; f = F2; flat = 0; fi = (q - lane.L) / sp / .002; } }
        if (mode < 1) { T.x[i] = wx; T.y[i] = wy; T.z[i] = wz; T.yaw[i] = yaw; T.roll[i] = 0; continue; }
        if (mode < 3) { [rx, rz] = lane.at(q); }
        else if (!b) { const j = Math.min(f.length - 1, Math.floor(fi)); [rx, rz] = f[j]; fi += DT / .002; roll -= 900 * DT; if (j >= f.length - 1) b = { x: f[j][0], z: f[j][1], vx: f[j][2], vz: f[j][3], P }; }
        else { b.vz -= 386 * DT; b.x += b.vx * DT; b.z += b.vz * DT; if (b.x > backX) { b.x = backX; b.vx *= -.32; } if (b.x < d.FACE + gap + F.SILO_T + r && b.vx < 0) { b.x = d.FACE + gap + F.SILO_T + r; b.vx *= -.3; } if (b.z < floorZ) { b.z = floorZ; b.vz = Math.abs(b.vz) > 25 ? -b.vz * .38 : 0; b.vx *= .8; } roll -= b.vx * DT / r / D2R; rx = b.x; rz = b.z; }
        const Q = b ? b.P : P; T.x[i] = Q.x + rx * Math.cos(Q.yaw * D2R) - ry * Math.sin(Q.yaw * D2R); T.y[i] = Q.y + rx * Math.sin(Q.yaw * D2R) + ry * Math.cos(Q.yaw * D2R); T.z[i] = rz; T.yaw[i] = Q.yaw + yaw; T.roll[i] = roll;
      }
    });
    // ---- shafts. Two stages with a motor each: the intake stage (intake, centering and first lane roller) and the hold stage (second lane roller and kicker).
    // The hold stage stops as soon as Seed 1 is parked, so nothing rubs it while Seed 2 loads; the intake stage stops when Seed 2 is parked.
    const run = (t, a, b, v, up = .1, dn = .12) => v * sm((t - a) / up) * (1 - sm((t - b + dn / 2) / dn)), [[p1], [p2, p3 = s1 + .5]] = parked; this.parked = [p1, p2, p3];
    const drumRpm = t => rpm * sm((t - 5.6) / 1.5) * (1 - sm((t - tBack) / 1.6)), rollRpm = t => run(t, .7, p2, 760, .3) + run(t, s1 + .05, p3, 620), kickRpm = t => run(t, .7, p1, 760, .3) + run(t, s1 - .12, p3, 900) + run(t, s2 - .12, s2 + .4, 900);
    for (let i = 0, dr = 0, ki = 0, ro = 0; i < n; i++) { const t = i * DT, k = 6 * DT * VIS; c.drum[i] = dr += drumRpm(t) * k; c.kick[i] = ki += kickRpm(t) * k; c.roll[i] = ro += rollRpm(t) * k; }
    this.chapters = [[0, 'Start'], [t0, 'Drive in'], [1.75, 'Collect'], [tTurn - .6, 'Turn'], [5.6, 'Spin up'], [6.6, 'Aim'], [s1 - .15, 'First shot'], [s2 - .15, 'Second shot'], [tBack, 'To the Barn'], [tHook, 'Hooks out'], [tClimb, 'Climb'], [tEnd - 1.3, 'Latch on'], [tEnd - .1, 'Climbed']].map(([t, name]) => ({ t, name }));
    this.shot = { th, v, rpm, gap };
    // ---- directed camera: yaw, pitch, distance (m), target offset from the robot in field inches
    const cam = [[0, -52, 15, 2.7, 0, 0, 8], [1.2, -46, 14, 2.6, 6, 0, 7], [2.6, -34, 20, 2.3, 8, 0, 7], [4.0, -60, 22, 3.2, 8, 6, 9], [5.8, -128, 16, 2.7, 0, 6, 11], [7.3, -158, 14, 2.3, 0, 4, 13], [8.0, -150, 13, 4.6, 12, 34, 30], [9.9, -146, 13, 5.0, 12, 40, 32], [11.6, -108, 18, 4.2, 0, 0, 10], [13.4, -128, 18, 2.9, -5, 0, 8], [14.5, -138, 18, 2.0, -10, 0, 9], [15.4, -134, 18, 2.4, -14, 0, 7], [16.6, -112, 13, 3.0, -10, 0, 10], [17.7, -90, 16, 3.0, -9, 0, 12], [18.5, -68, 25, 1.5, -28, 0, 18], [19.3, -62, 25, 1.5, -28, 0, 18], [this.T, -54, 14, 3.1, -8, 0, 9]];
    this.camF = [1, 2, 3, 4, 5, 6].map(k => pchip(cam.map(r => [r[0], r[k]])));
  }
  /** Keep the directed camera out of the scenery: boxes [x0, y0, z0, x1, y1, z1] in field inches, lim = half length and width of the free floor.
   *  Picks a yaw and pitch change over time (shortest path over a table) so the robot is never hidden and the camera never leaves the field. */
  direct(...a) { for (const _ of this.plan(...a)); }
  /** The same in small steps, for a page that wants to stay smooth meanwhile. */
  *plan(boxes, lim, zoom = 1) {
    const near = zoom > 1.25 ? .3 : 1; const pull = t => lerp(near, 1, sm((t - 17) / 1.2)); // tall screens: keep the robot, not the point between robot and Silo, in the middle; the hooks at the top edge stay the target
    const dt = .1, n = Math.ceil(this.T / dt) + 1, yaws = [], S = []; for (let a = -120; a <= 120; a += 12) yaws.push(a); for (const a of yaws) for (const b of [0, 9, 20, 34]) S.push([a, b]);
    const inside = (p, m) => boxes.some(b => p[0] > b[0] - m && p[0] < b[3] + m && p[1] > b[1] - m && p[1] < b[4] + m && p[2] > b[2] - m && p[2] < b[5] + m);
    const blocked = (p, q, m) => boxes.some(b => { let a = 0, c = 1; for (let k = 0; k < 3; k++) { const d = q[k] - p[k], lo = b[k] - m - p[k], hi = b[k + 3] + m - p[k]; if (Math.abs(d) < 1e-6) { if (lo > 0 || hi < 0) return false; continue; } const u = lo / d, v = hi / d; a = Math.max(a, Math.min(u, v)); c = Math.min(c, Math.max(u, v)); if (a > c) return false; } return true; });
    const raw = t => this.camF.map((f, i) => f(t) * (i === 3 || i === 4 ? pull(t) : 1)); let now = null; const place = (t, a, b) => {
      if (now?.t !== t) now = { t, r: raw(t), P: this.at(t).pose }; const [yaw, pitch, d, ox, oy, oz] = now.r, P = now.P, T = [P.x + ox, P.y + oy, P.z + oz], y = (yaw + a) * D2R, p = Math.min(pitch + b, 60) * D2R, u = [Math.cos(p) * Math.cos(y), Math.cos(p) * Math.sin(y), Math.sin(p)]; let D = d * zoom / .0254;
      for (let k = 0; k < 2; k++) if (Math.abs(u[k]) > 1e-4) D = Math.min(D, Math.max(20, (Math.sign(u[k]) * lim[k] - T[k]) / u[k])); return { P, T, D, k: D * .0254 / d / zoom, C: T.map((v, i) => v + u[i] * D) };
    };
    const cost = (t, [a, b]) => { const q = place(t, a, b); let c = (a / 60) ** 2 * .5 + (b / 30) ** 2 * .35 + (1 - q.k) ** 2 * 14; if (inside(q.C, 9)) c += 60; for (const h of [6, 20]) for (const s of [-13, 13]) if (blocked([q.P.x + s, q.P.y + s * .5, q.P.z + h], q.C, 3)) c += 12; return c; };
    const move = S.map(p => S.map(q => ((p[0] - q[0]) / 12) ** 2 * .5 + ((p[1] - q[1]) / 10) ** 2 * .4)), back = []; let best = S.map(s => cost(0, s));
    for (let i = 1; i < n; i++) { yield; const bk = new Int16Array(S.length), nx = S.map((s, j) => { let m = 1e9, w = 0; for (let k = 0; k < S.length; k++) { const c = best[k] + move[k][j]; if (c < m) { m = c; w = k; } } bk[j] = w; return m + cost(Math.min(this.T, i * dt), s); }); back.push(bk); best = nx; }
    let j = best.indexOf(Math.min(...best)); const path = Array(n); for (let i = n - 1; i >= 0; i--) { path[i] = [...S[j], place(Math.min(this.T, i * dt), ...S[j]).k]; if (i) j = back[i - 1][j]; }
    const soft = path.map((_, i) => [0, 1, 2].map(k => { let s = 0, w = 0; for (let q = -9; q <= 9; q++) { const g = Math.exp(-q * q / 26); s += path[clamp(i + q, 0, n - 1)][k] * g; w += g; } return s / w; })); Object.assign(this, { zoom, pull }); this.fix = [0, 1, 2].map(k => pchip(soft.map((r, i) => [i * dt, r[k]])));
  }
  camera(t) { const [yaw, pitch, d, x, y, z] = this.camF.map(f => f(t)), [a, b, k] = this.fix ? this.fix.map(f => f(t)) : [0, 0, 1]; const o = this.pull?.(t) ?? 1; return { yaw: yaw + a, pitch: Math.min(pitch + b, 60), d: d * k * (this.zoom || 1), x: x * o, y: y * o, z }; }
  at(t) {
    const u = clamp(t / DT, 0, this.n - 1.001), i = Math.floor(u), f = u - i, c = this.c, g = a => a[i] + (a[i + 1] - a[i]) * f;
    return { pose: { x: g(c.x), y: g(c.y), z: g(c.z), yaw: g(c.yaw), pitch: g(c.pitch) }, joints: { hood: g(c.hood), hooks: g(c.hooks), bumpers: 0, undercover: 0 }, drum: g(c.drum), kicker: g(c.kick), rollers: g(c.roll), steer: [0, 1, 2, 3].map(k => g(c[`st${k}`])), wheel: [0, 1, 2, 3].map(k => g(c[`wh${k}`])), seeds: this.seedT.map(s => ({ x: g(s.x), y: g(s.y), z: g(s.z), yaw: g(s.yaw), pitch: g(s.roll) })) };
  }
}
