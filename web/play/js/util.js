// Small math helpers for the simulation. Simulation frame = field frame of robot/field.py: X toward the blue wall, Y toward the scoring table, Z up.
// Positions in the simulation are meters; field and robot dimensions arrive in inches from manifest.json.
export const IN = 0.0254, D2R = Math.PI / 180, R2D = 180 / Math.PI, DT = 1 / 120, G = 9.81, RPM = 60 / (2 * Math.PI);
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
export const hyp = Math.hypot;
export const approach = (v, t, d) => v < t ? Math.min(v + d, t) : Math.max(v - d, t);
/** Rotate vector (x, y, z) by quaternion q. */
export function qrot(q, x, y, z) {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return { x: x + q.w * tx + q.y * tz - q.z * ty, y: y + q.w * ty + q.z * tx - q.x * tz, z: z + q.w * tz + q.x * ty - q.y * tx };
}
export const qconj = q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
export const qmul = (a, b) => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });
export const qaxis = (x, y, z, a) => { const s = Math.sin(a / 2); return { x: x * s, y: y * s, z: z * s, w: Math.cos(a / 2) }; };
export function qslerp(a, b, t) {
  let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w; const s = d < 0 ? -1 : 1; d *= s;
  let u = 1 - t, v = t * s;
  if (d < .9995) { const o = Math.acos(d), k = 1 / Math.sin(o); u = Math.sin((1 - t) * o) * k; v = Math.sin(t * o) * k * s; }
  const q = { x: a.x * u + b.x * v, y: a.y * u + b.y * v, z: a.z * u + b.z * v, w: a.w * u + b.w * v }, n = 1 / (Math.hypot(q.x, q.y, q.z, q.w) || 1);
  q.x *= n; q.y *= n; q.z *= n; q.w *= n; return q;
}
export const yawOf = q => Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f();
  f.gauss = () => Math.sqrt(-2 * Math.log(1 - f())) * Math.cos(2 * Math.PI * f());
  return f;
}
/** Linear interpolation in a table of rows sorted by column 0. */
export function row(tab, x) {
  if (x <= tab[0][0]) return tab[0];
  for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) { const a = tab[i - 1], b = tab[i], t = (x - a[0]) / (b[0] - a[0]); return a.map((v, k) => lerp(v, b[k], t)); }
  return tab[tab.length - 1];
}
export const other = a => a === 'red' ? 'blue' : 'red';
export const side = a => a === 'red' ? 1 : -1;          // the field is the same when turned 180 degrees
/** Saved settings. Some browsers block storage: then settings last until the page closes. */
export const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* blocked */ } } };
