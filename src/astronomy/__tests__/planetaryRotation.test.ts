import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createDefaultBodyRendererRegistry } from '../../engine/renderers/BodyRendererRegistry';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import { DEG_TO_RAD } from '../constants';
import { ScientificEphemerisEngine } from '../ephemerisEngine';
import {
  SOLAR_CONSTANT_WM2,
  computeLocalSpinAngleRad,
  computePlanetaryIlluminationState,
  getSpinAxisWorldYUp,
} from '../planetaryRotation';
import { computeAstronomicalTimeSnapshot } from '../timeEngine';

describe('Planetary Rotation Simulation, Axial Tilt, Terminator & Seasons', () => {
  const engine = new ScientificEphemerisEngine();
  const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
  const venus = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'venus')!;
  const uranus = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'uranus')!;
  const mars = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mars')!;
  const mercury = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mercury')!;
  const jupiter = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'jupiter')!;

  it('validates real IAU axial obliquities and prograde/retrograde rotation periods', () => {
    const earthIllumJ2000 = computePlanetaryIlluminationState(
      earth,
      [0, 0, -1],
      [0, 0, 0],
      0,
    );
    expect(earthIllumJ2000.eclipticObliquityDeg).toBeCloseTo(23.439, 1);

    const uranusIllum = computePlanetaryIlluminationState(
      uranus,
      [0, 0, -1],
      [0, 0, 0],
      0,
    );
    expect(uranusIllum.eclipticObliquityDeg).toBeCloseTo(97.72, 0);

    // Over 6 hours, Jupiter (~9.925h period) rotates > 210 deg, Earth rotates ~90.25 deg, Venus rotates slowly retrograde
    const t0 = 0;
    const t6h = 0.25;
    const earthSpin0 = computeLocalSpinAngleRad(earth, t0);
    const earthSpin6h = computeLocalSpinAngleRad(earth, t6h);
    const earthDeltaDeg = (((earthSpin6h - earthSpin0) / DEG_TO_RAD) % 360 + 360) % 360;
    expect(earthDeltaDeg).toBeCloseTo(90.246, 1);

    const jupDeltaRad = computeLocalSpinAngleRad(jupiter, 0.1) - computeLocalSpinAngleRad(jupiter, 0);
    expect(Math.abs(jupDeltaRad / DEG_TO_RAD)).toBeGreaterThan(80);

    // Venus W1 coefficient is negative (-1.481 deg/day)
    const venusDeltaDeg =
      (computeLocalSpinAngleRad(venus, 1) - computeLocalSpinAngleRad(venus, 0)) / DEG_TO_RAD;
    expect(venusDeltaDeg).toBeLessThan(0);
  });

  it('computes exact solstices, equinoxes, seasonal L_s, and inverse-square solar flux', () => {
    const computeIllumAtUtc = (iso: string, target = earth) => {
      const snap = computeAstronomicalTimeSnapshot(Date.parse(iso));
      const sys = engine.computeSystemState(CORE_SOLAR_SYSTEM_BODIES, snap);
      return computePlanetaryIlluminationState(
        target,
        sys.get(target.id)!.heliocentricPositionKm,
        sys.get('sun')!.heliocentricPositionKm,
        snap.daysSinceJ2000Tdb,
        sys.get('earth')!.heliocentricPositionKm,
      );
    };

    // Earth June Solstice (~2026-06-21 18:00Z, L_s >= 90 deg): subsolar lat ~ +23.44 deg, North Polar Day
    const juneSolstice = computeIllumAtUtc('2026-06-21T18:00:00Z');
    expect(juneSolstice.subsolarLatitudeDeg).toBeCloseTo(23.44, 0);
    expect(juneSolstice.solarLongitudeLsDeg).toBeCloseTo(90, 0);
    expect(juneSolstice.polarIllumination).toBe('North Polar Day');
    expect(juneSolstice.seasonLabel).toMatch(/Northern Summer/i);

    // Earth December Solstice (~2026-12-21): subsolar lat ~ -23.44 deg, South Polar Day
    const decSolstice = computeIllumAtUtc('2026-12-21T20:50:00Z');
    expect(decSolstice.subsolarLatitudeDeg).toBeCloseTo(-23.44, 0);
    expect(decSolstice.solarLongitudeLsDeg).toBeCloseTo(270, 0);
    expect(decSolstice.polarIllumination).toBe('South Polar Day');

    const northernWinter = computeIllumAtUtc('2026-12-28T12:00:00Z');
    expect(northernWinter.seasonLabel).toMatch(/Northern Winter/i);
    expect(northernWinter.polarIllumination).toBe('South Polar Day');

    // Earth Equinoxes (~2026-03-20 & 2026-09-23): subsolar lat near 0 deg
    const vernalEq = computeIllumAtUtc('2026-03-20T14:46:00Z');
    expect(Math.abs(vernalEq.subsolarLatitudeDeg)).toBeLessThan(0.6);

    // Dynamic diurnal terminator rotation: 12 hours later, subsolar longitude shifts ~180 deg
    const noon = computeIllumAtUtc('2026-06-21T12:00:00Z');
    const midnight = computeIllumAtUtc('2026-06-22T00:00:00Z');
    const rawShift =
      (((midnight.subsolarLongitudeDeg - noon.subsolarLongitudeDeg) % 360) + 360) % 360;
    expect(Math.abs(rawShift - 180)).toBeLessThan(2.0);

    // Inverse-square solar flux validation
    expect(juneSolstice.solarIrradianceWm2).toBeCloseTo(SOLAR_CONSTANT_WM2 / (1.016 ** 2), -1);
    const marsIllum = computeIllumAtUtc('2026-06-21T12:00:00Z', mars);
    const mercIllum = computeIllumAtUtc('2026-06-21T12:00:00Z', mercury);
    expect(mercIllum.solarIrradianceWm2).toBeGreaterThan(6_000);
    expect(marsIllum.solarIrradianceWm2).toBeLessThan(800);
  });

  it('updates 3D planet tilt quaternion, spin angle, and seasonal shader uniforms dynamically over time', () => {
    const reg = createDefaultBodyRendererRegistry();
    const earthInst = reg.createInstance(earth, 1.42);
    const sunPos = new THREE.Vector3(0, 0, 0);

    // Check tiltGroup +Y local axis matches true Earth world spin pole
    const localPole = new THREE.Vector3(0, 1, 0).applyQuaternion(earthInst.tiltGroup.quaternion);
    const expectedPole = getSpinAxisWorldYUp(earth);
    expect(localPole.x).toBeCloseTo(expectedPole[0], 4);
    expect(localPole.y).toBeCloseTo(expectedPole[1], 4);
    expect(localPole.z).toBeCloseTo(expectedPole[2], 4);

    // Update at June Solstice -> positive uSolarDeclinationSin
    earthInst.updateFrame({
      sunPosition: sunPos,
      elapsedSec: 1.0,
      spinAngleRad: computeLocalSpinAngleRad(earth, 9668),
      simDaysSinceJ2000: 9668,
      solarDeclinationSin: Math.sin(23.44 * DEG_TO_RAD),
      solarIrradianceWm2: 1320,
      showAtmospheres: true,
      showLunarHexGrid: false,
      showMissionSites: true,
    });
    expect(earthInst.surfaceMaterial?.uniforms.uSolarDeclinationSin.value).toBeGreaterThan(0.39);
    expect(earthInst.surfaceMaterial?.uniforms.uSimDays.value).toBe(9668);

    // Update at December Solstice -> negative uSolarDeclinationSin
    earthInst.updateFrame({
      sunPosition: sunPos,
      elapsedSec: 2.0,
      spinAngleRad: computeLocalSpinAngleRad(earth, 9851),
      simDaysSinceJ2000: 9851,
      solarDeclinationSin: Math.sin(-23.44 * DEG_TO_RAD),
      solarIrradianceWm2: 1407,
      showAtmospheres: true,
      showLunarHexGrid: false,
      showMissionSites: true,
    });
    expect(earthInst.surfaceMaterial?.uniforms.uSolarDeclinationSin.value).toBeLessThan(-0.39);

    earthInst.dispose();
  });
});
