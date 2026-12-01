import type { LazyDatasetKey } from '../../astronomy/lazyCatalogs';
import type { CelestialBodyDescriptor } from '../../types/astronomy';

/**
 * Primary and auxiliary simulation/rendering layer identifiers.
 * Extensible via `LayerManager.registerCustomLayer(...)` without modifying core logic.
 */
export type CoreLayerId =
  | 'planets'
  | 'naturalSatellites'
  | 'dwarfPlanets'
  | 'comets'
  | 'asteroids'
  | 'spacecraft'
  | 'trails'
  | 'orbits'
  | 'labels'
  | 'icons'
  | 'userInterface'
  | 'atmospheres'
  | 'eclipticGrid'
  | 'lunarHexGrid'
  | 'missionSites'
  | 'minorBelts';

export type LayerGroup = 'objects' | 'overlays' | 'interface' | 'scientific';

export type LayerPresetId =
  | 'startup-default'
  | 'essential'
  | 'mission-planning'
  | 'small-body'
  | 'full-scientific'
  | 'custom';

export interface LayerStateMap {
  // Primary 11 required layers
  planets: boolean;
  naturalSatellites: boolean;
  dwarfPlanets: boolean;
  comets: boolean;
  asteroids: boolean;
  spacecraft: boolean;
  trails: boolean;
  orbits: boolean;
  labels: boolean;
  icons: boolean;
  userInterface: boolean;
  // Supporting scientific visual layers
  atmospheres: boolean;
  eclipticGrid: boolean;
  lunarHexGrid: boolean;
  missionSites: boolean;
  minorBelts: boolean;
}

export interface LayerDefinition {
  id: keyof LayerStateMap;
  label: string;
  shortLabel: string;
  group: LayerGroup;
  description: string;
  defaultEnabled: boolean;
  lazyDatasetKey?: LazyDatasetKey;
  suspendsSimulation?: boolean;
}

export interface LayerPresetDefinition {
  id: Exclude<LayerPresetId, 'custom'>;
  label: string;
  description: string;
  enabledLayers: readonly (keyof LayerStateMap)[];
}

export interface LayerPerformanceSnapshot {
  totalRegisteredObjects: number;
  activeSimulatedObjects: number;
  activeRenderedObjects: number;
  suspendedObjects: number;
  orbitLinesActive: number;
  trailsActive: number;
  labelsProjected: number;
  iconsRendered: number;
  lastSimCpuMs: number;
  lastRenderCpuMs: number;
  estimatedDrawCallsSaved: number;
  lazyDatasetsLoaded: LazyDatasetKey[];
  layerObjectCounts: Record<keyof LayerStateMap, number>;
}

/**
 * Authoritative default startup layer configuration:
 * Enabled: Planets, Comets, Spacecraft, Trails, Orbits, Labels, Icons, User Interface.
 * Disabled: Natural Satellites, Dwarf Planets, Asteroids.
 */
export const DEFAULT_LAYER_STATE: Readonly<LayerStateMap> = {
  planets: true,
  naturalSatellites: false,
  dwarfPlanets: false,
  comets: true,
  asteroids: false,
  spacecraft: true,
  trails: true,
  orbits: true,
  labels: true,
  icons: true,
  userInterface: true,
  atmospheres: true,
  eclipticGrid: true,
  lunarHexGrid: true,
  missionSites: true,
  minorBelts: true,
};

export const LAYER_DEFINITIONS: readonly LayerDefinition[] = [
  {
    id: 'planets',
    label: 'Planets',
    shortLabel: 'Planets',
    group: 'objects',
    description: 'Major Solar System planets (Mercury through Neptune) and custom worlds',
    defaultEnabled: true,
    suspendsSimulation: true,
  },
  {
    id: 'naturalSatellites',
    label: 'Natural Satellites',
    shortLabel: 'Moons',
    group: 'objects',
    description: 'Planetary moon systems (lazy-loaded on activation)',
    defaultEnabled: false,
    lazyDatasetKey: 'naturalSatellites',
    suspendsSimulation: true,
  },
  {
    id: 'dwarfPlanets',
    label: 'Dwarf Planets',
    shortLabel: 'Dwarfs',
    group: 'objects',
    description: 'IAU dwarf planets, Kuiper Belt & TNO worlds (lazy-loaded on activation)',
    defaultEnabled: false,
    lazyDatasetKey: 'dwarfPlanets',
    suspendsSimulation: true,
  },
  {
    id: 'comets',
    label: 'Comets',
    shortLabel: 'Comets',
    group: 'objects',
    description: 'Short-period and long-period cometary nuclei and comae',
    defaultEnabled: true,
    suspendsSimulation: true,
  },
  {
    id: 'asteroids',
    label: 'Asteroids',
    shortLabel: 'Asteroids',
    group: 'objects',
    description: 'Main Belt, NEO, PHA, Trojan & Centaur populations (lazy-loaded)',
    defaultEnabled: false,
    lazyDatasetKey: 'asteroids',
    suspendsSimulation: true,
  },
  {
    id: 'spacecraft',
    label: 'Spacecraft',
    shortLabel: 'Spacecraft',
    group: 'objects',
    description: 'Deep-space probes, orbiters, rovers, telescopes & orbital constellations',
    defaultEnabled: true,
    suspendsSimulation: true,
  },
  {
    id: 'trails',
    label: 'Trails',
    shortLabel: 'Trails',
    group: 'overlays',
    description: 'Spacecraft past cruise wakes and future mission trajectory arcs',
    defaultEnabled: true,
    suspendsSimulation: true,
  },
  {
    id: 'orbits',
    label: 'Orbits',
    shortLabel: 'Orbits',
    group: 'overlays',
    description: 'Ephemeris-sampled orbital ellipses and osculating path rings',
    defaultEnabled: true,
    suspendsSimulation: true,
  },
  {
    id: 'labels',
    label: 'Labels',
    shortLabel: 'Labels',
    group: 'overlays',
    description: 'Projected 2D object identification text and range callouts',
    defaultEnabled: true,
    suspendsSimulation: true,
  },
  {
    id: 'icons',
    label: 'Icons',
    shortLabel: 'Icons',
    group: 'overlays',
    description: 'Targeting reticles, marker dots, SSB origin glyph, and mission event nodes',
    defaultEnabled: true,
    suspendsSimulation: true,
  },
  {
    id: 'userInterface',
    label: 'User Interface',
    shortLabel: 'UI HUD',
    group: 'interface',
    description: 'Mission-control floating HUD drawers, telemetry bars, and timelines',
    defaultEnabled: true,
  },
  {
    id: 'atmospheres',
    label: 'Atmospheres',
    shortLabel: 'Atmos',
    group: 'scientific',
    description: 'Rayleigh/Mie scattering shells and volumetric cloud decks',
    defaultEnabled: true,
  },
  {
    id: 'eclipticGrid',
    label: 'Ecliptic Grid',
    shortLabel: 'Grid',
    group: 'scientific',
    description: 'Heliocentric J2000 ecliptic polar coordinate grid',
    defaultEnabled: true,
  },
  {
    id: 'lunarHexGrid',
    label: 'Lunar Hex Grid',
    shortLabel: 'Hex Grid',
    group: 'scientific',
    description: 'Selenographic hexagonal coordinate overlay',
    defaultEnabled: true,
  },
  {
    id: 'missionSites',
    label: 'Mission Sites',
    shortLabel: 'Sites',
    group: 'scientific',
    description: 'Planetary landing sites and surface beacon pins',
    defaultEnabled: true,
  },
  {
    id: 'minorBelts',
    label: 'Minor Belts GPU',
    shortLabel: 'Belts',
    group: 'scientific',
    description: 'GPU-instanced asteroid and Kuiper belt particle fields',
    defaultEnabled: true,
  },
];

const AUXILIARY_SCIENTIFIC_LAYERS: readonly (keyof LayerStateMap)[] = [
  'atmospheres',
  'eclipticGrid',
  'lunarHexGrid',
  'missionSites',
  'minorBelts',
];

export const LAYER_PRESETS: readonly LayerPresetDefinition[] = [
  {
    id: 'essential',
    label: 'Essential View',
    description: 'Clean navigation focus: Planets, Spacecraft, and Labels only',
    enabledLayers: ['planets', 'spacecraft', 'labels', 'userInterface'],
  },
  {
    id: 'mission-planning',
    label: 'Mission Planning View',
    description: 'Planets, Natural Satellites, Spacecraft, Trails, Orbits, and Labels',
    enabledLayers: [
      'planets',
      'naturalSatellites',
      'spacecraft',
      'trails',
      'orbits',
      'labels',
      'userInterface',
      'atmospheres',
      'missionSites',
    ],
  },
  {
    id: 'small-body',
    label: 'Small Body View',
    description: 'Asteroids, Comets, Dwarf Planets, and Labels for catalog survey',
    enabledLayers: [
      'asteroids',
      'comets',
      'dwarfPlanets',
      'labels',
      'userInterface',
      'minorBelts',
    ],
  },
  {
    id: 'full-scientific',
    label: 'Full Scientific View',
    description: 'All astronomical catalogs, trajectories, overlays, and scientific layers enabled',
    enabledLayers: [
      'planets',
      'naturalSatellites',
      'dwarfPlanets',
      'comets',
      'asteroids',
      'spacecraft',
      'trails',
      'orbits',
      'labels',
      'icons',
      'userInterface',
      ...AUXILIARY_SCIENTIFIC_LAYERS,
    ],
  },
  {
    id: 'startup-default',
    label: 'Default Startup',
    description: 'Balanced high-FPS startup profile (Moons, Dwarf Planets & Asteroids deferred)',
    enabledLayers: [
      'planets',
      'comets',
      'spacecraft',
      'trails',
      'orbits',
      'labels',
      'icons',
      'userInterface',
      ...AUXILIARY_SCIENTIFIC_LAYERS,
    ],
  },
];

const BODY_CATEGORY_TO_LAYER: Record<CelestialBodyDescriptor['category'], keyof LayerStateMap> = {
  star: 'planets',
  terrestrial: 'planets',
  gas_giant: 'planets',
  ice_giant: 'planets',
  moon: 'naturalSatellites',
  dwarf_planet: 'dwarfPlanets',
  kuiper_belt_object: 'dwarfPlanets',
  trans_neptunian_object: 'dwarfPlanets',
  comet: 'comets',
  asteroid: 'asteroids',
  spacecraft: 'spacecraft',
  artificial_satellite: 'spacecraft',
  lagrange_observatory: 'spacecraft',
};

/**
 * Resolves any CelestialBodyDescriptor (or category) to its controlling LayerManager category.
 * Extensible via custom category overrides if future object classes are introduced.
 */
export function classifyBodyToLayer(
  body: Pick<CelestialBodyDescriptor, 'category'>,
  overrides?: ReadonlyMap<string, keyof LayerStateMap>,
): keyof LayerStateMap {
  const override = overrides?.get(body.category);
  if (override) return override;
  return BODY_CATEGORY_TO_LAYER[body.category] ?? 'asteroids';
}

export function createDefaultLayerState(): LayerStateMap {
  return { ...DEFAULT_LAYER_STATE };
}

export function buildLayerStateForPreset(presetId: Exclude<LayerPresetId, 'custom'>): LayerStateMap {
  if (presetId === 'startup-default') {
    return createDefaultLayerState();
  }
  const preset = LAYER_PRESETS.find((p) => p.id === presetId);
  const next: LayerStateMap = {
    planets: false,
    naturalSatellites: false,
    dwarfPlanets: false,
    comets: false,
    asteroids: false,
    spacecraft: false,
    trails: false,
    orbits: false,
    labels: false,
    icons: false,
    userInterface: true,
    atmospheres: false,
    eclipticGrid: false,
    lunarHexGrid: false,
    missionSites: false,
    minorBelts: false,
  };
  if (preset) {
    for (const id of preset.enabledLayers) {
      next[id] = true;
    }
  }
  return next;
}

export function inferMatchingPreset(layers: Readonly<LayerStateMap>): LayerPresetId {
  for (const preset of LAYER_PRESETS) {
    const expected = buildLayerStateForPreset(preset.id);
    const primaryKeys: (keyof LayerStateMap)[] = [
      'planets',
      'naturalSatellites',
      'dwarfPlanets',
      'comets',
      'asteroids',
      'spacecraft',
      'trails',
      'orbits',
      'labels',
      'icons',
      'userInterface',
    ];
    const matches = primaryKeys.every((k) => expected[k] === layers[k]);
    if (matches) return preset.id;
  }
  return 'custom';
}

export function getLazyDatasetsRequiredForLayers(
  layers: Readonly<LayerStateMap>,
): LazyDatasetKey[] {
  const keys: LazyDatasetKey[] = [];
  for (const def of LAYER_DEFINITIONS) {
    if (def.lazyDatasetKey && layers[def.id]) {
      keys.push(def.lazyDatasetKey);
    }
  }
  return keys;
}

/**
 * Centralized Layer Manager handling:
 * - Layer visibility & simulation state
 * - Object-to-layer registration and O(1) lookup
 * - Preset switching & extensible category mappings
 * - Live CPU/GPU suspension accounting & performance metrics
 */
export class LayerManager {
  private layers: LayerStateMap;
  private activePreset: LayerPresetId;
  private readonly objectLayerById = new Map<string, keyof LayerStateMap>();
  private readonly starObjectIds = new Set<string>();
  private readonly layerObjectBuckets = new Map<keyof LayerStateMap, Set<string>>();
  private readonly customCategoryMappings = new Map<string, keyof LayerStateMap>();
  private readonly customLayerDefinitions = new Map<string, LayerDefinition>();
  private readonly listeners = new Set<() => void>();

  private lastSimCpuMs = 0;
  private lastRenderCpuMs = 0;
  private orbitLinesActive = 0;
  private trailsActive = 0;
  private labelsProjected = 0;
  private iconsRendered = 0;
  private lazyDatasetsLoaded: LazyDatasetKey[] = [];

  constructor(initialLayers?: Partial<LayerStateMap>) {
    this.layers = { ...DEFAULT_LAYER_STATE, ...initialLayers };
    this.activePreset = inferMatchingPreset(this.layers);
    for (const def of LAYER_DEFINITIONS) {
      this.layerObjectBuckets.set(def.id, new Set());
    }
  }

  public getState(): Readonly<LayerStateMap> {
    return this.layers;
  }

  public getActivePreset(): LayerPresetId {
    return this.activePreset;
  }

  public isEnabled(layerId: keyof LayerStateMap): boolean {
    return this.layers[layerId];
  }

  public setLayer(layerId: keyof LayerStateMap, enabled: boolean): void {
    if (this.layers[layerId] === enabled) return;
    this.layers = { ...this.layers, [layerId]: enabled };
    this.activePreset = inferMatchingPreset(this.layers);
    this.notify();
  }

  public toggleLayer(layerId: keyof LayerStateMap): boolean {
    const next = !this.layers[layerId];
    this.setLayer(layerId, next);
    return next;
  }

  public setLayers(nextLayers: LayerStateMap, presetId?: LayerPresetId): void {
    this.layers = { ...nextLayers };
    this.activePreset = presetId ?? inferMatchingPreset(this.layers);
    this.notify();
  }

  public applyPreset(presetId: Exclude<LayerPresetId, 'custom'>): LayerStateMap {
    const next = buildLayerStateForPreset(presetId);
    this.layers = next;
    this.activePreset = presetId;
    this.notify();
    return next;
  }

  /**
   * Registers an object into the Layer Manager for visibility, culling, and simulation scheduling.
   */
  public registerObject(body: Pick<CelestialBodyDescriptor, 'id' | 'category'>): keyof LayerStateMap {
    const prevLayer = this.objectLayerById.get(body.id);
    if (prevLayer) {
      this.layerObjectBuckets.get(prevLayer)?.delete(body.id);
    }

    const layerId = classifyBodyToLayer(body, this.customCategoryMappings);
    this.objectLayerById.set(body.id, layerId);
    if (body.category === 'star') {
      this.starObjectIds.add(body.id);
    } else {
      this.starObjectIds.delete(body.id);
    }

    let bucket = this.layerObjectBuckets.get(layerId);
    if (!bucket) {
      bucket = new Set();
      this.layerObjectBuckets.set(layerId, bucket);
    }
    bucket.add(body.id);
    return layerId;
  }

  public syncCatalogObjects(bodies: readonly Pick<CelestialBodyDescriptor, 'id' | 'category'>[]): void {
    const nextIds = new Set(bodies.map((b) => b.id));
    for (const existingId of this.objectLayerById.keys()) {
      if (!nextIds.has(existingId)) {
        this.unregisterObject(existingId);
      }
    }
    for (const body of bodies) {
      this.registerObject(body);
    }
  }

  public unregisterObject(id: string): void {
    const prev = this.objectLayerById.get(id);
    if (prev) {
      this.layerObjectBuckets.get(prev)?.delete(id);
      this.objectLayerById.delete(id);
    }
    this.starObjectIds.delete(id);
  }

  /**
   * Allows future plugins/catalogs to bind new object categories to existing or custom layers.
   */
  public registerCategoryMapping(category: string, layerId: keyof LayerStateMap): void {
    this.customCategoryMappings.set(category, layerId);
  }

  public registerLayerMetadata(definition: LayerDefinition): void {
    this.customLayerDefinitions.set(definition.id, definition);
    if (!this.layerObjectBuckets.has(definition.id)) {
      this.layerObjectBuckets.set(definition.id, new Set());
    }
  }

  public getLayerForBody(body: Pick<CelestialBodyDescriptor, 'id' | 'category'>): keyof LayerStateMap {
    return (
      this.objectLayerById.get(body.id) ??
      classifyBodyToLayer(body, this.customCategoryMappings)
    );
  }

  /**
   * Determines whether a body's 3D geometry should be visible & rendered.
   * Solar anchor (`category === 'star'`) remains visible so lighting/barycenter remain valid.
   */
  public isBodyRendered(body: Pick<CelestialBodyDescriptor, 'id' | 'category'>): boolean {
    if (body.category === 'star' || this.starObjectIds.has(body.id)) {
      return true;
    }
    return this.layers[this.getLayerForBody(body)];
  }

  /**
   * Determines whether orbital calculation, LOD, and frame updates should execute for a body.
   */
  public isBodySimulated(body: Pick<CelestialBodyDescriptor, 'id' | 'category'>): boolean {
    return this.isBodyRendered(body);
  }

  /**
   * Filters a list of descriptors down to strictly the active simulated subset,
   * suspending CPU ephemeris math for all disabled layers.
   */
  public filterActiveBodies<T extends Pick<CelestialBodyDescriptor, 'id' | 'category'>>(
    bodies: readonly T[],
  ): T[] {
    const active: T[] = [];
    for (let i = 0; i < bodies.length; i++) {
      if (this.isBodySimulated(bodies[i])) {
        active.push(bodies[i]);
      }
    }
    return active;
  }

  public recordFrameTelemetry(metrics: {
    simCpuMs?: number;
    renderCpuMs?: number;
    orbitLinesActive?: number;
    trailsActive?: number;
    labelsProjected?: number;
    iconsRendered?: number;
    lazyDatasetsLoaded?: LazyDatasetKey[];
  }): void {
    if (metrics.simCpuMs !== undefined) this.lastSimCpuMs = metrics.simCpuMs;
    if (metrics.renderCpuMs !== undefined) this.lastRenderCpuMs = metrics.renderCpuMs;
    if (metrics.orbitLinesActive !== undefined) this.orbitLinesActive = metrics.orbitLinesActive;
    if (metrics.trailsActive !== undefined) this.trailsActive = metrics.trailsActive;
    if (metrics.labelsProjected !== undefined) this.labelsProjected = metrics.labelsProjected;
    if (metrics.iconsRendered !== undefined) this.iconsRendered = metrics.iconsRendered;
    if (metrics.lazyDatasetsLoaded !== undefined) {
      this.lazyDatasetsLoaded = metrics.lazyDatasetsLoaded;
    }
  }

  public getPerformanceSnapshot(totalAvailableIncludingDeferred?: number): LayerPerformanceSnapshot {
    const counts = {} as Record<keyof LayerStateMap, number>;
    let totalRegistered = 0;
    let activeRendered = 0;

    for (const def of LAYER_DEFINITIONS) {
      const bucketSize = this.layerObjectBuckets.get(def.id)?.size ?? 0;
      counts[def.id] = bucketSize;
      totalRegistered += bucketSize;
      if (this.layers[def.id]) {
        activeRendered += bucketSize;
      } else if (def.id === 'planets') {
        activeRendered += this.starObjectIds.size;
      }
    }

    const totalScope = Math.max(totalRegistered, totalAvailableIncludingDeferred ?? totalRegistered);
    const suspended = Math.max(0, totalScope - activeRendered);
    // Each active hero body renders surface + orbit + optional atmosphere/trail (~2.2 draw calls saved)
    const estimatedDrawCallsSaved = Math.round(
      suspended * 2 +
        (this.layers.orbits ? 0 : activeRendered) +
        (this.layers.trails ? 0 : Math.min(counts.spacecraft ?? 0, 17)),
    );

    return {
      totalRegisteredObjects: totalRegistered,
      activeSimulatedObjects: activeRendered,
      activeRenderedObjects: activeRendered,
      suspendedObjects: suspended,
      orbitLinesActive: this.orbitLinesActive,
      trailsActive: this.trailsActive,
      labelsProjected: this.labelsProjected,
      iconsRendered: this.iconsRendered,
      lastSimCpuMs: this.lastSimCpuMs,
      lastRenderCpuMs: this.lastRenderCpuMs,
      estimatedDrawCallsSaved,
      lazyDatasetsLoaded: [...this.lazyDatasetsLoaded],
      layerObjectCounts: counts,
    };
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
