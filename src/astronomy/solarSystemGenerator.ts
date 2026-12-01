import {
  AU_IN_KM,
  RAD_TO_DEG,
  kmToSceneRadius,
  type SatelliteScaleContext,
} from './constants';
import { ScientificEphemerisEngine } from './ephemerisEngine';
import { localKmToSceneVector } from './kepler';
import type { AstronomicalTimeSnapshot } from './timeEngine';
import type {
  BodyEphemerisState,
  CelestialBodyDescriptor,
  CoordinateOrigin,
  ReferenceFrame,
  ScaleMode,
} from '../types/astronomy';

/**
 * Canonical 32-body Solar System core set (Sun, 8 planets, and 23 major moons).
 */
export const REQUIRED_SOLAR_SYSTEM_IDS = [
  'sun',
  'mercury',
  'venus',
  'earth',
  'moon',
  'mars',
  'phobos',
  'deimos',
  'jupiter',
  'io',
  'europa',
  'ganymede',
  'callisto',
  'saturn',
  'mimas',
  'enceladus',
  'tethys',
  'dione',
  'rhea',
  'titan',
  'iapetus',
  'uranus',
  'miranda',
  'ariel',
  'umbriel',
  'titania',
  'oberon',
  'neptune',
  'triton',
  'nereid',
  'proteus',
  'larissa',
] as const;

export interface DerivedBodyMetadata {
  massEarthUnits: number;
  meanDensityGCm3: number;
  escapeVelocityKmS: number;
  perihelionKm: number | null;
  aphelionKm: number | null;
  orbitalPeriodYears: number | null;
  inclinationDeg: number | null;
  semiMajorAxisAu: number | null;
}

const EARTH_MASS_KG = 5.97237e24;
const GRAVITATIONAL_CONSTANT = 6.6743e-11; // m^3 kg^-1 s^-2

/**
 * Computes derived astrophysical and orbital metadata for any celestial body.
 */
export function computeBodyMetadata(body: CelestialBodyDescriptor): DerivedBodyMetadata {
  const radiusM = body.physical.radiusKm * 1000;
  const volumeCm3 = (4 / 3) * Math.PI * Math.pow(body.physical.radiusKm * 100_000, 3);
  const meanDensityGCm3 =
    volumeCm3 > 0 ? (body.physical.massKg * 1000) / volumeCm3 : 0;

  const escapeVelocityKmS =
    radiusM > 0
      ? Math.sqrt((2 * GRAVITATIONAL_CONSTANT * body.physical.massKg) / radiusM) / 1000
      : 0;

  const orbit = body.orbit;
  const perihelionKm = orbit ? orbit.semiMajorAxisKm * (1 - orbit.eccentricity) : null;
  const aphelionKm = orbit ? orbit.semiMajorAxisKm * (1 + orbit.eccentricity) : null;
  const orbitalPeriodYears = orbit ? orbit.orbitalPeriodDays / 365.25636 : null;

  return {
    massEarthUnits: body.physical.massKg / EARTH_MASS_KG,
    meanDensityGCm3,
    escapeVelocityKmS,
    perihelionKm,
    aphelionKm,
    orbitalPeriodYears,
    inclinationDeg: orbit ? orbit.inclinationDeg : null,
    semiMajorAxisAu: orbit ? orbit.semiMajorAxisKm / AU_IN_KM : null,
  };
}

/**
 * Builds parent-normalized schematic scaling context for moons and artificial satellites
 * so tight inner moons stay cleanly outside host planets and planetary ring systems.
 */
export function buildSatelliteScaleContext(
  body: CelestialBodyDescriptor,
  parentBody: CelestialBodyDescriptor | undefined,
  scaleMode: ScaleMode,
): SatelliteScaleContext | undefined {
  if (!parentBody || body.parentId === null || body.parentId === 'sun') {
    return undefined;
  }
  const parentSceneRadius = kmToSceneRadius(
    parentBody.physical.radiusKm,
    scaleMode,
    parentBody.category,
    parentBody.schematicRadiusScale ?? 1,
  );
  return {
    parentRadiusKm: parentBody.physical.radiusKm,
    parentSceneRadius,
    parentHasRings: Boolean(parentBody.rings),
    ringOuterRatio: parentBody.rings?.outerRadiusRatio,
  };
}

/**
 * Generates an ephemeris-exact orbit path around the body's parent by evaluating
 * the ScientificEphemerisEngine over one complete sidereal orbital period centered on
 * `daysSinceJ2000Tdb`. Guarantees the body sits directly on its rendered orbit path
 * at every epoch.
 */
export function generateEphemerisOrbitPathScene(
  engine: ScientificEphemerisEngine,
  body: CelestialBodyDescriptor,
  daysSinceJ2000Tdb: number,
  scaleMode: ScaleMode,
  segments = 192,
  satContext?: SatelliteScaleContext,
): [number, number, number][] {
  if (!body.orbit) return [];

  const periodDays = Math.max(body.orbit.orbitalPeriodDays, 0.001);
  const isSatelliteOrbit = body.parentId !== null && body.parentId !== 'sun';
  const points: [number, number, number][] = [];

  for (let i = 0; i <= segments; i++) {
    // Sweep [-P/2, +P/2] around current epoch so i = segments/2 hits exact current position
    const frac = i / segments - 0.5;
    const sampleTdb = daysSinceJ2000Tdb + frac * periodDays;
    const sample = engine.evaluateLocal(body, sampleTdb);
    points.push(localKmToSceneVector(sample.positionKm, scaleMode, isSatelliteOrbit, satContext));
  }

  return points;
}

/**
 * Computes the instantaneous osculating orbital inclination (degrees) relative to
 * the ecliptic plane from position r and velocity v vectors (h = r x v).
 */
export function computeInstantaneousInclinationDeg(
  localPosYUpKm: readonly [number, number, number],
  localVelYUpKmS: readonly [number, number, number],
): number {
  const [rx, ry, rz] = localPosYUpKm;
  const [vx, vy, vz] = localVelYUpKmS;
  const hx = ry * vz - rz * vy;
  const hy = rz * vx - rx * vz;
  const hz = rx * vy - ry * vx;
  const hMag = Math.hypot(hx, hy, hz);
  if (hMag < 1e-9) return 0;
  return Math.acos(Math.min(Math.max(hy / hMag, -1), 1)) * RAD_TO_DEG;
}

export interface GeneratedSolarSystemSnapshot {
  timeSnapshot: AstronomicalTimeSnapshot;
  states: Map<string, BodyEphemerisState>;
  orbitPathsScene: Map<string, [number, number, number][]>;
}

/**
 * Generates the complete Solar System snapshot (positions, velocities, inclinations,
 * metadata, and orbit paths) directly from the ScientificEphemerisEngine.
 */
export function generateSolarSystemSnapshot(params: {
  engine: ScientificEphemerisEngine;
  bodies: readonly CelestialBodyDescriptor[];
  timeSnapshot: AstronomicalTimeSnapshot;
  scaleMode: ScaleMode;
  origin?: CoordinateOrigin;
  frame?: ReferenceFrame;
  orbitSegments?: number;
}): GeneratedSolarSystemSnapshot {
  const {
    engine,
    bodies,
    timeSnapshot,
    scaleMode,
    origin = 'heliocentric',
    frame = 'ECLIPJ2000',
    orbitSegments = 192,
  } = params;

  const states = engine.computeSystemState(bodies, timeSnapshot, { origin, frame });
  const orbitPathsScene = new Map<string, [number, number, number][]>();
  const byId = new Map(bodies.map((b) => [b.id, b]));

  for (const body of bodies) {
    if (body.orbit && body.renderTier !== 'instanced') {
      const satContext = buildSatelliteScaleContext(
        body,
        body.parentId ? byId.get(body.parentId) : undefined,
        scaleMode,
      );
      orbitPathsScene.set(
        body.id,
        generateEphemerisOrbitPathScene(
          engine,
          body,
          timeSnapshot.daysSinceJ2000Tdb,
          scaleMode,
          orbitSegments,
          satContext,
        ),
      );
    }
  }

  return {
    timeSnapshot,
    states,
    orbitPathsScene,
  };
}

