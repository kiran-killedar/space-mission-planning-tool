import type { CanonicalScaleMode, ScaleMode } from '../types/astronomy';

/** 1 Astronomical Unit in kilometers (IAU 2012 exact definition). */
export const AU_IN_KM = 149_597_870.7;

/** Reference Earth volumetric mean radius in km (IAU / NASA). */
export const EARTH_RADIUS_KM = 6371.0;

/** Reference Solar radius in km (IAU 2015 Resolution B3). */
export const SUN_RADIUS_KM = 696_340.0;

/** J2000.0 epoch timestamp in UTC milliseconds (2000-01-01T12:00:00Z). */
export const J2000_UTC_MS = Date.UTC(2000, 0, 1, 12, 0, 0, 0);

/** Milliseconds in one Julian day (86,400 seconds). */
export const MS_PER_DAY = 86_400_000;

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;
export const TWO_PI = Math.PI * 2;

/**
 * Scene scaling constants:
 * - True Scale Mode ('true_scale' / 'realistic'): exact 1:1 physical distances and
 *   exact 1:1 physical diameters at 1 scene unit = 100,000 km.
 * - Educational Mode ('educational'): linear AU orbital spacing (38 units / AU) preserving
 *   true planetary distance ratios paired with true planet-to-planet diameter ratios.
 * - Compressed Orbit Mode ('compressed' / 'schematic'): nonlinear power-law orbital compression
 *   so inner planets, outer gas/ice giants, Kuiper belt, and moons fit legibly on one viewport.
 */
export const REALISTIC_KM_PER_UNIT = 100_000;
export const EDUCATIONAL_UNITS_PER_AU = 38.0;
export const EDUCATIONAL_EARTH_RADIUS_UNITS = 0.72;

export function normalizeScaleMode(mode: ScaleMode): CanonicalScaleMode {
  if (mode === 'realistic' || mode === 'true_scale') return 'true_scale';
  if (mode === 'educational') return 'educational';
  return 'compressed';
}

export interface ScaleModeDescriptor {
  id: CanonicalScaleMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const SCALE_MODE_DESCRIPTORS: readonly ScaleModeDescriptor[] = [
  {
    id: 'true_scale',
    label: 'True Scale',
    shortLabel: 'True Scale',
    description: '1:1 physical planetary diameters and orbital distances (100,000 km/unit)',
  },
  {
    id: 'educational',
    label: 'Educational',
    shortLabel: 'Educational',
    description: 'Linear AU orbital ratios with proportional planetary diameters for visual comparison',
  },
  {
    id: 'compressed',
    label: 'Compressed Orbit',
    shortLabel: 'Compressed',
    description: 'Power-law compressed orbital system so inner and outer worlds fit cleanly together',
  },
];

export interface SatelliteScaleContext {
  parentRadiusKm: number;
  parentSceneRadius: number;
  parentHasRings?: boolean;
  ringOuterRatio?: number;
}

/**
 * Converts physical distance in km to scene units under the active scale mode.
 */
export function kmToSceneDistance(
  km: number,
  mode: ScaleMode,
  isSatelliteOrbit = false,
  satContext?: SatelliteScaleContext,
): number {
  if (km <= 0) return 0;
  const canonical = normalizeScaleMode(mode);

  if (canonical === 'true_scale') {
    return km / REALISTIC_KM_PER_UNIT;
  }

  if (canonical === 'educational') {
    if (isSatelliteOrbit) {
      if (satContext) {
        const rRatio = km / Math.max(satContext.parentRadiusKm, 1);
        const ringSafety = satContext.parentHasRings
          ? Math.max(1.22, (satContext.ringOuterRatio ?? 2.0) * 1.08)
          : 1.22;
        return (
          satContext.parentSceneRadius *
          (ringSafety + Math.pow(Math.max(rRatio - 1.0, 0.1), 0.72) * 0.42)
        );
      }
      return (km / EARTH_RADIUS_KM) * 0.16;
    }
    // Strictly linear Astronomical Unit distance proportionality (Mercury 0.387, Earth 1.0, Neptune 30.11)
    return (km / AU_IN_KM) * EDUCATIONAL_UNITS_PER_AU;
  }

  // Compressed Orbit Mode ('compressed' / 'schematic')
  if (isSatelliteOrbit) {
    if (satContext) {
      const rRatio = km / Math.max(satContext.parentRadiusKm, 1);
      const ringSafety = satContext.parentHasRings
        ? Math.max(1.28, (satContext.ringOuterRatio ?? 2.0) * 1.1)
        : 1.28;
      return (
        satContext.parentSceneRadius *
        (ringSafety + Math.pow(Math.max(rRatio - 1.0, 0.15), 0.56) * 1.2)
      );
    }
    return Math.pow(km / 35_000, 0.56) * 2.4;
  }
  // Smooth power-law heliocentric distance compression: Mercury ~24u, Earth ~52u, Neptune ~295u.
  return Math.pow(km / 1_000_000, 0.52) * 3.8;
}

/**
 * Converts scene distance back into approximate physical kilometers for live camera telemetry.
 */
export function sceneDistanceToApproxKm(sceneDist: number, mode: ScaleMode): number {
  const d = Math.max(0, sceneDist);
  const canonical = normalizeScaleMode(mode);
  if (canonical === 'true_scale') {
    return d * REALISTIC_KM_PER_UNIT;
  }
  if (canonical === 'educational') {
    return (d / EDUCATIONAL_UNITS_PER_AU) * AU_IN_KM;
  }
  return Math.pow(d / 3.8, 1 / 0.52) * 1_000_000;
}

/**
 * Converts a body's physical radius in km to its visual radius in scene units.
 */
export function kmToSceneRadius(
  radiusKm: number,
  mode: ScaleMode,
  category: string,
  schematicOverride = 1,
): number {
  const canonical = normalizeScaleMode(mode);

  if (canonical === 'true_scale') {
    return Math.max(radiusKm / REALISTIC_KM_PER_UNIT, 0.0005);
  }

  if (canonical === 'educational') {
    if (category === 'star') {
      // Scale Sun proportionally above Jupiter (~7.9u) while staying well inside Mercury (14.7u)
      return Math.max(6.5, (radiusKm / SUN_RADIUS_KM) * 9.6);
    }
    if (
      category === 'spacecraft' ||
      category === 'artificial_satellite' ||
      category === 'lagrange_observatory'
    ) {
      return 0.08;
    }
    // Preserve exact planet-to-planet and dwarf/moon relative diameter ratios (Earth = 0.72u, Jupiter = 7.90u)
    return Math.max(0.06, (radiusKm / EARTH_RADIUS_KM) * EDUCATIONAL_EARTH_RADIUS_UNITS);
  }

  // Compressed Orbit Mode ('compressed' / 'schematic')
  if (category === 'star') {
    return 7.5;
  }
  if (
    category === 'spacecraft' ||
    category === 'artificial_satellite' ||
    category === 'lagrange_observatory'
  ) {
    return 0.2;
  }
  if (category === 'moon') {
    return Math.max(0.14, Math.pow(radiusKm / 1737.4, 0.44) * 0.36) * schematicOverride;
  }
  if (
    category === 'asteroid' ||
    category === 'comet' ||
    category === 'kuiper_belt_object' ||
    category === 'trans_neptunian_object' ||
    category === 'dwarf_planet'
  ) {
    return Math.max(0.18, Math.pow(radiusKm / 1188.3, 0.42) * 0.48) * schematicOverride;
  }
  // Planets: log-power curve so Earth (~1.42u) and Jupiter (~4.0u) feel majestic without swallowing orbits.
  return Math.max(0.45, Math.pow(radiusKm / EARTH_RADIUS_KM, 0.48) * 1.42) * schematicOverride;
}

/**
 * Formats large astronomical distances in a readable scientific unit (km, M km, or AU).
 */
export function formatDistanceKm(km: number): string {
  const absKm = Math.abs(km);
  if (absKm >= AU_IN_KM * 0.15) {
    return `${(km / AU_IN_KM).toFixed(3)} AU`;
  }
  if (absKm >= 1_000_000) {
    return `${(km / 1_000_000).toFixed(2)}M km`;
  }
  if (absKm >= 10_000) {
    return `${Math.round(km).toLocaleString('en-US')} km`;
  }
  return `${km.toFixed(1)} km`;
}
