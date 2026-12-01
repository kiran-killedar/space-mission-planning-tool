import { AU_IN_KM, MS_PER_DAY } from './constants';
import { localKmToSceneVector } from './kepler';
import { buildSatelliteScaleContext } from './solarSystemGenerator';
import { evaluateWaypointTrajectory } from './spacecraftFramework';
import type { ScientificEphemerisEngine } from './ephemerisEngine';
import type {
  CelestialBodyDescriptor,
  ManeuverBurn,
  ScaleMode,
  SpacecraftTelemetryPacket,
  TrajectoryEventMarker,
  MissionEventKind,
} from '../types/astronomy';

/** Speed of light in km/s (IAU exact). */
const C_KM_S = 299_792.458;

/** Solar constant at 1 AU in W/m² (TSI). */
const SOLAR_CONSTANT_1AU = 1361;

/** Event kind → accent hex color map for 3D markers. */
const EVENT_KIND_COLORS: Record<MissionEventKind, string> = {
  launch: '#22c55e',
  maneuver: '#f59e0b',
  tcm: '#fb923c',
  flyby: '#38bdf8',
  orbit_insertion: '#8b5cf6',
  landing: '#ef4444',
  science: '#a78bfa',
  end_of_mission: '#94a3b8',
  deployment: '#2dd4bf',
  communication: '#60a5fa',
};

/**
 * Computes instantaneous spacecraft telemetry from live ephemeris states.
 *
 * Models:
 *   - Earth–spacecraft range → one-way and round-trip DSN light time
 *   - Inverse-square solar array power output: P = P₀ / (r_AU)²
 *   - Solar irradiance at spacecraft position
 *   - Instantaneous speed (relative to parent body and heliocentric)
 *   - Propellant mass fraction from cumulative burn records
 *   - Mission elapsed time since launch
 */
export function computeSpacecraftTelemetry(
  craft: CelestialBodyDescriptor,
  craftHelioPositionKm: [number, number, number],
  craftHelioVelocityKmS: [number, number, number],
  earthHelioPositionKm: [number, number, number],
  craftLocalVelocityKmS: [number, number, number],
  epochMs: number,
): SpacecraftTelemetryPacket | null {
  const mission = craft.mission;
  if (!mission) return null;

  // Distance from Sun
  const sunDistKm = Math.hypot(
    craftHelioPositionKm[0],
    craftHelioPositionKm[1],
    craftHelioPositionKm[2],
  );

  // Distance from Earth
  const dx = craftHelioPositionKm[0] - earthHelioPositionKm[0];
  const dy = craftHelioPositionKm[1] - earthHelioPositionKm[1];
  const dz = craftHelioPositionKm[2] - earthHelioPositionKm[2];
  const earthDistKm = Math.hypot(dx, dy, dz);

  // Light time calculations
  const earthLightTimeSec = earthDistKm / C_KM_S;
  const dsnRoundTripSec = earthLightTimeSec * 2;

  // Solar irradiance and power (inverse-square law)
  const rAu = Math.max(sunDistKm / AU_IN_KM, 0.001);
  const solarIrradianceWm2 = SOLAR_CONSTANT_1AU / (rAu * rAu);
  const solarArrayPower1AU = mission.solarArrayPower1AU ?? 300;
  const solarPowerWatts = solarArrayPower1AU / (rAu * rAu);

  // Speeds
  const speedKmS = Math.hypot(
    craftLocalVelocityKmS[0],
    craftLocalVelocityKmS[1],
    craftLocalVelocityKmS[2],
  );
  const helioSpeedKmS = Math.hypot(
    craftHelioVelocityKmS[0],
    craftHelioVelocityKmS[1],
    craftHelioVelocityKmS[2],
  );

  // Propellant fraction
  let propellantFraction: number | undefined;
  if (mission.initialPropellantKg && mission.maneuvers) {
    const consumedKg = computeCumulativePropellantKg(mission.maneuvers, epochMs);
    propellantFraction = Math.max(
      0,
      1 - consumedKg / mission.initialPropellantKg,
    );
  }

  // Mission elapsed time
  const missionElapsedDays = (epochMs - mission.launchEpochMs) / MS_PER_DAY;

  return {
    earthLightTimeSec,
    dsnRoundTripSec,
    earthDistanceKm: earthDistKm,
    sunDistanceKm: sunDistKm,
    solarPowerWatts,
    solarIrradianceWm2,
    speedKmS,
    helioSpeedKmS,
    propellantFraction,
    missionElapsedDays,
  };
}

/**
 * Sums propellant consumed by all maneuver burns that have occurred before epochMs.
 */
export function computeCumulativePropellantKg(
  maneuvers: readonly ManeuverBurn[],
  epochMs: number,
): number {
  let totalKg = 0;
  for (const burn of maneuvers) {
    if (burn.epochMs <= epochMs && burn.propellantKg) {
      totalKg += burn.propellantKg;
    }
  }
  return totalKg;
}

/**
 * Formats a light-time duration in human-readable form
 * (seconds for near-Earth, minutes for inner system, hours for outer system).
 */
export function formatLightTime(seconds: number): string {
  if (seconds < 60) {
    return `${seconds.toFixed(1)} s`;
  }
  if (seconds < 3600) {
    return `${(seconds / 60).toFixed(1)} min`;
  }
  return `${(seconds / 3600).toFixed(2)} hr`;
}

/**
 * Formats solar power output with appropriate unit prefix.
 */
export function formatPowerWatts(watts: number): string {
  if (watts >= 1000) {
    return `${(watts / 1000).toFixed(2)} kW`;
  }
  return `${watts.toFixed(0)} W`;
}

/**
 * Generates 3D scene-space event markers along a spacecraft's trajectory.
 *
 * For each mission event, the marker position is computed by evaluating the
 * spacecraft's ephemeris at the event epoch and converting to scene coordinates.
 */
export function generateTrajectoryEventMarkers(params: {
  craft: CelestialBodyDescriptor;
  parentBody?: CelestialBodyDescriptor;
  engine: ScientificEphemerisEngine;
  scaleMode: ScaleMode;
}): TrajectoryEventMarker[] {
  const { craft, parentBody, engine, scaleMode } = params;
  const mission = craft.mission;
  if (!mission || mission.surfaceAnchor) return [];

  const markers: TrajectoryEventMarker[] = [];
  const isSatelliteOrbit = craft.parentId !== null && craft.parentId !== 'sun';
  const satContext = buildSatelliteScaleContext(craft, parentBody, scaleMode);

  for (const event of mission.events) {
    const eventDaysSinceJ2000 =
      (event.epochMs - Date.UTC(2000, 0, 1, 12, 0, 0)) / MS_PER_DAY;

    let positionKm: [number, number, number];

    // For waypoint-based probes, evaluate the trajectory spline at the event epoch
    if (mission.waypoints && mission.waypoints.length >= 2) {
      const result = evaluateWaypointTrajectory(mission.waypoints, event.epochMs);
      positionKm = result.positionKm;
    } else {
      // For Keplerian-orbit craft, evaluate the ephemeris engine
      const state = engine.evaluateLocal(craft, eventDaysSinceJ2000);
      positionKm = state.positionKm;
    }

    const scenePos = localKmToSceneVector(
      positionKm,
      scaleMode,
      isSatelliteOrbit,
      satContext,
    );

    markers.push({
      eventId: event.id,
      kind: event.kind,
      label: event.title,
      epochMs: event.epochMs,
      scenePosition: scenePos,
      color: EVENT_KIND_COLORS[event.kind] ?? '#94a3b8',
      targetBodyId: event.targetBodyId,
    });
  }

  return markers;
}

/**
 * Computes the total delta-V budget consumed by all maneuvers up to epochMs.
 */
export function computeCumulativeDeltaVMs(
  maneuvers: readonly ManeuverBurn[],
  epochMs: number,
): number {
  let totalDv = 0;
  for (const burn of maneuvers) {
    if (burn.epochMs <= epochMs) {
      totalDv += burn.deltaVMs;
    }
  }
  return totalDv;
}
