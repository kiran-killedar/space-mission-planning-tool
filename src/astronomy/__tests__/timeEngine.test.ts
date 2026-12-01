import { describe, expect, it } from 'vitest';
import { J2000_UTC_MS } from '../constants';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { propagateKeplerianAtTdb, resolveSecularElements } from '../kepler';
import { SimulationClock } from '../SimulationClock';
import {
  JD_J2000,
  JD_UNIX_EPOCH,
  SPEED_PRESETS,
  computeAstronomicalTimeSnapshot,
  daysInUtcMonth,
  epochMsToJdUtc,
  epochMsToUtcParts,
  formatSimulationSpeed,
  formatUtcTimestamp,
  jdUtcToEpochMs,
  utcPartsToEpochMs,
} from '../timeEngine';

describe('High-Precision Astronomical Time Engine', () => {
  it('converts J2000.0 and Unix epoch accurately to Julian Date and back', () => {
    expect(epochMsToJdUtc(0)).toBeCloseTo(JD_UNIX_EPOCH, 10);
    expect(epochMsToJdUtc(J2000_UTC_MS)).toBeCloseTo(JD_J2000, 10);
    expect(jdUtcToEpochMs(JD_J2000)).toBeCloseTo(J2000_UTC_MS, 2);
  });

  it('computes TT, Delta-T, and relativistic TDB scales cleanly', () => {
    const snap2026 = computeAstronomicalTimeSnapshot(Date.UTC(2026, 11, 1, 0, 0, 0));
    expect(snap2026.deltaTSeconds).toBeGreaterThan(68);
    expect(snap2026.deltaTSeconds).toBeLessThan(76);
    expect(snap2026.jdTt).toBeGreaterThan(snap2026.jdUtc);
    expect(Math.abs(snap2026.jdTdb - snap2026.jdTt) * 86_400).toBeLessThan(0.005);
    expect(snap2026.mjdUtc).toBeCloseTo(snap2026.jdUtc - 2_400_000.5, 9);
  });

  it('handles UTC calendar leap years, extended years, and BCE formatting', () => {
    expect(daysInUtcMonth(2000, 2)).toBe(29);
    expect(daysInUtcMonth(2100, 2)).toBe(28);
    expect(daysInUtcMonth(2024, 2)).toBe(29);

    const earlyMs = utcPartsToEpochMs({
      year: 45,
      month: 3,
      day: 15,
      hour: 12,
      minute: 30,
      second: 5,
    });
    const parts = epochMsToUtcParts(earlyMs);
    expect(parts).toEqual({
      year: 45,
      month: 3,
      day: 15,
      hour: 12,
      minute: 30,
      second: 5,
    });
    expect(formatUtcTimestamp(earlyMs)).toBe('0045-03-15 12:30:05 UTC');
  });

  it('provides speed presets spanning seconds to centuries', () => {
    expect(SPEED_PRESETS[0].secondsPerSecond).toBe(1);
    const centuryPreset = SPEED_PRESETS[SPEED_PRESETS.length - 1];
    expect(centuryPreset.secondsPerSecond).toBe(3_155_760_000);
    expect(formatSimulationSpeed(1, 1)).toBe('1× REAL-TIME');
    expect(formatSimulationSpeed(3_155_760_000, -1)).toBe('-1.0 cen/s');
  });

  it('drives Current, Historical, and Future modes accurately in SimulationClock', () => {
    let fakeNow = Date.UTC(2026, 11, 1, 0, 0, 0);
    const clock = new SimulationClock({
      initialMode: 'current',
      nowProvider: () => fakeNow,
    });

    expect(clock.getMode()).toBe('current');
    expect(clock.isLive()).toBe(true);

    // Real-time lock tracks wall-clock advances directly
    fakeNow += 12_345;
    clock.tick(0.016);
    expect(clock.getEpochMs()).toBe(fakeNow);

    // Reversing from current enters Historical mode
    clock.setTimeDirection(-1);
    clock.setTimeScale(86_400);
    clock.tick(0.1);
    expect(clock.getMode()).toBe('historical');
    expect(clock.getEpochMs()).toBeLessThan(fakeNow);

    // Stepping into future enters Future Forecasting mode
    clock.setTimeDirection(1);
    clock.stepBySeconds(365.25 * 86_400 * 5);
    expect(clock.getMode()).toBe('future');

    // Syncing back restores Current live mode
    clock.syncToCurrentTime();
    expect(clock.getMode()).toBe('current');
    expect(clock.isLive()).toBe(true);
    expect(clock.getEpochMs()).toBe(fakeNow);
  });

  it('applies secular orbital precession across centuries in Kepler propagator', () => {
    const mercury = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mercury')!;
    const j2000Elems = resolveSecularElements(mercury.orbit!, 0);
    const futureElems = resolveSecularElements(mercury.orbit!, 36_525 * 5); // +5 centuries

    expect(futureElems.argPeriapsisDeg).not.toBeCloseTo(j2000Elems.argPeriapsisDeg, 3);
    const sample = propagateKeplerianAtTdb(mercury.orbit!, 36_525 * 5);
    expect(Number.isFinite(sample.distanceKm)).toBe(true);
  });
});
