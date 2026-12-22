// Which triangles can be seen at all? A small software renderer (no GPU, no install): draws the model from many directions with its joints in several
// places and counts, per triangle, how many pixels it covers. pack.mjs leaves out or sorts to the back what is never on top.
const R = Math.PI / 180;
/** Rotation by deg about a unit axis, row major. */
const turn = ([x, y, z], deg) => { const c = Math.cos(deg * R), s = Math.sin(deg * R), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; };
const mul = (A, B) => { const C = Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; return C; };
/** Where every moving group is for joints q (degrees or inches): { group: [rotation, offset] } in robot inches. */
export function poseGroups(groups, q) {
  const out = {}, get = k => { if (out[k]) return out[k]; const g = groups[k], v = q[k] || 0, L = g.kind === 'slide' ? [turn([0, 0, 1], 0), g.origin.map((o, i) => o + g.axis[i] * v)] : [turn(g.axis, v), g.origin]; if (!g.parent) return out[k] = L;
    const [A, a] = get(g.parent), po = groups[g.parent].origin, d = L[1].map((o, i) => o - po[i]); return out[k] = [mul(A, L[0]), a.map((o, i) => o + A[3 * i] * d[0] + A[3 * i + 1] * d[1] + A[3 * i + 2] * d[2])]; };
  Object.keys(groups).forEach(get); return out;
}
/** n directions spread evenly over the part of the sphere above elevation lo (degrees). */
export const directions = (n, lo = -90) => { const z0 = Math.sin(lo * R); return Array.from({ length: n }, (_, i) => { const z = 1 - (i + .5) / n * (1 - z0), a = i * 2.399963, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }); };
/** sets: [{ pos, idx, group, glass }], positions in the frame of the group. Fills s.seen (pixels per triangle, all pictures together).
 *  Groups that spin or steer get another random angle in every picture, so they count as seen from all around. */
export function see(sets, groups, poses, dirs, { size = 768, half = 25, center = [0, 0, 11] } = {}) {
  let n = 0, nv = 0; for (const s of sets) { s.first = n; n += s.idx.length / 3; nv = Math.max(nv, s.pos.length / 3); s.seen = new Uint32Array(s.idx.length / 3); }
  const owner = new Int32Array(size * size), Z = new Float32Array(size * size), X = new Float32Array(nv), Y = new Float32Array(nv), D = new Float32Array(nv), k = size / 2 / half; let seed = 7; const rnd = () => (seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x9e3779b9 | 0, (seed >>> 0) / 4294967296);
  const hits = new Uint32Array(n);
  const draw = (s, [G, g], [u, v, w], test) => {
    const P = s.pos, I = s.idx, c = center, row = a => [a[0] * G[0] + a[1] * G[3] + a[2] * G[6], a[0] * G[1] + a[1] * G[4] + a[2] * G[7], a[0] * G[2] + a[1] * G[5] + a[2] * G[8]], U = row(u), V = row(v), W = row(w), o = a => a[0] * (g[0] - c[0]) + a[1] * (g[1] - c[1]) + a[2] * (g[2] - c[2]), ou = o(u) * k + size / 2 + jx, ov = o(v) * k + size / 2 + jy, ow = o(w);
    for (let i = 0, j = 0; j < P.length; i++, j += 3) { X[i] = (U[0] * P[j] + U[1] * P[j + 1] + U[2] * P[j + 2]) * k + ou; Y[i] = (V[0] * P[j] + V[1] * P[j + 1] + V[2] * P[j + 2]) * k + ov; D[i] = W[0] * P[j] + W[1] * P[j + 1] + W[2] * P[j + 2] + ow; }
    for (let t = 0, j = 0; j < I.length; t++, j += 3) {
      const a = I[j], b = I[j + 1], e = I[j + 2], xa = X[a], ya = Y[a], xb = X[b], yb = Y[b], xc = X[e], yc = Y[e], ar = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya); if (ar === 0) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(xa, xb, xc) - .5)), x1 = Math.min(size - 1, Math.floor(Math.max(xa, xb, xc) - .5)), y0 = Math.max(0, Math.ceil(Math.min(ya, yb, yc) - .5)), y1 = Math.min(size - 1, Math.floor(Math.max(ya, yb, yc) - .5)); if (x0 > x1 || y0 > y1) continue;
      const q = 1 / ar, da = D[a], db = (D[b] - da) * q, dc = (D[e] - da) * q, ex = xb - xa, ey = yb - ya, fx = xc - xa, fy = yc - ya, id = s.first + t;
      for (let y = y0; y <= y1; y++) for (let x = x0, py = y + .5 - ya, r = y * size + x0; x <= x1; x++, r++) { const px = x + .5 - xa, B = px * fy - fx * py, C = ex * py - px * ey; if (ar > 0 ? B < 0 || C < 0 || B + C > ar : B > 0 || C > 0 || B + C < ar) continue; const d = da + B * db + C * dc; if (test) { if (d > Z[r]) hits[id]++; } else if (d > Z[r]) { Z[r] = d; owner[r] = id; } }
    }
  };
  let jx = 0, jy = 0;
  for (const pose of poses) for (const w of dirs) {
    const q = { ...pose }; for (const [g, G] of Object.entries(groups)) if (!(g in q) && (G.kind === 'spin' || g.startsWith('steer'))) q[g] = rnd() * 360;
    const at = poseGroups(groups, q), h = Math.hypot(w[0], w[1]) || 1, u = h > 1e-6 ? [-w[1] / h, w[0] / h, 0] : [1, 0, 0], v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]]; jx = rnd() - .5; jy = rnd() - .5;
    owner.fill(-1); Z.fill(-1e9); for (const s of sets) if (!s.glass) draw(s, at[s.group], [u, v, w], false); for (const s of sets) if (s.glass) draw(s, at[s.group], [u, v, w], true); for (let i = 0; i < owner.length; i++) if (owner[i] >= 0) hits[owner[i]]++;
  }
  for (const s of sets) s.seen.set(hits.subarray(s.first, s.first + s.seen.length));
}
