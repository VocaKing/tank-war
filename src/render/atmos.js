// Height fog, cheap ground-bounce GI, and High-only far-shadow blend.
// Global ShaderChunk overrides — import this module before any material compiles.
//
// 1) Exponential height fog. Fog density falls off with altitude
//    (density(y) = d * (floor + (1-floor) * exp(-k * (y - base)))), integrated
//    along the view ray so valleys hold haze while ridges stay clearer.
//    k = 0 disables the height term and matches stock FogExp2. Linear Fog (garage) is untouched.
// 2) Far shadows (High only). A second directional light (World.farSun: same direction,
//    zero intensity, wide low-res frustum) fills in where the near shadow map ends.
//    It adds no light of its own.
// 3) Ground bounce. Puresky HDRIs have no photographed ground, so walls facing away
//    from the sun read too dark. First-bounce irradiance:
//    E = E_sun * cos(zenith) * groundAlbedo * viewFactor, viewFactor = (1-n.y)/2.
import * as THREE from 'three';

export const heightFog = { x: 0, y: 0, z: 1 }; // x: falloff k (1/m), y: base height (m), z: floor fraction
// Aerial-perspective Mie glow in the fog toward the sun. xyz: world sun dir, w: strength (0 = off; High only)
export const fogSun = { x: 0, y: 1, z: 0, w: 0 };
export const fogSunCol = { x: 1, y: 1, z: 1 };

const U = THREE.UniformsLib.fog;
U.twHFog = { value: heightFog };
U.twFSun = { value: fogSun };
U.twFSunC = { value: fogSunCol };
for (const k of Object.keys(THREE.ShaderLib)) {
  const u = THREE.ShaderLib[k].uniforms;
  if (u && u.fogDensity) {
    u.twHFog = { value: heightFog };
    u.twFSun = { value: fogSun };
    u.twFSunC = { value: fogSunCol };
  }
}

const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vTwFogV;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vTwFogV = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vTwFogV;
  #ifdef FOG_EXP2
    uniform float fogDensity; uniform vec3 twHFog; uniform vec4 twFSun; uniform vec3 twFSunC;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
#endif`;
C.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float twDen = fogDensity;
    if ( twHFog.x > 0.0 ) {
      float k = twHFog.x; float t = k * vTwFogV.y;
      float camF = exp( clamp( - k * ( cameraPosition.y - twHFog.y ), -12.0, 2.0 ) );
      float ray = abs( t ) > 1e-3 ? ( 1.0 - exp( - t ) ) / t : 1.0 - 0.5 * t;
      twDen = fogDensity * ( twHFog.z + ( 1.0 - twHFog.z ) * camF * ray );
    }
    float fogFactor = 1.0 - exp( - twDen * twDen * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  vec3 twFogC = fogColor;
  #ifdef FOG_EXP2
    if ( twFSun.w > 0.0 ) {
      float mu = max( dot( normalize( vTwFogV ), twFSun.xyz ), 0.0 );
      float mu2 = mu * mu; float mu4 = mu2 * mu2;
      twFogC += twFSunC * twFSun.w * ( 0.55 * mu4 * mu4 * mu2 + 0.12 * mu2 * mu );
    }
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, twFogC, fogFactor );
#endif`;

const L0 = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
if (!C.lights_fragment_begin.includes(L0)) console.warn('atmos: lights_fragment_begin changed; far shadows disabled');
C.lights_fragment_begin = C.lights_fragment_begin.replace(L0, `
    #if NUM_DIR_LIGHT_SHADOWS > 1
      #if UNROLLED_LOOP_INDEX == 0
      if ( directLight.visible && receiveShadow ) {
        vec3 twc = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
        float twE = max( abs( twc.x - 0.5 ), abs( twc.y - 0.5 ) ) * 2.0; float twB = smoothstep( 0.82, 0.98, twE );
        float twS = twB < 1.0 ? getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.0;
        if ( twB > 0.0 ) { DirectionalLightShadow twF = directionalLightShadows[ 1 ];
          float twSF = getShadow( directionalShadowMap[ 1 ], twF.shadowMapSize, twF.shadowIntensity, twF.shadowBias, twF.shadowRadius, vDirectionalShadowCoord[ 1 ] );
          twS = mix( twS, twSF, twB ); }
        directLight.color *= twS;
      }
      #elif UNROLLED_LOOP_INDEX == 1
      directLight.color = vec3( 0.0 );
      #else
      ${L0}
      #endif
    #else
      ${L0}
    #endif`);

export const groundBounce = { x: 0, y: 0, z: 0 };
for (const k of Object.keys(THREE.ShaderLib)) {
  const u = THREE.ShaderLib[k].uniforms;
  if (u && u.ambientLightColor) u.twBounce = { value: groundBounce };
}
THREE.UniformsLib.lights.twBounce = { value: groundBounce };
C.lights_pars_begin = C.lights_pars_begin + '\nuniform vec3 twBounce;';
C.lights_fragment_end = C.lights_fragment_end + `
#if defined( STANDARD ) && defined( RE_IndirectDiffuse )
  { vec3 twWN = inverseTransformDirection( normal, viewMatrix ); float twVF = clamp( 0.5 - 0.5 * twWN.y, 0.0, 1.0 );
    reflectedLight.indirectDiffuse += twBounce * twVF * BRDF_Lambert( material.diffuseColor ); }
#endif`;
