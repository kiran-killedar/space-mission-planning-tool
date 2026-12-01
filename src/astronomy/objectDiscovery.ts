import { AU_IN_KM } from './constants';
import type { CelestialDatabase } from './CelestialDatabase';
import type { ScientificEphemerisEngine } from './ephemerisEngine';
import { evaluateMissionTimeline } from './spacecraftFramework';
import type { AstronomicalTimeSnapshot } from './timeEngine';
import type {
  BodyEphemerisState,
  CelestialBodyDescriptor,
  ObjectClassification,
} from '../types/astronomy';

export type DiscoverySearchField =
  | 'all'
  | 'name'
  | 'designation'
  | 'catalog'
  | 'mission'
  | 'type';

export type DiscoveryCategoryFilter =
  | 'all'
  | 'planets'
  | 'dwarf_planets'
  | 'moons'
  | 'asteroids'
  | 'comets'
  | 'satellites'
  | 'spacecraft';

export type DiscoveryMatchField =
  | 'name'
  | 'designation'
  | 'catalog'
  | 'mission'
  | 'type';

export type DiscoverySortBy =
  | 'relevance'
  | 'catalog'
  | 'name'
  | 'semiMajorAxis'
  | 'radius';

export interface DiscoveryCategoryMeta {
  id: DiscoveryCategoryFilter;
  label: string;
  classifications: readonly ObjectClassification[] | null;
}

export const DISCOVERY_CATEGORIES: readonly DiscoveryCategoryMeta[] = [
  { id: 'all', label: 'All Objects', classifications: null },
  { id: 'planets', label: 'Planets', classifications: ['Planet'] },
  { id: 'dwarf_planets', label: 'Dwarf Planets', classifications: ['Dwarf Planet'] },
  { id: 'moons', label: 'Moons', classifications: ['Natural Satellite'] },
  {
    id: 'asteroids',
    label: 'Asteroids',
    classifications: [
      'Main Belt Asteroid',
      'Near-Earth Object',
      'Potentially Hazardous Asteroid',
      'Trojan Asteroid',
      'Centaur',
      'Asteroid',
    ],
  },
  {
    id: 'comets',
    label: 'Comets',
    classifications: ['Comet', 'Short-Period Comet', 'Long-Period Comet'],
  },
  {
    id: 'satellites',
    label: 'Satellites',
    classifications: [
      'Earth Orbit Satellite',
      'Navigation Constellation',
      'Space Telescope',
      'Lagrange Point Observatory',
      'Artificial Satellite',
    ],
  },
  {
    id: 'spacecraft',
    label: 'Spacecraft',
    classifications: [
      'Spacecraft',
      'Space Station',
      'Deep Space Probe',
      'Lander',
      'Rover',
      'Orbiter',
    ],
  },
];

export const SEARCH_FIELD_OPTIONS: readonly {
  id: DiscoverySearchField;
  label: string;
  placeholder: string;
}[] = [
  {
    id: 'all',
    label: 'All Fields',
    placeholder: 'Search name, designation (2004 MN4), catalog # (NORAD:25544 / -170), mission, or type...',
  },
  { id: 'name', label: 'Name', placeholder: 'Search official object name (e.g. Europa, Apophis, Cassini)...' },
  {
    id: 'designation',
    label: 'Designation',
    placeholder: 'Search MPC / IAU designation (e.g. 2004 MN4, C/1995 O1, SOL-III)...',
  },
  {
    id: 'catalog',
    label: 'Catalog #',
    placeholder: 'Search catalog ID (e.g. NAIF 399, -170, NORAD:25544, 99942)...',
  },
  {
    id: 'mission',
    label: 'Mission',
    placeholder: 'Search mission, agency, rocket, or landing site (e.g. Apollo 11, Jezero, Titan IIIE)...',
  },
  {
    id: 'type',
    label: 'Object Type',
    placeholder: 'Search classification or orbit class (e.g. Rover, Deep Space Probe, PHA)...',
  },
];

export interface DiscoveryQueryOptions {
  text?: string;
  searchField?: DiscoverySearchField;
  category?: DiscoveryCategoryFilter;
  onlyPotentiallyHazardous?: boolean;
  sortBy?: DiscoverySortBy;
  limit?: number;
  offset?: number;
}

export interface DiscoveryHit {
  body: CelestialBodyDescriptor;
  score: number;
  matchedFields: DiscoveryMatchField[];
  primaryMatchedField: DiscoveryMatchField;
  catalogNumbers: string[];
  missionSummary: string | null;
}

export interface DiscoveryResult {
  hits: DiscoveryHit[];
  totalMatches: number;
  totalCatalogCount: number;
  categoryCounts: Record<DiscoveryCategoryFilter, number>;
  queryTimeMs: number;
}

export interface AutocompleteSuggestion {
  body: CelestialBodyDescriptor;
  primaryLabel: string;
  subLabel: string;
  badge: string;
  matchedField: DiscoveryMatchField;
  catalogLabel: string;
  score: number;
}

export interface ScientificMetadataPreview {
  body: CelestialBodyDescriptor;
  parentName: string;
  catalogNumbers: string[];
  ephemerisSource: string;
  orbitSummary: {
    semiMajorAxisKm: number | null;
    semiMajorAxisAu: number | null;
    eccentricity: number | null;
    inclinationDeg: number | null;
    orbitalPeriodDays: number | null;
  };
  physicalSummary: {
    radiusKm: number;
    massKg: number;
    gravityMs2: number;
    meanTempK: number;
    albedo: number;
  };
  missionSummary: {
    missionType: string;
    phase: string;
    agency: string;
    launchDateIso: string;
    launchVehicle: string;
    surfaceSite?: string;
  } | null;
  smallBodySummary: {
    mpcDesignation: string;
    orbitClass: string;
    spectralType?: string;
    absoluteMagnitudeH: number;
    earthMoidAu?: number;
    isPotentiallyHazardous: boolean;
  } | null;
  liveTelemetry: {
    heliocentricDistanceKm: number;
    heliocentricDistanceAu: number;
    parentDistanceKm: number;
    orbitalSpeedKmS: number;
    lightTimeSeconds: number;
  } | null;
  discoveredBy: string;
  discoveryYear: number | 'Prehistoric';
  primaryReference: string | null;
}

/**
 * Extracts structured catalog numbers (NAIF ID, NORAD/IAU identifiers, MPC designation, asteroid number).
 */
export function extractCatalogNumbers(body: CelestialBodyDescriptor): string[] {
  const out: string[] = [];
  if (body.naifId !== undefined) {
    out.push(`NAIF:${body.naifId}`);
  }
  for (const ref of body.references ?? []) {
    if (ref.identifier && !out.includes(ref.identifier)) {
      out.push(ref.identifier);
    }
  }
  if (body.smallBody?.mpcDesignation && !out.includes(body.smallBody.mpcDesignation)) {
    out.push(`MPC ${body.smallBody.mpcDesignation}`);
  }
  const parenNum = /^\((\d+)\)/.exec(body.name);
  if (parenNum) {
    out.push(`#${parenNum[1]}`);
  }
  if (out.length === 0) {
    out.push(body.id.toUpperCase());
  }
  return out;
}

function getFieldStrings(body: CelestialBodyDescriptor): Record<DiscoveryMatchField, string> {
  const nameStr = body.name.toLowerCase();
  const designationStr = `${body.designation} ${body.smallBody?.mpcDesignation ?? ''} ${body.id}`.toLowerCase();

  const refIds = (body.references ?? [])
    .map((r) => r.identifier ?? '')
    .filter(Boolean)
    .join(' ');
  const naifRaw =
    body.naifId !== undefined
      ? `${body.naifId} naif:${body.naifId} ${Math.abs(body.naifId)}`
      : '';
  const catalogStr = `${naifRaw} ${refIds} ${body.smallBody?.mpcDesignation ?? ''} ${body.designation}`.toLowerCase();

  const missionParts: string[] = [];
  if (body.mission) {
    missionParts.push(
      body.mission.agency,
      body.mission.launchVehicle,
      body.mission.launchSite,
      body.mission.constellationPlane ?? '',
      body.mission.surfaceAnchor?.siteName ?? '',
      ...body.mission.events.map((e) => `${e.title} ${e.description}`),
    );
  }
  if (body.missionSites) {
    for (const site of body.missionSites) {
      missionParts.push(site.name, site.agency, site.description);
    }
  }
  if (body.renderKind === 'spacecraft' || body.mission) {
    missionParts.push(body.name);
  }
  const missionStr = missionParts.join(' ').toLowerCase();

  const typeStr = `${body.classification ?? ''} ${body.category.replace(/_/g, ' ')} ${body.mission?.missionType ?? ''} ${body.smallBody?.orbitClass ?? ''}`.toLowerCase();

  return {
    name: nameStr,
    designation: designationStr,
    catalog: catalogStr,
    mission: missionStr,
    type: typeStr,
  };
}

function evaluateFieldMatch(
  body: CelestialBodyDescriptor,
  queryLower: string,
  searchField: DiscoverySearchField,
): { matchedFields: DiscoveryMatchField[]; score: number } {
  if (!queryLower) {
    return { matchedFields: ['name'], score: 0 };
  }

  const fields = getFieldStrings(body);
  const candidateFields: DiscoveryMatchField[] =
    searchField === 'all'
      ? ['name', 'designation', 'catalog', 'mission', 'type']
      : [searchField];

  const matchedFields: DiscoveryMatchField[] = [];
  let bestScore = 0;

  for (const field of candidateFields) {
    const val = fields[field];
    if (!val || !val.includes(queryLower)) continue;
    matchedFields.push(field);

    let fieldScore = 40;
    if (field === 'name') {
      if (val === queryLower) fieldScore = 100;
      else if (val.startsWith(queryLower)) fieldScore = 88;
      else fieldScore = 62;
    } else if (field === 'catalog') {
      const tokens = val.split(/\s+/);
      if (tokens.some((t) => t === queryLower)) fieldScore = 98;
      else if (tokens.some((t) => t.startsWith(queryLower))) fieldScore = 82;
      else fieldScore = 58;
    } else if (field === 'designation') {
      if (val.trim() === queryLower || body.designation.toLowerCase() === queryLower) {
        fieldScore = 94;
      } else if (body.designation.toLowerCase().startsWith(queryLower)) {
        fieldScore = 78;
      } else {
        fieldScore = 55;
      }
    } else if (field === 'mission') {
      fieldScore = 66;
    } else if (field === 'type') {
      fieldScore = 60;
    }

    if (body.renderTier !== 'instanced') {
      fieldScore += 4;
    }
    bestScore = Math.max(bestScore, fieldScore);
  }

  return { matchedFields, score: bestScore };
}

export function computeDiscoveryCategoryCounts(
  database: CelestialDatabase,
): Record<DiscoveryCategoryFilter, number> {
  const countsByClass = database.getClassificationCounts();
  const sumClasses = (classes: readonly ObjectClassification[]): number =>
    classes.reduce((acc, cls) => {
      // Avoid double counting Comet/Space Telescope parent aggregates
      if (cls === 'Comet' || cls === 'Space Telescope') {
        return acc + database.query({ classifications: [cls], limit: 1 }).totalMatches;
      }
      return acc + (countsByClass[cls] ?? 0);
    }, 0);

  return {
    all: database.size,
    planets: sumClasses(DISCOVERY_CATEGORIES[1].classifications!),
    dwarf_planets: sumClasses(DISCOVERY_CATEGORIES[2].classifications!),
    moons: sumClasses(DISCOVERY_CATEGORIES[3].classifications!),
    asteroids: sumClasses(DISCOVERY_CATEGORIES[4].classifications!),
    comets: sumClasses(DISCOVERY_CATEGORIES[5].classifications!),
    satellites: sumClasses(DISCOVERY_CATEGORIES[6].classifications!),
    spacecraft: sumClasses(DISCOVERY_CATEGORIES[7].classifications!),
  };
}

/**
 * Executes high-speed real-time object discovery across small and massive (25k+) catalogs.
 */
export function searchDiscoveryCatalog(
  database: CelestialDatabase,
  options: DiscoveryQueryOptions = {},
): DiscoveryResult {
  const t0 = performance.now();
  const {
    text = '',
    searchField = 'all',
    category = 'all',
    onlyPotentiallyHazardous = false,
    sortBy = 'relevance',
    limit = 100,
    offset = 0,
  } = options;

  const trimmed = text.trim();
  const queryLower = trimmed.toLowerCase();
  const catMeta = DISCOVERY_CATEGORIES.find((c) => c.id === category);
  const classifications = catMeta?.classifications ?? undefined;

  const dbSort =
    sortBy === 'name' || sortBy === 'semiMajorAxis' || sortBy === 'radius'
      ? sortBy
      : 'catalog';

  const rawResult = database.query({
    text: trimmed || undefined,
    classifications,
    onlyPotentiallyHazardous: onlyPotentiallyHazardous || undefined,
    sortBy: dbSort,
  });

  const hits: DiscoveryHit[] = [];
  for (const body of rawResult.items) {
    const { matchedFields, score } = evaluateFieldMatch(body, queryLower, searchField);
    if (queryLower && matchedFields.length === 0) {
      continue;
    }

    const missionSummary = body.mission
      ? `${body.mission.agency} · ${body.mission.launchVehicle}`
      : body.missionSites && body.missionSites.length > 0
        ? body.missionSites[0].name
        : null;

    hits.push({
      body,
      score,
      matchedFields,
      primaryMatchedField: matchedFields[0] ?? 'name',
      catalogNumbers: extractCatalogNumbers(body),
      missionSummary,
    });
  }

  if (queryLower && sortBy === 'relevance') {
    hits.sort((a, b) => b.score - a.score || a.body.name.localeCompare(b.body.name));
  }

  const sliced = hits.slice(Math.max(0, offset), Math.max(0, offset) + limit);
  const categoryCounts = computeDiscoveryCategoryCounts(database);

  return {
    hits: sliced,
    totalMatches: hits.length,
    totalCatalogCount: database.size,
    categoryCounts,
    queryTimeMs: performance.now() - t0,
  };
}

/**
 * Generates instant autocomplete suggestions with matched-field attribution.
 */
export function getDiscoveryAutocomplete(
  database: CelestialDatabase,
  query: string,
  options: {
    searchField?: DiscoverySearchField;
    category?: DiscoveryCategoryFilter;
    limit?: number;
  } = {},
): AutocompleteSuggestion[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const result = searchDiscoveryCatalog(database, {
    text: trimmed,
    searchField: options.searchField ?? 'all',
    category: options.category ?? 'all',
    sortBy: 'relevance',
    limit: options.limit ?? 8,
  });

  return result.hits.map((hit) => {
    const b = hit.body;
    const catalogLabel = hit.catalogNumbers[0] ?? b.id.toUpperCase();
    const fieldBadgeMap: Record<DiscoveryMatchField, string> = {
      name: 'NAME',
      designation: 'DESIG',
      catalog: 'CATALOG #',
      mission: 'MISSION',
      type: 'TYPE',
    };

    const subLabel =
      hit.primaryMatchedField === 'mission' && hit.missionSummary
        ? hit.missionSummary
        : hit.primaryMatchedField === 'catalog'
          ? `${catalogLabel} · ${b.designation}`
          : b.designation;

    return {
      body: b,
      primaryLabel: b.name,
      subLabel,
      badge: fieldBadgeMap[hit.primaryMatchedField],
      matchedField: hit.primaryMatchedField,
      catalogLabel,
      score: hit.score,
    };
  });
}

/**
 * Synthesizes a structured scientific metadata preview packet for any discovered body,
 * including live ephemeris position/velocity telemetry when engine & epoch are supplied.
 */
export function buildScientificMetadataPreview(
  body: CelestialBodyDescriptor,
  database: CelestialDatabase,
  ephemerisEngine?: ScientificEphemerisEngine,
  timeSnapshot?: AstronomicalTimeSnapshot,
): ScientificMetadataPreview {
  const parent = body.parentId ? database.getById(body.parentId) : undefined;
  const parentName = parent ? parent.name : body.parentId === null ? 'Solar System Root' : 'Unknown';

  let ephState: BodyEphemerisState | undefined;
  if (ephemerisEngine && timeSnapshot) {
    const computeBodies: CelestialBodyDescriptor[] = [body];
    let cursor = parent;
    while (cursor) {
      computeBodies.push(cursor);
      cursor = cursor.parentId ? database.getById(cursor.parentId) : undefined;
    }
    const sun = database.getById('sun');
    if (sun && !computeBodies.some((c) => c.id === 'sun')) {
      computeBodies.push(sun);
    }
    ephState = ephemerisEngine
      .computeSystemState(computeBodies, timeSnapshot, { origin: 'heliocentric', frame: 'ECLIPJ2000' })
      .get(body.id);
  }

  const missionSummary = body.mission
    ? {
        missionType: body.mission.missionType,
        phase: timeSnapshot
          ? evaluateMissionTimeline(body.mission, timeSnapshot.epochMs).phase
          : body.mission.status,
        agency: body.mission.agency,
        launchDateIso: body.mission.launchDateIso.slice(0, 10),
        launchVehicle: body.mission.launchVehicle,
        surfaceSite: body.mission.surfaceAnchor?.siteName,
      }
    : null;

  const smallBodySummary = body.smallBody
    ? {
        mpcDesignation: body.smallBody.mpcDesignation,
        orbitClass: body.smallBody.orbitClass,
        spectralType: body.smallBody.spectralType,
        absoluteMagnitudeH: body.smallBody.absoluteMagnitudeH,
        earthMoidAu: body.smallBody.earthMoidAu,
        isPotentiallyHazardous: Boolean(body.smallBody.isPotentiallyHazardous),
      }
    : null;

  const primaryRef = body.references && body.references.length > 0
    ? `${body.references[0].title} (${body.references[0].source}, ${body.references[0].year})`
    : null;

  return {
    body,
    parentName,
    catalogNumbers: extractCatalogNumbers(body),
    ephemerisSource: ephState?.ephemerisSource ?? body.ephemerisSource ?? 'KEPLER-SECULAR-TDB',
    orbitSummary: {
      semiMajorAxisKm: body.orbit ? body.orbit.semiMajorAxisKm : null,
      semiMajorAxisAu: body.orbit ? body.orbit.semiMajorAxisKm / AU_IN_KM : null,
      eccentricity: body.orbit ? body.orbit.eccentricity : null,
      inclinationDeg: body.orbit ? body.orbit.inclinationDeg : null,
      orbitalPeriodDays: body.orbit ? body.orbit.orbitalPeriodDays : null,
    },
    physicalSummary: {
      radiusKm: body.physical.radiusKm,
      massKg: body.physical.massKg,
      gravityMs2: body.physical.gravityMs2,
      meanTempK: body.physical.meanTempK,
      albedo: body.physical.albedo,
    },
    missionSummary,
    smallBodySummary,
    liveTelemetry: ephState
      ? {
          heliocentricDistanceKm: ephState.heliocentricDistanceKm,
          heliocentricDistanceAu: ephState.heliocentricDistanceKm / AU_IN_KM,
          parentDistanceKm: ephState.parentDistanceKm,
          orbitalSpeedKmS: ephState.orbitalSpeedKmS,
          lightTimeSeconds: ephState.lightTimeSeconds,
        }
      : null,
    discoveredBy: body.discovery?.discoveredBy ?? 'IAU / NASA JPL',
    discoveryYear: body.discovery?.discoveryYear ?? 'Prehistoric',
    primaryReference: primaryRef,
  };
}
