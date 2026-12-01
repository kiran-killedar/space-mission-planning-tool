import {
  DEG_TO_RAD,
  RAD_TO_DEG,
  TWO_PI,
  kmToSceneDistance,
  type SatelliteScaleContext,
} from './constants';
import {
  cartesianToSpherical,
  computeLightTimeSeconds,
  threeYUpToEclipJ2000,
  transformStateFrame,
} from './frames';
import {
  DAYS_PER_JULIAN_CENTURY,
  computeAstronomicalTimeSnapshot,
  type AstronomicalTimeSnapshot,
} from './timeEngine';
import type {
  BodyEphemerisState,
  CelestialBodyDescriptor,
  KeplerianElements,
  ScaleMode,
  StateVector,
} from '../types/astronomy';

/**
 * Normalizes an angle in radians to the range [0, 2*PI).
 */
export function normalizeRadians(angle: number): number {
  const mod = angle % TWO_PI;
  return mod < 0 ? mod + TWO_PI : mod;
}

/**
 * Applies J2000 secular orbital rates (per Julian century in TDB) when present,
 * clamping eccentricity to valid elliptical bounds for long-horizon forecasting.
 */
export function resolveSecularElements(
  elements: KeplerianElements,
  daysSinceJ2000Tdb: number,
): KeplerianElements {
  const rates = elements.ratesPerCentury;
  if (!rates) return elements;

  const centuries = daysSinceJ2000Tdb / DAYS_PER_JULIAN_CENTURY;
  // Clamp secular drift evaluation window to ±30 centuries for numerical stability
  const t = Math.max(-30, Math.min(30, centuries));

  const semiMajorAxisKm = Math.max(
    100,
    elements.semiMajorAxisKm + (rates.semiMajorAxisKmPerCy ?? 0) * t,
  );
  const eccentricity = Math.min(
    Math.max(elements.eccentricity + (rates.eccentricityPerCy ?? 0) * t, 0),
    0.9995,
  );

  return {
    ...elements,
    semiMajorAxisKm,
    eccentricity,
    inclinationDeg: elements.inclinationDeg + (rates.inclinationDegPerCy ?? 0) * t,
    ascendingNodeDeg: elements.ascendingNodeDeg + (rates.ascendingNodeDegPerCy ?? 0) * t,
    argPeriapsisDeg: elements.argPeriapsisDeg + (rates.argPeriapsisDegPerCy ?? 0) * t,
  };
}

/**
 * Solves Kepler's Equation M = E - e * sin(E) for eccentric anomaly E
 * using Halley/Newton-Raphson iteration with Danby starting guess for
 * guaranteed convergence across circular to near-parabolic (e <= 0.9999) comet orbits.
 */
export function solveEccentricAnomaly(meanAnomalyRad: number, eccentricity: number): number {
  const e = Math.min(Math.max(eccentricity, 0), 0.9999);
  let M = normalizeRadians(meanAnomalyRad);
  if (M > Math.PI) M -= TWO_PI;

  let E =
    e > 0.85 && Math.abs(M) < 0.35
      ? Math.sign(M || 1) * Math.cbrt(6 * Math.abs(M) + 1e-9)
      : M + Math.sign(Math.sin(M)) * 0.85 * e;

  for (let iter = 0; iter < 16; iter++) {
    const sinE = Math.sin(E);
    const cosE = Math.cos(E);
    const f = E - e * sinE - M;
    const f1 = 1 - e * cosE;
    const f2 = e * sinE;
    // Halley's third-order step prevents divergence near e -> 1
    const delta = f / (f1 - (f * f2) / (2 * f1));
    E -= delta;
    if (Math.abs(delta) < 1e-11) {
      break;
    }
  }
  return normalizeRadians(E);
}

export interface OrbitalSampleKm {
  positionKm: [number, number, number];
  distanceKm: number;
  speedKmS: number;
  trueAnomalyDeg: number;
}

/**
 * Evaluates a Keplerian orbit at a given eccentric anomaly E (in radians)
 * and returns Y-up Three.js ecliptic coordinates in kilometers.
 */
export function evaluateOrbitAtEccentricAnomaly(
  elements: KeplerianElements,
  eccentricAnomalyRad: number,
): OrbitalSampleKm {
  const e = Math.min(Math.max(elements.eccentricity, 0), 0.9999);
  const a = elements.semiMajorAxisKm;

  const cosE = Math.cos(eccentricAnomalyRad);
  const sinE = Math.sin(eccentricAnomalyRad);

  const sinNu = (Math.sqrt(1 - e * e) * sinE) / (1 - e * cosE);
  const cosNu = (cosE - e) / (1 - e * cosE);
  const nu = Math.atan2(sinNu, cosNu);

  const r = a * (1 - e * cosE);

  const xOrb = r * cosNu;
  const yOrb = r * sinNu;

  const i = elements.inclinationDeg * DEG_TO_RAD;
  const omega = elements.argPeriapsisDeg * DEG_TO_RAD;
  const bigOmega = elements.ascendingNodeDeg * DEG_TO_RAD;

  const cosO = Math.cos(bigOmega);
  const sinO = Math.sin(bigOmega);
  const cosW = Math.cos(omega);
  const sinW = Math.sin(omega);
  const cosI = Math.cos(i);
  const sinI = Math.sin(i);

  const px = cosO * cosW - sinO * sinW * cosI;
  const py = sinO * cosW + cosO * sinW * cosI;
  const pz = sinW * sinI;

  const qx = -cosO * sinW - sinO * cosW * cosI;
  const qy = -sinO * sinW + cosO * cosW * cosI;
  const qz = cosW * sinI;

  const xEcl = px * xOrb + qx * yOrb;
  const yEcl = py * xOrb + qy * yOrb;
  const zEcl = pz * xOrb + qz * yOrb;

  const periodSec = Math.max(elements.orbitalPeriodDays, 0.001) * 86_400;
  const meanMotionS = TWO_PI / periodSec;
  const mu = meanMotionS * meanMotionS * a * a * a;
  const speedKmS = Math.sqrt(Math.max(0, mu * (2 / Math.max(r, 1) - 1 / a)));

  return {
    positionKm: [xEcl, zEcl, -yEcl],
    distanceKm: r,
    speedKmS,
    trueAnomalyDeg: normalizeRadians(nu) * RAD_TO_DEG,
  };
}

/**
 * Propagates a Keplerian orbit using exact days since J2000.0 in TDB
 * (Barycentric Dynamical Time), incorporating secular precession rates.
 */
export function propagateKeplerianAtTdb(
  elements: KeplerianElements,
  daysSinceJ2000Tdb: number,
): OrbitalSampleKm {
  const effectiveElements = resolveSecularElements(elements, daysSinceJ2000Tdb);
  const periodDays = Math.max(effectiveElements.orbitalPeriodDays, 0.0001);
  const meanMotionPerDay = TWO_PI / periodDays;
  const meanAnomalyRad =
    effectiveElements.meanAnomalyJ2000Deg * DEG_TO_RAD +
    meanMotionPerDay * daysSinceJ2000Tdb;

  const E = solveEccentricAnomaly(meanAnomalyRad, effectiveElements.eccentricity);
  return evaluateOrbitAtEccentricAnomaly(effectiveElements, E);
}

/**
 * Propagates a Keplerian orbit to a specific UTC timestamp (in milliseconds),
 * converting UTC -> TT -> TDB via the astronomical time engine.
 */
export function propagateKeplerianOrbit(
  elements: KeplerianElements,
  epochMs: number,
): OrbitalSampleKm {
  const timeSnapshot = computeAstronomicalTimeSnapshot(epochMs);
  return propagateKeplerianAtTdb(elements, timeSnapshot.daysSinceJ2000Tdb);
}

/**
 * Converts a local orbital position vector in km into scene-space coordinates
 * centered on the parent body, preserving exact orbital alignment in both
 * schematic and realistic scale modes.
 */
export function localKmToSceneVector(
  localKm: [number, number, number],
  scaleMode: ScaleMode,
  isSatelliteOrbit: boolean,
  satContext?: SatelliteScaleContext,
): [number, number, number] {
  const [x, y, z] = localKm;
  const distKm = Math.hypot(x, y, z);
  if (distKm < 1e-6) return [0, 0, 0];

  const scaledDist = kmToSceneDistance(distKm, scaleMode, isSatelliteOrbit, satContext);
  const factor = scaledDist / distKm;
  return [x * factor, y * factor, z * factor];
}

/**
 * Generates closed-loop scene-space points along a body's orbit relative to its parent
 * at a given J2000 TDB day offset (capturing secular orbital precession when zooming across centuries).
 */
export function sampleOrbitScenePoints(
  elements: KeplerianElements,
  scaleMode: ScaleMode,
  isSatelliteOrbit: boolean,
  segments = 192,
  daysSinceJ2000Tdb = 0,
): [number, number, number][] {
  const effective = resolveSecularElements(elements, daysSinceJ2000Tdb);
  const points: [number, number, number][] = [];
  for (let s = 0; s <= segments; s++) {
    const E = (s / segments) * TWO_PI;
    const sample = evaluateOrbitAtEccentricAnomaly(effective, E);
    points.push(localKmToSceneVector(sample.positionKm, scaleMode, isSatelliteOrbit));
  }
  return points;
}

/**
 * Computes full heliocentric & local ephemeris state for every body in a catalog
 * driven by either an AstronomicalTimeSnapshot (from SimulationClock) or a UTC epochMs.
 */
export function computeSystemEphemeris(
  bodies: readonly CelestialBodyDescriptor[],
  timeOrEpochMs: number | AstronomicalTimeSnapshot,
): Map<string, BodyEphemerisState> {
  const daysSinceJ2000Tdb =
    typeof timeOrEpochMs === 'number'
      ? computeAstronomicalTimeSnapshot(timeOrEpochMs).daysSinceJ2000Tdb
      : timeOrEpochMs.daysSinceJ2000Tdb;

  const byId = new Map<string, CelestialBodyDescriptor>();
  for (const body of bodies) {
    byId.set(body.id, body);
  }

  const states = new Map<string, BodyEphemerisState>();

  const resolve = (id: string, visiting = new Set<string>()): BodyEphemerisState => {
    const existing = states.get(id);
    if (existing) return existing;

    const body = byId.get(id);
    if (!body) {
      throw new Error(`Unknown celestial body ID "${id}" in ephemeris computation.`);
    }
    if (visiting.has(id)) {
      throw new Error(`Circular parent hierarchy detected for body "${id}".`);
    }
    visiting.add(id);

    let localPos: [number, number, number] = [0, 0, 0];
    let orbitalSpeedKmS = 0;
    let parentDistanceKm = 0;
    let trueAnomalyDeg = 0;

    if (body.orbit) {
      const sample = propagateKeplerianAtTdb(body.orbit, daysSinceJ2000Tdb);
      localPos = sample.positionKm;
      orbitalSpeedKmS = sample.speedKmS;
      parentDistanceKm = sample.distanceKm;
      trueAnomalyDeg = sample.trueAnomalyDeg;
    }

    let helioPos: [number, number, number] = [...localPos];
    if (body.parentId && byId.has(body.parentId)) {
      const parentState = resolve(body.parentId, visiting);
      helioPos = [
        parentState.heliocentricPositionKm[0] + localPos[0],
        parentState.heliocentricPositionKm[1] + localPos[1],
        parentState.heliocentricPositionKm[2] + localPos[2],
      ];
    }

    const helioDist = Math.hypot(helioPos[0], helioPos[1], helioPos[2]);
    const eclipState: StateVector = {
      positionKm: threeYUpToEclipJ2000(helioPos),
      velocityKmS: [0, 0, 0],
      frame: 'ECLIPJ2000',
    };
    const eqState = transformStateFrame(eclipState, 'J2000');

    const state: BodyEphemerisState = {
      id: body.id,
      naifId: body.naifId,
      ephemerisSource: 'KEPLER-SECULAR-TDB',
      localPositionKm: localPos,
      localVelocityKmS: [0, 0, 0],
      heliocentricPositionKm: helioPos,
      heliocentricVelocityKmS: [0, 0, 0],
      barycentricPositionKm: helioPos,
      barycentricVelocityKmS: [0, 0, 0],
      stateVector: eclipState,
      eclipticCoords: cartesianToSpherical(eclipState.positionKm),
      equatorialCoords: cartesianToSpherical(eqState.positionKm),
      orbitalSpeedKmS,
      parentDistanceKm,
      heliocentricDistanceKm: helioDist,
      barycentricDistanceKm: helioDist,
      lightTimeSeconds: computeLightTimeSeconds(helioDist),
      trueAnomalyDeg,
    };
    states.set(id, state);
    return state;
  };

  for (const body of bodies) {
    resolve(body.id);
  }

  return states;
}
