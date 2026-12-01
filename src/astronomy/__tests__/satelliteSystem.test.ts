import { describe, expect, it } from 'vitest';
import { CelestialDatabase } from '../CelestialDatabase';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { ScientificEphemerisEngine } from '../ephemerisEngine';
import {
  analyzeSatelliteDynamics,
  computeKeplerianPeriodDays,
  createFutureMoonDescriptor,
} from '../satelliteSystem';
import { computeInstantaneousInclinationDeg } from '../solarSystemGenerator';

describe('Planetary Satellite System & Orbital Accuracy Validation', () => {
  const db = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
  const engine = new ScientificEphemerisEngine();

  it('populates confirmed natural satellites for Earth, Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto', () => {
    const requiredHosts = [
      { id: 'earth', minMoons: 1 },
      { id: 'mars', minMoons: 2 },
      { id: 'jupiter', minMoons: 12 },
      { id: 'saturn', minMoons: 18 },
      { id: 'uranus', minMoons: 18 },
      { id: 'neptune', minMoons: 12 },
      { id: 'pluto', minMoons: 5 },
    ];

    for (const host of requiredHosts) {
      const moons = db.getChildren(host.id).filter((b) => b.category === 'moon');
      expect(moons.length).toBeGreaterThanOrEqual(host.minMoons);
    }

    expect(db.getChildren('pluto').map((m) => m.id)).toEqual(
      expect.arrayContaining(['charon', 'styx', 'nix', 'kerberos', 'hydra']),
    );
  });

  it('validates Keplerian orbital periods and Hill Sphere stability across all satellites', () => {
    const allMoons = db
      .getAll()
      .filter((b) => b.category === 'moon' && b.parentId !== null);

    const charon = db.getById('charon')!;
    const pluto = db.getById('pluto')!;

    for (const moon of allMoons) {
      const host = db.getById(moon.parentId!)!;
      const dynamics = analyzeSatelliteDynamics(moon, host);

      // Every natural satellite must orbit strictly within its host Hill Sphere
      expect(dynamics.hillSphereFraction).toBeGreaterThan(0);
      expect(dynamics.hillSphereFraction).toBeLessThan(0.65);

      if (host.id === 'pluto' && moon.id !== 'charon') {
        // Circumbinary Pluto moons orbit the combined Pluto + Charon mass
        const binaryExpected = computeKeplerianPeriodDays(
          moon.orbit!.semiMajorAxisKm,
          pluto.physical.massKg + charon.physical.massKg,
          moon.physical.massKg,
        );
        const relErr =
          Math.abs(moon.orbit!.orbitalPeriodDays - binaryExpected) /
          moon.orbit!.orbitalPeriodDays;
        expect(relErr).toBeLessThan(0.02);
      } else if (
        moon.orbit!.referencePlane === 'parent_equator' ||
        moon.id === 'moon' ||
        moon.id === 'nereid'
      ) {
        // Prograde regular & major satellites match Kepler's 3rd law within 2.5%
        expect(dynamics.periodAgreementPercent).toBeGreaterThan(97.5);
      }
    }
  });

  it('reproduces Galilean Laplace resonance, retrograde orbits, and Uranus 98-deg equatorial tilt', () => {
    const io = db.getById('io')!;
    const europa = db.getById('europa')!;
    const ganymede = db.getById('ganymede')!;

    expect(europa.orbit!.orbitalPeriodDays / io.orbit!.orbitalPeriodDays).toBeCloseTo(2.007, 2);
    expect(ganymede.orbit!.orbitalPeriodDays / europa.orbit!.orbitalPeriodDays).toBeCloseTo(
      2.015,
      2,
    );

    const neptune = db.getById('neptune')!;
    const triton = db.getById('triton')!;
    expect(analyzeSatelliteDynamics(triton, neptune).isRetrograde).toBe(true);

    const eph = engine.computeSystemState(
      CORE_SOLAR_SYSTEM_BODIES,
      Date.UTC(2026, 11, 1, 0, 0, 0),
    );
    const miranda = eph.get('miranda')!;
    const mirandaEclipInc = computeInstantaneousInclinationDeg(
      miranda.localPositionKm,
      miranda.localVelocityKmS,
    );
    // Uranus's 97.77-deg obliquity places Miranda nearly perpendicular to the ecliptic plane
    expect(mirandaEclipInc).toBeGreaterThan(80);
    expect(mirandaEclipInc).toBeLessThan(115);
  });

  it('supports automatic future moon creation with derived Keplerian period and physical stats', () => {
    const saturn = db.getById('saturn')!;
    const futureMoon = createFutureMoonDescriptor(
      {
        name: 'S/2026 S 99',
        parentId: 'saturn',
        semiMajorAxisKm: 750_000,
        radiusKm: 35,
        eccentricity: 0.02,
        inclinationDeg: 0.8,
      },
      saturn,
    );

    const regDb = new CelestialDatabase(CORE_SOLAR_SYSTEM_BODIES);
    regDb.upsert(futureMoon);
    expect(regDb.getById(futureMoon.id)?.classification).toBe('Natural Satellite');

    const dynamics = analyzeSatelliteDynamics(futureMoon, saturn);
    expect(dynamics.periodAgreementPercent).toBeCloseTo(100, 3);
    expect(dynamics.isRetrograde).toBe(false);
    expect(dynamics.hillSphereFraction).toBeLessThan(0.05);
  });
});
