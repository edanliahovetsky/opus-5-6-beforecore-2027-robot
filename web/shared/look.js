// The common look: renderer, procedural studio and arena environments, lights, floor. No downloads. Used by the inspector, the film and the game.
//
//   const renderer = setupRenderer({ canvas });                       // AgX (punchy), sRGB, PCF shadows
//   const look = setupLook(renderer, scene, { preset: 'studio' });    // or 'arena' for the field, 'studio+arena' reflections are in PRESETS
//   look.follow(new THREE.Vector3(x, y, z), radius);                  // call when the subject moves: shadow boxes and floor track it
//   look.setPreset('arena');  look.under(1);                          // under(0..1) swings the light below for belly views
//
// For ambient occlusion, soft area shadows and supersampling use studio.js on top; everything here also works with a plain renderer.render().
import * as THREE from 'three';
import { SHARED } from './materials.js';

// AgX with a stronger contrast and saturation curve ("punchy"), as THREE.CustomToneMapping: plain AgX turns the robot's reds pink.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
vec3 CustomToneMapping( vec3 color ) {
	const mat3 toRec2020 = mat3( vec3( 0.6274, 0.0691, 0.0164 ), vec3( 0.3293, 0.9195, 0.0880 ), vec3( 0.0433, 0.0113, 0.8956 ) );
	const mat3 toSRGB = mat3( vec3( 1.6605, -0.1246, -0.0182 ), vec3( -0.5876, 1.1329, -0.1006 ), vec3( -0.0728, -0.0083, 1.1187 ) );
	const mat3 inset = mat3( vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ), vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ), vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 ) );
	const mat3 outset = mat3( vec3( 1.1271005818144368, -0.1413297634984383, -0.14132976349843826 ), vec3( -0.11060664309660323, 1.157823702216272, -0.11060664309660294 ), vec3( -0.016493938717834573, -0.016493938717834257, 1.2519364065950405 ) );
	color = inset * ( toRec2020 * ( color * toneMappingExposure ) );
	color = clamp( ( log2( max( color, 1e-10 ) ) + 12.47393 ) / 16.5, 0.0, 1.0 );
	vec3 x2 = color * color, x4 = x2 * x2;
	color = 15.5 * x4 * x2 - 40.14 * x4 * color + 31.96 * x4 - 6.868 * x2 * color + 0.4298 * x2 + 0.1191 * color - 0.00232;
	color = pow( max( color, vec3( 0.0 ) ), vec3( 1.28 ) );
	float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
	color = max( l + ( color - l ) * 1.38, vec3( 0.0 ) );
	color = pow( max( outset * color, vec3( 0.0 ) ), vec3( 2.2 ) );
	return clamp( toSRGB * color, 0.0, 1.0 );
}`);

export const PRESETS = {
  studio: { env: 'studio', envIntensity: 1.0, background: 0x08090a, exposure: 1.2,
    key: { dir: [.72, 1.5, .42], color: 0xfff4e8, intensity: 3.3, soft: .13 }, rim: { dir: [-.75, .72, -.6], color: 0xe2ebfa, intensity: 1.7, soft: .09 }, floor: { color: 0x1a1a1c, radius: 2.3, fade: .06, rough: .72 } },
  arena: { env: 'arena', envIntensity: .85, background: 0x0b0c0e, exposure: 1.05,
    key: { dir: [.45, 1.5, .55], color: 0xfff6ec, intensity: 2.6, soft: .16 }, rim: { dir: [-.6, 1.2, -.5], color: 0xe4edff, intensity: 1.2, soft: .14 }, floor: null },
};

/** WebGLRenderer with the shared color pipeline. */
export function setupRenderer({ canvas, antialias = true, pixelRatio = Math.min(globalThis.devicePixelRatio || 1, 2), preserveDrawingBuffer = false, exposure = 1.1, shadows = true, ...rest } = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias, preserveDrawingBuffer, powerPreference: 'high-performance', ...rest });
  r.setPixelRatio(pixelRatio);
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.CustomToneMapping; r.toneMappingExposure = exposure;
  r.shadowMap.enabled = shadows; r.shadowMap.type = THREE.PCFShadowMap;
  return r;
}

const panel = (s, w, h, at, look, color, k) => {                    // glowing card with a soft edge, so reflections have a falloff like a real softbox
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false, uniforms: { c: { value: new THREE.Color(color).multiplyScalar(k) } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
    fragmentShader: 'varying vec2 u; uniform vec3 c; void main(){ vec2 e = smoothstep( 0., .16, .5 - abs( u - .5 ) ); float k = e.x * e.y; gl_FragColor = vec4( c * ( .55 + .45 * k ), k ); }' });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(...at); p.lookAt(...look); s.add(p); return p;
};
const shell = (s, top, mid, low) => s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false,
  uniforms: { a: { value: new THREE.Color(...top) }, b: { value: new THREE.Color(...mid) }, c: { value: new THREE.Color(...low) } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
  fragmentShader: 'varying vec3 d; uniform vec3 a, b, c; void main(){ float y = normalize( d ).y; gl_FragColor = vec4( y > 0. ? mix( b, a, pow( y, .7 ) ) : mix( b, c, pow( -y, .5 ) ), 1. ); }' })));

const envs = new WeakMap();
/** Prefiltered environment map made from glowing cards in a dark room. kind: 'studio' | 'arena'. */
export function studioEnvironment(renderer, kind = 'studio') {
  const have = envs.get(renderer) || {}; envs.set(renderer, have);
  if (have[kind]) return have[kind];
  const s = new THREE.Scene(), o = [0, .2, 0];
  if (kind === 'studio') {
    shell(s, [.30, .305, .315], [.17, .174, .182], [.07, .071, .074]);
    panel(s, 5.2, 3.4, [.3, 5, .2], o, 0xfff8f0, 7.5);              // overhead
    panel(s, 2.6, 4.4, [4.4, 2.6, 3.8], o, 0xfff0e0, 6.5);          // key side
    panel(s, .8, 5.6, [-1.2, 2.0, 5.6], o, 0xf2f6ff, 7);            // long vertical strips: the crisp lines on tubes and plates
    panel(s, .8, 5.6, [5.8, 2.0, -1.6], o, 0xf2f6ff, 6);
    panel(s, 1.1, 5.0, [-5.4, 2.4, 1.6], o, 0xdfeaff, 6);
    panel(s, 4.4, 1.6, [-3.6, 3.4, -4.4], o, 0xd4e3ff, 7);          // back rim
    panel(s, 3.2, 1.0, [2.4, 1.0, -5.6], o, 0xe8f0ff, 2.6);
    panel(s, 6, 6, [0, -4.6, 0], o, 0x9aa4b4, .16);                 // floor bounce
  } else {
    shell(s, [.30, .31, .33], [.20, .205, .215], [.055, .057, .062]);
    for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) panel(s, 1.1, 1.9, [i * 2.5, 6, j * 3.6], [i * 2.5, 0, j * 3.6 + .01], 0xfff9f0, 11);
    panel(s, 9, 2.2, [0, 2.6, 8], o, 0xbfcbe0, .7); panel(s, 9, 2.2, [0, 2.6, -8], o, 0xbfcbe0, .7);
  }
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, .012, .1, 60, { size: 512 }).texture;
  g.dispose(); s.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); });
  return have[kind] = t;
}

/** Studio floor: dark satin disc that fades into the background, takes shadows and occlusion. Lies in y = 0. */
export function studioFloor({ color = 0x0f1012, radius = 2.9, fade = .16, rough = .62 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, transparent: true, side: THREE.FrontSide });
  const u = { uFade: { value: new THREE.Vector3(radius * fade, radius, 1) } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, SHARED);
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vFl;\nvoid main() { vFl = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec2 vFl; uniform vec3 uFade; uniform sampler2D uAO; uniform vec2 uAOTexel; uniform float uAOOn;\nvoid main() {')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n directLight.color *= UNROLLED_LOOP_INDEX == 0 ? 1.0 : .10;'))
      .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular *= .35; float ao = uAOOn > .5 ? texture2D( uAO, gl_FragCoord.xy * uAOTexel ).r : 1.0; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao; reflectedLight.directDiffuse *= mix( 1.0, ao, .4 );')
      .replace('#include <opaque_fragment>', 'float r = length( vFl ); diffuseColor.a = ( 1.0 - smoothstep( uFade.x, uFade.y, r ) ) * uFade.z; diffuseColor.a *= diffuseColor.a;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'studioFloor';
  const g = new THREE.CircleGeometry(radius, 96).rotateX(-Math.PI / 2), f = new THREE.Mesh(g, m);
  f.name = 'studio floor'; f.receiveShadow = true; f.userData.fade = u.uFade; f.renderOrder = -1; return f;
}

/** Lights + environment + floor for a scene. See the header for use. */
export function setupLook(renderer, scene, { preset = 'studio', floor = true, shadowSize = 2048, rimShadow = true } = {}) {
  const key = new THREE.DirectionalLight(), rim = new THREE.DirectionalLight(), at = new THREE.Vector3(0, .25, 0), v = new THREE.Vector3(); let radius = .75, below = 0, P, fl = null;
  for (const [l, s, on] of [[key, shadowSize, true], [rim, shadowSize / 2, rimShadow]]) { l.castShadow = on; l.shadow.mapSize.set(s, s); l.shadow.bias = -.0002; l.shadow.normalBias = .0022; l.shadow.radius = 1.6; scene.add(l, l.target); }
  const aim = (l, d, jx = 0, jy = 0) => {                            // jx, jy: offset on the area light, in radians
    v.set(d.dir[0], d.dir[1] * (1 - 2 * below) + .15 * below * (1 - below), d.dir[2]).normalize();
    const u = new THREE.Vector3(0, 1, 0).cross(v).normalize(), w = v.clone().cross(u); v.addScaledVector(u, jx).addScaledVector(w, jy).normalize();
    l.position.copy(at).addScaledVector(v, radius * 4); l.target.position.copy(at); l.target.updateMatrixWorld(); l.updateMatrixWorld();
    const c = l.shadow.camera; if (c.right !== radius) { Object.assign(c, { left: -radius, right: radius, top: radius, bottom: -radius, near: radius * 1.5, far: radius * 7 }); c.updateProjectionMatrix(); }
  };
  const look = {
    key, rim, get floor() { return fl; }, get preset() { return P; }, center: at,
    setPreset(name) {
      P = typeof name === 'string' ? PRESETS[name] : name;
      scene.environment = studioEnvironment(renderer, P.env); scene.environmentIntensity = P.envIntensity; scene.background = new THREE.Color(P.background); renderer.toneMappingExposure = P.exposure;
      for (const [l, d] of [[key, P.key], [rim, P.rim]]) { l.color.set(d.color); l.intensity = d.intensity; }
      if (fl) fl.visible = !!P.floor; else if (floor && P.floor) scene.add(fl = studioFloor(P.floor));
      look.aim(); return look;
    },
    /** Center the shadow boxes (meters, Y up) and, with floorY, put the studio floor under the subject. */
    follow(center, r = radius, floorY) { at.copy(center); radius = r; if (fl) fl.position.set(center.x, floorY ?? fl.position.y, center.z); look.aim(); return look; },
    /** Swing all light below the subject: 0 = normal, 1 = from underneath. */
    under(k) { below = k; scene.environmentRotation.set(Math.PI * k, 0, 0); if (fl) fl.userData.fade.value.z = 1 - k; look.aim(); return look; },
    /** Point the lights; (a, b) in the unit disc picks a spot on each area light, used by studio.js to integrate soft shadows. */
    aim(a = 0, b = 0) { if (!P) return; aim(key, P.key, a * P.key.soft, b * P.key.soft); aim(rim, P.rim, b * P.rim.soft, -a * P.rim.soft); },
  };
  return look.setPreset(preset);
}
