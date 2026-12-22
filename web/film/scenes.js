// The shots. Camera keys are inches: p = camera, a = aim point, f = focus point, ap = lens radius (0 = everything sharp).
export default function (o) {
  const { bot, M, D, F, sub, clamp, sm, mix, ramp, scene, studioLook, cam, keys, HOME, detail, style, setCut, explode, flat, spinUp, spins, along, sS1, sS2, sEnd, wrap, shot, inField, sliceField, THREE, putSeed, polar, floor, add, wires, Robot, D2R, stage } = o;
  const wide = (x, a, b, c, d) => ramp(x, a, b) * (1 - ramp(x, c, d));                     // fades in from a to b, out from c to d
  const REST = { hood: D.HOOD_MAX, hooks: D.HOOK_STOW, bumpers: 0, undercover: 0 }, rest = () => { bot.setJoints(REST); spins({ drum: 0, kicker: 0, rollers: 0 }); ['fl', 'fr', 'rl', 'rr'].forEach(n => { bot._set(`steer_${n}`, 0); bot._set(`wheel_${n}`, 0); }); };
  const lb = M.checks?.weight?.bare ?? 0, row = (t, gap) => M.shots[t].find(r => r[0] === gap);

  // 1 ------------------------------------------------ the robot, alone
  { const c = keys([{ t: 0, p: [58, -30, 9], a: [4, 0, 7], fov: 30, ap: .5, f: [15, -8, 5] }, { t: 7, p: [46, -52, 24], a: [0, 0, 7.5], fov: 30, ap: .25, f: [5, -8, 8] }]);
    add('The robot', 7, { caption: t => ({ title: 'OPUS', lines: ['BeforeCore 2027'], a: ramp(t, .8, 1.6) }), fade: [1, .3],
      at: t => { scene(); flat(); detail(false); bot.setPose(HOME); rest(); studioLook({ sun: mix(.3, 2.6, ramp(t, 0, 2.4)), ex: 1.05 }); return cam(c(t)); } }); }

  // 2 ------------------------------------------------ built the way a team would build it: one assembly at a time
  { const N = M.parts.filter(p => !/^(Field|Seed)/.test(p.path)).reduce((a, p) => a + p.qty, 0), turns = M.parts.filter(p => /quarter-turn/i.test(p.name)).reduce((a, p) => Math.max(a, p.qty), 0);
    // step: start, length, where the finished assembly waits before it docks, caption
    const STEPS = [
      ['frame', 0, 3.7, [0, 0, 0], 'Frame', '27.5 x 29 in'],
      ['swerve', 3.7, 2.9, [0, 0, 0], 'Swerve', '4 SDS MK5n modules'],
      ['elec', 6.6, 4.6, [0, 0, 19], 'Electronics', 'Systemcore, PDP 2.0, 2 Limelights'],
      ['box', 11.2, 5.0, [0, 0, 19], 'Indexer and shooter', '3 rollers, 4 in drum'],
      ['intake', 16.2, 3.5, [20, 0, 6], 'Intake', '2 rollers'],
      ['hood', 19.7, 3.5, [-6, 0, 17], 'Hood', '12 to 68 degrees'],
      ['hooks', 23.2, 3.7, [-22, 0, 9], 'Climber', '2 hooks, 2 springs, 1 latch'],
      ['cover', 26.9, 3.2, [0, 0, -15], 'Under cover', `${turns || 'A few'} quarter-turns`],
      ['bumpers', 30.1, 2.7, [0, 0, 24], 'Bumpers', '4 slam latches'],
    ], END = 34, ST = Object.fromEntries(STEPS.map(s => [s[0], s])), order = STEPS.map(s => s[0]);
    const step = p => { const s = sub(p), a = p.path; if (p.group === 'undercover') return 'cover'; if (s === 'Wiring') return /box plate/i.test(p.name) ? 'box' : 'elec'; if (s === 'Drivetrain') return 'swerve'; if (s === 'Electrical') return /sensors/i.test(a) || /CANrange/.test(p.name) ? 'box' : 'elec'; if (s === 'Lane' || s === 'Shooter') return 'box'; if (s === 'Hood') return /trip/i.test(a) ? 'hooks' : 'hood'; if (s === 'Intake') return 'intake'; if (/hooks/i.test(s)) return 'hooks'; if (s === 'Bumpers' && p.group === 'bumpers') return 'bumpers'; return 'frame'; };
    // offsets are thought out in the robot frame and turned into the frame of the part's own moving group
    const turn = (v, d) => { const a = d * D2R, c = Math.cos(a), n = Math.sin(a); return [v[0] * c - v[2] * n, v[1], v[0] * n + v[2] * c]; }, at0 = { hood: REST.hood, hooks: REST.hooks }, sgn = Math.sign;
    const inner = p => { const e = turn(p.explode, p.group === 'hood' ? REST.hood : 0), c = p.c, n = p.name, y = sgn(c[1]) || 0;
      switch (step(p)) {
        case 'frame': { if (/skid/i.test(n)) return [0, 0, -6]; if (/rivet|screw|bolt/i.test(n)) return [0, 0, 13]; if (/pan|cover plate|bay plate/i.test(n)) return [0, 0, -9]; if (/gusset|angle|tie/i.test(n)) return [c[0] * .3, c[1] * .3, 8]; if (/plug/i.test(n)) return [c[0] * .75, c[1] * .75, 0]; if (sub(p) === 'Bumpers') return [c[0] * .8, c[1] * .8, 4]; return [c[0] * .42, c[1] * .42, 0]; }
        case 'swerve': return [sgn(c[0]) * 15, y * 13, 0];
        case 'elec': if (/^Battery/.test(n) || /Battery/.test(p.path)) return [0, -20, 5]; return [e[0] * .8, e[1] * .3 * (Math.abs(c[1]) > 4 ? 1 : .4), clamp((e[2] - 5) * .85, -9, 11)];
        case 'box': return [e[0] * .5, e[1] * .85 + (p.group === 'chassis' ? 0 : 0), (e[2] - (sub(p) === 'Lane' ? 14 : 20)) * .8 + (sub(p) === 'Lane' ? 0 : 3)];
        case 'intake': return [(e[0] - 15) * 1.2, e[1] * .9, (e[2] - 4) * 1.1];
        case 'hood': return p.group === 'hood' || p.group === 'pinion' || p.group === 'jack' ? [e[0] + 5, e[1] * .9, (e[2] - 28) * .6] : [-3, e[1] * .6, 0];
        case 'hooks': return [0, c[1] * .55, /pawl|lever|latch/i.test(n) ? -3.5 : /roller|fork/i.test(n) ? 3 : 0];
        default: return [0, 0, 0]; } };
    const D0 = new Map(o.parts.map(p => { const s = step(p), v = inner(p), g = at0[p.group] ?? 0; return [p.id, { s, t: ST[s][1], T: ST[s][2], v, L: Math.min(1, Math.hypot(...v) / 22), g }]; })), at = p => D0.get(p.id);
    // wires are laid once both of their ends are in place
    const wireAt = new Map(o.wires.map(r => { const k = Math.max(...[r.a, r.b].map(i => i === undefined ? 2 : order.indexOf(D0.get(i).s)), 2), s = ST[order[k]]; return [r.p.id, s[1] + s[2] * (k === 2 ? .74 : .84) + (r.p.c[1] > 0 ? 0 : .25)]; }));
    const lift = t => ramp(t, 26.3, 27.6) * (1 - ramp(t, 29.4, 30.5));
    const c = keys([{ t: 0, p: [62, 62, 52], a: [0, 0, 1], fov: 29 }, { t: 3.4, p: [60, 68, 46], a: [0, 0, 2], fov: 25 }, { t: 4.5, p: [60, 74, 46], a: [0, 0, 3], fov: 30 }, { t: 6.4, p: [58, 80, 43], a: [0, 2, 6], fov: 26 }, { t: 8.1, p: [44, 92, 48], a: [0, -2, 14], fov: 28 }, { t: 10.6, p: [38, 74, 52], a: [0, 2, 5], fov: 24 }, { t: 12.1, p: [60, 88, 43], a: [0, 0, 21], fov: 32 }, { t: 15.8, p: [76, 72, 38], a: [2, 0, 10], fov: 25 }, { t: 17.4, p: [84, 60, 34], a: [10, 0, 8], fov: 27 }, { t: 19.4, p: [70, 76, 38], a: [2, 0, 9], fov: 24 }, { t: 21.0, p: [38, 92, 42], a: [-3, 0, 20], fov: 28 }, { t: 23.0, p: [-18, 92, 38], a: [-5, 0, 11], fov: 25 }, { t: 24.6, p: [-66, 70, 34], a: [-15, 0, 11], fov: 27 }, { t: 26.6, p: [-78, 58, 26], a: [-4, 0, 13], fov: 27 }, { t: 28.5, p: [-82, 46, 20], a: [-3, 0, 17], fov: 27 }, { t: 30.9, p: [-14, 106, 29], a: [0, 0, 14], fov: 29 }, { t: 34, p: [64, 80, 32], a: [0, 0, 7.5], fov: 26 }]);
    add('Build', END, { fade: [.4, .3], caption: t => { if (t > 32.8) return { title: `${N.toLocaleString('en-US')} pieces`, lines: [], a: ramp(t, 32.8, 33.1) }; const s = STEPS.findLast(q => t >= q[1]); return { title: s[4], lines: [s[5]], a: wide(t, s[1] + .15, s[1] + .5, s[1] + s[2] - .25, s[1] + s[2] - .02) }; },
      at: t => { scene(); detail(true); const k = lift(t), z = 19 * k; bot.setPose({ ...HOME, z, pitch: 62 * k }); rest(); studioLook({ radius: 58, center: [0, 0, 14 + z * .5], sun: 3.2, sky: 1.75, env: .9, rim: 1.1, sunDir: [.35, .7, .85], below: false });
        explode(p => { if (p.wire) return [0, 0, 0]; const q = at(p), u = t - q.t; if (u >= q.T || u < 0) return [0, 0, 0]; const H = ST[q.s][3], T = q.T, close = 1 - ramp(u, T * (.20 + .10 * (1 - q.L)), T * (.44 + .16 * q.L)), dock = 1 - ramp(u, T * .62, T * .90), far = 1 + .25 * (1 - ramp(u, 0, T * .22)); const v = q.v.map((x, i) => x * close * far + H[i] * dock); return q.g ? turn(v, -q.g) : v; }, p => ramp(t, wireAt.get(p.id), wireAt.get(p.id) + 1.15));
        style(p => p.wire ? (t > wireAt.get(p.id) ? 1 : 0) : ramp(t, at(p).t + .06 * at(p).L, at(p).t + .06 * at(p).L + .45)); return cam(c(t)); } }); }

  // 3 ------------------------------------------------ tipped up like in the pit: under cover off, everything in reach
  { const isE = p => ['Electrical', 'Wiring'].includes(sub(p)), cover = p => p.group === 'undercover', motor = p => /Kraken|CANcoder/.test(p.name);
    const quarter = p => /quarter-turn/i.test(p.name), n = Math.max(0, ...M.parts.filter(quarter).map(p => p.qty)), kinds = [[7.2, ['battery', 'power'], 'Power', '120 A main breaker'], [10, ['can'], 'CAN bus', 'Motors, encoders, sensors'], [12.8, ['data', 'camera'], 'Data and cameras', '2 Limelight 4, radio']];
    // lowest point stays on the floor while the robot tips back onto its rear bumper
    const low = [[-D.WX, 2, 2], [D.WX, 2, 2], [-17.1, 2.75, .3], [-17.1, 6.9, .3]], tip = t => { const th = -90 * ramp(t, .5, 2.1) * D2R, c = Math.cos(th), s = Math.sin(th), z = -Math.min(...low.map(([x, h, r]) => -x * s + h * c - r)); return { x: -6 * (1 - c), y: 0, z, yaw: 0, pitch: th / D2R }; };
    const c = keys([{ t: 0, p: [78, -58, 34], a: [0, 0, 8], fov: 30 }, { t: 2.3, p: [82, -40, 28], a: [-3, 0, 17], fov: 30 }, { t: 4.6, p: [84, -22, 25], a: [0, 1, 17], fov: 27 }, { t: 7, p: [74, 6, 24], a: [0, 1, 17.5], fov: 24 }, { t: 11, p: [70, 24, 26], a: [0, 1, 17], fov: 23 }, { t: 15.5, p: [62, 38, 30], a: [0, 1, 17], fov: 24 }]);
    add('Electronics', 15.5, { caption: t => { const k = kinds.findLast(q => t >= q[0]); if (k) return { title: k[2], lines: [k[3]], a: wide(t, k[0], k[0] + .35, k[0] + 2.4, k[0] + 2.7) }; if (t < 4.4) return { title: 'Belly pan', lines: [`${n || 'Quarter'} quarter-turns`], a: wide(t, .4, .8, 4, 4.4) }; return { title: 'Electronics', lines: [], a: wide(t, 4.6, 5, 6.8, 7.1) }; },
      at: t => { scene(); detail(true); const q = tip(t); bot.setPose(q); rest(); studioLook({ center: [0, 0, 16], radius: 42, sunDir: [.8, -.35, .75], sun: 2.6, sky: 1.9, env: .75, rimDir: [-.6, .7, .6], rim: .8 });
        const off = ramp(t, 3.3, 4.5), gone = ramp(t, 4.3, 5.1), g = ramp(t, 6.9, 7.5), k = kinds.findLast(q => t >= q[0]), on = k ? ramp(t, k[0], k[0] + .5) : 0;
        explode(p => cover(p) ? [-3 * gone, -30 * gone, -13 * off - 3 * gone] : [0, 0, 0]);
        const pin = wide(t, 2.2, 2.6, 3.1, 3.4); style(p => { if (quarter(p) && pin > .02) return ['#ffb020', .7 * pin]; if (cover(p)) return 1 - ramp(t, 4.5, 5.1); if (p.wire) { if (!k) return 1; return k[1].includes(p.wire.kind) ? 1 : 1 - .85 * (t < 10 ? on : 1); } if (isE(p) || motor(p)) return 1; return g > .5 ? (sub(p) === 'Bumpers' ? 0 : 'ghost') : 1; });
        return cam(c(t)); } }); }

  // 4 ------------------------------------------------ two Seeds go in, the first is left alone
  { const v = 46, roll = 118, dur = 10, near = p => p.wire ? p.wire.pts.some(q => q[1] < -5.6) : p.c[1] < -5.2 && !/^(R1|R2|L1|L2|Kick)/i.test(p.name), t1 = 1.9, x1 = 14.9, t2 = 5.0;
    const start = o.near(x1, M.seed.D / 2), sp = roll * .8, park1 = t1 + (sS1 - start) / sp, park2 = t2 + (sS2 - start) / sp, inside = (t, tc, stop) => t < tc ? null : start + (stop - start) * Math.min(1, (t - tc) / ((stop - start) / sp));
    const rpm = 60 * roll / (2 * Math.PI * 1.06), rs = spinUp(t => t < park2 ? rpm : 0, dur), ks = spinUp(t => t < park1 ? rpm : 0, dur), BLUE = '#3f8cff';
    const X = t => v * (t < 2.6 ? t : 2.6 + (t - 2.6) * .45), xOf = t => -215 + X(Math.min(t, 6.6)), wp = (t, q) => { const [x, z] = q; return W(...inField({ x: xOf(t), y: 0, z: 0, yaw: 0, pitch: 0 }, x, -9.3, z)); }, W = o.W;
    const c = keys([{ t: 0, p: [30, -48, 13], a: [12, 0, 5], fov: 32, ap: .3 }, { t: 2.6, p: [14, -36, 12], a: [6, 0, 6], fov: 32, ap: .2 }, { t: 4.6, p: [5, -38, 13], a: [4, 0, 6.8], fov: 31, ap: .2 }, { t: 10, p: [3, -40, 14], a: [3.5, 0, 7], fov: 31, ap: .2 }]);
    add('Intake', dur, { caption: t => t < 3.2 ? { title: 'Intake', lines: [], a: wide(t, .5, .9, 2.8, 3.2) } : t < 7.4 ? { title: 'Indexer', lines: ['2 stages, 2 motors'], a: wide(t, 3.4, 3.8, 7, 7.4) } : { title: 'Two Seeds', lines: [], a: ramp(t, 7.6, 8) },
      labels: t => { const a = wide(t, 3.5, 3.9, 6.9, 7.3), b = wide(t, 3.5, 3.9, park2 - .3, park2); return [{ at: wp(t, D.L2), text: 'Stopped', dx: -70, dy: -150, a }, { at: wp(t, D.KICK), text: 'Stopped', dx: -120, dy: -95, a }, { at: wp(t, D.L1), text: 'Turning', dx: 40, dy: -170, a: b }, { at: wp(t, D.R2), text: 'Turning', dx: 90, dy: -130, a: b }]; },
      at: t => { scene(true); detail(true); const x = xOf(t), pose = { x, y: 0, z: 0, yaw: 0, pitch: 0 }; bot.setPose(pose); rest(); spins({ rollers: rs(t), kicker: ks(t), drum: 0 });
        ['fl', 'fr', 'rl', 'rr'].forEach(n => bot._set(`wheel_${n}`, (x + 215) / 2 / D2R)); studioLook({ center: [x, 0, 6], radius: 46, sun: 2.6, sky: 1.6, env: .55, sunDir: [.3, -.7, .9] }); explode(() => [0, 0, 0]); setCut(-9.4, pose);
        const hold = .28 * (1 - ramp(t, park1 - .05, park1 + .25)) * ramp(t, 1, 1.5), run = .28 * (1 - ramp(t, park2, park2 + .3)) * ramp(t, 1, 1.5);
        style(p => near(p) ? 0 : sub(p) === 'Bumpers' ? 'cut' : /^(l1|r2|r1)$/.test(p.group) && run > .02 ? [BLUE, run] : /^(l2|kicker)$/.test(p.group) && hold > .02 ? [BLUE, hold] : 1);
        [[t1, sS1], [t2, sS2]].forEach(([tc, stop], i) => { const q = inside(t, tc, stop); if (q === null) putSeed(i, xOf(tc) + x1, 0, M.seed.D / 2, 0, 0); else { const [a, b] = along(q); putSeed(i, x + a, 0, b, 0, -(q - start) * 14); } });
        for (let i = 2; i < 9; i++) putSeed(i, -160 + i * 31 % 170, (i % 2 ? 1 : -1) * (26 + i * 13 % 50), M.seed.D / 2, i * 47, 0); return cam(c(t), pose); } }); }

  // 5 ------------------------------------------------ hood travel, then one shot in slow motion
  { const dur = 13, th = 48, vq = 7.4, slow = .035, near = p => p.wire ? p.wire.pts.some(q => q[1] < -5.6) : p.c[1] < -5.0 && !['drum'].includes(p.group), hood = keys([{ t: 0, h: 68 }, { t: 1, h: 68 }, { t: 3.2, h: D.HOOD_MIN }, { t: 3.8, h: D.HOOD_MIN }, { t: 5.6, h: th }, { t: 13, h: th }]);
    const rpm = t => t < 6.8 ? 2.6e3 * ramp(t, 3.6, 6.4) * (t < 6 ? 1 : 1) : 2.6e3 * slow, dr = spinUp(t => t < 6.6 ? 300 * ramp(t, 3.4, 6) : mix(300, 2600 * slow, ramp(t, 6.6, 6.9)), dur), kc = spinUp(t => t < 6.8 ? 0 : 1400 * slow, dur), ts = 7.0, wr = 2.4;
    const c = keys([{ t: 0, p: [18, -52, 24], a: [-5, 0, 10], fov: 27, ap: .35, f: [-6, -5, 11] }, { t: 3.6, p: [-20, -44, 23], a: [-8, 0, 12], fov: 26, ap: .35, f: [-9, -5, 12] }, { t: 6.6, p: [-3, -50, 17], a: [-4, 0, 12.5], fov: 28, ap: .2 }, { t: 10, p: [3, -50, 17], a: [0, 0, 14.5], fov: 29, ap: .2 }, { t: 13, p: [14, -52, 20], a: [6, 0, 19], fov: 32, ap: .2 }]);
    add('Shooter', dur, { caption: t => t < 3.4 ? { title: 'Hood', lines: ['12 to 68 degrees'], a: ramp(t, .5, .9) * (1 - ramp(t, 3, 3.4)) } : t < 6.8 ? { title: 'Drum', lines: ['2 Kraken X60, 4 in'], a: ramp(t, 3.6, 4) * (1 - ramp(t, 6.4, 6.8)) } : { title: 'Shot', lines: ['1/30 speed'], a: ramp(t, 7, 7.4) },
      at: t => { scene(); detail(true); bot.setPose(HOME); rest(); bot.setJoints({ hood: hood(t).h }); spins({ drum: dr(t), kicker: kc(t), rollers: 0 }); studioLook({ radius: 32, center: [0, 0, 10], sunDir: [.5, -.8, .8], sky: 1.7 }); explode(() => 0); setCut(-9.4); style(p => sub(p) === 'Bumpers' ? (near(p) ? 0 : 'cut') : near(p) && !(sub(p) === 'Hood' && t < 5) ? (t < 5 && sub(p) === 'Shooter' ? 1 : 0) : 1);
        const u = (t - ts) / wr; if (u < 0) putSeed(0, ...[D.S1[0], 0, D.S1[1]]); else if (u < 1) { const [x, z] = wrap(th, u * u * .35 + u * .65); putSeed(0, x, 0, z, 0, -u * 330); } else { const [x, z] = shot(th, vq)((t - ts - wr) * slow * .62); putSeed(0, x, 0, z, 0, -330 - (t - ts - wr) * 60); }
        return cam(c(t)); } }); }

  // 6 ------------------------------------------------ one cycle on the field
  { const gap = 72, r = row('silo', gap), faceY = F.FIELD_W / 2 - F.SILO_GUARD_GAP - F.SILO_D, sx = F.SILO_X - F.SILO_HOLE_Y, end = { x: sx, y: faceY - gap - D.FACE, yaw: 90 }, th = r[1], v = r[2];
    const P = keys([{ t: 0, x: -205, y: -46, yaw: 0 }, { t: 1.1, x: -62, y: -48, yaw: -3 }, { t: 1.9, x: 16, y: -46, yaw: 22 }, { t: 3.1, x: sx, y: -14, yaw: 88 }, { t: 3.7, ...end }, { t: 20, ...end }]);
    // screen time -> field time: real time, then slow while the second Seed is in the air
    const real = 5.2, slowK = .22, clock = t => t < 4.9 ? t : 4.9 + (t - 4.9) * slowK, dur = 11, fire = [4.35, 4.85], Tf = 12;
    const pose = t => ({ ...P(t), z: 0, pitch: 0 }), hood = t => mix(D.HOOD_MAX, th, ramp(t, 2.4, 3.4)), dip = t => fire.reduce((a, f) => a - (t > f ? .14 * Math.exp(-(t - f) / .12) : 0), 1), dr = spinUp(t => r[3] * ramp(t, 1.2, 3) * dip(t), Tf), rl = spinUp(t => t < 2.6 ? 1500 : t > 4.2 ? 700 : 0, Tf), kk = spinUp(t => t > 4.2 ? 1400 : 0, Tf);
    const WM = ['fl', 'fr', 'rl', 'rr'].map((n, i) => { const lx = i < 2 ? D.WX : -D.WX, ly = i % 2 ? -D.WY : D.WY, A = [0], S = [0], q = t => inField(pose(t), lx, ly, 0); for (let k = 1; k <= Tf * 120; k++) { const t = k / 120, a = q(t - 1 / 120), b = q(t), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); let an = l > .004 ? Math.atan2(dy, dx) / D2R - pose(t).yaw : S[k - 1]; while (an - S[k - 1] > 180) an -= 360; while (an - S[k - 1] < -180) an += 360; S.push(mix(S[k - 1], an, .25)); A.push(A[k - 1] + l / D.WHEEL_R / D2R); } return { n, A, S }; });
    const got = [[1.02, sS1], [1.72, sS2]].map(([tc, stop]) => { const q = pose(tc), [x, y] = inField(q, 15, 0, 0); return { tc, stop, x, y, yaw: q.yaw }; }), start = o.near(15, M.seed.D / 2);
    // loose Seeds, none in the robot's way or right in front of the lens
    const lane = Array.from({ length: 40 }, (_, i) => pose(i / 10)), loose = []; for (let i = 1; loose.length < 24 && i < 400; i++) { const x = (i * .7548776662) % 1 * 330 - 180, y = (i * .5698402910) % 1 * 235 - 125; if (lane.every(q => Math.hypot(q.x - x, q.y - y) > 33) && [[-2, -48], [-12, -62], [-26, -84], [-52, -98], [-84, -98], [-104, -96]].every(q => Math.hypot(q[0] - x, q[1] - y) > 42) && Math.abs(y) < 92 && loose.every(q => Math.hypot(q[0] - x, q[1] - y) > 17)) loose.push([x, y, i * 137.5]); }
    const c = keys([{ t: 0, p: [-104, -96, 22], a: [-186, -46, 8], fov: 32, ap: .4 }, { t: .55, p: [-88, -98, 24], a: [-128, -46, 8], fov: 38, ap: .3 }, { t: 1.1, p: [-66, -99, 28], a: [-54, -46, 9], fov: 42, ap: .3 }, { t: 1.9, p: [-38, -94, 31], a: [16, -42, 9], fov: 38, ap: .3 }, { t: 3.1, p: [-20, -78, 32], a: [60, -4, 16], fov: 38, ap: .2 }, { t: 4.8, p: [-12, -62, 32], a: [70, 60, 30], fov: 39, ap: .15 }, { t: 11, p: [-2, -48, 38], a: [72, 70, 33], fov: 38, ap: .15 }]);
    add('One cycle', dur, { caption: t => t < 3.4 ? { title: 'Two Seeds', lines: [], a: ramp(t, .4, .8) * (1 - ramp(t, 3, 3.4)) } : { title: `Silo from ${gap / 12} ft`, lines: [`Hood ${th} degrees, drum ${r[3].toLocaleString('en-US')} rpm`], a: ramp(t, 3.6, 4) },
      at: s => { const t = clock(s), q = pose(t); scene(true); flat(); detail(false); bot.setPose(q); rest(); bot.setJoints({ hood: hood(t) }); spins({ drum: dr(t), rollers: rl(t), kicker: kk(t) }); for (const m of WM) { const k = clamp(t * 120, 0, Tf * 120 - 1), i = Math.floor(k); bot._set(`steer_${m.n}`, mix(m.S[i], m.S[i + 1], k - i)); bot._set(`wheel_${m.n}`, mix(m.A[i], m.A[i + 1], k - i)); }
        const cc = c(s); studioLook({ center: [mix(q.x, 66, ramp(s, 4, 6)), mix(q.y, 50, ramp(s, 4, 6)), 20], radius: 90, sun: 2.4, sky: 1.6, env: .5, sunDir: [.5, -.5, 1] });
        got.forEach((g, i) => { const f = fire[i], yawIn = i ? 35 : -20; if (t < g.tc) return putSeed(i, g.x, g.y, M.seed.D / 2, g.yaw + yawIn, 0); if (t < f) { const d = Math.min(start + 105 * (t - g.tc), i && t > fire[0] + .1 ? Math.min(sS1, sS2 + 60 * (t - fire[0] - .1)) : g.stop), [x, z] = along(d); return putSeed(i, ...inField(q, x, 0, z), q.yaw + yawIn * (1 - ramp(t, g.tc, g.tc + .15)), -d * 14); }
          const tw = .055, u = (t - f) / tw; if (u < 1) { const [x, z] = wrap(th, u); return putSeed(i, ...inField(q, x, 0, z), q.yaw, -u * 330); } const [x, z] = shot(th, v)(t - f - tw), stopX = D.FACE + gap + 14; if (x < stopX) return putSeed(i, ...inField(q, x, 0, z), q.yaw, -330 - (t - f - tw) * 900); const tt = t - f - tw; putSeed(i, ...inField(q, stopX + 5, i * 9 - 4, Math.max(43, z - 10 * tt)), q.yaw + 25, 0, 8); });
        loose.forEach(([x, y, w], i) => putSeed(i + 2, x, y, M.seed.D / 2, w, 0));
        return cam(cc); } }); }

  // 7 ------------------------------------------------ the climber, step by step
  { const isH = p => sub(p) === 'Ramp hooks' || p.path === 'Hood/Hook trip', hookLb = M.parts.filter(p => sub(p) === 'Ramp hooks').reduce((a, p) => a + p.lb, 0), H = D.HPIV, STOW = D.HOOK_STOW, W = o.W, RED = '#ff3b30', GOLD = '#ffb020';
    const at = (g, p) => { const n = bot.groups[g], v = new THREE.Vector3(p[0] - M.groups[g].origin[0], p[1] - M.groups[g].origin[1], p[2] - M.groups[g].origin[2]); return n.localToWorld(v); };      // a point that moves with group g, zero-pose inches
    const pol = (r, a) => [H[0] + r * Math.cos(a * D2R), H[1] + r * Math.sin(a * D2R)], tipP = [-34.9, 0], toe = (y = 8.05) => [tipP[0], y, .4];

    // 7a: what it is made of, everything else see-through
    { const dur = 6, c = keys([{ t: 0, p: [-56, 38, 28], a: [-5, 0, 6.5], fov: 27 }, { t: 6, p: [-46, 46, 23], a: [-5, 0, 6.5], fov: 26 }]);
      add('Climber', dur, { caption: t => ({ title: 'Climber', lines: [`2 springs, 1 latch, ${hookLb.toFixed(0)} lb`], a: wide(t, .4, .8, 5.6, 5.95) }),
        labels: t => { const f = (a, l) => ({ ...l, a: wide(t, a, a + .3, 5.6, 5.9) }); return [f(1.0, { at: at('hooks', [-26, 8.05, 4.6]), text: 'Hook arms', sub: 'one axle, both move together', dx: -250, dy: -40 }), f(1.7, { at: at('chassis', [H[0], 2, H[1] + .5]), text: 'Torsion springs', sub: 'wound to throw the arms back', dx: 40, dy: -330 }), f(2.4, { at: at('chassis', [-12.3, 0, 4.9]), text: 'Latch', sub: 'holds both arms down', dx: -110, dy: 230 }), f(3.1, { at: new THREE.Vector3(...[]).copy(W(-7.8, -2.6, 4.3)), text: 'Cord to the hood', sub: 'slack while shooting', dx: 250, dy: 190 })]; },
        at: t => { scene(); detail(true); bot.setPose(HOME); rest(); studioLook({ radius: 34, center: [-6, 0, 7], sunDir: [-.7, .6, .9], sun: 3, sky: 2, env: .8 }); explode(() => [0, 0, 0]); const g = ramp(t, .2, .9); style(p => isH(p) ? 1 : sub(p) === 'Bumpers' ? 0 : g > .5 ? 'ghost' : 1); return cam(c(t)); } }); }

    // 7b: the latch lets go, close up and slow
    { const dur = 8.5, t0 = 5.35, hood = keys([{ t: 0, h: 40 }, { t: .5, h: 40 }, { t: 5.2, h: D.HOOD_TRIP }, { t: 20, h: D.HOOD_TRIP }]), swing = t => { const k = clamp((t - t0) / 5.2); return STOW * (1 - k * k * (1.6 - .6 * k)); };
      const keep = p => (isH(p) || /Hood rib R|Lip tube|Second tube/i.test(p.name)) && !/left|bushing 1|pawl spring/i.test(p.name), c = keys([{ t: 0, p: [-20, 30, 10.5], a: [-10.6, 0, 6.4], fov: 24 }, { t: 2.6, p: [-17, 27, 8], a: [-11.7, 0, 5.4], fov: 17 }, { t: 5.3, p: [-16, 27, 7.4], a: [-12, 0, 5.4], fov: 15 }, { t: 6.4, p: [-17, 28, 8], a: [-12.2, 0, 6], fov: 20 }, { t: 8.5, p: [-24, 38, 12], a: [-13.4, 0, 9.5], fov: 31 }]);
      add('Latch', dur, { fade: [.3, .3], caption: t => t < 5.1 ? { title: 'Hood pulls the cord', lines: [], a: wide(t, .4, .8, 4.7, 5.1) } : { title: 'Latch open', lines: [], a: ramp(t, 5.4, 5.75) },
        labels: t => [{ at: at('latch', [-12.35, .3, 4.95]), text: 'Pawl', dx: -150, dy: 150, a: wide(t, .9, 1.2, 5, 5.3) }, { at: at('hooks', [-13.24, .3, 7.94]), text: 'Roller on the hook axle', dx: 230, dy: 30, a: wide(t, 1.4, 1.7, 5, 5.3) }, { at: at('chassis', [H[0], -2, H[1] + .55]), text: 'Spring', dx: 150, dy: -170, a: wide(t, 1.9, 2.2, 5, 5.3) }, { at: (() => { const q = bot.cordLine(); return W(...q[Math.floor(q.length * .55)]); })(), text: t > 4.2 ? 'Tight' : 'Cord', dx: -150, dy: -170, a: wide(t, 2.4, 2.7, 6.2, 6.5) }],
        at: t => { scene(); detail(true); bot.setPose(HOME); rest(); bot.setJoints({ hood: hood(t).h }); bot.setJoints({ hooks: t > t0 ? swing(t) : STOW }); studioLook({ radius: 16, center: [-11, 0, 6], sunDir: [-.5, .75, .8], sun: 3, sky: 2.1, env: .85 }); explode(() => [0, 0, 0]);
          setCut(.44, null, -1); style(p => keep(p) ? (/pawl$/i.test(p.name) ? [GOLD, .35] : /Latch roller/.test(p.name) ? [RED, .4] : /Latch bracket$|Hook axle|Latch fork$|Pawl shaft/.test(p.name) ? 'cut' : 1) : (sub(p) === 'Chassis' && !/pan/i.test(p.name)) ? 'ghost' : 0); return cam(c(t)); } }); }

    // 7c: both arms swing over the back
    { const dur = 4.5, t0 = .8, swing = t => { const k = clamp((t - t0) / 1.9), a = STOW * (1 - k * k * (1.6 - .6 * k)); return k < 1 ? Math.min(a, -4.9) : -4.9 - 5 * Math.exp(-(t - t0 - 1.9) * 5) * Math.abs(Math.sin((t - t0 - 1.9) * 9)); };
      const c = keys([{ t: 0, p: [-40, 74, 22], a: [-6, 0, 10], fov: 30 }, { t: 4.5, p: [-52, 78, 24], a: [-11, 0, 10], fov: 31 }]);
      add('Swing', dur, { fade: [.25, .3], caption: t => ({ title: 'Hooks out', lines: ['1/4 speed'], a: wide(t, .4, .8, 4.1, 4.45) }),
        at: t => { scene(); flat(); detail(false); bot.setPose(HOME); rest(); bot.setJoints({ hood: D.HOOD_TRIP + 40 * ramp(t, 2.6, 4.2), hooks: swing(t) }); studioLook({ radius: 44, center: [-8, 0, 9], sunDir: [-.4, .8, .8] }); return cam(c(t)); } }); }

    const A = D.BARN_A * D2R, foot = -F.FIELD_L / 2 + F.BARN_GAP + F.BARN_D, top = foot - F.BARN_D, tA = Math.tan(A), cA = Math.cos(A), sA = Math.sin(A);
    const ground = (x, r) => Math.max(r, r / cA + (foot - x) * tA), circles = [[-16.6, 3.1, .6], [16.6, 3.1, .6], [-D.WX, D.WHEEL_R, D.WHEEL_R], [D.WX, D.WHEEL_R, D.WHEEL_R]], CG = [-1.5, 6.5], memo = new Map();
    const settle = x => { const k = Math.round(x * 50); if (memo.has(k)) return memo.get(k); const X = k / 50, height = p => { const c = Math.cos(p), s = Math.sin(p); let z = -1e9; for (const [a, b, r] of circles) z = Math.max(z, ground(X + a * c + b * s, r) - (-a * s + b * c)); return z; }, cg = p => height(p) - CG[0] * Math.sin(p) + CG[1] * Math.cos(p); let lo = -.05, hi = A + .06; for (let i = 0; i < 60; i++) { const a = lo + (hi - lo) * .382, b = lo + (hi - lo) * .618; if (cg(a) < cg(b)) hi = b; else lo = a; } const p = (lo + hi) / 2, q = { x: X, y: 0, z: height(p), yaw: 0, pitch: p / D2R }; memo.set(k, q); return q; };
    const lerpPose = x => { const a = settle(Math.floor(x * 50) / 50), b = settle(Math.floor(x * 50) / 50 + .02), f = x * 50 - Math.floor(x * 50); return { x, y: 0, z: mix(a.z, b.z, f), yaw: 0, pitch: mix(a.pitch, b.pitch, f) }; };
    // hook outline points (deployed, robot frame) that rest on carpet or ramp
    const R = D.RIDGE, w = [-cA, -sA], d = [sA, -cA], rp = (a, b) => [R[0] + w[0] * a + d[0] * b, R[1] + w[1] * a + d[1] * b], tip = [[...rp(.62, 1.35), .42], [...rp(.62, -.55), .5], [-34.0, .28, .26], [-33, .28, .26], [-31.9, .28, .26]];
    const surf = x => x < top ? -50 : Math.max(0, (foot - x) * tA), clear = (q, ang) => { const a = ang * D2R, m = Math.cos(a), n = Math.sin(a), pc = Math.cos(q.pitch * D2R), ps = Math.sin(q.pitch * D2R); let g = 1e9; for (const [px, pz, r] of tip) { const dx = px - H[0], dz = pz - H[1], X = H[0] + dx * m - dz * n, Z = H[1] + dx * n + dz * m, wx = q.x + X * pc + Z * ps, wz = q.z - X * ps + Z * pc; for (let k = 0; k < 7; k++) { const e = -r + k * r / 3, h = Math.sqrt(Math.max(0, r * r - e * e)); if (wx + e > top) g = Math.min(g, wz - h - surf(wx + e)); } } return g; };
    const hookAt = (q, want) => { if (clear(q, want) >= 0) return want; let lo = -120, hi = want; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (clear(q, m) >= 0) lo = m; else hi = m; } return lo; };
    const park = foot - D.PARK_S * cA, seedsAround = () => { for (let i = 0; i < 8; i++) putSeed(i, -200 + i * 19, 34 + (i * 37) % 60, M.seed.D / 2, i * 61, 0); };
    const hold = (x, wheels = true) => { const q = lerpPose(x); bot.setPose(q); rest(); if (wheels) ['fl', 'fr', 'rl', 'rr'].forEach(n => bot._set(`wheel_${n}`, (q.x + 262) / D.WHEEL_R / D2R)); return q; };
    // the last inches, from the real hook outline against the ramp (inches past the parked spot along the slope, arm angle): it is free at 0.38, and the wall is met at 1.3
    const RIDE = [[-99, -4.9], [-.15, -4.9], [0, -4.7], [.1, -4.6], [.2, -4.4], [.3, -4.1], [.35, -3.8], [.38, -3.6]], past = x => (park - x) / cA, rideAt = x => { const e = past(x), i = Math.max(1, RIDE.findIndex(r => r[0] >= e)), [a0, b0] = RIDE[i - 1], [a1, b1] = RIDE[i] ?? RIDE.at(-1); return mix(b0, b1, clamp((e - a0) / (a1 - a0))); };
    const over = park - .6 * cA, xDrop = park - .41 * cA, ride = -3.6;

    // 7d: back up the Barn
    { const dur = 6.5, X = keys([{ t: 0, x: -256 }, { t: .4, x: -257 }, { t: 2.6, x: foot + 6 }, { t: 6.5, x: park + 2.2 }]), c = keys([{ t: 0, p: [-226, -74, 30], a: [-272, 0, 9], fov: 34, ap: .25 }, { t: 2.8, p: [-262, -84, 28], a: [-303, 0, 13], fov: 34, ap: .25 }, { t: 6.5, p: [-300, -76, 40], a: [-326, 0, 20], fov: 32, ap: .25 }]);
      add('Climb', dur, { fade: [.3, .25], caption: t => ({ title: 'Back up the Barn', lines: [], a: wide(t, .5, .9, 6, 6.4) }),
        at: t => { scene(true); flat(); detail(false); const q = hold(X(t).x); bot.setJoints({ hooks: hookAt(q, 0) }); studioLook({ center: [q.x - 8, 0, 14], radius: 52, sun: 2.5, sky: 1.6, env: .5, sunDir: [.5, -.8, .9] }); seedsAround(); return cam(c(t)); } }); }

    // 7e: the catch, ramp and wall cut open just in front of the right hook
    { const dur = 9, tx = t => t < 4.2 ? mix(park + 2.2, xDrop, t / 4.2) : t < 4.9 ? mix(xDrop, over, (t - 4.2) / .7) : t < 6 ? over : mix(over, park, ramp(t, 6, 7.4)), fall = t => t < 4.2 ? rideAt(tx(t)) : mix(ride, 0, clamp((t - 4.2) / .55) ** 2);
      const E = [top, F.BARN_H], c = keys([{ t: 0, p: [E[0] + 6, -62, E[1] + 5], a: [E[0] + 5, -8, E[1] + 1.2], fov: 17 }, { t: 4.2, p: [E[0] + 3, -60, E[1] + 4], a: [E[0] + 2.6, -8, E[1] + .4], fov: 13 }, { t: 9, p: [E[0] + 4, -60, E[1] + 5], a: [E[0] + 3.2, -8, E[1] + .3], fov: 14 }]);
      add('Catch', dur, { fade: [.25, .3], caption: t => t < 4.3 ? { title: 'The catch', lines: [], a: wide(t, .4, .8, 3.9, 4.25) } : t < 6.2 ? { title: 'Hook behind the edge', lines: [], a: wide(t, 4.4, 4.7, 5.85, 6.15) } : { title: 'Hanging', lines: ['Motors off'], a: ramp(t, 6.4, 6.8) },
        labels: t => [{ at: at('hooks', [-32.6, -8.5, .3]), text: 'Slider', dx: 90, dy: 130, a: wide(t, .8, 1.1, 3.6, 3.9) }, { at: at('hooks', [...rp(.6, .9).slice(0, 1), -8.5, rp(.6, .9)[1]]), text: 'Hardened hook tip', dx: -110, dy: 170, a: wide(t, 1.4, 1.7, 3.6, 3.9) }, { at: W(top - F.BARN_GAP - .5, -8.7, E[1] + 3.4), text: 'Alliance wall', sub: '2 in behind the edge', dx: -80, dy: -120, a: wide(t, 2, 2.3, 3.6, 3.9) }, { at: W(top, -8.7, E[1] - .1), text: 'Barn edge', dx: 160, dy: 150, a: wide(t, 6.8, 7.1, 9, 9.3) }],
        at: t => { scene(true); flat(); detail(false); sliceField({ cut: /Barn$|wall base/i, hide: /glass|wall frame/i }, -8.62); const q = hold(tx(t)); bot.setJoints({ hooks: past(q.x) < -.3 ? Math.min(fall(t), hookAt(q, 0)) : fall(t) }); studioLook({ center: [E[0] + 4, -4, E[1]], radius: 16, sun: 2.7, sky: 1.9, env: .7, sunDir: [.35, -.85, .6] }); return cam(c(t)); } }); }

    // 7f: hanging
    { const dur = 5, c = keys([{ t: 0, p: [-292, -62, 50], a: [-326, 0, 19], fov: 33, ap: .2, f: [-326, -10, 19] }, { t: 5, p: [-262, -72, 46], a: [-322, 0, 16], fov: 34, ap: .2, f: [-322, -10, 17] }]);
      add('Hanging', dur, { fade: [.3, .3], caption: t => ({ title: 'Climbed', lines: [], a: wide(t, .5, .9, 4.6, 4.95) }),
        at: t => { scene(true); flat(); detail(false); hold(park); bot.setJoints({ hood: REST.hood, hooks: 0 }); studioLook({ center: [-328, 0, 16], radius: 52, sun: 2.5, sky: 1.6, env: .5, sunDir: [.5, -.8, .9] }); seedsAround(); return cam(c(t)); } }); } }

  // 8 ------------------------------------------------ bumper swap
  { const blue = new Map(), red = /Cordura, red/, dur = 6; let is = false; const swap = b => { if (b === is) return; is = b; bot.root.traverse(m => { if (m.isMesh && red.test(m.material.name)) { if (!blue.has(m.material.uuid)) { const k = m.material; blue.set(k.uuid, { mat: k, red: k.color.clone(), blue: k.color.clone().set('#123a8c') }); } } }); for (const e of blue.values()) e.mat.color.copy(b ? e.blue : e.red); };
    const c = keys([{ t: 0, p: [26, -34, 21], a: [7, -12, 5], fov: 30, ap: .2 }, { t: 1.4, p: [24, -44, 23], a: [6, -10, 7], fov: 32, ap: .2 }, { t: 3.2, p: [2, -76, 30], a: [0, 0, 11], fov: 34, ap: .15 }, { t: 6, p: [-34, -66, 30], a: [0, 0, 9], fov: 32, ap: .15 }]);
    add('Bumper swap', dur, { caption: t => ({ title: 'Bumper swap', lines: [], a: ramp(t, .3, .7) * (1 - ramp(t, 5.5, 5.9)) }), at: t => { swap(t > 2.6 && t < 5.95); scene(); flat(); detail(false); bot.setPose(HOME); rest(); const z = t < 2.6 ? 34 * ramp(t, .5, 2.4) : 34 * (1 - ramp(t, 2.8, 4.7)); bot.setJoints({ bumpers: z }); studioLook({ radius: 40 }); const cc = cam(c(t)); if (t >= dur - .001) swap(false); return cc; } });
    // 9 ---------------------------------------------- last look
    const e = keys([{ t: 0, p: [52, 46, 14], a: [0, 0, 8], fov: 30, ap: .35, f: [12, 9, 6] }, { t: 7, p: [62, -20, 22], a: [0, 0, 8], fov: 29, ap: .3, f: [10, -4, 7] }]);
    add('End', 7, { fade: [.3, 1.2], caption: t => ({ title: 'OPUS', lines: ['BeforeCore 2027'], a: ramp(t, 1, 1.6) }), at: t => { swap(false); scene(); flat(); detail(false); bot.setPose(HOME); rest(); bot.setJoints({ hood: mix(68, 44, ramp(t, .5, 2.5)) }); studioLook({}); return cam(e(t)); } }); }
}
