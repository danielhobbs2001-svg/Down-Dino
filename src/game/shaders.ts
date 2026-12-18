import * as THREE from 'three';

export interface SharedShaderUniforms {
  uTime: { value: number };
  uPlayerPos: { value: THREE.Vector3 };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
  uCinematicRim: { value: number };
  uRimColor: { value: THREE.Color };
  uDitherStart: { value: number };
  uDitherEnd: { value: number };
  uDissolve: { value: number };
}

export function createSharedShaderUniforms(): SharedShaderUniforms {
  return {
    uTime: { value: 0 },
    uPlayerPos: { value: new THREE.Vector3(0, 300, 0) },
    uFogColor: { value: new THREE.Color('#4e6f56') },
    uFogDensity: { value: 0.007 },
    uCinematicRim: { value: 1.0 },
    uRimColor: { value: new THREE.Color('#ffcb77') },
    uDitherStart: { value: 4.4 },
    uDitherEnd: { value: 1.9 },
    uDissolve: { value: 0.0 },
  };
}

/**
 * Custom GLSL ReShade Master ShaderPass:
 * 1. Contrast-Adaptive Sharpening (CAS-style luma sharpening)
 * 2. ACES Filmic Color Grading, Lift/Gamma/Gain warmth, saturation vibrance
 * 3. Velocity-sensitive radial motion blur + chromatic aberration + vignette + subtle film grain
 */
export const ReShadeMasterShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uTime: { value: 0 },
    uSharpen: { value: 0.42 },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.12 },
    uExposure: { value: 1.08 },
    uWarmth: { value: 0.06 },
    uTint: { value: new THREE.Vector3(1.0, 1.02, 0.98) },
    uVignette: { value: 0.24 },
    uGrainEnabled: { value: 1.0 },
    uMotionBlur: { value: 0.0 },
    uChromatic: { value: 0.0 },
    uDangerPulse: { value: 0.0 },
    uBulletTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uSharpen;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uExposure;
    uniform float uWarmth;
    uniform vec3 uTint;
    uniform float uVignette;
    uniform float uGrainEnabled;
    uniform float uMotionBlur;
    uniform float uChromatic;
    uniform float uDangerPulse;
    uniform float uBulletTime;
    varying vec2 vUv;

    float luma(vec3 c) {
      return dot(c, vec3(0.299, 0.587, 0.114));
    }

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec2 centerDir = vUv - 0.5;
      float radialDist = length(centerDir);

      // Velocity-sensitive radial motion blur (high-speed fall & Bullet-Time)
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      if (uMotionBlur > 0.005) {
        vec3 acc = col * 0.4;
        for (int i = 1; i <= 3; i++) {
          float fi = float(i) * 0.0045 * uMotionBlur * radialDist;
          acc += texture2D(tDiffuse, vUv - centerDir * fi).rgb * 0.2;
        }
        col = acc;
      }

      // Chromatic aberration on teeter / bullet-time / fast drop
      float chroma = uChromatic + uDangerPulse * 0.009 + uBulletTime * 0.0045;
      if (chroma > 0.0005) {
        vec2 offset = centerDir * chroma * (0.4 + radialDist);
        col.r = texture2D(tDiffuse, vUv - offset).r;
        col.b = texture2D(tDiffuse, vUv + offset).b;
      }

      // Contrast-Adaptive Luma Sharpening (CAS-style)
      if (uSharpen > 0.01) {
        vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb;
        vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;
        vec3 e = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb;
        vec3 w = texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb;
        vec3 minC = min(col, min(min(n, s), min(e, w)));
        vec3 maxC = max(col, max(max(n, s), max(e, w)));
        float amp = clamp(min(luma(minC), 1.0 - luma(maxC)) / max(luma(maxC), 0.001), 0.0, 1.0);
        vec3 blur = (n + s + e + w) * 0.25;
        col = clamp(col + (col - blur) * uSharpen * (0.65 + 0.65 * sqrt(amp)), 0.0, 4.0);
      }

      // Exposure & Lift/Gamma/Gain warmth grading
      col *= uExposure;
      col *= uTint;
      col.r *= 1.0 + uWarmth * 0.22;
      col.b *= 1.0 - uWarmth * 0.22;

      // Bullet-time amber-emerald cinematic grade
      if (uBulletTime > 0.01) {
        float g = luma(col);
        vec3 btTint = vec3(g * 1.06, g * 0.98, g * 0.84);
        col = mix(col, mix(col, btTint, 0.45), uBulletTime);
      }

      // Contrast & saturation vibrance
      col = (col - 0.5) * uContrast + 0.5;
      float lum = luma(col);
      col = mix(vec3(lum), col, uSaturation);

      // Vignette + heartbeat danger crimson rim
      if (uGrainEnabled > 0.5 || uDangerPulse > 0.01 || uBulletTime > 0.01) {
        float vigAmt = (uGrainEnabled > 0.5 ? uVignette : 0.0) + uBulletTime * 0.25;
        float vig = smoothstep(0.95, 0.28, radialDist * (1.0 + vigAmt));
        col *= mix(1.0 - vigAmt * 0.85, 1.0, vig);

        if (uDangerPulse > 0.01) {
          float edge = smoothstep(0.32, 0.82, radialDist);
          col = mix(col, vec3(0.88, 0.08, 0.06), edge * uDangerPulse * 0.55);
        }

        if (uGrainEnabled > 0.5) {
          float grain = (hash12(vUv * uResolution + fract(uTime * 17.3) * 100.0) - 0.5) * 0.028;
          col += grain;
        }
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

/**
 * Injects unified vertical + radial volumetric rainforest mist into world PBR materials
 * via onBeforeCompile so lower canopy dissolves smoothly instead of hard clipping.
 */
export function injectWorldAtmosphereShader(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  shared: SharedShaderUniforms,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPlayerPos = shared.uPlayerPos;
    shader.uniforms.uCustomFogColor = shared.uFogColor;
    shader.uniforms.uCustomFogDensity = shared.uFogDensity;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCustomWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 cwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cwp = instanceMatrix * cwp;
        #endif
        vCustomWorldPos = (modelMatrix * cwp).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uPlayerPos;
        uniform vec3 uCustomFogColor;
        uniform float uCustomFogDensity;
        varying vec3 vCustomWorldPos;`,
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        float distToCam = length(cameraPosition - vCustomWorldPos);
        float verticalDrop = max(0.0, uPlayerPos.y - vCustomWorldPos.y - 14.0);
        float mistFactor = 1.0 - exp(-pow(distToCam * uCustomFogDensity + verticalDrop * 0.0085, 1.55));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uCustomFogColor, clamp(mistFactor * 0.78, 0.0, 0.92));`,
      );
  };
  material.customProgramCacheKey = () => 'world-atmosphere-v1';
}

/**
 * Injects Near-Camera 4x4 Bayer Dither Fade + Cinematic 1.35x Hero Rim Lighting + Leaf Dissolve
 * into dinosaur PBR materials via onBeforeCompile.
 */
export function injectCharacterDitherShader(
  material: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial,
  shared: SharedShaderUniforms,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDitherStart = shared.uDitherStart;
    shader.uniforms.uDitherEnd = shared.uDitherEnd;
    shader.uniforms.uCinematicRim = shared.uCinematicRim;
    shader.uniforms.uRimColor = shared.uRimColor;
    shader.uniforms.uDissolve = shared.uDissolve;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vDinoWorldPos;
        varying vec3 vDinoWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vDinoWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vDinoWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDitherStart;
        uniform float uDitherEnd;
        uniform float uCinematicRim;
        uniform vec3 uRimColor;
        uniform float uDissolve;
        varying vec3 vDinoWorldPos;
        varying vec3 vDinoWorldNormal;

        float bayer4x4(vec2 pos) {
          int x = int(mod(pos.x, 4.0));
          int y = int(mod(pos.y, 4.0));
          int idx = x + y * 4;
          float m = 0.0;
          if (idx == 0) m = 0.0; else if (idx == 1) m = 8.0; else if (idx == 2) m = 2.0; else if (idx == 3) m = 10.0;
          else if (idx == 4) m = 12.0; else if (idx == 5) m = 4.0; else if (idx == 6) m = 14.0; else if (idx == 7) m = 6.0;
          else if (idx == 8) m = 3.0; else if (idx == 9) m = 11.0; else if (idx == 10) m = 1.0; else if (idx == 11) m = 9.0;
          else if (idx == 12) m = 15.0; else if (idx == 13) m = 7.0; else if (idx == 14) m = 13.0; else m = 5.0;
          return (m + 0.5) / 16.0;
        }`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        float camDist = length(cameraPosition - vDinoWorldPos);
        float nearFade = smoothstep(uDitherEnd, uDitherStart, camDist);
        float bayer = bayer4x4(gl_FragCoord.xy);
        if (nearFade < bayer) discard;

        if (uDissolve > 0.01) {
          float n = fract(sin(dot(floor(vDinoWorldPos.xy * 6.0), vec2(12.9898, 78.233))) * 43758.5453);
          if (n < uDissolve) discard;
        }

        // Enhanced GTA-style golden rim lighting during 1.35x Hero Cinematics
        vec3 viewDirW = normalize(cameraPosition - vDinoWorldPos);
        float fresnel = pow(1.0 - max(0.0, dot(normalize(vDinoWorldNormal), viewDirW)), 2.8);
        gl_FragColor.rgb += uRimColor * fresnel * (0.14 + uCinematicRim * 0.52);
        #include <dithering_fragment>`,
      );
  };
  material.customProgramCacheKey = () => 'dino-dither-rim-v1';
}

/**
 * Injects multi-frequency GPU wind sway + world atmosphere mist into instanced foliage materials.
 */
export function injectFoliageWindShader(
  material: THREE.MeshStandardMaterial,
  shared: SharedShaderUniforms,
  windAmplitude = 0.24,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uPlayerPos = shared.uPlayerPos;
    shader.uniforms.uCustomFogColor = shared.uFogColor;
    shader.uniforms.uCustomFogDensity = shared.uFogDensity;
    shader.uniforms.uWindAmp = { value: windAmplitude };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindAmp;
        varying vec3 vLeafWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 instWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          instWorld = instanceMatrix * instWorld;
        #endif
        float phase = instWorld.x * 0.35 + instWorld.y * 0.22 + instWorld.z * 0.31;
        float bend = max(0.0, uv.y);
        transformed.x += sin(uTime * 1.7 + phase) * uWindAmp * bend;
        transformed.z += cos(uTime * 1.35 + phase * 1.2) * uWindAmp * 0.75 * bend;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 lwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          lwp = instanceMatrix * lwp;
        #endif
        vLeafWorldPos = (modelMatrix * lwp).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uPlayerPos;
        uniform vec3 uCustomFogColor;
        uniform float uCustomFogDensity;
        varying vec3 vLeafWorldPos;`,
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        float dCam = length(cameraPosition - vLeafWorldPos);
        float vDrop = max(0.0, uPlayerPos.y - vLeafWorldPos.y - 14.0);
        float mFac = 1.0 - exp(-pow(dCam * uCustomFogDensity + vDrop * 0.0085, 1.55));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uCustomFogColor, clamp(mFac * 0.78, 0.0, 0.92));`,
      );
  };
  material.customProgramCacheKey = () => `foliage-wind-${windAmplitude}`;
}

export function createGodRayMaterial(shared: SharedShaderUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uColor: { value: new THREE.Color('#ffe09c') },
      uOpacity: { value: 0.14 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        float edge = pow(abs(dot(normalize(vNormal), normalize(vViewPos))), 1.6);
        float verticalFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
        float shimmer = 0.78 + 0.22 * sin(vUv.x * 14.0 + uTime * 0.7);
        float alpha = edge * verticalFade * shimmer * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export function createWaterfallMaterial(shared: SharedShaderUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      void main() {
        vec2 uv1 = vec2(vUv.x * 8.0, vUv.y * 5.0 + uTime * 2.2);
        vec2 uv2 = vec2(vUv.x * 16.0 + 3.1, vUv.y * 9.0 + uTime * 3.4);
        float n = noise(uv1) * 0.65 + noise(uv2) * 0.35;
        float foam = smoothstep(0.45, 0.82, n);
        float edgeMask = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        float topBot = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        vec3 waterCol = mix(vec3(0.18, 0.42, 0.52), vec3(0.86, 0.96, 1.0), foam);
        gl_FragColor = vec4(waterCol, (0.55 + foam * 0.4) * edgeMask * topBot);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
