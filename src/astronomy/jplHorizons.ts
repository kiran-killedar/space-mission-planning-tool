import { APP_ENV } from '../config/env';
import { logger } from '../utils/logger';
import { AU_IN_KM } from './constants';
import { eclipJ2000ToThreeYUp, j2000ToEclipJ2000Vec } from './frames';
import { JD_J2000 } from './timeEngine';
import type { NaifBodyId, ReferenceFrame, StateVector } from '../types/astronomy';

export interface HorizonsVectorSample {
  jdTdb: number;
  positionKm: [number, number, number];
  velocityKmS: [number, number, number];
  frame: ReferenceFrame;
}

export interface HorizonsTable {
  bodyId: string;
  naifId: NaifBodyId;
  centerNaifId: NaifBodyId;
  frame: ReferenceFrame;
  samples: HorizonsVectorSample[];
}

export interface HorizonsQueryParams {
  naifId: NaifBodyId;
  centerNaifId?: NaifBodyId;
  startIsoUtc: string;
  stopIsoUtc: string;
  stepSize?: string;
  frame?: ReferenceFrame;
}

/**
 * Constructs a standard NASA JPL Horizons REST API v1.2 `VECTORS` query URL
 * returning SPICE-compatible Cartesian state vectors in km and km/s.
 */
export function buildHorizonsVectorsQueryUrl(params: HorizonsQueryParams): string {
  const center = params.centerNaifId ?? 10; // Default Heliocentric (@10)
  const refPlane = params.frame === 'J2000' ? 'FRAME' : 'ECLIPTIC';
  const query = new URLSearchParams({
    format: 'json',
    COMMAND: `'${params.naifId}'`,
    EPHEM_TYPE: 'VECTORS',
    CENTER: `'500@${center}'`,
    START_TIME: `'${params.startIsoUtc}'`,
    STOP_TIME: `'${params.stopIsoUtc}'`,
    STEP_SIZE: `'${params.stepSize ?? '1 d'}'`,
    REF_SYSTEM: 'ICRF',
    REF_PLANE: refPlane,
    OUT_UNITS: 'KM-S',
    VEC_TABLE: '2',
    CSV_FORMAT: 'YES',
  });
  return `${APP_ENV.horizonsApiBase}?${query.toString()}`;
}

/**
 * Parses official NASA JPL Horizons `VECTORS` ASCII output (`$$SOE` ... `$$EOE`),
 * supporting both CSV_FORMAT=YES rows and multi-line Horizons vector blocks.
 */
export function parseHorizonsVectorsOutput(
  rawText: string,
  frame: ReferenceFrame = 'ECLIPJ2000',
  units: 'KM-S' | 'AU-D' = 'KM-S',
): HorizonsVectorSample[] {
  const soeIdx = rawText.indexOf('$$SOE');
  const eoeIdx = rawText.indexOf('$$EOE');
  if (soeIdx === -1 || eoeIdx === -1 || eoeIdx <= soeIdx) {
    throw new Error('Invalid JPL Horizons VECTORS output: missing $$SOE/$$EOE markers.');
  }

  const block = rawText.slice(soeIdx + 5, eoeIdx).trim();
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const posScale = units === 'AU-D' ? AU_IN_KM : 1;
  const velScale = units === 'AU-D' ? AU_IN_KM / 86_400 : 1;

  const samples: HorizonsVectorSample[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // CSV format: JDTDB, Calendar Date (TDB), X, Y, Z, VX, VY, VZ
    if (line.includes(',')) {
      const cols = line.split(',').map((c) => c.trim());
      const jdTdb = Number(cols[0]);
      // Locate numeric columns (either col 2..7 when date string is col 1, or col 1..6)
      const numericStart = Number.isFinite(Number(cols[1])) ? 1 : 2;
      if (Number.isFinite(jdTdb) && cols.length >= numericStart + 6) {
        const x = Number(cols[numericStart]) * posScale;
        const y = Number(cols[numericStart + 1]) * posScale;
        const z = Number(cols[numericStart + 2]) * posScale;
        const vx = Number(cols[numericStart + 3]) * velScale;
        const vy = Number(cols[numericStart + 4]) * velScale;
        const vz = Number(cols[numericStart + 5]) * velScale;
        if ([x, y, z, vx, vy, vz].every(Number.isFinite)) {
          samples.push({
            jdTdb,
            positionKm: [x, y, z],
            velocityKmS: [vx, vy, vz],
            frame,
          });
          continue;
        }
      }
    }

    // Standard multi-line Horizons VEC_TABLE=2 format:
    // 2451545.000000000 = A.D. 2000-Jan-01 12:00:00.0000 TDB
    //  X = 1.23E+08 Y = ... Z = ...
    //  VX= 1.23E+01 VY= ... VZ= ...
    const jdMatch = line.match(/^(\d+(?:\.\d+)?)\s*=\s*A\.D\./i);
    if (jdMatch && i + 2 < lines.length) {
      const jdTdb = Number(jdMatch[1]);
      const posLine = lines[i + 1];
      const velLine = lines[i + 2];
      const pm = posLine.match(/X\s*=\s*([^\s]+)\s+Y\s*=\s*([^\s]+)\s+Z\s*=\s*([^\s]+)/i);
      const vm = velLine.match(/VX\s*=\s*([^\s]+)\s+VY\s*=\s*([^\s]+)\s+VZ\s*=\s*([^\s]+)/i);
      if (pm && vm) {
        samples.push({
          jdTdb,
          positionKm: [Number(pm[1]) * posScale, Number(pm[2]) * posScale, Number(pm[3]) * posScale],
          velocityKmS: [Number(vm[1]) * velScale, Number(vm[2]) * velScale, Number(vm[3]) * velScale],
          frame,
        });
        i += 2;
      }
    }
  }

  samples.sort((a, b) => a.jdTdb - b.jdTdb);
  return samples;
}

/**
 * Evaluates a state vector at an arbitrary `jdTdb` within a HorizonsTable using
 * SPICE Type-13 style Cubic Hermite Interpolation over adjacent (r, v) samples.
 */
export function interpolateHorizonsTable(
  table: HorizonsTable,
  daysSinceJ2000Tdb: number,
): StateVector | null {
  const { samples } = table;
  if (samples.length === 0) return null;

  const targetJd = JD_J2000 + daysSinceJ2000Tdb;
  if (targetJd < samples[0].jdTdb || targetJd > samples[samples.length - 1].jdTdb) {
    return null;
  }

  if (samples.length === 1) {
    return {
      positionKm: [...samples[0].positionKm],
      velocityKmS: [...samples[0].velocityKmS],
      frame: table.frame,
    };
  }

  // Binary search for bracketing interval [lo, lo + 1]
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].jdTdb <= targetJd) lo = mid;
    else hi = mid;
  }

  const s0 = samples[lo];
  const s1 = samples[lo + 1];
  const hDays = s1.jdTdb - s0.jdTdb;
  if (hDays <= 1e-12) {
    return {
      positionKm: [...s0.positionKm],
      velocityKmS: [...s0.velocityKmS],
      frame: table.frame,
    };
  }

  const hSec = hDays * 86_400;
  const u = (targetJd - s0.jdTdb) / hDays;
  const u2 = u * u;
  const u3 = u2 * u;

  // Cubic Hermite basis functions
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;

  // Derivatives wrt u
  const dh00 = (6 * u2 - 6 * u) / hSec;
  const dh10 = 3 * u2 - 4 * u + 1;
  const dh01 = (-6 * u2 + 6 * u) / hSec;
  const dh11 = 3 * u2 - 2 * u;

  const pos: [number, number, number] = [0, 0, 0];
  const vel: [number, number, number] = [0, 0, 0];

  for (let axis = 0; axis < 3; axis++) {
    const p0 = s0.positionKm[axis];
    const p1 = s1.positionKm[axis];
    const v0 = s0.velocityKmS[axis];
    const v1 = s1.velocityKmS[axis];

    pos[axis] = h00 * p0 + h10 * hSec * v0 + h01 * p1 + h11 * hSec * v1;
    vel[axis] = dh00 * p0 + dh10 * v0 + dh01 * p1 + dh11 * v1;
  }

  return {
    positionKm: pos,
    velocityKmS: vel,
    frame: table.frame,
  };
}

/**
 * Converts a Horizons StateVector (J2000 or ECLIPJ2000) into Three.js Y-up ECLIPJ2000 vectors.
 */
export function horizonsStateToThreeYUpEcliptic(state: StateVector): {
  positionKm: [number, number, number];
  velocityKmS: [number, number, number];
} {
  const posEcl =
    state.frame === 'J2000' ? j2000ToEclipJ2000Vec(state.positionKm) : state.positionKm;
  const velEcl =
    state.frame === 'J2000' ? j2000ToEclipJ2000Vec(state.velocityKmS) : state.velocityKmS;

  return {
    positionKm: eclipJ2000ToThreeYUp(posEcl),
    velocityKmS: eclipJ2000ToThreeYUp(velEcl),
  };
}

/**
 * Fetches live state vectors from NASA JPL Horizons REST API with timeout & error logging.
 */
export async function fetchHorizonsVectors(
  params: HorizonsQueryParams,
  bodyId: string,
  timeoutMs = APP_ENV.horizonsTimeoutMs,
): Promise<HorizonsTable> {
  const url = buildHorizonsVectorsQueryUrl(params);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`JPL Horizons HTTP ${response.status}: ${response.statusText}`);
    }
    const json = (await response.json()) as { result?: string; error?: string };
    if (json.error || !json.result) {
      throw new Error(json.error ?? 'Empty response from JPL Horizons API.');
    }
    const frame = params.frame ?? 'ECLIPJ2000';
    const samples = parseHorizonsVectorsOutput(json.result, frame, 'KM-S');
    logger.info('horizons', `Fetched ${samples.length} vectors for ${bodyId}`);
    return {
      bodyId,
      naifId: params.naifId,
      centerNaifId: params.centerNaifId ?? 10,
      frame,
      samples,
    };
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'AbortError'
        ? `JPL Horizons request timed out after ${timeoutMs}ms`
        : err instanceof Error
          ? err.message
          : String(err);
    logger.warn('horizons', reason, { bodyId, naifId: params.naifId });
    throw new Error(reason);
  } finally {
    clearTimeout(timer);
  }
}
