import { DEG_TO_RAD, MS_PER_DAY } from './constants';
import { computeIauPrimeMeridianDeg } from './frames';
import type { ScientificEphemerisEngine } from './ephemerisEngine';
import { localKmToSceneVector } from './kepler';
import { buildSatelliteScaleContext } from './solarSystemGenerator';
import type {
  CelestialBodyDescriptor,
  MissionEvent,
  MissionProfile,
  ScaleMode,
  TrajectoryWaypoint,
} from '../types/astronomy';

export type DynamicMissionPhase =
  | 'Pre-Launch'
  | 'Active Operations'
  | 'Historical (Completed)';

export interface MissionTimelineStatus {
  phase: DynamicMissionPhase;
  elapsedDaysSinceLaunch: number;
  lastEvent: MissionEvent | null;
  nextEvent: MissionEvent | null;
}

/**
 * Computes time-dependent mission phase, elapsed mission duration, and
 * surrounding chronological events for any simulation epochMs.
 */
export function evaluateMissionTimeline(
  mission: MissionProfile,
  epochMs: number,
): MissionTimelineStatus {
  const sorted = [...mission.events].sort((a, b) => a.epochMs - b.epochMs);
  let lastEvent: MissionEvent | null = null;
  let nextEvent: MissionEvent | null = null;

  for (const ev of sorted) {
    if (ev.epochMs <= epochMs) {
      lastEvent = ev;
    } else if (!nextEvent) {
      nextEvent = ev;
    }
  }

  let phase: DynamicMissionPhase = 'Active Operations';
  if (epochMs < mission.launchEpochMs) {
    phase = 'Pre-Launch';
  } else if (mission.endEpochMs !== undefined && epochMs > mission.endEpochMs) {
    phase = 'Historical (Completed)';
  }

  return {
    phase,
    elapsedDaysSinceLaunch: (epochMs - mission.launchEpochMs) / MS_PER_DAY,
    lastEvent,
    nextEvent,
  };
}

/**
 * Evaluates a deep-space probe's position and velocity along multi-segment
 * Catmull-Rom trajectory waypoints in Three.js Y-up ECLIPJ2000 coordinates.
 */
export function evaluateWaypointTrajectory(
  waypoints: readonly TrajectoryWaypoint[],
  epochMs: number,
): {
  positionKm: [number, number, number];
  velocityKmS: [number, number, number];
  distanceKm: number;
  speedKmS: number;
} {
  if (waypoints.length === 0) {
    return { positionKm: [0, 0, 0], velocityKmS: [0, 0, 0], distanceKm: 0, speedKmS: 0 };
  }
  if (waypoints.length === 1 || epochMs <= waypoints[0].epochMs) {
    const p = waypoints[0].positionKm;
    return {
      positionKm: [...p],
      velocityKmS: [0, 0, 0],
      distanceKm: Math.hypot(...p),
      speedKmS: 0,
    };
  }

  const last = waypoints[waypoints.length - 1];
  if (epochMs >= last.epochMs) {
    // Extrapolate smoothly along terminal cruise vector
    const prev = waypoints[waypoints.length - 2];
    const dtSec = Math.max((last.epochMs - prev.epochMs) / 1000, 1);
    const vx = (last.positionKm[0] - prev.positionKm[0]) / dtSec;
    const vy = (last.positionKm[1] - prev.positionKm[1]) / dtSec;
    const vz = (last.positionKm[2] - prev.positionKm[2]) / dtSec;
    const extraSec = (epochMs - last.epochMs) / 1000;
    const pos: [number, number, number] = [
      last.positionKm[0] + vx * extraSec,
      last.positionKm[1] + vy * extraSec,
      last.positionKm[2] + vz * extraSec,
    ];
    return {
      positionKm: pos,
      velocityKmS: [vx, vy, vz],
      distanceKm: Math.hypot(...pos),
      speedKmS: Math.hypot(vx, vy, vz),
    };
  }

  // Locate bracketing interval [i, i + 1]
  let idx = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    if (epochMs >= waypoints[i].epochMs && epochMs <= waypoints[i + 1].epochMs) {
      idx = i;
      break;
    }
  }

  const p0 = waypoints[Math.max(0, idx - 1)];
  const p1 = waypoints[idx];
  const p2 = waypoints[idx + 1];
  const p3 = waypoints[Math.min(waypoints.length - 1, idx + 2)];

  const spanMs = Math.max(p2.epochMs - p1.epochMs, 1);
  const t = (epochMs - p1.epochMs) / spanMs;
  const t2 = t * t;
  const t3 = t2 * t;
  const dtSec = spanMs / 1000;

  const pos: [number, number, number] = [0, 0, 0];
  const vel: [number, number, number] = [0, 0, 0];

  // Centripetal-like Catmull-Rom spline with analytic derivative for velocity
  for (let axis = 0; axis < 3; axis++) {
    const v0 = p0.positionKm[axis];
    const v1 = p1.positionKm[axis];
    const v2 = p2.positionKm[axis];
    const v3 = p3.positionKm[axis];

    const a = 2 * v1;
    const b = -v0 + v2;
    const c = 2 * v0 - 5 * v1 + 4 * v2 - v3;
    const d = -v0 + 3 * v1 - 3 * v2 + v3;

    pos[axis] = 0.5 * (a + b * t + c * t2 + d * t3);
    vel[axis] = (0.5 * (b + 2 * c * t + 3 * d * t2)) / dtSec;
  }

  return {
    positionKm: pos,
    velocityKmS: vel,
    distanceKm: Math.hypot(...pos),
    speedKmS: Math.hypot(...vel),
  };
}

/**
 * Computes the body-fixed surface-locked position (in km and scene units) for a
 * planetary Lander or Rover rotating with its host planet or moon.
 */
export function computeSurfaceAnchorLocalKm(
  craft: CelestialBodyDescriptor,
  hostBody: CelestialBodyDescriptor,
  daysSinceJ2000Tdb: number,
): [number, number, number] {
  const anchor = craft.mission?.surfaceAnchor;
  if (!anchor) return [0, 0, 0];

  const rKm = hostBody.physical.radiusKm + (anchor.elevationKm ?? 0.5);
  const lat = anchor.latDeg * DEG_TO_RAD;
  const rotHours = hostBody.physical.rotationPeriodHours || 24;
  const wDeg = computeIauPrimeMeridianDeg(hostBody.id, daysSinceJ2000Tdb, rotHours);
  const lon = (anchor.lonDeg + wDeg) * DEG_TO_RAD;

  // Local body-fixed position rotated around Y (accounting for host axial tilt around Z)
  const xLocal = rKm * Math.cos(lat) * Math.cos(lon);
  const yLocal = rKm * Math.sin(lat);
  const zLocal = -rKm * Math.cos(lat) * Math.sin(lon);

  const tilt = hostBody.physical.axialTiltDeg * DEG_TO_RAD;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  return [
    xLocal * cosT - yLocal * sinT,
    xLocal * sinT + yLocal * cosT,
    zLocal,
  ];
}

export interface SpacecraftTrajectoryArcs {
  historyScene: [number, number, number][];
  futureScene: [number, number, number][];
}

/**
 * Generates separate Orbital History (past) and Future Trajectory Projection (forward)
 * point arrays in scene space for any spacecraft, satellite, telescope, or probe.
 */
export function generateSpacecraftHistoryAndFutureArcs(params: {
  craft: CelestialBodyDescriptor;
  parentBody?: CelestialBodyDescriptor;
  engine: ScientificEphemerisEngine;
  daysSinceJ2000Tdb: number;
  scaleMode: ScaleMode;
  segmentsPerArc?: number;
}): SpacecraftTrajectoryArcs {
  const {
    craft,
    parentBody,
    engine,
    daysSinceJ2000Tdb,
    scaleMode,
    segmentsPerArc = 72,
  } = params;

  // Landers & Rovers sit on the surface; no orbital arc needed
  if (craft.mission?.surfaceAnchor) {
    return { historyScene: [], futureScene: [] };
  }

  const isSatelliteOrbit = craft.parentId !== null && craft.parentId !== 'sun';
  const satContext = buildSatelliteScaleContext(craft, parentBody, scaleMode);

  // Determine natural trajectory lookback/lookahead window
  let historyDays = 180;
  let futureDays = 180;

  if (craft.mission?.waypoints && craft.mission.waypoints.length >= 2) {
    const firstMs = craft.mission.waypoints[0].epochMs;
    const lastMs = craft.mission.waypoints[craft.mission.waypoints.length - 1].epochMs;
    const totalSpanDays = Math.max((lastMs - firstMs) / MS_PER_DAY, 365);
    historyDays = totalSpanDays * 0.45;
    futureDays = totalSpanDays * 0.45;
  } else if (craft.orbit) {
    historyDays = craft.orbit.orbitalPeriodDays * 0.5;
    futureDays = craft.orbit.orbitalPeriodDays * 0.5;
  }

  const historyScene: [number, number, number][] = [];
  const futureScene: [number, number, number][] = [];

  for (let i = 0; i <= segmentsPerArc; i++) {
    const frac = i / segmentsPerArc;
    const tHist = daysSinceJ2000Tdb - (1 - frac) * historyDays;
    const sHist = engine.evaluateLocal(craft, tHist);
    historyScene.push(
      localKmToSceneVector(sHist.positionKm, scaleMode, isSatelliteOrbit, satContext),
    );

    const tFut = daysSinceJ2000Tdb + frac * futureDays;
    const sFut = engine.evaluateLocal(craft, tFut);
    futureScene.push(
      localKmToSceneVector(sFut.positionKm, scaleMode, isSatelliteOrbit, satContext),
    );
  }

  return { historyScene, futureScene };
}

/**
 * Generates a Walker-Delta navigation satellite constellation (e.g. GPS 24/6/1)
 * around a host planet with evenly spaced orbital planes and phase offsets.
 */
export function generateNavigationConstellation(params: {
  constellationName: string;
  idPrefix: string;
  parentId?: string;
  planes: number;
  satsPerPlane: number;
  semiMajorAxisKm: number;
  inclinationDeg: number;
  orbitalPeriodDays: number;
  launchDateIso: string;
  agency: string;
  accentHex?: string;
}): CelestialBodyDescriptor[] {
  const {
    constellationName,
    idPrefix,
    parentId = 'earth',
    planes,
    satsPerPlane,
    semiMajorAxisKm,
    inclinationDeg,
    orbitalPeriodDays,
    launchDateIso,
    agency,
    accentHex = '#34d399',
  } = params;

  const launchMs = Date.parse(launchDateIso) || Date.UTC(2018, 11, 23);
  const results: CelestialBodyDescriptor[] = [];

  for (let p = 0; p < planes; p++) {
    const planeLetter = String.fromCharCode(65 + p);
    const raanDeg = (p * 360) / planes;

    for (let s = 0; s < satsPerPlane; s++) {
      const satNum = p * satsPerPlane + s + 1;
      const meanAnom = ((s * 360) / satsPerPlane + p * 15) % 360;
      const id = `${idPrefix}-${planeLetter.toLowerCase()}${s + 1}`;

      results.push({
        id,
        naifId: -(90_000 + satNum),
        name: `${constellationName} ${planeLetter}${s + 1}`,
        designation: `${constellationName.toUpperCase()} // PLANE ${planeLetter} MEO`,
        category: 'artificial_satellite',
        classification: 'Navigation Constellation',
        ephemerisSource: 'KEPLER-SECULAR-TDB',
        renderKind: 'spacecraft',
        renderTier: 'hero',
        parentId,
        tagline: `Medium Earth Orbit navigation satellite in ${constellationName} Plane ${planeLetter}`,
        description: `Provides global L-band timing and trilateration signals from ${Math.round(semiMajorAxisKm - 6371).toLocaleString('en-US')} km altitude.`,
        accentHex,
        physical: {
          radiusKm: 0.004,
          massKg: 2_160,
          gravityMs2: 0,
          meanTempK: 275,
          rotationPeriodHours: orbitalPeriodDays * 24,
          axialTiltDeg: 0,
          albedo: 0.45,
        },
        orbit: {
          semiMajorAxisKm,
          eccentricity: 0.002,
          inclinationDeg,
          ascendingNodeDeg: raanDeg,
          argPeriapsisDeg: 0,
          meanAnomalyJ2000Deg: meanAnom,
          orbitalPeriodDays,
          referencePlane: 'parent_equator',
        },
        surface: {
          primaryColor: '#e2e8f0',
          secondaryColor: accentHex,
          accentColor: '#38bdf8',
          deepColor: '#1e293b',
          noiseScale: 1,
          banding: 0,
          craterDensity: 0,
          oceanSpecular: 0.5,
          cloudCover: 0,
          emissiveStrength: 0.25,
        },
        mission: {
          missionType: 'Navigation Constellation',
          status: 'Active',
          agency,
          launchDateIso,
          launchEpochMs: launchMs,
          launchSite: 'Cape Canaveral SLC-40',
          launchVehicle: 'Falcon 9 / Delta IV',
          constellationPlane: `Plane ${planeLetter} (RAAN ${raanDeg.toFixed(0)}°)`,
          events: [
            {
              id: `${id}-launch`,
              title: 'MEO Constellation Insertion',
              epochIso: launchDateIso,
              epochMs: launchMs,
              kind: 'launch',
              description: `Operational deployment into ${constellationName} orbital Plane ${planeLetter}.`,
              targetBodyId: parentId,
            },
          ],
        },
        discovery: {
          discoveredBy: agency,
          discoveryYear: new Date(launchMs).getUTCFullYear(),
          discoverySite: 'Cape Canaveral Space Force Station',
          discoveryMethod: 'MEO Constellation Deployment',
        },
        references: [
          {
            title: `${constellationName} Interface Control & MEO Ephemeris`,
            source: agency,
            year: 2024,
            identifier: `${idPrefix.toUpperCase()}-${planeLetter}${s + 1}`,
          },
        ],
      });
    }
  }

  return results;
}
