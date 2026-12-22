// Frame pipeline. Every frame: solid parts as normal, part and depth per pixel; occlusion; one lighting pass that shades each pixel once (batch.js,
// shadeMaterial); clear plastic, floor and lines on top; then a blend with the frames before, carried along the motion, so edges, soft shadows and
// occlusion are smooth at one sample per pixel. A resting picture is made in exactly the same way, from the same model at the same size. It only goes on
// blending in place until the last grain is gone, then it stops. So nothing changes when the camera starts or stops.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SHARED } from '../shared/materials.js';
import { shadeMaterial } from './batch.js';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const fs = (fragmentShader, uniforms, extra = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ toneMapped: false, vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...extra }));
const OCT = /* glsl */`vec3 octDec( vec2 e ) { e = e * 2.0 - 1.0; vec3 n = vec3( e, 1.0 - abs( e.x ) - abs( e.y ) ); if ( n.z < 0.0 ) n.xy = ( 1.0 - abs( n.yx ) ) * vec2( n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0 ); return normalize( n ); }`;
const POS = /* glsl */`uniform mat4 uInv; uniform vec4 uRes; uniform highp sampler2D tD; uniform highp usampler2D tG;      // uRes: width, height, 1 / width, 1 / height of what is drawn
vec3 viewPos( vec2 px, float d ) { vec4 p = uInv * vec4( vec3( px * uRes.zw, d ) * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }`;

// Visibility-bitmask ambient occlusion: thin plates only shade what is really behind them.
const AO = /* glsl */`
precision highp int; uniform float uR, uScale, uFrame, uOrtho, uThick; uniform vec3 uFit; uniform int uSlices, uSteps;      // uFit: size of one pixel here in pixels of the depth picture, and which of them it stands on
${OCT}\n${POS}
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
uint sector( float a, float b, uint m ) { uint s = uint( clamp( a, 0.0, 1.0 ) * 32.0 ); uint n = uint( ceil( ( clamp( b, 0.0, 1.0 ) - clamp( a, 0.0, 1.0 ) ) * 32.0 ) ); if ( n == 0u || s > 31u ) return m; uint bits = n >= 32u ? 0xFFFFFFFFu : ( ( 1u << n ) - 1u ); return m | ( bits << s ); }
float ones( uint v ) { v = v - ( ( v >> 1 ) & 0x55555555u ); v = ( v & 0x33333333u ) + ( ( v >> 2 ) & 0x33333333u ); return float( ( ( ( v + ( v >> 4 ) ) & 0x0F0F0F0Fu ) * 0x01010101u ) >> 24 ); }
void main() {
  ivec2 at = ivec2( gl_FragCoord.xy ) * int( uFit.x ) + ivec2( uFit.yz ); vec2 px = vec2( at ) + .5; float d = texelFetch( tD, at, 0 ).r; if ( d >= 1.0 ) { gl_FragColor = vec4( 1.0 ); return; }
  uvec4 g = texelFetch( tG, at, 0 ); if ( g.z > 32767u && g.z < 65535u ) { gl_FragColor = vec4( 1.0 ); return; }                 // cut faces are flat and open
  vec3 P = viewPos( px, d ), N = octDec( vec2( g.xy ) / 65535.0 ), V = uOrtho > .5 ? vec3( 0.0, 0.0, 1.0 ) : normalize( - P );
  P += N * .0006; float rad = clamp( uR * uScale / ( uOrtho > .5 ? 1.0 : - P.z ), 6.0, .24 * uRes.y );
  float n1 = fract( ign( gl_FragCoord.xy ) + uFrame * .61803399 ), n2 = fract( ign( gl_FragCoord.yx + 37.0 ) + uFrame * .75487767 ), vis = 0.0;
  for ( int s = 0; s < uSlices; s ++ ) {
    float phi = ( float( s ) + n1 ) * 3.14159265 / float( uSlices ); vec2 om = vec2( cos( phi ), sin( phi ) );
    vec3 dir = vec3( om, 0.0 ), ortho = dir - dot( dir, V ) * V, axis = normalize( cross( ortho, V ) ), pn = N - axis * dot( N, axis ); float len = length( pn ) + 1e-5;
    float n = sign( dot( ortho, pn ) ) * acos( clamp( dot( pn, V ) / len, -1.0, 1.0 ) ); uint occ = 0u;
    for ( int k = 0; k < 2; k ++ ) { float sg = k == 0 ? 1.0 : -1.0;
      for ( int j = 0; j < uSteps; j ++ ) {
        float t = ( float( j ) + n2 + .02 ) / float( uSteps ); t = t * t * rad + 1.2 * uFit.x; vec2 q = px + sg * om * t; if ( q.x < 0.0 || q.y < 0.0 || q.x >= uRes.x || q.y >= uRes.y ) break;
        vec3 S = viewPos( q, texelFetch( tD, ivec2( q ), 0 ).r ), D = S - P; float L = length( D ); if ( L > uR * 1.6 ) continue;
        vec2 h = vec2( dot( D / L, V ), dot( normalize( D - V * uThick ), V ) ); h = acos( clamp( h, -1.0, 1.0 ) );
        h = ( sg * - h - n + 1.5707963 ) / 3.14159265; h = sg > 0.0 ? h.yx : h.xy; occ = sector( h.x, h.y, occ );
      } }
    vis += 1.0 - ones( occ ) / 32.0;
  }
  vis /= float( uSlices ); gl_FragColor = vec4( pow( clamp( vis, 0.0, 1.0 ), 1.25 ) );
}`;
const BLUR = /* glsl */`
uniform sampler2D tA; uniform vec3 uFit; ${OCT}\n${POS}
void main() { ivec2 c = ivec2( gl_FragCoord.xy ), at = c * int( uFit.x ) + ivec2( uFit.yz ), top = ivec2( uRes.xy / uFit.x ) - 1; float d = texelFetch( tD, at, 0 ).r; if ( d >= 1.0 ) { gl_FragColor = vec4( 1.0 ); return; }
  vec3 P = viewPos( vec2( at ) + .5, d ), N = octDec( vec2( texelFetch( tG, at, 0 ).xy ) / 65535.0 ); float s = 0.0, w = 0.0, tol = .004 - P.z * .004 * uFit.x;
  for ( int y = -2; y <= 2; y ++ ) for ( int x = -2; x <= 2; x ++ ) { ivec2 q = clamp( c + ivec2( x, y ), ivec2( 0 ), top ), u = q * int( uFit.x ) + ivec2( uFit.yz ); vec3 Q = viewPos( vec2( u ) + .5, texelFetch( tD, u, 0 ).r ); float k = max( 0.0, 1.0 - abs( dot( Q - P, N ) ) / tol ); s += texelFetch( tA, q, 0 ).r * k; w += k; }
  gl_FragColor = vec4( w > 0.0 ? s / w : texelFetch( tA, c, 0 ).r ); }`;
// Ghosted parts: only the nearest ghost surface, as thin glass with a bright rim and crease lines. A layer of its own, laid over the picture at the end.
const GHOST = /* glsl */`
uniform highp usampler2D tH; uniform highp sampler2D tHD; uniform float uGhost; uniform vec3 uTint; ${OCT}\n${POS}
void main() { ivec2 at = ivec2( gl_FragCoord.xy ); float d = texelFetch( tHD, at, 0 ).r; if ( d >= 1.0 || uGhost < .003 ) discard; if ( texelFetch( tD, at, 0 ).r < d - 1e-6 ) discard;
  uvec4 g = texelFetch( tH, at, 0 ); vec3 N = octDec( vec2( g.xy ) / 65535.0 ), P = viewPos( gl_FragCoord.xy, d ); float nv = abs( N.z ), e = 0.0, tol = .0025 - P.z * .0035;
  for ( int i = 0; i < 4; i ++ ) { ivec2 o = i == 0 ? ivec2( 1, 0 ) : i == 1 ? ivec2( -1, 0 ) : i == 2 ? ivec2( 0, 1 ) : ivec2( 0, -1 ), u = clamp( at + o, ivec2( 0 ), ivec2( uRes.xy ) - 1 ); uvec4 q = texelFetch( tH, u, 0 ); float dd = texelFetch( tHD, u, 0 ).r;
    float a = dd >= 1.0 ? 1.0 : 0.0; if ( a < .5 ) { vec3 Q = viewPos( gl_FragCoord.xy + vec2( o ), dd ); a = max( smoothstep( tol, tol * 2.5, P.z - Q.z > 0.0 ? 0.0 : abs( dot( Q - P, N ) ) ), .65 * smoothstep( .25, .6, 1.0 - dot( N, octDec( vec2( q.xy ) / 65535.0 ) ) ) ); } e = max( e, a ); }
  float k = .050 + .22 * pow( 1.0 - nv, 2.2 ) + .20 * e; gl_FragColor = vec4( uTint * ( .55 + .9 * e + .5 * ( 1.0 - nv ) ), 1.0 ) * k * uGhost; }`;
const SQUASH = 'vec4 squash( vec4 c ) { c.rgb = max( c.rgb, 0.0 ); c.rgb /= 1.0 + max( c.r, max( c.g, c.b ) ) * .5; return c; }';
// Find where this pixel was one frame ago (camera and part motion) and blend the new picture into that one. What was not visible then starts afresh with a softer
// filter and catches up quickly; the second output counts frames. uStill: nothing moved, so just average on. With GHOST the same for the layer of ghosted parts,
// which move differently from what is seen through them.
const FLOW = /* glsl */`
varying vec2 vUv; layout( location = 0 ) out highp vec4 o; uniform sampler2D tNew, tOld; uniform highp sampler2D tD, tPart, tPartOld; uniform highp usampler2D tG; uniform mat4 uInvVP, uCur, uOld; uniform vec4 uRes, uFull; uniform vec2 uJit; uniform float uK, uWide; uniform bool uTurn, uStill;
#ifdef GHOST
#define squash( c ) ( c )
#else
layout( location = 1 ) out highp float oN; uniform sampler2D tN; uniform highp sampler2D tD0; uniform highp usampler2D tG0; uniform vec4 uRes0, uZ0; uniform vec2 uJit0; ${SQUASH}
float eyeZ( float d ) { d = d * 2.0 - 1.0; return ( uZ0.x * d + uZ0.y ) / ( uZ0.z * d + uZ0.w ); }
/** Was this point of this part on the screen in the last frame, at pixel q or next to it? */
bool seen( vec3 r, uint id, bool open ) {
  ivec2 b = ivec2( floor( ( r.xy * .5 + .5 ) * uRes0.xy - uJit0 - .5 ) ), top = ivec2( uRes0.xy ) - 1; float z = eyeZ( r.z * .5 + .5 );
  for ( int i = 0; i < 4; i ++ ) { ivec2 s = clamp( b + ivec2( i & 1, i >> 1 ), ivec2( 0 ), top ); float d = texelFetch( tD0, s, 0 ).r; if ( open ? d >= 1.0 : d < 1.0 && ( texelFetch( tG0, s, 0 ).z & 32767u ) == id && abs( eyeZ( d ) - z ) < abs( z ) * .012 + .001 ) return true; }
  return false;
}
#endif
vec4 past( vec2 uv ) {                                                 // Catmull-Rom in five reads, so the picture does not go soft while it is carried along
  vec2 p = uv * uFull.xy, c = floor( p - .5 ) + .5, f = p - c, w0 = f * ( -.5 + f * ( 1.0 - .5 * f ) ), w1 = 1.0 + f * f * ( -2.5 + 1.5 * f ), w2 = f * ( .5 + f * ( 2.0 - 1.5 * f ) ), w3 = f * f * ( -.5 + .5 * f ), w = w1 + w2, a = ( c - 1.0 ) * uFull.zw, b = ( c + w2 / w ) * uFull.zw, d = ( c + 2.0 ) * uFull.zw;
  vec4 s = texture2D( tOld, b ) * w.x * w.y + texture2D( tOld, vec2( b.x, a.y ) ) * w.x * w0.y + texture2D( tOld, vec2( a.x, b.y ) ) * w0.x * w.y + texture2D( tOld, vec2( d.x, b.y ) ) * w3.x * w.y + texture2D( tOld, vec2( b.x, d.y ) ) * w.x * w3.y;
  return s / ( w.x * w.y + w.x * w0.y + w0.x * w.y + w3.x * w.y + w.x * w3.y );
}
void main() {
  vec2 at = vUv * uRes.xy; ivec2 q = ivec2( at ), top = ivec2( uRes.xy ) - 1, near = q; vec4 sum = vec4( 0.0 ), wide = sum, m1 = sum, m2 = sum, lo = vec4( 1e4 ), hi = - lo; float ws = 0.0, wd = 0.0, z = 1.0, k = uK;
  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { ivec2 s = clamp( q + ivec2( x, y ), ivec2( 0 ), top ); vec4 c = squash( texelFetch( tNew, s, 0 ) ); vec2 d = vec2( s ) + .5 + uJit - at; float l = dot( d, d ), w = exp( -2.6 * l ), v = exp( -1.3 * l ); sum += c * w; ws += w; wide += c * v; wd += v; m1 += c; m2 += c * c; lo = min( lo, c ); hi = max( hi, c ); if ( x == 0 || y == 0 ) { float e = texelFetch( tD, s, 0 ).r; if ( e < z ) { z = e; near = s; } } }
  sum /= ws; wide /= wd;
  #ifndef GHOST
  float n = floor( texelFetch( tN, ivec2( gl_FragCoord.xy ), 0 ).r * 255.0 + .5 ); oN = 1.0 / 255.0;
  #endif
  if ( uK >= 1.0 ) { o = wide; return; }
  if ( uStill ) {
    #ifndef GHOST
    k = max( k, 1.0 / ( n + 1.0 ) ); oN = min( n + 1.0, 250.0 ) / 255.0;
    #endif
    o = mix( texelFetch( tOld, q, 0 ), sum, k ); return;
  }
  vec4 h = uInvVP * vec4( vec3( ( vec2( near ) + .5 ) * uRes.zw, z ) * 2.0 - 1.0, 1.0 ); vec3 W = h.xyz / h.w, O = W; uint id = texelFetch( tG, near, 0 ).z & 32767u;
  if ( uTurn && z < 1.0 && id < 20000u ) { ivec2 c = ivec2( ( int( id ) % 128 ) * 8, int( id ) / 128 ), i = ivec2( 1, 0 ); vec4 a0 = texelFetch( tPart, c, 0 ), a1 = texelFetch( tPart, c + i, 0 ), a2 = texelFetch( tPart, c + i * 2, 0 ), b0 = texelFetch( tPartOld, c, 0 ), b1 = texelFetch( tPartOld, c + i, 0 ), b2 = texelFetch( tPartOld, c + i * 2, 0 );
    vec3 v = ( a0.xyz * ( W.x - a0.w ) + a1.xyz * ( W.y - a1.w ) + a2.xyz * ( W.z - a2.w ) ) / dot( a0.xyz, a0.xyz ); O = vec3( dot( b0.xyz, v ) + b0.w, dot( b1.xyz, v ) + b1.w, dot( b2.xyz, v ) + b2.w ); }
  vec4 p = uCur * vec4( W, 1.0 ), r = uOld * vec4( O, 1.0 ); vec2 uv = vUv - ( p.xy / p.w - r.xy / r.w ) * .5; if ( r.w <= 0.0 || uv != clamp( uv, vec2( 0.0 ), vec2( 1.0 ) ) ) { o = wide; return; }
  #ifndef GHOST
  bool old = seen( r.xyz / r.w, id, z >= 1.0 );
  n = floor( texelFetch( tN, ivec2( uv * uFull.xy ), 0 ).r * 255.0 + .5 ); if ( ! old ) { n = 1.0; sum = wide; } k = max( k, 1.0 / ( n + 1.0 ) ); oN = min( n + 1.0, 30.0 ) / 255.0;
  #endif
  #ifndef GHOST                                                          // the faster this spot moves, the tighter the limits: nobody sees grain in motion, but everybody sees a trail
  float fast = length( ( p.xy / p.w - r.xy / r.w ) * uRes.xy ) * .5; m1 /= 9.0; vec4 sd = sqrt( max( m2 / 9.0 - m1 * m1, 0.0 ) ) * mix( uWide, .6, smoothstep( .05, 2.0, fast ) ) + ( old && near == q && uWide > 2.0 ? 1.0 - smoothstep( .0, .15, fast ) : 0.0 ); lo = m1 - sd; hi = m1 + sd;
  #endif
  o = mix( clamp( past( uv ), lo, hi ), sum, k );
}`;
const GLOWCUT = /* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 uD; uniform float uCut; vec3 ex( vec4 c ) { return c.rgb / max( 1e-3, 1.0 - max( c.r, max( c.g, c.b ) ) * .5 ); }
void main() { vec3 s = vec3( 0.0 ); float w = 0.0; for ( int i = -5; i <= 5; i ++ ) { float k = exp( - float( i * i ) / 9.0 ); vec4 c = texture2D( t, vUv + uD * float( i ) ); vec3 v = uCut > 0.0 ? min( max( ex( c ) - uCut, 0.0 ), 6.0 ) : c.rgb; s += v * k; w += k; } gl_FragColor = vec4( s / w, 1.0 ); }`;
const OUT = /* glsl */`
varying vec2 vUv; uniform sampler2D tC, tB, tM, tH; uniform bool uGh; uniform vec2 uTexel; uniform float uMask, uBloom, uSeed, uVig; uniform vec3 uBg0, uBg1, uSel, uHov;
#include <common>
#include <tonemapping_pars_fragment>
vec3 toS( vec3 c ) { return mix( pow( max( c, 0.0 ), vec3( .41666 ) ) * 1.055 - .055, c * 12.92, vec3( lessThanEqual( c, vec3( .0031308 ) ) ) ); }
void main() {
  vec4 c = texture2D( tC, vUv ); c.rgb /= max( 1e-3, 1.0 - max( c.r, max( c.g, c.b ) ) * .5 ); if ( uGh ) { vec4 g = texture2D( tH, vUv ); c = g + c * ( 1.0 - g.a ); } c.rgb += texture2D( tB, vUv ).rgb * uBloom;
  float a = clamp( c.a, 0.0, 1.0 ); vec2 q = vUv - vec2( .5, .56 ); vec3 bg = mix( uBg0, uBg1, smoothstep( .0, .78, length( q * vec2( 1.15, 1.0 ) ) ) );
  vec3 o = toS( CustomToneMapping( c.rgb / max( a, 1e-3 ) ) ) * a + bg * ( 1.0 - a );
  o *= 1.0 - uVig * smoothstep( .45, 1.05, length( vUv - .5 ) * 1.35 );
  if ( uMask > .5 ) {
    vec2 m = texture2D( tM, vUv ).rg, x = m; float hi = 0.0, ho = 0.0;
    for ( int i = 0; i < 12; i ++ ) { float t = float( i ) * .5235988; vec2 d = vec2( cos( t ), sin( t ) ) * uTexel; vec2 s = texture2D( tM, vUv + d * 1.9 ).rg; x = max( x, s ); vec2 g = texture2D( tM, vUv + d * 5.0 ).rg; hi += g.r; ho += g.g; }
    float es = clamp( x.r - m.r, 0.0, 1.0 ), eh = clamp( x.g - m.g, 0.0, 1.0 ) * ( 1.0 - m.r );
    o = mix( o, uSel, m.r * .07 ); o += uSel * .16 * hi / 12.0 * ( 1.0 - m.r ); o = mix( o, uHov, eh * .8 ); o = mix( o, uSel, es );
  }
  float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uSeed, vec2( .06711056, .00583715 ) ) ) ); gl_FragColor = vec4( o + ( n - .5 ) / 255.0, 1.0 );
}`;
// Soft shadows from one shadow map per light: look for what is in the way of the area light, then blur by how far away it is. The same with a moving and a
// resting camera. Replaces three's getShadow in every material of this page. shadow.radius = size of the light in radians + 1, 2, 3 ... for other noise.
THREE.ShaderChunk.shadowmap_pars_fragment += /* glsl */`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
#ifdef SHADOW_PLANE
vec2 shPlane[ NUM_DIR_LIGHT_SHADOWS ];                                  // how depth changes along the lit surface
#endif
float softShadow( sampler2D map, vec2 size, float k, float bias, float rad, vec4 c ) {
  if ( c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
  float soft = fract( rad ) * 2.75, reach = soft * .11, z = c.z + bias, sum = 0.0, n = 0.0, least = 1.3 / size.x; vec2 g;
  #ifdef SHADOW_PLANE
  g = shPlane[ int( c.w ) ];
  #else
  vec3 dx = dFdx( c.xyz ), dy = dFdy( c.xyz ); float det = dx.x * dy.y - dx.y * dy.x; g = abs( det ) > 1e-16 ? clamp( vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det, -1.5, 1.5 ) : vec2( 0.0 );
  #endif
  vec2 p = gl_FragCoord.xy + 5.588238 * floor( rad ); float a = 6.2831853 * fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); vec2 d = vec2( cos( a ), sin( a ) ), o; const mat2 turn = mat2( -.7373688, .6754903, -.6754903, -.7373688 );
  for ( int i = 0; i < FIND; i ++ ) { float r = ( float( i ) + .5 ) / float( FIND ); o = d * r * reach; d = turn * d; float far = z + dot( g, o ) - textureLod( map, c.xy + o, 0.0 ).r; if ( far > 0.0 && far * soft > r * reach - least ) { sum += far; n += 1.0; } }
  float w = max( n > 0.0 ? sum / n * soft : 0.0, least ), lit = 0.0;
  for ( int i = 0; i < TAPS; i ++ ) { o = d * sqrt( ( float( i ) + .5 ) / float( TAPS ) ) * w; d = turn * d; lit += step( z + dot( g, o ), textureLod( map, c.xy + o, 0.0 ).r ); }
  return mix( 1.0, lit / float( TAPS ), k );
}
#define getShadow softShadow
#endif
`.replace(/FIND/g, 8).replace(/TAPS/g, 8);
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };


const rt = (type, o = {}) => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false, generateMipmaps: false, ...o });
const grow = () => { const t = rt(THREE.HalfFloatType, { count: 2 }), n = t.textures[1]; n.type = THREE.UnsignedByteType; n.format = THREE.RedFormat; n.minFilter = n.magFilter = THREE.NearestFilter; return t; };      // color, and how many frames are in it

export class Studio {
  constructor(renderer, scene, look, { samples = 64 } = {}) {
    Object.assign(this, { r: renderer, scene, look, scale: 1, max: samples, n: 0, k: 0, seed: 0, best: true, fine: false, batches: [], ghost: 0, aoRadius: .11, bg: ['#17191d', '#090a0b'], opts: {} });
    renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.BasicShadowMap; renderer.info.autoReset = false;
    const D = () => { const t = new THREE.DepthTexture(4, 4, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; return t; };
    const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, whole = { type: THREE.UnsignedShortType, format: THREE.RGBAIntegerFormat, internalFormat: 'RGBA16UI', ...near };
    this.gs = [0, 1].map(() => rt(THREE.UnsignedShortType, { ...whole, depthBuffer: true, depthTexture: D() })); this.g = this.gs[0]; this.h = rt(THREE.UnsignedShortType, { ...whole, depthBuffer: true, depthTexture: D() });
    this.a0 = rt(THREE.UnsignedByteType, { ...near, format: THREE.RedFormat }); this.a1 = rt(THREE.UnsignedByteType, { format: THREE.RedFormat }); this.hdr = rt(THREE.HalfFloatType, { depthBuffer: true });
    this.pair = [grow(), grow()]; this.shown = this.pair[0];       // what is on the screen, and the other one, where the next picture grows. The same for the ghost layer
    this.film = rt(THREE.HalfFloatType); this.films = [rt(THREE.HalfFloatType), rt(THREE.HalfFloatType)];
    this.m = rt(THREE.UnsignedByteType, { samples: 4, format: THREE.RGFormat }); this.b = [rt(THREE.HalfFloatType), rt(THREE.HalfFloatType)]; this.dot = rt(THREE.UnsignedByteType); this.pick = new THREE.WebGLRenderTarget(9, 9, { type: THREE.UnsignedIntType, format: THREE.RGBAIntegerFormat, internalFormat: 'RGBA32UI', ...near });
    const v2 = () => ({ value: new THREE.Vector2() }), v4 = () => ({ value: new THREE.Vector4() }), m4 = () => ({ value: new THREE.Matrix4() }), res = this.res = v4(), fit = this.fit = { value: new THREE.Vector3() }, G = this.G = { tG: { value: this.g.texture }, tD: { value: this.g.depthTexture }, uInv: m4(), uRes: res };
    this.qAO = fs(AO, { ...G, uFit: fit, uR: { value: .11 }, uScale: { value: 1 }, uFrame: { value: 0 }, uOrtho: { value: 0 }, uThick: { value: .03 }, uSlices: { value: 3 }, uSteps: { value: 7 } });
    this.qBlur = fs(BLUR, { ...G, uFit: fit, tA: { value: this.a0.texture } });
    this.qCopy = fs('varying vec2 vUv; uniform sampler2D t; layout( location = 0 ) out highp vec4 o; layout( location = 1 ) out highp float oN; void main() { o = texture2D( t, vUv ); oN = 10.0 / 255.0; }', { t: { value: null } }, { glslVersion: THREE.GLSL3 }); this.qCut = fs(GLOWCUT, { t: { value: null }, uD: v2(), uCut: { value: 0 } });
    const flow = { tNew: { value: this.hdr.texture }, tOld: { value: null }, tG: G.tG, tD: G.tD, tPart: { value: null }, tPartOld: { value: null }, uInvVP: m4(), uCur: m4(), uOld: m4(), uRes: res, uFull: v4(), uJit: v2(), uK: { value: .1 }, uWide: { value: 1.3 }, uTurn: { value: false }, uStill: { value: false } };
    this.qFlow = fs(FLOW, { ...flow, tN: { value: null }, tG0: { value: null }, tD0: { value: null }, uRes0: v4(), uZ0: v4(), uJit0: v2() }, { glslVersion: THREE.GLSL3 });
    this.qFilm = fs(FLOW, { ...flow, tNew: { value: this.film.texture }, tOld: { value: null }, tG: { value: this.h.texture }, tD: { value: this.h.depthTexture }, }, { glslVersion: THREE.GLSL3, defines: { GHOST: 1 } });
    const col = c => ({ value: new THREE.Color(c).convertLinearToSRGB() });          // composite works in display space
    this.qOut = fs(OUT, { tC: { value: null }, tB: { value: this.b[0].texture }, tM: { value: this.m.texture }, tH: { value: null }, uGh: { value: false }, uTexel: v2(), uMask: { value: 0 }, uBloom: { value: .035 }, uSeed: { value: 0 }, uVig: { value: .35 }, uBg0: col(this.bg[0]), uBg1: col(this.bg[1]), uSel: col('#ffb224'), uHov: col('#e8edf4'), toneMappingExposure: { value: 1 } });
    this.ghostU = { ...G, tH: { value: this.h.texture }, tHD: { value: this.h.depthTexture }, uGhost: { value: 0 }, uTint: { value: new THREE.Color(.34, .40, .48) } };
    this.qGhost = fs(GHOST, this.ghostU);
    this.gFloor = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'out vec3 vN; void main() { vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `in vec3 vN; layout( location = 0 ) out highp uvec4 o; vec2 octEnc( vec3 n ) { n /= abs( n.x ) + abs( n.y ) + abs( n.z ); return n.xy * .5 + .5; } void main() { o = uvec4( octEnc( normalize( vN ) ) * 65535.0 + .5, 65535u, 0u ); }`, blending: THREE.NoBlending }));
    SHARED.uAO.value = this.a1.texture; SHARED.uAOOn.value = 1;
    this.fix = new THREE.Scene();                                     // batches only, no lights: depth, part, mask and pick passes
    this.sun = new THREE.Scene(); this.away = new THREE.PerspectiveCamera(10, 1, .1, 1); this.away.position.z = 1e6; this.away.rotation.y = Math.PI; this.away.updateMatrixWorld();      // shadows only: seen from far away, so nothing but the shadow maps is drawn
  }
  /** a: the robot, b: the field. Both are lit by one material. */
  add(a, b) {
    this.batches = [a, b]; for (const q of this.batches) this.scene.add(q.group); this.shade = shadeMaterial(a.u, b.u, b.idBase, { ...this.G, uAOFit: this.fit }); this.scene.add(this.shade); const { key, rim } = this.look; this.sun.children = [key, key.target, rim, rim.target, a.group, b.group];
    this.partOld = new THREE.DataTexture(a.data.slice(), a.tex.image.width, a.tex.image.height, THREE.RGBAFormat, THREE.FloatType); this.partOld.needsUpdate = true; const u = this.qFlow.material.uniforms; u.tPart.value = a.tex; u.tPartOld.value = this.partOld;
  }
  /** keep: carry the picture over, so a change of size fades in. */
  setSize(w, h, pr, keep = false) {
    this.r.setPixelRatio(pr); this.r.setSize(w, h, false); const [W, H] = [w, h].map(v => Math.max(2, Math.floor(v * pr))); if (W === this.W && H === this.H) return; const was = this.pair, old = keep && this.W && Math.abs(W / H / (this.W / this.H) - 1) < .01 && !this.fresh ? this.shown : null; this.W = W; this.H = H; if (old) this.pair = [grow(), grow()];
    for (const t of [...this.gs, this.a0, this.a1, this.hdr, ...this.pair]) t.setSize(W, H); for (const t of this.gs) this.r.initRenderTarget(t);      /* both are read before both have been drawn */
    for (const t of [this.h, this.m, this.film, ...this.films]) t.setSize(4, 4);      /* glass and outlines get theirs when needed */ for (const t of this.b) t.setSize(Math.max(1, W >> 2), Math.max(1, H >> 2)); this.qOut.material.uniforms.uTexel.value.set(1 / W, 1 / H); this.qFlow.material.uniforms.uFull.value.set(W, H, 1 / W, 1 / H); this.n = 0; this.fresh = !old; if (old) { const u = this.qCopy.material.uniforms; u.t.value = old.texture; this.r.setRenderTarget(this.shown = this.pair[0]); this.qCopy.render(this.r); this.r.setRenderTarget(null); for (const t of was) t.dispose(); }
  }
  /** Something in the picture changed: start averaging again. */
  reset() { this.n = 0; }
  get resting() { return this.n >= this.max; }
  _to(t, w, h) { t.viewport.set(0, 0, w, h); t.scissor.set(0, 0, w, h); t.scissorTest = true; this.r.setRenderTarget(t); }
  _pass(name, target, cam, clear, alpha, w = target.width, h = target.height) {                            // draw all batches with one replacement material set
    const { r, fix } = this; this._to(target, w, h); r.setClearColor(clear, alpha); r.clear();
    const floor = name === 'gb' && this.look.floor?.visible && this.look.floor.userData.fade.value.z > .5; if (floor) { this.gFloor.position.copy(this.look.floor.position); this.gFloor.scale.setScalar(this.look.preset.floor?.radius || 3); }
    const on = this.batches.filter(b => b.group.visible); for (const b of on) b.use(name, this.opts); fix.children = [...on.map(b => b.group), ...(floor ? [this.gFloor] : [])]; r.render(fix, cam); for (const b of on) b.use('main', this.opts);
  }
  /** one: only one of the two lights, in turn, which is enough while parts move. */
  _shadows(one = false) { const { r, look } = this, on = this.batches.filter(b => b.group.visible); for (const b of on) b.use('shadow', this.opts); r.setRenderTarget(this.dot); r.shadowMap.needsUpdate = true; for (const l of [look.key, look.rim]) { l.shadow.autoUpdate = false; l.shadow.needsUpdate = !one || (l === look.key) === (this.k % 2 === 0); } r.render(this.sun, this.away); for (const b of on) b.use('main', this.opts); }
  /** Compile all shaders side by side before the first frame, so the page stays alive meanwhile. */
  async compile(cam) {
    const { r, fix, scene, batches } = this, jobs = [], was = r.getRenderTarget(); for (const b of batches) b.use('main'); r.setRenderTarget(this.hdr); jobs.push(r.compileAsync(scene, cam)); r.setRenderTarget(this.g); fix.children = [this.gFloor, ...batches.map(b => b.group)];
    for (const p of ['gb', 'shadow', 'pick', 'mask', 'ghost']) { for (const b of batches) b.use(p); jobs.push(r.compileAsync(fix, cam)); } for (const b of batches) b.use('gb', { fading: true }); jobs.push(r.compileAsync(fix, cam)); for (const b of batches) b.use('main');
    for (const q of [this.qAO, this.qBlur, this.qFlow, this.qFilm, this.qGhost, this.qCut]) jobs.push(r.compileAsync(q._mesh, cam)); r.setRenderTarget(null); jobs.push(r.compileAsync(this.qOut._mesh, cam)); r.setRenderTarget(was); await Promise.all(jobs);
  }
  /** One frame. moving: something changed since the last one. Otherwise the picture on the screen is only refined. closed: the robot is whole, so in the light look hidden triangles can stay out.
   *  fading: parts turn into glass. turned: parts moved since the last frame. Returns true while there is more to refine.
   *  best: occlusion for every pixel. fine: draw the detailed model. scale: size while moving; both only change while the picture rests or from frame to frame in small steps. */
  frame(cam, { moving = false, shadows = false, mask = false, closed = false, fading = false, turned = shadows } = {}) {
    const { r, look, W, H, best } = this; r.info.reset(); if (moving || shadows) this.n = 0; if (!moving && this.n >= this.max) { this.present(cam, mask); return false; } this.opts = { fine: this.fine, closed: closed && !best, fading };
    const s = moving ? this.scale : 1, w = Math.max(2, Math.round(W * s)), h = Math.max(2, Math.round(H * s)), half = best || fading ? 1 : 2, w2 = Math.floor(w / half), h2 = Math.floor(h / half), seed = this.seed = (this.seed + 1) % 64, k = this.k = this.k % (!moving ? 64 : s < .8 ? 16 : 8) + 1, jx = halton(k, 2) - .5, jy = halton(k, 3) - .5;
    const flow = this.qFlow.material.uniforms, first = this.fresh; if (cam.view?.enabled) cam.clearViewOffset(); cam.updateMatrixWorld(); flow.uCur.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const still = !moving && flow.uCur.value.equals(flow.uOld.value);
    cam.setViewOffset(w, h, jx, jy, w, h); this.res.value.set(w, h, 1 / w, 1 / h); this.fit.value.set(half, half > 1 ? seed & 1 : 0, half > 1 ? seed >> 1 & 1 : 0); SHARED.uAOTexel.value.set(1 / (half * W), 1 / (half * H));
    // While only the camera moves, lights and shadow maps stay as they are. While parts move, one of the two maps is new in every frame.
    for (const [l, d] of [[look.key, look.preset.key], [look.rim, look.preset.rim]]) l.shadow.radius = d.soft + seed; if (shadows || first || (!moving && !this._even)) { const one = moving && !first; look.aim(); this._shadows(one); this._even = !one; }
    const ortho = !!cam.isOrthographicCamera; this.G.uInv.value.copy(cam.projectionMatrixInverse);
    for (const b of this.batches) { const u = b.u; u.uSeed.value = seed * .61803399 % 1; u.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); u.uEye.value.setFromMatrixPosition(cam.matrixWorld); u.uFwd.value.set(0, 0, -1).transformDirection(cam.matrixWorld); u.uOrtho.value = +ortho; }
    flow.tG0.value = this.g.texture; flow.tD0.value = this.g.depthTexture; this.g = this.gs[+(this.g === this.gs[0])]; this.G.tG.value = this.g.texture; this.G.tD.value = this.g.depthTexture; this._pass('gb', this.g, cam, 0, 1, w, h);
    const ao = this.qAO.material.uniforms; ao.uR.value = this.aoRadius; ao.uScale.value = cam.projectionMatrix.elements[5] * h / 2; ao.uFrame.value = seed; ao.uOrtho.value = +ortho; ao.uSlices.value = best ? 2 : 1; ao.uSteps.value = 6;
    this._to(this.a0, w2, h2); this.qAO.render(r); this._to(this.a1, w2, h2); this.qBlur.render(r);
    const bg = this.scene.background; this.scene.background = null; this._to(this.hdr, w, h); r.setClearColor(0, 0); r.clear(); r.render(this.scene, cam); this.scene.background = bg; this.stats = { calls: r.info.render.calls, triangles: r.info.render.triangles, size: [w, h] };
    const to = this._other(), n = this.n; flow.tOld.value = this.shown.texture; flow.tN.value = this.shown.textures[1]; flow.uInvVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); flow.uJit.value.set(jx, -jy); flow.uK.value = first ? 1 : still ? Math.min(.12, 2 / (n + 10)) : .1; flow.uTurn.value = turned; flow.uWide.value = turned ? 1.3 : 3; flow.uStill.value = still;
    r.setRenderTarget(to); this.qFlow.render(r); this.shown = to; this.fresh = false; this.n = moving ? 0 : n + 1; if (first || (moving ? best || k % 3 === 0 : n % 4 === 3)) this._bloom();
    const gh = this.gh = this.ghost > .003; if (gh) {                 // ghosted parts
      const on = this.h.width === W && this.h.height === H, [a, b] = this.films, u = this.qFilm.material.uniforms; if (!on) for (const t of [this.h, this.film, a, b]) t.setSize(W, H); this._pass('ghost', this.h, cam, 0, 0, w, h); this.ghostU.uGhost.value = this.ghost; this._to(this.film, w, h); r.setClearColor(0, 0); r.clear(); this.qGhost.render(r);
      const k = flow.uK.value; if (!on || !this.had) flow.uK.value = 1; u.tOld.value = a.texture; r.setRenderTarget(b); this.qFilm.render(r); flow.uK.value = k; this.films = [b, a];
    } this.had = gh;
    flow.uRes0.value.copy(this.res.value); flow.uJit0.value.copy(flow.uJit.value); { const e = cam.projectionMatrixInverse.elements; flow.uZ0.value.set(e[10], e[14], e[11], e[15]); }
    if (turned) { this.partOld.image.data.set(this.batches[0].data); this.partOld.needsUpdate = true; } flow.uOld.value.copy(flow.uCur.value); this.present(cam, mask); return this.n < this.max;
  }
  _other() { return this.pair[+(this.shown === this.pair[0])]; }
  _bloom() { const { r } = this, u = this.qCut.material.uniforms, w = this.W >> 2, h = this.H >> 2; u.t.value = this.shown.texture; u.uCut.value = 1.6; u.uD.value.set(1.2 / w, 0); r.setRenderTarget(this.b[1]); this.qCut.render(r); u.t.value = this.b[1].texture; u.uCut.value = 0; u.uD.value.set(0, 1.2 / h); r.setRenderTarget(this.b[0]); this.qCut.render(r); }
  /** Tone map the current average to the screen, with selection outlines. Cheap: hovering does not restart the averaging. */
  present(cam, mask) {
    const { r } = this, u = this.qOut.material.uniforms; if (mask) { if (cam.view?.enabled) cam.clearViewOffset(); this.m.setSize(this.W, this.H); this._pass('mask', this.m, cam, 0, 0); }
    u.uMask.value = +!!mask; u.uGh.value = this.gh; u.tH.value = this.films[0].texture; u.tC.value = this.shown.texture; u.toneMappingExposure.value = this.look.preset.exposure * (this.exposure || 1); u.uSeed.value = this.n; r.setRenderTarget(null); this.qOut.render(r);
  }
  /** What is under pixel (x, y) in CSS pixels? Returns { id, p } or null, searching a small window and taking the hit closest to the middle. want(id) can prefer some parts. */
  hit(cam, x, y, w, h, want) {
    const S = 9; if (cam.view?.enabled) cam.clearViewOffset(); cam.setViewOffset(w, h, x - S / 2, y - S / 2, S, S); cam.updateMatrixWorld();
    for (const b of this.batches) { b.u.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); b.u.uEye.value.setFromMatrixPosition(cam.matrixWorld); }
    this._pass('pick', this.pick, cam, 0, 0); cam.clearViewOffset(); const u = this._pu ||= new Uint32Array(S * S * 4), d = this._pk ||= new Float32Array(u.buffer); this.r.readRenderTargetPixels(this.pick, 0, 0, S, S, u); let best = null, bs = 1e9;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const o = (j * S + i) * 4, id = u[o + 3] - 1; if (id < 0) continue; const r2 = (i - 4) ** 2 + (j - 4) ** 2, s = r2 + (want ? (want(id) ? 0 : 1000) : 0); if (r2 > 0 && !want?.(id)) continue; if (s < bs) { bs = s; best = { id, p: new THREE.Vector3(d[o], d[o + 1], d[o + 2]), center: r2 === 0 }; } }
    return best;
  }
}
