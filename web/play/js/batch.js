// Few draw calls: many parts in one mesh. Every vertex says which moving group and which material it belongs to; the vertex shader looks both up.
// Robot, field elements and Seeds all share the same two shader programs (solid and clear), so there is little to compile and little to switch.
import * as THREE from 'three';
import { describe, detailTexture, SURF_FRAG_PARS, GLASS_OUT } from '../../shared/materials.js';
import { BELT_GLSL } from '../../shared/belts.js';
import { OPEN, LO, SIZE } from './openness.js';

export const BONES = 32; const WIDE = 3;                             // moving groups per mesh, texels per material
const VERT = /* glsl */`
attribute vec4 aId; uniform vec4 uBone[ ${BONES * 3} ]; uniform highp sampler2D uMat;      // aId: moving group, material, belt + 1, spare
vec4 b0, b1, b2; vec3 bP, bN; float beltId;
#ifdef BELTS
${BELT_GLSL.replace('attribute float beltId;', '')}
#endif
void bone() {
  int i = int( aId.x + .5 ) * 3; b0 = uBone[ i ]; b1 = uBone[ i + 1 ]; b2 = uBone[ i + 2 ]; bP = position; bN = normal;
  #ifdef BELTS
  if ( aId.z > .5 ) { beltId = aId.z - 1.0; beltMove( bP, bN ); }
  #endif
}
#define BONE_P vec3( dot( b0, vec4( bP, 1.0 ) ), dot( b1, vec4( bP, 1.0 ) ), dot( b2, vec4( bP, 1.0 ) ) )
#define BONE_N vec3( dot( b0.xyz, bN ), dot( b1.xyz, bN ), dot( b2.xyz, bN ) )`;
const PASS = /* glsl */`flat varying vec4 vM0, vM1, vM2; varying vec3 vObj; varying vec3 vObjN; varying vec3 vAt;`;
/** One look-up instead of three: the pattern of the side that faces the most. */
const TAP = /* glsl */`
uniform highp sampler2DArray uSurf; vec4 sLayer, sDetail;
vec4 surfTap( out vec3 dN ) {
  vec3 p = vObj * sLayer.y, a = abs( vObjN ), px = dFdx( p ), py = dFdy( p ); vec4 t;
  if ( a.x > a.y && a.x > a.z ) { t = textureGrad( uSurf, vec3( p.yz, sLayer.x ), px.yz, py.yz ); dN = vec3( 0.0, t.xy * 2.0 - 1.0 ); }
  else if ( a.y > a.z ) { t = textureGrad( uSurf, vec3( p.xz, sLayer.x ), px.xz, py.xz ); dN = vec3( t.x * 2.0 - 1.0, 0.0, t.y * 2.0 - 1.0 ); }
  else { t = textureGrad( uSurf, vec3( p.xy, sLayer.x ), px.xy, py.xy ); dN = vec3( t.xy * 2.0 - 1.0, 0.0 ); }
  return t;
}`;
const AO = /* glsl */`
float vOpen = mix( .26, 1.0, min( 1.0, texture( uOpen, vAt ).r * 1.45 ) );
float nv = saturate( dot( geometryNormal, geometryViewDir ) );
reflectedLight.indirectDiffuse *= vOpen; reflectedLight.indirectSpecular *= saturate( pow( nv + vOpen, 2.0 ) - 1.0 + vOpen ); reflectedLight.directDiffuse *= mix( 1.0, vOpen, .4 ); reflectedLight.directSpecular *= mix( 1.0, vOpen, .5 );
#ifdef USE_CLEARCOAT
 clearcoatSpecularIndirect *= vOpen;
#endif
reflectedLight.indirectDiffuse += sDetail.y * pow( 1.0 - nv, 3.0 ) * vOpen * ( irradiance * RECIPROCAL_PI ) * ( diffuseColor.rgb * 2.0 + .02 );`;

/** fine: three pattern look-ups and clear coat, for strong graphics cards. */
function surface(u, { glass = false, fine = false, belts = false }) {
  const m = fine ? new THREE.MeshPhysicalMaterial({ clearcoat: glass ? 0 : 1, ior: glass ? 1.58 : 1.5 }) : new THREE.MeshStandardMaterial(); m.name = `batch ${glass ? 'clear' : 'solid'}${fine ? ' fine' : ''}`; if (belts) m.defines = { ...m.defines, BELTS: 1 };
  m.shadowSide = THREE.DoubleSide; if (glass) Object.assign(m, { side: THREE.DoubleSide, forceSinglePass: true, transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, { uSurf: { value: detailTexture() } });
    s.vertexShader = s.vertexShader.replace('void main() {', `${VERT}\n${PASS}\nvoid main() {\n bone(); { int k = int( aId.y + .5 ); vM0 = texelFetch( uMat, ivec2( 0, k ), 0 ); vM1 = texelFetch( uMat, ivec2( 1, k ), 0 ); vM2 = texelFetch( uMat, ivec2( 2, k ), 0 ); } vObj = position; vObjN = normal; vAt = ( BONE_P + BONE_N * .7 - vec3( ${LO.toArray().join(', ')} ) ) / vec3( ${SIZE.toArray().join(', ')} );`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = BONE_N;').replace('#include <begin_vertex>', 'vec3 transformed = BONE_P;');
    const tap = fine ? `${SURF_FRAG_PARS.replace('varying vec3 vObj; varying vec3 vObjN; varying mat3 vO2V;', '')}` : TAP;
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${PASS}\nuniform highp sampler3D uOpen; uniform mat3 normalMatrix;\n${tap}\nvoid main() {\n sLayer = vec4( floor( vM1.y ), vM1.z, vM1.w, vM2.x ); sDetail = vec4( vM2.y, vM2.z, 0.0, 0.0 ); vec3 sN; vec4 sT = surfTap( sN );`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 diffuseColor = vec4( vM0.rgb, ${glass ? 'vM2.w' : 'opacity'} );`)
      .replace('vec3 totalEmissiveRadiance = emissive;', `vec3 totalEmissiveRadiance = ${glass ? 'vec3( 0.0 )' : 'vM0.rgb * vM2.w'};`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= 1.0 + ( sT.z - .5 ) * 2.0 * sLayer.w;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( vM1.x + ( sT.w - .5 ) * 2.0 * sDetail.x, .04, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM0.a;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( normal + faceDirection * normalize( normalMatrix[ 0 ] ) * sN.x * sLayer.z + faceDirection * normalize( normalMatrix[ 1 ] ) * sN.y * sLayer.z + faceDirection * normalize( normalMatrix[ 2 ] ) * sN.z * sLayer.z );')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat = fract( vM1.y ) * 2.0; material.clearcoatRoughness = .42;\n#endif`)
      .replace('#include <aomap_fragment>', AO)
      .replace('#include <opaque_fragment>', glass ? GLASS_OUT + '\n gl_FragColor.a *= opacity;' : 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );');      // alpha is always written: a part can fade without another program
  };
  m.customProgramCacheKey = () => `batch${glass ? 'G' : 'S'}${fine ? 'F' : ''}${belts ? 'B' : ''}`; return m;
}
function depth(u, belts) {
  const m = new THREE.MeshDepthMaterial(); if (belts) m.defines = { BELTS: 1 };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('void main() {', `${VERT}\nvoid main() {\n bone();`).replace('#include <begin_vertex>', 'vec3 transformed = BONE_P;'); }; m.customProgramCacheKey = () => `batchD${belts ? 'B' : ''}`; return m;
}

/** The materials of one mesh, as rows of a small texture. */
export class Palette {
  constructor() { this.rows = []; this.at = new Map(); }
  /** x: { metal, rough, glow }. The same name and color gives the same row, unless x.own is set. */
  add(name, color, x = {}) {
    const c = color.isColor ? color : new THREE.Color(color), k = `${name}|${c.getHexString()}|${x.metal}|${x.rough}`; if (!x.own && this.at.has(k)) return this.at.get(k); const d = describe(name, c, x.metal ?? 0, x.rough ?? .5); if (x.glow) d.glow = x.glow; const i = this.rows.push(d) - 1; if (!x.own) this.at.set(k, i); return i;
  }
  fill(i) { const d = this.rows[i]; this.data.set([d.color.r, d.color.g, d.color.b, d.metal, d.glass ? .07 : d.rough, d.layer + Math.min(.49, d.coat / 2), d.scale, d.n, d.a, d.r, d.fuzz, d.glass || d.glow], i * WIDE * 4); if (this.tex) this.tex.needsUpdate = true; }
  texture() { const n = this.rows.length; this.data = new Float32Array(n * WIDE * 4); for (let i = 0; i < n; i++) this.fill(i); this.tex = new THREE.DataTexture(this.data, WIDE, n, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; return this.tex; }
  copy() { const p = new Palette(); p.rows = this.rows.map(r => ({ ...r })); return p; }
  color(i, c) { this.rows[i].color = c.clone(); this.fill(i); }
  glow(i, v) { if (Math.abs(this.rows[i].glow - v) < .004) return; this.rows[i].glow = v; this.fill(i); }
}
/** Collects geometry, then gives one BufferGeometry. */
export class Sink {
  constructor() { this.list = []; this.nv = this.ni = 0; }
  /** m: Matrix4 or null, belt: Float32Array of belt numbers or null. */
  add(g, m, bone, row, { belt = null } = {}) { this.list.push({ g, m, bone, row, belt }); this.nv += g.attributes.position.count; this.ni += g.index ? g.index.count : g.attributes.position.count; return this; }
  geometry() {
    const pos = new Float32Array(this.nv * 3), nor = new Int16Array(this.nv * 4), id = new Uint8Array(this.nv * 4), idx = this.nv > 65535 ? new Uint32Array(this.ni) : new Uint16Array(this.ni), v = new THREE.Vector3(), N = new THREE.Matrix3(), box = new THREE.Box3(); let a = 0, b = 0;
    for (const { g, m, bone, row, belt } of this.list) {
      const p = g.attributes.position, q = g.attributes.normal, flip = m && m.determinant() < 0; if (m) N.getNormalMatrix(m);
      for (let i = 0; i < p.count; i++) { const o = a + i; v.fromBufferAttribute(p, i); if (m) v.applyMatrix4(m); box.expandByPoint(v); v.toArray(pos, 3 * o); v.fromBufferAttribute(q, i); if (m) v.applyMatrix3(N); v.normalize(); nor[4 * o] = v.x * 32767; nor[4 * o + 1] = v.y * 32767; nor[4 * o + 2] = v.z * 32767; id[4 * o] = bone; id[4 * o + 1] = row; id[4 * o + 2] = belt ? belt[i] + 1 : 0; }
      const n = g.index ? g.index.count : p.count; for (let i = 0; i < n; i++) { const j = flip ? i - i % 3 + 2 - i % 3 : i; idx[b + i] = a + (g.index ? g.index.getX(j) : j); } a += p.count; b += n;
    }
    const out = new THREE.BufferGeometry(), once = x => x.onUpload(function () { this.array = null; });                                    // the graphics card has its own copy
    out.setAttribute('position', once(new THREE.BufferAttribute(pos, 3))); out.setAttribute('normal', once(new THREE.BufferAttribute(nor, 4, true))); out.setAttribute('aId', once(new THREE.BufferAttribute(id, 4))); out.setIndex(once(new THREE.BufferAttribute(idx, 1)));
    out.boundingBox = box; out.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); this.list = null; return out;
  }
}
/** Meshes that share moving groups and materials. */
export class Batch {
  constructor(palette, { belts = null, open = OPEN } = {}) {
    this.palette = palette; this.bones = new Float32Array(BONES * 12); for (let i = 0; i < BONES; i++) this.bones[12 * i] = this.bones[12 * i + 5] = this.bones[12 * i + 10] = 1;
    this.u = { uBone: { value: this.bones }, uMat: { value: palette.texture() }, uOpen: { value: open } }; if (belts) Object.assign(this.u, { uBA: { value: belts.A }, uBB: { value: belts.B } }); this.belts = !!belts; this.sets = {}; this.meshes = []; this.fine = false; this.o = 1;
  }
  bone(i, m) { const e = m.elements, d = this.bones, o = i * 12; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[o + r * 4 + c] = e[c * 4 + r]; }
  material(glass, fine = this.fine) { return this.sets[`${glass}${fine}`] ??= surface(this.u, { glass, fine, belts: this.belts }); }
  depth() { return this.sets.depth ??= depth(this.u, this.belts); }
  /** Exists only for the shadow map: arena.js shows it while that is drawn. */
  caster(m) { m.visible = false; m.userData.caster = m.userData.on = true; return m; }
  mesh(geometry, { glass = false, cast = false, receive = true } = {}) { const m = new THREE.Mesh(geometry, this.material(glass)); m.userData.glass = glass; m.castShadow = cast; m.receiveShadow = receive; m.customDepthMaterial = this.depth(); this.meshes.push(m); return m; }
  look(fine) { if (this.fine === fine) return; this.fine = fine; for (const m of this.meshes) m.material = this.material(m.userData.glass); this.fade(this.o); }
  /** 0 to 1: see-through, for things between the camera and the robot. */
  fade(o) { this.o = o; for (const m of this.meshes) { const q = m.material; m.visible = o > .02 && !m.userData.caster; q.opacity = o; if (!m.userData.glass) { q.transparent = o < 1; q.depthWrite = o === 1; } } }
}
