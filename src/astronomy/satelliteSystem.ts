import { AU_IN_KM } from './constants';
import { SUN_MASS_KG } from './ephemerisEngine';
import type { CelestialBodyDescriptor } from '../types/astronomy';

const GRAVITATIONAL_CONSTANT = 6.6743e-11; // m^3 kg^-1 s^-2

export interface SatelliteDynamicsAnalysis {
  hostRadiusMultiple: number;
  isRetrograde: boolean;
  hillSphereKm: number;
  hillSphereFraction: number;
  rocheLimitFluidKm: number;
  insideRocheLimit: boolean;
  keplerianExpectedPeriodDays: number;
  periodAgreementPercent: number;
}

/**
 * Computes Kepler's Third Law orbital period in Earth days around a host body.
 */
export function computeKeplerianPeriodDays(
  semiMajorAxisKm: number,
  parentMassKg: number,
  satelliteMassKg = 0,
): number {
  const aMeters = Math.max(semiMajorAxisKm, 1) * 1000;
  const totalMass = Math.max(parentMassKg + satelliteMassKg, 1);
  const mu = GRAVITATIONAL_CONSTANT * totalMass;
  const periodSec = 2 * Math.PI * Math.sqrt((aMeters * aMeters * aMeters) / mu);
  return periodSec / 86_400;
}

/**
 * Computes the gravitational Hill Sphere radius of a host planet/dwarf planet in km.
 */
export function computeHillSphereKm(hostBody: CelestialBodyDescriptor): number {
  if (!hostBody.orbit) return Infinity;
  const aKm = hostBody.orbit.semiMajorAxisKm;
  const e = hostBody.orbit.eccentricity;
  return aKm * (1 - e) * Math.cbrt(hostBody.physical.massKg / (3 * SUN_MASS_KG));
}

/**
 * Computes dynamic orbital stability and Keplerian accuracy metrics for a natural satellite.
 */
export function analyzeSatelliteDynamics(
  moon: CelestialBodyDescriptor,
  hostBody: CelestialBodyDescriptor,
): SatelliteDynamicsAnalysis {
  const aKm = moon.orbit?.semiMajorAxisKm ?? 0;
  const incDeg = moon.orbit?.inclinationDeg ?? 0;
  const catalogPeriod = moon.orbit?.orbitalPeriodDays ?? 0;

  const hostRadiusMultiple = aKm / Math.max(hostBody.physical.radiusKm, 1);
  const isRetrograde = incDeg > 90;

  const hillSphereKm = computeHillSphereKm(hostBody);
  const hillSphereFraction = Number.isFinite(hillSphereKm) ? aKm / hillSphereKm : 0;

  // Fluid Roche limit assuming representative density ratio ~1.4
  const rocheLimitFluidKm = 2.44 * hostBody.physical.radiusKm * Math.cbrt(1.4);
  const insideRocheLimit = aKm > 0 && aKm < rocheLimitFluidKm;

  const keplerianExpectedPeriodDays = computeKeplerianPeriodDays(
    aKm,
    hostBody.physical.massKg,
    moon.physical.massKg,
  );
  const relErr =
    catalogPeriod > 0
      ? Math.abs(catalogPeriod - keplerianExpectedPeriodDays) / catalogPeriod
      : 0;
  const periodAgreementPercent = Math.max(0, (1 - relErr) * 100);

  return {
    hostRadiusMultiple,
    isRetrograde,
    hillSphereKm,
    hillSphereFraction,
    rocheLimitFluidKm,
    insideRocheLimit,
    keplerianExpectedPeriodDays,
    periodAgreementPercent,
  };
}

export interface FutureMoonInput {
  id?: string;
  name: string;
  parentId: string;
  semiMajorAxisKm: number;
  eccentricity?: number;
  inclinationDeg?: number;
  radiusKm: number;
  orbitalPeriodDays?: number;
  referencePlane?: 'parent_equator' | 'ecliptic';
  accentHex?: string;
  discoverer?: string;
  discoveryYear?: number;
}

/**
 * Automatically creates a scientifically complete Natural Satellite descriptor
 * for future moon discoveries or user-synthesized planetary moons, deriving
 * Kepler's Third Law period, surface gravity, and density when omitted.
 */
export function createFutureMoonDescriptor(
  input: FutureMoonInput,
  hostBody: CelestialBodyDescriptor,
): CelestialBodyDescriptor {
  const radiusKm = Math.max(input.radiusKm, 0.2);
  const semiMajorAxisKm = Math.max(input.semiMajorAxisKm, hostBody.physical.radiusKm * 1.25);
  const eccentricity = Math.min(Math.max(input.eccentricity ?? 0.015, 0), 0.92);
  const inclinationDeg = input.inclinationDeg ?? 1.2;

  // Estimate icy/rocky moon mass (~1.8 g/cm^3 bulk density)
  const volumeM3 = (4 / 3) * Math.PI * Math.pow(radiusKm * 1000, 3);
  const massKg = volumeM3 * 1800;
  const gravityMs2 = (GRAVITATIONAL_CONSTANT * massKg) / Math.pow(radiusKm * 1000, 2);

  const orbitalPeriodDays =
    input.orbitalPeriodDays ??
    computeKeplerianPeriodDays(semiMajorAxisKm, hostBody.physical.massKg, massKg);

  const cleanSlug =
    input.id ??
    `${hostBody.id}-${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;

  const hostAu = hostBody.orbit ? hostBody.orbit.semiMajorAxisKm / AU_IN_KM : 1;
  const meanTempK = Math.max(35, Math.round(278 / Math.sqrt(Math.max(hostAu, 0.35))));

  return {
    id: cleanSlug,
    name: input.name.trim() || 'S/2026 New Moon',
    designation: `${hostBody.name.toUpperCase()} // ${inclinationDeg > 90 ? 'RETROGRADE MOON' : 'NEW SATELLITE'}`,
    category: 'moon',
    classification: 'Natural Satellite',
    ephemerisSource: 'KEPLER-SECULAR-TDB',
    renderKind: 'lunar',
    renderTier: 'hero',
    parentId: hostBody.id,
    tagline: `Natural satellite orbiting ${hostBody.name} at ${(semiMajorAxisKm / hostBody.physical.radiusKm).toFixed(1)} host radii`,
    description: `Planetary satellite registered via the AETHER Planetary Satellite System (${inclinationDeg > 90 ? 'retrograde irregular' : 'prograde'} orbit).`,
    accentHex: input.accentHex ?? hostBody.accentHex,
    physical: {
      radiusKm,
      massKg,
      gravityMs2,
      meanTempK,
      rotationPeriodHours: orbitalPeriodDays * 24,
      axialTiltDeg: 0,
      albedo: 0.25,
    },
    orbit: {
      semiMajorAxisKm,
      eccentricity,
      inclinationDeg,
      ascendingNodeDeg: 45,
      argPeriapsisDeg: 110,
      meanAnomalyJ2000Deg: 85,
      orbitalPeriodDays,
      referencePlane: input.referencePlane ?? 'parent_equator',
    },
    surface: {
      primaryColor: '#8d96a3',
      secondaryColor: '#bcc4cf',
      accentColor: '#e2e8f0',
      deepColor: '#4c535e',
      noiseScale: 6.2,
      banding: 0,
      craterDensity: 0.85,
      oceanSpecular: 0,
      cloudCover: 0,
      emissiveStrength: 0,
    },
    discovery: {
      discoveredBy: input.discoverer ?? 'AETHER Satellite Survey',
      discoveryYear: input.discoveryYear ?? 2026,
      discoveryMethod: 'Targeted Planetary Satellite Registration',
    },
    references: [
      {
        title: `AETHER Planetary Satellite Catalog Entry: ${input.name}`,
        source: 'NASA JPL SSD / IAU Working Group',
        year: input.discoveryYear ?? 2026,
        identifier: cleanSlug,
      },
    ],
  };
}
