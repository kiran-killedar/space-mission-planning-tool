import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CORE_SOLAR_SYSTEM_BODIES, createFuturePlanetDescriptor } from '../../astronomy/catalog';
import { SelectionManager } from '../interaction/SelectionManager';
import { LabelProjector } from '../labels/LabelProjector';
import {
  BodyRendererRegistry,
  createDefaultBodyRendererRegistry,
  type IBodyRenderer,
} from '../renderers/BodyRendererRegistry';

describe('3D Engine Modular Subsystems', () => {
  it('supports default planetary renderers and custom future renderer extensions', () => {
    const registry = createDefaultBodyRendererRegistry();
    expect(registry.has('star')).toBe(true);
    expect(registry.has('earth_like')).toBe(true);
    expect(registry.has('gas_giant')).toBe(true);
    expect(registry.has('lunar')).toBe(true);
    expect(registry.has('spacecraft')).toBe(true);

    const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
    const saturn = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'saturn')!;
    const earthInst = registry.createInstance(earth, 1.5);
    const saturnInst = registry.createInstance(saturn, 3.2);

    expect(earthInst.atmosphereMesh).toBeDefined();
    expect(saturnInst.ringMaterial).toBeDefined();

    earthInst.setVisualRadius(2.0);
    expect(earthInst.visualRadius).toBe(2.0);

    earthInst.dispose();
    saturnInst.dispose();

    // Register a custom future exoplanet renderer plugin
    const customRenderer: IBodyRenderer = {
      kind: 'lava_exoplanet',
      createInstance: (body, radius) => {
        const rootGroup = new THREE.Group();
        const tiltGroup = new THREE.Group();
        const spinGroup = new THREE.Group();
        const hitMesh = new THREE.Mesh(
          new THREE.SphereGeometry(radius, 8, 8),
          new THREE.MeshBasicMaterial(),
        );
        return {
          bodyId: body.id,
          rootGroup,
          tiltGroup,
          spinGroup,
          hitMesh,
          visualRadius: radius,
          setVisualRadius: () => {},
          updateFrame: () => {},
          dispose: () => {
            hitMesh.geometry.dispose();
            (hitMesh.material as THREE.Material).dispose();
          },
        };
      },
    };

    registry.register(customRenderer);
    expect(registry.has('lava_exoplanet')).toBe(true);

    const lavaWorld = createFuturePlanetDescriptor({
      id: 'mustafar',
      name: 'Mustafar',
      semiMajorAxisAu: 0.4,
      radiusKm: 5200,
      orbitalPeriodDays: 95,
      renderKind: 'lava_exoplanet',
    });
    const lavaInst = registry.createInstance(lavaWorld, 1.2);
    expect(lavaInst.bodyId).toBe('mustafar');
    lavaInst.dispose();
  });

  it('projects 3D coordinates to 2D labels, culls behind camera, and avoids collisions', () => {
    const projector = new LabelProjector();
    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 1000);
    camera.position.set(0, 0, 100);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const sun = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'sun')!;
    const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
    const mars = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mars')!;

    const labels = projector.project({
      inputs: [
        {
          body: sun,
          worldPosition: new THREE.Vector3(0, 0, 0),
          visualRadius: 7.5,
          heliocentricOrParentDistanceKm: 0,
        },
        {
          body: earth,
          // Identical screen position as Sun -> should be filtered out by collision resolver
          worldPosition: new THREE.Vector3(0, 0, 10),
          visualRadius: 1.5,
          heliocentricOrParentDistanceKm: 149_597_870,
        },
        {
          body: mars,
          // Behind camera -> should be culled
          worldPosition: new THREE.Vector3(0, 0, 140),
          visualRadius: 1.1,
          heliocentricOrParentDistanceKm: 227_900_000,
        },
      ],
      camera,
      cameraTargetId: 'sun',
      selectedBodyId: 'sun',
      hoveredBodyId: null,
      viewportWidth: 1280,
      viewportHeight: 720,
      enabled: true,
    });

    expect(labels.map((l) => l.id)).toEqual(['sun']);
    expect(labels[0].screenX).toBeCloseTo(640, 1);
  });

  it('picks bodies via screen-space fallback and raycast', () => {
    const picker = new SelectionManager();
    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 1000);
    camera.position.set(0, 0, 100);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const geo = new THREE.SphereGeometry(1, 8, 8);
    const mat = new THREE.MeshBasicMaterial();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.bodyId = 'earth';
    mesh.updateMatrixWorld();

    const rect = {
      left: 0,
      top: 0,
      width: 1280,
      height: 720,
      right: 1280,
      bottom: 720,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;

    const hitId = picker.pickBody(640, 360, rect, camera, [
      { bodyId: 'earth', hitMesh: mesh, worldPosition: new THREE.Vector3(0, 0, 0) },
    ]);
    expect(hitId).toBe('earth');

    const missId = picker.pickBody(100, 100, rect, camera, [
      { bodyId: 'earth', hitMesh: mesh, worldPosition: new THREE.Vector3(0, 0, 0) },
    ]);
    expect(missId).toBeNull();

    geo.dispose();
    mat.dispose();
  });
});

// Ensure BodyRendererRegistry type is exported and usable directly
void (BodyRendererRegistry);
