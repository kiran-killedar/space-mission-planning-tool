import * as THREE from 'three';
import type { RingSystemConfig } from '../../types/astronomy';

/**
 * Creates a procedural planetary ring material with radial Cassini/Encke divisions
 * and real-time ray-sphere planetary shadow casting onto the ring plane.
 */
export function createRingMaterial(
  config: RingSystemConfig,
  planetRadiusScene: number,
): THREE.ShaderMaterial {
  const inner = planetRadiusScene * config.innerRadiusRatio;
  const outer = planetRadiusScene * config.outerRadiusRatio;

  return new THREE.ShaderMaterial({
    uniforms: {
      uSunPosition: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetCenter: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetRadius: { value: planetRadiusScene },
      uInnerRadius: { value: inner },
      uOuterRadius: { value: outer },
      uPrimaryColor: { value: new THREE.Color(config.primaryColor) },
      uSecondaryColor: { value: new THREE.Color(config.secondaryColor) },
      uOpacity: { value: config.opacity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      void main() {
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunPosition;
      uniform vec3 uPlanetCenter;
      uniform float uPlanetRadius;
      uniform float uInnerRadius;
      uniform float uOuterRadius;
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      uniform float uOpacity;

      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      void main() {
        float r = length(vLocalPos.xy);
        float t = clamp((r - uInnerRadius) / max(uOuterRadius - uInnerRadius, 0.0001), 0.0, 1.0);

        // Radial optical depth bands
        float fineBands = 0.5 + 0.5 * sin(t * 110.0) * 0.35 + 0.5 * sin(t * 37.0) * 0.4;
        float broadBands = 0.65 + 0.35 * sin(t * 14.0 + 1.2);

        // Inner C-ring fade + outer F-ring taper
        float edgeFade = smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.92, 1.0, t));

        // Cassini & Encke divisions
        float cassini = 1.0 - smoothstep(0.61, 0.635, t) * (1.0 - smoothstep(0.665, 0.69, t)) * 0.92;
        float encke = 1.0 - smoothstep(0.865, 0.875, t) * (1.0 - smoothstep(0.885, 0.895, t)) * 0.78;

        float opticalDepth = clamp(fineBands * broadBands * edgeFade * cassini * encke, 0.0, 1.0);
        vec3 ringColor = mix(uSecondaryColor, uPrimaryColor, clamp(fineBands, 0.0, 1.0));

        // Real-time ray-sphere shadow cast by host planet onto ring plane
        vec3 toSun = normalize(uSunPosition - vWorldPos);
        vec3 oc = vWorldPos - uPlanetCenter;
        float proj = dot(oc, toSun);
        float shadow = 1.0;
        if (proj < 0.0) {
          float perpDist = length(oc - toSun * proj);
          shadow = smoothstep(uPlanetRadius * 0.94, uPlanetRadius * 1.03, perpDist);
          shadow = mix(0.08, 1.0, shadow);
        }

        gl_FragColor = vec4(ringColor * shadow * 1.05, opticalDepth * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
