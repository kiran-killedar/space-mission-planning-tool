import * as THREE from 'three';
import { NOISE_3D_GLSL } from './noiseGlsl';
import type { CelestialBodyDescriptor } from '../../types/astronomy';

/**
 * Elevated physically-lit atmospheric cloud deck shader with differential
 * simulation-time zonal flow and warm sunset terminator scattering.
 */
export function createCloudLayerMaterial(
  body: CelestialBodyDescriptor,
): THREE.ShaderMaterial {
  const tint = body.atmosphere?.rimColor ?? '#f8fafc';
  const isVenus = body.id === 'venus' ? 1.0 : 0.0;

  return new THREE.ShaderMaterial({
    uniforms: {
      uSunPosition: { value: new THREE.Vector3(0, 0, 0) },
      uSimDays: { value: 0 },
      uCloudCover: { value: body.surface.cloudCover },
      uTintColor: { value: new THREE.Color(tint) },
      uTwilightColor: { value: new THREE.Color('#fb923c') },
      uIsVenus: { value: isVenus },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjectPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vObjectPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunPosition;
      uniform float uSimDays;
      uniform float uCloudCover;
      uniform vec3 uTintColor;
      uniform vec3 uTwilightColor;
      uniform float uIsVenus;

      varying vec3 vObjectPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      ${NOISE_3D_GLSL}

      void main() {
        vec3 p = normalize(vObjectPos);
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunPosition - vWorldPos);

        // Differential zonal shear driven strictly by simulation epoch
        float zonalShift = mod(uSimDays * (uIsVenus > 0.5 ? 0.35 : 0.16), 1000.0);
        vec3 flowPos = vec3(p.x * (uIsVenus > 0.5 ? 1.8 : 3.6) + zonalShift, p.y * 5.2, p.z * 3.6 - zonalShift * 0.6);
        float c1 = fbm3(flowPos);
        float c2 = fbm3(flowPos * 2.3 + vec3(3.1, 1.7, -zonalShift * 0.4));
        float densityRaw = 0.5 + 0.5 * (c1 * 0.68 + c2 * 0.32);

        float lowThresh = mix(0.62, 0.32, clamp(uCloudCover, 0.0, 1.0));
        float cloudAlpha = smoothstep(lowThresh, lowThresh + 0.28, densityRaw);

        float ndotl = dot(N, L);
        float dayLit = smoothstep(-0.12, 0.24, ndotl);
        float twilight = smoothstep(-0.22, 0.0, ndotl) * (1.0 - smoothstep(0.0, 0.26, ndotl));

        vec3 baseCol = mix(uTintColor, vec3(0.97, 0.98, 1.0), 0.72);
        vec3 finalCol = baseCol * (0.04 + 1.05 * dayLit) + uTwilightColor * twilight * 0.35;

        float outAlpha = cloudAlpha * clamp(uCloudCover * 0.92, 0.0, 0.9) * (0.12 + 0.88 * dayLit);
        gl_FragColor = vec4(finalCol, outAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}
