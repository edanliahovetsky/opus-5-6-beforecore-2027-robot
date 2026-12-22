// Soft shade inside the robot, for almost nothing: a small 3D grid says how much of the lamps and the ceiling each spot in the frame can see.
// Made once while loading, on the graphics card: the robot is drawn from many directions and every grid cell checks whether something is in front of it.
import * as THREE from 'three';

const N = [64, 64, 48], CELL = .625, LO = new THREE.Vector3(-20, -20, -.5), ACROSS = 8, DIRS = 40;           // cells, inches per cell, corner in robot inches, slices per row of the flat picture
export const SIZE = new THREE.Vector3(...N).multiplyScalar(CELL); export { LO };
const tex3 = (data, w, h, d) => { const t = new THREE.Data3DTexture(data, w, h, d); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
export const OPEN = tex3(new Uint8Array([255]), 1, 1, 1);                      // for everything that is not a robot

/** mesh: something with a depth material (customDepthMaterial) in robot inches, Z up. Gives a 3D texture, or the plain one when this browser cannot do it. */
export function openness(renderer, mesh) {
  const W = N[0] * ACROSS, H = N[1] * Math.ceil(N[2] / ACROSS), R = 34, depth = new THREE.WebGLRenderTarget(256, 256, { depthTexture: new THREE.DepthTexture(256, 256, THREE.UnsignedIntType) }), sum = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const cam = new THREE.OrthographicCamera(-R, R, R, -R, 1, 1 + 2 * R), stage = new THREE.Scene(), body = new THREE.Mesh(mesh.geometry, mesh.customDepthMaterial), flat = new THREE.Scene(), mid = new THREE.Vector3(0, 0, 10), dir = new THREE.Vector3(), was = [renderer.getRenderTarget(), renderer.autoClear, renderer.shadowMap.enabled]; body.frustumCulled = false; stage.add(body);
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { d: { value: depth.depthTexture }, vp: { value: new THREE.Matrix4() }, k: { value: 1 } }, vertexShader: 'void main() { gl_Position = vec4( position.xy * 2.0, 0.0, 1.0 ); }',
    fragmentShader: `precision highp float; uniform highp sampler2D d; uniform mat4 vp; uniform float k; out vec4 o; void main() { ivec2 q = ivec2( gl_FragCoord.xy ), s = q / ${N[0]}; vec3 c = vec3( vec2( q - s * ${N[0]} ), float( s.y * ${ACROSS} + s.x ) ) + .5, p = ( vp * vec4( c * ${CELL} + vec3( ${LO.toArray().map(v => v.toFixed(3)).join(', ')} ), 1.0 ) ).xyz * .5 + .5; o = vec4( p.z < texture( d, p.xy ).r + .004 ? k : 0.0, k, 0.0, 1.0 ); }` }); flat.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m)); flat.children[0].frustumCulled = false;
  try {
    renderer.shadowMap.enabled = false; renderer.setRenderTarget(sum); renderer.setClearColor(0, 0); renderer.clear(); let all = 0;
    for (let i = 0; i < DIRS; i++) {
      const z = 1 - (i + .5) / DIRS * .97, a = i * 2.399963, r = Math.sqrt(1 - z * z); dir.set(r * Math.cos(a), r * Math.sin(a), z); m.uniforms.k.value = .35 + z; all += .35 + z;                     // light comes mostly from above
      cam.up.set(0, z > .9 ? 1 : 0, z > .9 ? 0 : 1); cam.position.copy(mid).addScaledVector(dir, R + 1); cam.lookAt(mid); cam.updateMatrixWorld(); renderer.autoClear = true; renderer.setRenderTarget(depth); renderer.render(stage, cam); m.uniforms.vp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); renderer.autoClear = false; renderer.setRenderTarget(sum); renderer.render(flat, cam);
    }
    const raw = new Uint16Array(W * H * 4), out = new Uint8Array(N[0] * N[1] * N[2]).fill(255); renderer.readRenderTargetPixels(sum, 0, 0, W, H, raw);
    for (let z = 0; z < N[2]; z++) for (let y = 1; y < N[1] - 1; y++) for (let x = 1; x < N[0] - 1; x++) if (z < N[2] - 1) out[(z * N[1] + y) * N[0] + x] = 255 * Math.min(1, THREE.DataUtils.fromHalfFloat(raw[4 * ((Math.floor(z / ACROSS) * N[1] + y) * W + (z % ACROSS) * N[0] + x)]) / all);
    return tex3(out, ...N);
  } catch (e) { console.warn('openness', e); return OPEN; } finally { renderer.setRenderTarget(was[0]); renderer.autoClear = was[1]; renderer.shadowMap.enabled = was[2]; depth.depthTexture.dispose(); depth.dispose(); sum.dispose(); m.dispose(); flat.children[0].geometry.dispose(); }
}
