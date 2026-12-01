import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../../engine/controls/CameraRig';
import { CORE_SOLAR_SYSTEM_BODIES } from '../catalog';
import {
  AU_IN_KM,
  EARTH_RADIUS_KM,
  kmToSceneDistance,
  kmToSceneRadius,
  sceneDistanceToApproxKm,
} from '../constants';
import { computeIauPrimeMeridianDeg } from '../frames';
import { buildSatelliteScaleContext } from '../solarSystemGenerator';

describe('Scientifically Accurate Scaling Systems & Navigation Continuity', () => {
  const byId = new Map(CORE_SOLAR_SYSTEM_BODIES.map((b) => [b.id, b]));

  it('maintains real planetary diameters, orbital distances, axial tilts, and rotation periods', () => {
    const mercury = byId.get('mercury')!;
    const venus = byId.get('venus')!;
    const earth = byId.get('earth')!;
    const mars = byId.get('mars')!;
    const jupiter = byId.get('jupiter')!;
    const saturn = byId.get('saturn')!;
    const uranus = byId.get('uranus')!;
    const neptune = byId.get('neptune')!;

    // Real physical diameters (2 * volumetric mean radius in km)
    expect(earth.physical.radiusKm * 2).toBeCloseTo(12_742, 0);
    expect(jupiter.physical.radiusKm * 2).toBeCloseTo(139_822, 0);
    expect(saturn.physical.radiusKm * 2).toBeCloseTo(116_464, 0);

    // Real orbital distances in AU
    expect(mercury.orbit!.semiMajorAxisKm / AU_IN_KM).toBeCloseTo(0.387, 3);
    expect(earth.orbit!.semiMajorAxisKm / AU_IN_KM).toBeCloseTo(1.0, 4);
    expect(mars.orbit!.semiMajorAxisKm / AU_IN_KM).toBeCloseTo(1.524, 3);
    expect(neptune.orbit!.semiMajorAxisKm / AU_IN_KM).toBeCloseTo(30.11, 2);

    // Real axial obliquities & retrograde vs prograde rotation periods
    expect(earth.physical.axialTiltDeg).toBeCloseTo(23.439, 2);
    expect(venus.physical.axialTiltDeg).toBeCloseTo(177.36, 2);
    expect(venus.physical.rotationPeriodHours).toBeLessThan(0);
    expect(uranus.physical.axialTiltDeg).toBeCloseTo(97.77, 2);
    expect(uranus.physical.rotationPeriodHours).toBeLessThan(0);
    expect(jupiter.physical.rotationPeriodHours).toBeCloseTo(9.925, 2);

    // Prime meridian rate advances smoothly
    const w0 = computeIauPrimeMeridianDeg('earth', 0, earth.physical.rotationPeriodHours);
    const w6h = computeIauPrimeMeridianDeg('earth', 0.25, earth.physical.rotationPeriodHours);
    expect(((w6h - w0 + 360) % 360)).toBeCloseTo(90.246, 1);
  });

  it('provides True Scale, Educational, and Compressed Orbit modes with scientific proportionality', () => {
    const earth = byId.get('earth')!;
    const jupiter = byId.get('jupiter')!;
    const saturn = byId.get('saturn')!;
    const neptune = byId.get('neptune')!;
    const mimas = byId.get('mimas')!;

    // 1. True Scale Mode: 1:1 physical distance AND diameter ratios
    const rEarthTrue = kmToSceneRadius(earth.physical.radiusKm, 'true_scale', earth.category);
    const rJupTrue = kmToSceneRadius(jupiter.physical.radiusKm, 'true_scale', jupiter.category);
    const dEarthTrue = kmToSceneDistance(earth.orbit!.semiMajorAxisKm, 'true_scale', false);
    const dNepTrue = kmToSceneDistance(neptune.orbit!.semiMajorAxisKm, 'true_scale', false);

    expect(rJupTrue / rEarthTrue).toBeCloseTo(jupiter.physical.radiusKm / EARTH_RADIUS_KM, 4);
    expect(dNepTrue / dEarthTrue).toBeCloseTo(
      neptune.orbit!.semiMajorAxisKm / earth.orbit!.semiMajorAxisKm,
      4,
    );
    // Physical diameter-to-distance truth: Earth orbital distance / Earth radius
    expect(dEarthTrue / rEarthTrue).toBeCloseTo(earth.orbit!.semiMajorAxisKm / earth.physical.radiusKm, 2);

    // 2. Educational Mode: linear AU orbital ratios + exact planet-to-planet diameter ratios
    const rEarthEdu = kmToSceneRadius(earth.physical.radiusKm, 'educational', earth.category);
    const rJupEdu = kmToSceneRadius(jupiter.physical.radiusKm, 'educational', jupiter.category);
    const dEarthEdu = kmToSceneDistance(earth.orbit!.semiMajorAxisKm, 'educational', false);
    const dNepEdu = kmToSceneDistance(neptune.orbit!.semiMajorAxisKm, 'educational', false);

    expect(rJupEdu / rEarthEdu).toBeCloseTo(jupiter.physical.radiusKm / EARTH_RADIUS_KM, 4);
    expect(dNepEdu / dEarthEdu).toBeCloseTo(
      neptune.orbit!.semiMajorAxisKm / earth.orbit!.semiMajorAxisKm,
      4,
    );
    expect(dNepEdu).toBeLessThan(1500);

    // 3. Compressed Orbit Mode: nonlinear compact overview keeping inner moons clear of rings
    const dEarthComp = kmToSceneDistance(earth.orbit!.semiMajorAxisKm, 'compressed', false);
    const dNepComp = kmToSceneDistance(neptune.orbit!.semiMajorAxisKm, 'compressed', false);
    expect(dEarthComp).toBeGreaterThan(30);
    expect(dNepComp).toBeLessThan(350);

    const satCtxComp = buildSatelliteScaleContext(mimas, saturn, 'compressed');
    const mimasCompDist = kmToSceneDistance(mimas.orbit!.semiMajorAxisKm, 'compressed', true, satCtxComp);
    expect(mimasCompDist).toBeGreaterThan(satCtxComp!.parentSceneRadius * saturn.rings!.outerRadiusRatio);

    // Reverse telemetry conversion agrees across modes
    expect(sceneDistanceToApproxKm(dEarthTrue, 'true_scale')).toBeCloseTo(earth.orbit!.semiMajorAxisKm, 0);
    expect(sceneDistanceToApproxKm(dEarthEdu, 'educational')).toBeCloseTo(earth.orbit!.semiMajorAxisKm, 0);
  });

  it('preserves relative camera framing and smooth navigation bounds when switching scale modes', () => {
    const dom = document.createElement('div');
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.0002, 600_000);
    const rig = new CameraRig(camera, dom);

    const rComp = kmToSceneRadius(EARTH_RADIUS_KM, 'compressed', 'terrestrial');
    const rTrue = kmToSceneRadius(EARTH_RADIUS_KM, 'true_scale', 'terrestrial');

    const earthCompPos = new THREE.Vector3(52, 0, 0);
    rig.flyTo('earth', {
      targetPosition: earthCompPos,
      cameraPosition: new THREE.Vector3(52, 0, rComp * 4.5),
      minDistance: rComp * 1.32,
    });
    // Jump directly to settled offset before scale transition
    rig.reanchorForScaleTransition({
      targetWorldPos: earthCompPos,
      nextOffset: new THREE.Vector3(0, 0, rComp * 4.5),
      minDistance: rComp * 1.32,
    });

    const initialRatio = rig.getDistanceToTarget() / rComp;
    expect(initialRatio).toBeCloseTo(4.5, 4);

    // Transition seamlessly to True Scale Earth at (1496, 0, 0) preserving framing ratio
    const offsetDir = rig.getOffsetVector().normalize();
    const earthTruePos = new THREE.Vector3(
      kmToSceneDistance(AU_IN_KM, 'true_scale', false),
      0,
      0,
    );
    rig.reanchorForScaleTransition({
      targetWorldPos: earthTruePos,
      nextOffset: offsetDir.multiplyScalar(initialRatio * rTrue),
      minDistance: Math.max(rTrue * 1.32, 0.0004),
    });

    expect(rig.controls.target.distanceTo(earthTruePos)).toBeCloseTo(0, 5);
    expect(rig.getDistanceToTarget() / rTrue).toBeCloseTo(4.5, 3);
    expect(rig.controls.minDistance).toBeLessThan(rTrue * 1.4);

    rig.dispose();
  });
});
