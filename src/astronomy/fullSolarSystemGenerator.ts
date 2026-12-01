import {
  CelestialDatabase,
  generateMinorBodyPopulation,
} from './CelestialDatabase';
import { AU_IN_KM } from './constants';
import { computeHillSphereKm, computeKeplerianPeriodDays } from './satelliteSystem';
import type {
  CelestialBodyDescriptor,
  ObjectClassification,
  SmallBodyOrbitClass,
} from '../types/astronomy';

export interface FullSystemExpansionConfig {
  naturalSatellites: number;
  asteroids: number;
  comets: number;
  artificialSatellites: number;
  spacecraftMissions: number;
}

export const DEFAULT_FULL_SYSTEM_EXPANSION: FullSystemExpansionConfig = {
  naturalSatellites: 240,
  asteroids: 20_000,
  comets: 2_000,
  artificialSatellites: 2_000,
  spacecraftMissions: 250,
};

function createPrng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates hundreds of data-driven planetary natural satellites distributed
 * dynamically across any qualifying host worlds (planets & dwarf planets)
 * already registered in the catalog — no fixed planet list assumed.
 */
export function generateNaturalSatellitePopulation(
  hostBodies: readonly CelestialBodyDescriptor[],
  count: number,
  seed = 710202,
  startSeq = 1,
): CelestialBodyDescriptor[] {
  const validHosts = hostBodies.filter(
    (b) =>
      b.parentId === 'sun' &&
      b.orbit !== null &&
      b.physical.massKg > 5e21 &&
      (b.category === 'gas_giant' ||
        b.category === 'ice_giant' ||
        b.category === 'dwarf_planet' ||
        b.category === 'terrestrial'),
  );
  if (validHosts.length === 0 || count <= 0) return [];

  const rand = createPrng(seed + startSeq * 131);
  // Weight giant planets heavily like real Solar System moon demographics (Saturn/Jupiter/Uranus/Neptune)
  const weightedHosts: CelestialBodyDescriptor[] = [];
  for (const h of validHosts) {
    const weight =
      h.category === 'gas_giant'
        ? 10
        : h.category === 'ice_giant'
          ? 5
          : h.category === 'dwarf_planet'
            ? 2
            : 1;
    for (let w = 0; w < weight; w++) weightedHosts.push(h);
  }

  const out: CelestialBodyDescriptor[] = [];
  for (let i = 0; i < count; i++) {
    const seq = startSeq + i;
    const host = weightedHosts[Math.floor(rand() * weightedHosts.length)];
    const hillKm = Math.max(computeHillSphereKm(host), host.physical.radiusKm * 12);
    const minAxisKm = host.physical.radiusKm * (host.rings ? host.rings.outerRadiusRatio + 0.35 : 3.2);
    const maxAxisKm = Math.max(minAxisKm * 1.4, hillKm * 0.42);

    const isOuterIrregular = rand() < 0.78;
    const semiMajorAxisKm = isOuterIrregular
      ? minAxisKm + Math.pow(rand(), 0.7) * (maxAxisKm - minAxisKm)
      : minAxisKm + rand() * (Math.min(maxAxisKm, host.physical.radiusKm * 18) - minAxisKm);

    const isRetrograde = isOuterIrregular && rand() < 0.65;
    const inclinationDeg = isOuterIrregular
      ? isRetrograde
        ? 135 + rand() * 38
        : 22 + rand() * 36
      : rand() * 3.5;

    const eccentricity = isOuterIrregular ? 0.12 + rand() * 0.38 : rand() * 0.03;
    const periodDays = computeKeplerianPeriodDays(semiMajorAxisKm, host.physical.massKg);
    const radiusKm = isOuterIrregular ? 1.5 + rand() * 14 : 6 + rand() * 35;

    const year = 2003 + (seq % 24);
    const code = host.name[0].toUpperCase();
    const desig = `S/${year} ${code} ${100 + seq}`;

    out.push({
      id: `moon-${host.id}-irreg-${seq}`,
      naifId: (host.naifId ?? 599) * 100 + 200 + seq,
      name: desig,
      designation: `${desig} // ${host.name.toUpperCase()} IRREG`,
      category: 'moon',
      classification: 'Natural Satellite',
      ephemerisSource: 'KEPLER-SECULAR-TDB',
      renderTier: 'instanced',
      renderKind: 'lunar',
      parentId: host.id,
      tagline: `${isRetrograde ? 'Retrograde' : 'Prograde'} irregular natural satellite orbiting ${host.name}`,
      description: `Dynamic outer natural satellite member in the ${host.name} system propagating within its Hill sphere.`,
      accentHex: isRetrograde ? '#fbbf24' : '#94a3b8',
      physical: {
        radiusKm,
        massKg: 1.4e15 * Math.pow(radiusKm / 5, 3),
        gravityMs2: 0.005,
        meanTempK: 75,
        rotationPeriodHours: 14 + rand() * 24,
        axialTiltDeg: rand() * 20,
        albedo: 0.06,
      },
      orbit: {
        semiMajorAxisKm,
        eccentricity,
        inclinationDeg,
        ascendingNodeDeg: rand() * 360,
        argPeriapsisDeg: rand() * 360,
        meanAnomalyJ2000Deg: rand() * 360,
        orbitalPeriodDays: periodDays,
        referencePlane: isOuterIrregular ? 'ecliptic' : 'parent_equator',
      },
      surface: {
        primaryColor: '#8e8a84',
        secondaryColor: '#6f6b66',
        accentColor: '#b9b4ad',
        deepColor: '#3e3b37',
        noiseScale: 6.5,
        banding: 0,
        craterDensity: 0.9,
        oceanSpecular: 0,
        cloudCover: 0,
        emissiveStrength: 0,
      },
    });
  }
  return out;
}

/**
 * Generates thousands of Comets (Short-Period Jupiter-family & Long-Period Oort-cloud comets).
 */
export function generateCometPopulation(
  count: number,
  seed = 903311,
  startSeq = 1,
): CelestialBodyDescriptor[] {
  const rand = createPrng(seed + startSeq * 97);
  const out: CelestialBodyDescriptor[] = [];

  for (let i = 0; i < count; i++) {
    const seq = startSeq + i;
    const isShortPeriod = rand() < 0.58;
    const orbitClass: SmallBodyOrbitClass = isShortPeriod ? 'SPC' : 'LPC';
    const classification: ObjectClassification = isShortPeriod
      ? 'Short-Period Comet'
      : 'Long-Period Comet';

    const aAu = isShortPeriod ? 2.6 + rand() * 14 : 32 + rand() * 140;
    const ecc = isShortPeriod ? 0.42 + rand() * 0.48 : 0.91 + rand() * 0.084;
    const incDeg = isShortPeriod ? rand() * 35 : rand() * 172;
    const radiusKm = 0.8 + rand() * 14;
    const year = 1995 + (seq % 31);
    const desig = isShortPeriod
      ? `${400 + seq}P/AETHER-${year}`
      : `C/${year} ${String.fromCharCode(65 + (seq % 24))}${(seq % 9) + 1}-${seq}`;

    out.push({
      id: `comet-batch-${orbitClass.toLowerCase()}-${seq}`,
      naifId: 1_005_000 + seq,
      name: desig,
      designation: `${desig} // ${orbitClass}`,
      category: 'comet',
      classification,
      ephemerisSource: 'MPC-KEPLER-BATCH',
      renderTier: 'instanced',
      renderKind: 'rocky_planet',
      parentId: 'sun',
      tagline: `${classification} cataloged in cometary catalog expansion`,
      description: `High-eccentricity icy minor body (${classification}) simulated in single-draw GPU instanced batch.`,
      accentHex: isShortPeriod ? '#67e8f9' : '#38bdf8',
      physical: {
        radiusKm,
        massKg: 4e13 * Math.pow(radiusKm / 3, 3),
        gravityMs2: 0.0008,
        meanTempK: 140,
        rotationPeriodHours: 6 + rand() * 18,
        axialTiltDeg: rand() * 80,
        albedo: 0.04,
      },
      orbit: {
        semiMajorAxisKm: aAu * AU_IN_KM,
        eccentricity: ecc,
        inclinationDeg: incDeg,
        ascendingNodeDeg: rand() * 360,
        argPeriapsisDeg: rand() * 360,
        meanAnomalyJ2000Deg: rand() * 360,
        orbitalPeriodDays: Math.pow(aAu, 1.5) * 365.25636,
      },
      surface: {
        primaryColor: '#8fa4b8',
        secondaryColor: '#cbd5e1',
        accentColor: '#67e8f9',
        deepColor: '#1e293b',
        noiseScale: 8,
        banding: 0,
        craterDensity: 0.5,
        oceanSpecular: 0,
        cloudCover: 0,
        emissiveStrength: 0.12,
      },
      smallBody: {
        mpcDesignation: desig,
        orbitClass,
        spectralType: 'D',
        absoluteMagnitudeH: 13 + rand() * 6,
        isPotentiallyHazardous: false,
      },
    });
  }
  return out;
}

/**
 * Generates thousands of Artificial Satellites across LEO, SSO, MEO Navigation, GEO,
 * and Cislunar Relay shells.
 */
export function generateArtificialSatellitePopulation(
  hostBodies: readonly CelestialBodyDescriptor[],
  count: number,
  seed = 550123,
  startSeq = 1,
): CelestialBodyDescriptor[] {
  const earth = hostBodies.find((b) => b.id === 'earth');
  const moon = hostBodies.find((b) => b.id === 'moon');
  if (!earth || count <= 0) return [];

  const rand = createPrng(seed + startSeq * 53);
  const agencies = ['NASA / USSF', 'ESA Copernicus', 'JAXA', 'CNSA', 'ISRO', 'Commercial LEO'];
  const out: CelestialBodyDescriptor[] = [];

  for (let i = 0; i < count; i++) {
    const seq = startSeq + i;
    const roll = rand();
    const norad = 45000 + seq;

    let parent = earth;
    let shellLabel = 'LEO-COMMS';
    let classification: ObjectClassification = 'Earth Orbit Satellite';
    let aKm = 6_920 + rand() * 550;
    let incDeg = 53 + (rand() - 0.5) * 6;
    let periodDays = computeKeplerianPeriodDays(aKm, earth.physical.massKg);
    let accentHex = '#38bdf8';

    if (roll < 0.55) {
      shellLabel = 'LEO-SHELL';
      aKm = 6_915 + (seq % 5) * 85;
      incDeg = 53 + (seq % 4) * 11;
      periodDays = computeKeplerianPeriodDays(aKm, earth.physical.massKg);
    } else if (roll < 0.72) {
      shellLabel = 'SSO-EO';
      aKm = 7_070 + rand() * 140;
      incDeg = 97.8 + (rand() - 0.5) * 1.2;
      periodDays = computeKeplerianPeriodDays(aKm, earth.physical.massKg);
      accentHex = '#60a5fa';
    } else if (roll < 0.87) {
      shellLabel = 'MEO-GNSS';
      classification = 'Navigation Constellation';
      aKm = 26_560 + (seq % 3) * 1_400;
      incDeg = 55.0;
      periodDays = computeKeplerianPeriodDays(aKm, earth.physical.massKg);
      accentHex = '#34d399';
    } else if (roll < 0.96 || !moon) {
      shellLabel = 'GEO-BELT';
      aKm = 42_164;
      incDeg = rand() * 1.5;
      periodDays = 0.99727;
      accentHex = '#f59e0b';
    } else {
      parent = moon;
      shellLabel = 'LUNAR-RELAY';
      aKm = 6_500 + rand() * 18_000;
      incDeg = 40 + rand() * 55;
      periodDays = computeKeplerianPeriodDays(aKm, moon.physical.massKg);
      accentHex = '#22d3ee';
    }

    const name = `${shellLabel}-${norad}`;
    const agency = agencies[seq % agencies.length];

    out.push({
      id: `sat-net-${norad}`,
      naifId: -(1_000_000 + norad),
      name,
      designation: `NORAD:${norad} // ${shellLabel}`,
      category: 'artificial_satellite',
      classification,
      ephemerisSource: 'KEPLER-SECULAR-TDB',
      renderTier: 'instanced',
      renderKind: 'spacecraft',
      parentId: parent.id,
      tagline: `Artificial satellite in ${shellLabel} operational regime`,
      description: `Cataloged orbital payload propagated in ${shellLabel} around ${parent.name}.`,
      accentHex,
      physical: {
        radiusKm: 0.005,
        massKg: 650,
        gravityMs2: 0,
        meanTempK: 280,
        rotationPeriodHours: 2,
        axialTiltDeg: 0,
        albedo: 0.5,
      },
      orbit: {
        semiMajorAxisKm: aKm,
        eccentricity: rand() * 0.015,
        inclinationDeg: incDeg,
        ascendingNodeDeg: ((seq * 13.75) % 360),
        argPeriapsisDeg: rand() * 360,
        meanAnomalyJ2000Deg: ((seq * 37.2) % 360),
        orbitalPeriodDays: periodDays,
        referencePlane: 'parent_equator',
      },
      surface: {
        primaryColor: '#e2e8f0',
        secondaryColor: accentHex,
        accentColor: accentHex,
        deepColor: '#1e293b',
        noiseScale: 1,
        banding: 0,
        craterDensity: 0,
        oceanSpecular: 0.6,
        cloudCover: 0,
        emissiveStrength: 0.3,
      },
      references: [
        {
          title: `Space-Track GP Ephemeris (${shellLabel})`,
          source: agency,
          year: 2026,
          identifier: `NORAD:${norad}`,
        },
      ],
    });
  }
  return out;
}

/**
 * Generates hundreds of active/historical Spacecraft Missions distributed across
 * planetary orbiters and interplanetary deep-space probes.
 */
export function generateSpacecraftMissionPopulation(
  hostBodies: readonly CelestialBodyDescriptor[],
  count: number,
  seed = 334455,
  startSeq = 1,
): CelestialBodyDescriptor[] {
  const planetsAndDwarfs = hostBodies.filter(
    (b) =>
      b.parentId === 'sun' &&
      b.id !== 'sun' &&
      b.physical.massKg > 1e21 &&
      (b.category === 'terrestrial' ||
        b.category === 'gas_giant' ||
        b.category === 'ice_giant' ||
        b.category === 'dwarf_planet'),
  );
  const rand = createPrng(seed + startSeq * 71);
  const agencies = ['NASA JPL', 'ESA', 'JAXA', 'ISRO', 'CNSA', 'MBZSC'];
  const vehicles = ['Falcon Heavy', 'Ariane 6', 'Vulcan Centaur', 'H3', 'SLS Block 1B', 'PSLVs'];
  const out: CelestialBodyDescriptor[] = [];

  for (let i = 0; i < count; i++) {
    const seq = startSeq + i;
    const isOrbiter = planetsAndDwarfs.length > 0 && rand() < 0.55;
    const parent = isOrbiter
      ? planetsAndDwarfs[seq % planetsAndDwarfs.length]
      : undefined;

    const aKm = parent
      ? parent.physical.radiusKm * (1.8 + rand() * 8)
      : (0.45 + rand() * 5.2) * AU_IN_KM;
    const periodDays = parent
      ? computeKeplerianPeriodDays(aKm, parent.physical.massKg)
      : Math.pow(aKm / AU_IN_KM, 1.5) * 365.25636;

    const missionType = isOrbiter ? 'Orbiter' : 'Deep Space Probe';
    const agency = agencies[seq % agencies.length];
    const vehicle = vehicles[seq % vehicles.length];
    const launchYear = 1974 + (seq % 53);
    const launchMs = Date.UTC(launchYear, seq % 12, 1 + (seq % 28));
    const status = launchYear < 2015 ? 'Completed' : launchYear <= 2026 ? 'Active' : 'Planned';
    const name = `${isOrbiter ? parent!.name : 'Deep-Space'} Explorer-${seq}`;

    out.push({
      id: `sc-mission-${seq}`,
      naifId: -(80_000 + seq),
      name,
      designation: `MSN-${seq} // ${missionType.toUpperCase()}`,
      category: 'spacecraft',
      classification: missionType,
      ephemerisSource: 'KEPLER-SECULAR-TDB',
      renderTier: 'instanced',
      renderKind: 'spacecraft',
      parentId: parent ? parent.id : 'sun',
      tagline: `${status} ${missionType.toLowerCase()} operated by ${agency}`,
      description: `Automated multi-mission spacecraft catalog entry supporting scalable deep-space and planetary orbiter operations.`,
      accentHex: isOrbiter ? '#22d3ee' : '#f472b6',
      physical: {
        radiusKm: 0.008,
        massKg: 2_400,
        gravityMs2: 0,
        meanTempK: 240,
        rotationPeriodHours: 12,
        axialTiltDeg: 0,
        albedo: 0.55,
      },
      orbit: {
        semiMajorAxisKm: aKm,
        eccentricity: isOrbiter ? 0.05 + rand() * 0.45 : 0.1 + rand() * 0.5,
        inclinationDeg: isOrbiter ? 15 + rand() * 75 : rand() * 18,
        ascendingNodeDeg: rand() * 360,
        argPeriapsisDeg: rand() * 360,
        meanAnomalyJ2000Deg: rand() * 360,
        orbitalPeriodDays: periodDays,
      },
      surface: {
        primaryColor: '#f8fafc',
        secondaryColor: '#38bdf8',
        accentColor: '#22d3ee',
        deepColor: '#0f172a',
        noiseScale: 1,
        banding: 0,
        craterDensity: 0,
        oceanSpecular: 0.6,
        cloudCover: 0,
        emissiveStrength: 0.3,
      },
      mission: {
        missionType,
        status,
        agency,
        launchDateIso: new Date(launchMs).toISOString(),
        launchEpochMs: launchMs,
        endDateIso: status === 'Completed' ? new Date(launchMs + 5 * 365 * 86400_000).toISOString() : undefined,
        endEpochMs: status === 'Completed' ? launchMs + 5 * 365 * 86400_000 : undefined,
        launchSite: 'Space Launch Complex',
        launchVehicle: vehicle,
        events: [
          {
            id: `sc-${seq}-launch`,
            title: `${name} Launch`,
            epochIso: new Date(launchMs).toISOString(),
            epochMs: launchMs,
            kind: 'launch',
            description: `${agency} launch aboard ${vehicle}.`,
          },
        ],
      },
    });
  }
  return out;
}

/**
 * Streams a complete multi-domain Solar System scale population into `CelestialDatabase`
 * (hundreds of natural satellites, tens of thousands of asteroids, thousands of comets,
 * thousands of artificial satellites, and hundreds of spacecraft missions).
 */
export async function streamFullSolarSystemExpansion(
  database: CelestialDatabase,
  config: Partial<FullSystemExpansionConfig> = {},
  options: {
    chunkSize?: number;
    onProgress?: (progress: { loaded: number; total: number; percent: number }) => void;
  } = {},
): Promise<{
  totalAdded: number;
  metrics: ReturnType<CelestialDatabase['getScalabilityMetrics']>;
}> {
  const fullCfg: FullSystemExpansionConfig = {
    ...DEFAULT_FULL_SYSTEM_EXPANSION,
    ...config,
  };
  const chunkSize = options.chunkSize ?? 3_500;
  const hostBodies = database.getAll();
  const baseSeq = database.size + 1;

  const batch: CelestialBodyDescriptor[] = [
    ...generateNaturalSatellitePopulation(hostBodies, fullCfg.naturalSatellites, 710202, baseSeq),
    ...generateMinorBodyPopulation(fullCfg.asteroids, 424242, baseSeq),
    ...generateCometPopulation(fullCfg.comets, 903311, baseSeq),
    ...generateArtificialSatellitePopulation(hostBodies, fullCfg.artificialSatellites, 550123, baseSeq),
    ...generateSpacecraftMissionPopulation(hostBodies, fullCfg.spacecraftMissions, 334455, baseSeq),
  ];

  const total = batch.length;
  let loaded = 0;

  while (loaded < total) {
    const slice = batch.slice(loaded, loaded + chunkSize);
    database.bulkUpsert(slice);
    loaded += slice.length;
    options.onProgress?.({
      loaded,
      total,
      percent: Math.round((loaded / Math.max(total, 1)) * 100),
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return {
    totalAdded: total,
    metrics: database.getScalabilityMetrics(),
  };
}
