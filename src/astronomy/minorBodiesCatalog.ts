import { ASTEROIDS_CATALOG } from './asteroidsCatalog';
import { COMETS_CATALOG } from './cometsCatalog';
import { DWARF_PLANETS_CATALOG } from './dwarfPlanetsCatalog';
import type { CelestialBodyDescriptor } from '../types/astronomy';

/**
 * Combined catalog of Dwarf Planets, Asteroids, Comets, Kuiper Belt Objects,
 * and Trans-Neptunian Objects preserved for full-catalog validation & tests.
 */
export const MINOR_AND_MISSION_CATALOG: readonly CelestialBodyDescriptor[] = [
  ...DWARF_PLANETS_CATALOG,
  ...ASTEROIDS_CATALOG,
  ...COMETS_CATALOG,
];
