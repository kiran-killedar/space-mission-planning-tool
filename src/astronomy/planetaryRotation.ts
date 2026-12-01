import { AU_IN_KM, DEG_TO_RAD, RAD_TO_DEG } from './constants';
import {
  IAU_PLANET_POLES_J2000,
  computeIauPrimeMeridianDeg,
  eclipJ2000ToThreeYUp,
  parentEquatorToEclipJ2000Vec,
} from './frames';
import type { CelestialBodyDescriptor } from '../types/astronomy';

/** Total Solar Irradiance at 1 AU in W/m^2 (IAU 2015 / SORCE). */
export const SOLAR_CONSTANT_WM2 = 1361.0;

export interface PlanetaryIlluminationState {
  /** Planet north rotational pole unit vector in Three.js Y-up ECLIPJ2000. */
  spinAxisYUp: [number, number, number];
  /** True axial obliquity relative to the ecliptic normal in degrees. */
  eclipticObliquityDeg: number;
  /** Instantaneous IAU prime meridian rotation W in degrees [0, 360). */
  primeMeridianDeg: number;
  /** True subsolar latitude (solar declination on planet equator) in degrees [-90, +90]. */
  subsolarLatitudeDeg: number;
  /** True subsolar planetographic longitude in degrees [0, 360). */
  subsolarLongitudeDeg: number;
  /** Orbital seasonal solar longitude L_s in degrees [0, 360) where 0=Vernal Equinox, 90=Summer Solstice. */
  solarLongitudeLsDeg: number;
  /** Human-readable seasonal phase label for northern / southern hemispheres. */
  seasonLabel: string;
  /** Solar irradiance at body's instantaneous heliocentric distance (W/m^2). */
  solarIrradianceWm2: number;
  /** Polar illumination regime at current epoch. */
  polarIllumination: 'North Polar Day' | 'South Polar Day' | 'Equinoctial Transition';
  /** Illuminated disk fraction [0..1] when observer position is supplied. */
  illuminatedFraction: number;
}

function normalizeVec3(v: readonly [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-12) return [0, 1, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

/**
 * Returns a body's true rotational north-pole unit vector in Three.js Y-up ECLIPJ2000
 * coordinates using IAU WGCCRE pole coordinates when defined, or fallback obliquity.
 */
export function getSpinAxisWorldYUp(
  body: CelestialBodyDescriptor,
): [number, number, number] {
  if (IAU_PLANET_POLES_J2000[body.id]) {
    const eclip = parentEquatorToEclipJ2000Vec(body.id, [0, 0, 1]);
    return normalizeVec3(eclipJ2000ToThreeYUp(eclip));
  }
  const tiltRad = body.physical.axialTiltDeg * DEG_TO_RAD;
  return normalizeVec3([-Math.sin(tiltRad), Math.cos(tiltRad), 0]);
}

/**
 * Computes the signed local Three.js Y-spin angle (radians) matching WGCCRE W(d)
 * without double-negating retrograde rotation on >90 deg fallback tilted axes.
 */
export function computeLocalSpinAngleRad(
  body: CelestialBodyDescriptor,
  daysSinceJ2000Tdb: number,
): number {
  const rotHours = body.physical.rotationPeriodHours || 24;
  const wDeg = computeIauPrimeMeridianDeg(body.id, daysSinceJ2000Tdb, rotHours);

  if (IAU_PLANET_POLES_J2000[body.id]) {
    // IAU pole vector directly sets the WGCCRE +Z north pole, so W increases/decreases naturally.
    return wDeg * DEG_TO_RAD;
  }

  const signedDeg =
    body.physical.axialTiltDeg > 90 && rotHours < 0 ? -wDeg : wDeg;
  return signedDeg * DEG_TO_RAD;
}

/**
 * Computes dynamic solar illumination, day/night subsolar point, seasonal L_s,
 * and inverse-square irradiance for any body at any simulation epoch.
 */
export function computePlanetaryIlluminationState(
  body: CelestialBodyDescriptor,
  bodyHelioPosYUpKm: readonly [number, number, number],
  sunHelioPosYUpKm: readonly [number, number, number] = [0, 0, 0],
  daysSinceJ2000Tdb: number,
  observerPosYUpKm?: readonly [number, number, number],
): PlanetaryIlluminationState {
  const spinAxisYUp = getSpinAxisWorldYUp(body);
  const rawAngleDeg =
    Math.acos(Math.min(Math.max(spinAxisYUp[1], -1), 1)) * RAD_TO_DEG;
  const eclipticObliquityDeg =
    IAU_PLANET_POLES_J2000[body.id] && body.physical.rotationPeriodHours < 0
      ? 180 - rawAngleDeg
      : rawAngleDeg;

  const rotHours = body.physical.rotationPeriodHours || 24;
  const primeMeridianDeg = computeIauPrimeMeridianDeg(body.id, daysSinceJ2000Tdb, rotHours);

  // Unit vector pointing from planet center toward the Sun
  const toSunRaw: [number, number, number] = [
    sunHelioPosYUpKm[0] - bodyHelioPosYUpKm[0],
    sunHelioPosYUpKm[1] - bodyHelioPosYUpKm[1],
    sunHelioPosYUpKm[2] - bodyHelioPosYUpKm[2],
  ];
  const sunDistKm = Math.hypot(...toSunRaw);
  const L = normalizeVec3(toSunRaw);

  // sin(delta_sun) = spinAxis . L
  const sinSubsolar =
    sunDistKm > 1
      ? Math.min(
          Math.max(
            spinAxisYUp[0] * L[0] + spinAxisYUp[1] * L[1] + spinAxisYUp[2] * L[2],
            -1,
          ),
          1,
        )
      : 0;
  const subsolarLatitudeDeg = Math.asin(sinSubsolar) * RAD_TO_DEG;

  // Construct an orthonormal equatorial reference basis anchored to the ascending node of the equator
  // on the ecliptic (n_pole x k_ecl = Vernal Equinox direction for Earth).
  const refNodeRaw: [number, number, number] = [-spinAxisYUp[2], 0, spinAxisYUp[0]];
  const refNode: [number, number, number] =
    Math.hypot(...refNodeRaw) > 1e-6 ? normalizeVec3(refNodeRaw) : [1, 0, 0];
  const refOrtho: [number, number, number] = [
    spinAxisYUp[1] * refNode[2] - spinAxisYUp[2] * refNode[1],
    spinAxisYUp[2] * refNode[0] - spinAxisYUp[0] * refNode[2],
    spinAxisYUp[0] * refNode[1] - spinAxisYUp[1] * refNode[0],
  ];

  // Solar longitude along planet's equatorial orbital circle (L_s = 0 at ascending equinox)
  const lProjX = L[0] * refNode[0] + L[1] * refNode[1] + L[2] * refNode[2];
  const lProjY = L[0] * refOrtho[0] + L[1] * refOrtho[1] + L[2] * refOrtho[2];
  const solarAzimuthDeg = ((Math.atan2(lProjY, lProjX) * RAD_TO_DEG) % 360 + 360) % 360;

  // Rotate azimuth from IAU prime-meridian node Q into rotating body-fixed planetographic longitude.
  // For bodies with WGCCRE J2000 poles, W is measured from the IAU equatorial node Q ([1, 0, 0] in body-equatorial frame),
  // whereas seasonal L_s is measured from the ecliptic ascending equinox node.
  let subsolarInertialAzimuthDeg = solarAzimuthDeg;
  if (IAU_PLANET_POLES_J2000[body.id]) {
    const iauX = normalizeVec3(
      eclipJ2000ToThreeYUp(parentEquatorToEclipJ2000Vec(body.id, [1, 0, 0])),
    );
    const iauY = normalizeVec3(
      eclipJ2000ToThreeYUp(parentEquatorToEclipJ2000Vec(body.id, [0, 1, 0])),
    );
    const qx = L[0] * iauX[0] + L[1] * iauX[1] + L[2] * iauX[2];
    const qy = L[0] * iauY[0] + L[1] * iauY[1] + L[2] * iauY[2];
    subsolarInertialAzimuthDeg = ((Math.atan2(qy, qx) * RAD_TO_DEG) % 360 + 360) % 360;
  }

  const subsolarLongitudeDeg =
    ((subsolarInertialAzimuthDeg - primeMeridianDeg) % 360 + 360) % 360;
  const solarLongitudeLsDeg = solarAzimuthDeg;

  let seasonLabel = 'Northern Spring / Southern Autumn';
  if (solarLongitudeLsDeg >= 90 && solarLongitudeLsDeg < 180) {
    seasonLabel = 'Northern Summer / Southern Winter';
  } else if (solarLongitudeLsDeg >= 180 && solarLongitudeLsDeg < 270) {
    seasonLabel = 'Northern Autumn / Southern Spring';
  } else if (solarLongitudeLsDeg >= 270) {
    seasonLabel = 'Northern Winter / Southern Summer';
  }

  let polarIllumination: PlanetaryIlluminationState['polarIllumination'] = 'Equinoctial Transition';
  if (subsolarLatitudeDeg > 1.0) {
    polarIllumination = 'North Polar Day';
  } else if (subsolarLatitudeDeg < -1.0) {
    polarIllumination = 'South Polar Day';
  }

  const sunDistAu = sunDistKm / AU_IN_KM;
  const solarIrradianceWm2 =
    sunDistAu > 1e-3 ? SOLAR_CONSTANT_WM2 / (sunDistAu * sunDistAu) : 0;

  let illuminatedFraction = 0.5;
  if (observerPosYUpKm && sunDistKm > 1) {
    const toObs = normalizeVec3([
      observerPosYUpKm[0] - bodyHelioPosYUpKm[0],
      observerPosYUpKm[1] - bodyHelioPosYUpKm[1],
      observerPosYUpKm[2] - bodyHelioPosYUpKm[2],
    ]);
    const cosPhase = Math.min(
      Math.max(L[0] * toObs[0] + L[1] * toObs[1] + L[2] * toObs[2], -1),
      1,
    );
    illuminatedFraction = 0.5 * (1 + cosPhase);
  }

  return {
    spinAxisYUp,
    eclipticObliquityDeg,
    primeMeridianDeg,
    subsolarLatitudeDeg,
    subsolarLongitudeDeg,
    solarLongitudeLsDeg,
    seasonLabel,
    solarIrradianceWm2,
    polarIllumination,
    illuminatedFraction,
  };
}
