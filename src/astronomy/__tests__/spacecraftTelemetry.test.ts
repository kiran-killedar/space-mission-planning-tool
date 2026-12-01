import { describe, expect, it } from 'vitest';
import { AU_IN_KM } from '../constants';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { parseCcsdsOemText } from '../dataUpdateSystem';
import { ScientificEphemerisEngine } from '../ephemerisEngine';
import {
  computeCumulativeDeltaVMs,
  computeCumulativePropellantKg,
  computeSpacecraftTelemetry,
  formatLightTime,
  formatPowerWatts,
  generateTrajectoryEventMarkers,
} from '../spacecraftTelemetry';
import { computeAstronomicalTimeSnapshot } from '../timeEngine';

describe('Spacecraft Telemetry, Subsystems & Event Markers', () => {
  it('computes DSN light-time delay, inverse-square solar power, and propellant reserves accurately', () => {
    const voyager1 = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'voyager-1')!;
    const iss = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'iss')!;
    const cassini = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'cassini')!;

    const engine = new ScientificEphemerisEngine();
    const epoch2026 = Date.UTC(2026, 11, 1);
    const systemState = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      computeAstronomicalTimeSnapshot(epoch2026),
    );

    const earthEph = systemState.get('earth')!;
    const vEph = systemState.get('voyager-1')!;
    const vTelemetry = computeSpacecraftTelemetry(
      voyager1,
      vEph.heliocentricPositionKm,
      vEph.heliocentricVelocityKmS,
      earthEph.heliocentricPositionKm,
      vEph.localVelocityKmS,
      epoch2026,
    );

    expect(vTelemetry).not.toBeNull();
    // Voyager 1 at >160 AU should have >22 hours 1-way light time and >44 hours round trip
    expect(vTelemetry!.earthLightTimeSec).toBeGreaterThan(20 * 3600);
    expect(vTelemetry!.dsnRoundTripSec).toBeCloseTo(vTelemetry!.earthLightTimeSec * 2, 3);
    expect(formatLightTime(vTelemetry!.dsnRoundTripSec)).toContain('hr');
    expect(vTelemetry!.solarIrradianceWm2).toBeLessThan(0.1);
    expect(vTelemetry!.missionElapsedDays).toBeGreaterThan(48 * 365);

    // ISS at ~1 AU should receive ~1361 W/m2 and ~120 kW solar array power
    const issEph = systemState.get('iss')!;
    const issTelemetry = computeSpacecraftTelemetry(
      iss,
      issEph.heliocentricPositionKm,
      issEph.heliocentricVelocityKmS,
      earthEph.heliocentricPositionKm,
      issEph.localVelocityKmS,
      epoch2026,
    )!;
    expect(issTelemetry.earthLightTimeSec).toBeLessThan(0.1);
    expect(issTelemetry.solarPowerWatts).toBeGreaterThan(100_000);
    expect(formatPowerWatts(issTelemetry.solarPowerWatts)).toContain('kW');
    expect(issTelemetry.solarIrradianceWm2).toBeGreaterThan(1250);
    expect(issTelemetry.solarIrradianceWm2).toBeLessThan(1500);

    // Cassini burn propellant tracking before and after SOI burn
    const preSoiTelemetry = computeSpacecraftTelemetry(
      cassini,
      [9.5 * AU_IN_KM, 0, 0],
      [0, 9.6, 0],
      [AU_IN_KM, 0, 0],
      [0, 5, 0],
      Date.UTC(2004, 0, 1),
    )!;
    expect(preSoiTelemetry.propellantFraction).toBeCloseTo(1.0, 4);

    const postSoiTelemetry = computeSpacecraftTelemetry(
      cassini,
      [9.5 * AU_IN_KM, 0, 0],
      [0, 9.6, 0],
      [AU_IN_KM, 0, 0],
      [0, 5, 0],
      Date.UTC(2005, 0, 1),
    )!;
    // 830 kg + 520 kg = 1350 kg consumed out of 3132 kg
    expect(postSoiTelemetry.propellantFraction).toBeCloseTo(1 - 1350 / 3132, 4);
    expect(computeCumulativePropellantKg(cassini.mission!.maneuvers!, Date.UTC(2005, 0, 1))).toBe(1350);
    expect(computeCumulativeDeltaVMs(cassini.mission!.maneuvers!, Date.UTC(2005, 0, 1))).toBe(1019);
  });

  it('generates distinct 3D event markers along spacecraft trajectories across scale modes', () => {
    const voyager1 = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'voyager-1')!;
    const sun = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'sun')!;
    const iss = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'iss')!;
    const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
    const perseverance = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'perseverance')!;

    const engine = new ScientificEphemerisEngine();

    const vMarkers = generateTrajectoryEventMarkers({
      craft: voyager1,
      parentBody: sun,
      engine,
      scaleMode: 'compressed',
    });
    expect(vMarkers.length).toBe(voyager1.mission!.events.length);
    expect(vMarkers.map((m) => m.kind)).toContain('flyby');
    expect(vMarkers.map((m) => m.kind)).toContain('science');

    // Every marker should sit at a distinct non-NaN 3D scene position
    for (const marker of vMarkers) {
      expect(marker.scenePosition.every(Number.isFinite)).toBe(true);
      expect(marker.color.startsWith('#')).toBe(true);
    }

    const issMarkers = generateTrajectoryEventMarkers({
      craft: iss,
      parentBody: earth,
      engine,
      scaleMode: 'educational',
    });
    expect(issMarkers.length).toBe(iss.mission!.events.length);

    // Surface landers/rovers have no orbital trajectory markers
    const roverMarkers = generateTrajectoryEventMarkers({
      craft: perseverance,
      engine,
      scaleMode: 'compressed',
    });
    expect(roverMarkers.length).toBe(0);
  });

  it('parses CCSDS Orbit Ephemeris Message (OEM) mission trajectories for dataset ingestion', () => {
    const sampleOem = `
CCSDS_OEM_VERS = 2.0
META_START
OBJECT_NAME = PSYCHE
OBJECT_ID = 2023-157A
REF_FRAME = ECLIPJ2000
META_STOP
2023-10-13T15:00:00Z  1.41e8  -4.20e7  0.00e0  12.4  28.1  0.5
2026-05-01T00:00:00Z -2.10e8   1.25e8  3.10e6 -14.2 -16.8  1.1
2029-08-01T00:00:00Z -4.15e8  -1.85e8 -8.20e6   8.5 -16.1 -0.9
`;

    const records = parseCcsdsOemText(sampleOem);
    expect(records.length).toBe(1);
    expect(records[0].id).toBe('psyche');
    expect(records[0].ephemerisSource).toBe('CCSDS-OEM-TRAJECTORY');
    expect(records[0].missionWaypointsAppend?.length).toBe(3);
    // Verify Z-up -> Y-up axis swap: input (1.41e8, -4.20e7, 0) -> (1.41e8, 0, 4.20e7)
    expect(records[0].missionWaypointsAppend![0].positionKm).toEqual([1.41e8, 0, 4.2e7]);
  });
});
