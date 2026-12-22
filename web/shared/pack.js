// Reads the small model files made by tools/web/pack.mjs. Gives back the same tree GLTFLoader builds from the plain GLB: same names, ids, materials
// and moving groups, so everything that works on robot.glb works on robot.bin and on robot_light.bin (about 375,000 triangles, 1 MB).
import * as THREE from 'three';
import { MeshoptDecoder } from './vendor/meshopt/meshopt_decoder.mjs';

/** Fetch with progress. onBytes(got, total) gets real byte counts; total falls back to `size` when the server does not say. */
export async function fetchBytes(url, onBytes, size = 0) {
  const e = globalThis.early?.[url]; if (e) { delete globalThis.early[url]; e.on = onBytes; onBytes?.(e.got, e.size); return e.bytes; }      // already on its way, see tools/web/early.js
  const r = await fetch(url); if (!r.ok) { const e = new Error(`${url}: ${r.status}`); e.status = r.status; throw e; }
  if (!onBytes || !r.body?.getReader) { const b = new Uint8Array(await r.arrayBuffer()); onBytes?.(b.length, b.length); return b; }
  const coded = r.headers.get('content-encoding'), total = size || (coded ? 0 : +r.headers.get('content-length')) || 0, rd = r.body.getReader(), list = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; list.push(value); n += value.length; onBytes(n, Math.max(total, n)); }
  const out = new Uint8Array(n); let o = 0; for (const c of list) { out.set(c, o); o += c.length; } return out;
}
/** Some servers unpack .bin by themselves, most do not: look at the first bytes. */
async function inflate(b) { if (b[0] !== 0x1f || b[1] !== 0x8b) return b; return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }

export async function unpack(bytes) {
  const b = await inflate(bytes); if (String.fromCharCode(...b.subarray(0, 4)) !== 'RBT1') throw new Error('not a packed model'); await MeshoptDecoder.ready;
  const n = new DataView(b.buffer, b.byteOffset).getUint32(4, true), head = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))); let o = 8 + n; const take = i => { const s = b.subarray(o, o + head.sizes[i]); o += head.sizes[i]; return s; };
  const [nv, ni, nt] = head.counts, dec = (i, T, count, size) => { const a = new T(count * size / T.BYTES_PER_ELEMENT), s = take(i), u = new Uint8Array(a.buffer); if (i === 2) MeshoptDecoder.decodeIndexBuffer(u, count, size, s); else MeshoptDecoder.decodeVertexBuffer(u, count, size, s); return a; };
  const V = dec(0, Int16Array, nv, 8), N = dec(1, Int16Array, nv, 4), I = dec(2, Uint32Array, ni, 4), ps = dec(3, Uint16Array, nt, 4), pq = dec(4, Int16Array, nt, 8), po = dec(5, Int32Array, nt, 12);
  const S = []; for (let i = 0, v = 0, k = 0; i < head.shapes.length; i += 3) { const [c, t, e] = head.shapes.slice(i, i + 3); S.push({ v, c, i: k, n: t * 3, g: 2 ** e }); v += c; k += t * 3; }
  let at = 0; const prims = head.prims.map(([node, mat, n]) => { const p = { node, mat, at, n }; at += n; return p; });
  let kinds = null; if (head.sizes.length > 6) { const s = take(6), first = new Uint32Array(nt + 1); for (let a = 0; a < nt; a++) first[a + 1] = first[a] + S[ps[2 * a]].n / 3; kinds = { s, first }; }      // robot_light only: 0 throws a shadow, 1 small, 2 and 3 the same but hidden while the robot is closed
  return { head, V, N, I, ps, pq, po, S, prims, kinds };
}
/** Fill arrays with the pieces of primitive p, optionally moved by matrix m. */
function place(K, p, pos, nor, idx, v0, i0, m) {
  const { V, N, I, ps, pq, po, S, head: { nb } } = K, M = m?.elements;
  for (let a = p.at; a < p.at + p.n; a++) {
    const s = S[ps[2 * a]]; let x = pq[4 * a] / 32767, y = pq[4 * a + 1] / 32767, z = pq[4 * a + 2] / 32767, w = pq[4 * a + 3] / 32767; const l = 1 / Math.hypot(x, y, z, w); x *= l; y *= l; z *= l; w *= l;
    let r0 = 1 - 2 * (y * y + z * z), r1 = 2 * (x * y - z * w), r2 = 2 * (x * z + y * w), r3 = 2 * (x * y + z * w), r4 = 1 - 2 * (x * x + z * z), r5 = 2 * (y * z - x * w), r6 = 2 * (x * z - y * w), r7 = 2 * (y * z + x * w), r8 = 1 - 2 * (x * x + y * y), t0 = po[3 * a] / 65536, t1 = po[3 * a + 1] / 65536, t2 = po[3 * a + 2] / 65536;
    if (M) { const q = (i, j, k) => [M[0] * i + M[4] * j + M[8] * k, M[1] * i + M[5] * j + M[9] * k, M[2] * i + M[6] * j + M[10] * k], A = q(r0, r3, r6), B = q(r1, r4, r7), C = q(r2, r5, r8), T = q(t0, t1, t2); [r0, r3, r6] = A; [r1, r4, r7] = B; [r2, r5, r8] = C; t0 = T[0] + M[12]; t1 = T[1] + M[13]; t2 = T[2] + M[14]; }
    const g = s.g; for (let i = 0; i < s.c; i++) {
      const j = (s.v + i) * 4, k = (s.v + i) * 2, o = (v0 + i) * 3, px = V[j] * g, py = V[j + 1] * g, pz = V[j + 2] * g; pos[o] = r0 * px + r1 * py + r2 * pz + t0; pos[o + 1] = r3 * px + r4 * py + r5 * pz + t1; pos[o + 2] = r6 * px + r7 * py + r8 * pz + t2;
      let nx = N[k] / nb, ny = N[k + 1] / nb, nz = 1 - Math.abs(nx) - Math.abs(ny); if (nz < 0) { const u = nx; nx = (1 - Math.abs(ny)) * (u >= 0 ? 1 : -1); ny = (1 - Math.abs(u)) * (ny >= 0 ? 1 : -1); } const h = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= h; ny *= h; nz *= h;
      nor[o] = r0 * nx + r1 * ny + r2 * nz; nor[o + 1] = r3 * nx + r4 * ny + r5 * nz; nor[o + 2] = r6 * nx + r7 * ny + r8 * nz;
    }
    for (let i = 0, d = v0 - s.v; i < s.n; i++) idx[i0 + i] = I[s.i + i] + d; v0 += s.c; i0 += s.n;
  }
  return [v0, i0];
}
const sizeOf = (K, p) => { let v = 0, i = 0; for (let a = p.at; a < p.at + p.n; a++) { const s = K.S[K.ps[2 * a]]; v += s.c; i += s.n; } return [v, i]; };
/** One BufferGeometry from primitives [[p, matrix]]. */
function geometry(K, list) {
  let v = 0, i = 0; for (const [p] of list) { const [a, b] = sizeOf(K, p); v += a; i += b; } const pos = new Float32Array(v * 3), nor = new Float32Array(v * 3), idx = v > 65535 ? new Uint32Array(i) : new Uint16Array(i); let a = 0, b = 0;
  for (const [p, m] of list) [a, b] = place(K, p, pos, nor, idx, a, b, m);
  const g = new THREE.BufferGeometry(); if (K.kinds) { const k = g.userData.kinds = new Uint8Array(i / 3), { s, first } = K.kinds; let o = 0; for (const [p] of list) for (let t = first[p.at], e = first[p.at + p.n]; t < e; t++) k[o++] = s[t >> 2] >> 2 * (t & 3) & 3; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
/** merge: one mesh per moving group and material, small hardware left out by skip(id). For a game that draws several robots. */
export function buildScene(K, { merge = false, skip = null, keep = null } = {}) {
  const { head } = K, mats = head.mats.map(([name, c, alpha, metalness, roughness]) => { const m = new THREE.MeshStandardMaterial({ name, metalness, roughness, side: THREE.DoubleSide, transparent: alpha < 1, opacity: alpha }); m.color.setRGB(...c); return m; });
  const by = new Map(); for (const p of K.prims) (by.get(p.node) || by.set(p.node, []).get(p.node)).push(p);
  const scene = new THREE.Group(), made = new Map(), M = n => n.m ? new THREE.Matrix4().fromArray(n.m) : new THREE.Matrix4(), build = (i, up) => {
    const n = head.nodes[i], ps = by.get(i); let o;
    if (ps && merge && !keep?.(n.i)) { if (skip?.(n.i)) return; const m = M(n); for (const p of ps) { const k = `${up.name}|${p.mat}`; (made.get(k) || made.set(k, { up, mat: p.mat, list: [] }).get(k)).list.push([p, m]); } return; }
    if (ps?.length === 1) o = new THREE.Mesh(geometry(K, [[ps[0]]]), mats[ps[0].mat]); else { o = new THREE.Group(); for (const p of ps || []) o.add(new THREE.Mesh(geometry(K, [[p]]), mats[p.mat])); }
    o.name = n.n; o.userData.name = n.n; if (n.i !== undefined) o.userData.id = n.i; if (n.m) { M(n).decompose(o.position, o.quaternion, o.scale); o.updateMatrix(); } up.add(o); for (const c of n.c || []) build(c, o);
  };
  const child = new Set(head.nodes.flatMap(n => n.c || [])); head.nodes.forEach((n, i) => { if (!child.has(i)) build(i, scene); });
  for (const { up, mat, list } of made.values()) { const o = new THREE.Mesh(geometry(K, list), mats[mat]); o.name = o.userData.name = `${up.name.replace(/^group:/, '')}|${mats[mat].name}`; up.add(o); }
  return scene;
}
/** The geometry of every part, one part at a time, so a page stays smooth while it changes detail. only: just this part id. Yields [part id, [geometry per material]]. */
export function* partGeometry(K, only) { const by = new Map(); for (const p of K.prims) (by.get(p.node) || by.set(p.node, []).get(p.node)).push(p); for (const [i, ps] of by) { const id = K.head.nodes[i].i; if (id !== undefined && (only === undefined || id === only)) yield [id, ps.map(p => geometry(K, [[p]]))]; } }
/** Returns id => [geometry per material], unpacked when asked, so a page can let go of the big arrays and keep only the packed ones. */
export const partShapes = K => { let last = null; return id => { if (last?.id !== id) last = { id, geos: partGeometry(K, id).next().value?.[1] }; return last.geos; }; };
/** Same shape as a GLTFLoader result. part(id) unpacks one part again. opts: { onBytes, size, merge, skip, keep } */
export async function loadPack(url, { onBytes, size, ...o } = {}) { const K = await unpack(await fetchBytes(url, onBytes, size)); return { scene: buildScene(K, o), key: K.head.key, triangles: K.head.tris, part: partShapes(K) }; }
