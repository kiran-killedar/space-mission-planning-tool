import { describe, expect, it } from 'vitest';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { AU_IN_KM } from '../constants';
import { ScientificEphemerisEngine } from '../ephemerisEngine';
import {
  J2000_OBLIQUITY_DEG,
  computeIauPrimeMeridianDeg,
  eclipJ2000ToJ2000Vec,
  formatDeclinationDms,
  formatRightAscensionHms,
  j2000ToEclipJ2000Vec,
  transformStateFrame,
} from '../frames';
import {
  buildHorizonsVectorsQueryUrl,
  parseHorizonsVectorsOutput,
} from '../jplHorizons';

function angularDiffDeg(a: number, b: number): number {
  const diff = (((a - b) % 360) + 540) % 360 - 180;
  return Math.abs(diff);
}

describe('Scientific Ephemeris Validation Against Published Astronomical Data', () => {
  const engine = new ScientificEphemerisEngine();

  it('matches Earth 2024 Perihelion, Aphelion, and Seasonal Equinoxes/Solstices', () => {
    // 2024-01-03 00:39 UTC Earth Perihelion (~0.9833 AU, ~30.29 km/s)
    const perihelion = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      Date.UTC(2024, 0, 3, 0, 39, 0),
    );
    const earthPeri = perihelion.get('earth')!;
    expect(earthPeri.heliocentricDistanceKm / AU_IN_KM).toBeCloseTo(0.9833, 3);
    expect(earthPeri.orbitalSpeedKmS).toBeGreaterThan(30.15);
    expect(earthPeri.orbitalSpeedKmS).toBeLessThan(30.4);

    // 2024-07-05 05:06 UTC Earth Aphelion (~1.0167 AU, ~29.29 km/s)
    const aphelion = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      Date.UTC(2024, 6, 5, 5, 6, 0),
    );
    const earthAph = aphelion.get('earth')!;
    expect(earthAph.heliocentricDistanceKm / AU_IN_KM).toBeCloseTo(1.0167, 3);
    expect(earthAph.orbitalSpeedKmS).toBeGreaterThan(29.2);
    expect(earthAph.orbitalSpeedKmS).toBeLessThan(29.4);

    // 2024-03-20 03:06 UTC Vernal Equinox:
    // Apparent Sun at 0 deg of Date => Earth ECLIPJ2000 longitude ~180 - 0.34 deg precession = ~179.66 deg
    const equinox = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      Date.UTC(2024, 2, 20, 3, 6, 0),
    );
    expect(angularDiffDeg(equinox.get('earth')!.eclipticCoords.longitudeDeg, 179.66)).toBeLessThan(
      0.25,
    );
  });

  it('reproduces the 2020-12-21 Jupiter-Saturn Great Conjunction & SSB solar reflex > R_sun', () => {
    const conjunction = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      Date.UTC(2020, 11, 21, 18, 20, 0),
      { origin: 'barycentric', frame: 'ECLIPJ2000' },
    );

    const sun = conjunction.get('sun')!;
    const earth = conjunction.get('earth')!;
    const jupiter = conjunction.get('jupiter')!;
    const saturn = conjunction.get('saturn')!;

    // Compute geocentric ecliptic longitudes as seen from Earth (Y-up -> ecliptic XY via [x, -z])
    const jupGeoLon =
      (Math.atan2(
        -(jupiter.heliocentricPositionKm[2] - earth.heliocentricPositionKm[2]),
        jupiter.heliocentricPositionKm[0] - earth.heliocentricPositionKm[0],
      ) *
        180) /
      Math.PI;
    const satGeoLon =
      (Math.atan2(
        -(saturn.heliocentricPositionKm[2] - earth.heliocentricPositionKm[2]),
        saturn.heliocentricPositionKm[0] - earth.heliocentricPositionKm[0],
      ) *
        180) /
      Math.PI;

    // Geocentric Great Conjunction separation < 0.35 deg (historically ~0.1 deg!)
    expect(angularDiffDeg(jupGeoLon, satGeoLon)).toBeLessThan(0.35);

    // Because Jupiter and Saturn pull in the same direction, the Sun lies outside its own radius from the SSB
    expect(sun.barycentricDistanceKm).toBeGreaterThan(900_000);
    expect(sun.barycentricDistanceKm).toBeLessThan(1_550_000);
  });

  it('matches 2016 Supermoon Perigee and 2024-04-08 Total Solar Eclipse lunar alignment', () => {
    // 2016-11-14 11:21 UTC Supermoon Perigee (~356,509 km)
    const supermoon = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      Date.UTC(2016, 10, 14, 11, 21, 0),
    );
    const moonPerigeeKm = supermoon.get('moon')!.parentDistanceKm;
    expect(moonPerigeeKm).toBeGreaterThan(356_200);
    expect(moonPerigeeKm).toBeLessThan(356_900);

    // 2024-04-08 18:17 UTC Total Solar Eclipse:
    // Geocentric Moon longitude == Geocentric Sun longitude = (Earth_helio_lon + 180) mod 360
    const eclipse = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      Date.UTC(2024, 3, 8, 18, 17, 0),
    );
    const earth = eclipse.get('earth')!;
    const moon = eclipse.get('moon')!;

    const sunGeocentricLon = (earth.eclipticCoords.longitudeDeg + 180) % 360;
    const moonGeocentricX = moon.heliocentricPositionKm[0] - earth.heliocentricPositionKm[0];
    const moonGeocentricY = -moon.heliocentricPositionKm[2] + earth.heliocentricPositionKm[2];
    const moonGeocentricZ = moon.heliocentricPositionKm[1] - earth.heliocentricPositionKm[1];
    let moonGeocentricLon = (Math.atan2(moonGeocentricY, moonGeocentricX) * 180) / Math.PI;
    if (moonGeocentricLon < 0) moonGeocentricLon += 360;
    const moonGeocentricLat =
      (Math.asin(moonGeocentricZ / moon.parentDistanceKm) * 180) / Math.PI;

    expect(angularDiffDeg(moonGeocentricLon, sunGeocentricLon)).toBeLessThan(0.5);
    expect(Math.abs(moonGeocentricLat)).toBeLessThan(0.6);
  });

  it('performs exact SPICE ECLIPJ2000 <-> J2000 frame rotations and sexagesimal formatting', () => {
    const vEcl: [number, number, number] = [0, 150_000_000, 0];
    const vEq = eclipJ2000ToJ2000Vec(vEcl);
    const cosEps = Math.cos((J2000_OBLIQUITY_DEG * Math.PI) / 180);
    const sinEps = Math.sin((J2000_OBLIQUITY_DEG * Math.PI) / 180);

    expect(vEq[0]).toBeCloseTo(0, 6);
    expect(vEq[1]).toBeCloseTo(150_000_000 * cosEps, 2);
    expect(vEq[2]).toBeCloseTo(150_000_000 * sinEps, 2);

    const roundTrip = j2000ToEclipJ2000Vec(vEq);
    expect(roundTrip[0]).toBeCloseTo(vEcl[0], 6);
    expect(roundTrip[1]).toBeCloseTo(vEcl[1], 6);
    expect(roundTrip[2]).toBeCloseTo(vEcl[2], 6);

    const stateCheck = transformStateFrame(
      { positionKm: [1e8, 2e7, -5e6], velocityKmS: [12.3, -25.4, 1.1], frame: 'ECLIPJ2000' },
      'J2000',
    );
    const stateBack = transformStateFrame(stateCheck, 'ECLIPJ2000');
    expect(stateBack.positionKm[1]).toBeCloseTo(2e7, 5);
    expect(stateBack.velocityKmS[1]).toBeCloseTo(-25.4, 9);

    expect(formatRightAscensionHms(90)).toBe('06h 00m 00.0s');
    expect(formatDeclinationDms(-23.5)).toBe(`-23° 30' 00"`);
    expect(computeIauPrimeMeridianDeg('earth', 0, 23.9345)).toBeCloseTo(190.147, 3);
  });

  it('parses NASA JPL Horizons VECTORS output and interpolates via Cubic Hermite splines', () => {
    const url = buildHorizonsVectorsQueryUrl({
      naifId: 399,
      centerNaifId: 10,
      startIsoUtc: '2026-12-01',
      stopIsoUtc: '2026-12-03',
      frame: 'ECLIPJ2000',
    });
    expect(url).toContain('COMMAND=%27399%27');
    expect(url).toContain('EPHEM_TYPE=VECTORS');

    const sampleHorizonsCsv = `
*******************************************************************************
$$SOE
2461375.500000000, A.D. 2026-Dec-01 00:00:00.0000,  5.210000000000E+07,  1.380000000000E+08, -6.500000000000E+03, -2.810000000000E+01,  1.050000000000E+01,  4.000000000000E-04
2461376.500000000, A.D. 2026-Dec-02 00:00:00.0000,  4.967200000000E+07,  1.389070000000E+08, -6.465000000000E+03, -2.830000000000E+01,  9.980000000000E+00,  4.100000000000E-04
$$EOE
*******************************************************************************
`;
    const parsed = parseHorizonsVectorsOutput(sampleHorizonsCsv, 'ECLIPJ2000', 'KM-S');
    expect(parsed).toHaveLength(2);
    expect(parsed[0].positionKm[0]).toBeCloseTo(5.21e7, 1);

    const customEngine = new ScientificEphemerisEngine();
    customEngine.horizonsProvider.registerTable({
      bodyId: 'earth',
      naifId: 399,
      centerNaifId: 10,
      frame: 'ECLIPJ2000',
      samples: parsed,
    });

    // Evaluate exactly at midpoint JD 2461376.0 (daysSinceJ2000 = 2461376.0 - 2451545.0 = 9831.0)
    const eph = customEngine.computeSystemState(CORE_SOLAR_SYSTEM_BODIES, {
      epochMs: 0,
      jdUtc: 2461376.0,
      mjdUtc: 0,
      deltaTSeconds: 0,
      jdTt: 2461376.0,
      jdTdb: 2461376.0,
      daysSinceJ2000Tdb: 2461376.0 - 2451545.0,
      julianCenturiesTdb: 0,
      isoUtc: '',
      utcParts: { year: 2026, month: 12, day: 1, hour: 12, minute: 0, second: 0 },
    });

    const earth = eph.get('earth')!;
    expect(earth.ephemerisSource).toBe('JPL-HORIZONS-HERMITE');
    expect(earth.stateVector.positionKm[0]).toBeGreaterThan(4.96e7);
    expect(earth.stateVector.positionKm[0]).toBeLessThan(5.21e7);
  });
});
