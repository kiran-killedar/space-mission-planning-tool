import * as THREE from 'three';
import { DEG_TO_RAD } from '../../astronomy/constants';
import { getSpinAxisWorldYUp } from '../../astronomy/planetaryRotation';
import type { BodyRenderKind, CelestialBodyDescriptor } from '../../types/astronomy';
import { GlobeGeometryPool, type LodTier } from '../rendering/LodManager';
import { createAtmosphereMaterial } from '../shaders/atmosphereShader';
import { createCloudLayerMaterial } from '../shaders/cloudLayerShader';
import { createPlanetSurfaceMaterial } from '../shaders/planetSurfaceShader';
import { createRingMaterial } from '../shaders/ringShader';
import { createSunMaterials } from '../shaders/sunShader';

export interface LodApplyParams {
  lodTier: LodTier;
  surfaceGeometry?: THREE.SphereGeometry;
  atmosphereGeometry?: THREE.SphereGeometry;
  surfaceTexture?: THREE.DataTexture | null;
  enableClouds: boolean;
  enableAtmosphere: boolean;
}

export interface BodyRenderInstance {
  bodyId: string;
  /** Root group placed at the body's world position in scene space. */
  rootGroup: THREE.Group;
  /** Axial-tilted group containing spinning surface & clouds. */
  tiltGroup: THREE.Group;
  /** Spinning surface mesh group. */
  spinGroup: THREE.Group;
  /** Invisible generous bounding sphere for reliable raycast selection. */
  hitMesh: THREE.Mesh;
  /** Optional surface shader material for updating time/sun/hex uniforms. */
  surfaceMaterial?: THREE.ShaderMaterial;
  /** Optional atmosphere mesh & material. */
  atmosphereMesh?: THREE.Mesh;
  atmosphereMaterial?: THREE.ShaderMaterial;
  /** Optional dedicated volumetric-style cloud deck mesh & material. */
  cloudMesh?: THREE.Mesh;
  cloudMaterial?: THREE.ShaderMaterial;
  /** Optional ring material for sun/planet shadow updates. */
  ringMaterial?: THREE.ShaderMaterial;
  /** Optional solar corona/photosphere materials. */
  sunMaterials?: {
    photosphere: THREE.ShaderMaterial;
    corona: THREE.ShaderMaterial;
  };
  /** Optional mission site marker group for surface beacons. */
  missionSiteGroup?: THREE.Group;
  /** Current active LOD tier (0 = closest ultra detail .. 3 = distant proxy). */
  currentLodTier?: LodTier;
  /** Current visual radius in scene units. */
  visualRadius: number;
  /** Updates geometry scale when switching scale modes. */
  setVisualRadius: (radius: number) => void;
  /** Updates geometry, texture mip, shader LOD, and cloud/atmosphere visibility. */
  setLodState?: (params: LodApplyParams) => void;
  /** Updates frame uniforms (solar position, time, layer flags). */
  updateFrame: (params: {
    sunPosition: THREE.Vector3;
    elapsedSec: number;
    spinAngleRad: number;
    simDaysSinceJ2000?: number;
    solarDeclinationSin?: number;
    solarIrradianceWm2?: number;
    showAtmospheres: boolean;
    showLunarHexGrid: boolean;
    showMissionSites: boolean;
  }) => void;
  /** Disposes all geometries and materials owned by this instance. */
  dispose: () => void;
}

export interface IBodyRenderer {
  readonly kind: BodyRenderKind;
  createInstance(body: CelestialBodyDescriptor, initialRadius: number): BodyRenderInstance;
}

/**
 * Converts planetographic lat/lon (degrees) onto a unit sphere in local coordinates.
 */
export function latLonToVector3(latDeg: number, lonDeg: number, radius: number): THREE.Vector3 {
  const lat = latDeg * DEG_TO_RAD;
  const lon = lonDeg * DEG_TO_RAD;
  return new THREE.Vector3(
    radius * Math.cos(lat) * Math.cos(lon),
    radius * Math.sin(lat),
    radius * Math.cos(lat) * Math.sin(lon),
  );
}

class StarBodyRenderer implements IBodyRenderer {
  public readonly kind: BodyRenderKind = 'star';
  private readonly geometryPool: GlobeGeometryPool;

  constructor(geometryPool: GlobeGeometryPool) {
    this.geometryPool = geometryPool;
  }

  public createInstance(body: CelestialBodyDescriptor, initialRadius: number): BodyRenderInstance {
    const rootGroup = new THREE.Group();
    rootGroup.name = `body-${body.id}`;
    const tiltGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    const spinAxis = getSpinAxisWorldYUp(body);
    tiltGroup.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(spinAxis[0], spinAxis[1], spinAxis[2]),
    );
    rootGroup.add(tiltGroup);
    tiltGroup.add(spinGroup);

    const sphereGeo = this.geometryPool.getSphereGeometry(1);
    const sunMats = createSunMaterials({
      primaryColor: body.surface.primaryColor,
      secondaryColor: body.surface.secondaryColor,
      accentColor: body.surface.accentColor,
    });

    const photosphere = new THREE.Mesh(sphereGeo, sunMats.photosphere);
    photosphere.name = `${body.id}-photosphere`;
    spinGroup.add(photosphere);

    const coronaGeo = new THREE.SphereGeometry(1.42, 48, 48);
    const corona = new THREE.Mesh(coronaGeo, sunMats.corona);
    corona.name = `${body.id}-corona`;
    rootGroup.add(corona);

    const hitGeo = new THREE.SphereGeometry(1.25, 16, 16);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.userData.bodyId = body.id;
    rootGroup.add(hitMesh);

    const applyRadius = (r: number) => {
      photosphere.scale.setScalar(r);
      corona.scale.setScalar(r);
      hitMesh.scale.setScalar(Math.max(r, 0.45));
    };
    applyRadius(initialRadius);

    const instance: BodyRenderInstance = {
      bodyId: body.id,
      rootGroup,
      tiltGroup,
      spinGroup,
      hitMesh,
      sunMaterials: sunMats,
      currentLodTier: 1,
      visualRadius: initialRadius,
      setVisualRadius: (r) => {
        instance.visualRadius = r;
        applyRadius(r);
      },
      setLodState: ({ lodTier, surfaceGeometry }) => {
        instance.currentLodTier = lodTier;
        if (surfaceGeometry && photosphere.geometry !== surfaceGeometry) {
          photosphere.geometry = surfaceGeometry;
        }
      },
      updateFrame: ({ elapsedSec, spinAngleRad }) => {
        sunMats.photosphere.uniforms.uTime.value = elapsedSec;
        spinGroup.rotation.y = spinAngleRad;
      },
      dispose: () => {
        coronaGeo.dispose();
        hitGeo.dispose();
        hitMat.dispose();
        sunMats.photosphere.dispose();
        sunMats.corona.dispose();
      },
    };
    return instance;
  }
}

class PlanetaryBodyRenderer implements IBodyRenderer {
  public readonly kind: BodyRenderKind;
  private readonly geometryPool: GlobeGeometryPool;

  constructor(kind: BodyRenderKind, geometryPool: GlobeGeometryPool) {
    this.kind = kind;
    this.geometryPool = geometryPool;
  }

  public createInstance(body: CelestialBodyDescriptor, initialRadius: number): BodyRenderInstance {
    const rootGroup = new THREE.Group();
    rootGroup.name = `body-${body.id}`;

    const tiltGroup = new THREE.Group();
    const spinAxis = getSpinAxisWorldYUp(body);
    tiltGroup.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(spinAxis[0], spinAxis[1], spinAxis[2]),
    );
    rootGroup.add(tiltGroup);

    const spinGroup = new THREE.Group();
    tiltGroup.add(spinGroup);

    // Subtle polar oblateness for fast-spinning gas giants
    const oblateness =
      body.category === 'gas_giant' ? (body.id === 'saturn' ? 0.905 : 0.94) : 1.0;

    const sphereGeo = this.geometryPool.getSphereGeometry(1);
    const surfaceMaterial = createPlanetSurfaceMaterial(body);
    const surfaceMesh = new THREE.Mesh(sphereGeo, surfaceMaterial);
    surfaceMesh.name = `${body.id}-surface`;
    spinGroup.add(surfaceMesh);

    let cloudMaterial: THREE.ShaderMaterial | undefined;
    let cloudMesh: THREE.Mesh | undefined;
    if (body.surface.cloudCover > 0.05) {
      cloudMaterial = createCloudLayerMaterial(body);
      cloudMesh = new THREE.Mesh(this.geometryPool.getAtmosphereGeometry(1), cloudMaterial);
      cloudMesh.name = `${body.id}-clouds`;
      spinGroup.add(cloudMesh);
    }

    let atmosphereMaterial: THREE.ShaderMaterial | undefined;
    let atmosphereMesh: THREE.Mesh | undefined;
    if (body.atmosphere) {
      atmosphereMaterial = createAtmosphereMaterial(body.atmosphere);
      atmosphereMesh = new THREE.Mesh(
        this.geometryPool.getAtmosphereGeometry(1),
        atmosphereMaterial,
      );
      atmosphereMesh.name = `${body.id}-atmosphere`;
      tiltGroup.add(atmosphereMesh);
    }

    let ringGeo: THREE.RingGeometry | undefined;
    let ringMaterial: THREE.ShaderMaterial | undefined;
    let ringMesh: THREE.Mesh | undefined;
    if (body.rings) {
      ringGeo = new THREE.RingGeometry(
        body.rings.innerRadiusRatio,
        body.rings.outerRadiusRatio,
        128,
        4,
      );
      ringMaterial = createRingMaterial(body.rings, initialRadius);
      ringMesh = new THREE.Mesh(ringGeo, ringMaterial);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.name = `${body.id}-rings`;
      tiltGroup.add(ringMesh);
    }

    let missionSiteGroup: THREE.Group | undefined;
    const disposableExtras: Array<{ dispose: () => void }> = [];
    if (body.missionSites && body.missionSites.length > 0) {
      missionSiteGroup = new THREE.Group();
      missionSiteGroup.name = `${body.id}-mission-sites`;
      const pinGeo = new THREE.SphereGeometry(0.025, 10, 10);
      const pinMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
      const stemGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.14, 6);
      disposableExtras.push(pinGeo, pinMat, stemGeo);

      for (const site of body.missionSites) {
        const normal = latLonToVector3(site.latDeg, site.lonDeg, 1);
        const markerGroup = new THREE.Group();
        const pin = new THREE.Mesh(pinGeo, pinMat);
        pin.position.copy(normal).multiplyScalar(1.015);
        const stem = new THREE.Mesh(stemGeo, pinMat);
        stem.position.copy(normal).multiplyScalar(1.07);
        stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
        markerGroup.add(pin, stem);
        missionSiteGroup.add(markerGroup);
      }
      spinGroup.add(missionSiteGroup);
    }

    const hitGeo = new THREE.SphereGeometry(1.18, 16, 16);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.userData.bodyId = body.id;
    rootGroup.add(hitMesh);

    const applyRadius = (r: number) => {
      surfaceMesh.scale.set(r, r * oblateness, r);
      if (cloudMesh) {
        const cr = r * 1.016;
        cloudMesh.scale.set(cr, cr * oblateness, cr);
      }
      if (atmosphereMesh && body.atmosphere) {
        const ar = r * (1 + body.atmosphere.scaleHeightRatio);
        atmosphereMesh.scale.set(ar, ar * oblateness, ar);
      }
      if (ringMesh && ringMaterial && body.rings) {
        ringMesh.scale.setScalar(r);
        ringMaterial.uniforms.uPlanetRadius.value = r;
        ringMaterial.uniforms.uInnerRadius.value = body.rings.innerRadiusRatio;
        ringMaterial.uniforms.uOuterRadius.value = body.rings.outerRadiusRatio;
      }
      if (missionSiteGroup) {
        missionSiteGroup.scale.setScalar(r);
      }
      hitMesh.scale.setScalar(Math.max(r * 1.18, 0.4));
    };
    applyRadius(initialRadius);

    let lodCloudsEnabled = true;
    let lodAtmosphereEnabled = true;

    const instance: BodyRenderInstance = {
      bodyId: body.id,
      rootGroup,
      tiltGroup,
      spinGroup,
      hitMesh,
      surfaceMaterial,
      atmosphereMesh,
      atmosphereMaterial,
      cloudMesh,
      cloudMaterial,
      ringMaterial,
      missionSiteGroup,
      currentLodTier: 1,
      visualRadius: initialRadius,
      setVisualRadius: (r) => {
        instance.visualRadius = r;
        applyRadius(r);
      },
      setLodState: ({
        lodTier,
        surfaceGeometry,
        atmosphereGeometry,
        surfaceTexture,
        enableClouds,
        enableAtmosphere,
      }) => {
        instance.currentLodTier = lodTier;
        surfaceMaterial.uniforms.uLodTier.value = lodTier;
        if (surfaceGeometry && surfaceMesh.geometry !== surfaceGeometry) {
          surfaceMesh.geometry = surfaceGeometry;
        }
        if (surfaceTexture) {
          surfaceMaterial.uniforms.uSurfaceMap.value = surfaceTexture;
          surfaceMaterial.uniforms.uHasSurfaceMap.value = 1.0;
        }
        if (atmosphereGeometry) {
          if (atmosphereMesh && atmosphereMesh.geometry !== atmosphereGeometry) {
            atmosphereMesh.geometry = atmosphereGeometry;
          }
          if (cloudMesh && cloudMesh.geometry !== atmosphereGeometry) {
            cloudMesh.geometry = atmosphereGeometry;
          }
        }
        lodCloudsEnabled = enableClouds;
        lodAtmosphereEnabled = enableAtmosphere;
        if (cloudMesh) cloudMesh.visible = enableClouds;
        if (atmosphereMesh) atmosphereMesh.visible = enableAtmosphere;
      },
      updateFrame: ({
        sunPosition,
        elapsedSec,
        spinAngleRad,
        simDaysSinceJ2000 = 0,
        solarDeclinationSin = 0,
        solarIrradianceWm2 = 1361,
        showAtmospheres,
        showLunarHexGrid,
        showMissionSites,
      }) => {
        spinGroup.rotation.y = spinAngleRad;
        surfaceMaterial.uniforms.uSunPosition.value.copy(sunPosition);
        surfaceMaterial.uniforms.uTime.value = elapsedSec;
        surfaceMaterial.uniforms.uSimDays.value = simDaysSinceJ2000;
        surfaceMaterial.uniforms.uSolarDeclinationSin.value = solarDeclinationSin;
        const clampedIntensity = Math.min(
          Math.max(Math.pow(Math.max(solarIrradianceWm2, 0.5) / 1361, 0.16), 0.62),
          1.35,
        );
        surfaceMaterial.uniforms.uSolarIntensity.value = clampedIntensity;
        surfaceMaterial.uniforms.uAtmosphereVisible.value = showAtmospheres ? 1.0 : 0.0;
        surfaceMaterial.uniforms.uShowHexGrid.value = showLunarHexGrid ? 1.0 : 0.0;

        if (cloudMesh && cloudMaterial) {
          cloudMesh.visible = showAtmospheres && lodCloudsEnabled;
          cloudMaterial.uniforms.uSunPosition.value.copy(sunPosition);
          cloudMaterial.uniforms.uSimDays.value = simDaysSinceJ2000;
        }
        if (atmosphereMesh && atmosphereMaterial) {
          atmosphereMesh.visible = showAtmospheres && lodAtmosphereEnabled;
          atmosphereMaterial.uniforms.uSunPosition.value.copy(sunPosition);
        }
        if (ringMaterial) {
          ringMaterial.uniforms.uSunPosition.value.copy(sunPosition);
          ringMaterial.uniforms.uPlanetCenter.value.copy(rootGroup.position);
        }
        if (missionSiteGroup) {
          missionSiteGroup.visible = showMissionSites;
        }
      },
      dispose: () => {
        surfaceMaterial.dispose();
        cloudMaterial?.dispose();
        atmosphereMaterial?.dispose();
        ringGeo?.dispose();
        ringMaterial?.dispose();
        hitGeo.dispose();
        hitMat.dispose();
        for (const item of disposableExtras) item.dispose();
      },
    };

    return instance;
  }
}

class SpacecraftBodyRenderer implements IBodyRenderer {
  public readonly kind: BodyRenderKind = 'spacecraft';

  public createInstance(body: CelestialBodyDescriptor, initialRadius: number): BodyRenderInstance {
    const rootGroup = new THREE.Group();
    rootGroup.name = `body-${body.id}`;
    const tiltGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    rootGroup.add(tiltGroup);
    tiltGroup.add(spinGroup);

    const craftGroup = new THREE.Group();
    spinGroup.add(craftGroup);

    // Gold thermal MLI spacecraft bus
    const busGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.55, 8);
    const busMat = new THREE.MeshStandardMaterial({
      color: '#eab308',
      metalness: 0.78,
      roughness: 0.28,
      emissive: '#422006',
      emissiveIntensity: 0.35,
    });
    const busMesh = new THREE.Mesh(busGeo, busMat);
    craftGroup.add(busMesh);

    // Parabolic High-Gain Dish Antenna
    const dishGeo = new THREE.SphereGeometry(0.26, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.42);
    const dishMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      metalness: 0.45,
      roughness: 0.3,
      side: THREE.DoubleSide,
    });
    const dish = new THREE.Mesh(dishGeo, dishMat);
    dish.position.y = 0.32;
    dish.rotation.x = Math.PI;
    craftGroup.add(dish);

    // Twin solar arrays
    const panelGeo = new THREE.BoxGeometry(1.15, 0.025, 0.38);
    const panelMat = new THREE.MeshStandardMaterial({
      color: '#1d4ed8',
      metalness: 0.55,
      roughness: 0.22,
      emissive: '#0c4a6e',
      emissiveIntensity: 0.5,
    });
    const leftWing = new THREE.Mesh(panelGeo, panelMat);
    leftWing.position.x = -0.82;
    const rightWing = new THREE.Mesh(panelGeo, panelMat);
    rightWing.position.x = 0.82;
    craftGroup.add(leftWing, rightWing);

    // Telemetry beacon glow node
    const beaconGeo = new THREE.SphereGeometry(0.09, 12, 12);
    const beaconMat = new THREE.MeshBasicMaterial({ color: body.accentHex });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.y = -0.34;
    craftGroup.add(beacon);

    const hitGeo = new THREE.SphereGeometry(1.5, 12, 12);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.userData.bodyId = body.id;
    rootGroup.add(hitMesh);

    const applyRadius = (r: number) => {
      craftGroup.scale.setScalar(r);
      hitMesh.scale.setScalar(Math.max(r * 1.8, 0.28));
    };
    applyRadius(initialRadius);

    const instance: BodyRenderInstance = {
      bodyId: body.id,
      rootGroup,
      tiltGroup,
      spinGroup,
      hitMesh,
      visualRadius: initialRadius,
      setVisualRadius: (r) => {
        instance.visualRadius = r;
        applyRadius(r);
      },
      updateFrame: ({ elapsedSec, spinAngleRad }) => {
        spinGroup.rotation.y = spinAngleRad * 0.25 + elapsedSec * 0.15;
        const pulse = 0.75 + 0.25 * Math.sin(elapsedSec * 4.0);
        beacon.scale.setScalar(pulse);
      },
      dispose: () => {
        busGeo.dispose();
        busMat.dispose();
        dishGeo.dispose();
        dishMat.dispose();
        panelGeo.dispose();
        panelMat.dispose();
        beaconGeo.dispose();
        beaconMat.dispose();
        hitGeo.dispose();
        hitMat.dispose();
      },
    };
    return instance;
  }
}

/**
 * Extensible plugin registry mapping BodyRenderKind archetypes to Three.js builders.
 * Future planetary renderers (e.g., 'lava_exoplanet', 'ocean_world', 'ringed_exoplanet')
 * can be registered via registry.register(kind, renderer) at any time.
 */
export class BodyRendererRegistry {
  private readonly renderers = new Map<BodyRenderKind, IBodyRenderer>();
  private fallbackRenderer: IBodyRenderer;
  public readonly geometryPool = new GlobeGeometryPool();

  constructor(fallback: IBodyRenderer) {
    this.fallbackRenderer = fallback;
    this.register(fallback);
  }

  public register(renderer: IBodyRenderer): void {
    this.renderers.set(renderer.kind, renderer);
  }

  public has(kind: BodyRenderKind): boolean {
    return this.renderers.has(kind);
  }

  public getRegisteredKinds(): BodyRenderKind[] {
    return Array.from(this.renderers.keys());
  }

  public createInstance(
    body: CelestialBodyDescriptor,
    initialRadius: number,
  ): BodyRenderInstance {
    const renderer = this.renderers.get(body.renderKind) ?? this.fallbackRenderer;
    return renderer.createInstance(body, initialRadius);
  }

  public dispose(): void {
    this.geometryPool.dispose();
  }
}

export function createDefaultBodyRendererRegistry(
  sharedPool?: GlobeGeometryPool,
): BodyRendererRegistry {
  const pool = sharedPool ?? new GlobeGeometryPool();
  const rocky = new PlanetaryBodyRenderer('rocky_planet', pool);
  const registry = new BodyRendererRegistry(rocky);
  registry.register(new StarBodyRenderer(pool));
  registry.register(new PlanetaryBodyRenderer('earth_like', pool));
  registry.register(new PlanetaryBodyRenderer('gas_giant', pool));
  registry.register(new PlanetaryBodyRenderer('ice_giant', pool));
  registry.register(new PlanetaryBodyRenderer('lunar', pool));
  registry.register(new SpacecraftBodyRenderer());
  return registry;
}
