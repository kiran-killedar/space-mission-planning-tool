import { describe, expect, it } from 'vitest';
import { AU_IN_KM } from '../constants';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { ScientificEphemerisEngine } from '../ephemerisEngine';
import {
  computeSurfaceAnchorLocalKm,
  evaluateMissionTimeline,
  evaluateWaypointTrajectory,
  generateNavigationConstellation,
  generateSpacecraftHistoryAndFutureArcs,
} from '../spacecraftFramework';
import { computeAstronomicalTimeSnapshot } from '../timeEngine';
import type { SpacecraftCategoryType } from '../../types/astronomy';

const ALL_SPACECRAFT_TYPES: readonly SpacecraftCategoryType[] = [
  'Earth Orbit Satellite',
  'Space Telescope',
  'Space Station',
  'Navigation Constellation',
  'Deep Space Probe',
  'Lander',
  'Rover',
  'Orbiter',
];

describe('Spacecraft & Artificial Satellite Framework', () => {
  it('populates all 8 required spacecraft & satellite mission classes with launch & agency metadata', () => {
    const missionBodies = CORE_SOLAR_SYSTEM_BODIES.filter((b) => Boolean(b.mission));
    expect(missionBodies.length).toBeGreaterThanOrEqual(16);

    for (const missionType of ALL_SPACECRAFT_TYPES) {
      const matching = missionBodies.filter((b) => b.mission?.missionType === missionType);
      expect(matching.length).toBeGreaterThan(0);

      for (const craft of matching) {
        expect(craft.mission?.agency.length).toBeGreaterThan(0);
        expect(craft.mission?.launchSite.length).toBeGreaterThan(0);
        expect(craft.mission?.launchVehicle.length).toBeGreaterThan(0);
        expect(craft.mission?.events.length).toBeGreaterThan(0);
      }
    }
  });

  it('evaluates Pre-Launch, Active Operations, and Historical mission timeline phases accurately', () => {
    const cassini = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'cassini');
    expect(cassini?.mission).toBeDefined();
    const mission = cassini!.mission!;

    const preLaunch = evaluateMissionTimeline(mission, Date.UTC(1995, 0, 1));
    expect(preLaunch.phase).toBe('Pre-Launch');
    expect(preLaunch.nextEvent?.kind).toBe('launch');

    const saturnTour = evaluateMissionTimeline(mission, Date.UTC(2010, 5, 1));
    expect(saturnTour.phase).toBe('Active Operations');
    expect(saturnTour.elapsedDaysSinceLaunch).toBeGreaterThan(4000);

    const postFinale = evaluateMissionTimeline(mission, Date.UTC(2026, 0, 1));
    expect(postFinale.phase).toBe('Historical (Completed)');
    expect(postFinale.lastEvent?.kind).toBe('end_of_mission');
  });

  it('propagates deep space probes via multi-waypoint Catmull-Rom trajectories into interstellar space', () => {
    const voyager1 = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'voyager-1');
    expect(voyager1?.mission?.waypoints?.length).toBeGreaterThanOrEqual(5);

    const engine = new ScientificEphemerisEngine();
    const jupiterEpoch = Date.UTC(1979, 2, 5);
    const saturnEpoch = Date.UTC(1980, 10, 12);
    const future2050Epoch = Date.UTC(2050, 0, 1);

    const jupSample = evaluateWaypointTrajectory(voyager1!.mission!.waypoints!, jupiterEpoch);
    const satSample = evaluateWaypointTrajectory(voyager1!.mission!.waypoints!, saturnEpoch);
    const futSample = evaluateWaypointTrajectory(voyager1!.mission!.waypoints!, future2050Epoch);

    expect(jupSample.distanceKm / AU_IN_KM).toBeCloseTo(5.2, 0);
    expect(satSample.distanceKm / AU_IN_KM).toBeCloseTo(9.5, 0);
    expect(futSample.distanceKm / AU_IN_KM).toBeGreaterThan(165);
    expect(futSample.speedKmS).toBeGreaterThan(10);

    const state2050 = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      computeAstronomicalTimeSnapshot(future2050Epoch),
    );
    const vState = state2050.get('voyager-1');
    expect(vState?.ephemerisSource).toBe('WAYPOINT-SPLINE-TDB');
    expect(vState?.heliocentricDistanceKm).toBeGreaterThan(165 * AU_IN_KM);
  });

  it('locks Landers and Rovers to rotating body-fixed surface coordinates on their host world', () => {
    const mars = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mars')!;
    const perseverance = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'perseverance')!;
    const engine = new ScientificEphemerisEngine();

    const p0 = computeSurfaceAnchorLocalKm(perseverance, mars, 0);
    const p6h = computeSurfaceAnchorLocalKm(perseverance, mars, 0.25);

    const r0 = Math.hypot(...p0);
    const r6h = Math.hypot(...p6h);
    expect(r0).toBeCloseTo(mars.physical.radiusKm + 0.5, 2);
    expect(r6h).toBeCloseTo(mars.physical.radiusKm + 0.5, 2);
    // Mars rotates ~90 deg in 6 hours, so X/Z local vector moves substantially
    const chordKm = Math.hypot(p6h[0] - p0[0], p6h[1] - p0[1], p6h[2] - p0[2]);
    expect(chordKm).toBeGreaterThan(2000);

    const sysState = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      computeAstronomicalTimeSnapshot(Date.UTC(2025, 0, 1)),
    );
    expect(sysState.get('perseverance')?.ephemerisSource).toBe('SURFACE-FIXED-IAU');
    expect(sysState.get('apollo-11-eagle')?.ephemerisSource).toBe('SURFACE-FIXED-IAU');
  });

  it('generates Orbital History and Future Trajectory Projection arcs for probes and orbiting craft', () => {
    const engine = new ScientificEphemerisEngine();
    const voyager1 = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'voyager-1')!;
    const sun = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'sun')!;
    const iss = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'iss')!;
    const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
    const perseverance = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'perseverance')!;

    const vArcs = generateSpacecraftHistoryAndFutureArcs({
      craft: voyager1,
      parentBody: sun,
      engine,
      daysSinceJ2000Tdb: 9000,
      scaleMode: 'schematic',
      segmentsPerArc: 32,
    });
    expect(vArcs.historyScene.length).toBe(33);
    expect(vArcs.futureScene.length).toBe(33);

    const issArcs = generateSpacecraftHistoryAndFutureArcs({
      craft: iss,
      parentBody: earth,
      engine,
      daysSinceJ2000Tdb: 9000,
      scaleMode: 'schematic',
      segmentsPerArc: 24,
    });
    expect(issArcs.historyScene.length).toBe(25);
    expect(issArcs.futureScene.length).toBe(25);

    const surfaceArcs = generateSpacecraftHistoryAndFutureArcs({
      craft: perseverance,
      engine,
      daysSinceJ2000Tdb: 9000,
      scaleMode: 'schematic',
    });
    expect(surfaceArcs.historyScene.length).toBe(0);
    expect(surfaceArcs.futureScene.length).toBe(0);
  });

  it('synthesizes a 24-satellite Walker navigation constellation across 6 orbital planes', () => {
    const gps24 = generateNavigationConstellation({
      constellationName: 'GPS III',
      idPrefix: 'gps-test',
      planes: 6,
      satsPerPlane: 4,
      semiMajorAxisKm: 26_560,
      inclinationDeg: 55,
      orbitalPeriodDays: 0.4986,
      launchDateIso: '2018-12-23T13:51:00Z',
      agency: 'USSF / NASA',
    });

    expect(gps24.length).toBe(24);
    const uniquePlanes = new Set(gps24.map((s) => s.orbit?.ascendingNodeDeg));
    expect(uniquePlanes.size).toBe(6);
    expect(gps24.every((s) => s.classification === 'Navigation Constellation')).toBe(true);
  });
});
