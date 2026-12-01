import * as THREE from 'three';

/**
 * 0 = Ultra Close-Up (high-resolution globe + 1024px streamed detail + cloud deck)
 * 1 = Orbital Survey (72x54 globe + 512px streamed map)
 * 2 = System Overview (36x28 globe + 256px base map)
 * 3 = Distant Horizon (16x12 proxy + fast fragment path, cloud/detail culled)
 */
export type LodTier = 0 | 1 | 2 | 3;

export interface LodEvaluationInput {
  visualRadius: number;
  cameraDistance: number;
  viewportHeight: number;
  fovDeg: number;
  isSelected: boolean;
  isStar: boolean;
}

export interface LodProfile {
  tier: LodTier;
  screenDiameterPx: number;
  requestedTextureWidth: 1024 | 512 | 256 | 64;
  enableClouds: boolean;
  enableAtmosphere: boolean;
}

/**
 * Shared immutable SphereGeometry pool across all four LOD tiers so hundreds
 * of hero bodies reuse just 4 GPU vertex buffers regardless of catalog size.
 */
export class GlobeGeometryPool {
  private readonly sphereGeometries = new Map<LodTier, THREE.SphereGeometry>();
  private readonly atmosphereGeometries = new Map<LodTier, THREE.SphereGeometry>();

  public getSphereGeometry(tier: LodTier): THREE.SphereGeometry {
    let geo = this.sphereGeometries.get(tier);
    if (!geo) {
      const [wSeg, hSeg] =
        tier === 0
          ? [128, 96]
          : tier === 1
            ? [72, 54]
            : tier === 2
              ? [36, 28]
              : [16, 12];
      geo = new THREE.SphereGeometry(1, wSeg, hSeg);
      this.sphereGeometries.set(tier, geo);
    }
    return geo;
  }

  public getAtmosphereGeometry(tier: LodTier): THREE.SphereGeometry {
    let geo = this.atmosphereGeometries.get(tier);
    if (!geo) {
      const [wSeg, hSeg] =
        tier === 0 ? [80, 60] : tier === 1 ? [56, 42] : [28, 20];
      geo = new THREE.SphereGeometry(1, wSeg, hSeg);
      this.atmosphereGeometries.set(tier, geo);
    }
    return geo;
  }

  public dispose(): void {
    for (const geo of this.sphereGeometries.values()) geo.dispose();
    for (const geo of this.atmosphereGeometries.values()) geo.dispose();
    this.sphereGeometries.clear();
    this.atmosphereGeometries.clear();
  }
}

/**
 * Evaluates screen-space projected pixel diameter and selects the optimal
 * rendering LOD tier, texture resolution, and atmosphere/cloud budget.
 */
export function evaluateGlobeLod(input: LodEvaluationInput): LodProfile {
  const {
    visualRadius,
    cameraDistance,
    viewportHeight,
    fovDeg,
    isSelected,
    isStar,
  } = input;

  const safeDist = Math.max(cameraDistance, visualRadius * 0.5, 1e-4);
  const safeHeight = Math.max(viewportHeight, 1);
  const halfFovRad = ((fovDeg * 0.5) * Math.PI) / 180;
  const projScale = safeHeight / (2 * Math.tan(halfFovRad));
  const screenDiameterPx = ((2 * visualRadius) / safeDist) * projScale;

  let tier: LodTier = 3;
  if (screenDiameterPx >= 150 || (isSelected && screenDiameterPx >= 42)) {
    tier = 0;
  } else if (screenDiameterPx >= 46 || isSelected || isStar) {
    tier = 1;
  } else if (screenDiameterPx >= 13) {
    tier = 2;
  } else {
    tier = 3;
  }

  const requestedTextureWidth: LodProfile['requestedTextureWidth'] =
    tier === 0 ? 1024 : tier === 1 ? 512 : tier === 2 ? 256 : 64;

  return {
    tier,
    screenDiameterPx,
    requestedTextureWidth,
    enableClouds: tier <= 1,
    enableAtmosphere: tier <= 2,
  };
}
