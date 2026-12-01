import {
  CelestialDatabase,
  type CelestialQueryFilter,
  type CelestialQueryResult,
} from './CelestialDatabase';
import { AU_IN_KM } from './constants';
import { MINOR_AND_MISSION_CATALOG } from './minorBodiesCatalog';
import { NATURAL_SATELLITES_CATALOG } from './moonsCatalog';
import { SPACECRAFT_AND_SATELLITES_CATALOG } from './spacecraftCatalog';
import type { CelestialBodyDescriptor, ObjectClassification } from '../types/astronomy';

const STANDISH_REF = {
  title: 'Keplerian Elements for Approximate Positions of the Major Planets (3000 BC – 3000 AD)',
  source: 'NASA JPL Solar System Dynamics (E.M. Standish)',
  year: 1992,
  identifier: 'JPL-SSD-STANDISH-2A',
};

/**
 * Sun and the 8 major planets with J2000 physical parameters, secular rates,
 * classification, discovery provenance, and scientific citations.
 */
export const STAR_AND_PLANETS_CATALOG: readonly CelestialBodyDescriptor[] = [
  {
    id: 'sun',
    naifId: 10,
    name: 'Sun',
    designation: 'SOL // G2V STAR',
    category: 'star',
    classification: 'Star',
    ephemerisSource: 'BARYCENTER-ORIGIN',
    renderKind: 'star',
    parentId: null,
    tagline: 'G-type main-sequence star at the solar system barycenter',
    description:
      'Contains 99.86% of the Solar System mass. Powers planetary climates and drives space weather via solar wind and coronal magnetic flux.',
    accentHex: '#ffb347',
    physical: {
      radiusKm: 696_340,
      massKg: 1.9885e30,
      gravityMs2: 274.0,
      meanTempK: 5778,
      rotationPeriodHours: 609.12,
      axialTiltDeg: 7.25,
      albedo: 0.0,
    },
    orbit: null,
    surface: {
      primaryColor: '#ffae34',
      secondaryColor: '#ff5d1a',
      accentColor: '#fff4cf',
      deepColor: '#b32800',
      noiseScale: 3.4,
      banding: 0.0,
      craterDensity: 0.0,
      oceanSpecular: 0.0,
      cloudCover: 0.0,
      emissiveStrength: 1.6,
    },
    discovery: {
      discoveredBy: 'Known since antiquity',
      discoveryYear: 'Prehistoric',
      discoveryMethod: 'Direct observation',
    },
    references: [
      {
        title: 'IAU 2015 Resolution B3 Nominal Solar Constants',
        source: 'International Astronomical Union',
        year: 2015,
        identifier: 'NAIF:10',
      },
    ],
  },
  {
    id: 'mercury',
    naifId: 199,
    name: 'Mercury',
    designation: 'SOL-I // TERRESTRIAL',
    category: 'terrestrial',
    classification: 'Planet',
    ephemerisSource: 'JPL-STANDISH-2A',
    renderKind: 'rocky_planet',
    parentId: 'sun',
    tagline: 'Innermost heavily cratered world in a 3:2 spin-orbit resonance',
    description:
      'Smallest major planet in the Solar System with an oversized iron core, extreme diurnal temperature swings, and ancient lobate scarps.',
    accentHex: '#b4a89e',
    physical: {
      radiusKm: 2439.7,
      massKg: 3.3011e23,
      gravityMs2: 3.7,
      meanTempK: 440,
      rotationPeriodHours: 1407.6,
      axialTiltDeg: 0.034,
      albedo: 0.142,
    },
    orbit: {
      semiMajorAxisKm: 0.387098 * AU_IN_KM,
      eccentricity: 0.20563,
      inclinationDeg: 7.005,
      ascendingNodeDeg: 48.331,
      argPeriapsisDeg: 29.124,
      meanAnomalyJ2000Deg: 174.796,
      orbitalPeriodDays: 87.9691,
      ratesPerCentury: {
        eccentricityPerCy: 0.00002527,
        inclinationDegPerCy: -0.00595,
        ascendingNodeDegPerCy: -0.12534,
        argPeriapsisDegPerCy: 0.15996,
      },
    },
    surface: {
      primaryColor: '#8d847c',
      secondaryColor: '#afa59c',
      accentColor: '#cfc7be',
      deepColor: '#4c4540',
      noiseScale: 6.2,
      banding: 0.0,
      craterDensity: 0.92,
      oceanSpecular: 0.0,
      cloudCover: 0.0,
      emissiveStrength: 0.0,
    },
    discovery: {
      discoveredBy: 'Known since antiquity',
      discoveryYear: 'Prehistoric',
      discoveryMethod: 'Naked-eye observation',
    },
    references: [STANDISH_REF],
  },
  {
    id: 'venus',
    naifId: 299,
    name: 'Venus',
    designation: 'SOL-II // TERRESTRIAL',
    category: 'terrestrial',
    classification: 'Planet',
    ephemerisSource: 'JPL-STANDISH-2A',
    renderKind: 'rocky_planet',
    parentId: 'sun',
    tagline: 'Super-rotating sulfuric cloud deck over a volcanic greenhouse surface',
    description:
      'Near-twin to Earth in diameter and bulk density, shrouded beneath dense CO2 clouds that maintain a crushing 92-bar surface pressure.',
    accentHex: '#e5bb76',
    physical: {
      radiusKm: 6051.8,
      massKg: 4.8675e24,
      gravityMs2: 8.87,
      meanTempK: 737,
      rotationPeriodHours: -5832.5,
      axialTiltDeg: 177.36,
      albedo: 0.689,
    },
    orbit: {
      semiMajorAxisKm: 0.723332 * AU_IN_KM,
      eccentricity: 0.006772,
      inclinationDeg: 3.39458,
      ascendingNodeDeg: 76.68,
      argPeriapsisDeg: 54.884,
      meanAnomalyJ2000Deg: 50.115,
      orbitalPeriodDays: 224.701,
    },
    surface: {
      primaryColor: '#d9b174',
      secondaryColor: '#edd29c',
      accentColor: '#fff1d0',
      deepColor: '#9c6e38',
      noiseScale: 3.1,
      banding: 0.35,
      craterDensity: 0.0,
      oceanSpecular: 0.0,
      cloudCover: 0.88,
      emissiveStrength: 0.0,
    },
    atmosphere: {
      color: '#f2c980',
      rimColor: '#ffe8b8',
      density: 1.15,
      scaleHeightRatio: 0.065,
    },
    discovery: {
      discoveredBy: 'Known since antiquity',
      discoveryYear: 'Prehistoric',
      discoveryMethod: 'Naked-eye observation',
    },
    references: [STANDISH_REF],
  },
  {
    id: 'earth',
    naifId: 399,
    name: 'Earth',
    designation: 'SOL-III // OCEANIC WORLD',
    category: 'terrestrial',
    classification: 'Planet',
    ephemerisSource: 'JPL-STANDISH-2A+EMB',
    renderKind: 'earth_like',
    parentId: 'sun',
    tagline: 'Nitrogen-oxygen biosphere with liquid hydrosphere and active magnetosphere',
    description:
      'Our reference world: dynamic plate tectonics, global liquid water oceans, polar cryospheres, and a stabilizing large natural satellite.',
    accentHex: '#4ea8ff',
    physical: {
      radiusKm: 6371.0,
      massKg: 5.97237e24,
      gravityMs2: 9.807,
      meanTempK: 288,
      rotationPeriodHours: 23.9345,
      axialTiltDeg: 23.4393,
      albedo: 0.367,
    },
    orbit: {
      semiMajorAxisKm: 1.00000102 * AU_IN_KM,
      eccentricity: 0.0167086,
      inclinationDeg: 0.00005,
      ascendingNodeDeg: -11.26064,
      argPeriapsisDeg: 114.20783,
      meanAnomalyJ2000Deg: 358.617,
      orbitalPeriodDays: 365.25636,
      ratesPerCentury: {
        eccentricityPerCy: -0.00004193,
        inclinationDegPerCy: -0.01294,
        argPeriapsisDegPerCy: 0.32327,
      },
    },
    surface: {
      primaryColor: '#2d7a4f',
      secondaryColor: '#99895b',
      accentColor: '#f2f7ff',
      deepColor: '#0c3566',
      noiseScale: 3.8,
      banding: 0.0,
      craterDensity: 0.0,
      oceanSpecular: 0.85,
      cloudCover: 0.42,
      emissiveStrength: 0.55,
    },
    atmosphere: {
      color: '#3f95ff',
      rimColor: '#9fd0ff',
      density: 0.95,
      scaleHeightRatio: 0.055,
    },
    discovery: {
      discoveredBy: 'Heliocentric status established by Copernicus',
      discoveryYear: 1543,
      discoveryMethod: 'Heliocentric Planetary Dynamics',
    },
    references: [STANDISH_REF],
  },
  {
    id: 'mars',
    naifId: 499,
    name: 'Mars',
    designation: 'SOL-IV // TERRESTRIAL',
    category: 'terrestrial',
    classification: 'Planet',
    ephemerisSource: 'JPL-STANDISH-2A',
    renderKind: 'rocky_planet',
    parentId: 'sun',
    tagline: 'Iron-oxide desert world hosting Olympus Mons and Valles Marineris',
    description:
      'Cold desert planet with a tenuous CO2 atmosphere, seasonal dry-ice polar caps, ancient river deltas, and two inner satellites.',
    accentHex: '#e66c40',
    physical: {
      radiusKm: 3389.5,
      massKg: 6.4171e23,
      gravityMs2: 3.721,
      meanTempK: 210,
      rotationPeriodHours: 24.6229,
      axialTiltDeg: 25.19,
      albedo: 0.25,
    },
    orbit: {
      semiMajorAxisKm: 1.523679 * AU_IN_KM,
      eccentricity: 0.0934,
      inclinationDeg: 1.85,
      ascendingNodeDeg: 49.558,
      argPeriapsisDeg: 286.502,
      meanAnomalyJ2000Deg: 19.373,
      orbitalPeriodDays: 686.98,
    },
    surface: {
      primaryColor: '#b9532f',
      secondaryColor: '#db8458',
      accentColor: '#f0f2f5',
      deepColor: '#5e2315',
      noiseScale: 4.5,
      banding: 0.0,
      craterDensity: 0.45,
      oceanSpecular: 0.0,
      cloudCover: 0.08,
      emissiveStrength: 0.0,
    },
    atmosphere: {
      color: '#de784b',
      rimColor: '#f7b28a',
      density: 0.42,
      scaleHeightRatio: 0.04,
    },
    discovery: {
      discoveredBy: 'Known since antiquity',
      discoveryYear: 'Prehistoric',
      discoveryMethod: 'Naked-eye observation',
    },
    references: [STANDISH_REF],
  },
  {
    id: 'jupiter',
    naifId: 599,
    name: 'Jupiter',
    designation: 'SOL-V // GAS GIANT',
    category: 'gas_giant',
    classification: 'Planet',
    ephemerisSource: 'JPL-STANDISH-2A',
    renderKind: 'gas_giant',
    parentId: 'sun',
    tagline: 'Largest planetary body with banded ammonia clouds and the Great Red Spot',
    description:
      'Massive hydrogen-helium gas giant generating the strongest planetary magnetosphere and sculpting the asteroid belt via orbital resonances.',
    accentHex: '#dca878',
    physical: {
      radiusKm: 69_911,
      massKg: 1.8982e27,
      gravityMs2: 24.79,
      meanTempK: 165,
      rotationPeriodHours: 9.925,
      axialTiltDeg: 3.13,
      albedo: 0.538,
    },
    orbit: {
      semiMajorAxisKm: 5.2044 * AU_IN_KM,
      eccentricity: 0.0489,
      inclinationDeg: 1.303,
      ascendingNodeDeg: 100.464,
      argPeriapsisDeg: 273.867,
      meanAnomalyJ2000Deg: 20.02,
      orbitalPeriodDays: 4332.59,
    },
    surface: {
      primaryColor: '#d2b28f',
      secondaryColor: '#a67652',
      accentColor: '#c95c3f',
      deepColor: '#6d4732',
      noiseScale: 3.2,
      banding: 0.94,
      craterDensity: 0.0,
      oceanSpecular: 0.0,
      cloudCover: 0.0,
      emissiveStrength: 0.0,
    },
    atmosphere: {
      color: '#e0bc8f',
      rimColor: '#f7e0c3',
      density: 0.55,
      scaleHeightRatio: 0.042,
    },
    discovery: {
      discoveredBy: 'Known since antiquity',
      discoveryYear: 'Prehistoric',
      discoveryMethod: 'Naked-eye observation',
    },
    references: [STANDISH_REF],
  },
  {
    id: 'saturn',
    naifId: 699,
    name: 'Saturn',
    designation: 'SOL-VI // RINGED GAS GIANT',
    category: 'gas_giant',
    classification: 'Planet',
    ephemerisSource: 'JPL-STANDISH-2A',
    renderKind: 'gas_giant',
    parentId: 'sun',
    tagline: 'Oblate gas giant encircled by expansive water-ice planetary rings',
    description:
      'Low-density gas giant famous for its bright icy ring system sculpted by shepherd moons and the Cassini Division.',
    accentHex: '#ead39c',
    physical: {
      radiusKm: 58_232,
      massKg: 5.6834e26,
      gravityMs2: 10.44,
      meanTempK: 134,
      rotationPeriodHours: 10.656,
      axialTiltDeg: 26.73,
      albedo: 0.499,
    },
    orbit: {
      semiMajorAxisKm: 9.5826 * AU_IN_KM,
      eccentricity: 0.0565,
      inclinationDeg: 2.485,
      ascendingNodeDeg: 113.665,
      argPeriapsisDeg: 339.392,
      meanAnomalyJ2000Deg: 317.02,
      orbitalPeriodDays: 10759.22,
    },
    surface: {
      primaryColor: '#dec89a',
      secondaryColor: '#bfa472',
      accentColor: '#f3e5c0',
      deepColor: '#8d7650',
      noiseScale: 2.8,
      banding: 0.88,
      craterDensity: 0.0,
      oceanSpecular: 0.0,
      cloudCover: 0.0,
      emissiveStrength: 0.0,
    },
    atmosphere: {
      color: '#ebd5a3',
      rimColor: '#faecc8',
      density: 0.48,
      scaleHeightRatio: 0.045,
    },
    rings: {
      innerRadiusRatio: 1.24,
      outerRadiusRatio: 2.32,
      primaryColor: '#d9c6a0',
      secondaryColor: '#9e8d70',
      opacity: 0.9,
    },
    discovery: {
      discoveredBy: 'Known since antiquity (rings resolved by Galileo/Huygens)',
      discoveryYear: 'Prehistoric',
      discoveryMethod: 'Naked-eye observation',
    },
    references: [STANDISH_REF],
  },
  {
    id: 'uranus',
    naifId: 799,
    name: 'Uranus',
    designation: 'SOL-VII // ICE GIANT',
    category: 'ice_giant',
    classification: 'Planet',
    ephemerisSource: 'JPL-STANDISH-2A',
    renderKind: 'ice_giant',
    parentId: 'sun',
    tagline: 'Cyan methane-rich ice giant rolling at a 97.8-degree axial obliquity',
    description:
      'Cold ice giant composed predominantly of water, ammonia, and methane ices with a faint ring system and extreme seasonal poles.',
    accentHex: '#7be0e8',
    physical: {
      radiusKm: 25_362,
      massKg: 8.681e25,
      gravityMs2: 8.69,
      meanTempK: 76,
      rotationPeriodHours: -17.24,
      axialTiltDeg: 97.77,
      albedo: 0.488,
    },
    orbit: {
      semiMajorAxisKm: 19.2184 * AU_IN_KM,
      eccentricity: 0.04638,
      inclinationDeg: 0.773,
      ascendingNodeDeg: 74.006,
      argPeriapsisDeg: 96.998857,
      meanAnomalyJ2000Deg: 142.2386,
      orbitalPeriodDays: 30688.5,
    },
    surface: {
      primaryColor: '#7fd7df',
      secondaryColor: '#a7e9ef',
      accentColor: '#cff6f9',
      deepColor: '#489ba6',
      noiseScale: 2.2,
      banding: 0.45,
      craterDensity: 0.0,
      oceanSpecular: 0.0,
      cloudCover: 0.0,
      emissiveStrength: 0.0,
    },
    atmosphere: {
      color: '#73dce6',
      rimColor: '#bef5fa',
      density: 0.6,
      scaleHeightRatio: 0.05,
    },
    rings: {
      innerRadiusRatio: 1.55,
      outerRadiusRatio: 1.92,
      primaryColor: '#6f8b96',
      secondaryColor: '#3f525c',
      opacity: 0.35,
    },
    discovery: {
      discoveredBy: 'William Herschel',
      discoveryYear: 1781,
      discoverySite: 'Bath, England',
      discoveryMethod: '6.2-inch Reflecting Telescope',
    },
    references: [STANDISH_REF],
  },
  {
    id: 'neptune',
    naifId: 899,
    name: 'Neptune',
    designation: 'SOL-VIII // ICE GIANT',
    category: 'ice_giant',
    classification: 'Planet',
    ephemerisSource: 'JPL-STANDISH-2A',
    renderKind: 'ice_giant',
    parentId: 'sun',
    tagline: 'Supersonic cobalt ice giant at the outer edge of the classical system',
    description:
      'Outermost major planet driven by internal heat flux, featuring supersonic equatorial winds and bright high-altitude methane cirrus.',
    accentHex: '#4b7dff',
    physical: {
      radiusKm: 24_622,
      massKg: 1.02413e26,
      gravityMs2: 11.15,
      meanTempK: 72,
      rotationPeriodHours: 16.11,
      axialTiltDeg: 28.32,
      albedo: 0.442,
    },
    orbit: {
      semiMajorAxisKm: 30.11 * AU_IN_KM,
      eccentricity: 0.009456,
      inclinationDeg: 1.77,
      ascendingNodeDeg: 131.784,
      argPeriapsisDeg: 276.336,
      meanAnomalyJ2000Deg: 256.228,
      orbitalPeriodDays: 60195.0,
    },
    surface: {
      primaryColor: '#3463d9',
      secondaryColor: '#5685f5',
      accentColor: '#c7dcff',
      deepColor: '#1b3585',
      noiseScale: 3.1,
      banding: 0.65,
      craterDensity: 0.0,
      oceanSpecular: 0.0,
      cloudCover: 0.0,
      emissiveStrength: 0.0,
    },
    atmosphere: {
      color: '#3c6eff',
      rimColor: '#99b8ff',
      density: 0.68,
      scaleHeightRatio: 0.052,
    },
    discovery: {
      discoveredBy: 'Urbain Le Verrier, John Couch Adams, Johann Gottfried Galle',
      discoveryYear: 1846,
      discoverySite: 'Berlin Observatory',
      discoveryMethod: 'Gravitational Perturbation Prediction + Telescope',
    },
    references: [STANDISH_REF],
  },
];

export const CORE_SOLAR_SYSTEM_BODIES: readonly CelestialBodyDescriptor[] = [
  ...STAR_AND_PLANETS_CATALOG,
  ...NATURAL_SATELLITES_CATALOG,
  ...SPACECRAFT_AND_SATELLITES_CATALOG,
  ...MINOR_AND_MISSION_CATALOG,
];

/**
 * Scalable catalog registry backed by CelestialDatabase supporting tens of
 * thousands of indexed objects, faceted search, and dynamic runtime registration.
 */
export class BodyCatalogRegistry {
  public readonly database: CelestialDatabase;

  constructor(initialBodies: readonly CelestialBodyDescriptor[] = CORE_SOLAR_SYSTEM_BODIES) {
    this.database = new CelestialDatabase(initialBodies);
  }

  public get size(): number {
    return this.database.size;
  }

  public getAll(): CelestialBodyDescriptor[] {
    return this.database.getAll();
  }

  public getHeroBodies(): CelestialBodyDescriptor[] {
    return this.database.getHeroBodies();
  }

  public getInstancedBodies(): CelestialBodyDescriptor[] {
    return this.database.getInstancedBodies();
  }

  public getById(id: string): CelestialBodyDescriptor | undefined {
    return this.database.getById(id);
  }

  public getByNaifId(naifId: number): CelestialBodyDescriptor | undefined {
    return this.database.getByNaifId(naifId);
  }

  public getChildren(parentId: string | null): CelestialBodyDescriptor[] {
    return this.database.getChildren(parentId);
  }

  public getClassificationCounts(): Record<ObjectClassification, number> {
    return this.database.getClassificationCounts();
  }

  public query(filter: CelestialQueryFilter): CelestialQueryResult {
    return this.database.query(filter);
  }

  public registerBody(descriptor: CelestialBodyDescriptor): void {
    if (descriptor.parentId && !this.database.getById(descriptor.parentId)) {
      throw new Error(
        `Cannot register "${descriptor.id}": parentId "${descriptor.parentId}" does not exist.`,
      );
    }
    this.database.upsert(descriptor);
  }

  public bulkRegister(descriptors: readonly CelestialBodyDescriptor[]): void {
    this.database.bulkUpsert(descriptors);
  }

  public unregisterBody(id: string): boolean {
    return this.database.remove(id);
  }
}

/**
 * Factory helper for creating future planetary body descriptors with sensible defaults.
 */
export function createFuturePlanetDescriptor(params: {
  id: string;
  name: string;
  parentId?: string;
  semiMajorAxisAu: number;
  radiusKm: number;
  orbitalPeriodDays: number;
  eccentricity?: number;
  inclinationDeg?: number;
  renderKind?: CelestialBodyDescriptor['renderKind'];
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  deepColor?: string;
  atmosphereColor?: string;
  hasRings?: boolean;
}): CelestialBodyDescriptor {
  const radiusKm = Math.max(params.radiusKm, 200);
  const category =
    radiusKm > 35_000
      ? 'gas_giant'
      : radiusKm > 15_000
        ? 'ice_giant'
        : 'terrestrial';

  return {
    id: params.id,
    name: params.name,
    designation: `CUSTOM // ${category.toUpperCase().replace('_', ' ')}`,
    category,
    classification: 'Planet',
    ephemerisSource: 'KEPLER-SECULAR-TDB',
    renderTier: 'hero',
    renderKind:
      params.renderKind ??
      (category === 'gas_giant'
        ? 'gas_giant'
        : category === 'ice_giant'
          ? 'ice_giant'
          : 'earth_like'),
    parentId: params.parentId ?? 'sun',
    tagline: 'Dynamically synthesized planetary body registered in AETHER catalog',
    description:
      'Custom procedural world demonstrating extensible planetary rendering, atmospheric scattering, and Keplerian orbit propagation.',
    accentHex: params.atmosphereColor ?? params.primaryColor ?? '#60a5fa',
    physical: {
      radiusKm,
      massKg: 5.97e24 * Math.pow(radiusKm / 6371, 3),
      gravityMs2: 9.81 * (radiusKm / 6371),
      meanTempK: 265,
      rotationPeriodHours: 22.4,
      axialTiltDeg: 18.5,
      albedo: 0.35,
    },
    orbit: {
      semiMajorAxisKm: params.semiMajorAxisAu * AU_IN_KM,
      eccentricity: params.eccentricity ?? 0.04,
      inclinationDeg: params.inclinationDeg ?? 2.2,
      ascendingNodeDeg: 45,
      argPeriapsisDeg: 80,
      meanAnomalyJ2000Deg: 110,
      orbitalPeriodDays: params.orbitalPeriodDays,
    },
    surface: {
      primaryColor: params.primaryColor ?? '#3b8269',
      secondaryColor: params.secondaryColor ?? '#8da66f',
      accentColor: params.accentColor ?? '#e2f1ff',
      deepColor: params.deepColor ?? '#123a63',
      noiseScale: 4.1,
      banding: category === 'gas_giant' ? 0.85 : 0.0,
      craterDensity: 0.1,
      oceanSpecular: category === 'terrestrial' ? 0.65 : 0.0,
      cloudCover: category === 'terrestrial' ? 0.35 : 0.0,
      emissiveStrength: 0.0,
    },
    atmosphere: params.atmosphereColor
      ? {
          color: params.atmosphereColor,
          rimColor: '#e0f2fe',
          density: 0.85,
          scaleHeightRatio: 0.055,
        }
      : undefined,
    rings: params.hasRings
      ? {
          innerRadiusRatio: 1.32,
          outerRadiusRatio: 2.15,
          primaryColor: '#cbd5e1',
          secondaryColor: '#64748b',
          opacity: 0.72,
        }
      : undefined,
    discovery: {
      discoveredBy: 'User Procedural Synthesizer',
      discoveryYear: 2026,
      discoveryMethod: 'Interactive Planetary Pipeline',
    },
    references: [
      {
        title: 'AETHER Extensible Planetary Catalog Specification',
        source: 'AETHER Platform',
        year: 2026,
        identifier: params.id,
      },
    ],
  };
}
