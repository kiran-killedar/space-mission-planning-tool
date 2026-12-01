import * as THREE from 'three';

/**
 * Generates a deterministic pseudo-random generator for reproducible starfields.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds an 9,000-star celestial sphere with Milky Way galactic band density
 * and Planckian spectral star temperatures.
 */
export function createStarfield(starCount = 9000, radius = 9000): {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
} {
  const rng = mulberry32(20261201);

  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const phases = new Float32Array(starCount);

  // Spectral palette: O/B blue-white, A/F pure white, G yellow-white, K/M warm orange
  const spectralColors = [
    new THREE.Color('#9bb8ff'),
    new THREE.Color('#cad7ff'),
    new THREE.Color('#f4f6ff'),
    new THREE.Color('#fff2dc'),
    new THREE.Color('#ffd3a1'),
    new THREE.Color('#ffb570'),
  ];

  // Tilt galactic plane ~62 deg relative to ecliptic
  const galacticTilt = new THREE.Euler(1.08, 0.35, 0.42);
  const tmpVec = new THREE.Vector3();

  for (let i = 0; i < starCount; i++) {
    const inGalacticPlane = rng() < 0.48;
    const lon = rng() * Math.PI * 2;
    let lat: number;

    if (inGalacticPlane) {
      // Gaussian-like concentration near galactic equator
      const u1 = Math.max(rng(), 1e-5);
      const u2 = rng();
      const gauss = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      lat = THREE.MathUtils.clamp(gauss * 0.14, -Math.PI * 0.48, Math.PI * 0.48);
    } else {
      lat = Math.asin(2 * rng() - 1);
    }

    const r = radius * (0.92 + rng() * 0.16);
    tmpVec.set(
      r * Math.cos(lat) * Math.cos(lon),
      r * Math.sin(lat),
      r * Math.cos(lat) * Math.sin(lon),
    );
    if (inGalacticPlane) {
      tmpVec.applyEuler(galacticTilt);
    }

    positions[i * 3] = tmpVec.x;
    positions[i * 3 + 1] = tmpVec.y;
    positions[i * 3 + 2] = tmpVec.z;

    const magRoll = Math.pow(rng(), 3.2);
    sizes[i] = 1.1 + magRoll * 4.2;
    phases[i] = rng() * Math.PI * 2;

    const colorIdx = Math.min(
      spectralColors.length - 1,
      Math.floor(Math.pow(rng(), 1.15) * spectralColors.length),
    );
    const col = spectralColors[colorIdx];
    const brightness = 0.45 + 0.55 * (0.3 + 0.7 * magRoll);
    colors[i * 3] = col.r * brightness;
    colors[i * 3 + 1] = col.g * brightness;
    colors[i * 3 + 2] = col.b * brightness;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;

      uniform float uPixelRatio;
      uniform float uTime;

      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vColor = aColor;
        vTwinkle = 0.88 + 0.12 * sin(uTime * 0.9 + aPhase * 6.2831);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio, 1.0, 9.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;

        float core = exp(-d * d * 36.0);
        float halo = exp(-d * d * 9.0) * 0.35;
        float alpha = (core + halo) * vTwinkle;
        gl_FragColor = vec4(vColor * (1.1 + core * 0.6), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'starfield';
  points.frustumCulled = false;
  return { points, material };
}
