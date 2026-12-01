import { AU_IN_KM, DEG_TO_RAD, J2000_UTC_MS, RAD_TO_DEG, TWO_PI } from './constants';
import type { ScientificEphemerisEngine } from './ephemerisEngine';
import {
  IAU_PLANET_POLES_J2000,
  J2000_OBLIQUITY_DEG,
  SPEED_OF_LIGHT_KM_S,
  cartesianToSpherical,
  computeIauPrimeMeridianDeg,
  eclipJ2000ToJ2000Vec,
  eclipJ2000ToThreeYUp,
  formatDeclinationDms,
  formatRightAscensionHms,
  parentEquatorToEclipJ2000Vec,
  threeYUpToEclipJ2000,
  transformStateFrame,
} from './frames';
import {
  evaluateOrbitAtEccentricAnomaly,
  propagateKeplerianAtTdb,
  resolveSecularElements,
  solveEccentricAnomaly,
} from './kepler';
import { computePlanetaryIlluminationState } from './planetaryRotation';
import { SimulationClock } from './SimulationClock';
import {
  JD_J2000,
  JD_UNIX_EPOCH,
  MJD_OFFSET,
  computeAstronomicalTimeSnapshot,
  computeDeltaTSeconds,
  daysInUtcMonth,
  epochMsToJdUtc,
  epochMsToUtcParts,
  jdUtcToEpochMs,
  utcPartsToEpochMs,
} from './timeEngine';
import type { CelestialBodyDescriptor } from '../types/astronomy';

export type ValidationStatus = 'pass' | 'warn' | 'fail';

export type ValidationDomain =
  | 'reference_dataset'
  | 'orbital_mechanics'
  | 'coordinate_frames'
  | 'time_systems';

export interface ReferenceComparisonEntry {
  id: string;
  bodyId: string;
  bodyName: string;
  referenceSource: string;
  epochIso: string;
  metricLabel: string;
  computedSummary: string;
  referenceSummary: string;
  positionResidualKm?: number;
  angularErrorDeg: number;
  rangeErrorPct: number;
  toleranceDescription: string;
  status: ValidationStatus;
}

export interface OrbitalErrorDiagnostic {
  id: string;
  bodyId: string;
  bodyName: string;
  category: string;
  checkType:
    | 'kepler_solver'
    | 'vis_viva_conservation'
    | 'period_closure'
    | 'orbital_bounds'
    | 'hierarchy_integrity';
  residualValue: number;
  unit: string;
  tolerance: number;
  status: ValidationStatus;
  message: string;
}

export interface FrameValidationCheck {
  id: string;
  title: string;
  transformName: string;
  residualValue: number;
  unit: string;
  tolerance: number;
  status: ValidationStatus;
  details: string;
}

export interface TimeValidationCheck {
  id: string;
  title: string;
  epochLabel: string;
  computedValue: string;
  expectedValue: string;
  residualSeconds: number;
  toleranceSeconds: number;
  status: ValidationStatus;
  details: string;
}

export interface ValidationDomainSummary {
  domain: ValidationDomain;
  label: string;
  totalChecks: number;
  passedChecks: number;
  warningChecks: number;
  failedChecks: number;
  passRatePct: number;
}

export interface ScientificValidationReport {
  generatedAtIso: string;
  catalogSize: number;
  overallStatus: ValidationStatus;
  overallPassRatePct: number;
  totalChecks: number;
  passedChecks: number;
  warningChecks: number;
  failedChecks: number;
  maxEphemerisAngularErrorDeg: number;
  maxRangeErrorPct: number;
  maxFrameResidual: number;
  maxTimeResidualSec: number;
  detectedOrbitalErrorsCount: number;
  domainSummaries: ValidationDomainSummary[];
  referenceComparisons: ReferenceComparisonEntry[];
  orbitalDiagnostics: OrbitalErrorDiagnostic[];
  coordinateChecks: FrameValidationCheck[];
  timeChecks: TimeValidationCheck[];
}

interface SphericalEclipticRef {
  bodyId: string;
  bodyName: string;
  epochIso: string;
  epochMs: number;
  referenceSource: string;
  rangeAu: number;
  lonDeg: number;
  latDeg: number;
  maxAngularErrorDeg: number;
  maxRangeErrorPct: number;
}

/**
 * Published NASA JPL DE440 / Astronomical Almanac heliocentric ECLIPJ2000 coordinates
 * at standard epoch J2000.0 (2000-01-01T12:00:00Z).
 */
const JPL_DE440_J2000_REFERENCES: readonly SphericalEclipticRef[] = [
  {
    bodyId: 'mercury',
    bodyName: 'Mercury',
    epochIso: '2000-01-01T12:00:00Z',
    epochMs: J2000_UTC_MS,
    referenceSource: 'JPL DE440 (J2000.0 ECLIPJ2000)',
    rangeAu: 0.46648,
    lonDeg: 253.79,
    latDeg: -3.02,
    maxAngularErrorDeg: 0.15,
    maxRangeErrorPct: 0.25,
  },
  {
    bodyId: 'venus',
    bodyName: 'Venus',
    epochIso: '2000-01-01T12:00:00Z',
    epochMs: J2000_UTC_MS,
    referenceSource: 'JPL DE440 (J2000.0 ECLIPJ2000)',
    rangeAu: 0.72021,
    lonDeg: 182.61,
    latDeg: 3.27,
    maxAngularErrorDeg: 0.15,
    maxRangeErrorPct: 0.25,
  },
  {
    bodyId: 'earth',
    bodyName: 'Earth',
    epochIso: '2000-01-01T12:00:00Z',
    epochMs: J2000_UTC_MS,
    referenceSource: 'JPL DE440 (J2000.0 ECLIPJ2000)',
    rangeAu: 0.98333,
    lonDeg: 100.38,
    latDeg: 0.0,
    maxAngularErrorDeg: 0.15,
    maxRangeErrorPct: 0.25,
  },
  {
    bodyId: 'mars',
    bodyName: 'Mars',
    epochIso: '2000-01-01T12:00:00Z',
    epochMs: J2000_UTC_MS,
    referenceSource: 'JPL DE440 (J2000.0 ECLIPJ2000)',
    rangeAu: 1.39116,
    lonDeg: 359.42,
    latDeg: -1.42,
    maxAngularErrorDeg: 0.15,
    maxRangeErrorPct: 0.25,
  },
  {
    bodyId: 'jupiter',
    bodyName: 'Jupiter',
    epochIso: '2000-01-01T12:00:00Z',
    epochMs: J2000_UTC_MS,
    referenceSource: 'JPL DE440 (J2000.0 ECLIPJ2000)',
    rangeAu: 4.96694,
    lonDeg: 36.43,
    latDeg: -1.17,
    maxAngularErrorDeg: 0.15,
    maxRangeErrorPct: 0.25,
  },
  {
    bodyId: 'saturn',
    bodyName: 'Saturn',
    epochIso: '2000-01-01T12:00:00Z',
    epochMs: J2000_UTC_MS,
    referenceSource: 'JPL DE440 (J2000.0 ECLIPJ2000)',
    rangeAu: 9.16814,
    lonDeg: 45.4,
    latDeg: -2.32,
    maxAngularErrorDeg: 0.2,
    maxRangeErrorPct: 0.3,
  },
  {
    bodyId: 'uranus',
    bodyName: 'Uranus',
    epochIso: '2000-01-01T12:00:00Z',
    epochMs: J2000_UTC_MS,
    referenceSource: 'JPL DE440 (J2000.0 ECLIPJ2000)',
    rangeAu: 19.9277,
    lonDeg: 316.51,
    latDeg: -0.7,
    maxAngularErrorDeg: 0.25,
    maxRangeErrorPct: 0.35,
  },
  {
    bodyId: 'neptune',
    bodyName: 'Neptune',
    epochIso: '2000-01-01T12:00:00Z',
    epochMs: J2000_UTC_MS,
    referenceSource: 'JPL DE440 (J2000.0 ECLIPJ2000)',
    rangeAu: 30.1097,
    lonDeg: 303.9,
    latDeg: 0.21,
    maxAngularErrorDeg: 0.25,
    maxRangeErrorPct: 0.35,
  },
  {
    bodyId: 'pluto',
    bodyName: 'Pluto',
    epochIso: '2000-01-01T12:00:00Z',
    epochMs: J2000_UTC_MS,
    referenceSource: 'JPL DE440 (J2000.0 ECLIPJ2000)',
    rangeAu: 30.2286,
    lonDeg: 250.74,
    latDeg: 10.97,
    maxAngularErrorDeg: 0.35,
    maxRangeErrorPct: 0.5,
  },
];

function sphericalToCartesianKm(rangeAu: number, lonDeg: number, latDeg: number): [number, number, number] {
  const rKm = rangeAu * AU_IN_KM;
  const lon = lonDeg * DEG_TO_RAD;
  const lat = latDeg * DEG_TO_RAD;
  return [
    rKm * Math.cos(lat) * Math.cos(lon),
    rKm * Math.cos(lat) * Math.sin(lon),
    rKm * Math.sin(lat),
  ];
}

function angularSeparationVecDeg(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  const ma = Math.hypot(a[0], a[1], a[2]);
  const mb = Math.hypot(b[0], b[1], b[2]);
  if (ma < 1e-12 || mb < 1e-12) return 0;
  const dot = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (ma * mb);
  return Math.acos(Math.min(Math.max(dot, -1), 1)) * RAD_TO_DEG;
}

function angularDiffDeg(a: number, b: number): number {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

/**
 * Compares engine-calculated planetary, lunar, and historical phenomenon states
 * against published JPL DE440, USNO, and NAIF SPICE reference datasets.
 */
export function validateReferenceDatasets(
  bodies: readonly CelestialBodyDescriptor[],
  engine: ScientificEphemerisEngine,
): ReferenceComparisonEntry[] {
  const entries: ReferenceComparisonEntry[] = [];
  const byId = new Map(bodies.map((b) => [b.id, b]));

  // 1. JPL DE440 J2000.0 9-Planet & Dwarf-Planet Position Benchmarks
  const j2000State = engine.computeSystemState(bodies, J2000_UTC_MS, {
    origin: 'heliocentric',
    frame: 'ECLIPJ2000',
  });

  for (const ref of JPL_DE440_J2000_REFERENCES) {
    const comp = j2000State.get(ref.bodyId);
    if (!comp) continue;

    const refPosKm = sphericalToCartesianKm(ref.rangeAu, ref.lonDeg, ref.latDeg);
    const compPosKm = threeYUpToEclipJ2000(comp.heliocentricPositionKm);
    const posResKm = Math.hypot(
      compPosKm[0] - refPosKm[0],
      compPosKm[1] - refPosKm[1],
      compPosKm[2] - refPosKm[2],
    );
    const angErr = angularSeparationVecDeg(compPosKm, refPosKm);
    const compAu = comp.heliocentricDistanceKm / AU_IN_KM;
    const rangeErrPct = (Math.abs(compAu - ref.rangeAu) / ref.rangeAu) * 100;

    const pass = angErr <= ref.maxAngularErrorDeg && rangeErrPct <= ref.maxRangeErrorPct;
    entries.push({
      id: `ref-de440-${ref.bodyId}`,
      bodyId: ref.bodyId,
      bodyName: ref.bodyName,
      referenceSource: ref.referenceSource,
      epochIso: ref.epochIso,
      metricLabel: 'Heliocentric ECLIPJ2000 Vector',
      computedSummary: `${compAu.toFixed(5)} AU · λ=${comp.eclipticCoords.longitudeDeg.toFixed(2)}° · β=${comp.eclipticCoords.latitudeDeg.toFixed(2)}°`,
      referenceSummary: `${ref.rangeAu.toFixed(5)} AU · λ=${ref.lonDeg.toFixed(2)}° · β=${ref.latDeg.toFixed(2)}°`,
      positionResidualKm: posResKm,
      angularErrorDeg: angErr,
      rangeErrorPct: rangeErrPct,
      toleranceDescription: `Δθ ≤ ${ref.maxAngularErrorDeg}°, Δr ≤ ${ref.maxRangeErrorPct}%`,
      status: pass ? 'pass' : 'fail',
    });
  }

  // 2. Earth 2024 Perihelion (USNO / JPL Horizons: 0.9833 AU, 30.29 km/s)
  if (byId.has('earth')) {
    const peri = engine.computeSystemState(bodies, Date.UTC(2024, 0, 3, 0, 39, 0));
    const earth = peri.get('earth')!;
    const rAu = earth.heliocentricDistanceKm / AU_IN_KM;
    const rangeErrPct = (Math.abs(rAu - 0.9833) / 0.9833) * 100;
    const speedErrPct = (Math.abs(earth.orbitalSpeedKmS - 30.29) / 30.29) * 100;
    const pass = rangeErrPct < 0.1 && speedErrPct < 0.35;
    entries.push({
      id: 'ref-earth-perihelion-2024',
      bodyId: 'earth',
      bodyName: 'Earth (Perihelion)',
      referenceSource: 'USNO / Astronomical Almanac 2024',
      epochIso: '2024-01-03T00:39:00Z',
      metricLabel: 'Perihelion Distance & Speed',
      computedSummary: `${rAu.toFixed(5)} AU · ${earth.orbitalSpeedKmS.toFixed(3)} km/s`,
      referenceSummary: '0.98330 AU · 30.290 km/s',
      positionResidualKm: Math.abs(rAu - 0.9833) * AU_IN_KM,
      angularErrorDeg: 0,
      rangeErrorPct: rangeErrPct,
      toleranceDescription: 'Δr ≤ 0.10%, Δv ≤ 0.35%',
      status: pass ? 'pass' : 'fail',
    });

    // Earth 2024 Aphelion
    const aph = engine.computeSystemState(bodies, Date.UTC(2024, 6, 5, 5, 6, 0));
    const earthA = aph.get('earth')!;
    const aAu = earthA.heliocentricDistanceKm / AU_IN_KM;
    const aRangeErrPct = (Math.abs(aAu - 1.0167) / 1.0167) * 100;
    const aSpeedErrPct = (Math.abs(earthA.orbitalSpeedKmS - 29.29) / 29.29) * 100;
    entries.push({
      id: 'ref-earth-aphelion-2024',
      bodyId: 'earth',
      bodyName: 'Earth (Aphelion)',
      referenceSource: 'USNO / Astronomical Almanac 2024',
      epochIso: '2024-07-05T05:06:00Z',
      metricLabel: 'Aphelion Distance & Speed',
      computedSummary: `${aAu.toFixed(5)} AU · ${earthA.orbitalSpeedKmS.toFixed(3)} km/s`,
      referenceSummary: '1.01670 AU · 29.290 km/s',
      positionResidualKm: Math.abs(aAu - 1.0167) * AU_IN_KM,
      angularErrorDeg: 0,
      rangeErrorPct: aRangeErrPct,
      toleranceDescription: 'Δr ≤ 0.10%, Δv ≤ 0.35%',
      status: aRangeErrPct < 0.1 && aSpeedErrPct < 0.35 ? 'pass' : 'fail',
    });
  }

  // 3. 2016-11-14 Supermoon Perigee (~356,509 km)
  if (byId.has('moon')) {
    const supermoon = engine.computeSystemState(bodies, Date.UTC(2016, 10, 14, 11, 21, 0));
    const moonDist = supermoon.get('moon')!.parentDistanceKm;
    const refKm = 356_509;
    const resKm = Math.abs(moonDist - refKm);
    const errPct = (resKm / refKm) * 100;
    entries.push({
      id: 'ref-supermoon-2016',
      bodyId: 'moon',
      bodyName: 'Moon (2016 Supermoon)',
      referenceSource: 'NASA GSFC / ELP-2000 Lunar Almanac',
      epochIso: '2016-11-14T11:21:00Z',
      metricLabel: 'Geocentric Lunar Perigee Range',
      computedSummary: `${Math.round(moonDist).toLocaleString('en-US')} km`,
      referenceSummary: `${refKm.toLocaleString('en-US')} km`,
      positionResidualKm: resKm,
      angularErrorDeg: 0,
      rangeErrorPct: errPct,
      toleranceDescription: 'Δr ≤ 400 km (0.12%)',
      status: resKm <= 400 ? 'pass' : 'fail',
    });
  }

  // 4. 2024-04-08 Total Solar Eclipse Lunar-Solar Syzygy Alignment
  if (byId.has('earth') && byId.has('moon')) {
    const eclipse = engine.computeSystemState(bodies, Date.UTC(2024, 3, 8, 18, 17, 0));
    const eState = eclipse.get('earth')!;
    const mState = eclipse.get('moon')!;
    const sunGeoLon = (eState.eclipticCoords.longitudeDeg + 180) % 360;
    const mx = mState.heliocentricPositionKm[0] - eState.heliocentricPositionKm[0];
    const my = -mState.heliocentricPositionKm[2] + eState.heliocentricPositionKm[2];
    let moonGeoLon = Math.atan2(my, mx) * RAD_TO_DEG;
    if (moonGeoLon < 0) moonGeoLon += 360;
    const sepDeg = angularDiffDeg(moonGeoLon, sunGeoLon);

    entries.push({
      id: 'ref-eclipse-2024',
      bodyId: 'moon',
      bodyName: 'Moon–Sun Eclipse Syzygy',
      referenceSource: 'NASA Five Millennium Canon of Eclipses',
      epochIso: '2024-04-08T18:17:00Z',
      metricLabel: 'Geocentric Solar-Lunar Elongation',
      computedSummary: `Δλ = ${sepDeg.toFixed(3)}°`,
      referenceSummary: 'Δλ ≈ 0.000° (Central Eclipse)',
      angularErrorDeg: sepDeg,
      rangeErrorPct: 0,
      toleranceDescription: 'Δλ ≤ 0.50°',
      status: sepDeg <= 0.5 ? 'pass' : 'fail',
    });
  }

  // 5. 2020-12-21 Jupiter-Saturn Great Conjunction (~0.10 deg historical separation)
  if (byId.has('earth') && byId.has('jupiter') && byId.has('saturn')) {
    const conj = engine.computeSystemState(bodies, Date.UTC(2020, 11, 21, 18, 20, 0));
    const e = conj.get('earth')!;
    const j = conj.get('jupiter')!;
    const s = conj.get('saturn')!;
    const jLon =
      Math.atan2(
        -(j.heliocentricPositionKm[2] - e.heliocentricPositionKm[2]),
        j.heliocentricPositionKm[0] - e.heliocentricPositionKm[0],
      ) * RAD_TO_DEG;
    const sLon =
      Math.atan2(
        -(s.heliocentricPositionKm[2] - e.heliocentricPositionKm[2]),
        s.heliocentricPositionKm[0] - e.heliocentricPositionKm[0],
      ) * RAD_TO_DEG;
    const sepDeg = angularDiffDeg(jLon, sLon);

    entries.push({
      id: 'ref-great-conjunction-2020',
      bodyId: 'jupiter',
      bodyName: 'Jupiter–Saturn Conjunction',
      referenceSource: 'JPL Horizons Geocentric Appulse 2020',
      epochIso: '2020-12-21T18:20:00Z',
      metricLabel: 'Geocentric Conjunction Separation',
      computedSummary: `Δλ = ${sepDeg.toFixed(3)}°`,
      referenceSummary: 'Δλ ≈ 0.102°',
      angularErrorDeg: sepDeg,
      rangeErrorPct: 0,
      toleranceDescription: 'Δλ ≤ 0.35°',
      status: sepDeg <= 0.35 ? 'pass' : 'fail',
    });
  }

  // 6. Voyager 1 Interstellar Cruise Trajectory Benchmark (2026-12-01)
  if (byId.has('voyager-1')) {
    const vEpoch = Date.UTC(2026, 11, 1, 0, 0, 0);
    const vState = engine.computeSystemState(bodies, vEpoch).get('voyager-1');
    if (vState) {
      const distAu = vState.heliocentricDistanceKm / AU_IN_KM;
      const refAu = 166.9;
      const errPct = (Math.abs(distAu - refAu) / refAu) * 100;
      entries.push({
        id: 'ref-voyager1-2026',
        bodyId: 'voyager-1',
        bodyName: 'Voyager 1 (Interstellar)',
        referenceSource: 'NASA JPL NAIF SPICE (-31)',
        epochIso: '2026-12-01T00:00:00Z',
        metricLabel: 'Heliocentric Cruise Range & Speed',
        computedSummary: `${distAu.toFixed(2)} AU · ${vState.orbitalSpeedKmS.toFixed(2)} km/s`,
        referenceSummary: `${refAu.toFixed(1)} AU · 16.9 km/s`,
        positionResidualKm: Math.abs(distAu - refAu) * AU_IN_KM,
        angularErrorDeg: 0,
        rangeErrorPct: errPct,
        toleranceDescription: 'Δr ≤ 3.0% (Waypoint Spline)',
        status: errPct <= 3.0 ? 'pass' : 'fail',
      });
    }
  }

  return entries;
}

/**
 * Scans the Solar System catalog and ephemeris engine to detect orbital calculation
 * errors: Kepler solver non-convergence, vis-viva energy drift, period non-closure,
 * corrupted element bounds, and circular parent references.
 */
export function detectOrbitalCalculationErrors(
  bodies: readonly CelestialBodyDescriptor[],
  engine: ScientificEphemerisEngine,
  daysSinceJ2000Tdb = 0,
  options?: { deferredParentIds?: ReadonlySet<string> },
): OrbitalErrorDiagnostic[] {
  const diagnostics: OrbitalErrorDiagnostic[] = [];
  const byId = new Map(bodies.map((b) => [b.id, b]));
  const deferredParents = options?.deferredParentIds;

  // 1. Check Parent Hierarchy Integrity
  for (const body of bodies) {
    if (body.parentId !== null && !byId.has(body.parentId)) {
      if (deferredParents?.has(body.parentId)) {
        continue;
      }
      diagnostics.push({
        id: `orb-parent-${body.id}`,
        bodyId: body.id,
        bodyName: body.name,
        category: body.category,
        checkType: 'hierarchy_integrity',
        residualValue: 1,
        unit: 'missing parent',
        tolerance: 0,
        status: 'fail',
        message: `Parent body "${body.parentId}" is missing from catalog.`,
      });
    }
  }

  // Detect any parent-child cycle
  for (const body of bodies) {
    const visited = new Set<string>([body.id]);
    let cur = body.parentId;
    let cycle = false;
    while (cur && byId.has(cur)) {
      if (visited.has(cur)) {
        cycle = true;
        break;
      }
      visited.add(cur);
      cur = byId.get(cur)!.parentId;
    }
    if (cycle) {
      diagnostics.push({
        id: `orb-cycle-${body.id}`,
        bodyId: body.id,
        bodyName: body.name,
        category: body.category,
        checkType: 'hierarchy_integrity',
        residualValue: 1,
        unit: 'cycle',
        tolerance: 0,
        status: 'fail',
        message: `Circular parent hierarchy detected involving "${body.id}".`,
      });
    }
  }

  // 2. Validate Orbital Elements Bounds, Kepler Solver, Vis-Viva & Period Closure
  // Sample all bodies that carry Keplerian elements (avoid dropping newly added/corrupted tail entries)
  const testBodies = bodies.filter((b) => b.orbit !== null && b.renderTier !== 'instanced');

  for (const body of testBodies) {
    const orbit = body.orbit!;
    const isWaypointCruise = Boolean(body.mission?.waypoints && body.mission.waypoints.length >= 2);

    // Physical element bounds sanity check
    const badElements =
      !Number.isFinite(orbit.semiMajorAxisKm) ||
      orbit.semiMajorAxisKm <= 0 ||
      !Number.isFinite(orbit.eccentricity) ||
      orbit.eccentricity < 0 ||
      (!isWaypointCruise && orbit.eccentricity >= 1.0) ||
      !Number.isFinite(orbit.orbitalPeriodDays) ||
      orbit.orbitalPeriodDays <= 0;

    if (badElements) {
      diagnostics.push({
        id: `orb-bounds-${body.id}`,
        bodyId: body.id,
        bodyName: body.name,
        category: body.category,
        checkType: 'orbital_bounds',
        residualValue: Math.abs(orbit.eccentricity),
        unit: 'element',
        tolerance: 1.0,
        status: 'fail',
        message: `Invalid Keplerian parameters: a=${orbit.semiMajorAxisKm} km, e=${orbit.eccentricity}, P=${orbit.orbitalPeriodDays} d.`,
      });
      continue;
    }

    if (isWaypointCruise) continue;

    // Kepler solver convergence residual: |M - (E - e*sin(E))| across epoch & periapsis
    const effective = resolveSecularElements(orbit, daysSinceJ2000Tdb);
    const meanMotion = TWO_PI / Math.max(effective.orbitalPeriodDays, 0.0001);
    const rawM = effective.meanAnomalyJ2000Deg * DEG_TO_RAD + meanMotion * daysSinceJ2000Tdb;
    const Mnorm = ((rawM % TWO_PI) + TWO_PI) % TWO_PI;
    const E = solveEccentricAnomaly(rawM, effective.eccentricity);
    const reconstructedM = (((E - effective.eccentricity * Math.sin(E)) % TWO_PI) + TWO_PI) % TWO_PI;
    let keplerResidual = Math.abs(reconstructedM - Mnorm);
    if (keplerResidual > Math.PI) keplerResidual = TWO_PI - keplerResidual;

    diagnostics.push({
      id: `orb-kepler-${body.id}`,
      bodyId: body.id,
      bodyName: body.name,
      category: body.category,
      checkType: 'kepler_solver',
      residualValue: keplerResidual,
      unit: 'rad',
      tolerance: 1e-8,
      status: keplerResidual <= 1e-8 ? 'pass' : 'fail',
      message:
        keplerResidual <= 1e-8
          ? `Kepler equation solved cleanly (residual ${keplerResidual.toExponential(2)} rad).`
          : `Kepler solver exceeded tolerance: ${keplerResidual.toExponential(2)} rad.`,
    });

    // Vis-Viva energy conservation check (for pure Keplerian orbits):
    // v^2 - mu*(2/r - 1/a) == 0
    if (body.id !== 'earth' && body.id !== 'moon') {
      const sample = evaluateOrbitAtEccentricAnomaly(effective, E);
      const periodSec = effective.orbitalPeriodDays * 86_400;
      const n = TWO_PI / periodSec;
      const mu = n * n * Math.pow(effective.semiMajorAxisKm, 3);
      const expectedV = Math.sqrt(
        Math.max(0, mu * (2 / Math.max(sample.distanceKm, 1) - 1 / effective.semiMajorAxisKm)),
      );
      const stateSample = engine.evaluateLocal(body, daysSinceJ2000Tdb);
      const relSpeedErr =
        expectedV > 1e-6 ? Math.abs(stateSample.speedKmS - expectedV) / expectedV : 0;

      // Standish planets include secular perturbation velocities so slightly looser 2% bound
      const isStandish = stateSample.source.startsWith('JPL-STANDISH');
      const tol = isStandish ? 0.025 : 0.002;
      diagnostics.push({
        id: `orb-visviva-${body.id}`,
        bodyId: body.id,
        bodyName: body.name,
        category: body.category,
        checkType: 'vis_viva_conservation',
        residualValue: relSpeedErr * 100,
        unit: '%',
        tolerance: tol * 100,
        status: relSpeedErr <= tol ? 'pass' : 'fail',
        message: `Vis-viva speed residual ${(relSpeedErr * 100).toFixed(4)}% (v=${stateSample.speedKmS.toFixed(3)} vs ${expectedV.toFixed(3)} km/s).`,
      });
    }

    // Period Closure check on pure Keplerian non-perturbed bodies (no secular rates)
    if (!orbit.ratesPerCentury && body.parentId === 'sun' && orbit.orbitalPeriodDays < 200_000) {
      const s0 = propagateKeplerianAtTdb(orbit, 0);
      const s1 = propagateKeplerianAtTdb(orbit, orbit.orbitalPeriodDays);
      const closureKm = Math.hypot(
        s1.positionKm[0] - s0.positionKm[0],
        s1.positionKm[1] - s0.positionKm[1],
        s1.positionKm[2] - s0.positionKm[2],
      );
      const relClosure = closureKm / orbit.semiMajorAxisKm;
      diagnostics.push({
        id: `orb-closure-${body.id}`,
        bodyId: body.id,
        bodyName: body.name,
        category: body.category,
        checkType: 'period_closure',
        residualValue: closureKm,
        unit: 'km',
        tolerance: 1e-3 * orbit.semiMajorAxisKm,
        status: relClosure <= 1e-5 ? 'pass' : 'fail',
        message: `1-orbit closure error ${closureKm.toExponential(2)} km.`,
      });
    }
  }

  return diagnostics;
}

/**
 * Validates SPICE coordinate frame rotations (ECLIPJ2000 <-> J2000),
 * Three.js scene frame conversions, spherical transforms, IAU body-equator
 * pole rotations, and Greenwich solar noon alignment.
 */
export function validateCoordinateTransformations(
  bodies: readonly CelestialBodyDescriptor[],
  engine: ScientificEphemerisEngine,
): FrameValidationCheck[] {
  const checks: FrameValidationCheck[] = [];

  // 1. ECLIPJ2000 <-> J2000 6-DOF StateVector Round-Trip & Norm Preservation
  const probeState = {
    positionKm: [125_432_100, -48_210_900, 19_450_300] as [number, number, number],
    velocityKmS: [-14.25, 27.84, -3.19] as [number, number, number],
    frame: 'ECLIPJ2000' as const,
  };
  const j2000State = transformStateFrame(probeState, 'J2000');
  const backState = transformStateFrame(j2000State, 'ECLIPJ2000');
  const posErrKm = Math.hypot(
    backState.positionKm[0] - probeState.positionKm[0],
    backState.positionKm[1] - probeState.positionKm[1],
    backState.positionKm[2] - probeState.positionKm[2],
  );
  const velErrKmS = Math.hypot(
    backState.velocityKmS[0] - probeState.velocityKmS[0],
    backState.velocityKmS[1] - probeState.velocityKmS[1],
    backState.velocityKmS[2] - probeState.velocityKmS[2],
  );
  const normBefore = Math.hypot(...probeState.positionKm);
  const normAfter = Math.hypot(...j2000State.positionKm);
  const normDriftKm = Math.abs(normAfter - normBefore);

  checks.push({
    id: 'frame-eclip-j2000-roundtrip',
    title: 'ECLIPJ2000 ↔ J2000 (ICRF) Round-Trip',
    transformName: 'transformStateFrame',
    residualValue: posErrKm + velErrKmS + normDriftKm,
    unit: 'km/eps',
    tolerance: 1e-6,
    status: posErrKm < 1e-6 && velErrKmS < 1e-9 && normDriftKm < 1e-6 ? 'pass' : 'fail',
    details: `Position round-trip ${posErrKm.toExponential(2)} km, velocity ${velErrKmS.toExponential(2)} km/s, norm drift ${normDriftKm.toExponential(2)} km.`,
  });

  // 2. IAU 2006 Mean Obliquity Check (84381.448 arcsec)
  const eclNorth: [number, number, number] = [0, 0, 1];
  const eclNorthInJ2000 = eclipJ2000ToJ2000Vec(eclNorth);
  const cosAngle = eclNorthInJ2000[2];
  const measuredObliqDeg = Math.acos(Math.min(Math.max(cosAngle, -1), 1)) * RAD_TO_DEG;
  const obliqErrArcsec = Math.abs(measuredObliqDeg - J2000_OBLIQUITY_DEG) * 3600;
  checks.push({
    id: 'frame-obliquity-iau2006',
    title: 'IAU 2006 Ecliptic Obliquity (ε₀ = 84381.448")',
    transformName: 'eclipJ2000ToJ2000Vec',
    residualValue: obliqErrArcsec,
    unit: 'arcsec',
    tolerance: 1e-6,
    status: obliqErrArcsec < 1e-6 ? 'pass' : 'fail',
    details: `Measured ε₀ = ${measuredObliqDeg.toFixed(8)}° (residual ${obliqErrArcsec.toExponential(2)} arcsec).`,
  });

  // 3. ECLIPJ2000 Z-north <-> Three.js Y-up Inverse Identity
  const testVec: [number, number, number] = [4.2e7, -9.8e7, 1.5e7];
  const roundYUp = threeYUpToEclipJ2000(eclipJ2000ToThreeYUp(testVec));
  const yUpErr = Math.hypot(
    roundYUp[0] - testVec[0],
    roundYUp[1] - testVec[1],
    roundYUp[2] - testVec[2],
  );
  checks.push({
    id: 'frame-three-yup-roundtrip',
    title: 'ECLIPJ2000 (Z-up) ↔ Scene (Y-up) Conversion',
    transformName: 'eclipJ2000ToThreeYUp',
    residualValue: yUpErr,
    unit: 'km',
    tolerance: 1e-9,
    status: yUpErr < 1e-9 ? 'pass' : 'fail',
    details: `Axis permutation [X, Z, -Y] inverse residual: ${yUpErr.toExponential(2)} km.`,
  });

  // 4. Spherical Coordinates & Sexagesimal RA/Dec Formatting
  const sp = cartesianToSpherical([0, 1e8, 0]);
  const raFmt = formatRightAscensionHms(90);
  const decFmt = formatDeclinationDms(-23.5);
  const spErr = Math.abs(sp.longitudeDeg - 90) + Math.abs(sp.latitudeDeg);
  const fmtOk = raFmt === '06h 00m 00.0s' && decFmt === `-23° 30' 00"`;
  checks.push({
    id: 'frame-spherical-hms-dms',
    title: 'Cartesian → Spherical & RA/Dec Sexagesimal',
    transformName: 'cartesianToSpherical',
    residualValue: fmtOk ? spErr : 999,
    unit: 'deg',
    tolerance: 1e-9,
    status: fmtOk && spErr < 1e-9 ? 'pass' : 'fail',
    details: `90° -> ${raFmt}, -23.5° -> ${decFmt}; spherical residual ${spErr.toExponential(2)}°.`,
  });

  // 5. IAU WGCCRE Planet Equatorial North Pole Frame Verification across all 9 planets
  let maxPoleErrDeg = 0;
  for (const [planetId, pole] of Object.entries(IAU_PLANET_POLES_J2000)) {
    const poleEcl = parentEquatorToEclipJ2000Vec(planetId, [0, 0, 1]);
    const poleJ2000 = eclipJ2000ToJ2000Vec(poleEcl);
    const sph = cartesianToSpherical(poleJ2000);
    const expectedRa = ((pole.raDeg % 360) + 360) % 360;
    const raErr = Math.abs(pole.decDeg) > 89.999 ? 0 : angularDiffDeg(sph.longitudeDeg, expectedRa);
    const decErr = Math.abs(sph.latitudeDeg - pole.decDeg);
    maxPoleErrDeg = Math.max(maxPoleErrDeg, raErr, decErr);
  }
  checks.push({
    id: 'frame-iau-wgccre-poles',
    title: 'IAU WGCCRE Planetary Pole Transforms (9 Bodies)',
    transformName: 'parentEquatorToEclipJ2000Vec',
    residualValue: maxPoleErrDeg,
    unit: 'deg',
    tolerance: 1e-6,
    status: maxPoleErrDeg < 1e-6 ? 'pass' : 'fail',
    details: `Max RA/Dec pole reconstruction residual across all 9 IAU poles: ${maxPoleErrDeg.toExponential(2)}°.`,
  });

  // 6. Greenwich Solar Noon Subsolar Alignment at J2000.0 (2000-01-01T12:00:00Z)
  const earth = bodies.find((b) => b.id === 'earth');
  if (earth) {
    const sysJ2000 = engine.computeSystemState(bodies, J2000_UTC_MS);
    const ePos = sysJ2000.get('earth')?.heliocentricPositionKm ?? [0, 0, 0];
    const sPos = sysJ2000.get('sun')?.heliocentricPositionKm ?? [0, 0, 0];
    const illum = computePlanetaryIlluminationState(earth, ePos, sPos, 0);
    // At 12:00 UTC on Jan 1 2000 (Equation of Time ~ -3.4m => +0.85 deg E), Sun should sit near 0 deg E (+-2.5 deg)
    const noonErrDeg = angularDiffDeg(illum.subsolarLongitudeDeg, 0.85);
    checks.push({
      id: 'frame-greenwich-solar-noon',
      title: 'IAU Prime Meridian Solar Noon Alignment (J2000.0)',
      transformName: 'computePlanetaryIlluminationState',
      residualValue: noonErrDeg,
      unit: 'deg',
      tolerance: 2.0,
      status: noonErrDeg <= 2.0 ? 'pass' : 'fail',
      details: `Earth J2000 12:00Z subsolar lon: ${illum.subsolarLongitudeDeg.toFixed(2)}° E (expected ~0.85° E, residual ${noonErrDeg.toFixed(2)}°).`,
    });
  }

  return checks;
}

/**
 * Validates Julian Date round-trips, Gregorian leap rules, extended historical calendars,
 * Delta-T continuity across polynomial boundaries, relativistic TDB-TT bounds, and SimulationClock.
 */
export function validateTimeSystemAccuracy(): TimeValidationCheck[] {
  const checks: TimeValidationCheck[] = [];

  // 1. J2000.0 & Unix Epoch JD / MJD Round-Trips
  const jdJ2000Computed = epochMsToJdUtc(J2000_UTC_MS);
  const j2000BackMs = jdUtcToEpochMs(JD_J2000);
  const jdUnixComputed = epochMsToJdUtc(0);
  const jdResidualDays =
    Math.abs(jdJ2000Computed - JD_J2000) +
    Math.abs(jdUnixComputed - JD_UNIX_EPOCH) +
    Math.abs(j2000BackMs - J2000_UTC_MS) / 86_400_000;

  checks.push({
    id: 'time-jd-j2000-identity',
    title: 'Julian Date / Unix / J2000.0 Identity',
    epochLabel: '2000-01-01T12:00:00Z',
    computedValue: `JD ${jdJ2000Computed.toFixed(6)}`,
    expectedValue: `JD ${JD_J2000.toFixed(6)}`,
    residualSeconds: jdResidualDays * 86_400,
    toleranceSeconds: 1e-4,
    status: jdResidualDays * 86_400 < 1e-4 ? 'pass' : 'fail',
    details: `JD(Unix)=${jdUnixComputed}, MJD offset=${MJD_OFFSET}, inverse ms err=${Math.abs(j2000BackMs - J2000_UTC_MS).toExponential(2)} ms.`,
  });

  // 2. Delta-T Accuracy at J2000.0 (IERS reference: 63.83 s)
  const snapJ2000 = computeAstronomicalTimeSnapshot(J2000_UTC_MS);
  const dtJ2000Err = Math.abs(snapJ2000.deltaTSeconds - 63.83);
  checks.push({
    id: 'time-delta-t-j2000',
    title: 'Delta-T (TT - UTC) at J2000.0 Epoch',
    epochLabel: '2000.0 (J2000.0)',
    computedValue: `${snapJ2000.deltaTSeconds.toFixed(3)} s`,
    expectedValue: '63.830 s (IERS)',
    residualSeconds: dtJ2000Err,
    toleranceSeconds: 0.5,
    status: dtJ2000Err <= 0.5 ? 'pass' : 'fail',
    details: `Espenak & Meeus polynomial yields ΔT=${snapJ2000.deltaTSeconds.toFixed(3)}s (error ${dtJ2000Err.toFixed(3)}s).`,
  });

  // 3. Delta-T Continuity Across 1986 and 2005 Polynomial Boundaries
  const dt1986Left = computeDeltaTSeconds(1985.9999);
  const dt1986Right = computeDeltaTSeconds(1986.0001);
  const jump1986 = Math.abs(dt1986Right - dt1986Left);

  const dt2005Left = computeDeltaTSeconds(2004.9999);
  const dt2005Right = computeDeltaTSeconds(2005.0001);
  const jump2005 = Math.abs(dt2005Right - dt2005Left);
  const maxJump = Math.max(jump1986, jump2005);

  checks.push({
    id: 'time-delta-t-continuity',
    title: 'Delta-T Polynomial Continuity (1986 & 2005 Seams)',
    epochLabel: '1986.0 / 2005.0',
    computedValue: `Δ=${maxJump.toFixed(3)} s`,
    expectedValue: '< 0.250 s',
    residualSeconds: maxJump,
    toleranceSeconds: 0.25,
    status: maxJump <= 0.25 ? 'pass' : 'fail',
    details: `1986 seam jump: ${jump1986.toFixed(3)}s (${dt1986Left.toFixed(2)}→${dt1986Right.toFixed(2)}); 2005 seam jump: ${jump2005.toFixed(3)}s (${dt2005Left.toFixed(2)}→${dt2005Right.toFixed(2)}).`,
  });

  // 4. Relativistic TDB - TT Fairhead & Bretagnon Harmonic Term (< 2.0 ms)
  const snapPeri = computeAstronomicalTimeSnapshot(Date.UTC(2026, 3, 2, 12, 0, 0));
  const tdbMinusTtSec = (snapPeri.jdTdb - snapPeri.jdTt) * 86_400;
  const maxAmp = 0.002;
  const ampOk = Math.abs(tdbMinusTtSec) > 0.0005 && Math.abs(tdbMinusTtSec) < maxAmp;
  checks.push({
    id: 'time-tdb-tt-relativistic',
    title: 'Relativistic TDB − TT Periodic Amplitude',
    epochLabel: '2026-04-02T12:00Z',
    computedValue: `${(tdbMinusTtSec * 1000).toFixed(4)} ms`,
    expectedValue: '±1.658 ms sin(g)',
    residualSeconds: Math.abs(tdbMinusTtSec),
    toleranceSeconds: maxAmp,
    status: ampOk ? 'pass' : 'fail',
    details: `Instantaneous Fairhead & Bretagnon correction: ${(tdbMinusTtSec * 1000).toFixed(4)} ms.`,
  });

  // 5. Gregorian Leap Year Rules & Pre-1900 Extended Year Round-Trip
  const leapOk =
    daysInUtcMonth(2000, 2) === 29 &&
    daysInUtcMonth(2100, 2) === 28 &&
    daysInUtcMonth(2024, 2) === 29;
  const year45Ms = utcPartsToEpochMs({ year: 45, month: 3, day: 15, hour: 12, minute: 30, second: 5 });
  const back45 = epochMsToUtcParts(year45Ms);
  const year45Ok = back45.year === 45 && back45.month === 3 && back45.day === 15;
  checks.push({
    id: 'time-calendar-leap-extended',
    title: 'Gregorian Leap Years & Extended Historical Dates',
    epochLabel: '0045 AD / 2000 / 2100',
    computedValue: leapOk && year45Ok ? 'EXACT' : 'MISMATCH',
    expectedValue: 'Feb(2000)=29, Feb(2100)=28, Y0045',
    residualSeconds: leapOk && year45Ok ? 0 : 86_400,
    toleranceSeconds: 0.001,
    status: leapOk && year45Ok ? 'pass' : 'fail',
    details: `Feb(2000)=${daysInUtcMonth(2000, 2)}, Feb(2100)=${daysInUtcMonth(2100, 2)}, Y45 round-trip year=${back45.year}.`,
  });

  // 6. SimulationClock Mode Transitions & Speed Integration Accuracy (respects 0.25s clamp)
  let fakeNow = Date.UTC(2026, 11, 1, 0, 0, 0);
  const clock = new SimulationClock({ initialMode: 'current', nowProvider: () => fakeNow });
  clock.setTimeScale(86_400); // 1 day/sec
  clock.tick(0.25);
  const forwardErrSec = Math.abs((clock.getEpochMs() - fakeNow) / 1000 - 21_600);
  const modeOk = clock.getMode() === 'future';
  clock.syncToCurrentTime();
  const syncOk = clock.getMode() === 'current' && clock.getEpochMs() === fakeNow;

  checks.push({
    id: 'time-simulation-clock',
    title: 'SimulationClock Integration & Mode Transitions',
    epochLabel: '2026-12-01 + 0.25s tick',
    computedValue: modeOk && syncOk ? `21600s (Δ=${forwardErrSec.toFixed(4)}s)` : 'FAILED',
    expectedValue: '21600s · future → current',
    residualSeconds: modeOk && syncOk ? forwardErrSec : 999,
    toleranceSeconds: 0.01,
    status: modeOk && syncOk && forwardErrSec < 0.01 ? 'pass' : 'fail',
    details: `Clock step integration residual ${forwardErrSec.toExponential(2)}s; WGCCRE prime meridian Earth@J2000=${computeIauPrimeMeridianDeg('earth', 0, 23.9345).toFixed(3)}°; c=${SPEED_OF_LIGHT_KM_S} km/s.`,
  });

  return checks;
}

function summarizeDomain(
  domain: ValidationDomain,
  label: string,
  statuses: readonly ValidationStatus[],
): ValidationDomainSummary {
  const totalChecks = statuses.length;
  const passedChecks = statuses.filter((s) => s === 'pass').length;
  const warningChecks = statuses.filter((s) => s === 'warn').length;
  const failedChecks = statuses.filter((s) => s === 'fail').length;
  const passRatePct = totalChecks > 0 ? (passedChecks / totalChecks) * 100 : 100;

  return {
    domain,
    label,
    totalChecks,
    passedChecks,
    warningChecks,
    failedChecks,
    passRatePct,
  };
}

/**
 * Executes the complete AETHER Scientific Validation Suite across reference datasets,
 * orbital mechanics conservation laws, SPICE coordinate transforms, and astronomical time systems.
 */
export function runScientificValidationSuite(
  bodies: readonly CelestialBodyDescriptor[],
  engine: ScientificEphemerisEngine,
  daysSinceJ2000Tdb = 0,
  options?: { deferredParentIds?: ReadonlySet<string> },
): ScientificValidationReport {
  const referenceComparisons = validateReferenceDatasets(bodies, engine);
  const orbitalDiagnostics = detectOrbitalCalculationErrors(
    bodies,
    engine,
    daysSinceJ2000Tdb,
    options,
  );
  const coordinateChecks = validateCoordinateTransformations(bodies, engine);
  const timeChecks = validateTimeSystemAccuracy();

  const domainSummaries: ValidationDomainSummary[] = [
    summarizeDomain(
      'reference_dataset',
      'Reference Datasets (DE440 / USNO / NAIF)',
      referenceComparisons.map((r) => r.status),
    ),
    summarizeDomain(
      'orbital_mechanics',
      'Orbital Error & Conservation Audit',
      orbitalDiagnostics.map((d) => d.status),
    ),
    summarizeDomain(
      'coordinate_frames',
      'SPICE Coordinate Transformations',
      coordinateChecks.map((c) => c.status),
    ),
    summarizeDomain(
      'time_systems',
      'Astronomical Time Systems (UTC/TT/TDB)',
      timeChecks.map((t) => t.status),
    ),
  ];

  const allStatuses = [
    ...referenceComparisons.map((r) => r.status),
    ...orbitalDiagnostics.map((d) => d.status),
    ...coordinateChecks.map((c) => c.status),
    ...timeChecks.map((t) => t.status),
  ];

  const totalChecks = allStatuses.length;
  const passedChecks = allStatuses.filter((s) => s === 'pass').length;
  const warningChecks = allStatuses.filter((s) => s === 'warn').length;
  const failedChecks = allStatuses.filter((s) => s === 'fail').length;
  const overallPassRatePct = totalChecks > 0 ? (passedChecks / totalChecks) * 100 : 100;

  const overallStatus: ValidationStatus =
    failedChecks > 0 ? 'fail' : warningChecks > 0 ? 'warn' : 'pass';

  const maxEphemerisAngularErrorDeg = referenceComparisons.reduce(
    (max, r) => Math.max(max, r.angularErrorDeg),
    0,
  );
  const maxRangeErrorPct = referenceComparisons.reduce(
    (max, r) => Math.max(max, r.rangeErrorPct),
    0,
  );
  const maxFrameResidual = coordinateChecks.reduce(
    (max, c) => Math.max(max, c.residualValue),
    0,
  );
  const maxTimeResidualSec = timeChecks.reduce(
    (max, t) => Math.max(max, t.residualSeconds),
    0,
  );
  const detectedOrbitalErrorsCount = orbitalDiagnostics.filter((d) => d.status === 'fail').length;

  return {
    generatedAtIso: new Date().toISOString(),
    catalogSize: bodies.length,
    overallStatus,
    overallPassRatePct,
    totalChecks,
    passedChecks,
    warningChecks,
    failedChecks,
    maxEphemerisAngularErrorDeg,
    maxRangeErrorPct,
    maxFrameResidual,
    maxTimeResidualSec,
    detectedOrbitalErrorsCount,
    domainSummaries,
    referenceComparisons,
    orbitalDiagnostics,
    coordinateChecks,
    timeChecks,
  };
}

/**
 * Renders a ScientificValidationReport into a structured Markdown accuracy report
 * suitable for archiving, CLI inspection, or user export.
 */
export function formatValidationReportMarkdown(report: ScientificValidationReport): string {
  const lines: string[] = [
    '# AETHER Scientific Validation & Accuracy Report',
    '',
    `- **Generated**: ${report.generatedAtIso}`,
    `- **Catalog Scope**: ${report.catalogSize} bodies evaluated`,
    `- **Overall Status**: ${report.overallStatus.toUpperCase()} (${report.passedChecks}/${report.totalChecks} checks passed, ${report.overallPassRatePct.toFixed(1)}%)`,
    `- **Max Ephemeris Angular Residual**: ${report.maxEphemerisAngularErrorDeg.toFixed(4)}°`,
    `- **Max Radial Distance Error**: ${report.maxRangeErrorPct.toFixed(4)}%`,
    `- **Detected Orbital Anomalies**: ${report.detectedOrbitalErrorsCount}`,
    '',
    '## Domain Breakdown',
    '| Domain | Passed | Failed | Pass Rate |',
    '| --- | ---: | ---: | ---: |',
    ...report.domainSummaries.map(
      (d) =>
        `| ${d.label} | ${d.passedChecks}/${d.totalChecks} | ${d.failedChecks} | ${d.passRatePct.toFixed(1)}% |`,
    ),
    '',
    '## Reference Dataset Comparisons',
    '| Body / Event | Reference | Computed | Expected | Δθ (°) | Δr (%) | Status |',
    '| --- | --- | --- | --- | ---: | ---: | :---: |',
    ...report.referenceComparisons.map(
      (r) =>
        `| ${r.bodyName} | ${r.referenceSource} | ${r.computedSummary} | ${r.referenceSummary} | ${r.angularErrorDeg.toFixed(4)} | ${r.rangeErrorPct.toFixed(4)} | ${r.status.toUpperCase()} |`,
    ),
  ];

  return lines.join('\n');
}
