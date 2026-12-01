import * as THREE from 'three';
import type { AtmosphereConfig } from '../../types/astronomy';

/**
 * Dual Rayleigh + forward-Mie atmospheric scattering shell material.
 * Responds dynamically to solar illumination direction with warm twilight
 * refraction across the planet's day/night terminator.
 */
export function createAtmosphereMaterial(config: AtmosphereConfig): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunPosition: { value: new THREE.Vector3(0, 0, 0) },
      uColor: { value: new THREE.Color(config.color) },
      uRimColor: { value: new THREE.Color(config.rimColor) },
      uDensity: { value: config.density },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunPosition;
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform float uDensity;

      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunPosition - vWorldPos);

        // Outer Rayleigh halo intensity along spherical grazing rim
        float rim = clamp(0.64 + dot(N, V), 0.0, 1.0);
        float scatter = pow(rim, 3.0);

        float sunAngle = dot(-N, L);
        float sunFacing = smoothstep(-0.34, 0.50, sunAngle);
        float terminatorBelt = smoothstep(-0.32, 0.0, sunAngle) * (1.0 - smoothstep(0.0, 0.35, sunAngle));

        // Forward Mie scattering phase peak when viewing near solar limb
        float cosTheta = clamp(dot(V, -L), 0.0, 1.0);
        float miePhase = pow(cosTheta, 6.0) * 0.45;

        vec3 rayleighCol = mix(uColor, uRimColor, clamp(scatter * 0.65, 0.0, 1.0));
        vec3 skyColor = mix(rayleighCol, vec3(1.0, 0.58, 0.30), terminatorBelt * 0.45) + uRimColor * miePhase;
        float alpha = clamp(scatter * uDensity * (0.11 + 0.89 * sunFacing + miePhase * 0.4), 0.0, 0.9);

        gl_FragColor = vec4(skyColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
}
