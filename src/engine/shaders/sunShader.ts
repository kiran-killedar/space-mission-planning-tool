import * as THREE from 'three';
import { NOISE_3D_GLSL } from './noiseGlsl';

export function createSunMaterials(options: {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}): {
  photosphere: THREE.ShaderMaterial;
  corona: THREE.ShaderMaterial;
} {
  const photosphere = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPrimaryColor: { value: new THREE.Color(options.primaryColor) },
      uSecondaryColor: { value: new THREE.Color(options.secondaryColor) },
      uAccentColor: { value: new THREE.Color(options.accentColor) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjectPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vObjectPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      uniform vec3 uAccentColor;

      varying vec3 vObjectPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      ${NOISE_3D_GLSL}

      void main() {
        vec3 p = vObjectPos * 3.8;
        float t = uTime * 0.08;
        float n1 = fbm3(p + vec3(t, -t * 0.7, t * 0.4));
        float n2 = fbm3(p * 2.7 - vec3(t * 1.1, t * 0.5, -t * 0.6));
        float cells = clamp(0.5 + 0.5 * (n1 * 0.65 + n2 * 0.35), 0.0, 1.0);

        // Sunspot umbra pockets
        float spotMask = smoothstep(0.24, 0.14, cells);

        vec3 base = mix(uSecondaryColor, uPrimaryColor, smoothstep(0.18, 0.72, cells));
        base = mix(base, uAccentColor, smoothstep(0.65, 0.96, cells));
        base *= (1.0 - spotMask * 0.52);

        // Physically-inspired solar limb darkening
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(normalize(vWorldNormal), viewDir), 0.0, 1.0);
        float limb = pow(ndotv, 0.42);
        vec3 finalColor = mix(uSecondaryColor * 0.75, base * 1.35, limb);

        gl_FragColor = vec4(finalColor, 1.0);
      }
    `,
  });

  const corona = new THREE.ShaderMaterial({
    uniforms: {
      uPrimaryColor: { value: new THREE.Color(options.primaryColor) },
      uSecondaryColor: { value: new THREE.Color(options.secondaryColor) },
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
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;

      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = dot(normalize(vWorldNormal), viewDir);
        // BackSide radial corona falloff
        float glow = pow(clamp(0.68 + ndotv, 0.0, 1.0), 3.6);
        vec3 col = mix(uSecondaryColor, uPrimaryColor, glow);
        gl_FragColor = vec4(col * 1.25, glow * 0.72);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });

  return { photosphere, corona };
}
