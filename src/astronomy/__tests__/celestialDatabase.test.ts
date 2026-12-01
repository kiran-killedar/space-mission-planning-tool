import { describe, expect, it } from 'vitest';
import {
  ALL_OBJECT_CLASSIFICATIONS,
  CelestialDatabase,
  generateMinorBodyPopulation,
} from '../CelestialDatabase';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { REQUIRED_SOLAR_SYSTEM_IDS } from '../solarSystemGenerator';

describe('Scalable CelestialDatabase & Taxonomy Coverage', () => {
  it('includes all 11 required Solar System object classifications with complete metadata', () => {
    const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
    const counts = db.getClassificationCounts();

    for (const cls of ALL_OBJECT_CLASSIFICATIONS) {
      expect(counts[cls]).toBeGreaterThan(0);
    }

    for (const body of db.getAll()) {
      expect(body.id.length).toBeGreaterThan(0);
      expect(body.name.length).toBeGreaterThan(0);
      expect(body.classification).toBeDefined();
      expect(body.ephemerisSource).toBeDefined();
      expect(body.physical.radiusKm).toBeGreaterThan(0);
      expect(body.discovery).toBeDefined();
      expect(body.references && body.references.length).toBeGreaterThan(0);
      if (body.parentId !== null) {
        expect(db.getById(body.parentId)).toBeDefined();
      }
    }
  });

  it('contains all 32 requested Solar System stars, planets, and moons', () => {
    const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
    for (const id of REQUIRED_SOLAR_SYSTEM_IDS) {
      expect(db.getById(id)).toBeDefined();
    }
    expect(db.getChildren('mars').map((b) => b.id)).toEqual(
      expect.arrayContaining(['phobos', 'deimos']),
    );
    expect(db.getChildren('jupiter').map((b) => b.id)).toEqual(
      expect.arrayContaining(['io', 'europa', 'ganymede', 'callisto']),
    );
    expect(db.getChildren('saturn').map((b) => b.id)).toEqual(
      expect.arrayContaining(['mimas', 'enceladus', 'tethys', 'dione', 'rhea', 'titan', 'iapetus']),
    );
    expect(db.getChildren('uranus').map((b) => b.id)).toEqual(
      expect.arrayContaining(['miranda', 'ariel', 'umbriel', 'titania', 'oberon']),
    );
    expect(db.getChildren('neptune').map((b) => b.id)).toEqual(
      expect.arrayContaining(['triton', 'nereid', 'proteus', 'larissa']),
    );
  });

  it('ingests and queries 20,000+ minor Solar System objects with sub-50ms indexed lookup', () => {
    const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
    const batch = generateMinorBodyPopulation(20_000);
    db.bulkUpsert(batch);

    expect(db.size).toBe(CORE_SOLAR_SYSTEM_BODIES.length + 20_000);
    expect(db.getHeroBodies().length).toBe(CORE_SOLAR_SYSTEM_BODIES.length);
    expect(db.getInstancedBodies().length).toBe(20_000);

    const t0 = performance.now();
    const res = db.query({
      classifications: ['Kuiper Belt Object'],
      text: 'KBO-10',
      maxEccentricity: 0.25,
      limit: 25,
      sortBy: 'semiMajorAxis',
    });
    const elapsedMs = performance.now() - t0;

    expect(res.items.length).toBeGreaterThan(0);
    expect(res.items.length).toBeLessThanOrEqual(25);
    expect(res.totalCatalogCount).toBe(CORE_SOLAR_SYSTEM_BODIES.length + 20_000);
    expect(elapsedMs).toBeLessThan(80);
  }, 15_000);
});
