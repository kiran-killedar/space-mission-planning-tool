import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { InstancedMinorBodyField } from '../../engine/renderers/InstancedMinorBodyField';
import { CelestialDatabase } from '../CelestialDatabase';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { ScientificEphemerisEngine } from '../ephemerisEngine';
import { solveEccentricAnomaly } from '../kepler';
import {
  parseJplSbdbQueryResponse,
  streamSmallBodyCatalog,
} from '../smallBodyLoader';
import type { ObjectClassification } from '../../types/astronomy';

describe('Scientific Small-Body Simulation System', () => {
  it('supports all required small-body classifications in the core catalog', () => {
    const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
    const counts = db.getClassificationCounts();

    const requiredClasses: ObjectClassification[] = [
      'Main Belt Asteroid',
      'Near-Earth Object',
      'Potentially Hazardous Asteroid',
      'Trojan Asteroid',
      'Centaur',
      'Short-Period Comet',
      'Long-Period Comet',
    ];

    for (const cls of requiredClasses) {
      expect(counts[cls]).toBeGreaterThan(0);
    }

    // Search by MPC provisional designation '2004 MN4' -> (99942) Apophis
    const apophisQuery = db.query({ text: '2004 MN4' });
    expect(apophisQuery.items.some((b) => b.id === 'apophis')).toBe(true);

    // Filter PHAs with Earth MOID <= 0.05 AU
    const phaQuery = db.query({ onlyPotentiallyHazardous: true, maxEarthMoidAu: 0.05 });
    expect(phaQuery.items.map((b) => b.id)).toEqual(
      expect.arrayContaining(['bennu', 'apophis']),
    );
  });

  it('converges accurately on high-eccentricity Long-Period Comets (e > 0.995)', () => {
    const engine = new ScientificEphemerisEngine();
    const haleBopp = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'hale-bopp')!;
    const neowise = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'neowise')!;

    for (const m of [0.001, 0.05, 0.4, 2.9]) {
      const e = neowise.orbit!.eccentricity;
      const E = solveEccentricAnomaly(m, e);
      const residual = Math.abs(E - e * Math.sin(E) - m);
      expect(residual).toBeLessThan(1e-8);
    }

    const eph = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      Date.UTC(2026, 11, 1, 0, 0, 0),
    );
    expect(Number.isFinite(eph.get(haleBopp.id)!.heliocentricDistanceKm)).toBe(true);
    expect(Number.isFinite(eph.get(neowise.id)!.heliocentricDistanceKm)).toBe(true);
  });

  it('parses NASA JPL SBDB API JSON payloads across small-body classes', () => {
    const parsed = parseJplSbdbQueryResponse({
      fields: ['spkid', 'full_name', 'pdes', 'class', 'pha', 'neo', 'a', 'e', 'i', 'om', 'w', 'ma', 'per', 'H', 'moid', 'spec_B'],
      data: [
        [2001862, '1862 Apollo (1932 HA)', '1862', 'APO', 'Y', 'Y', 1.471, 0.56, 6.35, 35.7, 285.9, 120.4, 651.7, 16.25, 0.026, 'Q'],
        [2000944, '944 Hidalgo (1920 HZ)', '944', 'CEN', 'N', 'N', 5.736, 0.661, 42.5, 21.6, 56.6, 180.0, 5018.0, 10.77, 0.96, 'D'],
        [2000617, '617 Patroclus (1906 VY)', '617', 'TJN', 'N', 'N', 5.218, 0.139, 22.0, 44.3, 307.6, 95.1, 4353.0, 8.19, 3.3, 'P'],
      ],
    });

    expect(parsed).toHaveLength(3);
    expect(parsed[0].classification).toBe('Potentially Hazardous Asteroid');
    expect(parsed[0].smallBody?.isPotentiallyHazardous).toBe(true);
    expect(parsed[1].classification).toBe('Centaur');
    expect(parsed[2].classification).toBe('Trojan Asteroid');
  });

  it('streams 25,000 small bodies in chunks and updates GPU instanced buffers performantly', async () => {
    const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
    const progressEvents: number[] = [];

    const summary = await streamSmallBodyCatalog(25_000, db, 1, {
      chunkSize: 5_000,
      onProgress: (p) => progressEvents.push(p.percent),
    });

    expect(summary.loaded).toBe(25_000);
    expect(progressEvents).toEqual([20, 40, 60, 80, 100]);
    expect(db.size).toBe(CORE_SOLAR_SYSTEM_BODIES.length + 25_000);

    const counts = db.getClassificationCounts();
    expect(counts['Main Belt Asteroid']).toBeGreaterThan(10_000);
    expect(counts['Trojan Asteroid']).toBeGreaterThan(1_500);
    expect(counts['Potentially Hazardous Asteroid']).toBeGreaterThan(500);
    expect(counts['Long-Period Comet']).toBeGreaterThan(500);

    // Benchmark 25,000-body InstancedMinorBodyField propagation & matrix composition
    const field = new InstancedMinorBodyField();
    const instanced = db.getInstancedBodies();
    field.setBodies(instanced);
    expect(field.count).toBe(25_000);

    const sunPos = new THREE.Vector3(0, 0, 0);
    const t0 = performance.now();
    field.update(9831.0, 'schematic', sunPos, true, 'ALL');
    const updateMs = performance.now() - t0;

    expect(updateMs).toBeLessThan(250);

    // Test retrieving exact 3D position for a single object out of 25,000
    const out = new THREE.Vector3();
    expect(field.getBodyScenePosition(instanced[12345].id, 9831.0, 'schematic', sunPos, out)).toBe(true);
    expect(Number.isFinite(out.x)).toBe(true);

    field.dispose();
  }, 15_000);
});
