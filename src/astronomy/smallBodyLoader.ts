import {
  CelestialDatabase,
  generateMinorBodyPopulation,
} from './CelestialDatabase';
import { AU_IN_KM } from './constants';
import type {
  BodyCategory,
  CelestialBodyDescriptor,
  ObjectClassification,
  SmallBodyOrbitClass,
} from '../types/astronomy';

export interface JplSbdbQueryPayload {
  fields: string[];
  data: Array<Array<string | number | null>>;
}

const SBDB_CLASS_MAP: Record<
  string,
  {
    classification: ObjectClassification;
    orbitClass: SmallBodyOrbitClass;
    category: BodyCategory;
    accentHex: string;
  }
> = {
  MBA: {
    classification: 'Main Belt Asteroid',
    orbitClass: 'MBA',
    category: 'asteroid',
    accentHex: '#94a3b8',
  },
  OMB: {
    classification: 'Main Belt Asteroid',
    orbitClass: 'MBA',
    category: 'asteroid',
    accentHex: '#94a3b8',
  },
  IMB: {
    classification: 'Main Belt Asteroid',
    orbitClass: 'MBA',
    category: 'asteroid',
    accentHex: '#94a3b8',
  },
  APO: {
    classification: 'Near-Earth Object',
    orbitClass: 'NEO',
    category: 'asteroid',
    accentHex: '#fbbf24',
  },
  ATE: {
    classification: 'Near-Earth Object',
    orbitClass: 'NEO',
    category: 'asteroid',
    accentHex: '#fbbf24',
  },
  AMO: {
    classification: 'Near-Earth Object',
    orbitClass: 'NEO',
    category: 'asteroid',
    accentHex: '#fbbf24',
  },
  IEO: {
    classification: 'Near-Earth Object',
    orbitClass: 'NEO',
    category: 'asteroid',
    accentHex: '#fbbf24',
  },
  TJN: {
    classification: 'Trojan Asteroid',
    orbitClass: 'TRO',
    category: 'asteroid',
    accentHex: '#a3e635',
  },
  CEN: {
    classification: 'Centaur',
    orbitClass: 'CEN',
    category: 'asteroid',
    accentHex: '#2dd4bf',
  },
  JFC: {
    classification: 'Short-Period Comet',
    orbitClass: 'SPC',
    category: 'comet',
    accentHex: '#67e8f9',
  },
  HTC: {
    classification: 'Short-Period Comet',
    orbitClass: 'SPC',
    category: 'comet',
    accentHex: '#67e8f9',
  },
  COM: {
    classification: 'Long-Period Comet',
    orbitClass: 'LPC',
    category: 'comet',
    accentHex: '#38bdf8',
  },
  PAR: {
    classification: 'Long-Period Comet',
    orbitClass: 'LPC',
    category: 'comet',
    accentHex: '#38bdf8',
  },
  TNO: {
    classification: 'Trans-Neptunian Object',
    orbitClass: 'TNO',
    category: 'trans_neptunian_object',
    accentHex: '#a78bfa',
  },
};

/**
 * Parses NASA JPL Small-Body Database (SBDB) Query API JSON payloads (`fields` + `data`)
 * into normalized AETHER `CelestialBodyDescriptor` records for dynamic ingestion.
 */
export function parseJplSbdbQueryResponse(
  payload: JplSbdbQueryPayload,
  renderTier: 'hero' | 'instanced' = 'instanced',
): CelestialBodyDescriptor[] {
  const idx = new Map<string, number>();
  payload.fields.forEach((f, i) => idx.set(f, i));

  const getField = (row: Array<string | number | null>, name: string): string | number | null => {
    const i = idx.get(name);
    return i !== undefined ? row[i] : null;
  };

  const results: CelestialBodyDescriptor[] = [];

  for (let r = 0; r < payload.data.length; r++) {
    const row = payload.data[r];
    const fullName = String(getField(row, 'full_name') ?? getField(row, 'name') ?? `SBDB-${r}`).trim();
    const pdes = String(getField(row, 'pdes') ?? r).trim();
    const spkRaw = Number(getField(row, 'spkid'));
    const rawClass = String(getField(row, 'class') ?? 'MBA').trim().toUpperCase();
    const isPhaFlag = String(getField(row, 'pha') ?? 'N').toUpperCase() === 'Y';
    const isNeoFlag = String(getField(row, 'neo') ?? 'N').toUpperCase() === 'Y';

    const aAu = Number(getField(row, 'a'));
    const ecc = Number(getField(row, 'e'));
    const inc = Number(getField(row, 'i'));
    const om = Number(getField(row, 'om')) || 0;
    const w = Number(getField(row, 'w')) || 0;
    const ma = Number(getField(row, 'ma')) || 0;
    const periodDays = Number(getField(row, 'per')) || Math.pow(Math.max(aAu, 0.2), 1.5) * 365.256;

    if (!Number.isFinite(aAu) || !Number.isFinite(ecc) || !Number.isFinite(inc)) {
      continue;
    }

    let mapped = SBDB_CLASS_MAP[rawClass] ?? SBDB_CLASS_MAP.MBA;
    if (isPhaFlag) {
      mapped = {
        classification: 'Potentially Hazardous Asteroid',
        orbitClass: 'PHA',
        category: 'asteroid',
        accentHex: '#f97316',
      };
    } else if (isNeoFlag && mapped.orbitClass === 'MBA') {
      mapped = SBDB_CLASS_MAP.APO;
    } else if (mapped.orbitClass === 'LPC' && periodDays < 200 * 365.256) {
      mapped = SBDB_CLASS_MAP.JFC;
    }

    const moidRaw = getField(row, 'moid');
    const moidAu = moidRaw !== null ? Number(moidRaw) : undefined;
    const hRaw = getField(row, 'H');
    const absMagH = hRaw !== null && Number.isFinite(Number(hRaw)) ? Number(hRaw) : 16.0;
    const diamRaw = getField(row, 'diameter');
    const radiusKm =
      diamRaw !== null && Number(diamRaw) > 0
        ? Number(diamRaw) / 2
        : Math.max(0.08, (1329 / Math.sqrt(0.15)) * Math.pow(10, -0.2 * absMagH) * 0.5);

    const spec =
      getField(row, 'spec_B') ?? getField(row, 'spec_T') ?? undefined;

    const cleanId = `sbdb-${pdes.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

    results.push({
      id: cleanId,
      naifId: Number.isFinite(spkRaw) ? spkRaw : undefined,
      name: fullName,
      designation: `${pdes} // ${mapped.orbitClass}`,
      category: mapped.category,
      classification: mapped.classification,
      ephemerisSource: 'NASA-JPL-SBDB',
      renderKind: 'rocky_planet',
      renderTier,
      parentId: 'sun',
      tagline: `${mapped.classification} imported from NASA JPL Small-Body Database`,
      description: `Osculating heliocentric elements from NASA JPL SBDB (${pdes}).`,
      accentHex: mapped.accentHex,
      physical: {
        radiusKm,
        massKg: 2.2e15 * Math.pow(Math.max(radiusKm, 0.1) / 10, 3),
        gravityMs2: 0.005,
        meanTempK: Math.max(30, Math.round(278 / Math.sqrt(Math.max(aAu, 0.3)))),
        rotationPeriodHours: 8,
        axialTiltDeg: 0,
        albedo: mapped.category === 'comet' ? 0.05 : 0.15,
      },
      orbit: {
        semiMajorAxisKm: aAu * AU_IN_KM,
        eccentricity: Math.min(Math.max(ecc, 0), 0.9998),
        inclinationDeg: inc,
        ascendingNodeDeg: om,
        argPeriapsisDeg: w,
        meanAnomalyJ2000Deg: ma,
        orbitalPeriodDays: periodDays,
      },
      surface: {
        primaryColor: mapped.accentHex,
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
        orbitClass: mapped.orbitClass,
        spectralType: spec ? String(spec) : undefined,
        absoluteMagnitudeH: absMagH,
        earthMoidAu: Number.isFinite(moidAu) ? moidAu : undefined,
        isPotentiallyHazardous: isPhaFlag,
        mpcDesignation: pdes,
      },
      discovery: {
        discoveredBy: 'IAU Minor Planet Center / JPL SBDB',
        discoveryYear: 2024,
        discoveryMethod: 'SBDB Catalog Ingestion',
      },
      references: [
        {
          title: `JPL Small-Body Database Record: ${fullName}`,
          source: 'NASA JPL SBDB API',
          year: 2025,
          identifier: Number.isFinite(spkRaw) ? `SPK:${spkRaw}` : pdes,
        },
      ],
    });
  }

  return results;
}

export interface CatalogLoadProgress {
  loaded: number;
  total: number;
  percent: number;
  elapsedMs: number;
}

export interface ChunkedLoadOptions {
  chunkSize?: number;
  signal?: AbortSignal;
  onProgress?: (progress: CatalogLoadProgress) => void;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Asynchronous chunked catalog loader allowing tens of thousands of small bodies
 * to stream into CelestialDatabase without blocking UI frames.
 */
export async function loadRecordsInChunks(
  records: readonly CelestialBodyDescriptor[],
  database: CelestialDatabase,
  options: ChunkedLoadOptions = {},
): Promise<CatalogLoadProgress> {
  const chunkSize = Math.max(250, options.chunkSize ?? 2_500);
  const total = records.length;
  const tStart = performance.now();
  let loaded = 0;

  for (let offset = 0; offset < total; offset += chunkSize) {
    if (options.signal?.aborted) {
      break;
    }
    const slice = records.slice(offset, offset + chunkSize);
    database.bulkUpsert(slice);
    loaded += slice.length;

    const progress: CatalogLoadProgress = {
      loaded,
      total,
      percent: total > 0 ? Math.round((loaded / total) * 100) : 100,
      elapsedMs: performance.now() - tStart,
    };
    options.onProgress?.(progress);

    if (offset + chunkSize < total) {
      await yieldToEventLoop();
    }
  }

  return {
    loaded,
    total,
    percent: total > 0 ? Math.round((loaded / total) * 100) : 100,
    elapsedMs: performance.now() - tStart,
  };
}

/**
 * Generates and streams a large synthetic small-body population (Main Belt, NEOs,
 * PHAs, Trojans, Centaurs, Short/Long-Period Comets, KBOs, TNOs) in non-blocking chunks.
 */
export async function streamSmallBodyCatalog(
  count: number,
  database: CelestialDatabase,
  startSequence = 1,
  options: ChunkedLoadOptions = {},
): Promise<CatalogLoadProgress> {
  const chunkSize = Math.max(250, options.chunkSize ?? 2_500);
  const tStart = performance.now();
  let loaded = 0;

  for (let offset = 0; offset < count; offset += chunkSize) {
    if (options.signal?.aborted) {
      break;
    }
    const batchCount = Math.min(chunkSize, count - offset);
    const batch = generateMinorBodyPopulation(batchCount, 424242, startSequence + offset);
    database.bulkUpsert(batch);
    loaded += batch.length;

    const progress: CatalogLoadProgress = {
      loaded,
      total: count,
      percent: count > 0 ? Math.round((loaded / count) * 100) : 100,
      elapsedMs: performance.now() - tStart,
    };
    options.onProgress?.(progress);

    if (offset + chunkSize < count) {
      await yieldToEventLoop();
    }
  }

  return {
    loaded,
    total: count,
    percent: count > 0 ? Math.round((loaded / count) * 100) : 100,
    elapsedMs: performance.now() - tStart,
  };
}
