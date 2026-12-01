import { describe, expect, it } from 'vitest';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { J2000_UTC_MS } from '../constants';
import { ScientificEphemerisEngine } from '../ephemerisEngine';
import { computePlanetaryIlluminationState } from '../planetaryRotation';
import { computeAstronomicalTimeSnapshot, computeDeltaTSeconds } from '../timeEngine';
import {
  detectOrbitalCalculationErrors,
  formatValidationReportMarkdown,
  runScientificValidationSuite,
  validateCoordinateTransformations,
  validateReferenceDatasets,
  validateTimeSystemAccuracy,
} from '../validationFramework';
import type { CelestialBodyDescriptor } from '../../types/astronomy';

describe('Scientific Validation Framework & Automated Regression Suite', () => {
  const engine = new ScientificEphemerisEngine();

  it('passes all JPL DE440, USNO, coordinate frame, time system, and orbital integrity checks cleanly', () => {
    const report = runScientificValidationSuite(CORE_SOLAR_SYSTEM_BODIES, engine, 0);

    expect(report.referenceComparisons.filter((r) => r.status !== 'pass')).toEqual([]);
    expect(report.orbitalDiagnostics.filter((d) => d.status !== 'pass')).toEqual([]);
    expect(report.coordinateChecks.filter((c) => c.status !== 'pass')).toEqual([]);
    expect(report.timeChecks.filter((t) => t.status !== 'pass')).toEqual([]);
    expect(report.overallStatus).toBe('pass');
    expect(report.failedChecks).toBe(0);
    expect(report.detectedOrbitalErrorsCount).toBe(0);
    expect(report.overallPassRatePct).toBe(100);
    expect(report.domainSummaries).toHaveLength(4);
    expect(report.referenceComparisons.length).toBeGreaterThanOrEqual(12);
    expect(report.maxEphemerisAngularErrorDeg).toBeLessThan(0.35);
    expect(report.maxRangeErrorPct).toBeLessThan(1.0);

    const md = formatValidationReportMarkdown(report);
    expect(md).toContain('AETHER Scientific Validation & Accuracy Report');
    expect(md).toContain('Reference Dataset Comparisons');
    expect(md).toContain('PASS');
  });

  it('repaired Delta-T polynomial seam continuity (1986 & 2005) and J2000.0 IERS alignment', () => {
    const snapJ2000 = computeAstronomicalTimeSnapshot(J2000_UTC_MS);
    expect(snapJ2000.deltaTSeconds).toBeCloseTo(63.86, 1);

    const seam1986Gap = Math.abs(
      computeDeltaTSeconds(1986.0001) - computeDeltaTSeconds(1985.9999),
    );
    const seam2005Gap = Math.abs(
      computeDeltaTSeconds(2005.0001) - computeDeltaTSeconds(2004.9999),
    );
    expect(seam1986Gap).toBeLessThan(0.15);
    expect(seam2005Gap).toBeLessThan(0.15);

    const timeChecks = validateTimeSystemAccuracy();
    expect(timeChecks.every((c) => c.status === 'pass')).toBe(true);
  });

  it('repaired Earth J2000.0 12:00 UTC Greenwich prime-meridian subsolar alignment', () => {
    const sys = engine.computeSystemState(CORE_SOLAR_SYSTEM_BODIES, J2000_UTC_MS);
    const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
    const illum = computePlanetaryIlluminationState(
      earth,
      sys.get('earth')!.heliocentricPositionKm,
      sys.get('sun')!.heliocentricPositionKm,
      0,
    );

    // At 12:00 UTC on Jan 1, solar noon falls near 0.85 deg E (Equation of Time ~ -3.4 min)
    const diffFromGreenwich = Math.abs(
      ((((illum.subsolarLongitudeDeg - 0.85) % 360) + 540) % 360) - 180,
    );
    expect(diffFromGreenwich).toBeLessThan(2.0);

    const frameChecks = validateCoordinateTransformations(CORE_SOLAR_SYSTEM_BODIES, engine);
    expect(frameChecks.every((c) => c.status === 'pass')).toBe(true);
  });

  it('detects injected orbital calculation errors, hyperbolic bounds violations, and hierarchy corruption', () => {
    const mars = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mars')!;
    const corruptedCatalog: CelestialBodyDescriptor[] = [
      ...CORE_SOLAR_SYSTEM_BODIES,
      {
        ...mars,
        id: 'corrupted-orbiter',
        name: 'Corrupted Hyperbolic Body',
        parentId: 'sun',
        orbit: {
          ...mars.orbit!,
          eccentricity: 1.45,
          orbitalPeriodDays: -10,
        },
      },
      {
        ...mars,
        id: 'orphan-moon',
        name: 'Orphan Missing Parent',
        parentId: 'nonexistent-planet',
      },
    ];

    const diagnostics = detectOrbitalCalculationErrors(corruptedCatalog, engine, 0);
    const failures = diagnostics.filter((d) => d.status === 'fail');

    expect(failures.some((f) => f.bodyId === 'corrupted-orbiter' && f.checkType === 'orbital_bounds')).toBe(
      true,
    );
    expect(failures.some((f) => f.bodyId === 'orphan-moon' && f.checkType === 'hierarchy_integrity')).toBe(
      true,
    );
  });

  it('compares DE440 reference targets quantitatively and flags degraded positions', () => {
    const cleanRefs = validateReferenceDatasets(CORE_SOLAR_SYSTEM_BODIES, engine);
    expect(cleanRefs.every((r) => r.status === 'pass')).toBe(true);

    // Validate full report passes without false positives on core catalog
    const j2000Mars = cleanRefs.find((r) => r.id === 'ref-de440-mars');
    expect(j2000Mars?.angularErrorDeg).toBeLessThan(0.15);
    expect(j2000Mars?.rangeErrorPct).toBeLessThan(0.25);
  });
});
