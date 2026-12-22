// Packs build/*.glb into small files for the browser: build/web/{robot,robot_light,field,seed}.bin and manifest.json.
//   node pack.mjs <build folder>
// Every connected piece of geometry (a screw, a motor can, a rail) is stored once and placed as often as it appears. Pieces are thinned only below
// what can be seen, positions are 16 bit on a grid of 1/2048 in or finer than 1/65536 of the piece, normals are octahedral, streams are meshopt coded
// and the file is deflated as a whole. Part ids, names, materials and moving groups are unchanged. Read by web/shared/pack.js.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fork } from 'node:child_process';
import { gzipSync, constants } from 'node:zlib';
import { MeshoptSimplifier as Simp, MeshoptEncoder as Enc } from 'meshoptimizer';
import { readGLB } from './glb.mjs';
import { see, directions } from './see.mjs';
const [, , DIR = '../../build'] = process.argv, OUT = `${DIR}/web`; mkdirSync(OUT, { recursive: true }); await Simp.ready; await Enc.ready;
const hash = s => { let a = 0x811c9dc5, b = 0x1b873593; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519) ^ (b >>> 13); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

// ---------------------------------------------------------------- pieces
/** Split one primitive into connected pieces with welded, first-use ordered vertices. */
function pieces({ pos, nor, idx }) {
  const n = pos.length / 3, at = new Map(), vk = new Map(), P = new Uint32Array(n), W = new Uint32Array(n), par = []; let nw = 0;
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[3 * i] * 8192)},${Math.round(pos[3 * i + 1] * 8192)},${Math.round(pos[3 * i + 2] * 8192)}`; let p = at.get(k); if (p === undefined) { at.set(k, p = par.length); par.push(p); } P[i] = p;
    const q = `${p},${Math.round(nor[3 * i] * 90)},${Math.round(nor[3 * i + 1] * 90)},${Math.round(nor[3 * i + 2] * 90)}`; let w = vk.get(q); if (w === undefined) vk.set(q, w = i); W[i] = w;
  }
  const find = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (let i = 0; i < idx.length; i += 3) { const a = find(P[idx[i]]), b = find(P[idx[i + 1]]); par[b] = a; const c = find(P[idx[i + 2]]); par[c] = find(a); }
  const by = new Map(); for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]]; if (P[a] === P[b] || P[b] === P[c] || P[a] === P[c]) continue; const r = find(P[a]); (by.get(r) || by.set(r, []).get(r)).push(W[a], W[b], W[c]); }
  return [...by.values()].map(T => {
    const m = new Map(), I = new Uint32Array(T.length); T.forEach((v, i) => { let k = m.get(v); if (k === undefined) m.set(v, k = m.size); I[i] = k; });
    const p = new Float32Array(m.size * 3), q = new Float32Array(m.size * 3); for (const [v, k] of m) for (let a = 0; a < 3; a++) { p[3 * k + a] = pos[3 * v + a]; q[3 * k + a] = nor[3 * v + a]; } return { p, q, I };
  });
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a); return a.map(v => v / l); }, vert = (p, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
/** Three far apart vertices, or null for a degenerate piece. Used to line two copies up. */
function anchors(p) { const n = p.length / 3, a = vert(p, 0); let b = 0, bd = 0, c = -1, cd = 0; for (let i = 1; i < n; i++) { const d = Math.hypot(...sub(vert(p, i), a)); if (d > bd) { bd = d; b = i; } } const u = bd && unit(sub(vert(p, b), a)); if (!u) return null; for (let i = 1; i < n; i++) { const d = Math.hypot(...cross(sub(vert(p, i), a), u)); if (d > cd) { cd = d; c = i; } } return cd > 1e-4 ? [0, b, c] : null; }
const frame = (p, [a, b, c]) => { const o = vert(p, a), x = unit(sub(vert(p, b), o)), z = unit(cross(x, sub(vert(p, c), o))), y = cross(z, x); return [x, y, z]; };
const mulT = (A, B) => { const R = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R.push(A[0][i] * B[0][j] + A[1][i] * B[1][j] + A[2][i] * B[2][j]); return R; };     // turns frame B into frame A, row major
const apply = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const box = p => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); } return { lo, hi, c: lo.map((v, i) => (v + hi[i]) / 2), d: Math.max(...lo.map((v, i) => hi[i] - v)) }; };

/** All pieces of a file: unique shapes and, per node primitive, where they go. */
function collect(glb) {
  const shapes = [], bins = new Map(), prims = [];
  glb.nodes.forEach((n, ni) => { if (n.mesh === undefined) return; for (const pr of glb.meshes[n.mesh]) {
    if (pr.lines) continue; if (!pr.nor || !pr.idx) throw new Error(`${n.name}: needs normals and indices`); const list = (glb.cache ||= new Map()).get(pr) || pieces(pr); glb.cache.set(pr, list); const at = [];
    for (const s of list) {
      const key = `${s.I.length}|${s.p.length}|${glb.mats[pr.mat].name === 'HTD belt' || glb.mats[pr.mat].name.startsWith('Wire') ? ni : ''}`; let hit = null, B = s.box ||= box(s.p), A = s.an === undefined ? s.an = anchors(s.p) : s.an;
      if (s.at) { s.at.s.n++; at.push(s.at); continue; }
      for (const t of bins.get(key) || []) {
        if (!A || !t.an || t.I.some((v, i) => v !== s.I[i])) continue; const R = mulT(frame(s.p, t.an), frame(t.p, t.an)); if (R.some(v => !isFinite(v))) continue;
        const o = sub(vert(s.p, t.an[0]), apply(R, sub(vert(t.p, t.an[0]), t.box.c))); let ok = true;
        for (let i = 0; ok && i < s.p.length / 3; i++) { const v = apply(R, sub(vert(t.p, i), t.box.c)); ok = Math.hypot(v[0] + o[0] - s.p[3 * i], v[1] + o[1] - s.p[3 * i + 1], v[2] + o[2] - s.p[3 * i + 2]) < .0015 && dot(apply(R, vert(t.q, i)), vert(s.q, i)) > .995; }
        if (ok) { hit = { s: t, R, o }; break; }
      }
      if (!hit) { s.id = shapes.length; s.mat = glb.mats[pr.mat].name; shapes.push(s); (bins.get(key) || bins.set(key, []).get(key)).push(s); hit = { s, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], o: B.c }; }
      hit.s.n = (hit.s.n || 0) + 1; s.at = hit; at.push(hit);
    }
    prims.push({ node: ni, mat: pr.mat, at });
  } });
  return { shapes, prims };
}

// ---------------------------------------------------------------- thinning
/** Wall thickness, about: twice the volume over the surface. A sleeve thinned by more than that would let the tube below show through. */
function wall(s) { if (s.wall) return s.wall; let v = 0, a = 0; for (let i = 0; i < s.I.length; i += 3) { const [x, y, z] = [0, 1, 2].map(j => sub(vert(s.p, s.I[i + j]), s.box.c)), n = cross(sub(y, x), sub(z, x)); v += dot(x, n) / 6; a += Math.hypot(...n) / 2; } return s.wall = Math.max(.004, 2 * Math.abs(v) / a); }
/** Fewer triangles, never further than err inches from the original. smooth: how much a wrong shading direction counts, in inches. Belts and wires bend in the shader, so their rows of vertices stay. */
function thin(s, err, rel = .012, smooth = 0) {
  if (!err || /HTD belt|^Wire|Braided/.test(s.mat) || s.I.length < 36) return s.I;
  const e = Math.min(err, s.box.d * rel, s.box.d > 1 && wall(s) < .08 ? .4 * wall(s) : 9); const [I] = Simp.simplifyWithAttributes(s.I, s.p, 3, s.q, 3, [0, 1, 2].map(() => Math.max(e * 3, smooth)), null, 0, e, ['ErrorAbsolute']); return I.length ? I : s.I;
}
/** A wire with 8 or more sides gets every second one. All rows stay: the page bends wires along their length. */
function slim(s) {
  if (!/^Wire|Braided/.test(s.mat)) return s.I; const I = s.I, out = [], q = k => I[k] === I[k + 3] && I[k + 2] === I[k + 4] && k + 6 <= I.length;       // the wall of a wire is rings of quads: a b B, a B A
  for (let k = 0; k < I.length;) {
    let n = 0; if (q(k)) { n = 1; while (I[k + 6 * n - 5] !== I[k] && q(k + 6 * n) && I[k + 6 * n] === I[k + 6 * n - 5] && I[k + 6 * n + 5] === I[k + 6 * n - 4]) n++; if (I[k + 6 * n - 5] !== I[k]) n = 0; }
    if (n >= 8 && n % 2 === 0) { for (let j = k; j < k + 6 * n; j += 12) out.push(I[j], I[j + 7], I[j + 8], I[j], I[j + 8], I[j + 5]); k += 6 * n; } else { const e = k + (n ? 6 * n : 3); for (; k < e; k++) out.push(I[k]); }
  }
  return out.length < I.length ? Uint32Array.from(out) : I.length > 9000 ? Simp.simplifyWithAttributes(I, s.p, 3, s.q, 3, [.002, .002, .002], null, 0, .002, ['ErrorAbsolute', 'Permissive'])[0] : I;      // the last one is the trip cord
}
const count = (shapes, L) => shapes.reduce((a, s, i) => a + L[i].length / 3 * s.n, 0);

// ---------------------------------------------------------------- writing
const oct = (x, y, z) => { const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / l, v = y / l; if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u >= 0 ? 1 : -1), (1 - Math.abs(u)) * (v >= 0 ? 1 : -1)]; return [u, v]; };
const quat = R => { const [a, b, c, d, e, f, g, h, i] = R, t = a + e + i; let q; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; } else if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; } else if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; } else { const s = Math.sqrt(1 + i - a - e) * 2; q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s]; } const l = Math.hypot(...q) * (q[3] < 0 ? -1 : 1); return q.map(v => v / l); };
const NB = 1023;
/** Shapes as they go into the file: whole-number positions and normals, triangles and vertices in the order that is quick to draw. */
const finish = ({ shapes }, L) => shapes.map((s, k) => {
  const e = Math.max(-12, Math.ceil(Math.log2(s.box.d / 2 / 32000))), g = 2 ** Math.max(e, -11), src = L[k], m = new Map(), I = [], V = [], N = [];
  for (let i = 0; i < src.length; i += 3) { const t = [0, 1, 2].map(j => { const v = src[i + j], p = [0, 1, 2].map(a => Math.round((s.p[3 * v + a] - s.box.c[a]) / g)), n = oct(s.q[3 * v], s.q[3 * v + 1], s.q[3 * v + 2]).map(q => Math.round(q * NB)), h = [...p, ...n].join(); let w = m.get(h); if (w === undefined) { m.set(h, w = m.size); V.push(p); N.push(n); } return w; }); const [a, b, c] = t.map(w => V[w].join()); if (a !== b && b !== c && a !== c) I.push(...t); }
  const J = new Uint32Array(I), [map, n] = Enc.reorderMesh(J, true, true), P = Array(n), Q = Array(n); V.forEach((p, i) => { if (map[i] !== 0xffffffff) { P[map[i]] = p; Q[map[i]] = N[i]; } }); return { P, Q, I: J, n, g };      // reorderMesh rewrites the indices in place and returns old -> new
});
/** kinds (optional): one number from 0 to 3 for every placed triangle, in file order. */
function write(name, glb, { shapes, prims }, F, key, kinds) {
  const vx = [], nx = [], ix = [], S = []; let v0 = 0;
  for (const f of F) { for (const p of f.P) vx.push(...p, 0); for (const n of f.Q) nx.push(...n); for (const i of f.I) ix.push(i + v0); S.push([f.n, f.I.length / 3, Math.log2(f.g)]); v0 += f.n; }
  const T = [], pr = prims.map(p => [p.node, p.mat, p.at.length]); for (const p of prims) for (const a of p.at) T.push(a);
  const ps = new Uint16Array(T.length * 2), pq = new Int16Array(T.length * 4), po = new Int32Array(T.length * 3); T.forEach((a, i) => { ps[2 * i] = a.s.id; quat(a.R).forEach((v, k) => { pq[4 * i + k] = Math.round(v * 32767); }); a.o.forEach((v, k) => { po[3 * i + k] = Math.round(v * 65536); }); });
  const u8 = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength), V = Int16Array.from(vx), N = Int16Array.from(nx), I = Uint32Array.from(ix);
  const streams = [Enc.encodeVertexBufferLevel(u8(V), v0, 8, 3), Enc.encodeVertexBufferLevel(u8(N), v0, 4, 3), Enc.encodeIndexBuffer(u8(I), I.length, 4), Enc.encodeVertexBufferLevel(u8(ps), T.length, 4, 3), Enc.encodeVertexBufferLevel(u8(pq), T.length, 8, 3), Enc.encodeVertexBufferLevel(u8(po), T.length, 12, 3)]; if (kinds) { const b = new Uint8Array(Math.ceil(kinds.length / 4)); kinds.forEach((v, i) => { b[i >> 2] |= v << 2 * (i & 3); }); streams.push(b); }
  const r5 = v => +v.toPrecision(7), nodes = glb.nodes.map(n => { const o = { n: n.name }; if (n.children) o.c = n.children; if (n.matrix) o.m = n.matrix.map(r5); if (n.extras?.id !== undefined) o.i = n.extras.id; return o; });
  const tris = Math.round(prims.reduce((a, p) => a + p.at.reduce((b, q) => b + S[q.s.id][1], 0), 0));
  const head = Buffer.from(JSON.stringify({ key, tris, nodes, mats: glb.mats.map(m => [m.name, m.color.map(r5), m.alpha, m.metal, m.rough]), prims: pr, shapes: S.flat(), counts: [v0, I.length, T.length], sizes: streams.map(s => s.length), nb: NB }));
  const pad = Buffer.alloc((4 - head.length % 4) % 4, 32), len = Buffer.alloc(8); len.write('RBT1'); len.writeUInt32LE(head.length + pad.length, 4); const raw = Buffer.concat([len, head, pad, ...streams]), z = gzipSync(raw, { level: 9, memLevel: 9 });
  writeFileSync(`${OUT}/${name}.bin`, z); console.log(`${name.padEnd(12)} ${String(tris).padStart(8)} triangles  ${shapes.length} shapes placed ${T.length} times  ${(raw.length / 1e6).toFixed(2)} MB coded, ${(z.length / 1e6).toFixed(2)} MB file  [${streams.map(s => (s.length / 1024 | 0) + 'k').join(' ')}, head ${head.length >> 10}k]`); return { tris, bytes: z.length };
}

// ---------------------------------------------------------------- what hides behind what
/** For every placed triangle: 0 = big enough to throw a shadow, 1 = small, 2 = big, but never on top while the robot is closed, whatever its joints
 *  do, 3 = the same for small ones. The inspector draws 0 and 1 while a closed robot turns, 0 for its shadows, and 0 and 2 for the shadows of an open one. */
function sortOut(glb, { prims }, F, man) {
  const up = new Map(), sets = []; glb.nodes.forEach((n, i) => { for (const c of n.children || []) up.set(c, i); });
  for (const p of prims) { let h = p.node; while (!glb.nodes[h].name.startsWith('group:')) h = up.get(h); const m = glb.nodes[p.node].matrix, pos = [], idx = [], glass = glb.mats[p.mat].name.startsWith('Polycarbonate');
    for (const a of p.at) { const f = F[a.s.id], v0 = pos.length / 3; for (const v of f.P) { const x = apply(a.R, v.map(q => q * f.g)).map((q, j) => q + a.o[j]); pos.push(...(m ? [m[0] * x[0] + m[4] * x[1] + m[8] * x[2] + m[12], m[1] * x[0] + m[5] * x[1] + m[9] * x[2] + m[13], m[2] * x[0] + m[6] * x[1] + m[10] * x[2] + m[14]] : x)); } for (const i of f.I) idx.push(i + v0); }
    sets.push({ p, group: glb.nodes[h].name.slice(6), glass, pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }); }
  const S = man.dims.HOOK_STOW; see(sets, man.groups, [{ hood: 5, hooks: S }, { hood: 40, hooks: S * .4 }, { hood: man.dims.HOOD_MAX, hooks: S }, { hood: 20, hooks: 0 }], directions(56), { size: 720 });
  // Small triangles fall between the pixels of this test, so what is close to a seen triangle of the same piece counts as seen too.
  const out = [], C = .2, cell = (s, t, d = [0, 0, 0]) => { let k = ''; for (let a = 0; a < 3; a++) k += Math.floor((s.pos[3 * s.idx[3 * t] + a] + s.pos[3 * s.idx[3 * t + 1] + a] + s.pos[3 * s.idx[3 * t + 2] + a]) / 3 / C) + d[a] + ','; return k; }, NEAR = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const s of sets) { let t = 0; for (const a of s.p.at) { const n = F[a.s.id].I.length / 3, hit = new Set(); for (let i = 0; i < n; i++) if (s.seen[t + i]) for (const d of NEAR) hit.add(cell(s, t + i, d)); for (let i = 0; i < n; i++) out.push((s.seen[t + i] || (hit.size && hit.has(cell(s, t + i))) ? 0 : 2) + (a.s.box.d >= .7 ? 0 : 1)); t += n; } }
  const n = [0, 1, 2, 3].map(c => out.filter(v => v === c).length); console.log(`light model: ${n[0]} triangles throw shadows, ${n[1]} are small, ${n[2]} + ${n[3]} are hidden while the robot is closed`); return [out, { shadow: n[0], closed: n[0] + n[1] }];
}

// ---------------------------------------------------------------- models for the game
/** One mesh per moving group and material, in the frame of the group, without what nobody can see from outside: robot_game (the player's robot) and
 *  robot_far (the other robots). Small hardware is left out. Moving groups, material names, belts and the trip cord work as in the other files. */
function flatten(glb, { prims }, man, { budget, e, rel, lo, views, floor = 0, plain = false, weight = 2, tight = .015 }) {
  const small = new Set(man.parts.filter(p => p.path.includes('Hardware')).map(p => p.id)), cord = man.parts.find(p => p.name === man.cord?.part)?.id, up = new Map(); glb.nodes.forEach((n, i) => { for (const c of n.children || []) up.set(c, i); });
  const home = i => { while (i !== undefined && !glb.nodes[i].name.startsWith('group:')) i = up.get(i); return i; }, gname = i => glb.nodes[i].name.slice(6), mv = (m, p, w) => m ? [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12] * w, m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13] * w, m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14] * w] : p;
  const use = prims.filter(p => !small.has(glb.nodes[p.node].extras?.id)), isBelt = p => !plain && glb.mats[p.mat].name === 'HTD belt';
  // Thin skins (sleeves on tubes, the team number on cloth) are thinned less and pushed out a little, so what is below never shows through.
  const skin = p => { const m = glb.mats[p.mat].name; return m === 'Cat Tongue tape' || m === 'Silicone 45A, red' ? 1 : m === 'White vinyl' && gname(home(p.node)) === 'bumpers' ? 2 : 0; }, puff = (p, err) => [0, tight * 1.3, Math.min(err, .15)][skin(p)];
  const black = glb.mats.findIndex(m => m.name === 'Black plastic'), matOf = p => plain && glb.mats[p.mat].name === 'HTD belt' ? black : p.mat;      // without their rows belts must not run
  const D = man.dims, poses = [{ hood: 5, hooks: D.HOOK_STOW }, { hood: 35, hooks: D.HOOK_STOW }, { hood: D.HOOD_MAX, hooks: 0 }], dirs = directions(views, lo);
  // Same shapes, thinner. Belts and the cord keep their rows, because the page bends them.
  const thinned = err => { const L = new Map(); return  (s, p) => { const k = `${s.id}|${isBelt(p)}`; let v = L.get(k); if (!v) { const c = Math.min(err, s.box.d * rel, skin(p) ? tight : 9); v = isBelt(p) || s.I.length < 13 ? s.I : Simp.simplifyWithAttributes(s.I, s.p, 3, s.q, 3, [c * weight, c * weight, c * weight], null, 0, c, ['ErrorAbsolute', 'Permissive', 'Prune'])[0]; L.set(k, v); } return v; }; }, size = err => { const get = thinned(err); let n = 0; for (const p of use) for (const a of p.at) if (a.s.box.d >= floor) n += get(a.s, p).length / 3; return n; };
  const make = err => { const get = thinned(err), sets = []; for (const p of use) { const m = glb.nodes[p.node].matrix, g = home(p.node), f = puff(p, err), pos = [], nor = [], idx = []; for (const a of p.at) { if (a.s.box.d < floor) continue; const I = get(a.s, p), map = new Map(), v0 = pos.length / 3, side = Math.abs(a.o[0]) > Math.abs(a.o[1]) ? [Math.sign(a.o[0]), 0, 0] : [0, Math.sign(a.o[1]), 0], flat = skin(p) === 2; for (const i of I) { let k = map.get(i); if (k === undefined) { map.set(i, k = v0 + map.size); const n = apply(a.R, vert(a.s.q, i)), x = apply(a.R, sub(vert(a.s.p, i), a.s.box.c)).map((v, j) => v + a.o[j] + (flat ? side : n)[j] * f); pos.push(...mv(m, x, 1)); nor.push(...mv(m, n, 0)); } idx.push(k); } }
      if (idx.length) sets.push({ node: p.node, home: g, group: gname(g), mat: matOf(p), belt: isBelt(p), cord: glb.nodes[p.node].extras?.id === cord, glass: glb.mats[p.mat].name.startsWith('Polycarbonate'), pos: Float32Array.from(pos), nor: Float32Array.from(nor), idx: Uint32Array.from(idx) }); }
    return sets; };
  // Two rounds: the first tells how much of the model is hidden, the second aims at the budget. What covers the fewest pixels goes first.
  const look = sets => { see(sets, man.groups, poses, dirs, { size: 640 }); let n = 0; for (const s of sets) for (const v of s.seen) if (v) n++; return n; }, total = sets => sets.reduce((a, s) => a + s.idx.length / 3, 0);
  let sets = make(e); const share = look(sets) / total(sets); let a = e / 4, b = e * 4; for (let k = 0; k < 7; k++) { e = Math.sqrt(a * b); if (size(e) * share > budget * 1.12) a = e; else b = e; } sets = make(e = b); look(sets);
  let all = 0, lost = 0, n = 0; const px = [], whole = sets.filter(s => s.belt || s.cord); for (const s of whole) { const v = s.seen.reduce((a, b) => a + b, 0); s.seen.fill(v ? 1e9 : 0); }
  for (const s of sets) for (const v of s.seen) if (v) px.push(v); px.sort((a, b) => b - a); const cut = px.length > budget ? px[budget] + 1 : 1; for (const v of px) if (v < 1e9) { all += v; if (v < cut) lost += v; }
  for (const s of sets) { s.keep = Uint8Array.from(s.seen, v => v >= cut ? 1 : 0); for (const v of s.keep) n += v; }
  // one shape per group and material, the cord by itself
  const by = new Map(); for (const s of sets) if (s.keep.some(v => v)) { const k = s.cord ? 'cord' : `${s.home}|${s.mat}`; (by.get(k) || by.set(k, []).get(k)).push(s); }
  const nodes = [], id = new Map(), shapes = [], out = [], add = (i) => { if (id.has(i)) return id.get(i); const o = glb.nodes[i], me = nodes.length; nodes.push({ name: o.name, ...(o.matrix ? { matrix: o.matrix } : {}), ...(o.extras ? { extras: o.extras } : {}) }); id.set(i, me); if (up.has(i)) { const p = nodes[add(up.get(i))]; (p.children ||= []).push(me); } return me; };
  glb.nodes.forEach((o, i) => { if (o.name.startsWith('group:') || !up.has(i)) add(i); });
  for (const [k, list] of by) {
    const p = [], q = [], I = [], own = k === 'cord'; for (const s of list) { const map = new Map(); s.keep.forEach((v, t) => { if (v) for (let j = 0; j < 3; j++) { const i = s.idx[3 * t + j]; let w = map.get(i); if (w === undefined) { map.set(i, w = p.length / 3); p.push(s.pos[3 * i], s.pos[3 * i + 1], s.pos[3 * i + 2]); q.push(s.nor[3 * i], s.nor[3 * i + 1], s.nor[3 * i + 2]); } I.push(w); } }); }
    const s = { id: shapes.length, p: Float32Array.from(p), q: Float32Array.from(q), I: Uint32Array.from(I), n: 1, mat: glb.mats[list[0].mat].name }; if (own) { const m = glb.nodes[list[0].node].matrix; if (m) for (let i = 0; i < s.p.length; i++) s.p[i] -= m[12 + i % 3]; } s.box = box(s.p); shapes.push(s);
    let node; if (own) node = add(list[0].node); else { node = nodes.length; nodes.push({ name: `shell ${gname(list[0].home)} ${s.mat}` }); const g = nodes[id.get(list[0].home)]; (g.children ||= []).push(node); }
    out.push({ node, mat: list[0].mat, at: [{ s, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], o: s.box.c }] });
  }
  console.log(`${n} of ${total(sets)} triangles stay, ${(lost / all * 100).toFixed(2)}% of the visible area lost, at most ${e.toFixed(3)} in off, ${by.size} meshes`); const set = { shapes, prims: out }; return [{ nodes, mats: glb.mats }, set, finish(set, shapes.map(s => s.I))];
}

// ---------------------------------------------------------------- run
const top = (R, L, robot) => { if (!process.env.TOP) return; const by = {}; R.prims.forEach(p => { const n = robot.nodes[p.node].name; by[n] = (by[n] || 0) + p.at.reduce((a, q) => a + L[q.s.id].length / 3, 0); }); console.log(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, v]) => `${v} ${k}`).join('; ')); };
// The two game models are made next to the big ones, each in a process of its own.
const GAME = { game: { budget: 150000, e: .04, rel: .3, lo: -8, views: 60, floor: .1, weight: 1 }, far: { budget: 29000, e: .16, rel: .6, lo: -8, views: 40, floor: .4, plain: true, weight: .5, tight: .03 } };
// The key says which CAD this is: same parts, same places, same weights. Changed notes do not matter. web/shared/robot.js makes the same key.
const text = readFileSync(`${DIR}/manifest.json`, 'utf8'), key = hash(JSON.stringify(JSON.parse(text).parts.map(p => [p.id, p.name, p.group, p.mat, p.c, p.lb]))), t0 = Date.now(), info = {}, VENDOR = /^(Drive|Steer|Roller|Flywheel|Kicker|Hood) Kraken|^MK5n module|^Steer fork|^PDP 2|^Systemcore|^CAN|^Radio|^Pigeon|^Limelight|^Robot battery|SB50/, SOFT = /^Bumper cover|foam/i;
const robot = readGLB(`${DIR}/robot.glb`), R = collect(robot), orig = R.shapes.map(s => s.I); console.log(`robot.glb    ${count(R.shapes, orig)} triangles, ${R.shapes.length} different shapes (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
if (process.argv[3]) { info[process.argv[3]] = write(`robot_${process.argv[3]}`, ...flatten(robot, R, JSON.parse(text), GAME[process.argv[3]]), key); process.send(info); process.exit(); }
const others = Object.keys(GAME).map(n => new Promise((ok, no) => { const c = fork(process.argv[1], [DIR, n]); let got; c.on('message', m => { got = m; }); c.on('exit', () => got ? ok(got) : no(new Error(`robot_${n} failed`))); }));
const full = R.shapes.map(s => thin(s, .0012, .012, .1)); info.robot = write('robot', robot, R, finish(R, full), key);
// The light model has to look round as well: a phone shows it all the time, and everybody sees it first. It only gives up the finest details of bought parts
// (fins, logos, connector pins). 'Permissive' is not used: it crumples the shading of flat faces with round outlines, like the lettering.
const own = new Set(), board = new Set(); R.prims.forEach(p => { const n = robot.nodes[p.node].name; for (const a of p.at) if (/^PDP|^Bumper cover|foam/i.test(n)) board.add(a.s); else if (!VENDOR.test(n) && !SOFT.test(n)) own.add(a.s); });
const wires = R.shapes.map(slim), light = R.shapes.map((s, i) => wires[i] !== s.I ? wires[i] : own.has(s) ? thin(s, .0035, .007, .1) : s.box.d > 1.2 && !board.has(s) ? thin(s, .004, .012, .15) : thin(s, .008, .012, .02)); top(R, full, robot); top(R, light, robot);
const M0 = JSON.parse(text), F = finish(R, light), [kinds, parts] = sortOut(robot, R, F, M0); info.light = { ...write('robot_light', robot, R, F, key, kinds), ...parts };
for (const n of ['field', 'seed']) { const g = readGLB(`${DIR}/${n}.glb`), C = collect(g); info[n] = write(n, g, C, finish(C, C.shapes.map(s => n === 'seed' ? thin(s, .003, .01, .05) : thin(s, .001))), key); }
for (const o of await Promise.all(others)) Object.assign(info, o); info.key = key; const man = JSON.parse(text); man.pack = info; writeFileSync(`${OUT}/manifest.json`, JSON.stringify(man, (k, v) => typeof v === 'number' ? +v.toPrecision(7) : v)); writeFileSync(`${OUT}/info.json`, JSON.stringify(info)); console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
