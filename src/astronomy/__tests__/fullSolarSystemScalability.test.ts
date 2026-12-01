import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { InstancedMinorBodyField } from '../../engine/renderers/InstancedMinorBodyField';
import { CelestialDatabase } from '../CelestialDatabase';
import { CORE_SOLAR_SYSTEM_BODIES, createFuturePlanetDescriptor } from '../catalog';
import { registerBodyRotationalFrame } from '../frames';
import {
  generateNaturalSatellitePopulation,
  streamFullSolarSystemExpansion,
} from '../fullSolarSystemGenerator';
import { searchDiscoveryCatalog } from '../objectDiscovery';

describe('Full Solar System Data-Driven Scalability Architecture', () => {
  it('scales simultaneously across hundreds of moons, 20k+ asteroids, 2k+ comets, 2k+ satellites, and 250+ spacecraft', async () => {
    const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
    const result = await streamFullSolarSystemExpansion(
      db,
      {
        naturalSatellites: 300,
        asteroids: 20_000,
        comets: 2_000,
        artificialSatellites: 2_000,
        spacecraftMissions: 250,
      },
      { chunkSize: 5_000 },
    );

    expect(result.totalAdded).toBe(24_550);
    expect(result.metrics.naturalSatellites).toBeGreaterThanOrEqual(380);
    expect(result.metrics.asteroids).toBeGreaterThanOrEqual(15_000);
    expect(result.metrics.comets).toBeGreaterThanOrEqual(2_500);
    expect(result.metrics.artificialSatellites).toBeGreaterThanOrEqual(2_000);
    expect(result.metrics.spacecraftMissions).toBeGreaterThanOrEqual(260);
    expect(result.metrics.heroCount).toBeLessThanOrEqual(CelestialDatabase.DEFAULT_HERO_MESH_BUDGET);

    // Search & filter in real time across the full multi-domain catalog
    const satSearch = searchDiscoveryCatalog(db, {
      text: 'MEO-GNSS',
      category: 'satellites',
      limit: 20,
    });
    expect(satSearch.hits.length).toBeGreaterThan(0);
    expect(satSearch.queryTimeMs).toBeLessThan(80);

    const moonSearch = searchDiscoveryCatalog(db, {
      category: 'moons',
      limit: 20,
    });
    expect(moonSearch.totalMatches).toBeGreaterThanOrEqual(380);

    // Verify multi-parent GPU instanced field positions moons around Saturn and satellites around Earth
    const instanced = db.getInstancedBodies();
    const heroMap = new Map(db.getHeroBodies().map((b) => [b.id, b]));
    const field = new InstancedMinorBodyField();
    field.setBodies(instanced, heroMap);
    expect(field.count).toBe(instanced.length);

    const parentWorldPositions = new Map<string, THREE.Vector3>([
      ['sun', new THREE.Vector3(0, 0, 0)],
      ['earth', new THREE.Vector3(45, 0, 0)],
      ['mars', new THREE.Vector3(-60, 0, 12)],
      ['jupiter', new THREE.Vector3(120, 0, -40)],
      ['saturn', new THREE.Vector3(-180, 5, 90)],
      ['uranus', new THREE.Vector3(220, 0, 140)],
      ['neptune', new THREE.Vector3(-260, 0, -160)],
      ['pluto', new THREE.Vector3(290, 15, -180)],
    ]);

    const t0 = performance.now();
    field.update(9500.25, 'schematic', parentWorldPositions, true, 'ALL');
    const updateMs = performance.now() - t0;
    expect(updateMs).toBeLessThan(350);

    // Pick a Saturn irregular moon & an Earth LEO artificial satellite from instanced pool
    const saturnMoon = instanced.find((b) => b.category === 'moon' && b.parentId === 'saturn')!;
    const earthSat = instanced.find(
      (b) => b.category === 'artificial_satellite' && b.parentId === 'earth',
    )!;
    const moonPos = new THREE.Vector3();
    const satPos = new THREE.Vector3();

    expect(
      field.getBodyScenePosition(saturnMoon.id, 9500.25, 'schematic', parentWorldPositions, moonPos),
    ).toBe(true);
    expect(
      field.getBodyScenePosition(earthSat.id, 9500.25, 'schematic', parentWorldPositions, satPos),
    ).toBe(true);

    // Moon orbits near Saturn (-180, 5, 90) within Saturn's scaled Hill sphere, NOT near Sun (0, 0, 0)
    expect(moonPos.distanceTo(parentWorldPositions.get('saturn')!)).toBeLessThan(50);
    expect(moonPos.distanceTo(parentWorldPositions.get('sun')!)).toBeGreaterThan(140);

    // LEO artificial satellite orbits near Earth (45, 0, 0), NOT near Sun
    expect(satPos.distanceTo(parentWorldPositions.get('earth')!)).toBeLessThan(15);
    expect(satPos.distanceTo(parentWorldPositions.get('sun')!)).toBeGreaterThan(30);

    // Verify sub-day LEO satellite advances smoothly over 15 minutes (~90 deg in 90-min orbit)
    const satPosLater = new THREE.Vector3();
    field.getBodyScenePosition(
      earthSat.id,
      9500.25 + 15 / 1440,
      'schematic',
      parentWorldPositions,
      satPosLater,
    );
    expect(satPos.distanceTo(satPosLater)).toBeGreaterThan(0.2);

    field.dispose();
  }, 15_000);

  it('supports dynamically registering new host planets, rotational frames, and automatic instanced tier spillover without fixed planet lists', () => {
    const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
    const exo = createFuturePlanetDescriptor({
      id: 'planet-nine',
      name: 'Planet Nine',
      semiMajorAxisAu: 380,
      radiusKm: 28_000,
      orbitalPeriodDays: 2_700_000,
    });
    // Set large Neptunian mass so Hill sphere holds natural satellites
    exo.physical.massKg = 3.5e25;
    db.upsert(exo);
    registerBodyRotationalFrame('planet-nine', 210, 48, { w0: 120, w1: 620 });

    const exoMoons = generateNaturalSatellitePopulation([exo], 25, 999, 1);
    expect(exoMoons.length).toBe(25);
    expect(exoMoons.every((m) => m.parentId === 'planet-nine')).toBe(true);
    db.bulkUpsert(exoMoons);

    expect(db.getChildren('planet-nine').length).toBe(25);

    // Verify unlabeled bulk growth automatically routes to 'instanced' beyond hero budget
    const bulkMoon = {
      ...exoMoons[0],
      id: 'unlabeled-bulk-moon-overflow',
      renderTier: undefined,
    };
    for (let i = 0; i < 300; i++) {
      db.upsert({
        ...exoMoons[0],
        id: `auto-tiered-sat-${i}`,
        name: `Auto-Tiered Moon ${i}`,
        renderTier: undefined,
      });
    }
    const inserted = db.upsert(bulkMoon);
    expect(inserted.renderTier).toBe('instanced');
  });
});
