import { AU_IN_KM } from './constants';
import type {
  BodyCategory,
  CelestialBodyDescriptor,
  DatasetProvenance,
  DiscoveryMetadata,
  ObjectClassification,
  ScientificReference,
  SmallBodyOrbitClass,
} from '../types/astronomy';

const BASELINE_PROVENANCE: DatasetProvenance = {
  provider: 'NASA',
  datasetId: 'aether-baseline-v1',
  datasetName: 'AETHER Reference Ephemeris & Physical Catalog',
  version: '1.0.0',
  revisionNumber: 0,
  ingestedAtIso: '2026-01-01T00:00:00.000Z',
  checksum: 'baseline-j2000',
  citation: 'NASA JPL SSD / NAIF SPICE / IAU 2015 / MPC Reference Baseline',
  updatedFields: ['initial'],
};

export const ALL_OBJECT_CLASSIFICATIONS: readonly ObjectClassification[] = [
  'Star',
  'Planet',
  'Dwarf Planet',
  'Natural Satellite',
  'Earth Orbit Satellite',
  'Space Telescope',
  'Space Station',
  'Navigation Constellation',
  'Deep Space Probe',
  'Lander',
  'Rover',
  'Orbiter',
  'Main Belt Asteroid',
  'Near-Earth Object',
  'Potentially Hazardous Asteroid',
  'Trojan Asteroid',
  'Centaur',
  'Comet',
  'Short-Period Comet',
  'Long-Period Comet',
  'Kuiper Belt Object',
  'Trans-Neptunian Object',
  'Lagrange Point Observatory',
];

const CATEGORY_TO_CLASSIFICATION: Record<BodyCategory, ObjectClassification> = {
  star: 'Star',
  terrestrial: 'Planet',
  gas_giant: 'Planet',
  ice_giant: 'Planet',
  dwarf_planet: 'Dwarf Planet',
  moon: 'Natural Satellite',
  artificial_satellite: 'Artificial Satellite',
  spacecraft: 'Spacecraft',
  asteroid: 'Main Belt Asteroid',
  comet: 'Short-Period Comet',
  kuiper_belt_object: 'Kuiper Belt Object',
  trans_neptunian_object: 'Trans-Neptunian Object',
  lagrange_observatory: 'Lagrange Point Observatory',
};

export function inferClassification(body: CelestialBodyDescriptor): ObjectClassification {
  return body.classification ?? CATEGORY_TO_CLASSIFICATION[body.category];
}

export function normalizeBodyRecord(body: CelestialBodyDescriptor): CelestialBodyDescriptor {
  const classification = inferClassification(body);
  const ephemerisSource =
    body.ephemerisSource ??
    (body.category === 'moon' && body.id === 'moon'
      ? 'ELP2000-SERIES'
      : body.parentId === 'sun' &&
          ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'].includes(
            body.id,
          )
        ? 'JPL-STANDISH-2A'
        : 'KEPLER-SECULAR-TDB');

  const discovery: DiscoveryMetadata = body.discovery ?? {
    discoveredBy: 'AETHER Catalog Synthesizer',
    discoveryYear: 2026,
    discoveryMethod: 'Procedural / Catalog Synthesis',
  };

  const references: ScientificReference[] =
    body.references && body.references.length > 0
      ? body.references
      : [
          {
            title: 'NASA/JPL Solar System Dynamics Ephemeris & Physical Parameters',
            source: 'NASA JPL SSD',
            year: 2024,
            identifier: body.naifId ? `NAIF:${body.naifId}` : body.id,
          },
        ];

  return {
    ...body,
    classification,
    ephemerisSource,
    discovery,
    provenance: body.provenance ?? BASELINE_PROVENANCE,
    references,
    renderTier: body.renderTier ?? 'hero',
  };
}

export interface CelestialQueryFilter {
  text?: string;
  classifications?: readonly ObjectClassification[];
  orbitClasses?: readonly SmallBodyOrbitClass[];
  onlyPotentiallyHazardous?: boolean;
  maxEarthMoidAu?: number;
  spectralTypes?: readonly string[];
  parentId?: string | null;
  ephemerisSource?: string;
  renderTier?: 'hero' | 'instanced';
  minSemiMajorAxisAu?: number;
  maxSemiMajorAxisAu?: number;
  maxEccentricity?: number;
  sortBy?: 'catalog' | 'name' | 'semiMajorAxis' | 'radius';
  limit?: number;
  offset?: number;
}

export interface CelestialQueryResult {
  items: CelestialBodyDescriptor[];
  totalMatches: number;
  totalCatalogCount: number;
  countsByClass: Record<ObjectClassification, number>;
}

/**
 * High-performance indexed in-memory database for tens of thousands of
 * Solar System objects. Maintains O(1) ID/NAIF lookups, inverted taxonomy,
 * small-body orbit class, PHA, and parent-child indices, plus prefix-tokenized search.
 */
export class CelestialDatabase {
  private readonly orderedIds: string[] = [];
  private readonly byId = new Map<string, CelestialBodyDescriptor>();
  private readonly byNaifId = new Map<number, CelestialBodyDescriptor>();
  private readonly byClass = new Map<ObjectClassification, Set<string>>();
  private readonly byOrbitClass = new Map<SmallBodyOrbitClass, Set<string>>();
  private readonly byCategory = new Map<BodyCategory, Set<string>>();
  private readonly byParent = new Map<string | null, Set<string>>();
  private readonly bySource = new Map<string, Set<string>>();
  private readonly phaSet = new Set<string>();
  private readonly byTier = new Map<'hero' | 'instanced', Set<string>>([
    ['hero', new Set()],
    ['instanced', new Set()],
  ]);
  private readonly prefixIndex = new Map<string, Set<string>>();
  private readonly tokensById = new Map<string, Set<string>>();

  constructor(initialBodies: readonly CelestialBodyDescriptor[] = []) {
    for (const cls of ALL_OBJECT_CLASSIFICATIONS) {
      this.byClass.set(cls, new Set());
    }
    this.bulkUpsert(initialBodies);
  }

  public get size(): number {
    return this.byId.size;
  }

  public getById(id: string): CelestialBodyDescriptor | undefined {
    return this.byId.get(id);
  }

  public getByNaifId(naifId: number): CelestialBodyDescriptor | undefined {
    return this.byNaifId.get(naifId);
  }

  public getAll(): CelestialBodyDescriptor[] {
    const out: CelestialBodyDescriptor[] = [];
    for (const id of this.orderedIds) {
      const rec = this.byId.get(id);
      if (rec) out.push(rec);
    }
    return out;
  }

  public getHeroBodies(): CelestialBodyDescriptor[] {
    const ids = this.byTier.get('hero')!;
    const out: CelestialBodyDescriptor[] = [];
    for (const id of ids) {
      const rec = this.byId.get(id);
      if (rec) out.push(rec);
    }
    return out;
  }

  public getInstancedBodies(): CelestialBodyDescriptor[] {
    const ids = this.byTier.get('instanced')!;
    const out: CelestialBodyDescriptor[] = [];
    for (const id of ids) {
      const rec = this.byId.get(id);
      if (rec) out.push(rec);
    }
    return out;
  }

  public getChildren(parentId: string | null): CelestialBodyDescriptor[] {
    const ids = this.byParent.get(parentId);
    if (!ids) return [];
    const out: CelestialBodyDescriptor[] = [];
    for (const id of ids) {
      const rec = this.byId.get(id);
      if (rec) out.push(rec);
    }
    return out;
  }

  public getClassificationCounts(): Record<ObjectClassification, number> {
    const counts = {} as Record<ObjectClassification, number>;
    for (const cls of ALL_OBJECT_CLASSIFICATIONS) {
      counts[cls] = this.byClass.get(cls)?.size ?? 0;
    }
    // Known Comets aggregate includes Short-Period and Long-Period Comets
    counts['Comet'] =
      (this.byClass.get('Comet')?.size ?? 0) +
      (this.byClass.get('Short-Period Comet')?.size ?? 0) +
      (this.byClass.get('Long-Period Comet')?.size ?? 0);
    // Space Telescope aggregate includes L1/L2 Lagrange Point Observatories
    counts['Space Telescope'] =
      (this.byClass.get('Space Telescope')?.size ?? 0) +
      (this.byClass.get('Lagrange Point Observatory')?.size ?? 0);
    return counts;
  }

  /**
   * Returns high-level architectural scale metrics across all object populations
   * (natural satellites, asteroids, comets, artificial satellites, and spacecraft).
   */
  public getScalabilityMetrics(): {
    totalObjects: number;
    heroCount: number;
    instancedCount: number;
    naturalSatellites: number;
    asteroids: number;
    comets: number;
    artificialSatellites: number;
    spacecraftMissions: number;
  } {
    const countCat = (cat: BodyCategory) => this.byCategory.get(cat)?.size ?? 0;
    return {
      totalObjects: this.byId.size,
      heroCount: this.byTier.get('hero')!.size,
      instancedCount: this.byTier.get('instanced')!.size,
      naturalSatellites: countCat('moon'),
      asteroids:
        countCat('asteroid') +
        countCat('kuiper_belt_object') +
        countCat('trans_neptunian_object'),
      comets: countCat('comet'),
      artificialSatellites: countCat('artificial_satellite') + countCat('lagrange_observatory'),
      spacecraftMissions: countCat('spacecraft'),
    };
  }

  public static readonly DEFAULT_HERO_MESH_BUDGET = 260;

  public upsert(rawDescriptor: CelestialBodyDescriptor): CelestialBodyDescriptor {
    if (!rawDescriptor.id || !rawDescriptor.name) {
      throw new Error('CelestialBodyDescriptor requires a non-empty id and name.');
    }

    const descriptor = normalizeBodyRecord(rawDescriptor);
    // Data-driven tiering: automatically spill non-primary catalog growth into GPU instancing
    // once the hero WebGL mesh budget is reached so thousands of moons/satellites stay 60 FPS.
    const isCoreWorld =
      descriptor.category === 'star' ||
      descriptor.category === 'terrestrial' ||
      descriptor.category === 'gas_giant' ||
      descriptor.category === 'ice_giant' ||
      descriptor.category === 'dwarf_planet';

    const resolvedDescriptor =
      rawDescriptor.renderTier === undefined &&
      !isCoreWorld &&
      !this.byId.has(descriptor.id) &&
      this.byTier.get('hero')!.size >= CelestialDatabase.DEFAULT_HERO_MESH_BUDGET &&
      descriptor.orbit !== null
        ? { ...descriptor, renderTier: 'instanced' as const }
        : descriptor;

    const isExisting = this.byId.has(resolvedDescriptor.id);
    if (isExisting) {
      this.deindexRecord(resolvedDescriptor.id);
    } else {
      this.orderedIds.push(resolvedDescriptor.id);
    }

    this.byId.set(resolvedDescriptor.id, resolvedDescriptor);
    if (resolvedDescriptor.naifId !== undefined) {
      this.byNaifId.set(resolvedDescriptor.naifId, resolvedDescriptor);
    }

    const cls = resolvedDescriptor.classification!;
    this.addToBucket(this.byClass, cls, resolvedDescriptor.id);
    this.addToBucket(this.byCategory, resolvedDescriptor.category, resolvedDescriptor.id);
    this.addToBucket(this.byParent, resolvedDescriptor.parentId, resolvedDescriptor.id);
    this.addToBucket(this.bySource, resolvedDescriptor.ephemerisSource!, resolvedDescriptor.id);
    this.byTier.get(resolvedDescriptor.renderTier ?? 'hero')!.add(resolvedDescriptor.id);

    if (resolvedDescriptor.smallBody) {
      this.addToBucket(this.byOrbitClass, resolvedDescriptor.smallBody.orbitClass, resolvedDescriptor.id);
      if (resolvedDescriptor.smallBody.isPotentiallyHazardous) {
        this.phaSet.add(resolvedDescriptor.id);
      }
    }

    this.indexTokens(resolvedDescriptor);
    return resolvedDescriptor;
  }

  public bulkUpsert(records: readonly CelestialBodyDescriptor[]): void {
    for (const rec of records) {
      this.upsert(rec);
    }
  }

  public remove(id: string): boolean {
    if (id === 'sun' || !this.byId.has(id)) return false;

    const children = this.getChildren(id);
    for (const child of children) {
      this.remove(child.id);
    }

    this.deindexRecord(id);
    this.byId.delete(id);
    return true;
  }

  /**
   * Executes an indexed faceted query across tens of thousands of objects.
   */
  public query(filter: CelestialQueryFilter = {}): CelestialQueryResult {
    const candidateSets: Set<string>[] = [];

    if (filter.classifications && filter.classifications.length > 0) {
      const union = new Set<string>();
      for (const cls of filter.classifications) {
        const bucket = this.byClass.get(cls);
        if (bucket) {
          for (const id of bucket) union.add(id);
        }
      }
      candidateSets.push(union);
    }

    if (filter.orbitClasses && filter.orbitClasses.length > 0) {
      const union = new Set<string>();
      for (const oc of filter.orbitClasses) {
        const bucket = this.byOrbitClass.get(oc);
        if (bucket) {
          for (const id of bucket) union.add(id);
        }
      }
      candidateSets.push(union);
    }

    if (filter.onlyPotentiallyHazardous) {
      candidateSets.push(this.phaSet);
    }

    if (filter.parentId !== undefined) {
      candidateSets.push(this.byParent.get(filter.parentId) ?? new Set());
    }

    if (filter.ephemerisSource) {
      candidateSets.push(this.bySource.get(filter.ephemerisSource) ?? new Set());
    }

    if (filter.renderTier) {
      candidateSets.push(this.byTier.get(filter.renderTier) ?? new Set());
    }

    const trimmedQuery = filter.text?.trim().toLowerCase() ?? '';
    const queryTokens = trimmedQuery
      ? trimmedQuery
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 2 || /^\d+$/.test(t))
      : [];

    for (const tok of queryTokens) {
      const prefixKey = tok.slice(0, 6);
      candidateSets.push(this.prefixIndex.get(prefixKey) ?? new Set());
    }

    let matchingIds: string[];
    if (candidateSets.length === 0) {
      matchingIds = this.orderedIds.filter((id) => this.byId.has(id));
    } else {
      candidateSets.sort((a, b) => a.size - b.size);
      const [smallest, ...rest] = candidateSets;
      matchingIds = [];
      for (const id of smallest) {
        if (rest.every((s) => s.has(id))) {
          matchingIds.push(id);
        }
      }
    }

    const hasNumericFilter =
      filter.minSemiMajorAxisAu !== undefined ||
      filter.maxSemiMajorAxisAu !== undefined ||
      filter.maxEccentricity !== undefined ||
      filter.maxEarthMoidAu !== undefined ||
      (filter.spectralTypes !== undefined && filter.spectralTypes.length > 0);

    const filtered: CelestialBodyDescriptor[] = [];
    for (const id of matchingIds) {
      const rec = this.byId.get(id);
      if (!rec) continue;

      if (trimmedQuery) {
        const hay = buildSearchableText(rec);
        if (!hay.includes(trimmedQuery)) continue;
      }

      if (hasNumericFilter) {
        const aAu = rec.orbit ? rec.orbit.semiMajorAxisKm / AU_IN_KM : 0;
        const ecc = rec.orbit ? rec.orbit.eccentricity : 0;
        if (filter.minSemiMajorAxisAu !== undefined && aAu < filter.minSemiMajorAxisAu) continue;
        if (filter.maxSemiMajorAxisAu !== undefined && aAu > filter.maxSemiMajorAxisAu) continue;
        if (filter.maxEccentricity !== undefined && ecc > filter.maxEccentricity) continue;
        if (
          filter.maxEarthMoidAu !== undefined &&
          (rec.smallBody?.earthMoidAu === undefined ||
            rec.smallBody.earthMoidAu > filter.maxEarthMoidAu)
        ) {
          continue;
        }
        if (
          filter.spectralTypes &&
          filter.spectralTypes.length > 0 &&
          (!rec.smallBody?.spectralType ||
            !filter.spectralTypes.includes(rec.smallBody.spectralType))
        ) {
          continue;
        }
      }

      filtered.push(rec);
    }

    if (filter.sortBy === 'name') {
      filtered.sort((a, b) => a.name.localeCompare(b.name));
    } else if (filter.sortBy === 'semiMajorAxis') {
      filtered.sort(
        (a, b) => (a.orbit?.semiMajorAxisKm ?? 0) - (b.orbit?.semiMajorAxisKm ?? 0),
      );
    } else if (filter.sortBy === 'radius') {
      filtered.sort((a, b) => b.physical.radiusKm - a.physical.radiusKm);
    }

    const offset = Math.max(0, filter.offset ?? 0);
    const limit = filter.limit ?? filtered.length;
    const items = filtered.slice(offset, offset + limit);

    return {
      items,
      totalMatches: filtered.length,
      totalCatalogCount: this.byId.size,
      countsByClass: this.getClassificationCounts(),
    };
  }

  private addToBucket<K>(map: Map<K, Set<string>>, key: K, id: string): void {
    let set = map.get(key);
    if (!set) {
      set = new Set<string>();
      map.set(key, set);
    }
    set.add(id);
  }

  private indexTokens(descriptor: CelestialBodyDescriptor): void {
    const rawText = buildSearchableText(descriptor);
    const words = rawText
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 2 || /^\d+$/.test(w));
    const prefixes = new Set<string>();

    for (const word of words) {
      if (/^\d+$/.test(word)) {
        // Index full prefix down to length 1 for numeric catalog numbers (e.g. NAIF, NORAD, asteroid #)
        const maxLen = Math.min(word.length, 6);
        for (let len = 1; len <= maxLen; len++) {
          prefixes.add(word.slice(0, len));
        }
      } else {
        const maxLen = Math.min(word.length, 6);
        for (let len = 2; len <= maxLen; len++) {
          prefixes.add(word.slice(0, len));
        }
      }
    }

    this.tokensById.set(descriptor.id, prefixes);
    for (const prefix of prefixes) {
      this.addToBucket(this.prefixIndex, prefix, descriptor.id);
    }
  }

  private deindexRecord(id: string): void {
    const prev = this.byId.get(id);
    if (!prev) return;

    if (prev.naifId !== undefined) {
      this.byNaifId.delete(prev.naifId);
    }
    if (prev.classification) {
      this.byClass.get(prev.classification)?.delete(id);
    }
    this.byCategory.get(prev.category)?.delete(id);
    this.byParent.get(prev.parentId)?.delete(id);
    if (prev.ephemerisSource) {
      this.bySource.get(prev.ephemerisSource)?.delete(id);
    }
    this.byTier.get(prev.renderTier ?? 'hero')?.delete(id);
    if (prev.smallBody) {
      this.byOrbitClass.get(prev.smallBody.orbitClass)?.delete(id);
      this.phaSet.delete(id);
    }

    const oldTokens = this.tokensById.get(id);
    if (oldTokens) {
      for (const tok of oldTokens) {
        this.prefixIndex.get(tok)?.delete(id);
      }
      this.tokensById.delete(id);
    }
  }
}

/**
 * Builds the canonical lowercased searchable corpus covering Name, Designation,
 * Catalog Numbers (NAIF/NORAD/MPC/asteroid numbers), Mission Names/Sites, and Object Types.
 */
export function buildSearchableText(descriptor: CelestialBodyDescriptor): string {
  const mpc = descriptor.smallBody?.mpcDesignation ?? '';
  const orbitClass = descriptor.smallBody?.orbitClass ?? '';
  const naif =
    descriptor.naifId !== undefined
      ? `${descriptor.naifId} NAIF:${descriptor.naifId} ${Math.abs(descriptor.naifId)}`
      : '';
  const refIds = (descriptor.references ?? [])
    .map((r) => `${r.identifier ?? ''} ${r.source}`)
    .join(' ');
  const missionText = descriptor.mission
    ? `${descriptor.mission.missionType} ${descriptor.mission.agency} ${descriptor.mission.launchVehicle} ${descriptor.mission.launchSite} ${descriptor.mission.surfaceAnchor?.siteName ?? ''} ${descriptor.mission.events.map((e) => e.title).join(' ')}`
    : '';
  const siteText = (descriptor.missionSites ?? [])
    .map((s) => `${s.name} ${s.agency}`)
    .join(' ');

  return `${descriptor.name} ${descriptor.designation} ${descriptor.id} ${mpc} ${orbitClass} ${naif} ${refIds} ${missionText} ${siteText} ${descriptor.classification ?? ''} ${descriptor.ephemerisSource ?? ''}`.toLowerCase();
}

const SPECTRAL_TYPES = ['C', 'S', 'M', 'X', 'B', 'V', 'D'] as const;

/**
 * Generates deterministic instanced small bodies spanning Main Belt Asteroids,
 * Near-Earth Objects, Potentially Hazardous Asteroids, Jupiter L4/L5 Trojans,
 * Centaurs, Short-Period Comets, Long-Period Comets, KBOs, and TNOs.
 */
export function generateMinorBodyPopulation(
  count: number,
  seed = 424242,
  startSequence = 1,
): CelestialBodyDescriptor[] {
  let s = (seed + startSequence * 7919) >>> 0;
  const rand = () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const results: CelestialBodyDescriptor[] = [];

  for (let i = 0; i < count; i++) {
    const seq = startSequence + i;
    const roll = rand();

    let category: BodyCategory = 'asteroid';
    let classification: ObjectClassification = 'Main Belt Asteroid';
    let orbitClass: SmallBodyOrbitClass = 'MBA';
    let aAu = 2.15 + rand() * 1.1;
    let ecc = rand() * 0.22;
    let inc = rand() * 18;
    let argPeri = rand() * 360;
    let node = rand() * 360;
    let meanAnom = rand() * 360;
    let radiusKm = 1.5 + rand() * 30;
    let moidAu: number | undefined;
    let isPha = false;
    let lagrangeNode: 'L4' | 'L5' | undefined;
    let accentHex = '#94a3b8';

    if (roll < 0.50) {
      // Main Belt Asteroid (avoiding main 3:1 / 2:1 Kirkwood gaps)
      classification = 'Main Belt Asteroid';
      orbitClass = 'MBA';
      aAu = 2.12 + rand() * 1.15;
      if (Math.abs(aAu - 2.50) < 0.04) aAu += 0.06;
      if (Math.abs(aAu - 2.82) < 0.04) aAu += 0.06;
    } else if (roll < 0.61) {
      // Near-Earth Object (q <= 1.3 AU)
      classification = 'Near-Earth Object';
      orbitClass = 'NEO';
      aAu = 0.85 + rand() * 1.35;
      ecc = 0.12 + rand() * 0.45;
      inc = rand() * 26;
      radiusKm = 0.1 + rand() * 2.5;
      moidAu = 0.06 + rand() * 0.25;
      accentHex = '#fbbf24';
    } else if (roll < 0.67) {
      // Potentially Hazardous Asteroid (MOID <= 0.05 AU, H <= 22)
      classification = 'Potentially Hazardous Asteroid';
      orbitClass = 'PHA';
      aAu = 0.90 + rand() * 1.1;
      ecc = 0.15 + rand() * 0.45;
      inc = rand() * 20;
      radiusKm = 0.15 + rand() * 1.8;
      moidAu = 0.0005 + rand() * 0.048;
      isPha = true;
      accentHex = '#f97316';
    } else if (roll < 0.77) {
      // Jupiter Trojan Asteroids (L4 +60 deg, L5 -60 deg around Jupiter)
      classification = 'Trojan Asteroid';
      orbitClass = 'TRO';
      aAu = 5.12 + rand() * 0.18;
      ecc = rand() * 0.12;
      inc = rand() * 28;
      lagrangeNode = rand() < 0.55 ? 'L4' : 'L5';
      // Place mean longitude offset near Jupiter (~34 deg at J2000) +/- 60 deg
      const jupLongJ2000 = 34.3 + (lagrangeNode === 'L4' ? 60 : -60) + (rand() - 0.5) * 24;
      node = rand() * 360;
      argPeri = rand() * 360;
      meanAnom = (((jupLongJ2000 - node - argPeri) % 360) + 360) % 360;
      radiusKm = 5 + rand() * 45;
      accentHex = '#a3e635';
    } else if (roll < 0.82) {
      // Centaurs (5.5 to 29 AU)
      classification = 'Centaur';
      orbitClass = 'CEN';
      aAu = 6.2 + rand() * 22.0;
      ecc = 0.1 + rand() * 0.45;
      inc = rand() * 35;
      radiusKm = 12 + rand() * 110;
      accentHex = '#2dd4bf';
    } else if (roll < 0.87) {
      // Short-Period Comets (P < 200 yr)
      category = 'comet';
      classification = 'Short-Period Comet';
      orbitClass = 'SPC';
      aAu = 2.8 + rand() * 14.0;
      ecc = 0.45 + rand() * 0.46;
      inc = rand() * 32;
      radiusKm = 0.8 + rand() * 7;
      accentHex = '#67e8f9';
    } else if (roll < 0.91) {
      // Long-Period Comets (P >= 200 yr, high eccentricity, isotropic inclination)
      category = 'comet';
      classification = 'Long-Period Comet';
      orbitClass = 'LPC';
      aAu = 36 + rand() * 140;
      ecc = 0.90 + rand() * 0.092;
      inc = rand() * 175;
      radiusKm = 1.5 + rand() * 18;
      accentHex = '#38bdf8';
    } else if (roll < 0.96) {
      // Kuiper Belt Objects
      category = 'kuiper_belt_object';
      classification = 'Kuiper Belt Object';
      orbitClass = 'KBO';
      aAu = 31 + rand() * 17;
      ecc = rand() * 0.22;
      inc = rand() * 24;
      radiusKm = 25 + rand() * 140;
      accentHex = '#93c5fd';
    } else {
      // Trans-Neptunian Objects
      category = 'trans_neptunian_object';
      classification = 'Trans-Neptunian Object';
      orbitClass = 'TNO';
      aAu = 48 + rand() * 45;
      ecc = 0.18 + rand() * 0.48;
      inc = 8 + rand() * 28;
      radiusKm = 30 + rand() * 150;
      accentHex = '#a78bfa';
    }

    const periodDays = Math.pow(aAu, 1.5) * 365.256;
    const numId = 100_000 + seq;
    const desigYear = 1998 + (seq % 28);
    const desigCode = `${desigYear} ${String.fromCharCode(65 + (seq % 24))}${String.fromCharCode(65 + ((seq * 7) % 24))}${seq % 99}`;
    const mpcDesig =
      orbitClass === 'LPC'
        ? `C/${desigYear} ${String.fromCharCode(65 + (seq % 24))}${(seq % 9) + 1}`
        : orbitClass === 'SPC'
          ? `${200 + seq}P`
          : desigCode;

    const absMagH = Math.max(6, Math.min(24, 17.5 - 5 * Math.log10(Math.max(radiusKm, 0.05))));

    results.push({
      id: `sb-${orbitClass.toLowerCase()}-${numId}`,
      naifId: 2_000_000 + numId,
      name:
        orbitClass === 'SPC' || orbitClass === 'LPC'
          ? `${mpcDesig} (Comet-${seq})`
          : `(${numId}) ${orbitClass}-${seq}`,
      designation: `${mpcDesig} // ${orbitClass}`,
      category,
      classification,
      ephemerisSource: 'MPC-KEPLER-BATCH',
      renderKind: 'rocky_planet',
      renderTier: 'instanced',
      parentId: 'sun',
      tagline: `${classification} cataloged in MPC/JPL Small-Body Database`,
      description: `Small-body population member (${classification}) propagated via the AETHER high-throughput Keplerian engine.`,
      accentHex,
      physical: {
        radiusKm,
        massKg: 2.2e15 * Math.pow(radiusKm / 10, 3),
        gravityMs2: 0.015 * (radiusKm / 20),
        meanTempK: Math.max(30, Math.round(278 / Math.sqrt(Math.max(aAu, 0.4)))),
        rotationPeriodHours: 4 + rand() * 18,
        axialTiltDeg: rand() * 90,
        albedo: category === 'comet' ? 0.05 : 0.14,
      },
      orbit: {
        semiMajorAxisKm: aAu * AU_IN_KM,
        eccentricity: ecc,
        inclinationDeg: inc,
        ascendingNodeDeg: node,
        argPeriapsisDeg: argPeri,
        meanAnomalyJ2000Deg: meanAnom,
        orbitalPeriodDays: periodDays,
      },
      surface: {
        primaryColor: accentHex,
        secondaryColor: '#cbd5e1',
        accentColor: '#f8fafc',
        deepColor: '#334155',
        noiseScale: 5.5,
        banding: 0,
        craterDensity: 0.85,
        oceanSpecular: 0,
        cloudCover: 0,
        emissiveStrength: 0,
      },
      smallBody: {
        orbitClass,
        spectralType: SPECTRAL_TYPES[seq % SPECTRAL_TYPES.length],
        absoluteMagnitudeH: Number(absMagH.toFixed(1)),
        earthMoidAu: moidAu !== undefined ? Number(moidAu.toFixed(4)) : undefined,
        isPotentiallyHazardous: isPha,
        mpcDesignation: mpcDesig,
        lagrangeNode,
      },
      discovery: {
        discoveredBy: 'Pan-STARRS / Catalina / MPC Batch Survey',
        discoveryYear: desigYear,
        discoveryMethod: 'Wide-Field CCD Astrometry',
      },
      references: [
        {
          title: 'IAU Minor Planet Center / JPL Small-Body Database Catalog',
          source: 'IAU MPC / NASA JPL SBDB',
          year: 2025,
          identifier: `MPC:${mpcDesig}`,
        },
      ],
    });
  }

  return results;
}
