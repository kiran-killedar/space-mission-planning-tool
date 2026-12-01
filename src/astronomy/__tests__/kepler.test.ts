import { describe, expect, it } from 'vitest';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { AU_IN_KM, J2000_UTC_MS } from '../constants';
import {
  computeSystemEphemeris,
  localKmToSceneVector,
  propagateKeplerianAtTdb,
  propagateKeplerianOrbit,
  sampleOrbitScenePoints,
  solveEccentricAnomaly,
} from '../kepler';
import type { CelestialBodyDescriptor } from '../../types/astronomy';

describe('Keplerian Orbital Mechanics', () => {
  it('solves Kepler equation accurately across low and high eccentricities', () => {
    const cases = [
      { M: 1.2, e: 0.0 },
      { M: 2.45, e: 0.2056 },
      { M: 4.1, e: 0.72 },
      { M: 0.35, e: 0.94 },
    ];

    for (const { M, e } of cases) {
      const E = solveEccentricAnomaly(M, e);
      const reconstructedM = E - e * Math.sin(E);
      expect(Math.abs(reconstructedM - M)).toBeLessThan(1e-9);
    }
  });

  it('propagates Earth near 1 AU and ~29.78 km/s orbital speed', () => {
    const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
    const sample = propagateKeplerianOrbit(earth.orbit!, J2000_UTC_MS);

    expect(sample.distanceKm).toBeGreaterThan(0.98 * AU_IN_KM);
    expect(sample.distanceKm).toBeLessThan(1.02 * AU_IN_KM);
    expect(sample.speedKmS).toBeGreaterThan(29.0);
    expect(sample.speedKmS).toBeLessThan(30.6);
  });

  it('returns to the same position after one full sidereal period in uniform TDB', () => {
    const mars = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mars')!;
    const tdb0 = 0;
    const tdb1 = tdb0 + mars.orbit!.orbitalPeriodDays;

    const s0 = propagateKeplerianAtTdb(mars.orbit!, tdb0);
    const s1 = propagateKeplerianAtTdb(mars.orbit!, tdb1);

    const delta = Math.hypot(
      s1.positionKm[0] - s0.positionKm[0],
      s1.positionKm[1] - s0.positionKm[1],
      s1.positionKm[2] - s0.positionKm[2],
    );
    expect(delta).toBeLessThan(1e-3);
  });

  it('computes hierarchical heliocentric positions for Moon and LRO', () => {
    const eph = computeSystemEphemeris(CORE_SOLAR_SYSTEM_BODIES, J2000_UTC_MS);
    const earth = eph.get('earth')!;
    const moon = eph.get('moon')!;
    const lro = eph.get('lro')!;

    const earthMoonDist = Math.hypot(
      moon.heliocentricPositionKm[0] - earth.heliocentricPositionKm[0],
      moon.heliocentricPositionKm[1] - earth.heliocentricPositionKm[1],
      moon.heliocentricPositionKm[2] - earth.heliocentricPositionKm[2],
    );
    expect(earthMoonDist).toBeGreaterThan(350_000);
    expect(earthMoonDist).toBeLessThan(410_000);

    const moonLroDist = Math.hypot(
      lro.heliocentricPositionKm[0] - moon.heliocentricPositionKm[0],
      lro.heliocentricPositionKm[1] - moon.heliocentricPositionKm[1],
      lro.heliocentricPositionKm[2] - moon.heliocentricPositionKm[2],
    );
    expect(moonLroDist).toBeCloseTo(lro.parentDistanceKm, 3);
  });

  it('throws cleanly on circular parent references', () => {
    const base = CORE_SOLAR_SYSTEM_BODIES[1];
    const invalid: CelestialBodyDescriptor[] = [
      { ...base, id: 'a', parentId: 'b' },
      { ...base, id: 'b', parentId: 'a' },
    ];
    expect(() => computeSystemEphemeris(invalid, J2000_UTC_MS)).toThrow(/Circular/);
  });

  it('samples closed orbit loops matching scene-space projection', () => {
    const mercury = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mercury')!;
    const pts = sampleOrbitScenePoints(mercury.orbit!, 'schematic', false, 64);
    expect(pts).toHaveLength(65);

    const first = pts[0];
    const last = pts[64];
    expect(Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2])).toBeLessThan(
      1e-6,
    );

    const vec = localKmToSceneVector([AU_IN_KM, 0, 0], 'realistic', false);
    expect(vec[0]).toBeCloseTo(AU_IN_KM / 100_000, 4);
  });
});
