import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../controls/CameraRig';

describe('Advanced Astronomical Camera System', () => {
  const makeRig = () => {
    const dom = document.createElement('div');
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.0002, 600_000);
    const rig = new CameraRig(camera, dom);
    return { rig, camera };
  };

  it('tracks moving orbital bodies in Orbit mode and honors Focus Tracking lock', () => {
    const { rig, camera } = makeRig();
    const bodyPos = new THREE.Vector3(50, 0, 0);
    rig.reanchorForScaleTransition({
      targetWorldPos: bodyPos,
      nextOffset: new THREE.Vector3(0, 2, 6),
      minDistance: 0.5,
    });

    // Focus Tracking ON -> camera translates with moving planet
    rig.setFocusTracking(true);
    bodyPos.set(55, 0, 2);
    rig.update(0.016, bodyPos);
    expect(rig.controls.target.x).toBeCloseTo(55, 2);
    expect(camera.position.x).toBeCloseTo(55, 2);

    // Focus Tracking OFF -> camera holds inertial coordinates as body moves past
    rig.setFocusTracking(false);
    bodyPos.set(70, 0, 10);
    rig.update(0.016, bodyPos);
    expect(rig.controls.target.x).toBeCloseTo(55, 1);

    rig.dispose();
  });

  it('aligns Follow mode smoothly behind the orbital prograde velocity vector', () => {
    const { rig, camera } = makeRig();
    const pos = new THREE.Vector3(50, 0, 0);
    rig.setMode('follow');
    rig.setFocusTracking(true);
    rig.reanchorForScaleTransition({
      targetWorldPos: pos,
      nextOffset: new THREE.Vector3(0, 0, 8),
      minDistance: 0.5,
    });

    // Simulate planetary motion strictly along +X -> chase camera should swing toward -X behind planet
    for (let step = 1; step <= 45; step++) {
      pos.set(50 + step * 0.4, 0, 0);
      rig.update(0.05, pos);
    }

    const offsetFromPlanet = camera.position.clone().sub(pos);
    expect(offsetFromPlanet.x).toBeLessThan(-2.5);
    expect(offsetFromPlanet.y).toBeGreaterThan(0.5);

    rig.dispose();
  });

  it('locks Surface Observer zenith to rotating body surface coordinates and handles 6-DOF Free flight', () => {
    const { rig, camera } = makeRig();

    // Deploy surface observer at equator (0 deg lat, 0 deg lon) on a spun planet
    rig.setMode('surface');
    const planetPos = new THREE.Vector3(100, 0, 0);
    const spinQuat0 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
    rig.update(0.016, planetPos, {
      bodyWorldPos: planetPos,
      bodyWorldQuaternion: spinQuat0,
      visualRadius: 2.0,
      latDeg: 0,
      lonDeg: 0,
      azimuthDeg: 90,
      elevationDeg: 15,
    });

    expect(camera.position.x).toBeCloseTo(102.036, 2);
    expect(camera.up.x).toBeCloseTo(1, 3);
    expect(camera.up.y).toBeCloseTo(0, 3);

    // Rotate planet 90 deg around Y -> surface observer & zenith rotate with the surface!
    const spinQuat90 = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      Math.PI / 2,
    );
    rig.update(0.016, planetPos, {
      bodyWorldPos: planetPos,
      bodyWorldQuaternion: spinQuat90,
      visualRadius: 2.0,
      latDeg: 0,
      lonDeg: 0,
      azimuthDeg: 90,
      elevationDeg: 15,
    });

    expect(camera.position.z).toBeCloseTo(-2.036, 2);
    expect(camera.up.z).toBeCloseTo(-1, 3);

    // Free Camera 6-DOF flight with forward thrust + damping
    rig.setMode('free');
    rig.setFocusTracking(false);
    rig.reanchorForScaleTransition({
      targetWorldPos: new THREE.Vector3(0, 0, 0),
      nextOffset: new THREE.Vector3(0, 0, 40),
      minDistance: 0.5,
    });
    const startZ = camera.position.z;
    rig.setFlightKey('KeyW', true);
    for (let i = 0; i < 15; i++) rig.update(0.03);
    rig.setFlightKey('KeyW', false);
    const afterThrustZ = camera.position.z;
    expect(afterThrustZ).toBeLessThan(startZ - 2);

    const view = rig.captureViewState(1.42);
    expect(view.distanceInRadii).toBeGreaterThan(10);

    rig.dispose();
  });

  it('executes curved Cinematic Fly-To transitions with mid-arc lift and clean arrival', () => {
    const { rig, camera } = makeRig();
    const startTarget = new THREE.Vector3(-40, 0, 0);
    rig.reanchorForScaleTransition({
      targetWorldPos: startTarget,
      nextOffset: new THREE.Vector3(0, 0, 10),
      minDistance: 0.5,
    });

    const destTarget = new THREE.Vector3(120, 0, 0);
    const destCam = new THREE.Vector3(120, 4, 12);
    rig.flyTo('saturn', {
      targetPosition: destTarget,
      cameraPosition: destCam,
      minDistance: 1.0,
      durationSec: 1.0,
      cinematicArc: true,
    });

    expect(rig.isTransitioning()).toBe(true);
    // Advance to midpoint (~0.5s): mid-arc lift pushes Y cleanly above endpoints
    for (let i = 0; i < 10; i++) rig.update(0.05, destTarget);
    expect(camera.position.y).toBeGreaterThan(12);

    // Complete transition cleanly onto exact destination
    for (let i = 0; i < 12; i++) rig.update(0.05, destTarget);
    expect(rig.isTransitioning()).toBe(false);
    expect(camera.position.distanceTo(destCam)).toBeLessThan(0.01);
    expect(rig.controls.target.distanceTo(destTarget)).toBeLessThan(0.01);

    rig.dispose();
  });
});
