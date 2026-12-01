import * as THREE from 'three';
import { NOISE_3D_GLSL } from './noiseGlsl';
import type { CelestialBodyDescriptor } from '../../types/astronomy';

const FALLBACK_1X1_TEXTURE = (() => {
  const tex = new THREE.DataTexture(
    new Uint8Array([180, 180, 180, 128]),
    1,
    1,
    THREE.RGBAFormat,
  );
  tex.needsUpdate = true;
  return tex;
})();

/**
 * Physically-Based Planetary Surface Material featuring:
 * - Multi-resolution streamed equirectangular surface textures blended with 3D procedural micro-relief
 * - Cook-Torrance GGX microfacet specular BRDF + Schlick Fresnel + surface roughness modulation
 * - Lommel-Seeliger regolith opposition backscatter on cratered airless bodies
 * - Dynamic seasonal polar caps & twilight terminator scatter driven by simulation epoch
 * - LOD-adaptive shader cost scaling (`uLodTier`)
 */
export function createPlanetSurfaceMaterial(body: CelestialBodyDescriptor): THREE.ShaderMaterial {
  const { surface, atmosphere, renderKind } = body;
  const isEarth = renderKind === 'earth_like' ? 1.0 : 0.0;
  const isLunar = body.id === 'moon' || renderKind === 'lunar' ? 1.0 : 0.0;

  return new THREE.ShaderMaterial({
    uniforms: {
      uSunPosition: { value: new THREE.Vector3(0, 0, 0) },
      uTime: { value: 0 },
      uSimDays: { value: 0 },
      uSolarDeclinationSin: { value: 0 },
      uSolarIntensity: { value: 1.0 },
      uLodTier: { value: 1.0 },
      uSurfaceMap: { value: FALLBACK_1X1_TEXTURE },
      uHasSurfaceMap: { value: 0.0 },
      uPrimaryColor: { value: new THREE.Color(surface.primaryColor) },
      uSecondaryColor: { value: new THREE.Color(surface.secondaryColor) },
      uAccentColor: { value: new THREE.Color(surface.accentColor) },
      uDeepColor: { value: new THREE.Color(surface.deepColor) },
      uAtmosphereColor: { value: new THREE.Color(atmosphere?.color ?? '#6cb4ff') },
      uHasAtmosphere: { value: atmosphere ? 1.0 : 0.0 },
      uAtmosphereVisible: { value: 1.0 },
      uNoiseScale: { value: surface.noiseScale },
      uBanding: { value: surface.banding },
      uCraterDensity: { value: surface.craterDensity },
      uOceanSpecular: { value: surface.oceanSpecular },
      uCloudCover: { value: surface.cloudCover },
      uEmissiveStrength: { value: surface.emissiveStrength },
      uIsEarth: { value: isEarth },
      uIsLunar: { value: isLunar },
      uShowHexGrid: { value: body.id === 'moon' ? 1.0 : 0.0 },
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
      uniform float uTime;
      uniform float uSimDays;
      uniform float uSolarDeclinationSin;
      uniform float uSolarIntensity;
      uniform float uLodTier;
      uniform sampler2D uSurfaceMap;
      uniform float uHasSurfaceMap;
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      uniform vec3 uAccentColor;
      uniform vec3 uDeepColor;
      uniform vec3 uAtmosphereColor;
      uniform float uHasAtmosphere;
      uniform float uAtmosphereVisible;
      uniform float uNoiseScale;
      uniform float uBanding;
      uniform float uCraterDensity;
      uniform float uOceanSpecular;
      uniform float uCloudCover;
      uniform float uEmissiveStrength;
      uniform float uIsEarth;
      uniform float uIsLunar;
      uniform float uShowHexGrid;

      varying vec3 vObjectPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      ${NOISE_3D_GLSL}

      // Procedural crater field height contribution
      float craterField(vec3 p) {
        float c1 = abs(snoise3(p * 3.8));
        float c2 = abs(snoise3(p * 8.4 + vec3(11.3, 4.7, 2.1)));
        float rim1 = smoothstep(0.18, 0.02, c1) * -0.45 + smoothstep(0.24, 0.16, c1) * 0.2;
        float rim2 = smoothstep(0.14, 0.015, c2) * -0.28 + smoothstep(0.19, 0.12, c2) * 0.12;
        return rim1 + rim2;
      }

      // Evaluates procedural micro-elevation at unit sphere direction p
      float sampleElevation(vec3 p) {
        if (uBanding > 0.5) {
          float turb = fbm3(p * uNoiseScale);
          return sin((p.y + turb * 0.14) * 18.0) * 0.35 + turb * 0.35;
        }
        float base = fbm3(p * uNoiseScale);
        float detail = uLodTier < 1.5
          ? fbm3(p * (uNoiseScale * 3.1) + vec3(4.2))
          : 0.0;
        float h = base * 0.72 + detail * 0.28;
        if (uCraterDensity > 0.05 && uLodTier < 2.2) {
          h += craterField(p * uNoiseScale * 0.85) * uCraterDensity;
        }
        return h;
      }

      // Cook-Torrance GGX Microfacet NDF & Schlick Fresnel
      float distributionGGX(float NdotH, float roughness) {
        float a = roughness * roughness;
        float a2 = a * a;
        float denom = (NdotH * NdotH * (a2 - 1.0) + 1.0);
        return a2 / max(3.14159265 * denom * denom, 0.0001);
      }

      float geometrySchlickGGX(float NdotV, float roughness) {
        float r = roughness + 1.0;
        float k = (r * r) / 8.0;
        return NdotV / max(NdotV * (1.0 - k) + k, 0.0001);
      }

      // Geodesic hexagonal overlay for Lunar mission site survey
      float lunarHexGridOverlay(vec3 p) {
        float lat = asin(clamp(p.y, -1.0, 1.0));
        float lon = atan(p.z, p.x);
        vec2 g = vec2(lon * 12.0, lat * 12.0);
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(g, r) - h;
        vec2 b = mod(g - h, r) - h;
        vec2 gv = dot(a, a) < dot(b, b) ? a : b;
        float edgeDist = 0.5 - max(abs(gv.x), dot(abs(gv), normalize(r)));
        float hexLine = 1.0 - smoothstep(0.012, 0.032, edgeDist);
        float poleFade = smoothstep(0.995, 0.92, abs(p.y));
        return hexLine * poleFade;
      }

      void main() {
        vec3 p = normalize(vObjectPos);
        vec3 Ngeom = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunPosition - vWorldPos);

        // Equirectangular UV lookup into streamed MultiRes DataTexture
        float uTex = fract(atan(p.z, p.x) / 6.2831853);
        float vTex = clamp(0.5 - asin(clamp(p.y, -1.0, 1.0)) / 3.14159265, 0.001, 0.999);
        vec4 streamedTex = texture2D(uSurfaceMap, vec2(uTex, vTex));

        float elev = uLodTier < 2.5
          ? sampleElevation(p)
          : (streamedTex.a * 2.0 - 1.0);

        // High-detail tangent-space micro-relief normal perturbation at LOD 0 and LOD 1
        vec3 N = Ngeom;
        if (uLodTier < 1.5) {
          float eps = 0.012;
          vec3 upRef = abs(p.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 T = normalize(cross(upRef, p));
          vec3 B = cross(p, T);
          float dT = (sampleElevation(normalize(p + T * eps)) - elev) / eps;
          float dB = (sampleElevation(normalize(p + B * eps)) - elev) / eps;

          float bumpScale = uBanding > 0.5 ? 0.045 : 0.14;
          vec3 worldUp = abs(Ngeom.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 wT = normalize(cross(worldUp, Ngeom));
          vec3 wB = cross(Ngeom, wT);
          N = normalize(Ngeom - (wT * dT + wB * dB) * bumpScale);
        }

        // Base planetary PBR albedo & surface roughness
        vec3 albedo = uPrimaryColor;
        float roughness = 0.86;
        float F0 = 0.04;

        if (uIsEarth > 0.5) {
          float seaLevel = 0.02;
          float landMask = smoothstep(seaLevel - 0.025, seaLevel + 0.025, elev);
          float mountainMask = smoothstep(0.24, 0.55, elev);
          vec3 oceanCol = mix(uDeepColor, vec3(0.08, 0.42, 0.68), smoothstep(-0.35, seaLevel, elev));
          float summerHemi = clamp(p.y * uSolarDeclinationSin * 2.2, -1.0, 1.0);
          vec3 summerGreen = mix(uPrimaryColor, vec3(0.18, 0.52, 0.30), max(summerHemi, 0.0) * 0.45);
          vec3 landCol = mix(summerGreen, uSecondaryColor, smoothstep(0.05, 0.36, elev));
          landCol = mix(landCol, uAccentColor, mountainMask * 0.75);

          albedo = mix(oceanCol, landCol, landMask);
          roughness = mix(mix(0.14, 0.86, 1.0 - uOceanSpecular), 0.88, landMask);

          // Seasonal snowline / polar cap expansion in winter hemisphere
          float winterShift = clamp(-p.y * uSolarDeclinationSin * 0.22, -0.06, 0.14);
          float iceLat = smoothstep(0.74 - winterShift, 0.88 - winterShift, abs(p.y) + elev * 0.1);
          albedo = mix(albedo, uAccentColor, iceLat);
          roughness = mix(roughness, 0.32, iceLat);
        } else if (uBanding > 0.5) {
          float flowPhase = mod(uSimDays * 0.09, 1000.0);
          float turb = fbm3(p * (uNoiseScale * 1.4) + vec3(flowPhase, 0.0, 0.0));
          float bandCoord = p.y * 10.0 + turb * 0.9;
          float bandWave = 0.5 + 0.5 * sin(bandCoord * 3.14159);
          albedo = mix(uDeepColor, uSecondaryColor, bandWave);
          albedo = mix(albedo, uPrimaryColor, smoothstep(0.35, 0.85, bandWave));

          float storm = exp(-dot(p - normalize(vec3(0.8, -0.25, 0.5)), p - normalize(vec3(0.8, -0.25, 0.5))) * 32.0);
          albedo = mix(albedo, uAccentColor, storm * 0.85 * uBanding);
          roughness = 0.72;
        } else if (uIsLunar > 0.5) {
          float mareMask = smoothstep(-0.08, 0.16, elev);
          albedo = mix(uDeepColor, uPrimaryColor, mareMask);
          albedo = mix(albedo, uSecondaryColor, smoothstep(0.22, 0.58, elev));
          albedo = mix(albedo, uAccentColor, smoothstep(0.45, 0.75, elev) * 0.55);
          roughness = 0.94;
        } else {
          albedo = mix(uDeepColor, uPrimaryColor, smoothstep(-0.35, 0.1, elev));
          albedo = mix(albedo, uSecondaryColor, smoothstep(0.1, 0.45, elev));
          float winterShift = clamp(-p.y * uSolarDeclinationSin * 0.28, -0.05, 0.18);
          float polarIce = smoothstep(0.82 - winterShift, 0.93 - winterShift, abs(p.y));
          albedo = mix(albedo, uAccentColor, polarIce * (1.0 - uCloudCover * 0.5));
          roughness = mix(0.88, 0.36, polarIce);
        }

        // Blend streamed multi-resolution equirectangular surface texture seamlessly
        if (uHasSurfaceMap > 0.5) {
          float texBlend = uLodTier > 1.5 ? 0.85 : 0.45;
          albedo = mix(albedo, streamedTex.rgb, texBlend);
        }

        // Cloud shadow attenuation projection from upper cloud deck
        float cloudShadow = 1.0;
        if (uCloudCover > 0.05 && uLodTier < 1.8) {
          float cloudPhase = mod(uSimDays * 0.16, 1000.0);
          float cNoise = fbm3(p * 3.6 + vec3(cloudPhase, 0.0, -cloudPhase * 0.6));
          float clouds = smoothstep(0.54 - uCloudCover * 0.35, 0.80, 0.5 + 0.5 * cNoise);
          cloudShadow = 1.0 - clouds * 0.28;
        }

        // PBR Lighting: Lommel-Seeliger regolith vs Cook-Torrance GGX specular + Lambertian diffuse
        float ndotlRaw = dot(Ngeom, L);
        float ndotl = clamp(dot(N, L), 0.0, 1.0);
        float ndotv = max(dot(N, V), 0.05);

        float diffuse = ndotl;
        if (uCraterDensity > 0.4 && uHasAtmosphere < 0.5) {
          float ls = ndotl / max(ndotl + ndotv, 0.08);
          diffuse = mix(ndotl, ls * 1.45, 0.65);
        }

        // Microfacet GGX Cook-Torrance Specular lobe
        vec3 specularTerm = vec3(0.0);
        if (ndotl > 0.0 && uLodTier < 1.8) {
          vec3 H = normalize(L + V);
          float ndoth = max(dot(N, H), 0.0);
          float vdoth = max(dot(V, H), 0.0);
          float D = distributionGGX(ndoth, roughness);
          float G = geometrySchlickGGX(ndotv, roughness) * geometrySchlickGGX(ndotl, roughness);
          float F = F0 + (1.0 - F0) * pow(1.0 - vdoth, 5.0);
          float specVal = (D * G * F) / max(4.0 * ndotv * ndotl, 0.001);
          specularTerm = vec3(1.0, 0.97, 0.92) * clamp(specVal, 0.0, 1.2) * ndotl;
        }

        float terminatorWrap = smoothstep(-0.14 * uHasAtmosphere, 0.25, ndotlRaw);
        float twilightBand = uHasAtmosphere * smoothstep(-0.18, 0.02, ndotlRaw) * (1.0 - smoothstep(0.02, 0.28, ndotlRaw));
        vec3 twilightGlow = mix(uAtmosphereColor, vec3(1.0, 0.52, 0.24), 0.58) * twilightBand * 0.22;
        float ambientStarlight = 0.032;

        vec3 litColor =
          albedo * (ambientStarlight + diffuse * terminatorWrap * 1.18 * uSolarIntensity * cloudShadow) +
          specularTerm * terminatorWrap * uSolarIntensity * cloudShadow +
          twilightGlow;

        // Earth night-side urban illumination
        if (uIsEarth > 0.5 && uEmissiveStrength > 0.01 && uLodTier < 2.2) {
          float nightMask = smoothstep(0.05, -0.22, ndotlRaw);
          float coastBand = smoothstep(0.01, 0.06, elev) * (1.0 - smoothstep(0.18, 0.32, elev));
          float cityClusters = smoothstep(0.42, 0.68, fbm3(p * 18.0));
          float lights = nightMask * coastBand * cityClusters * uEmissiveStrength;
          litColor += vec3(1.0, 0.76, 0.38) * lights * 1.15;
        }

        // Subtle front-side atmospheric Fresnel limb tint
        if (uHasAtmosphere > 0.5 && uAtmosphereVisible > 0.5) {
          float fresnel = pow(1.0 - clamp(dot(Ngeom, V), 0.0, 1.0), 3.4);
          float dayLimb = smoothstep(-0.25, 0.45, ndotlRaw);
          litColor += uAtmosphereColor * fresnel * (0.12 + 0.65 * dayLimb);
        }

        // Optional Lunar Mission Hex Grid overlay
        if (uIsLunar > 0.5 && uShowHexGrid > 0.5 && uLodTier < 1.8) {
          float hex = lunarHexGridOverlay(p);
          vec3 hexColor = vec3(0.22, 0.74, 0.97);
          litColor = mix(litColor, hexColor, hex * 0.26);
        }

        gl_FragColor = vec4(litColor, 1.0);
      }
    `,
  });
}
