// Draws hundreds of parts in a handful of draw calls. All geometry is merged by kind (solid, clear, wire edges, belts); a small float texture
// holds one matrix and one state per part, which the vertex shader reads. Moving, hiding, ghosting, tinting or exploding a part is one row write.
// Wires carry their arc length so the shader can bend them between two moving ends without shearing the insulation.
// Solid parts are only written as normal, part and material per pixel ('gb' pass); one full-screen shader (shadeMaterial) then lights each pixel once.
// That keeps the price of a frame the same however many screws lie on top of each other. Clear plastic is drawn over it afterwards.
import * as THREE from 'three';
import { describe, detailTexture, SHARED, SURF_FRAG_PARS, SURF_AO, GLASS_OUT } from '../shared/materials.js';
import * as Belts from '../shared/belts.js';

const PER_ROW = 128, TX = 8, WS = 64;                                // parts per texture row, texels per part, samples per wire
const BELT_GLSL = Belts.BELT_GLSL || '';

// ---------------------------------------------------------------- GLSL
const VERT = /* glsl */`
in uint aPart; in vec4 aMat;      // normal and material share one buffer of four shorts, a format every graphics card reads as it is
uniform highp sampler2D tPart, tMat, tWire; uniform float uIdBase, uPass;       // uPass: 0 solid, 1 ghost, 2 highlight mask, 3 pick, 4 shadow
flat out float vId; flat out float vMat; out vec3 vWP; out vec3 vObj; out vec3 vObjN;
mat3 pR; vec3 pT; vec4 pS; float pId;
vec3 qRot( vec4 q, vec3 v ) { return v + 2.0 * cross( q.xyz, cross( q.xyz, v ) + q.w * v ); }
void partFetch() {
  int id = int( aPart & 16383u ); ivec2 c = ivec2( ( id % ${PER_ROW} ) * ${TX}, id / ${PER_ROW} ); pId = float( id );
  vec4 a = texelFetch( tPart, c, 0 ), b = texelFetch( tPart, c + ivec2( 1, 0 ), 0 ), d = texelFetch( tPart, c + ivec2( 2, 0 ), 0 );
  pR = transpose( mat3( a.xyz, b.xyz, d.xyz ) ); pT = vec3( a.w, b.w, d.w );
  pS = texelFetch( tPart, c + ivec2( 3, 0 ), 0 ); vId = pId + uIdBase; vMat = floor( aMat.w * 32767.0 + .5 );
}
void partMove( inout vec3 p, inout vec3 n ) {                      // pS: x = visible, 1 to 2, more for smaller parts, y = ghost, z = highlight, w = wire row or -1
  if ( pS.w > -.5 ) {
    float t = float( aPart >> 14 ) / 262143.0 * ${(WS - 1).toFixed(1)}; int i = min( int( t ), ${WS - 2} ), r = int( pS.w + .5 ) * 3; float f = t - float( i );
    #define WT( k ) mix( texelFetch( tWire, ivec2( i, r + k ), 0 ), texelFetch( tWire, ivec2( i + 1, r + k ), 0 ), f )
    vec3 c = WT( 0 ).xyz; vec4 q = normalize( WT( 2 ) );
    p = c + WT( 1 ).xyz + qRot( q, p - c ); n = qRot( q, n );
  }
}
/** Flush faces of two parts would flicker: the smaller part always wins, by at most .2 mm. */
void partPull() { float z = ( viewMatrix * vec4( vWP, 1.0 ) ).z + ( pS.x - 1.0 ) * .0002; gl_Position.z = ( projectionMatrix[ 2 ][ 2 ] * z + projectionMatrix[ 3 ][ 2 ] ) / ( projectionMatrix[ 2 ][ 3 ] * z + projectionMatrix[ 3 ][ 3 ] ) * gl_Position.w; }
bool partHidden() {
  if ( pS.x < .5 ) return true;
  if ( uPass < .5 ) return pS.y > .995; if ( uPass < 1.5 ) return pS.y < .005; if ( uPass < 2.5 ) return pS.z < .5; if ( uPass > 3.5 ) return pS.y > .5; return pS.y > .5;
}`;
const FRAG = /* glsl */`
flat in float vId; flat in float vMat; in vec3 vWP;
uniform highp sampler2D tMat, tPart; uniform float uSeed, uIdBase; vec4 vState, vTint, vGlow; ivec2 pAt;      // state, tint and glow are read here, not passed along: far less to carry for half a million small triangles
void partState() { int id = int( vId - uIdBase + .5 ); pAt = ivec2( ( id % ${PER_ROW} ) * ${TX}, id / ${PER_ROW} ); vState = texelFetch( tPart, pAt + ivec2( 3, 0 ), 0 ); }
void partColor() { vTint = texelFetch( tPart, pAt + ivec2( 4, 0 ), 0 ); vGlow = texelFetch( tPart, pAt + ivec2( 5, 0 ), 0 ); }
mat3 partTurn() { return transpose( mat3( texelFetch( tPart, pAt, 0 ).xyz, texelFetch( tPart, pAt + ivec2( 1, 0 ), 0 ).xyz, texelFetch( tPart, pAt + ivec2( 2, 0 ), 0 ).xyz ) ); }
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
void ghostDither() { if ( vState.y > .005 && fract( ign( gl_FragCoord.xy ) + uSeed ) < vState.y ) discard; }`;
// Section: a back face seen first after clipping means the cut runs through solid material there, so the pixel is shaded as a point on the cut plane.
// Depth stays that of the back face: it is what decides which surface is first.
const SECTION = /* glsl */`
#ifdef SECTION
uniform int uClipN; uniform vec4 uClip[ 3 ]; uniform mat4 uVP; uniform vec3 uEye; uniform vec3 uFwd; uniform float uOrtho;
bool isCap = false; vec3 capP, capN;
void sectionCut() {
  float best = 1e9; vec3 rd = uOrtho > .5 ? uFwd : normalize( vWP - uEye );
  for ( int i = 0; i < 3; i ++ ) {
    if ( i >= uClipN ) break; float h = dot( uClip[ i ].xyz, vWP ) + uClip[ i ].w; if ( h < 0.0 ) discard;
    float dn = dot( uClip[ i ].xyz, rd ); if ( dn > 1e-4 && h / dn < best ) { best = h / dn; capP = vWP - rd * best; capN = - uClip[ i ].xyz; }
  }
  isCap = ! gl_FrontFacing && best < 1e8 && ( uOrtho > .5 || dot( capP - uEye, rd ) > 0.0 );
}
#endif`;
const OCT = /* glsl */`vec2 octEnc( vec3 n ) { n /= abs( n.x ) + abs( n.y ) + abs( n.z ); vec2 e = n.z >= 0.0 ? n.xy : ( 1.0 - abs( n.yx ) ) * vec2( n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0 ); return e * .5 + .5; }`;
const BELT_MOVE = '\n#ifdef BELT\n beltMove( transformed, objectNormal );\n#endif\n';

// ---------------------------------------------------------------- materials
const U = () => ({ tPart: { value: null }, tMat: { value: null }, tWire: { value: null }, uIdBase: { value: 0 }, uPass: { value: 0 }, uSeed: { value: 0 }, uClipN: { value: 0 },
  uClip: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uVP: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() }, uOrtho: { value: 0 },
  uBA: { value: [] }, uBB: { value: [] }, uHatch: { value: 1 } });

function plainMaterial(u, pass, frag, extra = {}, belt = false) {
  const uu = { ...u, uPass: { value: pass } };
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: uu, defines: belt ? { BELT: 1 } : {},
    vertexShader: `${VERT}\n#ifdef BELT\n${BELT_GLSL}\n#endif\nout vec3 vNv;\nvoid main() {\n partFetch(); vec3 transformed = position, objectNormal = normal; ${BELT_MOVE} partMove( transformed, objectNormal );
      vWP = pR * transformed + pT; vNv = mat3( viewMatrix ) * ( pR * objectNormal ); vObj = position; vObjN = normal;
      gl_Position = projectionMatrix * viewMatrix * vec4( vWP, 1.0 ); ${pass === 4 ? '' : 'partPull();'} if ( partHidden() ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
    fragmentShader: `precision highp float;\nin vec3 vNv; layout( location = 0 ) out highp ${extra.out || 'vec4'} o;\n${FRAG}\n${SECTION}\n${OCT}\nvoid main() {\n ${extra.still ? '' : 'partState();'}\n#ifdef SECTION\n sectionCut();\n#endif\n${frag}\n}`,
    ...(extra.opts || {}) });
}
const G_FRAG = fade => /* glsl */`${fade ? ' ghostDither();' : ''}
 vec3 n = normalize( vNv ); if ( ! gl_FrontFacing ) n = - n; uint id = uint( vId + .5 );
#ifdef SECTION
 if ( isCap ) { n = normalize( mat3( viewMatrix ) * capN ); id |= 32768u; }
#endif
 o = uvec4( octEnc( n ) * 65535.0 + .5, id, uint( vMat + .5 ) );`;      // normal 2 x 16 bit, part (bit 15: a cut face), material

export function makeMaterials(u, belt = false) {
  const gb = plainMaterial(u, 0, G_FRAG(false), { out: 'uvec4', still: true, opts: { blending: THREE.NoBlending } }, belt), fade = plainMaterial(u, 0, G_FRAG(true), { out: 'uvec4', opts: { blending: THREE.NoBlending } }, belt);      // fade: while parts turn into glass. Without its discard the card can skip hidden pixels
  const ghost = plainMaterial(u, 1, G_FRAG(false), { out: 'uvec4', still: true, opts: { blending: THREE.NoBlending } }, belt);
  const mask = plainMaterial(u, 2, ' o = vec4( vState.z > 1.5 ? 1.0 : 0.0, vState.z < 1.5 ? 1.0 : 0.0, 0.0, 1.0 );', { opts: { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false } }, belt);
  const pick = plainMaterial(u, 3, `vec3 p = vWP;\n#ifdef SECTION\n if ( isCap ) p = capP;\n#endif\n o = uvec4( floatBitsToUint( p ), uint( vId + 1.5 ) );`, { out: 'uvec4', opts: { blending: THREE.NoBlending } }, belt);   // whole numbers: works without float render targets
  const shadow = plainMaterial(u, 4, ' o = vec4( 1.0 );', { still: true, opts: { blending: THREE.NoBlending } }, belt);
  return { gb, fade, ghost, mask, pick, shadow, glass: belt ? null : surface(u) };
}
/** Clear plastic, drawn over the shaded picture. */
function surface(u) {
  const m = new THREE.MeshPhysicalMaterial({ name: 'batch clear', side: THREE.DoubleSide, forceSinglePass: true, ior: 1.58, transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, SHARED, { uSurf: { value: detailTexture() }, uPass: { value: 0 } });
    s.vertexShader = s.vertexShader.replace('void main() {', `${VERT}\nvoid main() {\n partFetch(); vec3 bP = position, bN = normal; partMove( bP, bN );`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( pR * bN );')
      .replace('#include <begin_vertex>', 'vec3 transformed = pR * bP + pT; vWP = transformed; vObj = position; vObjN = normal;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n partPull(); if ( partHidden() ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );');
    s.fragmentShader = s.fragmentShader.replace('varying vec3 vViewPosition;', 'varying vec3 vViewPosition;\n' + FRAG)
      .replace('void main() {', `${SURF_FRAG_PARS.replace(' varying mat3 vO2V;', '')}\n${SECTION}
void main() {
 partState(); ghostDither(); partColor();
 int mi = int( vMat + .5 ); vec4 m0 = texelFetch( tMat, ivec2( 0, mi ), 0 ), m1 = texelFetch( tMat, ivec2( 1, mi ), 0 ), m3 = texelFetch( tMat, ivec2( 3, mi ), 0 ); sLayer = texelFetch( tMat, ivec2( 2, mi ), 0 );
 sCoat = vec4( m1.y, m1.z, 0.0, 0.0 ); sDetail = vec4( m3.x, m3.y, m3.z, 0.0 );
 #ifdef SECTION
 sectionCut(); isCap = false;
 #endif
 vec3 sN; vec4 sT = surfTap( sN );`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 diffuseColor = vec4( mix( m0.rgb, vTint.rgb, vTint.a ), m3.w );`)
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = m0.rgb * m3.z + vGlow.rgb;')
      .replace('#include <color_fragment>', `diffuseColor.rgb *= 1.0 + ( sT.z - .5 ) * 2.0 * sLayer.w;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( m1.x + ( sT.w - .5 ) * 2.0 * sDetail.x, .04, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = m0.a * ( 1.0 - vTint.a );')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( normal + faceDirection * ( mat3( viewMatrix ) * ( partTurn() * sN ) ) * 39.37 * sLayer.z );')
      .replace('#include <aomap_fragment>', SURF_AO).replace('#include <opaque_fragment>', GLASS_OUT + '\n gl_FragColor.rgb *= 1.0 - vGlow.a;');
  };
  m.customProgramCacheKey = () => `batchG${m.defines.SECTION ? 'X' : ''}`;
  return m;
}
/** Lights the solid parts of up to two batches from the 'gb' pass, once per pixel, with three's own physical lighting: the material goes on a screen-filling
 *  rectangle in the lit scene. What a triangle would hand over (place, normal, texture position, slopes) is worked out from depth, normal and part number.
 *  g: { tG, tD, uInv, uRes } uniforms, base: first part number of batch b. */
export function shadeMaterial(a, b, base, g) {
  const m = new THREE.MeshPhysicalMaterial({ name: 'shade', clearcoat: 1, defines: { STANDARD: '', PHYSICAL: '', SHADOW_PLANE: '' }, depthFunc: THREE.AlwaysDepth, blending: THREE.NoBlending }), own = { ...g, tPart: a.tPart, tMat: a.tMat, tPartB: b.tPart, tMatB: b.tMat, uClipN: a.uClipN, uClip: a.uClip, uEye: a.uEye, uFwd: a.uFwd, uOrtho: a.uOrtho, uHatch: a.uHatch };
  const still = (chunk, ...names) => names.reduce((t, n) => t.replace(`varying ${n}`, n), THREE.ShaderChunk[chunk]);
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, own, SHARED, { uSurf: { value: detailTexture() } }); s.vertexShader = 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
    s.fragmentShader = s.fragmentShader.replace('varying vec3 vViewPosition;', 'vec3 vViewPosition;').replace('#include <normal_pars_fragment>', still('normal_pars_fragment', 'vec3 vNormal')).replace('#include <shadowmap_pars_fragment>', still('shadowmap_pars_fragment', 'vec4 vDirectionalShadowCoord'))
      .replace('void main() {', `
uniform highp sampler2D tPart, tMat, tPartB, tMatB, tD; uniform highp usampler2D tG; uniform mat4 uInv; uniform vec4 uRes; uniform int uClipN; uniform vec4 uClip[ 3 ]; uniform vec3 uEye, uFwd; uniform float uOrtho, uHatch;
uniform highp sampler2DArray uSurf; uniform sampler2D uAO; uniform vec2 uAOTexel; uniform float uAOOn; uniform vec3 uAOFit;
#if NUM_DIR_LIGHT_SHADOWS > 0
uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
#endif
vec4 sLayer, sDetail, sCoat, vTint, vGlow; bool isB; ivec2 pAt;
vec4 part( int k ) { ivec2 q = pAt + ivec2( k, 0 ); return isB ? texelFetch( tPartB, q, 0 ) : texelFetch( tPart, q, 0 ); }
vec4 mate( int k, int i ) { return isB ? texelFetch( tMatB, ivec2( k, i ), 0 ) : texelFetch( tMat, ivec2( k, i ), 0 ); }
vec3 octDec( vec2 e ) { e = e * 2.0 - 1.0; vec3 n = vec3( e, 1.0 - abs( e.x ) - abs( e.y ) ); if ( n.z < 0.0 ) n.xy = ( 1.0 - abs( n.yx ) ) * vec2( n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0 ); return normalize( n ); }
vec3 viewPos( vec2 px, float d ) { vec4 p = uInv * vec4( vec3( px * uRes.zw, d ) * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
float eyeZ( float d ) { d = d * 2.0 - 1.0; return - ( uInv[ 2 ][ 2 ] * d + uInv[ 3 ][ 2 ] ) / ( uInv[ 2 ][ 3 ] * d + uInv[ 3 ][ 3 ] ); }
/** Where the next pixel over meets the same surface. */
vec3 nextOn( vec3 P, vec3 N, vec2 px ) { if ( uOrtho > .5 ) { vec3 d = viewPos( px, .5 ) - viewPos( gl_FragCoord.xy, .5 ); d.z = clamp( - dot( N.xy, d.xy ) / max( N.z, .05 ), -.02, .02 ); return P + d; } vec3 r = viewPos( px, .5 ); return r * clamp( dot( N, P ) / min( dot( N, r ), - .04 * length( r ) ), - P.z * .9 / - r.z, - P.z * 1.12 / - r.z ); }
/** In the light look occlusion comes at half size: take the neighbors at the same depth. */
float aoTap( float z ) {
  float r = texelFetch( uAO, ivec2( gl_FragCoord.xy ), 0 ).r; if ( uAOFit.x > 1.5 ) {
  vec2 q = ( gl_FragCoord.xy - uAOFit.yz - .5 ) / uAOFit.x, f = fract( q ); ivec2 b = ivec2( floor( q ) ), top = ivec2( uRes.xy / uAOFit.x ) - 1; float s = 0.0, w = 1e-4, far = 0.0;
  for ( int k = 0; k < 4; k ++ ) { ivec2 o = ivec2( k & 1, k >> 1 ), c = clamp( b + o, ivec2( 0 ), top ); float v = texelFetch( uAO, c, 0 ).r, d = eyeZ( texelFetch( tD, c * int( uAOFit.x ) + ivec2( uAOFit.yz ), 0 ).r ); float t = ( o.x == 1 ? f.x : 1.0 - f.x ) * ( o.y == 1 ? f.y : 1.0 - f.y ) * max( .002, 1.0 - abs( d - z ) / ( .006 * z + .002 ) ); s += v * t; w += t; far += v * .25; }
  r = ( s + far * 1e-4 ) / w; }
  return r;
}
vec4 surfTap( vec3 p, vec3 nO, vec3 px, vec3 py, out vec3 dN ) {
  vec3 w = pow( abs( nO ), vec3( 8.0 ) ); w /= w.x + w.y + w.z; p *= sLayer.y; px *= sLayer.y; py *= sLayer.y; vec4 s = vec4( 0.0 ), t; dN = vec3( 0.0 );
  if ( w.x > .03 ) { t = textureGrad( uSurf, vec3( p.yz, sLayer.x ), px.yz, py.yz ); s += t * w.x; dN.yz += ( t.xy * 2.0 - 1.0 ) * w.x; }
  if ( w.y > .03 ) { t = textureGrad( uSurf, vec3( p.xz, sLayer.x ), px.xz, py.xz ); s += t * w.y; dN.xz += ( t.xy * 2.0 - 1.0 ) * w.y; }
  if ( w.z > .03 ) { t = textureGrad( uSurf, vec3( p.xy, sLayer.x ), px.xy, py.xy ); s += t * w.z; dN.xy += ( t.xy * 2.0 - 1.0 ) * w.z; }
  return s;
}
void main() {
 ivec2 at = ivec2( gl_FragCoord.xy ); float dep = texelFetch( tD, at, 0 ).r; if ( dep >= 1.0 ) discard; uvec4 G = texelFetch( tG, at, 0 ); if ( G.z == 65535u ) discard; gl_FragDepth = dep;
 bool isCap = ( G.z & 32768u ) != 0u; int id = int( G.z & 32767u ), mi = int( G.w ); isB = id >= ${base}; int k0 = isB ? id - ${base} : id; pAt = ivec2( ( k0 % ${PER_ROW} ) * ${TX}, k0 / ${PER_ROW} );
 vec3 N0 = octDec( vec2( G.xy ) / 65535.0 ), P0 = viewPos( gl_FragCoord.xy, dep ), W0 = ( vec4( P0 - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz, capP = W0, capN = vec3( 0.0 ); vNormal = N0;
 if ( isCap ) { float best = 1e9; vec3 rd = uOrtho > .5 ? uFwd : normalize( W0 - uEye ); for ( int i = 0; i < 3; i ++ ) { if ( i >= uClipN ) break; float h = dot( uClip[ i ].xyz, W0 ) + uClip[ i ].w, dn = dot( uClip[ i ].xyz, rd ); if ( dn > 1e-4 && h / dn < best ) { best = h / dn; capP = W0 - rd * best; capN = - uClip[ i ].xyz; } } W0 = capP; }
 vViewPosition = - P0; vTint = part( 4 ); vGlow = part( 5 ); vec4 a = part( 0 ), b = part( 1 ), c = part( 2 ); float s2 = 1.0 / dot( a.xyz, a.xyz ); mat3 O2W = transpose( mat3( a.xyz, b.xyz, c.xyz ) ), V2O = transpose( O2W ) * transpose( mat3( viewMatrix ) ) * s2;
 vec4 m0 = mate( 0, mi ), m1 = mate( 1, mi ), m3 = mate( 3, mi ); sLayer = mate( 2, mi ); sCoat = vec4( m1.y, m1.z, 0.0, 0.0 ); sDetail = vec4( m3.xyz, 0.0 );
 vec3 oP = transpose( O2W ) * ( W0 - vec3( a.w, b.w, c.w ) ) * s2, sN; vec4 sT = surfTap( oP, normalize( V2O * N0 ), V2O * ( nextOn( P0, N0, gl_FragCoord.xy + vec2( 1.0, 0.0 ) ) - P0 ), V2O * ( nextOn( P0, N0, gl_FragCoord.xy + vec2( 0.0, 1.0 ) ) - P0 ), sN );
 #if NUM_DIR_LIGHT_SHADOWS > 0
 { vec3 wN = isCap ? capN : transpose( mat3( viewMatrix ) ) * N0;
 #pragma unroll_loop_start
 for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) { { vDirectionalShadowCoord[ i ] = vec4( ( directionalShadowMatrix[ i ] * vec4( W0 + wN * ( isCap ? .003 : directionalLightShadows[ i ].shadowNormalBias ), 1.0 ) ).xyz, float( UNROLLED_LOOP_INDEX ) ); mat3 L = transpose( mat3( directionalShadowMatrix[ i ] ) ); vec3 q = vec3( dot( L[ 0 ], wN ) / dot( L[ 0 ], L[ 0 ] ), dot( L[ 1 ], wN ) / dot( L[ 1 ], L[ 1 ] ), dot( L[ 2 ], wN ) / dot( L[ 2 ], L[ 2 ] ) ); shPlane[ i ] = clamp( - q.xy / ( abs( q.z ) > 1e-6 ? q.z : 1e-6 ), -1.5, 1.5 ); } }
 #pragma unroll_loop_end
 }
 #endif`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( mix( m0.rgb, vTint.rgb, vTint.a ), 1.0 );')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = m0.rgb * m3.z + vGlow.rgb;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= 1.0 + ( sT.z - .5 ) * 2.0 * sLayer.w;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( m1.x + ( sT.w - .5 ) * 2.0 * sDetail.x, .04, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = m0.a * ( 1.0 - vTint.a );')
      .replace('#include <normal_fragment_begin>', `vec3 normal = N0, nonPerturbedNormal = N0;
 if ( isCap ) {                                                       // cut face: tinted, with hatching that keeps its spacing on the screen
   sLayer.z = 0.0; metalnessFactor *= .35; roughnessFactor = .55; sCoat.x = 0.0;
   vec3 hu = normalize( abs( capN.y ) > .9 ? vec3( 1.0, 0.0, 0.0 ) : cross( capN, vec3( 0.0, 1.0, 0.0 ) ) ), hv = cross( capN, hu ); float hs = ( id & 1 ) == 0 ? 1.0 : -1.0;
   float hd = ( dot( capP, hu ) + hs * dot( capP, hv ) ) / .0254, hp = max( fwidth( hd ), 1e-5 ), h = hd / ( .16 * exp2( ceil( max( 0.0, log2( hp * 8.0 / .16 ) ) ) ) ), w = fwidth( h ), l = smoothstep( .5 - .16 - w, .5 - .16, abs( fract( h ) - .5 ) );
   float lum = dot( diffuseColor.rgb, vec3( .3, .6, .1 ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .95, .50, .16 ) * ( .30 + lum ), .30 );
   diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * .45, ( 1.0 - l ) * uHatch * saturate( 1.6 - w * 1.6 ) );
 }`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize( normal + mat3( viewMatrix ) * ( O2W * sN ) * 39.37 * sLayer.z );')
      .replace('#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace('vec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );', `vec3 dxy = vec3( 0.0 );
 for ( int k = 0; k < 2; k ++ ) { uvec4 q = texelFetch( tG, at + ( k == 0 ? ivec2( 1, 0 ) : ivec2( 0, 1 ) ), 0 ); if ( q.z == G.z ) { vec3 e = abs( octDec( vec2( q.xy ) / 65535.0 ) - N0 ); if ( e.x + e.y + e.z < .7 ) dxy = max( dxy, e ); } }`) + `
 material.clearcoat = sCoat.x; material.clearcoatRoughness = clamp( sCoat.y + geometryRoughness, .045, 1.0 );`)
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('clearcoatRadiance += getIBLRadiance', 'if ( sCoat.x > 0.0 ) clearcoatRadiance += getIBLRadiance'))
      .replace('#include <aomap_fragment>', SURF_AO.replace('uAOOn > .5 ? texture2D( uAO, gl_FragCoord.xy * uAOTexel ).r : 1.0', 'uAOOn > .5 ? aoTap( - P0.z ) : 1.0'))
      .replace('#include <opaque_fragment>', 'outgoingLight *= 1.0 - vGlow.a; gl_FragColor = vec4( outgoingLight, 1.0 );');
  };
  m.customProgramCacheKey = () => 'batch shade'; const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; q.receiveShadow = true; q.renderOrder = -1000; q.name = 'shade'; return q;
}
const EDGE_VERT = u => ({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: { ...u, uPass: { value: 0 }, uEdge: { value: .42 } },
  vertexShader: `${VERT}\nout float vA;\nvoid main() { partFetch(); vec3 transformed = position, objectNormal = vec3( 0.0, 0.0, 1.0 ); partMove( transformed, objectNormal ); vWP = pR * transformed + pT; vObj = position; vObjN = objectNormal;
    vec4 mv = viewMatrix * vec4( vWP, 1.0 ); mv.xyz *= .9994; gl_Position = projectionMatrix * mv; if ( projectionMatrix[ 2 ][ 3 ] > -.5 ) gl_Position.z -= .0004; if ( partHidden() ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
  fragmentShader: `precision highp float;\nlayout( location = 0 ) out highp vec4 o; uniform float uEdge;\n${FRAG}\n#ifdef SECTION\nuniform int uClipN; uniform vec4 uClip[ 3 ];\n#endif
    void main() {\n#ifdef SECTION\n for ( int i = 0; i < 3; i ++ ) { if ( i >= uClipN ) break; if ( dot( uClip[ i ].xyz, vWP ) + uClip[ i ].w < 0.0 ) discard; }\n#endif
    vec4 m0 = texelFetch( tMat, ivec2( 0, int( vMat + .5 ) ), 0 ); partState(); partColor(); float l = dot( mix( m0.rgb, vTint.rgb, vTint.a ), vec3( .3, .6, .1 ) ); o = l < .03 ? vec4( vec3( .30, .32, .36 ), uEdge * .42 ) : vec4( vec3( .004 ), uEdge ); o.a *= 1.0 - vState.y; }` });

// ---------------------------------------------------------------- geometry
/** One draw list under construction. steps() fills it piece by piece, so a long build can be spread over frames.
 *  Triangles are sorted: small ones, big ones (they throw shadows), then what is hidden while the robot is closed: big ones, small ones. So every pass is one
 *  piece of the list. ends = where each of the four starts, and the end. */
class Sink {
  constructor(belt = false) { this.items = []; this.nv = 0; this.ni = 0; this.belt = belt; this.ends = null; this.runs = [[], [], [], []]; }
  add(geo, part, mat, t) { this.items.push({ geo, part, mat, t }); this.nv += geo.attributes.position.count; this.ni += geo.index.count; }
  build() { this.keep = true; for (const _ of this.steps()); return this.geo; }      // keeps its index to cut draw lists from
  *steps() {
    const pos = new Float32Array(this.nv * 3), nm = new Int16Array(this.nv * 4), id = new Uint32Array(this.nv), idx = new Uint32Array(this.ni), bid = this.belt ? new Float32Array(this.nv) : null, n = [0, 0, 0, 0], k = [0, 0, 0, 0], slot = [1, 0, 2, 3]; let v = 0;
    const kindOf = it => this.belt ? null : it.geo.userData.kinds; for (const it of this.items) { const q = kindOf(it); if (q) for (let i = 0; i < q.length; i++) n[slot[q[i]]] += 3; else n[1] += it.geo.index.count; } for (let i = 1; i < 4; i++) k[i] = k[i - 1] + n[i - 1]; this.ends = [...k, k[3] + n[3]];
    for (const it of this.items) {
      const p = it.geo.attributes.position, na = it.geo.attributes.normal.array, c = p.count, a = it.geo.index.array; pos.set(p.array, v * 3);
      for (let i = 0; i < c; i++) { const o = (v + i) * 4; nm[o] = na[i * 3] * 32767; nm[o + 1] = na[i * 3 + 1] * 32767; nm[o + 2] = na[i * 3 + 2] * 32767; nm[o + 3] = it.mat; id[v + i] = it.t ? (it.part | (Math.round(it.t[i] * 262143) << 14)) >>> 0 : it.part; }
      if (bid) bid.set(it.geo.attributes.beltId.array, v); const q = kindOf(it), k0 = [...k]; if (q) for (let i = 0, j = 0; i < q.length; i++, j += 3) { const s = slot[q[i]]; let o = k[s]; idx[o++] = a[j] + v; idx[o++] = a[j + 1] + v; idx[o++] = a[j + 2] + v; k[s] = o; } else { let o = k[1]; for (let i = 0; i < a.length; i++) idx[o++] = a[i] + v; k[1] = o; }
      for (let c = 0; c < 4; c++) if (k[c] > k0[c]) this.runs[c].push([it.part, k0[c], k[c]]); v += c; yield;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', free(new THREE.BufferAttribute(pos, 3)));      // the graphics card has its own copy
    const ib = free(new THREE.InterleavedBuffer(nm, 4)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 4, 0, true)); g.setAttribute('aMat', new THREE.InterleavedBufferAttribute(ib, 4, 0, true));
    const pa = free(new THREE.BufferAttribute(id, 1)); pa.gpuType = THREE.IntType; g.setAttribute('aPart', pa);
    if (bid) g.setAttribute('beltId', free(new THREE.BufferAttribute(bid, 1))); g.setIndex(this.keep ? new THREE.BufferAttribute(idx, 1) : free(new THREE.BufferAttribute(idx, 1))); this.geo = endless(g);
  }
}
/** Let go of an array once the graphics card has its copy. */
function drop() { this.array = null; }
const free = a => a.onUpload(drop);
const endless = g => { g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e4, -1e4, -1e4), new THREE.Vector3(1e4, 1e4, 1e4)); return g; };

/** Sharp edges and open borders of a mesh as pairs of points (Float32Array). Sharp means the shading normals break there, so thinned round faces give no lines. */
export function creases(g) {
  if (g.userData.creases) return g.userData.creases;
  const p = g.attributes.position.array, n = g.attributes.normal.array, I = g.index.array, nv = p.length / 3, m1 = (1 << (33 - Math.clz32(nv))) - 1, m2 = (1 << (33 - Math.clz32(I.length))) - 1, q = new Int32Array(p.length), W = new Uint32Array(nv), t1 = new Int32Array(m1 + 1).fill(-1), t2 = new Int32Array(m2 + 1).fill(-1), used = new Uint8Array(m2 + 1), out = [];
  for (let i = 0; i < p.length; i++) q[i] = Math.round(p[i] * 2048);
  for (let i = 0; i < nv; i++) { const x = q[3 * i], y = q[3 * i + 1], z = q[3 * i + 2]; let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = (h ^ h >>> 15) & m1; for (;;) { const j = t1[h]; if (j < 0) { t1[h] = W[i] = i; break; } if (q[3 * j] === x && q[3 * j + 1] === y && q[3 * j + 2] === z) { W[i] = j; break; } h = h + 1 & m1; } }
  const dot = (a, b) => n[3 * a] * n[3 * b] + n[3 * a + 1] * n[3 * b + 1] + n[3 * a + 2] * n[3 * b + 2], next = e => e % 3 === 2 ? e - 2 : e + 1, line = e => { const a = 3 * I[e], b = 3 * I[next(e)]; out.push(p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2]); };
  for (let e = 0; e < I.length; e++) {
    const a = I[e], b = I[next(e)], A = W[a], B = W[b]; if (A === B) continue; const lo = Math.min(A, B), hi = Math.max(A, B); let h = Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663); h = (h ^ h >>> 15) & m2;
    for (;;) { const f = t2[h]; if (f < 0) { t2[h] = e; break; } const c = I[f], d = I[next(f)], C = W[c], D = W[d]; if (Math.min(C, D) === lo && Math.max(C, D) === hi) { if (!used[h]) { used[h] = 1; if (C === A ? dot(a, c) < .93 && dot(b, d) < .93 : dot(a, d) < .93 && dot(b, c) < .93) line(e); } break; } h = h + 1 & m2; }
  }
  for (let h = 0; h <= m2; h++) if (t2[h] >= 0 && !used[h]) line(t2[h]);
  return g.userData.creases = new Float32Array(out);
}

/** Smooth center line through a wire's points: WS evenly spaced samples (inches). */
function wireLine(pts) {
  const v = pts.map(p => new THREE.Vector3(...p)), out = new Float32Array(WS * 3), q = new THREE.Vector3();
  const c = v.length > 2 ? new THREE.CatmullRomCurve3(v, false, 'chordal') : new THREE.LineCurve3(v[0], v[1] || v[0]); c.arcLengthDivisions = 400;
  for (let i = 0; i < WS; i++) { c.getPointAt(i / (WS - 1), q); q.toArray(out, i * 3); }
  return out;
}
/** Arc length fraction 0..1 of the closest center line point, for every vertex. */
function wireParam(geo, line, m) {
  const p = geo.attributes.position, t = new Float32Array(p.count), v = new THREE.Vector3(); let hint = 0;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(m); let bd = 1e9, bt = 0;
    const scan = (a, b) => { for (let k = Math.max(0, a); k < Math.min(WS - 1, b); k++) {
      const x = line[k * 3], y = line[k * 3 + 1], z = line[k * 3 + 2], dx = line[k * 3 + 3] - x, dy = line[k * 3 + 4] - y, dz = line[k * 3 + 5] - z, L = dx * dx + dy * dy + dz * dz || 1e-9;
      const f = Math.min(1, Math.max(0, ((v.x - x) * dx + (v.y - y) * dy + (v.z - z) * dz) / L)), ex = v.x - x - dx * f, ey = v.y - y - dy * f, ez = v.z - z - dz * f, d = ex * ex + ey * ey + ez * ez;
      if (d < bd) { bd = d; bt = k + f; } } };
    scan(hint - 4, hint + 5); if (bd > .12) scan(0, WS); hint = Math.floor(bt); t[i] = bt / (WS - 1);
  }
  return t;
}

export class PartBatch {
  /** items: [{ node, wire }], node = the glTF part node (mesh or group of meshes and line segments). The index in items is the part index. */
  constructor(items, { idBase = 0, belts = null, spare = 0, shape = null } = {}) { this.shape = shape;      // shape(i): the geometries of part i again, once their arrays are gone
   
    this.n = items.length; this.idBase = idBase; const cap = this.n + spare, rows = Math.max(1, Math.ceil(cap / PER_ROW));
    this.data = new Float32Array(PER_ROW * TX * rows * 4); this.tex = new THREE.DataTexture(this.data, PER_ROW * TX, rows, THREE.RGBAFormat, THREE.FloatType);
    const mats = [], matKey = new Map(), solid = new Sink(), glass = new Sink(), belt = new Sink(true); this.partMat = []; this.tris = 0; this.wires = [];
    const matOf = m => { const k = `${m.name}|${m.color.getHexString()}`; if (!matKey.has(k)) { matKey.set(k, mats.length); mats.push(describe(m.name, m.color, m.metalness, m.roughness)); } return matKey.get(k); };
    const seenBy = [], beltSet = new Set(belts?.A && BELT_GLSL ? belts.meshes : []), I = new THREE.Matrix4(); this.edged = [];
    items.forEach((it, i) => {
      let w = null, wm = I; if (it.wire?.pts?.length > 1) { w = { part: i, row: this.wires.length, line: wireLine(it.wire.pts) }; it.node.updateMatrix(); wm = it.node.matrix; w.inv = wm.clone().invert(); this.wires.push(w); }
      const seen = [], first = []; it.node.traverse(o => { if (o.isMesh) seen.push(o); }); seenBy[i] = seen.map(o => o.geometry); if (!w && !it.noEdges) this.edged.push([i, seen, first]);
      for (const o of seen) {
        const g = o.geometry;
        const mi = matOf(o.userData.src || o.material), t = w ? wireParam(g, w.line, wm) : null; first.push(mi); this.tris += g.index.count / 3;
        (beltSet.has(o) ? belt : mats[mi].glass ? glass : solid).add(g, i, mi, t);
      }
      this.partMat[i] = first.map(q => mats[q]);
      this.state(i, 1, 0, 0); this.data[this.at(i, 3) + 3] = w ? w.row : -1;
    });
    const mt = new Float32Array(4 * 4 * Math.max(1, mats.length));
    mats.forEach((d, i) => mt.set([d.color.r, d.color.g, d.color.b, d.metal, d.glass ? .07 : d.rough, d.coat, d.coatRough, 0, d.layer, d.scale, d.n, d.a, d.r, d.fuzz, d.glow, d.glass || 1], i * 16));
    const matTex = new THREE.DataTexture(mt, 4, Math.max(1, mats.length), THREE.RGBAFormat, THREE.FloatType); matTex.needsUpdate = true;
    // wire bending: per wire a row of center points, a row of offsets, a row of turns
    const wr = Math.max(1, this.wires.length) * 3; this.wd = new Float32Array(WS * wr * 4); this.wtex = new THREE.DataTexture(this.wd, WS, wr, THREE.RGBAFormat, THREE.FloatType);
    for (const w of this.wires) { const v = new THREE.Vector3(); for (let i = 0; i < WS; i++) { v.fromArray(w.line, i * 3).applyMatrix4(w.inv); v.toArray(this.wd, (w.row * 3 * WS + i) * 4); this.wd[((w.row * 3 + 2) * WS + i) * 4 + 3] = 1; } }
    this.wtex.needsUpdate = true;

    const u = this.u = U(); u.tPart.value = this.tex; u.tMat.value = matTex; u.tWire.value = this.wtex; u.uIdBase.value = idBase; if (belts?.A) { u.uBA.value = belts.A; u.uBB.value = belts.B; }
    this.group = new THREE.Group(); this.meshes = [];
    const M = this.materials = makeMaterials(u), add = (sink, main, set, o = {}) => {
      if (!sink.nv) return null; const m = new THREE.Mesh(sink.build(), main); m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = !o.clear; m.customDepthMaterial = set.shadow; m.renderOrder = o.order || 0;
      m.userData = { main, set, sink, light: m.geometry, fine: null, cuts: {}, clear: !!o.clear }; this.group.add(m); this.meshes.push(m); return m;
    };
    add(solid, M.gb, M); if (belt.nv) { this.beltMaterials = makeMaterials(u, true); add(belt, this.beltMaterials.gb, this.beltMaterials); } add(glass, M.glass, M, { clear: true, order: 20 });
    const size = items.map((it, i) => { let d = 0; for (const g of seenBy[i]) { g.boundingBox || g.computeBoundingBox(); d = Math.max(d, g.boundingBox.min.distanceTo(g.boundingBox.max)); } return [d, i]; }).sort((a, b) => b[0] - a[0]); this.rank = new Float32Array(cap).fill(.999); size.forEach(([, i], k) => { this.rank[i] = k / size.length * .99; this.state(i, 1, 0, 0); });
    this.commit();
  }
  /** Add the finer version of the same shapes, drawn when the picture rests. swap: light geometry -> fine geometry. pause() is awaited now and then. */
  async setFine(swap, pause) {
    const next = []; for (const m of this.meshes) { if (m.userData.sink.belt) continue; const s = new Sink(); for (const it of m.userData.sink.items) s.add(swap.get(it.geo) || it.geo, it.part, it.mat, it.t); for (const _ of s.steps()) await pause(); s.items = null; next.push([m, s]); }      // the parts are not needed any more
    for (const [m, s] of next) m.userData.fine = s.geo; this.fineTris = this.meshes.reduce((a, m) => a + (m.userData.fine || m.userData.light).index.count / 3, 0);
  }
  dropFine() { for (const m of this.meshes) { m.userData.fine?.dispose(); m.userData.fine = null; m.geometry = m.userData.light; } this.fineTris = 0; }
  /** A shorter draw list for one pass: only the parts test(i) wants. null: everything again. The vertex shader hides the rest anyway, this saves the work. */
  cut(pass, test) {
    for (const m of this.meshes) {
      const { sink, light, cuts } = m.userData; if (!test) { if (cuts[pass]) cuts[pass].on = false; continue; } const src = light.index.array, runs = (pass === 'shadow' ? [...sink.runs[1], ...sink.runs[2]] : sink.runs.flat()).filter(r => test(r[0])), n = runs.reduce((a, r) => a + r[2] - r[1], 0); let c = cuts[pass];
      if (!c || c.max < n) { if (c) { for (const k in light.attributes) c.geo.deleteAttribute(k); c.geo.dispose(); } const geo = new THREE.BufferGeometry(), max = Math.max(Math.min(n * 2, src.length), 3);      /* only the list goes, the corners are shared */ for (const k in light.attributes) geo.setAttribute(k, light.attributes[k]); geo.setIndex(new THREE.BufferAttribute(new Uint32Array(max), 1)); c = cuts[pass] = { geo: endless(geo), max }; }
      const to = c.geo.index; let o = 0; for (const [, a, b] of runs) { to.array.set(src.subarray(a, b), o); o += b - a; } to.clearUpdateRanges(); to.addUpdateRange(0, Math.max(3, o)); to.needsUpdate = true; c.geo.setDrawRange(0, o); c.on = true;
    }
  }
  /** Dark lines along sharp edges, made the first time they are wanted. */
  setEdges(on) {
    this.showEdges = on; if (on && !this.lines) {
      const L = this.edged.flatMap(([i, ms, mat]) => ms.map((o, k) => [i, creases(o.geometry.index.array ? o.geometry : this.shape(i)[k]), mat[k]])), n = L.reduce((a, l) => a + l[1].length / 3, 0), pos = new Float32Array(n * 3), id = new Uint32Array(n), mt = new Int16Array(n * 4); let v = 0; for (const [i, a, m] of L) { pos.set(a, v * 3); id.fill(i, v, v + a.length / 3); for (let k = v; k < v + a.length / 3; k++) mt[4 * k + 3] = m; v += a.length / 3; }
      const g = endless(new THREE.BufferGeometry()), pa = free(new THREE.BufferAttribute(id, 1)); pa.gpuType = THREE.IntType; g.setAttribute('position', free(new THREE.BufferAttribute(pos, 3))); g.setAttribute('aPart', pa); g.setAttribute('aMat', free(new THREE.BufferAttribute(mt, 4, true))); const sec = !!this.materials.gb.defines.SECTION, em = new THREE.ShaderMaterial(EDGE_VERT(this.u)); if (sec) em.defines.SECTION = 1;
      this.lines = Object.assign(new THREE.LineSegments(g, em), { frustumCulled: false, matrixAutoUpdate: false, renderOrder: 10 }); this.group.add(this.lines);
    }
    if (this.lines) this.lines.visible = on;
  }
  at(i, texel) { return (Math.floor(i / PER_ROW) * PER_ROW * TX + (i % PER_ROW) * TX + texel) * 4; }
  matrix(i, m) { const e = m.elements, d = this.data, o = this.at(i, 0); d[o] = e[0]; d[o + 1] = e[4]; d[o + 2] = e[8]; d[o + 3] = e[12]; d[o + 4] = e[1]; d[o + 5] = e[5]; d[o + 6] = e[9]; d[o + 7] = e[13]; d[o + 8] = e[2]; d[o + 9] = e[6]; d[o + 10] = e[10]; d[o + 11] = e[14]; }
  state(i, vis, ghost, hl) { const o = this.at(i, 3), d = this.data; d[o] = vis ? 1 + (this.rank?.[i] || 0) : 0; d[o + 1] = ghost; d[o + 2] = hl; }
  tint(i, c, k = 1) { const o = this.at(i, 4), d = this.data; if (c) { d[o] = c.r; d[o + 1] = c.g; d[o + 2] = c.b; } d[o + 3] = c ? k : 0; }
  glow(i, c, k = 1, dim = 0) { const o = this.at(i, 5), d = this.data; d[o] = c ? c.r * k : 0; d[o + 1] = c ? c.g * k : 0; d[o + 2] = c ? c.b * k : 0; d[o + 3] = dim; }
  /** Bend wire w so its start moves by oa and its end by ob (inches, in the frame of the wire's node parent). pts: a new center line to start from instead of the modeled one. */
  bend(w, oa, ob, pts) {
    const L = w.line, N = pts ? wireLine(pts) : L, d = this.wd, base = w.row * 3 * WS, P = [], o = new THREE.Vector3(), t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), q = new THREE.Quaternion(), rot = new THREE.Matrix4().extractRotation(w.inv);
    const still = !pts && oa.lengthSq() + ob.lengthSq() < 1e-9;
    for (let i = 0; i < WS; i++) { const s = i / (WS - 1), k = s * s * (3 - 2 * s); P.push(new THREE.Vector3().fromArray(N, i * 3).addScaledVector(oa, 1 - k).addScaledVector(ob, k)); }
    for (let i = 0; i < WS; i++) {
      const a = Math.max(0, i - 1), b = Math.min(WS - 1, i + 1);
      t0.set(L[b * 3] - L[a * 3], L[b * 3 + 1] - L[a * 3 + 1], L[b * 3 + 2] - L[a * 3 + 2]).applyMatrix4(rot).normalize(); t1.subVectors(P[b], P[a]).applyMatrix4(rot).normalize(); still ? q.identity() : q.setFromUnitVectors(t0, t1);
      o.fromArray(L, i * 3); o.subVectors(P[i], o).applyMatrix4(rot); const j = (base + WS + i) * 4, k = (base + 2 * WS + i) * 4; d[j] = o.x; d[j + 1] = o.y; d[j + 2] = o.z; d[k] = q.x; d[k + 1] = q.y; d[k + 2] = q.z; d[k + 3] = q.w;
    }
    w.path = P; this.wtex.needsUpdate = true;
  }
  commit() { this.tex.needsUpdate = true; }
  setSection(on) { const all = [this.materials, this.beltMaterials].filter(Boolean).flatMap(o => Object.values(o)).filter(Boolean); if (this.lines) all.push(this.lines.material); for (const m of all) { const d = { ...m.defines }; if (!!d.SECTION === on) continue; if (on) d.SECTION = 1; else delete d.SECTION; m.defines = d; m.needsUpdate = true; } }
  /** Get ready for one pass: 'main' (clear plastic and edge lines) | 'gb' | 'ghost' | 'mask' | 'pick' | 'shadow'.
   *  o.fine: the detailed version where there is one (never for shadows, nobody can tell). o.closed: leave out what is hidden inside the closed robot. o.fading: parts are turning into glass. */
  use(pass, { fine = false, closed = false, fading = false } = {}) {
    for (const m of this.meshes) {
      const { set, main, clear, sink, light, cuts } = m.userData, E = sink.ends, cut = cuts[pass === 'main' ? 'gb' : pass], shadow = pass === 'shadow', a = E[+shadow], b = E[closed ? 2 : shadow ? 3 : 4];
      m.visible = pass === 'main' ? clear : pass === 'gb' || pass === 'shadow' ? !clear : true; m.material = pass === 'main' ? main : pass === 'gb' && fading ? set.fade : set[pass]; m.frustumCulled = pass === 'shadow';
      if (pass === 'mask' && cut?.on) m.geometry = cut.geo; else if (fine && !shadow && m.userData.fine) { m.geometry = m.userData.fine; m.geometry.setDrawRange(0, Infinity); } else if (cut?.on && !fading && !closed) m.geometry = cut.geo; else { m.geometry = light; light.setDrawRange(a, b - a); }
      if (m.visible && m.geometry.drawRange.count === 0) m.visible = false;
    }
    if (this.lines) this.lines.visible = pass === 'main' && !!this.showEdges;
  }
}
