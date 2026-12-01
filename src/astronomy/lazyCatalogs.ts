import { STAR_AND_PLANETS_CATALOG } from './planetsCatalog';
import { COMETS_CATALOG } from './cometsCatalog';
import { SPACECRAFT_AND_SATELLITES_CATALOG } from './spacecraftCatalog';
import type { CelestialBodyDescriptor } from '../types/astronomy';

export type LazyDatasetKey = 'naturalSatellites' | 'dwarfPlanets' | 'asteroids';

export interface LazyCatalogLoadResult {
  key: LazyDatasetKey;
  bodies: readonly CelestialBodyDescriptor[];
  fromCache: boolean;
  loadTimeMs: number;
}

const datasetCache = new Map<LazyDatasetKey, readonly CelestialBodyDescriptor[]>();
const pendingLoads = new Map<LazyDatasetKey, Promise<LazyCatalogLoadResult>>();

/**
 * Startup bodies limited exclusively to default-enabled categories
 * (Planets + Solar Anchor, Comets, Spacecraft).
 * Natural satellites, dwarf planets, and asteroids are omitted until their
 * corresponding layers are activated.
 */
export function buildStartupBodiesForEnabledLayers(enabled: {
  planets?: boolean;
  comets?: boolean;
  spacecraft?: boolean;
}): CelestialBodyDescriptor[] {
  const result: CelestialBodyDescriptor[] = [];
  for (const body of STAR_AND_PLANETS_CATALOG) {
    if (body.category === 'star' || enabled.planets !== false) {
      result.push(body);
    }
  }
  if (enabled.comets !== false) {
    result.push(...COMETS_CATALOG);
  }
  if (enabled.spacecraft !== false) {
    result.push(...SPACECRAFT_AND_SATELLITES_CATALOG);
  }
  return result;
}

/**
 * Synchronously checks whether a lazy catalog dataset has already been imported.
 */
export function isLazyDatasetLoaded(key: LazyDatasetKey): boolean {
  return datasetCache.has(key);
}

/**
 * Returns a summary list of all currently loaded lazy dataset keys.
 */
export function getLoadedLazyDatasets(): LazyDatasetKey[] {
  return Array.from(datasetCache.keys());
}

/**
 * Dynamically imports an astronomical catalog dataset on first activation,
 * caching the result so subsequent layer toggles require zero extra network/parse overhead.
 */
export async function loadLazyDataset(key: LazyDatasetKey): Promise<LazyCatalogLoadResult> {
  const cached = datasetCache.get(key);
  if (cached) {
    return {
      key,
      bodies: cached,
      fromCache: true,
      loadTimeMs: 0,
    };
  }

  const inflight = pendingLoads.get(key);
  if (inflight) {
    return inflight;
  }

  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const promise = (async (): Promise<LazyCatalogLoadResult> => {
    let bodies: readonly CelestialBodyDescriptor[] = [];
    if (key === 'naturalSatellites') {
      const mod = await import('./moonsCatalog');
      bodies = mod.NATURAL_SATELLITES_CATALOG;
    } else if (key === 'dwarfPlanets') {
      const mod = await import('./dwarfPlanetsCatalog');
      bodies = mod.DWARF_PLANETS_CATALOG;
    } else if (key === 'asteroids') {
      const mod = await import('./asteroidsCatalog');
      bodies = mod.ASTEROIDS_CATALOG;
    }

    datasetCache.set(key, bodies);
    pendingLoads.delete(key);
    const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      key,
      bodies,
      fromCache: false,
      loadTimeMs: Math.max(0, endMs - startMs),
    };
  })();

  pendingLoads.set(key, promise);
  return promise;
}

/**
 * Resets internal lazy-load cache (primarily used by automated tests).
 */
export function resetLazyDatasetCache(): void {
  datasetCache.clear();
  pendingLoads.clear();
}
