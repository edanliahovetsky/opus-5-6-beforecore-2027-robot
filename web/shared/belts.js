// Running timing belts. Every belt vertex is moved along its own loop in the vertex shader, so teeth stay in the pulley grooves.
// Works on the full model and on the merged lite model. Belt data comes from manifest.belts (robot/kinematics.py).
import * as THREE from 'three';
const N = 8, PITCH = 5 / 25.4, R = t => t * PITCH / (2 * Math.PI);
const GLSL = /* glsl */`
attribute float beltId; uniform vec4 uBA[${N}]; uniform vec4 uBB[${N}];
vec2 beltRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
void beltMove(inout vec3 p, inout vec3 nrm) {
  int i = int(beltId + .5); vec4 A = uBA[i], B = uBB[i];               // A = c1.x, c1.z, r1, travel; B = c2.x, c2.z, r2
  vec2 ax = B.xy - A.xy; float d = length(ax); ax /= d; vec2 ay = vec2(-ax.y, ax.x);
  float phi = acos(clamp((A.z - B.z) / d, -1., 1.)), Ls = d * sin(phi), L1 = (6.2831853 - 2. * phi) * A.z, L2 = 2. * phi * B.z, L = L1 + L2 + 2. * Ls;
  vec2 q = vec2(dot(p.xz - A.xy, ax), dot(p.xz - A.xy, ay)); float top = q.y >= 0. ? 1. : -1.; vec2 m = vec2(q.x, q.y * top);
  vec2 n = vec2(cos(phi), sin(phi)), t = vec2(sin(phi), -cos(phi)); float along = dot(m, t), s, h, a0;
  if (along < 0.) { float a = atan(q.y, q.x); if (a < 0.) a += 6.2831853; h = length(q) - A.z; s = (a - phi) * A.z; a0 = a; }          // on pulley 1
  else if (along > Ls) { vec2 k = q - vec2(d, 0.); float a = atan(k.y, k.x); h = length(k) - B.z; s = L1 + Ls + (a + phi) * B.z; a0 = a; }   // on pulley 2
  else { h = dot(m, n) - A.z; s = top > 0. ? L1 + Ls + L2 + (Ls - along) : L1 + along; a0 = top * phi; }                                       // straight runs
  s = mod(s + A.w, L);
  vec2 o; float a1;
  if (s < L1) { a1 = phi + s / A.z; o = (A.z + h) * vec2(cos(a1), sin(a1)); }
  else if (s < L1 + Ls) { a1 = -phi; o = (A.z + h) * vec2(cos(a1), sin(a1)) + (s - L1) * vec2(sin(phi), cos(phi)); }
  else if (s < L1 + Ls + L2) { a1 = -phi + (s - L1 - Ls) / B.z; o = vec2(d, 0.) + (B.z + h) * vec2(cos(a1), sin(a1)); }
  else { a1 = phi; o = (A.z + h) * vec2(cos(a1), sin(a1)) + (L - s) * t; }
  p.xz = A.xy + ax * o.x + ay * o.y; nrm.xz = beltRot(nrm.xz, a1 - a0);
}`;

export const BELT_GLSL = GLSL;
export function runBelts(robot) {
  const belts = robot.man.belts.slice(0, N), z = () => new THREE.Vector4(0, 0, 1, 0);
  const A = Array.from({ length: N }, z), B = Array.from({ length: N }, z), mats = new Map(), meshes = [];
  belts.forEach((b, i) => { A[i].set(...b.c1, R(b.t1), 0); B[i].set(...b.c2, R(b.t2), 0); });
  const dist = (b, x, zz) => {                                              // distance from a point to the belt's pitch line, roughly
    const ax = b.c2[0] - b.c1[0], az = b.c2[1] - b.c1[1], L = Math.hypot(ax, az), t = Math.min(1, Math.max(0, ((x - b.c1[0]) * ax + (zz - b.c1[1]) * az) / L / L));
    return Math.abs(Math.hypot(x - b.c1[0] - ax * t, zz - b.c1[1] - az * t) - (R(b.t1) + (R(b.t2) - R(b.t1)) * t));
  };
  robot.root.traverse(o => { if (o.isMesh && o.material?.name === 'HTD belt') meshes.push(o); });
  const list = [];
  for (const o of meshes) {
    if (o.position.lengthSq() > 1e-6) continue;                              // belts are modeled in robot coordinates
    const g = o.geometry, p = g.attributes.position, id = new Float32Array(p.count); let ok = false;
    for (let i = 0; i < p.count; i++) {
      let best = -1, bd = .6; const x = p.getX(i), y = p.getY(i), w = p.getZ(i);
      for (let k = 0; k < belts.length; k++) if (y > belts[k].y[0] - .08 && y < belts[k].y[1] + .08) { const e = dist(belts[k], x, w); if (e < bd) { bd = e; best = k; } }
      if (best < 0) { ok = false; break; } id[i] = best; ok = true;
    }
    if (!ok) continue;
    g.setAttribute('beltId', new THREE.BufferAttribute(id, 1));
    if (!mats.has(o.material)) {
      const m = o.material.clone(), prev = o.material.onBeforeCompile;
      m.onBeforeCompile = (s, r) => {
        prev?.call(m, s, r); s.uniforms.uBA = { value: A }; s.uniforms.uBB = { value: B };
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL)
          .replace('#include <beginnormal_vertex>', 'vec3 beltP = position; vec3 objectNormal = vec3(normal); beltMove(beltP, objectNormal);')
          .replace('#include <begin_vertex>', 'vec3 transformed = beltP;');
      };
      m.customProgramCacheKey = () => 'htd-belt'; mats.set(o.material, m);
    }
    o.material = mats.get(o.material); list.push(o);
  }
  return {
    meshes: list, A, B,
    /** Call after joints or spin changed. Travel follows the driven pulley; it wraps at one tooth, which looks identical. */
    update() { belts.forEach((b, i) => { const s = -(robot.q[b.group] || 0) * Math.PI / 180 * B[i].z; A[i].w = ((s % PITCH) + PITCH) % PITCH; }); }
  };
}
