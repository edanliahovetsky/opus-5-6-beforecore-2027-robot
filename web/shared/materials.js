// One place that turns the material names from robot/lib.py into PBR shaders. Owned by the inspector.
// Stable exports: dressMaterials(root, opts), surfaceMaterial(name, color, opts), describe(name, color, metal, rough), SHARED.
// Detail (weave, print layers, anodize grain, pebbled foam, carpet) is procedural, mapped in part space, in inches: nothing is downloaded and
// the pattern moves with the part. Works on robot.glb, robot_lite.glb, field.glb and seed.glb, whose vertices are all in inches.
import * as THREE from 'three';

// ---------------------------------------------------------------- what each material looks like
// layer: detail texture, scale: tiles per inch, n: normal strength, a: albedo variation, r: roughness variation, coat: clear coat, fuzz: cloth rim light
const BLAST = 0, WEAVE = 1, PRINT = 2, PEBBLE = 3, CARPET = 4, GRIT = 5, BRUSH = 6, BRAID = 7, WOOD = 8, LAYERS = 9;
const T = (layer, scale, n, a = 0, r = 0, x = {}) => ({ layer, scale, n, a, r, coat: 0, coatRough: .3, fuzz: 0, glow: 0, ...x });
const TABLE = {
  '6061, clear anodize': T(BLAST, .5, .05, .03, .05, { metal: .74, rough: .38 }),
  '6061, black anodize': T(BLAST, .5, .06, .06, .07, { metal: .55, rough: .40, coat: .12, coatRough: .45 }),
  '6061, bare': T(BRUSH, .55, .05, .05, .10, { metal: 1, rough: .27 }),
  '7075, red anodize': T(BLAST, .5, .05, .04, .05, { metal: .88, rough: .31, coat: .25, coatRough: .35 }),
  '7075, clear anodize': T(BLAST, .5, .05, .03, .05, { metal: .74, rough: .36 }),
  'Steel, zinc': T(BLAST, .8, .04, .06, .12, { metal: 1, rough: .25 }),
  'Steel, black oxide': T(BLAST, .8, .06, .10, .14, { metal: .75, rough: .38 }),
  '4130 steel': T(BRUSH, .5, .05, .06, .14, { metal: 1, rough: .30 }),
  'Copper': T(BRUSH, .5, .05, .06, .10, { metal: 1, rough: .28 }),
  'UHMW': T(BLAST, .5, .05, .04, .10, { rough: .48 }),
  'Printed nylon-CF': T(PRINT, 2.0, .34, .28, .14, { rough: .62 }),
  'Black plastic': T(BLAST, .7, .10, .06, .12, { rough: .44 }),
  'Colored plastic': T(BLAST, .7, .06, .03, .10, { rough: .40 }),
  'Silicone 45A, red': T(BLAST, .35, .06, .05, .14, { rough: .50, coat: .12, coatRough: .5, fuzz: .25 }),
  'Cat Tongue tape': T(GRIT, 1.1, .55, .45, .10, { rough: .88 }),
  'Flex wheel, 45A': T(BLAST, .5, .10, .08, .12, { rough: .60, fuzz: .15 }),
  'Vector wheel': T(BLAST, .5, .10, .08, .12, { rough: .58, fuzz: .15 }),
  'Wheel tread': T(GRIT, .7, .22, .22, .10, { rough: .82, fuzz: .10 }),
  'HTD belt': T(BRAID, 1.4, .16, .14, .10, { rough: .62 }),
  'Baltic birch': T(WOOD, .16, .10, .42, .14, { rough: .58 }),
  'PE foam': T(PEBBLE, .8, .16, .08, .05, { rough: .9 }),
  'Cordura, red': T(WEAVE, .85, .62, .42, .10, { rough: .74, fuzz: .55 }),
  'Cordura, blue': T(WEAVE, .85, .62, .42, .10, { rough: .74, fuzz: .55 }),
  'White vinyl': T(BLAST, .4, .04, .02, .08, { rough: .42 }),
  'Braided sleeve': T(BRAID, 1.6, .75, .55, .10, { rough: .66, fuzz: .2 }),
  'Seed foam': T(PEBBLE, .62, .42, .22, .12, { rough: .58, coat: .10, coatRough: .5 }),
  'Seed lace': T(BRUSH, .6, .12, .08, .10, { rough: .62 }),
  'Field plastic': T(BLAST, .12, .05, .03, .10, { rough: .55 }),
  'Carpet': T(CARPET, .22, .55, .55, .04, { rough: .96, fuzz: .35 }),
  'LED, green': T(BLAST, .5, 0, 0, 0, { rough: .4, glow: 2.2 }),
  'LED, amber': T(BLAST, .5, 0, 0, 0, { rough: .4, glow: 2.2 }),
};
const WIRE = T(BLAST, .6, .03, .04, .08, { rough: .34, coat: .2, coatRough: .3 });
const PLAIN = T(BLAST, .7, .05, .04, .08);

/** Everything a shader needs for one material. color is a linear THREE.Color. */
export function describe(name, color, metal = 0, rough = .5) {
  const d = TABLE[name] || (name.startsWith('Wire') ? WIRE : PLAIN);
  const glass = name.startsWith('Polycarbonate');
  return { name, color: color.clone(), metal: d.metal ?? (TABLE[name] ? 0 : metal), rough: d.rough ?? rough, layer: d.layer, scale: d.scale, n: d.n, a: d.a, r: d.r,
    coat: d.coat, coatRough: d.coatRough, fuzz: d.fuzz, glow: d.glow, glass: glass ? (name.includes('smoked') ? .46 : .075) : 0 };
}

// ---------------------------------------------------------------- detail textures: rg = normal, b = albedo mask, a = roughness mask
const N = 512;
function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296; }
function lattice(px, py, seed) {                                    // tileable smooth noise, px by py cells per tile
  const r = rng(seed), g = new Float32Array(px * py).map(() => r()), out = new Float32Array(N * N), sm = t => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) {
    const v = y / N * py, j = Math.floor(v), fv = sm(v - j), a = (j % py) * px, b = ((j + 1) % py) * px;
    for (let x = 0; x < N; x++) {
      const u = x / N * px, i = Math.floor(u), fu = sm(u - i), i0 = i % px, i1 = (i + 1) % px;
      out[y * N + x] = (g[a + i0] * (1 - fu) + g[a + i1] * fu) * (1 - fv) + (g[b + i0] * (1 - fu) + g[b + i1] * fu) * fv;
    }
  }
  return out;
}
const mix = (list) => { const o = new Float32Array(N * N); let s = 0; for (const [, w] of list) s += w; for (const [a, w] of list) for (let i = 0; i < o.length; i++) o[i] += a[i] * w / s; return o; };
const each = f => { const o = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) o[y * N + x] = f(x / N, y / N, x, y); return o; };
function cells(n, seed) {                                           // distance to the border between random cells
  const r = rng(seed), px = [], py = []; for (let i = 0; i < n * n; i++) { px.push(.15 + r() * .7); py.push(.15 + r() * .7); }
  return each((u, v) => {
    const a = u * n, b = v * n, i = Math.floor(a), j = Math.floor(b); let d1 = 9, d2 = 9;
    for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) {
      const k = ((j + q + n) % n) * n + (i + p + n) % n, dx = i + p + px[k] - a, dy = j + q + py[k] - b, d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return Math.min(1, (Math.sqrt(d2) - Math.sqrt(d1)) * 2.2);
  });
}
function buildLayers() {
  const data = new Uint8Array(N * N * 4 * LAYERS), fine = lattice(256, 256, 7), mid = lattice(96, 96, 11), soft = lattice(20, 20, 3), big = lattice(6, 6, 5);
  const put = (k, h, amp, alb, rough) => {
    const o = k * N * N * 4;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, dx = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N], dy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
      let nx = -dx * amp, ny = -dy * amp; const l = 1 / Math.sqrt(1 + nx * nx + ny * ny);
      data[o + i * 4] = 127.5 + 127.5 * nx * l; data[o + i * 4 + 1] = 127.5 + 127.5 * ny * l;
      data[o + i * 4 + 2] = 255 * Math.min(1, Math.max(0, alb[i])); data[o + i * 4 + 3] = 255 * Math.min(1, Math.max(0, rough[i]));
    }
  };
  const smudge = mix([[soft, 1], [big, 1.4]]);
  put(BLAST, mix([[fine, 1], [mid, .7]]), 2.2, mix([[fine, 1.6], [mid, 1], [smudge, .5]]), mix([[fine, 1], [smudge, .7]]));
  // 1000D plain weave: 24 yarns each way, over and under
  const fib = lattice(256, 256, 21), Y = 24, w = each((u, v) => {
    const a = u * Y, b = v * Y, i = Math.floor(a), j = Math.floor(b), x = a - i - .5, y = b - j - .5, over = (i + j) & 1;
    const across = over ? x : y, along = over ? y : x;
    return Math.sqrt(Math.max(0, 1 - across * across * 3.6)) * (.55 + .45 * Math.cos(along * Math.PI));
  });
  const twist = each((u, v) => { const a = u * Y, b = v * Y, over = (Math.floor(a) + Math.floor(b)) & 1; return .5 + .5 * Math.sin((over ? a * 26 + b * 13 : b * 26 + a * 13)); });
  put(WEAVE, mix([[w, 1], [twist, .10], [fib, .16]]), 4.2, mix([[w, 1.2], [fib, .5], [big, .5]]), mix([[w, .4], [big, 1]]));
  // 0.2 mm layers, 60 per tile, with chopped carbon specks
  const lay = each((u, v) => Math.pow(Math.abs(Math.sin(v * 60 * Math.PI)), .55)), speck = lattice(200, 60, 33);
  put(PRINT, mix([[lay, 1], [fine, .35]]), 3.0, speck.map((s, i) => .5 + (s > .82 ? .5 : 0) - (1 - lay[i]) * .35), mix([[speck, 1], [smudge, 1]]));
  const c = cells(26, 9);
  put(PEBBLE, c.map(d => 1 - Math.pow(1 - d, 2.4)), 3.6, mix([[c, 1.3], [smudge, 1]]), mix([[c, .5], [smudge, 1]]));
  const loop = cells(64, 15), pile = mix([[loop, 1], [fine, .9], [mid, .5]]);
  put(CARPET, pile, 5.0, mix([[pile, 1], [fine, .7], [big, .45]]), pile);
  const g = cells(44, 17).map((d, i) => d * (.4 + .6 * mid[i]));
  put(GRIT, g, 4.5, mix([[g, 1], [fine, .6]]), g);
  const br = lattice(4, 256, 41), br2 = lattice(10, 180, 43);
  put(BRUSH, mix([[br, 1], [br2, .8]]), 1.6, mix([[br, 1], [smudge, 1]]), mix([[br2, .6], [smudge, 1]]));
  const bd = each((u, v) => { const a = (u + v) * 16, b = (u - v) * 16, i = Math.floor(a), j = Math.floor(b), x = a - i - .5, y = b - j - .5, over = (i + j) & 1; return Math.sqrt(Math.max(0, 1 - (over ? x * x : y * y) * 3.6)) * (.5 + .5 * Math.cos((over ? y : x) * Math.PI)) + .06 * Math.sin((over ? a : b) * 30); });
  put(BRAID, bd, 4.0, mix([[bd, 1], [fib, .3]]), bd);
  const gr = lattice(5, 90, 51), gr2 = lattice(3, 24, 53);
  put(WOOD, mix([[gr, 1], [gr2, 1]]), 1.6, mix([[gr, 1], [gr2, 1.6]]), gr);
  const t = new THREE.DataArrayTexture(data, N, N, LAYERS);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
let _layers; export const detailTexture = () => _layers ||= buildLayers();
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
/** Uniforms every surface shares. studio.js points uAO at its ambient occlusion buffer; without it the default is "no occlusion". */
export const SHARED = { uAO: { value: white }, uAOTexel: { value: new THREE.Vector2(1, 1) }, uAOOn: { value: 0 } };

// ---------------------------------------------------------------- shader pieces, also used by batch.js
export const SURF_VERT_PARS = /* glsl */`varying vec3 vObj; varying vec3 vObjN; varying mat3 vO2V;`;
export const SURF_FRAG_PARS = /* glsl */`
varying vec3 vObj; varying vec3 vObjN; varying mat3 vO2V;
uniform highp sampler2DArray uSurf; uniform sampler2D uAO; uniform vec2 uAOTexel; uniform float uAOOn;
vec4 sLayer, sDetail; vec4 sCoat;   // layer, tiles per inch, normal, albedo | roughness, fuzz, glow, unused | coat, coat roughness
vec4 surfTap( out vec3 dN ) {
  vec3 w = pow( abs( normalize( vObjN ) ), vec3( 8.0 ) ); w /= w.x + w.y + w.z;
  vec3 p = vObj * sLayer.y, px = dFdx( p ), py = dFdy( p ); vec4 s = vec4( 0.0 ), t; dN = vec3( 0.0 );
  if ( w.x > .03 ) { t = textureGrad( uSurf, vec3( p.yz, sLayer.x ), px.yz, py.yz ); s += t * w.x; dN.yz += ( t.xy * 2.0 - 1.0 ) * w.x; }
  if ( w.y > .03 ) { t = textureGrad( uSurf, vec3( p.xz, sLayer.x ), px.xz, py.xz ); s += t * w.y; dN.xz += ( t.xy * 2.0 - 1.0 ) * w.y; }
  if ( w.z > .03 ) { t = textureGrad( uSurf, vec3( p.xy, sLayer.x ), px.xy, py.xy ); s += t * w.z; dN.xy += ( t.xy * 2.0 - 1.0 ) * w.z; }
  return s;
}`;
/** Replaces <aomap_fragment>: screen-space occlusion on indirect light only, plus the cloth rim. */
export const SURF_AO = /* glsl */`
float ambientOcclusion = uAOOn > .5 ? texture2D( uAO, gl_FragCoord.xy * uAOTexel ).r : 1.0;
float dotNVao = saturate( dot( geometryNormal, geometryViewDir ) );
reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion( ambientOcclusion, material.diffuseContribution );
reflectedLight.indirectSpecular *= computeMultiBounceOcclusion( computeSpecularOcclusion( dotNVao, ambientOcclusion, material.roughness ), material.specularColorBlended );
reflectedLight.directDiffuse *= mix( 1.0, ambientOcclusion, .35 ); reflectedLight.directSpecular *= mix( 1.0, ambientOcclusion, .5 );
#ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect *= computeSpecularOcclusion( dotNVao, ambientOcclusion, material.clearcoatRoughness );
#endif
reflectedLight.indirectDiffuse += sDetail.y * pow( 1.0 - dotNVao, 3.0 ) * ambientOcclusion * ( irradiance * RECIPROCAL_PI ) * ( diffuseColor.rgb * 2.0 + .02 );`;
/** Clear plastic. diffuseColor.a is the opacity of one face seen straight on; a sheet draws two. It rises toward grazing angles (Fresnel), the body
 *  color only tints, and reflections are compressed so a big flat sheet under a bright ceiling never turns white.
 *  Straight color out: three premultiplies it (premultipliedAlpha) after tone mapping and sRGB encoding, so it is right with and without a linear target. */
export const GLASS_OUT = /* glsl */`
{ float nv = saturate( abs( dot( normal, geometryViewDir ) ) ), f = pow( 1.0 - nv, 4.0 ), g = pow( 1.0 - nv, 2.0 );
  float a = clamp( mix( diffuseColor.a, .92, f * .7 ) + .05 * g, 0.0, 1.0 );
  vec3 ind = reflectedLight.indirectSpecular, dir = reflectedLight.directSpecular;
  float li = max( ind.r, max( ind.g, ind.b ) ), ld = max( dir.r, max( dir.g, dir.b ) ), cap = mix( .045, .42, f ) + .05 * g;
  ind *= cap / ( cap + li ); dir *= .5 / ( .5 + ld );
  gl_FragColor = vec4( min( totalDiffuse, vec3( .8 ) ) * .62 + ( ind + dir ) / a, a ); }`;

export function patchSurface(m, d) {
  const u = { uSurf: { value: detailTexture() }, uLayer: { value: new THREE.Vector4(d.layer, d.scale, d.n, d.a) }, uDetail: { value: new THREE.Vector4(d.r, d.fuzz, d.glow, 0) } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, SHARED);
    s.vertexShader = s.vertexShader.replace('void main() {', `${SURF_VERT_PARS}\nvoid main() {`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n vObj = position; vObjN = normal; vO2V = normalMatrix;\n#ifdef USE_INSTANCING\n vO2V = normalMatrix * mat3( instanceMatrix );\n#endif`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${SURF_FRAG_PARS}\nuniform vec4 uLayer, uDetail;\nvoid main() {\n sLayer = uLayer; sDetail = uDetail; vec3 sN; vec4 sT = surfTap( sN );`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 1.0 + ( sT.z - .5 ) * 2.0 * sLayer.w;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp( roughnessFactor + ( sT.w - .5 ) * 2.0 * sDetail.x, .04, 1.0 );')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( normal + faceDirection * normalize( vO2V[ 0 ] ) * sN.x * sLayer.z + faceDirection * normalize( vO2V[ 1 ] ) * sN.y * sLayer.z + faceDirection * normalize( vO2V[ 2 ] ) * sN.z * sLayer.z );')
      .replace('#include <aomap_fragment>', SURF_AO)
      .replace('#include <opaque_fragment>', d.glass ? GLASS_OUT : '#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `surf${d.glass ? 'G' : ''}`;
  return m;
}
/** A MeshPhysicalMaterial for a material name. color: THREE.Color (linear). */
export function surfaceMaterial(name, color = new THREE.Color(.5, .5, .5), { metalness = 0, roughness = .5, transmission = false } = {}) {
  const d = describe(name, color, metalness, roughness);
  const m = new THREE.MeshPhysicalMaterial({ name, color, metalness: d.metal, roughness: d.rough, side: THREE.DoubleSide, clearcoat: d.coat, clearcoatRoughness: d.coatRough });
  if (d.glow) { m.emissive = color.clone(); m.emissiveIntensity = d.glow; }
  if (d.glass) {
    m.roughness = .07; m.ior = 1.58; m.depthWrite = false; m.transparent = true; m.opacity = d.glass; m.premultipliedAlpha = true;
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    if (transmission) { m.transmission = .9; m.thickness = .003; m.opacity = 1; m.transparent = false; m.blending = THREE.NormalBlending; d.glass = 0; }
  }
  return patchSurface(m, d);
}

const cache = new Map();
/** Swap the plain glTF materials under `root` for the ones above. */
export function dressMaterials(root, { transmission = false } = {}) {
  root.traverse(o => {
    if (o.isLineSegments) { o.userData.edge = true; return; }
    if (!o.isMesh) return;
    const src = o.material, k = `${src.name}|${src.color.getHexString()}|${transmission}`;
    o.castShadow = !src.name.startsWith('Polycarbonate, clear'); o.receiveShadow = true;
    if (!cache.has(k)) cache.set(k, surfaceMaterial(src.name, src.color.clone(), { metalness: src.metalness, roughness: src.roughness, transmission }));
    o.material = cache.get(k);
  });
}
