import { J2000_UTC_MS, MS_PER_DAY } from './constants';

/** Julian Date of the J2000.0 epoch (2000-01-01T12:00:00.000 TT/UTC reference). */
export const JD_J2000 = 2_451_545.0;

/** Julian Date of the Unix epoch (1970-01-01T00:00:00.000 UTC). */
export const JD_UNIX_EPOCH = 2_440_587.5;

/** Offset between Julian Date (JD) and Modified Julian Date (MJD). */
export const MJD_OFFSET = 2_400_000.5;

/** Julian year in days (IAU exact definition: 365.25 days). */
export const DAYS_PER_JULIAN_YEAR = 365.25;

/** Julian century in days (IAU exact definition: 36,525 days). */
export const DAYS_PER_JULIAN_CENTURY = 36_525.0;

/** Current TAI - UTC leap-second offset (37 seconds since 2017-01-01). */
export const CURRENT_LEAP_SECONDS = 37;

/** Fixed offset between Terrestrial Time (TT) and International Atomic Time (TAI). */
export const TT_MINUS_TAI_SECONDS = 32.184;

export type TimeMode = 'current' | 'historical' | 'future';

export interface SpeedPreset {
  id: string;
  label: string;
  shortLabel: string;
  /** Simulated seconds per real second. */
  secondsPerSecond: number;
  category: 'realtime' | 'minutes' | 'hours' | 'days' | 'years' | 'centuries';
}

export const SPEED_PRESETS: readonly SpeedPreset[] = [
  { id: '1s', label: '1 sec/s (Real-Time)', shortLabel: '1× (1s)', secondsPerSecond: 1, category: 'realtime' },
  { id: '1m', label: '1 min/s', shortLabel: '1 min/s', secondsPerSecond: 60, category: 'minutes' },
  { id: '10m', label: '10 min/s', shortLabel: '10m/s', secondsPerSecond: 600, category: 'minutes' },
  { id: '1h', label: '1 hr/s', shortLabel: '1 hr/s', secondsPerSecond: 3_600, category: 'hours' },
  { id: '1d', label: '1 day/s', shortLabel: '1 day/s', secondsPerSecond: 86_400, category: 'days' },
  { id: '1w', label: '1 week/s', shortLabel: '1 wk/s', secondsPerSecond: 604_800, category: 'days' },
  { id: '1mo', label: '1 month/s', shortLabel: '1 mo/s', secondsPerSecond: 2_629_800, category: 'days' },
  { id: '1y', label: '1 year/s', shortLabel: '1 yr/s', secondsPerSecond: 31_557_600, category: 'years' },
  { id: '10y', label: '1 decade/s', shortLabel: '1 dec/s', secondsPerSecond: 315_576_000, category: 'years' },
  { id: '100y', label: '1 century/s', shortLabel: '1 cen/s', secondsPerSecond: 3_155_760_000, category: 'centuries' },
];

export interface AstronomicalMilestone {
  id: string;
  label: string;
  mode: Exclude<TimeMode, 'current'>;
  isoUtc: string;
  epochMs: number;
  focusBodyId?: string;
  description: string;
}

export const ASTRONOMICAL_MILESTONES: readonly AstronomicalMilestone[] = [
  {
    id: 'apollo-11',
    label: 'Apollo 11 Lunar Landing',
    mode: 'historical',
    isoUtc: '1969-07-20T20:17:40Z',
    epochMs: Date.UTC(1969, 6, 20, 20, 17, 40),
    focusBodyId: 'moon',
    description: 'Eagle lander touches down at Tranquility Base.',
  },
  {
    id: 'voyager-saturn',
    label: 'Voyager 1 Saturn Flyby',
    mode: 'historical',
    isoUtc: '1980-11-12T23:46:30Z',
    epochMs: Date.UTC(1980, 10, 12, 23, 46, 30),
    focusBodyId: 'saturn',
    description: 'Voyager 1 closest approach to Saturn and Titan.',
  },
  {
    id: 'j2000-epoch',
    label: 'J2000.0 Reference Epoch',
    mode: 'historical',
    isoUtc: '2000-01-01T12:00:00Z',
    epochMs: J2000_UTC_MS,
    focusBodyId: 'earth',
    description: 'Standard IAU J2000.0 fundamental astronomical epoch.',
  },
  {
    id: 'artemis-iii',
    label: 'Artemis III Window',
    mode: 'future',
    isoUtc: '2027-09-15T14:00:00Z',
    epochMs: Date.UTC(2027, 8, 15, 14, 0, 0),
    focusBodyId: 'moon',
    description: 'Projected crewed Artemis South Pole lunar landing campaign.',
  },
  {
    id: 'apophis-2029',
    label: '2029 Lunar–Earth Alignment',
    mode: 'future',
    isoUtc: '2029-04-13T21:46:00Z',
    epochMs: Date.UTC(2029, 3, 13, 21, 46, 0),
    focusBodyId: 'earth',
    description: '99942 Apophis historic close flyby within geosynchronous ring.',
  },
  {
    id: 'century-2126',
    label: '+1 Century Forecast (2126)',
    mode: 'future',
    isoUtc: '2126-12-01T00:00:00Z',
    epochMs: Date.UTC(2126, 11, 1, 0, 0, 0),
    focusBodyId: 'sun',
    description: 'Long-horizon secular orbital state 100 years ahead.',
  },
];

export interface UtcCalendarParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
}

export interface AstronomicalTimeSnapshot {
  /** Unix UTC timestamp in milliseconds. */
  epochMs: number;
  /** High-precision Julian Date in UTC. */
  jdUtc: number;
  /** Modified Julian Date in UTC. */
  mjdUtc: number;
  /** Delta-T (TT - UTC) in seconds. */
  deltaTSeconds: number;
  /** Julian Date in Terrestrial Time (TT). */
  jdTt: number;
  /** Julian Date in Barycentric Dynamical Time (TDB). */
  jdTdb: number;
  /** Exact days elapsed since J2000.0 in TDB (used for orbital ephemerides). */
  daysSinceJ2000Tdb: number;
  /** Julian centuries elapsed since J2000.0 in TDB (T = d / 36525). */
  julianCenturiesTdb: number;
  /** ISO-8601 UTC string formatted cleanly even for negative/extended years. */
  isoUtc: string;
  /** Calendar components in UTC. */
  utcParts: UtcCalendarParts;
}

/**
 * Computes Delta-T = TT - UTC in seconds using Espenak & Meeus polynomial
 * approximations for historical/distant future epochs and exact leap-second
 * offset near the modern era.
 */
export function computeDeltaTSeconds(decimalYear: number): number {
  if (decimalYear >= 2017 && decimalYear <= 2030) {
    // TT = TAI + 32.184s; TAI - UTC = 37s (modern plateau, slight linear drift post-2025)
    const base = CURRENT_LEAP_SECONDS + TT_MINUS_TAI_SECONDS;
    return decimalYear > 2025 ? base + (decimalYear - 2025) * 0.25 : base;
  }
  if (decimalYear >= 2005 && decimalYear < 2017) {
    const t = decimalYear - 2000;
    return 62.92 + 0.32217 * t + 0.005589 * t * t;
  }
  if (decimalYear >= 1986 && decimalYear < 2005) {
    // NASA / Espenak & Meeus Five Millennium Canon quintic polynomial for 1986–2005
    const t = decimalYear - 2000;
    return (
      63.86 +
      0.3345 * t -
      0.060374 * t * t +
      0.0017275 * t * t * t +
      0.000651814 * Math.pow(t, 4) +
      0.00002373599 * Math.pow(t, 5)
    );
  }
  if (decimalYear >= 1960 && decimalYear < 1986) {
    const t = decimalYear - 1975;
    return 45.45 + 1.067 * t - (t * t) / 260 - (t * t * t) / 718;
  }
  if (decimalYear > 2030 && decimalYear <= 2150) {
    const t = (decimalYear - 2000) / 100;
    return 64.0 + 32.0 * t * t;
  }
  // Long-term parabolic Earth tidal braking model (Morrison & Stephenson)
  const u = (decimalYear - 1820) / 100;
  return -20 + 32 * u * u;
}

/**
 * Converts a UTC Unix millisecond timestamp to Julian Date (UTC).
 */
export function epochMsToJdUtc(epochMs: number): number {
  return JD_UNIX_EPOCH + epochMs / MS_PER_DAY;
}

/**
 * Converts a Julian Date (UTC) back to Unix UTC milliseconds.
 */
export function jdUtcToEpochMs(jdUtc: number): number {
  return (jdUtc - JD_UNIX_EPOCH) * MS_PER_DAY;
}

/**
 * Extracts UTC calendar components cleanly without mutating timezone state.
 */
export function epochMsToUtcParts(epochMs: number): UtcCalendarParts {
  const d = new Date(epochMs);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
  };
}

/**
 * Builds a UTC Unix millisecond timestamp from calendar components, properly
 * supporting years 0..99 via setUTCFullYear (avoiding JS Date 1900-year quirk).
 */
export function utcPartsToEpochMs(parts: UtcCalendarParts): number {
  const year = Math.trunc(parts.year);
  const monthIdx = Math.min(Math.max(Math.trunc(parts.month) - 1, 0), 11);
  const day = Math.min(Math.max(Math.trunc(parts.day), 1), 31);
  const hour = Math.min(Math.max(Math.trunc(parts.hour), 0), 23);
  const minute = Math.min(Math.max(Math.trunc(parts.minute), 0), 59);
  const second = Math.min(Math.max(Math.trunc(parts.second), 0), 59);

  const d = new Date(0);
  d.setUTCFullYear(year, monthIdx, day);
  d.setUTCHours(hour, minute, second, 0);
  return d.getTime();
}

/**
 * Returns the number of days in a given Gregorian calendar month (1..12).
 */
export function daysInUtcMonth(year: number, month: number): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month, 0);
  d.setUTCHours(0, 0, 0, 0);
  return d.getUTCDate();
}

/**
 * Formats a UTC epoch into a clear astronomical ISO-like timestamp string,
 * handling extended years (including BCE / >9999) cleanly.
 */
export function formatUtcTimestamp(epochMs: number): string {
  const p = epochMsToUtcParts(epochMs);
  const absYear = Math.abs(p.year);
  const sign = p.year < 0 ? '-' : '';
  const y = `${sign}${String(absYear).padStart(4, '0')}`;
  const m = String(p.month).padStart(2, '0');
  const d = String(p.day).padStart(2, '0');
  const hh = String(p.hour).padStart(2, '0');
  const mm = String(p.minute).padStart(2, '0');
  const ss = String(p.second).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}:${ss} UTC`;
}

/**
 * Computes a complete high-precision astronomical time snapshot (UTC, JD, MJD,
 * Delta-T, TT, and relativistic TDB) for any epochMs.
 */
export function computeAstronomicalTimeSnapshot(epochMs: number): AstronomicalTimeSnapshot {
  const utcParts = epochMsToUtcParts(epochMs);
  const jdUtc = epochMsToJdUtc(epochMs);
  const mjdUtc = jdUtc - MJD_OFFSET;

  // Smooth continuous Julian decimal year anchored to J2000.0 (2000.0)
  const decimalYear = 2000.0 + (jdUtc - JD_J2000) / DAYS_PER_JULIAN_YEAR;
  const deltaTSeconds = computeDeltaTSeconds(decimalYear);

  const jdTt = jdUtc + deltaTSeconds / 86_400;
  const daysSinceJ2000Tt = jdTt - JD_J2000;

  // Fairhead & Bretagnon (1990) main relativistic term: TDB - TT in seconds
  const gRad = ((357.528 + 0.9856003 * daysSinceJ2000Tt) * Math.PI) / 180;
  const tdbMinusTtSeconds = 0.001658 * Math.sin(gRad) + 0.000014 * Math.sin(2 * gRad);

  const jdTdb = jdTt + tdbMinusTtSeconds / 86_400;
  const daysSinceJ2000Tdb = jdTdb - JD_J2000;
  const julianCenturiesTdb = daysSinceJ2000Tdb / DAYS_PER_JULIAN_CENTURY;

  return {
    epochMs,
    jdUtc,
    mjdUtc,
    deltaTSeconds,
    jdTt,
    jdTdb,
    daysSinceJ2000Tdb,
    julianCenturiesTdb,
    isoUtc: formatUtcTimestamp(epochMs),
    utcParts,
  };
}

/**
 * Classifies an epoch relative to wall-clock time to determine whether
 * the simulation is in Historical, Current, or Future Forecasting mode.
 */
export function classifyTimeMode(
  epochMs: number,
  nowMs: number,
  isLiveLocked: boolean,
  toleranceMs = 5_000,
): TimeMode {
  if (isLiveLocked) return 'current';
  const diff = epochMs - nowMs;
  if (diff < -toleranceMs) return 'historical';
  if (diff > toleranceMs) return 'future';
  return 'current';
}

/**
 * Formats a simulation speed multiplier (simulated seconds / real second) into
 * an intuitive aerospace HUD label.
 */
export function formatSimulationSpeed(secondsPerSecond: number, direction: 1 | -1): string {
  const sign = direction < 0 ? '-' : '';
  const abs = Math.abs(secondsPerSecond);
  if (abs <= 1.05) return direction < 0 ? '-1× REAL-TIME' : '1× REAL-TIME';
  if (abs < 60) return `${sign}${Math.round(abs)} sec/s`;
  if (abs < 3_600) return `${sign}${(abs / 60).toFixed(abs % 60 === 0 ? 0 : 1)} min/s`;
  if (abs < 86_400) return `${sign}${(abs / 3_600).toFixed(abs % 3_600 === 0 ? 0 : 1)} hr/s`;
  if (abs < 604_800) return `${sign}${(abs / 86_400).toFixed(1)} day/s`;
  if (abs < 2_629_800) return `${sign}${(abs / 604_800).toFixed(1)} wk/s`;
  if (abs < 31_557_600) return `${sign}${(abs / 2_629_800).toFixed(1)} mo/s`;
  if (abs < 315_576_000) return `${sign}${(abs / 31_557_600).toFixed(1)} yr/s`;
  if (abs < 3_155_760_000) return `${sign}${(abs / 315_576_000).toFixed(1)} dec/s`;
  return `${sign}${(abs / 3_155_760_000).toFixed(1)} cen/s`;
}
