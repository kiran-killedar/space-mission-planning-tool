import { BodyCatalogRegistry } from './BodyCatalogRegistry';
import { MINOR_AND_MISSION_CATALOG } from './minorBodiesCatalog';
import { NATURAL_SATELLITES_CATALOG } from './moonsCatalog';
import { STAR_AND_PLANETS_CATALOG, createFuturePlanetDescriptor } from './planetsCatalog';
import { SPACECRAFT_AND_SATELLITES_CATALOG } from './spacecraftCatalog';
import type { CelestialBodyDescriptor } from '../types/astronomy';

export { BodyCatalogRegistry, STAR_AND_PLANETS_CATALOG, createFuturePlanetDescriptor };

/**
 * Complete reference Solar System catalog combining stars/planets, natural satellites,
 * spacecraft/artificial satellites, dwarf planets, asteroids, comets, KBOs, and TNOs.
 */
export const CORE_SOLAR_SYSTEM_BODIES: readonly CelestialBodyDescriptor[] = [
  ...STAR_AND_PLANETS_CATALOG,
  ...NATURAL_SATELLITES_CATALOG,
  ...SPACECRAFT_AND_SATELLITES_CATALOG,
  ...MINOR_AND_MISSION_CATALOG,
];
