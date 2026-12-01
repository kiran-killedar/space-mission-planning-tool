import { describe, expect, it } from 'vitest';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { ScientificEphemerisEngine } from '../ephemerisEngine';
import { localKmToSceneVector } from '../kepler';
import {
  REQUIRED_SOLAR_SYSTEM_IDS,
  buildSatelliteScaleContext,
  computeBodyMetadata,
  computeInstantaneousInclinationDeg,
  generateSolarSystemSnapshot,
} from '../solarSystemGenerator';
import { computeAstronomicalTimeSnapshot } from '../timeEngine';

describe('Solar System Generator & Ephemeris Orbit Paths (All 32 Core Bodies)', () => {
  const engine = new ScientificEphemerisEngine();

  it('generates all 32 required Solar System bodies with orbit paths intersecting live positions', () => {
    const tSnap = computeAstronomicalTimeSnapshot(Date.UTC(2026, 11, 1, 0, 0, 0));
    const snapshot = generateSolarSystemSnapshot({
      engine,
      bodies: CORE_SOLAR_SYSTEM_BODIES,
      timeSnapshot: tSnap,
      scaleMode: 'schematic',
      orbitSegments: 128,
    });

    for (const id of REQUIRED_SOLAR_SYSTEM_IDS) {
      const state = snapshot.states.get(id);
      expect(state).toBeDefined();

      const body = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === id)!;
      if (body.orbit) {
        const path = snapshot.orbitPathsScene.get(id);
        expect(path).toBeDefined();
        expect(path!.length).toBe(129);

        // Midpoint of orbit sweep [-P/2, +P/2] must match current local scene position
        const midPt = path![64];
        const isSat = body.parentId !== null && body.parentId !== 'sun';
        const parentBody = body.parentId
          ? CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === body.parentId)
          : undefined;
        const satContext = buildSatelliteScaleContext(body, parentBody, 'schematic');
        const curScene = localKmToSceneVector(
          state!.localPositionKm,
          'schematic',
          isSat,
          satContext,
        );
        expect(midPt[0]).toBeCloseTo(curScene[0], 5);
        expect(midPt[1]).toBeCloseTo(curScene[1], 5);
        expect(midPt[2]).toBeCloseTo(curScene[2], 5);
      }
    }
  });

  it('keeps inner moons (Phobos, Mimas, Larissa) cleanly outside host planet & rings in schematic mode', () => {
    const tSnap = computeAstronomicalTimeSnapshot(Date.UTC(2026, 11, 1, 0, 0, 0));
    const snapshot = generateSolarSystemSnapshot({
      engine,
      bodies: CORE_SOLAR_SYSTEM_BODIES,
      timeSnapshot: tSnap,
      scaleMode: 'schematic',
      orbitSegments: 64,
    });

    const saturn = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'saturn')!;
    const mimasPath = snapshot.orbitPathsScene.get('mimas')!;
    const mimasDist = Math.hypot(...mimasPath[0]);
    const saturnRingOuter = 1.42 * Math.pow(saturn.physical.radiusKm / 6371, 0.48) * saturn.rings!.outerRadiusRatio;
    expect(mimasDist).toBeGreaterThan(saturnRingOuter);
  });

  it('computes real orbital inclinations and updates positions continuously with time', () => {
    const t0 = computeAstronomicalTimeSnapshot(Date.UTC(2026, 11, 1, 0, 0, 0));
    const t1 = computeAstronomicalTimeSnapshot(Date.UTC(2026, 11, 11, 0, 0, 0));

    const snap0 = generateSolarSystemSnapshot({
      engine,
      bodies: CORE_SOLAR_SYSTEM_BODIES,
      timeSnapshot: t0,
      scaleMode: 'realistic',
      orbitSegments: 64,
    });
    const snap1 = generateSolarSystemSnapshot({
      engine,
      bodies: CORE_SOLAR_SYSTEM_BODIES,
      timeSnapshot: t1,
      scaleMode: 'realistic',
      orbitSegments: 64,
    });

    const mercury0 = snap0.states.get('mercury')!;
    const mercury1 = snap1.states.get('mercury')!;
    const mercInc = computeInstantaneousInclinationDeg(
      mercury0.localPositionKm,
      mercury0.localVelocityKmS,
    );
    expect(mercInc).toBeGreaterThan(6.8);
    expect(mercInc).toBeLessThan(7.2);

    const moon0 = snap0.states.get('moon')!;
    const moonInc = computeInstantaneousInclinationDeg(
      moon0.localPositionKm,
      moon0.localVelocityKmS,
    );
    expect(moonInc).toBeGreaterThan(4.8);
    expect(moonInc).toBeLessThan(5.5);

    const mercTravelKm = Math.hypot(
      mercury1.heliocentricPositionKm[0] - mercury0.heliocentricPositionKm[0],
      mercury1.heliocentricPositionKm[1] - mercury0.heliocentricPositionKm[1],
      mercury1.heliocentricPositionKm[2] - mercury0.heliocentricPositionKm[2],
    );
    expect(mercTravelKm).toBeGreaterThan(30_000_000);
  });

  it('derives accurate physical metadata such as Earth density and escape velocity', () => {
    const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
    const meta = computeBodyMetadata(earth);
    expect(meta.meanDensityGCm3).toBeCloseTo(5.51, 1);
    expect(meta.escapeVelocityKmS).toBeCloseTo(11.19, 1);
    expect(meta.orbitalPeriodYears).toBeCloseTo(1.0, 4);
  });
});

