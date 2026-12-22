// Does the robot pass through the field?  node tools/web/clash.mjs [build folder] [step in s, .05] [list gaps under this many inches, 0]
// Moves every robot part along the inspector's full match cycle (web/inspect/cycle.js) and through the saved states, and tests its triangles against
// every solid of the field. Allowed: wheels, skids and hooks resting on the ramp or the carpet, up to REST inches deep. Exit code 1 when anything else touches.
import { build } from 'esbuild';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
const here = dirname(fileURLToPath(import.meta.url)), web = resolve(here, '../../web'), B = resolve(process.argv[2] || resolve(here, '../../build')), STEP = +process.argv[3] || .05, NEAR = +process.argv[4] || 0, REST = .12;
const tmp = mkdtempSync(`${tmpdir()}/clash-`), out = `${tmp}/m.mjs`;
await build({ stdin: { contents: `export * as THREE from 'three'; export { unpack, buildScene } from ${JSON.stringify(web + '/shared/pack.js')}; export { Cycle } from ${JSON.stringify(web + '/inspect/cycle.js')};`, resolveDir: here }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', plugins: [{ name: 'p', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: resolve(`${web}/shared/vendor/three/three.module.js`) })); } }] });
const { THREE, unpack, buildScene, Cycle } = await import(pathToFileURL(out)); rmSync(tmp, { recursive: true, force: true });
const man = JSON.parse(readFileSync(`${B}/manifest.json`)), D2R = Math.PI / 180, IN = .0254, byId = new Map(man.parts.map(p => [p.id, p]));

// ---- every part as triangles in inches, Z up, joints at zero
const Z = new THREE.Matrix4().set(1 / IN, 0, 0, 0, 0, 0, -1 / IN, 0, 0, 1 / IN, 0, 0, 0, 0, 0, 1);
function box(p) { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[i + k]); b[k + 3] = Math.max(b[k + 3], p[i + k]); } return b; }
async function load(file) {
  const s = buildScene(await unpack(new Uint8Array(readFileSync(`${B}/web/${file}`)))); s.updateMatrixWorld(true); const list = [];
  s.traverse(o => { if (o.userData?.id === undefined) return; const P = [], T = []; o.traverse(m => { if (!m.isMesh) return; const M = Z.clone().multiply(m.matrixWorld), a = m.geometry.attributes.position, v = new THREE.Vector3(), o0 = P.length / 3; for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(M); P.push(v.x, v.y, v.z); } for (const i of m.geometry.index.array) T.push(i + o0); });
    const p = Float64Array.from(P); list.push({ id: o.userData.id, p, t: Uint32Array.from(T), b: box(p), part: byId.get(o.userData.id) }); }); return list;
}
const hit = (a, b, m = 0) => { for (let k = 0; k < 3; k++) if (a[k] > b[k + 3] + m || b[k] > a[k + 3] + m) return false; return true; };
const field = await load('field.bin'), own = new Set(field.map(f => f.id)), robot = (await load('robot_light.bin')).filter(r => r.part && !own.has(r.id));
const G = man.groups, M4 = () => new THREE.Matrix4();
function groupM(j) { const m = {}, get = g => { if (m[g]) return m[g]; const d = G[g], v = j[g] || 0, ax = new THREE.Vector3(...d.axis), o = d.origin, L = d.kind === 'slide' ? M4().makeTranslation(ax.x * v, ax.y * v, ax.z * v) : M4().makeTranslation(...o).multiply(M4().makeRotationAxis(ax, v * D2R)).multiply(M4().makeTranslation(-o[0], -o[1], -o[2])); return m[g] = d.parent && G[d.parent] ? get(d.parent).clone().multiply(L) : L; }; for (const g in G) get(g); return m; }
const poseM = p => M4().makeTranslation(p.x, p.y, p.z).multiply(M4().makeRotationZ(p.yaw * D2R)).multiply(M4().makeRotationY(p.pitch * D2R));

// ---- point in solid, depth, triangle against triangle
const X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function ray(F, i, x, y, z, d) { const p = F.p, a = F.t[i] * 3, b = F.t[i + 1] * 3, c = F.t[i + 2] * 3, e1 = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], e2 = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]], h = X(d, e2), q = dot(e1, h); if (Math.abs(q) < 1e-12) return -1; const s = [x - p[a], y - p[a + 1], z - p[a + 2]], u = dot(s, h) / q; if (u < 0 || u > 1) return -1; const w = X(s, e1), v = dot(d, w) / q; if (v < 0 || u + v > 1) return -1; return dot(e2, w) / q; }
const inside = (F, x, y, z) => { let n = 0; const d = [.5773, .3141, .7537]; for (let i = 0; i < F.t.length; i += 3) if (ray(F, i, x, y, z, d) > 0) n++; return n & 1; };
const tri = new THREE.Triangle(), V = (p, i) => new THREE.Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]), cp = new THREE.Vector3();
function dist(F, x, y, z) { let d = 1e9; const q = new THREE.Vector3(x, y, z), T = F.tri ||= Array.from({ length: F.t.length / 3 }, (_, i) => new THREE.Triangle(V(F.p, F.t[3 * i]), V(F.p, F.t[3 * i + 1]), V(F.p, F.t[3 * i + 2]))); for (const t of T) { t.closestPointToPoint(q, cp); d = Math.min(d, cp.distanceTo(q)); } return d; }
/** Null, or how deep and where robot part R (moved by m) goes into field part F. */
function clash(R, m, F, near) {
  const e = m.elements, n = R.p.length / 3, W = R.w ||= new Float64Array(n * 3); if (R.at !== m) { R.at = m; for (let i = 0; i < n; i++) { const x = R.p[3 * i], y = R.p[3 * i + 1], z = R.p[3 * i + 2]; W[3 * i] = e[0] * x + e[4] * y + e[8] * z + e[12]; W[3 * i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; W[3 * i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } R.wb = box(W); }
  if (!hit(R.wb, F.b, near)) return null; let depth = 0, at = null, gap = 1e9; const b = F.b;
  for (let i = 0; i < n; i++) { const x = W[3 * i], y = W[3 * i + 1], z = W[3 * i + 2]; if (x < b[0] - near || x > b[3] + near || y < b[1] - near || y > b[4] + near || z < b[2] - near || z > b[5] + near) continue; if (inside(F, x, y, z)) { const d = dist(F, x, y, z); if (d > depth) { depth = d; at = [x, y, z]; } } else if (near && !depth) gap = Math.min(gap, dist(F, x, y, z)); }
  if (!depth) { // no corner inside: edges through faces, both ways
    const seg = (p, a, c, T, i) => { const d = [p[c * 3] - p[a * 3], p[c * 3 + 1] - p[a * 3 + 1], p[c * 3 + 2] - p[a * 3 + 2]], t = ray(T, i, p[a * 3], p[a * 3 + 1], p[a * 3 + 2], d); return t > 1e-3 && t < 1 - 1e-3 ? [p[a * 3] + d[0] * t, p[a * 3 + 1] + d[1] * t, p[a * 3 + 2] + d[2] * t] : null; }, RW = { p: W, t: R.t };
    for (let i = 0; i < R.t.length && !at; i += 3) { const q = [0, 1, 2].map(k => { const v = [0, 1, 2].map(j => W[R.t[i + j] * 3 + k]); return [Math.min(...v), Math.max(...v)]; }), tb = [q[0][0], q[1][0], q[2][0], q[0][1], q[1][1], q[2][1]]; if (!hit(tb, b)) continue;
      for (let j = 0; j < F.t.length && !at; j += 3) for (let k = 0; k < 3 && !at; k++) at = seg(W, R.t[i + k], R.t[i + (k + 1) % 3], F, j) || seg(F.p, F.t[j + k], F.t[j + (k + 1) % 3], RW, i); }
    if (at) depth = Math.max(1e-3, dist(F, ...at)); }
  return at ? { depth, at } : near && gap < near ? { gap } : null;
}
// ---- walk
const ground = field.find(f => /carpet/i.test(f.part?.name)), solid = field.filter(f => !/floor/i.test(f.part?.path));      // the carpet is a plane, its lines are paint
const cyc = new Cycle(man), rests = r => /^wheel_/.test(r.part.group) || /skid/i.test(r.part.name) || r.part.group === 'hooks', floor = f => /ramp|barn|carpet|floor/i.test(`${f.part?.name} ${f.part?.path}`);
const found = new Map(), gaps = new Map(), note = (when, t, r, f, c) => { const k = `${when}|${r.id}|${f.id}`, m = c.gap !== undefined ? gaps : found, o = m.get(k) || m.set(k, { when, r, f, t0: t, t1: t, depth: 0, gap: 1e9 }).get(k); o.t1 = t; if (c.gap !== undefined) o.gap = Math.min(o.gap, c.gap); else if (c.depth > o.depth) { o.depth = c.depth; o.at = c.at; o.tm = t; } };
function test(when, t, pose, joints) {
  const P = poseM(pose), g = groupM(joints), m = {}; for (const k in g) m[k] = P.clone().multiply(g[k]);
  for (const r of robot) { const M = m[r.part.group] || m.chassis, e = M.elements, b = r.b, c = [0, 1, 2].map(k => (b[k] + b[k + 3]) / 2), h = [0, 1, 2].map(k => (b[k + 3] - b[k]) / 2), wb = [0, 0, 0, 0, 0, 0]; for (let k = 0; k < 3; k++) { const q = e[k] * c[0] + e[4 + k] * c[1] + e[8 + k] * c[2] + e[12 + k], s = Math.abs(e[k]) * h[0] + Math.abs(e[4 + k]) * h[1] + Math.abs(e[8 + k]) * h[2]; wb[k] = q - s; wb[k + 3] = q + s; }
    if (wb[2] < -.02) { let z = 0, at; for (let i = 0; i < r.p.length; i += 3) { const w = e[2] * r.p[i] + e[6] * r.p[i + 1] + e[10] * r.p[i + 2] + e[14]; if (w < z) { z = w; at = i; } } if (z < -.02) note(when, t, r, ground, { depth: -z, at: [0, 1, 2].map(k => e[k] * r.p[at] + e[4 + k] * r.p[at + 1] + e[8 + k] * r.p[at + 2] + e[12 + k]) }); }
    for (const f of solid) if (hit(wb, f.b, NEAR)) { const q = clash(r, M, f, NEAR); if (q) note(when, t, r, f, q); } }
}
for (let i = 0; i * STEP <= cyc.T + 1e-6; i++) { const t = i * STEP, f = cyc.at(t), j = { ...f.joints }; for (const [g, [d, k]] of Object.entries(man.ratio)) if (d !== 'hood') j[g] = f[d] * k; ['fl', 'fr', 'rl', 'rr'].forEach((n, i) => { j[`steer_${n}`] = f.steer[i]; j[`wheel_${n}`] = f.wheel[i]; }); test('cycle', t, f.pose, j); }
for (const s of man.states) test(`state ${s.id}`, 0, s.pose, s.joints);
let bad = 0; const n = v => v.toFixed(2), name = f => f.part?.name || f.id;
for (const o of [...found.values()].sort((a, b) => a.when.localeCompare(b.when) || a.t0 - b.t0)) { const ok = rests(o.r) && floor(o.f) && o.depth <= REST; if (!ok) bad++; console.log(`${ok ? 'rests ' : 'CLASH '} ${o.when}${o.when === 'cycle' ? ` ${n(o.t0)}-${n(o.t1)} s` : ''}: ${name(o.r)} [${o.r.part.group}] in ${name(o.f)}, ${n(o.depth)} in deep at ${o.at.map(n)}${o.when === 'cycle' ? ` (${n(o.tm)} s)` : ''}`); }
for (const [k, o] of [...gaps].filter(([k]) => !found.has(k)).sort((a, b) => a[1].gap - b[1].gap).slice(0, 40)) console.log(`near   ${o.when} ${n(o.t0)}-${n(o.t1)} s: ${name(o.r)} is ${n(o.gap)} in from ${name(o.f)}`);
console.log(`${robot.length} robot parts, ${field.length} field parts, ${Math.floor(cyc.T / STEP + 1e-6) + 1} moments and ${man.states.length} states: ${bad} clashes`); process.exitCode = bad ? 1 : 0;
