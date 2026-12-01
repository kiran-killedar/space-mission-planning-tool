import { DEG_TO_RAD, J2000_UTC_MS, MS_PER_DAY, RAD_TO_DEG, TWO_PI } from './constants';
import {
  cartesianToSpherical,
  computeLightTimeSeconds,
  eclipJ2000ToThreeYUp,
  parentEquatorToEclipJ2000Vec,
  threeYUpToEclipJ2000,
  transformStateFrame,
} from './frames';
import {
  horizonsStateToThreeYUpEcliptic,
  interpolateHorizonsTable,
  type HorizonsTable,
} from './jplHorizons';
import {
  JPL_STANDISH_PLANETS,
  evaluateElpMoon,
  evaluateStandishPlanet,
} from './jplStandish';
import { evaluateOrbitAtEccentricAnomaly, resolveSecularElements, solveEccentricAnomaly } from './kepler';
import {
  computeSurfaceAnchorLocalKm,
  evaluateWaypointTrajectory,
} from './spacecraftFramework';
import { computeAstronomicalTimeSnapshot, type AstronomicalTimeSnapshot } from './timeEngine';
import type {
  BodyEphemerisState,
  CelestialBodyDescriptor,
  CoordinateOrigin,
  ReferenceFrame,
  StateVector,
} from '../types/astronomy';

/** Sun mass in kg (IAU 2015 nominal solar mass parameter / G). */
export const SUN_MASS_KG = 1.98847e30;

/** Earth / Moon mass ratio: m_Moon / (m_Earth + m_Moon). */
const EARTH_MOON_MASS_RATIO = 1 / 82.3005678;

export interface LocalBodyEphemerisSample {
  source: string;
  positionKm: [number, number, number];
  velocityKmS: [number, number, number];
  distanceKm: number;
  speedKmS: number;
  trueAnomalyDeg: number;
}

export interface IEphemerisProvider {
  readonly name: string;
  supports(body: CelestialBodyDescriptor, daysSinceJ2000Tdb: number): boolean;
  evaluateLocalState(
    body: CelestialBodyDescriptor,
    daysSinceJ2000Tdb: number,
  ): LocalBodyEphemerisSample | null;
}

/**
 * Provider 1: Imported / cached NASA JPL Horizons SPICE-compatible vector tables
 * interpolated via Cubic Hermite splines.
 */
export class HorizonsTableProvider implements IEphemerisProvider {
  public readonly name = 'JPL-HORIZONS-HERMITE';
  private readonly tables = new Map<string, HorizonsTable>();

  public registerTable(table: HorizonsTable): void {
    this.tables.set(table.bodyId, table);
  }

  public removeTable(bodyId: string): boolean {
    return this.tables.delete(bodyId);
  }

  public getTables(): HorizonsTable[] {
    return Array.from(this.tables.values());
  }

  public supports(body: CelestialBodyDescriptor, daysSinceJ2000Tdb: number): boolean {
    const table = this.tables.get(body.id);
    if (!table) return false;
    return interpolateHorizonsTable(table, daysSinceJ2000Tdb) !== null;
  }

  public evaluateLocalState(
    body: CelestialBodyDescriptor,
    daysSinceJ2000Tdb: number,
  ): LocalBodyEphemerisSample | null {
    const table = this.tables.get(body.id);
    if (!table) return null;
    const rawState = interpolateHorizonsTable(table, daysSinceJ2000Tdb);
    if (!rawState) return null;

    const converted = horizonsStateToThreeYUpEcliptic(rawState);
    const distanceKm = Math.hypot(...converted.positionKm);
    const speedKmS = Math.hypot(...converted.velocityKmS);
    const ecl = threeYUpToEclipJ2000(converted.positionKm);
    let lonDeg = Math.atan2(ecl[1], ecl[0]) * RAD_TO_DEG;
    if (lonDeg < 0) lonDeg += 360;

    return {
      source: this.name,
      positionKm: converted.positionKm,
      velocityKmS: converted.velocityKmS,
      distanceKm,
      speedKmS,
      trueAnomalyDeg: lonDeg,
    };
  }
}

/**
 * Provider 2: Analytical NASA JPL Standish Table 2a planetary ephemeris (3000 BC – 3000 AD)
 * with outer-planet perturbation harmonics and Earth-Moon Barycenter lunar reflex correction.
 */
export class JplStandishPlanetProvider implements IEphemerisProvider {
  public readonly name = 'JPL-STANDISH-2A';

  public supports(body: CelestialBodyDescriptor): boolean {
    return body.parentId === 'sun' && body.id in JPL_STANDISH_PLANETS;
  }

  public evaluateLocalState(
    body: CelestialBodyDescriptor,
    daysSinceJ2000Tdb: number,
  ): LocalBodyEphemerisSample | null {
    const record = JPL_STANDISH_PLANETS[body.id];
    if (!record) return null;

    const sample = evaluateStandishPlanet(record, daysSinceJ2000Tdb);

    // For Earth, Standish elements represent the Earth-Moon Barycenter (EMB).
    // Subtract m_Moon/(m_Earth+m_Moon) * r_Moon to recover true geocenter!
    if (body.id === 'earth') {
      const moon = evaluateElpMoon(daysSinceJ2000Tdb);
      const pos: [number, number, number] = [
        sample.positionKm[0] - EARTH_MOON_MASS_RATIO * moon.positionKm[0],
        sample.positionKm[1] - EARTH_MOON_MASS_RATIO * moon.positionKm[1],
        sample.positionKm[2] - EARTH_MOON_MASS_RATIO * moon.positionKm[2],
      ];
      const vel: [number, number, number] = [
        sample.velocityKmS[0] - EARTH_MOON_MASS_RATIO * moon.velocityKmS[0],
        sample.velocityKmS[1] - EARTH_MOON_MASS_RATIO * moon.velocityKmS[1],
        sample.velocityKmS[2] - EARTH_MOON_MASS_RATIO * moon.velocityKmS[2],
      ];
      return {
        source: `${this.name}+EMB`,
        positionKm: pos,
        velocityKmS: vel,
        distanceKm: Math.hypot(...pos),
        speedKmS: Math.hypot(...vel),
        trueAnomalyDeg: sample.trueAnomalyDeg,
      };
    }

    return {
      source: this.name,
      ...sample,
    };
  }
}

/**
 * Provider 3: ELP-2000 / Meeus periodic lunar perturbation series for the Moon.
 */
export class ElpLunarProvider implements IEphemerisProvider {
  public readonly name = 'ELP2000-SERIES';

  public supports(body: CelestialBodyDescriptor): boolean {
    return body.id === 'moon' && body.parentId === 'earth';
  }

  public evaluateLocalState(
    body: CelestialBodyDescriptor,
    daysSinceJ2000Tdb: number,
  ): LocalBodyEphemerisSample | null {
    if (!this.supports(body)) return null;
    const sample = evaluateElpMoon(daysSinceJ2000Tdb);
    return {
      source: this.name,
      ...sample,
    };
  }
}

/**
 * Provider 4: General Keplerian + secular-rate analytical propagator for moons,
 * spacecraft (LRO, Gateway), and dynamically registered custom planets.
 */
export class KeplerianTdbProvider implements IEphemerisProvider {
  public readonly name = 'KEPLER-SECULAR-TDB';

  public supports(body: CelestialBodyDescriptor): boolean {
    return body.orbit !== null;
  }

  public evaluateLocalState(
    body: CelestialBodyDescriptor,
    daysSinceJ2000Tdb: number,
  ): LocalBodyEphemerisSample | null {
    if (!body.orbit) return null;
    const effective = resolveSecularElements(body.orbit, daysSinceJ2000Tdb);
    const periodDays = Math.max(effective.orbitalPeriodDays, 0.0001);
    const meanMotionPerDay = TWO_PI / periodDays;
    const meanAnomalyRad =
      effective.meanAnomalyJ2000Deg * DEG_TO_RAD + meanMotionPerDay * daysSinceJ2000Tdb;
    const E = solveEccentricAnomaly(meanAnomalyRad, effective.eccentricity);
    const sample = evaluateOrbitAtEccentricAnomaly(effective, E);

    // Compute instantaneous tangential velocity via central finite step for exact vector direction
    const dtDays = Math.min(periodDays * 1e-4, 0.01);
    const E2 = solveEccentricAnomaly(
      meanAnomalyRad + meanMotionPerDay * dtDays,
      effective.eccentricity,
    );
    const s2 = evaluateOrbitAtEccentricAnomaly(effective, E2);
    const dtSec = dtDays * 86_400;
    const rawVelYUp: [number, number, number] = [
      (s2.positionKm[0] - sample.positionKm[0]) / dtSec,
      (s2.positionKm[1] - sample.positionKm[1]) / dtSec,
      (s2.positionKm[2] - sample.positionKm[2]) / dtSec,
    ];

    let posYUp = sample.positionKm;
    let velYUp = rawVelYUp;

    if (effective.referencePlane === 'parent_equator' && body.parentId) {
      const posEq = threeYUpToEclipJ2000(sample.positionKm);
      const velEq = threeYUpToEclipJ2000(rawVelYUp);
      posYUp = eclipJ2000ToThreeYUp(parentEquatorToEclipJ2000Vec(body.parentId, posEq));
      velYUp = eclipJ2000ToThreeYUp(parentEquatorToEclipJ2000Vec(body.parentId, velEq));
    }

    return {
      source: this.name,
      positionKm: posYUp,
      velocityKmS: velYUp,
      distanceKm: sample.distanceKm,
      speedKmS: sample.speedKmS,
      trueAnomalyDeg: sample.trueAnomalyDeg,
    };
  }
}

/**
 * Provider 2: Multi-waypoint Catmull-Rom deep-space cruise trajectories
 * (e.g. Voyager 1, New Horizons, interplanetary flyby trajectories).
 */
export class WaypointTrajectoryProvider implements IEphemerisProvider {
  public readonly name = 'WAYPOINT-SPLINE-TDB';

  public supports(body: CelestialBodyDescriptor): boolean {
    return Boolean(body.mission?.waypoints && body.mission.waypoints.length >= 2);
  }

  public evaluateLocalState(
    body: CelestialBodyDescriptor,
    daysSinceJ2000Tdb: number,
  ): LocalBodyEphemerisSample | null {
    const waypoints = body.mission?.waypoints;
    if (!waypoints || waypoints.length < 2) return null;

    const epochMs = J2000_UTC_MS + daysSinceJ2000Tdb * MS_PER_DAY;
    const sample = evaluateWaypointTrajectory(waypoints, epochMs);
    const lonDeg =
      ((Math.atan2(-sample.positionKm[2], sample.positionKm[0]) * RAD_TO_DEG) % 360 +
        360) %
      360;

    return {
      source: this.name,
      positionKm: sample.positionKm,
      velocityKmS: sample.velocityKmS,
      distanceKm: sample.distanceKm,
      speedKmS: sample.speedKmS,
      trueAnomalyDeg: lonDeg,
    };
  }
}

export interface EphemerisComputeOptions {
  origin?: CoordinateOrigin;
  frame?: ReferenceFrame;
}

/**
 * Modular, extensible multi-tier ephemeris engine combining JPL Horizons tables,
 * deep-space waypoint trajectories, JPL Standish analytical planetary elements,
 * ELP lunar series, Keplerian fallback, Solar System Barycenter (SSB) reflex,
 * and SPICE frame transforms.
 */
export class ScientificEphemerisEngine {
  public readonly horizonsProvider = new HorizonsTableProvider();
  private readonly providers: IEphemerisProvider[];

  constructor(customProviders?: IEphemerisProvider[]) {
    this.providers = customProviders ?? [
      this.horizonsProvider,
      new WaypointTrajectoryProvider(),
      new JplStandishPlanetProvider(),
      new ElpLunarProvider(),
      new KeplerianTdbProvider(),
    ];
  }

  public registerProvider(provider: IEphemerisProvider, prepend = true): void {
    if (prepend) {
      this.providers.unshift(provider);
    } else {
      this.providers.push(provider);
    }
  }

  public evaluateLocal(
    body: CelestialBodyDescriptor,
    daysSinceJ2000Tdb: number,
  ): LocalBodyEphemerisSample {
    for (const provider of this.providers) {
      if (provider.supports(body, daysSinceJ2000Tdb)) {
        const res = provider.evaluateLocalState(body, daysSinceJ2000Tdb);
        if (res) return res;
      }
    }
    return {
      source: 'BARYCENTER-ORIGIN',
      positionKm: [0, 0, 0],
      velocityKmS: [0, 0, 0],
      distanceKm: 0,
      speedKmS: 0,
      trueAnomalyDeg: 0,
    };
  }

  /**
   * Computes full Heliocentric & Barycentric (SSB) states, SPICE reference frame
   * state vectors (J2000 or ECLIPJ2000), sky coordinates, and light-time delays.
   */
  public computeSystemState(
    bodies: readonly CelestialBodyDescriptor[],
    timeOrEpochMs: number | AstronomicalTimeSnapshot,
    options: EphemerisComputeOptions = {},
  ): Map<string, BodyEphemerisState> {
    const origin: CoordinateOrigin = options.origin ?? 'heliocentric';
    const frame: ReferenceFrame = options.frame ?? 'ECLIPJ2000';
    const daysSinceJ2000Tdb =
      typeof timeOrEpochMs === 'number'
        ? computeAstronomicalTimeSnapshot(timeOrEpochMs).daysSinceJ2000Tdb
        : timeOrEpochMs.daysSinceJ2000Tdb;

    const byId = new Map<string, CelestialBodyDescriptor>();
    for (const body of bodies) byId.set(body.id, body);

    const localSamples = new Map<string, LocalBodyEphemerisSample>();
    const helioPosMap = new Map<string, [number, number, number]>();
    const helioVelMap = new Map<string, [number, number, number]>();

    const resolveHeliocentric = (id: string, visiting = new Set<string>()): void => {
      if (helioPosMap.has(id)) return;
      const body = byId.get(id);
      if (!body) {
        throw new Error(`Unknown celestial body ID "${id}" in ephemeris computation.`);
      }
      if (visiting.has(id)) {
        throw new Error(`Circular parent hierarchy detected for body "${id}".`);
      }
      visiting.add(id);

      const hostBody =
        body.mission?.surfaceAnchor && body.parentId ? byId.get(body.parentId) : undefined;
      const local: LocalBodyEphemerisSample = hostBody
        ? (() => {
            const posKm = computeSurfaceAnchorLocalKm(body, hostBody, daysSinceJ2000Tdb);
            return {
              source: 'SURFACE-FIXED-IAU',
              positionKm: posKm,
              velocityKmS: [0, 0, 0],
              distanceKm: Math.hypot(...posKm),
              speedKmS: 0,
              trueAnomalyDeg:
                ((body.mission!.surfaceAnchor!.lonDeg % 360) + 360) % 360,
            };
          })()
        : this.evaluateLocal(body, daysSinceJ2000Tdb);
      localSamples.set(id, local);

      let hx = local.positionKm[0];
      let hy = local.positionKm[1];
      let hz = local.positionKm[2];
      let hvx = local.velocityKmS[0];
      let hvy = local.velocityKmS[1];
      let hvz = local.velocityKmS[2];

      if (body.parentId && byId.has(body.parentId)) {
        resolveHeliocentric(body.parentId, visiting);
        const pPos = helioPosMap.get(body.parentId)!;
        const pVel = helioVelMap.get(body.parentId)!;
        hx += pPos[0];
        hy += pPos[1];
        hz += pPos[2];
        hvx += pVel[0];
        hvy += pVel[1];
        hvz += pVel[2];
      }

      helioPosMap.set(id, [hx, hy, hz]);
      helioVelMap.set(id, [hvx, hvy, hvz]);
    };

    for (const body of bodies) {
      resolveHeliocentric(body.id);
    }

    // Compute Solar System Barycenter (SSB) reflex offset of the Sun:
    // r_SSB->Sun = - sum(m_i * r_Sun->i) / (M_Sun + sum(m_i))
    let totalMass = SUN_MASS_KG;
    let momentPos: [number, number, number] = [0, 0, 0];
    let momentVel: [number, number, number] = [0, 0, 0];

    for (const body of bodies) {
      if (body.id === 'sun' || body.physical.massKg <= 0) continue;
      const pos = helioPosMap.get(body.id)!;
      const vel = helioVelMap.get(body.id)!;
      const m = body.physical.massKg;
      totalMass += m;
      momentPos[0] += m * pos[0];
      momentPos[1] += m * pos[1];
      momentPos[2] += m * pos[2];
      momentVel[0] += m * vel[0];
      momentVel[1] += m * vel[1];
      momentVel[2] += m * vel[2];
    }

    const sunBaryPos: [number, number, number] = [
      -momentPos[0] / totalMass,
      -momentPos[1] / totalMass,
      -momentPos[2] / totalMass,
    ];
    const sunBaryVel: [number, number, number] = [
      -momentVel[0] / totalMass,
      -momentVel[1] / totalMass,
      -momentVel[2] / totalMass,
    ];

    const result = new Map<string, BodyEphemerisState>();

    for (const body of bodies) {
      const local = localSamples.get(body.id)!;
      const hPos = helioPosMap.get(body.id)!;
      const hVel = helioVelMap.get(body.id)!;

      const bPos: [number, number, number] = [
        hPos[0] + sunBaryPos[0],
        hPos[1] + sunBaryPos[1],
        hPos[2] + sunBaryPos[2],
      ];
      const bVel: [number, number, number] = [
        hVel[0] + sunBaryVel[0],
        hVel[1] + sunBaryVel[1],
        hVel[2] + sunBaryVel[2],
      ];

      const activePosYUp = origin === 'barycentric' ? bPos : hPos;
      const activeVelYUp = origin === 'barycentric' ? bVel : hVel;

      // Convert Three.js Y-up ECLIPJ2000 -> standard Z-north ECLIPJ2000, then target frame
      const eclipState: StateVector = {
        positionKm: threeYUpToEclipJ2000(activePosYUp),
        velocityKmS: threeYUpToEclipJ2000(activeVelYUp),
        frame: 'ECLIPJ2000',
      };
      const eqState = transformStateFrame(eclipState, 'J2000');
      const activeState = frame === 'J2000' ? eqState : eclipState;

      const eclipticCoords = cartesianToSpherical(eclipState.positionKm);
      const equatorialCoords = cartesianToSpherical(eqState.positionKm);

      const helioDist = Math.hypot(hPos[0], hPos[1], hPos[2]);
      const baryDist = Math.hypot(bPos[0], bPos[1], bPos[2]);

      result.set(body.id, {
        id: body.id,
        naifId: body.naifId,
        ephemerisSource: local.source,
        localPositionKm: local.positionKm,
        localVelocityKmS: local.velocityKmS,
        heliocentricPositionKm: hPos,
        heliocentricVelocityKmS: hVel,
        barycentricPositionKm: bPos,
        barycentricVelocityKmS: bVel,
        stateVector: activeState,
        eclipticCoords,
        equatorialCoords,
        orbitalSpeedKmS: local.speedKmS,
        parentDistanceKm: local.distanceKm,
        heliocentricDistanceKm: helioDist,
        barycentricDistanceKm: baryDist,
        lightTimeSeconds: computeLightTimeSeconds(
          origin === 'barycentric' ? baryDist : helioDist,
        ),
        trueAnomalyDeg: local.trueAnomalyDeg,
      });
    }

    return result;
  }
}

/** Shared singleton ephemeris engine instance used by simulation, 3D renderer, and HUD. */
export const defaultEphemerisEngine = new ScientificEphemerisEngine();
