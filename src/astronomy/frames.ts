import { DEG_TO_RAD, RAD_TO_DEG } from './constants';
import type {
  ReferenceFrame,
  SphericalCoordinates,
  StateVector,
} from '../types/astronomy';

/**
 * IAU 2006 / SPICE J2000.0 mean obliquity of the ecliptic:
 * 84381.448 arcseconds = 23.43929111111111 degrees.
 */
export const J2000_OBLIQUITY_DEG = 84381.448 / 3600;
export const J2000_OBLIQUITY_RAD = J2000_OBLIQUITY_DEG * DEG_TO_RAD;

/** Speed of light in vacuum in km/s (exact SI / IAU / SPICE CLIGHT). */
export const SPEED_OF_LIGHT_KM_S = 299_792.458;

const COS_EPS0 = Math.cos(J2000_OBLIQUITY_RAD);
const SIN_EPS0 = Math.sin(J2000_OBLIQUITY_RAD);

/**
 * Rotates a 3-vector from ECLIPJ2000 (Mean Ecliptic & Equinox of J2000.0)
 * to J2000 (ICRF Mean Equator & Equinox of J2000.0) via Rx(+epsilon_0).
 */
export function eclipJ2000ToJ2000Vec(v: readonly [number, number, number]): [number, number, number] {
  const [x, y, z] = v;
  return [
    x,
    y * COS_EPS0 - z * SIN_EPS0,
    y * SIN_EPS0 + z * COS_EPS0,
  ];
}

/**
 * Rotates a 3-vector from J2000 (ICRF Mean Equator & Equinox of J2000.0)
 * to ECLIPJ2000 (Mean Ecliptic & Equinox of J2000.0) via Rx(-epsilon_0).
 */
export function j2000ToEclipJ2000Vec(v: readonly [number, number, number]): [number, number, number] {
  const [x, y, z] = v;
  return [
    x,
    y * COS_EPS0 + z * SIN_EPS0,
    -y * SIN_EPS0 + z * COS_EPS0,
  ];
}

/**
 * Transforms a 6-DOF StateVector between ECLIPJ2000 and J2000 (ICRF) frames,
 * preserving vector norms and velocities identically to SPICE `sxform_c`.
 */
export function transformStateFrame(
  state: StateVector,
  targetFrame: ReferenceFrame,
): StateVector {
  if (state.frame === targetFrame) {
    return {
      positionKm: [...state.positionKm],
      velocityKmS: [...state.velocityKmS],
      frame: targetFrame,
    };
  }

  const fn = targetFrame === 'J2000' ? eclipJ2000ToJ2000Vec : j2000ToEclipJ2000Vec;
  return {
    positionKm: fn(state.positionKm),
    velocityKmS: fn(state.velocityKmS),
    frame: targetFrame,
  };
}

/**
 * Converts standard right-handed Z-north ECLIPJ2000 vector (X, Y, Z)
 * to Three.js Y-up scene coordinates (X, Z, -Y).
 */
export function eclipJ2000ToThreeYUp(v: readonly [number, number, number]): [number, number, number] {
  return [v[0], v[2], -v[1]];
}

/**
 * Converts Three.js Y-up ecliptic vector (X, Y_up, Z) back to
 * standard right-handed Z-north ECLIPJ2000 (X, -Z, Y_up).
 */
export function threeYUpToEclipJ2000(v: readonly [number, number, number]): [number, number, number] {
  return [v[0], -v[2], v[1]];
}

/**
 * Converts a Cartesian vector into spherical astronomical coordinates
 * (longitude / RA in [0, 360), latitude / Dec in [-90, 90], range in km).
 */
export function cartesianToSpherical(v: readonly [number, number, number]): SphericalCoordinates {
  const [x, y, z] = v;
  const rangeKm = Math.hypot(x, y, z);
  if (rangeKm < 1e-12) {
    return { longitudeDeg: 0, latitudeDeg: 0, rangeKm: 0 };
  }
  let lonDeg = Math.atan2(y, x) * RAD_TO_DEG;
  if (lonDeg < 0) lonDeg += 360;
  const latDeg = Math.asin(Math.min(Math.max(z / rangeKm, -1), 1)) * RAD_TO_DEG;
  return { longitudeDeg: lonDeg, latitudeDeg: latDeg, rangeKm };
}

/**
 * Formats Right Ascension in degrees as standard astronomical sexagesimal `HHh MMm SS.Ss`.
 */
export function formatRightAscensionHms(raDeg: number): string {
  const norm = ((raDeg % 360) + 360) % 360;
  const totalHours = norm / 15;
  const h = Math.floor(totalHours);
  const remM = (totalHours - h) * 60;
  const m = Math.floor(remM);
  const s = (remM - m) * 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${s.toFixed(1).padStart(4, '0')}s`;
}

/**
 * Formats Declination in degrees as `±DD° MM' SS"`.
 */
export function formatDeclinationDms(decDeg: number): string {
  const sign = decDeg >= 0 ? '+' : '-';
  const abs = Math.abs(decDeg);
  const d = Math.floor(abs);
  const remM = (abs - d) * 60;
  const m = Math.floor(remM);
  const s = Math.round((remM - m) * 60);
  return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}' ${String(s).padStart(2, '0')}"`;
}

/**
 * Computes one-way light travel time in seconds for a radial distance in km.
 */
export function computeLightTimeSeconds(distanceKm: number): number {
  return Math.max(0, distanceKm) / SPEED_OF_LIGHT_KM_S;
}

/**
 * IAU WGCCRE J2000.0 North Pole Right Ascension (alpha0) and Declination (delta0) in degrees
 * for major planets so planetary moons can be transformed accurately from parent equatorial
 * Laplace planes into J2000 and ECLIPJ2000.
 */
export const IAU_PLANET_POLES_J2000: Record<string, { raDeg: number; decDeg: number }> = {
  mercury: { raDeg: 281.0103, decDeg: 61.4155 },
  venus: { raDeg: 272.76, decDeg: 67.16 },
  earth: { raDeg: 0.0, decDeg: 90.0 },
  mars: { raDeg: 317.68143, decDeg: 52.8865 },
  jupiter: { raDeg: 268.056595, decDeg: 64.495303 },
  saturn: { raDeg: 40.589, decDeg: 83.537 },
  uranus: { raDeg: 257.311, decDeg: -15.175 },
  neptune: { raDeg: 299.36, decDeg: 43.46 },
  pluto: { raDeg: 132.993, decDeg: -6.163 },
};

const WGCCRE_MERIDIAN_TERMS: Record<string, { w0: number; w1: number }> = {
  sun: { w0: 84.176, w1: 14.1844 },
  mercury: { w0: 329.5988, w1: 6.1385108 },
  venus: { w0: 160.2, w1: -1.4813688 },
  earth: { w0: 190.147, w1: 360.9856235 },
  moon: { w0: 38.3213, w1: 13.17635815 },
  mars: { w0: 176.63, w1: 350.89198226 },
  jupiter: { w0: 284.95, w1: 870.536 },
  saturn: { w0: 38.9, w1: 810.7939024 },
  uranus: { w0: 203.81, w1: -501.1600928 },
  neptune: { w0: 253.18, w1: 536.3128492 },
  pluto: { w0: 302.695, w1: 56.3625225 },
};

/**
 * Dynamically registers IAU/SPICE pole coordinates and optional prime-meridian rate
 * coefficients for any newly discovered or ingested host planet/dwarf planet.
 */
export function registerBodyRotationalFrame(
  bodyId: string,
  poleRaDeg: number,
  poleDecDeg: number,
  meridian?: { w0: number; w1: number },
): void {
  IAU_PLANET_POLES_J2000[bodyId] = { raDeg: poleRaDeg, decDeg: poleDecDeg };
  if (meridian) {
    WGCCRE_MERIDIAN_TERMS[bodyId] = { w0: meridian.w0, w1: meridian.w1 };
  }
}

/**
 * Transforms a vector from a planet's IAU body-equatorial inertial frame
 * (where +Z is the planet's IAU north pole and +X is the ascending node on ICRF equator)
 * into J2000 (ICRF), and subsequently into standard Z-north ECLIPJ2000.
 */
export function parentEquatorToEclipJ2000Vec(
  parentId: string,
  vEqBody: readonly [number, number, number],
): [number, number, number] {
  const pole = IAU_PLANET_POLES_J2000[parentId];
  if (!pole) {
    return [...vEqBody];
  }

  // SPICE IAU body-equatorial node vector: Rz(alpha0 + 90°) * Rx(90° - delta0)
  const phi = (pole.raDeg + 90) * DEG_TO_RAD;
  const theta = (90 - pole.decDeg) * DEG_TO_RAD;

  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const cosTheta = Math.cos(theta);
  const sinTheta = Math.sin(theta);

  const [x, y, z] = vEqBody;
  const x1 = x;
  const y1 = y * cosTheta - z * sinTheta;
  const z1 = y * sinTheta + z * cosTheta;

  const vJ2000: [number, number, number] = [
    x1 * cosPhi - y1 * sinPhi,
    x1 * sinPhi + y1 * cosPhi,
    z1,
  ];

  return j2000ToEclipJ2000Vec(vJ2000);
}

/**
 * Computes IAU/SPICE prime meridian rotation angle W (degrees) for major bodies
 * using WGCCRE 2015 coefficients W = W0 + W1 * d (where d = days since J2000 TDB).
 */
export function computeIauPrimeMeridianDeg(
  bodyId: string,
  daysSinceJ2000Tdb: number,
  fallbackPeriodHours: number,
): number {
  const coeff = WGCCRE_MERIDIAN_TERMS[bodyId];
  const raw = coeff
    ? coeff.w0 + coeff.w1 * daysSinceJ2000Tdb
    : (daysSinceJ2000Tdb * 24 * 360) / (fallbackPeriodHours || 24);
  return ((raw % 360) + 360) % 360;
}
