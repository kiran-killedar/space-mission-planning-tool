import { AU_IN_KM } from './constants';
import type { BodyCatalogRegistry } from './catalog';
import type { ScientificEphemerisEngine } from './ephemerisEngine';
import { parseHorizonsVectorsOutput, type HorizonsTable } from './jplHorizons';
import type {
  BodyCategory,
  CelestialBodyDescriptor,
  CelestialBodyPhysical,
  DatasetProvenance,
  DatasetProviderType,
  DiscoveryMetadata,
  KeplerianElements,
  MissionEvent,
  ObjectClassification,
  ReferenceFrame,
  ScientificReference,
  SmallBodyMetadata,
  TrajectoryWaypoint,
} from '../types/astronomy';

export interface DatasetHorizonsUpdate {
  targetId?: string;
  naifId?: number;
  centerNaifId?: number;
  frame?: ReferenceFrame;
  rawVectorsText: string;
  units?: 'KM-S' | 'AU-D';
}

export interface DatasetRecordUpdate {
  id?: string;
  naifId?: number;
  designation?: string;
  name?: string;
  category?: BodyCategory;
  classification?: ObjectClassification;
  ephemerisSource?: string;
  parentId?: string | null;
  tagline?: string;
  description?: string;
  accentHex?: string;
  renderTier?: 'hero' | 'instanced';
  physicalPatch?: Partial<CelestialBodyPhysical>;
  orbitPatch?: Partial<KeplerianElements>;
  smallBodyPatch?: Partial<SmallBodyMetadata>;
  discoveryPatch?: Partial<DiscoveryMetadata>;
  missionEventsAppend?: MissionEvent[];
  missionWaypointsAppend?: TrajectoryWaypoint[];
  missionStatus?: 'Active' | 'Completed' | 'Planned';
  referencesAppend?: ScientificReference[];
  horizonsUpdate?: DatasetHorizonsUpdate;
}

export interface DatasetPackageInput {
  datasetId: string;
  datasetName: string;
  provider: DatasetProviderType;
  version: string;
  citation: string;
  releaseDateIso?: string;
  records: DatasetRecordUpdate[];
}

export interface DataValidationIssue {
  severity: 'error' | 'warning';
  recordIndex: number;
  targetId: string;
  field: string;
  message: string;
}

export interface DataValidationReport {
  valid: boolean;
  errors: DataValidationIssue[];
  warnings: DataValidationIssue[];
  checkedRecords: number;
  validRecords: number;
  wouldCreateCount: number;
  wouldUpdateCount: number;
}

export interface DatasetVersionRecord {
  versionId: string;
  revisionNumber: number;
  provider: DatasetProviderType;
  datasetId: string;
  datasetName: string;
  version: string;
  checksum: string;
  ingestedAtIso: string;
  citation: string;
  createdIds: string[];
  updatedIds: string[];
  horizonsBodiesUpdated: string[];
  rolledBack: boolean;
  report: DataValidationReport;
}

export interface DatasetIngestionResult {
  accepted: boolean;
  versionRecord: DatasetVersionRecord | null;
  report: DataValidationReport;
  errorMessage?: string;
}

export interface BuiltInDatasetPreset {
  id: string;
  provider: DatasetProviderType;
  title: string;
  version: string;
  summary: string;
  pkg: DatasetPackageInput;
}

const GRAVITATIONAL_CONSTANT_KM3_KG_S2 = 6.6743e-20;

export function computeDatasetChecksum(input: unknown): string {
  const raw = typeof input === 'string' ? input : JSON.stringify(input);
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function compareSemverStrings(a: string, b: string): number {
  const pa = a.replace(/[^0-9.]/g, '').split('.').map((n) => Number(n) || 0);
  const pb = b.replace(/[^0-9.]/g, '').split('.').map((n) => Number(n) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return a.localeCompare(b);
}

/**
 * Parses NAIF SPICE text Planetary Constants Kernel (`.tpc`) assignments such as
 * `BODY399_RADII = ( 6378.1366 6378.1366 6356.7519 )` and `BODY399_GM = ( 398600.4355 )`.
 */
export function parseSpiceTextKernel(rawText: string): DatasetRecordUpdate[] {
  const byNaif = new Map<number, DatasetRecordUpdate>();
  const ensureRec = (naifId: number): DatasetRecordUpdate => {
    let rec = byNaif.get(naifId);
    if (!rec) {
      rec = {
        naifId,
        ephemerisSource: 'NAIF-SPICE-PCK',
        physicalPatch: {},
        referencesAppend: [
          {
            title: 'NAIF SPICE Text PCK Constants Kernel',
            source: 'NASA NAIF / JPL',
            year: 2026,
            identifier: `NAIF:${naifId}`,
          },
        ],
      };
      byNaif.set(naifId, rec);
    }
    return rec;
  };

  // Normalize line wraps inside SPICE parentheses
  const cleaned = rawText
    .replace(/\r?\n/g, ' ')
    .replace(/\\begindata|\\begintext/gi, ' ');

  const radiiRegex = /BODY(-?\d+)_RADII\s*=\s*\(\s*([^)]+)\)/gi;
  let match: RegExpExecArray | null;
  while ((match = radiiRegex.exec(cleaned)) !== null) {
    const naifId = Number(match[1]);
    const nums = match[2]
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter(Number.isFinite);
    if (nums.length >= 3 && nums[0] > 0 && nums[1] > 0 && nums[2] > 0) {
      const meanRadiusKm = Math.cbrt(nums[0] * nums[1] * nums[2]);
      const rec = ensureRec(naifId);
      rec.physicalPatch = {
        ...rec.physicalPatch,
        radiusKm: Number(meanRadiusKm.toFixed(3)),
      };
    }
  }

  const gmRegex = /BODY(-?\d+)_GM\s*=\s*\(?\s*([0-9eE.+-]+)\s*\)?/gi;
  while ((match = gmRegex.exec(cleaned)) !== null) {
    const naifId = Number(match[1]);
    const gmKm3S2 = Number(match[2]);
    if (Number.isFinite(gmKm3S2) && gmKm3S2 > 0) {
      const rec = ensureRec(naifId);
      rec.physicalPatch = {
        ...rec.physicalPatch,
        massKg: gmKm3S2 / GRAVITATIONAL_CONSTANT_KM3_KG_S2,
      };
    }
  }

  const poleRegex = /BODY(-?\d+)_POLE_RA\s*=\s*\(\s*([^)]+)\)/gi;
  while ((match = poleRegex.exec(cleaned)) !== null) {
    const naifId = Number(match[1]);
    ensureRec(naifId);
  }

  return Array.from(byNaif.values());
}

/**
 * Parses Minor Planet Center (MPC) orbital element entries from JSON arrays or CSV/PSV text.
 * Supports headers/columns: `id, name, designation, orbitClass, aAu, e, incDeg, nodeDeg, argPeriDeg, meanAnomalyDeg, periodDays, H, earthMoidAu, radiusKm`.
 */
export function parseMpcDatasetText(rawText: string): DatasetRecordUpdate[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' &&
          parsed !== null &&
          Array.isArray((parsed as { records?: unknown[] }).records)
        ? (parsed as { records: unknown[] }).records
        : [parsed];

    return arr.map((item) => {
      const obj = item as Record<string, unknown>;
      const desig = String(
        obj.Principal_desig ?? obj.designation ?? obj.mpcDesignation ?? obj.id ?? 'MPC-OBJ',
      );
      const aAu = Number(obj.a ?? obj.aAu ?? obj.semiMajorAxisAu);
      const e = Number(obj.e ?? obj.eccentricity ?? 0.1);
      const incDeg = Number(obj.i ?? obj.inclinationDeg ?? 5);
      const nodeDeg = Number(obj.Node ?? obj.ascendingNodeDeg ?? 0);
      const argPeriDeg = Number(obj.Peri ?? obj.argPeriapsisDeg ?? 0);
      const mDeg = Number(obj.M ?? obj.meanAnomalyJ2000Deg ?? 0);
      const hMag = Number(obj.H ?? obj.absoluteMagnitudeH ?? 18.5);
      const periodDays =
        Number(obj.periodDays) ||
        (Number.isFinite(aAu) && aAu > 0 ? Math.pow(aAu, 1.5) * 365.25636 : 365.25);

      const moid = obj.earthMoidAu !== undefined ? Number(obj.earthMoidAu) : undefined;
      const isPha =
        Boolean(obj.isPotentiallyHazardous) ||
        (moid !== undefined && moid <= 0.05 && hMag <= 22.0);
      const slug =
        String(obj.id ?? desig)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'mpc-body';

      return {
        id: slug,
        naifId: obj.naifId !== undefined ? Number(obj.naifId) : undefined,
        name: String(obj.Name ?? obj.name ?? desig),
        designation: desig,
        category: String(obj.Orbit_type ?? '').includes('Comet') ? 'comet' : 'asteroid',
        classification: isPha ? 'Potentially Hazardous Asteroid' : 'Near-Earth Object',
        ephemerisSource: 'MPC-MPCORB-TDB',
        parentId: 'sun',
        physicalPatch: {
          radiusKm: Number(obj.radiusKm) || Math.max(0.15, (1329 / Math.sqrt(0.14)) * Math.pow(10, -0.2 * hMag) * 0.5),
          massKg: Number(obj.massKg) || 2e12,
          gravityMs2: 0.001,
          meanTempK: 210,
          rotationPeriodHours: 8,
          axialTiltDeg: 10,
          albedo: 0.14,
        },
        orbitPatch: {
          semiMajorAxisKm: aAu * AU_IN_KM,
          eccentricity: e,
          inclinationDeg: incDeg,
          ascendingNodeDeg: nodeDeg,
          argPeriapsisDeg: argPeriDeg,
          meanAnomalyJ2000Deg: mDeg,
          orbitalPeriodDays: periodDays,
        },
        smallBodyPatch: {
          mpcDesignation: desig,
          orbitClass: isPha ? 'PHA' : 'NEO',
          absoluteMagnitudeH: hMag,
          earthMoidAu: moid,
          isPotentiallyHazardous: isPha,
          spectralType: obj.spectralType ? String(obj.spectralType) : 'S',
        },
        referencesAppend: [
          {
            title: `IAU Minor Planet Center Orbit Solution (${desig})`,
            source: 'IAU Minor Planet Center',
            year: 2026,
            identifier: `MPC ${desig}`,
          },
        ],
      };
    });
  }

  // CSV format lines: name,designation,aAu,e,incDeg,H,moidAu
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.toLowerCase().startsWith('name,'));

  return lines.map((line) => {
    const [name, designation, aStr, eStr, incStr, hStr, moidStr] = line
      .split(',')
      .map((s) => s.trim());
    const aAu = Number(aStr);
    const e = Number(eStr || 0.12);
    const incDeg = Number(incStr || 5);
    const hMag = Number(hStr || 20);
    const moid = moidStr ? Number(moidStr) : undefined;
    const isPha = moid !== undefined && moid <= 0.05 && hMag <= 22.0;
    const slug = (designation || name || 'mpc-body')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');

    return {
      id: slug,
      name: name || designation || slug,
      designation: designation || name || slug,
      category: 'asteroid',
      classification: isPha ? 'Potentially Hazardous Asteroid' : 'Main Belt Asteroid',
      ephemerisSource: 'MPC-MPCORB-TDB',
      parentId: 'sun',
      orbitPatch: {
        semiMajorAxisKm: aAu * AU_IN_KM,
        eccentricity: e,
        inclinationDeg: incDeg,
        ascendingNodeDeg: 45,
        argPeriapsisDeg: 90,
        meanAnomalyJ2000Deg: 0,
        orbitalPeriodDays: Math.pow(Math.max(aAu, 0.1), 1.5) * 365.25636,
      },
      smallBodyPatch: {
        mpcDesignation: designation || name,
        orbitClass: isPha ? 'PHA' : 'MBA',
        absoluteMagnitudeH: hMag,
        earthMoidAu: moid,
        isPotentiallyHazardous: isPha,
      },
    };
  });
}

/**
 * Parses a CCSDS Orbit Ephemeris Message (OEM) text block containing
 * `OBJECT_NAME`, `OBJECT_ID`, and state vector rows `EPOCH X Y Z VX VY VZ`
 * into spacecraft trajectory waypoint updates.
 */
export function parseCcsdsOemText(rawText: string): DatasetRecordUpdate[] {
  const lines = rawText.split(/\r?\n/);
  let objectName = 'SPACECRAFT';
  let objectId = '';
  const waypoints: TrajectoryWaypoint[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('COMMENT') || line.startsWith('CCSDS_') || line.startsWith('META_')) {
      continue;
    }

    const nameMatch = /^OBJECT_NAME\s*=\s*(.+)$/i.exec(line);
    if (nameMatch) {
      objectName = nameMatch[1].trim();
      continue;
    }

    const idMatch = /^OBJECT_ID\s*=\s*(.+)$/i.exec(line);
    if (idMatch) {
      objectId = idMatch[1].trim();
      continue;
    }

    // Match CCSDS state vector line: ISO-epoch X Y Z VX VY VZ
    const rowMatch = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)\s+([0-9eE.+-]+)\s+([0-9eE.+-]+)\s+([0-9eE.+-]+)/.exec(line);
    if (rowMatch) {
      const epochStr = rowMatch[1].endsWith('Z') ? rowMatch[1] : `${rowMatch[1]}Z`;
      const epochMs = Date.parse(epochStr);
      const x = Number(rowMatch[2]);
      const y = Number(rowMatch[3]);
      const z = Number(rowMatch[4]);
      if (Number.isFinite(epochMs) && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        // Convert standard ECLIPJ2000 Z-up to Three.js Y-up: (x, z, -y)
        waypoints.push({
          epochMs,
          positionKm: [x, z, -y],
          label: `OEM ${epochStr.slice(0, 10)}`,
        });
      }
    }
  }

  if (waypoints.length === 0) return [];

  const slug = objectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'oem-craft';

  return [
    {
      id: slug,
      name: objectName,
      designation: objectId ? `${objectName} // ${objectId}` : objectName,
      category: 'spacecraft',
      classification: 'Deep Space Probe',
      ephemerisSource: 'CCSDS-OEM-TRAJECTORY',
      parentId: 'sun',
      missionWaypointsAppend: waypoints,
      referencesAppend: [
        {
          title: `CCSDS OEM Trajectory Ephemeris (${objectName})`,
          source: 'NASA / JPL / ESA Flight Dynamics',
          year: new Date().getUTCFullYear(),
          identifier: objectId || slug.toUpperCase(),
        },
      ],
    },
  ];
}

/**
 * Parses raw text or JSON payloads for any supported dataset provider
 * (`NASA`, `JPL`, `SPICE`, `MPC`, `IAU`, `PUBLIC_MISSION`).
 */
export function parseRawDatasetPayload(params: {
  provider: DatasetProviderType;
  rawText: string;
  datasetId?: string;
  datasetName?: string;
  version?: string;
  citation?: string;
  targetBodyId?: string;
}): DatasetPackageInput {
  const {
    provider,
    rawText,
    datasetId = `${provider.toLowerCase()}-custom-${Date.now()}`,
    datasetName = `${provider} Ingested Dataset`,
    version = '2026.1.0',
    citation = `${provider} Dynamic Scientific Feed`,
    targetBodyId = 'earth',
  } = params;

  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Dataset payload cannot be empty.');
  }

  // Full structured JSON package or array of records
  if (trimmed.startsWith('{') && !trimmed.includes('$$SOE')) {
    const parsed = JSON.parse(trimmed) as Partial<DatasetPackageInput> & {
      records?: DatasetRecordUpdate[];
    };
    if (Array.isArray(parsed.records)) {
      return {
        datasetId: parsed.datasetId ?? datasetId,
        datasetName: parsed.datasetName ?? datasetName,
        provider: parsed.provider ?? provider,
        version: parsed.version ?? version,
        citation: parsed.citation ?? citation,
        releaseDateIso: parsed.releaseDateIso,
        records: parsed.records,
      };
    }
  }

  if (trimmed.includes('$$SOE') && trimmed.includes('$$EOE')) {
    return {
      datasetId,
      datasetName,
      provider,
      version,
      citation,
      records: [
        {
          id: targetBodyId,
          ephemerisSource: 'JPL-HORIZONS-HERMITE',
          horizonsUpdate: {
            targetId: targetBodyId,
            frame: 'ECLIPJ2000',
            rawVectorsText: trimmed,
          },
        },
      ],
    };
  }

  if (provider === 'SPICE' || /BODY-?\d+_(RADII|GM|POLE_RA)/i.test(trimmed)) {
    const records = parseSpiceTextKernel(trimmed);
    if (records.length === 0) {
      throw new Error('SPICE kernel text contained no valid BODY<ID>_RADII or BODY<ID>_GM assignments.');
    }
    return { datasetId, datasetName, provider: 'SPICE', version, citation, records };
  }

  if (provider === 'MPC') {
    const records = parseMpcDatasetText(trimmed);
    return { datasetId, datasetName, provider: 'MPC', version, citation, records };
  }

  // Fallback JSON array of DatasetRecordUpdate
  if (trimmed.startsWith('[')) {
    const records = JSON.parse(trimmed) as DatasetRecordUpdate[];
    return { datasetId, datasetName, provider, version, citation, records };
  }

  throw new Error(
    `Unable to parse payload for provider "${provider}". Provide JSON package, SPICE PCK text, JPL Horizons $$SOE..$$EOE table, or MPC CSV/JSON.`,
  );
}

function resolveTargetBody(
  rec: DatasetRecordUpdate,
  registry: BodyCatalogRegistry,
): CelestialBodyDescriptor | undefined {
  if (rec.id) {
    const byId = registry.getById(rec.id);
    if (byId) return byId;
  }
  if (rec.naifId !== undefined) {
    const byNaif = registry.database.getByNaifId(rec.naifId);
    if (byNaif) return byNaif;
  }
  if (rec.designation) {
    const res = registry.database.query({ text: rec.designation, limit: 3 }).items;
    const exact = res.find(
      (b) =>
        b.designation.toLowerCase() === rec.designation!.toLowerCase() ||
        b.smallBody?.mpcDesignation.toLowerCase() === rec.designation!.toLowerCase(),
    );
    if (exact) return exact;
  }
  return undefined;
}

/**
 * Validates physical invariants, orbital elements, SPICE/Horizons vectors,
 * and referential integrity prior to catalog mutation.
 */
export function validateDatasetPackage(
  pkg: DatasetPackageInput,
  registry: BodyCatalogRegistry,
): DataValidationReport {
  const errors: DataValidationIssue[] = [];
  const warnings: DataValidationIssue[] = [];
  let validRecords = 0;
  let wouldCreateCount = 0;
  let wouldUpdateCount = 0;

  if (!pkg.datasetId?.trim() || !pkg.version?.trim()) {
    errors.push({
      severity: 'error',
      recordIndex: -1,
      targetId: 'package',
      field: 'version',
      message: 'Dataset package must specify non-empty datasetId and semantic version.',
    });
  }

  if (!pkg.records || pkg.records.length === 0) {
    errors.push({
      severity: 'error',
      recordIndex: -1,
      targetId: 'package',
      field: 'records',
      message: 'Dataset package must contain at least one update or catalog record.',
    });
  }

  pkg.records.forEach((rec, index) => {
    const targetId = rec.id ?? (rec.naifId !== undefined ? `naif:${rec.naifId}` : rec.designation ?? `rec-${index}`);
    let recordErrorCount = 0;

    const existing = resolveTargetBody(rec, registry);
    if (!existing) {
      if (!rec.id || !rec.name || !rec.orbitPatch?.semiMajorAxisKm) {
        errors.push({
          severity: 'error',
          recordIndex: index,
          targetId,
          field: 'identity',
          message:
            'New catalog entry requires id, name, and orbital semiMajorAxisKm (existing body not found).',
        });
        recordErrorCount++;
      } else {
        wouldCreateCount++;
      }
    } else {
      wouldUpdateCount++;
    }

    if (rec.parentId !== undefined && rec.parentId !== null && !registry.getById(rec.parentId)) {
      errors.push({
        severity: 'error',
        recordIndex: index,
        targetId,
        field: 'parentId',
        message: `Parent body "${rec.parentId}" does not exist in active catalog.`,
      });
      recordErrorCount++;
    }

    if (rec.physicalPatch) {
      const p = rec.physicalPatch;
      if (p.radiusKm !== undefined && (!Number.isFinite(p.radiusKm) || p.radiusKm <= 0)) {
        errors.push({
          severity: 'error',
          recordIndex: index,
          targetId,
          field: 'physical.radiusKm',
          message: 'Radius must be a finite positive value in kilometers.',
        });
        recordErrorCount++;
      }
      if (p.massKg !== undefined && (!Number.isFinite(p.massKg) || p.massKg < 0)) {
        errors.push({
          severity: 'error',
          recordIndex: index,
          targetId,
          field: 'physical.massKg',
          message: 'Mass must be a non-negative finite value in kilograms.',
        });
        recordErrorCount++;
      }
      if (p.albedo !== undefined && (!Number.isFinite(p.albedo) || p.albedo < 0 || p.albedo > 1.5)) {
        errors.push({
          severity: 'error',
          recordIndex: index,
          targetId,
          field: 'physical.albedo',
          message: 'Geometric albedo must fall within [0, 1.5].',
        });
        recordErrorCount++;
      }
      if (p.meanTempK !== undefined && (!Number.isFinite(p.meanTempK) || p.meanTempK < 0)) {
        errors.push({
          severity: 'error',
          recordIndex: index,
          targetId,
          field: 'physical.meanTempK',
          message: 'Mean temperature in Kelvin cannot be negative.',
        });
        recordErrorCount++;
      }
    }

    if (rec.orbitPatch) {
      const o = rec.orbitPatch;
      if (o.semiMajorAxisKm !== undefined && (!Number.isFinite(o.semiMajorAxisKm) || o.semiMajorAxisKm <= 0)) {
        errors.push({
          severity: 'error',
          recordIndex: index,
          targetId,
          field: 'orbit.semiMajorAxisKm',
          message: 'Semi-major axis must be strictly positive.',
        });
        recordErrorCount++;
      }
      if (
        o.eccentricity !== undefined &&
        (!Number.isFinite(o.eccentricity) || o.eccentricity < 0 || o.eccentricity >= 1.0)
      ) {
        errors.push({
          severity: 'error',
          recordIndex: index,
          targetId,
          field: 'orbit.eccentricity',
          message: 'Elliptical Keplerian propagator requires eccentricity within [0, 1).',
        });
        recordErrorCount++;
      }
      if (
        o.inclinationDeg !== undefined &&
        (!Number.isFinite(o.inclinationDeg) || o.inclinationDeg < 0 || o.inclinationDeg > 180)
      ) {
        errors.push({
          severity: 'error',
          recordIndex: index,
          targetId,
          field: 'orbit.inclinationDeg',
          message: 'Inclination must be between 0° and 180°.',
        });
        recordErrorCount++;
      }
      if (
        o.orbitalPeriodDays !== undefined &&
        (!Number.isFinite(o.orbitalPeriodDays) || o.orbitalPeriodDays <= 0)
      ) {
        errors.push({
          severity: 'error',
          recordIndex: index,
          targetId,
          field: 'orbit.orbitalPeriodDays',
          message: 'Orbital period must be strictly positive.',
        });
        recordErrorCount++;
      }
    }

    if (rec.horizonsUpdate) {
      try {
        const samples = parseHorizonsVectorsOutput(
          rec.horizonsUpdate.rawVectorsText,
          rec.horizonsUpdate.frame ?? 'ECLIPJ2000',
          rec.horizonsUpdate.units ?? 'KM-S',
        );
        if (samples.length < 2) {
          warnings.push({
            severity: 'warning',
            recordIndex: index,
            targetId,
            field: 'horizonsUpdate',
            message: 'Horizons table has fewer than 2 samples; Hermite interpolation precision may be limited.',
          });
        }
      } catch (err) {
        errors.push({
          severity: 'error',
          recordIndex: index,
          targetId,
          field: 'horizonsUpdate',
          message: err instanceof Error ? err.message : 'Malformed JPL Horizons vectors table.',
        });
        recordErrorCount++;
      }
    }

    if (recordErrorCount === 0) {
      validRecords++;
    }
  });

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    checkedRecords: pkg.records.length,
    validRecords,
    wouldCreateCount,
    wouldUpdateCount,
  };
}

interface RollbackPayload {
  createdIds: string[];
  previousBodies: CelestialBodyDescriptor[];
  previousHorizons: Map<string, HorizonsTable | null>;
}

/**
 * Manages live scientific dataset ingestion, schema/physics validation,
 * revision lineage, provenance attribution, and atomic version rollback
 * without application reload or schema redesign.
 */
export class DatasetUpdateManager {
  private revisionCounter = 0;
  private readonly versions: DatasetVersionRecord[] = [
    {
      versionId: 'baseline-v1.0.0',
      revisionNumber: 0,
      provider: 'NASA',
      datasetId: 'aether-baseline-v1',
      datasetName: 'AETHER Reference Ephemeris & Physical Catalog',
      version: '1.0.0',
      checksum: 'baseline-j2000',
      ingestedAtIso: '2026-01-01T00:00:00.000Z',
      citation: 'NASA JPL SSD / NAIF SPICE / IAU 2015 / MPC Reference Baseline',
      createdIds: [],
      updatedIds: [],
      horizonsBodiesUpdated: [],
      rolledBack: false,
      report: {
        valid: true,
        errors: [],
        warnings: [],
        checkedRecords: 0,
        validRecords: 0,
        wouldCreateCount: 0,
        wouldUpdateCount: 0,
      },
    },
  ];
  private readonly rollbacks = new Map<string, RollbackPayload>();

  public getVersionHistory(): DatasetVersionRecord[] {
    return [...this.versions].reverse();
  }

  public getCurrentRevision(): number {
    return this.revisionCounter;
  }

  public validate(
    pkg: DatasetPackageInput,
    registry: BodyCatalogRegistry,
  ): DataValidationReport {
    return validateDatasetPackage(pkg, registry);
  }

  public ingestPackage(
    pkg: DatasetPackageInput,
    registry: BodyCatalogRegistry,
    ephemerisEngine: ScientificEphemerisEngine,
    options: { allowDuplicateChecksum?: boolean } = {},
  ): DatasetIngestionResult {
    const report = validateDatasetPackage(pkg, registry);
    if (!report.valid) {
      return {
        accepted: false,
        versionRecord: null,
        report,
        errorMessage: report.errors.map((e) => `${e.field}: ${e.message}`).join(' | '),
      };
    }

    const checksum = computeDatasetChecksum(pkg);
    const duplicate = this.versions.find(
      (v) => !v.rolledBack && v.checksum === checksum && v.datasetId === pkg.datasetId,
    );
    if (duplicate && !options.allowDuplicateChecksum) {
      return {
        accepted: false,
        versionRecord: null,
        report,
        errorMessage: `Dataset "${pkg.datasetName}" (checksum ${checksum}) is already active at revision #${duplicate.revisionNumber}.`,
      };
    }

    const nextRevision = ++this.revisionCounter;
    const ingestedAtIso = pkg.releaseDateIso ?? new Date().toISOString();
    const versionId = `${pkg.datasetId}-rev${nextRevision}`;

    const createdIds: string[] = [];
    const updatedIds: string[] = [];
    const horizonsBodiesUpdated: string[] = [];
    const previousBodies: CelestialBodyDescriptor[] = [];
    const previousHorizons = new Map<string, HorizonsTable | null>();

    const existingTables = new Map(
      ephemerisEngine.horizonsProvider.getTables().map((t) => [t.bodyId, t]),
    );

    for (const rec of pkg.records) {
      const existing = resolveTargetBody(rec, registry);
      const updatedFields: string[] = [];

      if (existing) {
        previousBodies.push(existing);
        if (rec.name && rec.name !== existing.name) updatedFields.push('name');
        if (rec.designation && rec.designation !== existing.designation) updatedFields.push('designation');
        if (rec.physicalPatch) updatedFields.push('physical');
        if (rec.orbitPatch) updatedFields.push('orbit');
        if (rec.smallBodyPatch) updatedFields.push('smallBody');
        if (rec.missionEventsAppend?.length || rec.missionWaypointsAppend?.length || rec.missionStatus) {
          updatedFields.push('mission');
        }
        if (rec.horizonsUpdate) updatedFields.push('horizonsVectors');
        if (rec.ephemerisSource) updatedFields.push('ephemerisSource');

        const provenance: DatasetProvenance = {
          provider: pkg.provider,
          datasetId: pkg.datasetId,
          datasetName: pkg.datasetName,
          version: pkg.version,
          revisionNumber: nextRevision,
          ingestedAtIso,
          checksum,
          citation: pkg.citation,
          updatedFields: updatedFields.length > 0 ? updatedFields : ['metadata'],
        };

        const mergedMission = existing.mission
          ? {
              ...existing.mission,
              status: rec.missionStatus ?? existing.mission.status,
              events: rec.missionEventsAppend
                ? [...existing.mission.events, ...rec.missionEventsAppend].sort(
                    (a, b) => a.epochMs - b.epochMs,
                  )
                : existing.mission.events,
              waypoints: rec.missionWaypointsAppend
                ? [...(existing.mission.waypoints ?? []), ...rec.missionWaypointsAppend].sort(
                    (a, b) => a.epochMs - b.epochMs,
                  )
                : existing.mission.waypoints,
            }
          : existing.mission;

        const merged: CelestialBodyDescriptor = {
          ...existing,
          name: rec.name ?? existing.name,
          designation: rec.designation ?? existing.designation,
          category: rec.category ?? existing.category,
          classification: rec.classification ?? existing.classification,
          ephemerisSource: rec.ephemerisSource ?? existing.ephemerisSource,
          tagline: rec.tagline ?? existing.tagline,
          description: rec.description ?? existing.description,
          accentHex: rec.accentHex ?? existing.accentHex,
          physical: rec.physicalPatch
            ? { ...existing.physical, ...rec.physicalPatch }
            : existing.physical,
          orbit:
            existing.orbit && rec.orbitPatch
              ? { ...existing.orbit, ...rec.orbitPatch }
              : existing.orbit,
          smallBody:
            existing.smallBody && rec.smallBodyPatch
              ? { ...existing.smallBody, ...rec.smallBodyPatch }
              : rec.smallBodyPatch
                ? {
                    mpcDesignation: rec.smallBodyPatch.mpcDesignation ?? existing.designation,
                    orbitClass: rec.smallBodyPatch.orbitClass ?? 'NEO',
                    absoluteMagnitudeH: rec.smallBodyPatch.absoluteMagnitudeH ?? 18,
                    ...rec.smallBodyPatch,
                  }
                : existing.smallBody,
          discovery: rec.discoveryPatch
            ? {
                discoveredBy: existing.discovery?.discoveredBy ?? pkg.provider,
                discoveryYear: existing.discovery?.discoveryYear ?? 2026,
                ...existing.discovery,
                ...rec.discoveryPatch,
              }
            : existing.discovery,
          mission: mergedMission,
          references: rec.referencesAppend
            ? [...(existing.references ?? []), ...rec.referencesAppend]
            : existing.references,
          provenance,
        };

        registry.registerBody(merged);
        updatedIds.push(merged.id);

        if (rec.horizonsUpdate) {
          previousHorizons.set(merged.id, existingTables.get(merged.id) ?? null);
          const samples = parseHorizonsVectorsOutput(
            rec.horizonsUpdate.rawVectorsText,
            rec.horizonsUpdate.frame ?? 'ECLIPJ2000',
            rec.horizonsUpdate.units ?? 'KM-S',
          );
          ephemerisEngine.horizonsProvider.registerTable({
            bodyId: merged.id,
            naifId: rec.horizonsUpdate.naifId ?? merged.naifId ?? 0,
            centerNaifId: rec.horizonsUpdate.centerNaifId ?? 10,
            frame: rec.horizonsUpdate.frame ?? 'ECLIPJ2000',
            samples,
          });
          horizonsBodiesUpdated.push(merged.id);
        }
      } else {
        // Dynamically register brand-new object into live catalog without redesign
        const newId = rec.id!;
        const newProvenance: DatasetProvenance = {
          provider: pkg.provider,
          datasetId: pkg.datasetId,
          datasetName: pkg.datasetName,
          version: pkg.version,
          revisionNumber: nextRevision,
          ingestedAtIso,
          checksum,
          citation: pkg.citation,
          updatedFields: ['created'],
        };

        const descriptor: CelestialBodyDescriptor = {
          id: newId,
          naifId: rec.naifId,
          name: rec.name!,
          designation: rec.designation ?? newId.toUpperCase(),
          category: rec.category ?? 'asteroid',
          classification: rec.classification ?? 'Near-Earth Object',
          ephemerisSource: rec.ephemerisSource ?? `${pkg.provider}-INGESTED`,
          renderTier: rec.renderTier ?? 'hero',
          renderKind: rec.category === 'moon' || rec.category === 'dwarf_planet' ? 'lunar' : 'rocky_planet',
          parentId: rec.parentId === undefined ? 'sun' : rec.parentId,
          tagline: rec.tagline ?? `Ingested from ${pkg.datasetName} (${pkg.version})`,
          description:
            rec.description ??
            `Dynamically registered object ingested from ${pkg.provider} dataset ${pkg.datasetName}.`,
          accentHex: rec.accentHex ?? '#f97316',
          physical: {
            radiusKm: 0.4,
            massKg: 1.5e11,
            gravityMs2: 0.001,
            meanTempK: 230,
            rotationPeriodHours: 6.5,
            axialTiltDeg: 8,
            albedo: 0.14,
            ...rec.physicalPatch,
          },
          orbit: {
            semiMajorAxisKm: AU_IN_KM,
            eccentricity: 0.15,
            inclinationDeg: 5,
            ascendingNodeDeg: 40,
            argPeriapsisDeg: 90,
            meanAnomalyJ2000Deg: 0,
            orbitalPeriodDays: 365.25,
            ...rec.orbitPatch,
          },
          surface: {
            primaryColor: '#9ca3af',
            secondaryColor: '#d1d5db',
            accentColor: '#fb923c',
            deepColor: '#374151',
            noiseScale: 7.5,
            banding: 0,
            craterDensity: 0.9,
            oceanSpecular: 0,
            cloudCover: 0,
            emissiveStrength: 0.08,
          },
          smallBody: rec.smallBodyPatch
            ? {
                mpcDesignation: rec.smallBodyPatch.mpcDesignation ?? rec.designation ?? newId,
                orbitClass: rec.smallBodyPatch.orbitClass ?? 'NEO',
                absoluteMagnitudeH: rec.smallBodyPatch.absoluteMagnitudeH ?? 21.5,
                ...rec.smallBodyPatch,
              }
            : undefined,
          discovery: {
            discoveredBy: pkg.provider,
            discoveryYear: 2026,
            discoveryMethod: pkg.datasetName,
            ...rec.discoveryPatch,
          },
          references: rec.referencesAppend ?? [
            {
              title: pkg.datasetName,
              source: pkg.provider,
              year: 2026,
              identifier: rec.designation ?? newId,
            },
          ],
          provenance: newProvenance,
        };

        registry.registerBody(descriptor);
        createdIds.push(newId);
      }
    }

    const versionRecord: DatasetVersionRecord = {
      versionId,
      revisionNumber: nextRevision,
      provider: pkg.provider,
      datasetId: pkg.datasetId,
      datasetName: pkg.datasetName,
      version: pkg.version,
      checksum,
      ingestedAtIso,
      citation: pkg.citation,
      createdIds,
      updatedIds,
      horizonsBodiesUpdated,
      rolledBack: false,
      report,
    };

    this.versions.push(versionRecord);
    this.rollbacks.set(versionId, {
      createdIds,
      previousBodies,
      previousHorizons,
    });

    return {
      accepted: true,
      versionRecord,
      report,
    };
  }

  public rollbackVersion(
    versionId: string,
    registry: BodyCatalogRegistry,
    ephemerisEngine: ScientificEphemerisEngine,
  ): boolean {
    const versionRec = this.versions.find((v) => v.versionId === versionId);
    const snapshot = this.rollbacks.get(versionId);
    if (!versionRec || !snapshot || versionRec.rolledBack || versionRec.revisionNumber === 0) {
      return false;
    }

    for (const id of snapshot.createdIds) {
      registry.unregisterBody(id);
    }
    for (const prev of snapshot.previousBodies) {
      registry.registerBody(prev);
    }
    for (const [bodyId, prevTable] of snapshot.previousHorizons.entries()) {
      if (prevTable) {
        ephemerisEngine.horizonsProvider.registerTable(prevTable);
      } else {
        ephemerisEngine.horizonsProvider.removeTable(bodyId);
      }
    }

    versionRec.rolledBack = true;
    return true;
  }
}

/**
 * Curated scientific dataset feeds covering all 6 required authorities
 * (NASA, JPL, SPICE, MPC, IAU, Public Mission) for live verification & ingestion.
 */
export function getBuiltInDatasetFeeds(): BuiltInDatasetPreset[] {
  return [
    {
      id: 'feed-jpl-apophis',
      provider: 'JPL',
      title: 'JPL DE441 / Horizons Update — (99942) Apophis',
      version: '2026.4.0',
      summary:
        'Refines Apophis post-radar astrometry, 2029 close-approach MOID (0.00025 AU), and registers a JPL Horizons VECTORS ephemeris table.',
      pkg: {
        datasetId: 'jpl-apophis-de441',
        datasetName: 'JPL Horizons / SBDB Solution #218 (Apophis)',
        provider: 'JPL',
        version: '2026.4.0',
        citation: 'NASA/JPL Small-Body Database Solution 218 & Horizons DE441',
        records: [
          {
            id: 'apophis',
            naifId: 2099942,
            ephemerisSource: 'JPL-HORIZONS-HERMITE',
            orbitPatch: {
              eccentricity: 0.191195,
              inclinationDeg: 3.3386,
            },
            smallBodyPatch: {
              earthMoidAu: 0.00025,
              absoluteMagnitudeH: 19.09,
            },
            horizonsUpdate: {
              targetId: 'apophis',
              naifId: 2099942,
              frame: 'ECLIPJ2000',
              rawVectorsText: [
                '$$SOE',
                '2460676.500000000, A.D. 2025-Jan-01 00:00:00.0000, -1.2450e8, 7.8210e7, -2.4100e6, -15.42, -24.18, 1.35',
                '2461041.500000000, A.D. 2026-Jan-01 00:00:00.0000, 1.4820e8, -3.1900e7, 4.9200e6, 5.12, 26.84, -0.92',
                '2461406.500000000, A.D. 2027-Jan-01 00:00:00.0000, -8.1200e7, -1.0450e8, -1.1200e6, 22.90, -18.45, 0.78',
                '$$EOE',
              ].join('\n'),
            },
          },
        ],
      },
    },
    {
      id: 'feed-spice-pck',
      provider: 'SPICE',
      title: 'NAIF SPICE PCK Constants Kernel (pck00011.tpc)',
      version: '11.0.2',
      summary:
        'Applies NAIF SPICE triaxial radii (Earth BODY399_RADII, Mars BODY499_RADII, Jupiter BODY599_RADII, Saturn BODY699_RADII).',
      pkg: {
        datasetId: 'naif-spice-pck00011',
        datasetName: 'NAIF SPICE pck00011.tpc Planetary Constants Kernel',
        provider: 'SPICE',
        version: '11.0.2',
        citation: 'Archinal et al., IAU WGCCRE / NASA NAIF SPICE pck00011.tpc',
        records: parseSpiceTextKernel(
          [
            '\\begindata',
            'BODY399_RADII = ( 6378.1366  6378.1366  6356.7519 )',
            'BODY499_RADII = ( 3396.19    3396.19    3376.20   )',
            'BODY599_RADII = ( 71492.0    71492.0    66854.0   )',
            'BODY699_RADII = ( 60268.0    60268.0    54364.0   )',
          ].join('\n'),
        ),
      },
    },
    {
      id: 'feed-mpc-2024yr4',
      provider: 'MPC',
      title: 'MPCORB New NEO Bulletin — 2024 YR4 & Bennu Update',
      version: '2026.11.1',
      summary:
        'Registers newly cataloged Apollo Potentially Hazardous Asteroid 2024 YR4 and updates (101955) Bennu osculating eccentricity.',
      pkg: {
        datasetId: 'mpc-mpcorb-2026-11',
        datasetName: 'Minor Planet Center MPCORB.DAT Delta 2026-11',
        provider: 'MPC',
        version: '2026.11.1',
        citation: 'IAU Minor Planet Center / MPEC 2026-V14',
        records: [
          {
            id: '2024-yr4',
            naifId: 54509621,
            name: '2024 YR4',
            designation: 'MPC 2024 YR4 // APOLLO PHA',
            category: 'asteroid',
            classification: 'Potentially Hazardous Asteroid',
            ephemerisSource: 'MPC-MPCORB-TDB',
            parentId: 'sun',
            tagline: 'Newly tracked Apollo-class Potentially Hazardous Asteroid discovered by ATLAS',
            description:
              'Ingested live from Minor Planet Center delta feed; eccentric Earth-crossing orbit monitored under planetary defense programs.',
            accentHex: '#f97316',
            physicalPatch: {
              radiusKm: 0.03,
              massKg: 2.5e8,
              meanTempK: 245,
              albedo: 0.14,
            },
            orbitPatch: {
              semiMajorAxisKm: 2.517 * AU_IN_KM,
              eccentricity: 0.662,
              inclinationDeg: 3.41,
              ascendingNodeDeg: 271.4,
              argPeriapsisDeg: 134.2,
              meanAnomalyJ2000Deg: 14.5,
              orbitalPeriodDays: 1458.5,
            },
            smallBodyPatch: {
              mpcDesignation: '2024 YR4',
              orbitClass: 'PHA',
              spectralType: 'S',
              absoluteMagnitudeH: 23.9,
              earthMoidAu: 0.0021,
              isPotentiallyHazardous: true,
            },
            discoveryPatch: {
              discoveredBy: 'ATLAS-CHL (Rio Hurtado)',
              discoveryYear: 2024,
              discoverySite: 'El Sauce Observatory, Chile',
              discoveryMethod: 'All-Sky Optical Survey',
            },
          },
          {
            id: 'bennu',
            orbitPatch: {
              eccentricity: 0.203745,
              inclinationDeg: 6.0349,
            },
            smallBodyPatch: {
              earthMoidAu: 0.00321,
            },
          },
        ],
      },
    },
    {
      id: 'feed-iau-nomenclature',
      provider: 'IAU',
      title: 'IAU WGPSN Physical & Nomenclature Bulletin',
      version: '2026.2.0',
      summary:
        'Applies IAU 2015/2026 nominal solar/planetary constants and updates Triton & Pluto official nomenclature citations.',
      pkg: {
        datasetId: 'iau-wgpsn-2026',
        datasetName: 'IAU Working Group for Planetary System Nomenclature Update',
        provider: 'IAU',
        version: '2026.2.0',
        citation: 'IAU Resolution B3 / Gazetteer of Planetary Nomenclature (2026)',
        records: [
          {
            id: 'pluto',
            physicalPatch: { radiusKm: 1188.3, albedo: 0.52 },
            referencesAppend: [
              {
                title: 'IAU WGPSN Pluto System Official Feature Gazetteer',
                source: 'IAU / USGS Astrogeology',
                year: 2026,
                identifier: 'IAU-GAZ-PLUTO',
              },
            ],
          },
          {
            id: 'triton',
            physicalPatch: { radiusKm: 1353.4 },
            referencesAppend: [
              {
                title: 'IAU Gazetteer of Planetary Nomenclature: Neptune I (Triton)',
                source: 'International Astronomical Union',
                year: 2026,
                identifier: 'IAU-GAZ-NEPTUNE-I',
              },
            ],
          },
        ],
      },
    },
    {
      id: 'feed-public-mission',
      provider: 'PUBLIC_MISSION',
      title: 'Public Mission PDS Release — Voyager 1 & Perseverance',
      version: '2026.9.0',
      summary:
        'Appends new Voyager 1 2026 interstellar plasma milestone and Perseverance Jezero Rim science traverse event from NASA PDS.',
      pkg: {
        datasetId: 'pds-public-missions-2026',
        datasetName: 'NASA Planetary Data System / Public Mission Telemetry Feed',
        provider: 'PUBLIC_MISSION',
        version: '2026.9.0',
        citation: 'NASA PDS / JPL Mission Operations Public Release 2026-Q3',
        records: [
          {
            id: 'voyager-1',
            missionEventsAppend: [
              {
                id: 'v1-2026-dsn-restore',
                title: 'Interstellar Plasma Wave Extension (170 AU)',
                epochIso: '2026-06-15T00:00:00Z',
                epochMs: Date.UTC(2026, 5, 15),
                kind: 'science',
                description:
                  'Continuous DSN S-band interstellar plasma telemetry milestone archived via PDS.',
              },
            ],
          },
          {
            id: 'perseverance',
            missionEventsAppend: [
              {
                id: 'perc-rim-traverse',
                title: 'Jezero Crater Rim Bright Angel Traverse',
                epochIso: '2026-04-01T00:00:00Z',
                epochMs: Date.UTC(2026, 3, 1),
                kind: 'science',
                description:
                  'Crater-rim ancient phyllosilicate sampling campaign released in PDS Mars 2020 Bundle.',
              },
            ],
          },
        ],
      },
    },
    {
      id: 'feed-nasa-earth-science',
      provider: 'NASA',
      title: 'NASA NSSDC Planetary Fact Sheet Update',
      version: '2026.3.1',
      summary:
        'Updates Earth, Mars, and Venus geometric albedo & mean temperature reference values from NASA NSSDC.',
      pkg: {
        datasetId: 'nasa-nssdc-fact-2026',
        datasetName: 'NASA NSSDCA Planetary Fact Sheet Telemetry Release',
        provider: 'NASA',
        version: '2026.3.1',
        citation: 'NASA Goddard Space Flight Center NSSDCA (2026)',
        records: [
          {
            id: 'earth',
            physicalPatch: { albedo: 0.367, meanTempK: 288 },
          },
          {
            id: 'venus',
            physicalPatch: { albedo: 0.689, meanTempK: 737 },
          },
          {
            id: 'mars',
            physicalPatch: { albedo: 0.25, meanTempK: 210 },
          },
        ],
      },
    },
  ];
}
