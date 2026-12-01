import { describe, expect, it } from 'vitest';
import { CAMERA_PRESETS } from '../cameraPresets';
import {
  BodyCatalogRegistry,
  CORE_SOLAR_SYSTEM_BODIES,
  createFuturePlanetDescriptor,
} from '../catalog';

describe('BodyCatalogRegistry and Camera Presets', () => {
  it('validates all core bodies and their parent hierarchy', () => {
    const registry = new BodyCatalogRegistry(CORE_SOLAR_SYSTEM_BODIES);
    const all = registry.getAll();
    expect(all.length).toBeGreaterThanOrEqual(12);

    for (const body of all) {
      if (body.parentId !== null) {
        expect(registry.getById(body.parentId)).toBeDefined();
      }
    }
  });

  it('supports registering and recursively unregistering future planetary bodies', () => {
    const registry = new BodyCatalogRegistry(CORE_SOLAR_SYSTEM_BODIES);
    const exoplanet = createFuturePlanetDescriptor({
      id: 'kepler-test',
      name: 'Kepler Test',
      semiMajorAxisAu: 2.1,
      radiusKm: 7200,
      orbitalPeriodDays: 780,
      atmosphereColor: '#38bdf8',
      hasRings: true,
    });

    registry.registerBody(exoplanet);
    expect(registry.getById('kepler-test')?.rings).toBeDefined();

    // Register a child moon to test recursive cleanup
    registry.registerBody({
      ...exoplanet,
      id: 'kepler-test-moon',
      name: 'Kepler Moon',
      category: 'moon',
      parentId: 'kepler-test',
    });

    expect(registry.unregisterBody('kepler-test')).toBe(true);
    expect(registry.getById('kepler-test')).toBeUndefined();
    expect(registry.getById('kepler-test-moon')).toBeUndefined();
    expect(registry.unregisterBody('sun')).toBe(false);
  });

  it('ensures every camera preset references a valid core body', () => {
    const registry = new BodyCatalogRegistry(CORE_SOLAR_SYSTEM_BODIES);
    for (const preset of CAMERA_PRESETS) {
      expect(registry.getById(preset.targetBodyId)).toBeDefined();
      expect(preset.distanceInRadii).toBeGreaterThan(0);
    }
  });
});
