import * as THREE from 'three';
import {
  AU_IN_KM,
  DEG_TO_RAD,
  TWO_PI,
  kmToSceneDistance,
  kmToSceneRadius,
  normalizeScaleMode,
  sceneDistanceToApproxKm,
} from '../astronomy/constants';
import { getCameraPreset } from '../astronomy/cameraPresets';
import { localKmToSceneVector } from '../astronomy/kepler';
import {
  computeLocalSpinAngleRad,
  computePlanetaryIlluminationState,
} from '../astronomy/planetaryRotation';
import {
  buildSatelliteScaleContext,
  generateEphemerisOrbitPathScene,
} from '../astronomy/solarSystemGenerator';
import { generateSpacecraftHistoryAndFutureArcs } from '../astronomy/spacecraftFramework';
import { generateTrajectoryEventMarkers } from '../astronomy/spacecraftTelemetry';
import { InstancedMinorBodyField } from './renderers/InstancedMinorBodyField';
import type {
  BodyEphemerisState,
  CelestialBodyDescriptor,
  ScaleMode,
} from '../types/astronomy';
import type { AstronomicalTimeSnapshot } from '../astronomy/timeEngine';
import { type CameraCommand, useSimulationStore } from '../state/simulationStore';
import { APP_ENV } from '../config/env';
import { logger } from '../utils/logger';
import { detectGraphicsCapabilities } from './capabilities';
import { CameraRig } from './controls/CameraRig';
import { SelectionManager, type PickTarget } from './interaction/SelectionManager';
import { LabelProjector, type LabelProjectionInput } from './labels/LabelProjector';
import {
  BodyRendererRegistry,
  createDefaultBodyRendererRegistry,
  type BodyRenderInstance,
} from './renderers/BodyRendererRegistry';
import { evaluateGlobeLod } from './rendering/LodManager';
import { createStarfield } from './shaders/starfieldShader';
import { MultiResTextureManager } from './textures/MultiResTextureManager';

/**
 * Top-level high-performance 3D space visualization engine.
 * Owns the Three.js WebGLRenderer, scene graph, orbital propagators,
 * extensible BodyRendererRegistry, damped CameraRig, SelectionManager,
 * and LabelProjector.
 */
export class SpaceEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraRig: CameraRig;
  private readonly bodyRegistry: BodyRendererRegistry;
  private readonly selectionManager = new SelectionManager();
  private readonly labelProjector = new LabelProjector();
  private readonly textureManager = new MultiResTextureManager(28);

  private readonly bodyInstances = new Map<string, BodyRenderInstance>();
  private readonly orbitLines = new Map<string, THREE.Line>();
  private readonly orbitMaterials = new Map<string, THREE.LineBasicMaterial>();
  private readonly trajectoryHistoryLines = new Map<string, THREE.Line>();
  private readonly trajectoryFutureLines = new Map<string, THREE.Line>();
  private readonly bodyWorldPositions = new Map<string, THREE.Vector3>();
  private readonly eventMarkerGroups = new Map<string, THREE.Group>();
  private readonly eventMarkerPool: THREE.Group;
  private readonly sunPosition = new THREE.Vector3(0, 0, 0);

  private readonly starfield: { points: THREE.Points; material: THREE.ShaderMaterial };
  private readonly eclipticGridGroup: THREE.Group;
  private readonly ssbMarkerGroup: THREE.Group;
  private readonly minorBodyField: InstancedMinorBodyField;
  private readonly selectedInstancedGroup: THREE.Group;
  private readonly selectedInstancedBeacon: THREE.Mesh;
  private selectedInstancedOrbit: THREE.Line | null = null;
  private selectedInstancedBodyId: string | null = null;
  private selectedInstancedScaleMode: ScaleMode | null = null;
  private readonly solarLight: THREE.PointLight;

  private currentScaleMode: ScaleMode;
  private lastBodyCountSignature = '';
  private lastInstancedCount = -1;
  private lastLayerSignature = '';
  private lastCommandNonce = 0;
  private lastOrbitSampleDays = 0;
  private lastTrajectorySampleDays = 0;
  private lastCatalogRevision = 0;
  private deferredOverlayScaleSync = false;

  private rafId: number | null = null;
  private lastFrameTimeMs = 0;
  private elapsedSec = 0;
  private fpsAccumulator = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private telemetryTimerSec = 0;

  private pointerDownPos: { x: number; y: number } | null = null;
  private isPointerDown = false;
  private lastDragPos: { x: number; y: number } | null = null;
  private readonly surfaceQuatTmp = new THREE.Quaternion();
  private readonly zeroVecTmp = new THREE.Vector3(0, 0, 0);
  private readonly projectionInputsTmp: LabelProjectionInput[] = [];
  private isContextLost = false;
  private isTabHidden = false;
  private readonly onContextLostCallback?: (lost: boolean) => void;
  private resizeObserver: ResizeObserver;
  private storeUnsubscribe: () => void;

  constructor(
    container: HTMLElement,
    customRegistry?: BodyRendererRegistry,
    options?: { onContextLostChange?: (lost: boolean) => void },
  ) {
    this.container = container;
    this.onContextLostCallback = options?.onContextLostChange;
    this.bodyRegistry = customRegistry ?? createDefaultBodyRendererRegistry();

    const initialState = useSimulationStore.getState();
    this.currentScaleMode = initialState.scaleMode;

    const caps = detectGraphicsCapabilities();
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      logarithmicDepthBuffer: true,
    });
    this.renderer.setPixelRatio(caps.recommendedPixelRatio);
    logger.info('engine', 'Initialized WebGL SpaceEngine', {
      renderer: caps.rendererLabel,
      webgl2: caps.webgl2Supported,
      pixelRatio: caps.recommendedPixelRatio,
      texBudgetMb: Math.round(APP_ENV.textureCacheMaxBytes / (1024 * 1024)),
    });
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#02050b');

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.0002, 600_000);
    this.camera.position.set(110, 125, 175);

    this.cameraRig = new CameraRig(this.camera, this.renderer.domElement, () => {
      useSimulationStore.getState().clearActivePreset();
    });

    // Physically-inspired lighting: central solar PointLight + subtle starlight fill
    this.solarLight = new THREE.PointLight('#fff6e8', 3.2, 0, 0);
    this.solarLight.position.set(0, 0, 0);
    this.scene.add(this.solarLight);
    this.scene.add(new THREE.AmbientLight('#1f3254', 0.35));
    this.scene.add(new THREE.HemisphereLight('#3b5998', '#050810', 0.25));

    // Background celestial sphere starfield
    this.starfield = createStarfield(9000, 9500);
    this.scene.add(this.starfield.points);

    // Scientific Ecliptic Polar Grid, SSB Marker & GPU Instanced Minor Body Belt
    this.eclipticGridGroup = this.createEclipticGrid();
    this.scene.add(this.eclipticGridGroup);
    this.ssbMarkerGroup = this.createSsbMarker();
    this.scene.add(this.ssbMarkerGroup);
    this.minorBodyField = new InstancedMinorBodyField();
    const initialParentMap = new Map(initialState.bodies.map((b) => [b.id, b]));
    this.minorBodyField.setBodies(initialState.instancedBodies, initialParentMap);
    this.lastInstancedCount = initialState.instancedBodies.length;
    this.lastLayerSignature = JSON.stringify(initialState.layers);
    this.scene.add(this.minorBodyField.group);

    this.selectedInstancedGroup = new THREE.Group();
    this.selectedInstancedGroup.name = 'selected-instanced-highlight';
    this.selectedInstancedBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' }),
    );
    this.selectedInstancedGroup.add(this.selectedInstancedBeacon);
    this.selectedInstancedGroup.visible = false;
    this.scene.add(this.selectedInstancedGroup);

    // Event marker group for spacecraft trajectory events
    this.eventMarkerPool = new THREE.Group();
    this.eventMarkerPool.name = 'spacecraft-event-markers';
    this.scene.add(this.eventMarkerPool);

    // Build initial catalog bodies & orbit paths
    this.syncBodiesWithCatalog(initialState.bodies, initialState.timeSnapshot.daysSinceJ2000Tdb);
    this.updateEphemerisAndScene(initialState.timeSnapshot, 0);

    // Apply initial camera preset immediately
    this.executeCameraCommand(initialState.cameraCommand);

    // Bind DOM interaction events
    this.bindEvents();

    // Observe container size changes cleanly
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Subscribe to reactive store commands (scale mode, catalog mutations, camera presets)
    this.storeUnsubscribe = useSimulationStore.subscribe((state) => {
      const signature = state.bodies.map((b) => b.id).join('|');
      if (signature !== this.lastBodyCountSignature || state.catalogRevision !== this.lastCatalogRevision) {
        this.lastCatalogRevision = state.catalogRevision;
        this.syncBodiesWithCatalog(state.bodies, state.timeSnapshot.daysSinceJ2000Tdb);
        this.rebuildScaleDependentGeometry(state.bodies, state.timeSnapshot.daysSinceJ2000Tdb);
        const parentMap = new Map(state.bodies.map((b) => [b.id, b]));
        this.minorBodyField.setBodies(state.instancedBodies, parentMap);
        this.lastInstancedCount = state.instancedBodies.length;
        this.updateEphemerisAndScene(state.timeSnapshot, 0);
      }

      if (state.instancedBodies.length !== this.lastInstancedCount) {
        this.lastInstancedCount = state.instancedBodies.length;
        const parentMap = new Map(state.bodies.map((b) => [b.id, b]));
        this.minorBodyField.setBodies(state.instancedBodies, parentMap);
        this.minorBodyField.update(
          state.timeSnapshot.daysSinceJ2000Tdb,
          this.currentScaleMode,
          this.bodyWorldPositions,
          state.layers,
          state.activeClassFilter,
        );
      }

      const layerSig = JSON.stringify(state.layers);
      if (layerSig !== this.lastLayerSignature) {
        this.lastLayerSignature = layerSig;
        if (this.deferredOverlayScaleSync) {
          this.deferredOverlayScaleSync = false;
          this.rebuildScaleDependentGeometry(state.bodies, state.timeSnapshot.daysSinceJ2000Tdb);
        }
        this.updateEphemerisAndScene(state.timeSnapshot, this.elapsedSec);
      }

      if (state.scaleMode !== this.currentScaleMode) {
        const prevMode = this.currentScaleMode;
        const trackedId = this.cameraRig.getTrackedBodyId();
        const prevOffset = this.cameraRig.getOffsetVector();
        const prevDist = Math.max(prevOffset.length(), 1e-4);
        const prevRadius = this.bodyInstances.get(trackedId)?.visualRadius ?? 0.45;
        const distInRadii = prevDist / Math.max(prevRadius, 0.0004);
        const offsetDir = prevOffset.clone().normalize();

        this.currentScaleMode = state.scaleMode;
        this.rebuildScaleDependentGeometry(state.bodies, state.timeSnapshot.daysSinceJ2000Tdb);
        this.updateEphemerisAndScene(state.timeSnapshot, 0);

        const nextTargetPos = this.getWorldPosForAnyBody(
          trackedId,
          state.timeSnapshot.daysSinceJ2000Tdb,
        );
        if (nextTargetPos) {
          const nextRadius = this.bodyInstances.get(trackedId)?.visualRadius ?? 0.45;
          let nextDist: number;
          if (trackedId === 'sun') {
            const prevAuScene = Math.max(kmToSceneDistance(AU_IN_KM, prevMode, false), 1);
            const nextAuScene = kmToSceneDistance(AU_IN_KM, this.currentScaleMode, false);
            nextDist = THREE.MathUtils.clamp(
              prevDist * (nextAuScene / prevAuScene),
              Math.max(nextRadius * 2.2, 12),
              420_000,
            );
          } else {
            nextDist = THREE.MathUtils.clamp(
              distInRadii * nextRadius,
              Math.max(nextRadius * 1.38, 0.0008),
              420_000,
            );
          }
          this.cameraRig.reanchorForScaleTransition({
            targetWorldPos: nextTargetPos,
            nextOffset: offsetDir.multiplyScalar(nextDist),
            minDistance: Math.max(nextRadius * 1.32, 0.0004),
            maxDistance: 450_000,
          });
        }
      }

      if (state.cameraMode !== this.cameraRig.getMode()) {
        this.cameraRig.setMode(state.cameraMode);
      }
      if (state.focusTrackingEnabled !== this.cameraRig.isFocusTrackingEnabled()) {
        this.cameraRig.setFocusTracking(state.focusTrackingEnabled);
      }

      if (state.cameraCommand.nonce !== this.lastCommandNonce) {
        this.executeCameraCommand(state.cameraCommand);
      }
    });

    this.lastFrameTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this.animate);
  }

  private createEclipticGrid(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'ecliptic-grid';

    const ringRadii = [24, 52, 95, 160, 235, 310];
    const lineMat = new THREE.LineBasicMaterial({
      color: '#1f4268',
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });

    for (const r of ringRadii) {
      const pts: THREE.Vector3[] = [];
      const segments = 128;
      for (let i = 0; i <= segments; i++) {
        const theta = (i / segments) * TWO_PI;
        pts.push(new THREE.Vector3(Math.cos(theta) * r, 0, Math.sin(theta) * r));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      group.add(new THREE.Line(geo, lineMat));
    }

    // 12 ecliptic longitude rays (30 deg spacing)
    const radialMat = new THREE.LineBasicMaterial({
      color: '#17304d',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    for (let deg = 0; deg < 360; deg += 30) {
      const rad = (deg * Math.PI) / 180;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(Math.cos(rad) * 14, 0, Math.sin(rad) * 14),
        new THREE.Vector3(Math.cos(rad) * 330, 0, Math.sin(rad) * 330),
      ]);
      group.add(new THREE.Line(geo, radialMat));
    }

    return group;
  }

  private createSsbMarker(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'ssb-marker';
    const mat = new THREE.LineBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.75,
    });
    const arm = 10.5;
    const xGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-arm, 0, 0),
      new THREE.Vector3(arm, 0, 0),
    ]);
    const zGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, -arm),
      new THREE.Vector3(0, 0, arm),
    ]);
    const yGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -arm * 0.6, 0),
      new THREE.Vector3(0, arm * 0.6, 0),
    ]);
    group.add(new THREE.Line(xGeo, mat), new THREE.Line(zGeo, mat), new THREE.Line(yGeo, mat));
    group.visible = false;
    return group;
  }

  private syncBodiesWithCatalog(
    bodies: readonly CelestialBodyDescriptor[],
    daysSinceJ2000Tdb = 0,
  ): void {
    this.lastBodyCountSignature = bodies.map((b) => b.id).join('|');
    const activeIds = new Set(bodies.map((b) => b.id));
    const byId = new Map(bodies.map((b) => [b.id, b]));

    // Remove deleted bodies
    for (const [id, inst] of this.bodyInstances.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(inst.rootGroup);
        inst.dispose();
        this.bodyInstances.delete(id);
        this.bodyWorldPositions.delete(id);

        const orbitLine = this.orbitLines.get(id);
        if (orbitLine) {
          this.scene.remove(orbitLine);
          orbitLine.geometry.dispose();
          this.orbitLines.delete(id);
        }
        const orbitMat = this.orbitMaterials.get(id);
        if (orbitMat) {
          orbitMat.dispose();
          this.orbitMaterials.delete(id);
        }

        const histLine = this.trajectoryHistoryLines.get(id);
        if (histLine) {
          this.scene.remove(histLine);
          histLine.geometry.dispose();
          (histLine.material as THREE.Material).dispose();
          this.trajectoryHistoryLines.delete(id);
        }
        const futLine = this.trajectoryFutureLines.get(id);
        if (futLine) {
          this.scene.remove(futLine);
          futLine.geometry.dispose();
          (futLine.material as THREE.Material).dispose();
          this.trajectoryFutureLines.delete(id);
        }

        const evtGroup = this.eventMarkerGroups.get(id);
        if (evtGroup) {
          this.eventMarkerPool.remove(evtGroup);
          evtGroup.traverse((child) => {
            if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose();
            if ((child as THREE.Mesh).material) {
              const mat = (child as THREE.Mesh).material;
              if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
              else (mat as THREE.Material).dispose();
            }
          });
          this.eventMarkerGroups.delete(id);
        }
      }
    }

    // Add newly registered bodies (deferring heavy orbit/trail meshes when layers are off)
    const storeState = useSimulationStore.getState();
    storeState.layerManager.syncCatalogObjects(bodies);

    for (const body of bodies) {
      const isRendered = storeState.layerManager.isBodyRendered(body);
      if (!this.bodyInstances.has(body.id)) {
        const radius = kmToSceneRadius(
          body.physical.radiusKm,
          this.currentScaleMode,
          body.category,
          body.schematicRadiusScale ?? 1,
        );
        const instance = this.bodyRegistry.createInstance(body, radius);
        instance.rootGroup.visible = isRendered;
        this.bodyInstances.set(body.id, instance);
        this.bodyWorldPositions.set(body.id, new THREE.Vector3());
        this.scene.add(instance.rootGroup);
      }

      if (isRendered) {
        this.ensureBodyOverlays(body, byId, daysSinceJ2000Tdb);
      }
    }
  }

  private ensureBodyOverlays(
    body: CelestialBodyDescriptor,
    byId: ReadonlyMap<string, CelestialBodyDescriptor>,
    daysSinceJ2000Tdb: number,
  ): void {
    const layers = useSimulationStore.getState().layers;
    if (body.orbit && layers.orbits && !this.orbitLines.has(body.id)) {
      const parentBody = body.parentId ? byId.get(body.parentId) : undefined;
      this.createOrbitLineForBody(body, parentBody, daysSinceJ2000Tdb);
    }

    if (body.mission && !body.mission.surfaceAnchor && layers.trails) {
      const parentBody = body.parentId ? byId.get(body.parentId) : undefined;
      if (!this.trajectoryHistoryLines.has(body.id) && !this.trajectoryFutureLines.has(body.id)) {
        this.upsertSpacecraftTrajectoryLines(body, parentBody, daysSinceJ2000Tdb);
      }
      if (layers.icons && !this.eventMarkerGroups.has(body.id)) {
        this.upsertEventMarkers(body, parentBody);
      }
    }
  }

  private upsertSpacecraftTrajectoryLines(
    body: CelestialBodyDescriptor,
    parentBody?: CelestialBodyDescriptor,
    daysSinceJ2000Tdb = 0,
  ): void {
    if (!body.mission || body.mission.surfaceAnchor) return;
    const ephemerisEngine = useSimulationStore.getState().ephemerisEngine;
    const { historyScene, futureScene } = generateSpacecraftHistoryAndFutureArcs({
      craft: body,
      parentBody,
      engine: ephemerisEngine,
      daysSinceJ2000Tdb,
      scaleMode: this.currentScaleMode,
      segmentsPerArc: body.mission.waypoints ? 96 : 48,
    });

    const histPts = historyScene.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const futPts = futureScene.map(([x, y, z]) => new THREE.Vector3(x, y, z));

    const existingHist = this.trajectoryHistoryLines.get(body.id);
    if (existingHist) {
      existingHist.geometry.dispose();
      existingHist.geometry = new THREE.BufferGeometry().setFromPoints(histPts);
    } else if (histPts.length >= 2) {
      const mat = new THREE.LineBasicMaterial({
        color: body.accentHex,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(histPts),
        mat,
      );
      line.name = `traj-history-${body.id}`;
      line.frustumCulled = false;
      this.trajectoryHistoryLines.set(body.id, line);
      this.scene.add(line);
    }

    const existingFut = this.trajectoryFutureLines.get(body.id);
    if (existingFut) {
      existingFut.geometry.dispose();
      existingFut.geometry = new THREE.BufferGeometry().setFromPoints(futPts);
      existingFut.computeLineDistances();
    } else if (futPts.length >= 2) {
      const mat = new THREE.LineDashedMaterial({
        color: '#fbbf24',
        dashSize: 0.6,
        gapSize: 0.4,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      });
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(futPts),
        mat,
      );
      line.computeLineDistances();
      line.name = `traj-future-${body.id}`;
      line.frustumCulled = false;
      this.trajectoryFutureLines.set(body.id, line);
      this.scene.add(line);
    }
  }

  /**
   * Creates or updates 3D event markers along a spacecraft trajectory.
   * Diamond-shaped glyphs color-coded by event kind with pulsing animation.
   */
  private upsertEventMarkers(
    body: CelestialBodyDescriptor,
    parentBody?: CelestialBodyDescriptor,
  ): void {
    if (!body.mission || body.mission.surfaceAnchor || body.mission.events.length === 0) return;

    const ephemerisEngine = useSimulationStore.getState().ephemerisEngine;
    const markers = generateTrajectoryEventMarkers({
      craft: body,
      parentBody,
      engine: ephemerisEngine,
      scaleMode: this.currentScaleMode,
    });

    // Remove old markers for this body
    const existingGroup = this.eventMarkerGroups.get(body.id);
    if (existingGroup) {
      this.eventMarkerPool.remove(existingGroup);
      existingGroup.traverse((child) => {
        if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose();
        if ((child as THREE.Mesh).material) {
          const mat = (child as THREE.Mesh).material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else (mat as THREE.Material).dispose();
        }
      });
    }

    if (markers.length === 0) return;

    const group = new THREE.Group();
    group.name = `event-markers-${body.id}`;

    const markerGeo = new THREE.OctahedronGeometry(0.18, 0);

    for (const marker of markers) {
      const mat = new THREE.MeshBasicMaterial({
        color: marker.color,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(markerGeo, mat);
      mesh.position.set(
        marker.scenePosition[0],
        marker.scenePosition[1],
        marker.scenePosition[2],
      );
      mesh.userData = { eventId: marker.eventId, kind: marker.kind, label: marker.label };
      group.add(mesh);
    }

    this.eventMarkerGroups.set(body.id, group);
    this.eventMarkerPool.add(group);
  }

  private createOrbitLineForBody(
    body: CelestialBodyDescriptor,
    parentBody?: CelestialBodyDescriptor,
    daysSinceJ2000Tdb = 0,
  ): void {
    if (!body.orbit) return;
    const isSatelliteOrbit = body.parentId !== null && body.parentId !== 'sun';
    const satContext = buildSatelliteScaleContext(body, parentBody, this.currentScaleMode);
    const ephemerisEngine = useSimulationStore.getState().ephemerisEngine;
    const pts = generateEphemerisOrbitPathScene(
      ephemerisEngine,
      body,
      daysSinceJ2000Tdb,
      this.currentScaleMode,
      192,
      satContext,
    ).map(([x, y, z]) => new THREE.Vector3(x, y, z));

    const geometry = new THREE.BufferGeometry().setFromPoints(pts);
    const material = new THREE.LineBasicMaterial({
      color: body.accentHex,
      transparent: true,
      opacity: isSatelliteOrbit ? 0.32 : 0.25,
      depthWrite: false,
    });
    const line = new THREE.Line(geometry, material);
    line.name = `orbit-${body.id}`;
    line.frustumCulled = false;

    this.orbitLines.set(body.id, line);
    this.orbitMaterials.set(body.id, material);
    this.scene.add(line);
  }

  private rebuildScaleDependentGeometry(
    bodies: readonly CelestialBodyDescriptor[],
    daysSinceJ2000Tdb = 0,
  ): void {
    this.lastOrbitSampleDays = daysSinceJ2000Tdb;
    const byId = new Map(bodies.map((b) => [b.id, b]));
    const { ephemerisEngine, layers, layerManager } = useSimulationStore.getState();

    if (!layers.orbits || !layers.trails) {
      this.deferredOverlayScaleSync = true;
    }

    for (const body of bodies) {
      const instance = this.bodyInstances.get(body.id);
      if (instance) {
        const nextRadius = kmToSceneRadius(
          body.physical.radiusKm,
          this.currentScaleMode,
          body.category,
          body.schematicRadiusScale ?? 1,
        );
        instance.setVisualRadius(nextRadius);
      }

      if (!layerManager.isBodyRendered(body)) {
        continue;
      }

      const oldLine = this.orbitLines.get(body.id);
      if (layers.orbits && oldLine && body.orbit) {
        const parentBody = body.parentId ? byId.get(body.parentId) : undefined;
        const satContext = buildSatelliteScaleContext(body, parentBody, this.currentScaleMode);
        const pts = generateEphemerisOrbitPathScene(
          ephemerisEngine,
          body,
          daysSinceJ2000Tdb,
          this.currentScaleMode,
          192,
          satContext,
        ).map(([x, y, z]) => new THREE.Vector3(x, y, z));
        oldLine.geometry.dispose();
        oldLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      }

      if (layers.trails && body.mission && !body.mission.surfaceAnchor) {
        const parentBody = body.parentId ? byId.get(body.parentId) : undefined;
        this.upsertSpacecraftTrajectoryLines(body, parentBody, daysSinceJ2000Tdb);
        if (layers.icons) {
          this.upsertEventMarkers(body, parentBody);
        }
      }
    }
    this.lastTrajectorySampleDays = daysSinceJ2000Tdb;
  }

  private updateEphemerisAndScene(
    timeSnapshot: AstronomicalTimeSnapshot,
    elapsedSec: number,
  ): Map<string, BodyEphemerisState> {
    const simStartMs = performance.now();
    const state = useSimulationStore.getState();
    const { layers, layerManager } = state;
    const activeBodies = layerManager.filterActiveBodies(state.bodies);

    // Update ephemeris-generated orbit/trail paths strictly for active layers
    if (Math.abs(timeSnapshot.daysSinceJ2000Tdb - this.lastOrbitSampleDays) > 5.0) {
      this.rebuildScaleDependentGeometry(state.bodies, timeSnapshot.daysSinceJ2000Tdb);
    } else if (
      layers.trails &&
      Math.abs(timeSnapshot.daysSinceJ2000Tdb - this.lastTrajectorySampleDays) > 1.0
    ) {
      this.lastTrajectorySampleDays = timeSnapshot.daysSinceJ2000Tdb;
      const byBodyId = new Map(state.bodies.map((b) => [b.id, b]));
      for (const body of activeBodies) {
        if (
          body.mission &&
          !body.mission.surfaceAnchor &&
          (body.mission.waypoints || body.id === state.selectedBodyId)
        ) {
          const parentBody = body.parentId ? byBodyId.get(body.parentId) : undefined;
          this.upsertSpacecraftTrajectoryLines(body, parentBody, timeSnapshot.daysSinceJ2000Tdb);
        }
      }
    }

    // Suspend orbital ephemeris computations for all disabled layers
    const ephemeris = state.ephemerisEngine.computeSystemState(activeBodies, timeSnapshot, {
      origin: state.coordinateOrigin,
      frame: state.referenceFrame,
    });

    this.ssbMarkerGroup.visible = state.coordinateOrigin === 'barycentric' && layers.icons;
    const byId = new Map(state.bodies.map((b) => [b.id, b]));

    // Resolve scene-space world positions parent-first for active bodies only
    const resolveScenePos = (body: CelestialBodyDescriptor): THREE.Vector3 => {
      const out = this.bodyWorldPositions.get(body.id) ?? new THREE.Vector3();
      const eph = ephemeris.get(body.id);
      if (!eph) return out.set(0, 0, 0);

      if (body.parentId === null) {
        if (state.coordinateOrigin === 'barycentric') {
          const [bx, by, bz] = eph.barycentricPositionKm;
          const distKm = Math.hypot(bx, by, bz);
          if (distKm > 1e-3) {
            const scaled = kmToSceneDistance(distKm, this.currentScaleMode, false);
            const f = scaled / distKm;
            out.set(bx * f, by * f, bz * f);
            return out;
          }
        }
        return out.set(0, 0, 0);
      }

      if (body.mission?.surfaceAnchor && body.parentId) {
        const parentInst = this.bodyInstances.get(body.parentId);
        const parentPos = this.bodyWorldPositions.get(body.parentId);
        const [ex, ey, ez] = eph.localPositionKm;
        const len = Math.hypot(ex, ey, ez);
        if (parentInst && parentPos && len > 1e-6) {
          const liftRadius = parentInst.visualRadius * 1.035;
          const f = liftRadius / len;
          out.set(
            parentPos.x + ex * f,
            parentPos.y + ey * f,
            parentPos.z + ez * f,
          );
          return out;
        }
      }

      const isSatelliteOrbit = body.parentId !== null && body.parentId !== 'sun';
      const parentBody = body.parentId ? byId.get(body.parentId) : undefined;
      const satContext = buildSatelliteScaleContext(body, parentBody, this.currentScaleMode);
      const [lx, ly, lz] = localKmToSceneVector(
        eph.localPositionKm,
        this.currentScaleMode,
        isSatelliteOrbit,
        satContext,
      );

      if (body.parentId) {
        const parentPos =
          this.bodyWorldPositions.get(body.parentId) ??
          (body.parentId === 'moon' ? this.bodyWorldPositions.get('earth') : undefined);
        if (parentPos) {
          out.set(parentPos.x + lx, parentPos.y + ly, parentPos.z + lz);
          return out;
        }
      }
      out.set(lx, ly, lz);
      return out;
    };

    const resolved = new Set<string>();
    const ensureResolved = (body: CelestialBodyDescriptor) => {
      if (resolved.has(body.id)) return;
      if (body.parentId) {
        const parent = byId.get(body.parentId);
        if (parent && (ephemeris.has(parent.id) || this.bodyWorldPositions.has(parent.id))) {
          ensureResolved(parent);
        }
      }
      resolveScenePos(body);
      resolved.add(body.id);
    };
    for (const body of activeBodies) {
      ensureResolved(body);
    }

    // Update Sun position first
    const sunWorld = this.bodyWorldPositions.get('sun');
    if (sunWorld) {
      this.sunPosition.copy(sunWorld);
      this.solarLight.position.copy(sunWorld);
    }

    this.minorBodyField.update(
      timeSnapshot.daysSinceJ2000Tdb,
      this.currentScaleMode,
      this.bodyWorldPositions,
      layers,
      state.activeClassFilter,
    );

    // Dynamically highlight and render orbital path if user selected an instanced small body
    this.updateSelectedInstancedOverlay(state, timeSnapshot.daysSinceJ2000Tdb);

    this.eclipticGridGroup.visible = layers.eclipticGrid;

    const sunHelioKm = ephemeris.get('sun')?.heliocentricPositionKm ?? [0, 0, 0];
    this.textureManager.advanceFrame();
    const viewportHeight = Math.max(this.container.clientHeight, 720);

    let orbitLinesActive = 0;
    let trailsActive = 0;

    for (const body of state.bodies) {
      const instance = this.bodyInstances.get(body.id);
      if (!instance) continue;

      const isRendered = layerManager.isBodyRendered(body);
      const orbitLine = this.orbitLines.get(body.id);
      const histLine = this.trajectoryHistoryLines.get(body.id);
      const futLine = this.trajectoryFutureLines.get(body.id);
      const evtGroup = this.eventMarkerGroups.get(body.id);

      // Suspend CPU/GPU work completely for bodies belonging to disabled layers
      if (!isRendered) {
        instance.rootGroup.visible = false;
        if (orbitLine) orbitLine.visible = false;
        if (histLine) histLine.visible = false;
        if (futLine) futLine.visible = false;
        if (evtGroup) evtGroup.visible = false;
        continue;
      }

      const worldPos = this.bodyWorldPositions.get(body.id);
      if (!worldPos) {
        instance.rootGroup.visible = false;
        continue;
      }

      instance.rootGroup.visible = true;
      instance.rootGroup.position.copy(worldPos);
      this.ensureBodyOverlays(body, byId, timeSnapshot.daysSinceJ2000Tdb);

      // Evaluate screen-space LOD tier and stream multi-resolution surface textures progressively
      if (instance.setLodState) {
        const camDist = this.camera.position.distanceTo(worldPos);
        const lodProfile = evaluateGlobeLod({
          visualRadius: instance.visualRadius,
          cameraDistance: camDist,
          viewportHeight,
          fovDeg: this.camera.fov,
          isSelected: body.id === state.selectedBodyId,
          isStar: body.category === 'star',
        });

        let acquiredTex: THREE.DataTexture | null = null;
        if (body.category !== 'star' && body.renderKind !== 'spacecraft') {
          acquiredTex = this.textureManager.acquireTexture(
            body,
            lodProfile.requestedTextureWidth,
            (streamedTex) => {
              instance.setLodState?.({
                lodTier: lodProfile.tier,
                surfaceTexture: streamedTex,
                enableClouds: lodProfile.enableClouds && layers.atmospheres,
                enableAtmosphere: lodProfile.enableAtmosphere && layers.atmospheres,
              });
            },
          ).texture;
        }

        instance.setLodState({
          lodTier: lodProfile.tier,
          surfaceGeometry: this.bodyRegistry.geometryPool.getSphereGeometry(lodProfile.tier),
          atmosphereGeometry: this.bodyRegistry.geometryPool.getAtmosphereGeometry(
            lodProfile.tier === 3 ? 2 : lodProfile.tier,
          ),
          surfaceTexture: acquiredTex,
          enableClouds: lodProfile.enableClouds && layers.atmospheres,
          enableAtmosphere: lodProfile.enableAtmosphere && layers.atmospheres,
        });
      }

      const spinAngleRad = computeLocalSpinAngleRad(
        body,
        timeSnapshot.daysSinceJ2000Tdb,
      );
      const bodyEph = ephemeris.get(body.id);
      const illum = bodyEph
        ? computePlanetaryIlluminationState(
            body,
            bodyEph.heliocentricPositionKm,
            sunHelioKm,
            timeSnapshot.daysSinceJ2000Tdb,
          )
        : null;

      instance.updateFrame({
        sunPosition: this.sunPosition,
        elapsedSec,
        spinAngleRad,
        simDaysSinceJ2000: timeSnapshot.daysSinceJ2000Tdb,
        solarDeclinationSin: illum
          ? Math.sin(illum.subsolarLatitudeDeg * DEG_TO_RAD)
          : 0,
        solarIrradianceWm2: illum?.solarIrradianceWm2 ?? 1361,
        showAtmospheres: layers.atmospheres,
        showLunarHexGrid: layers.lunarHexGrid,
        showMissionSites: layers.missionSites && layers.icons,
      });

      // Position & highlight orbit ring around parent body
      const activeOrbitLine = this.orbitLines.get(body.id);
      const activeOrbitMat = this.orbitMaterials.get(body.id);
      if (activeOrbitLine && activeOrbitMat) {
        activeOrbitLine.visible = layers.orbits;
        if (layers.orbits) {
          orbitLinesActive += 1;
          if (body.parentId) {
            const parentPos = this.bodyWorldPositions.get(body.parentId);
            if (parentPos) activeOrbitLine.position.copy(parentPos);
          }
          const isHighlighted =
            body.id === state.selectedBodyId || body.id === state.hoveredBodyId;
          activeOrbitMat.opacity = isHighlighted
            ? 0.88
            : body.parentId && body.parentId !== 'sun'
              ? 0.34
              : 0.25;
        }
      }

      // Position & style Spacecraft Orbital History and Future Trajectory Projection arcs
      if (body.mission && !body.mission.surfaceAnchor) {
        const isHighlighted =
          body.id === state.selectedBodyId || body.id === state.hoveredBodyId;
        const isConstellationMember =
          body.mission.missionType === 'Navigation Constellation';
        const showTrajBase = !isConstellationMember || isHighlighted;
        const parentPos = body.parentId
          ? this.bodyWorldPositions.get(body.parentId)
          : undefined;

        const curHist = this.trajectoryHistoryLines.get(body.id);
        if (curHist) {
          curHist.visible = layers.trails && state.showTrajectoryHistory && showTrajBase;
          if (curHist.visible) {
            trailsActive += 1;
            if (parentPos) curHist.position.copy(parentPos);
            (curHist.material as THREE.LineBasicMaterial).opacity = isHighlighted ? 0.85 : 0.34;
          }
        }

        const curFut = this.trajectoryFutureLines.get(body.id);
        if (curFut) {
          curFut.visible = layers.trails && state.showTrajectoryFuture && showTrajBase;
          if (curFut.visible) {
            if (parentPos) curFut.position.copy(parentPos);
            (curFut.material as THREE.LineDashedMaterial).opacity = isHighlighted ? 0.92 : 0.38;
          }
        }

        const curEvt = this.eventMarkerGroups.get(body.id);
        if (curEvt) {
          curEvt.visible = layers.icons && (layers.trails || layers.orbits) && isHighlighted;
          if (curEvt.visible && parentPos) curEvt.position.copy(parentPos);
        }
      }
    }

    const simCpuMs = performance.now() - simStartMs;
    layerManager.recordFrameTelemetry({
      simCpuMs,
      orbitLinesActive,
      trailsActive,
    });

    return ephemeris;
  }

  private executeCameraCommand(command: CameraCommand): void {
    this.lastCommandNonce = command.nonce;

    if (command.kind === 'bookmark' && command.bookmark) {
      const bm = command.bookmark;
      this.cameraRig.setMode(bm.cameraMode);
      this.cameraRig.setFocusTracking(true);

      const worldPos = this.getWorldPosForAnyBody(
        bm.targetBodyId,
        useSimulationStore.getState().timeSnapshot.daysSinceJ2000Tdb,
      );
      if (!worldPos) return;
      const radius = this.bodyInstances.get(bm.targetBodyId)?.visualRadius ?? 0.45;
      if (bm.cameraMode === 'surface' && bm.surfaceObserver) {
        this.cameraRig.setTrackedBody(bm.targetBodyId, worldPos);
        return;
      }

      const dir = new THREE.Vector3(...bm.offsetDirection).normalize();
      const dist = Math.max(radius * bm.distanceInRadii, 0.005);
      const camPos = worldPos.clone().addScaledVector(dir, dist);
      this.cameraRig.flyTo(bm.targetBodyId, {
        targetPosition: worldPos,
        cameraPosition: camPos,
        minDistance: Math.max(radius * 1.32, 0.0005),
        maxDistance: 450_000,
        durationSec: 1.45,
        cinematicArc: true,
      });
      return;
    }

    if (command.kind === 'preset' && command.presetId) {
      const preset = getCameraPreset(command.presetId);
      if (!preset) return;
      const instance = this.bodyInstances.get(preset.targetBodyId);
      const worldPos = this.bodyWorldPositions.get(preset.targetBodyId);
      if (!instance || !worldPos) return;

      const dir = new THREE.Vector3(...preset.offsetDirection).normalize();
      const dist = Math.max(
        instance.visualRadius * preset.distanceInRadii,
        preset.minDistanceUnits,
      );
      const camPos = worldPos.clone().addScaledVector(dir, dist);

      this.cameraRig.flyTo(preset.targetBodyId, {
        targetPosition: worldPos,
        cameraPosition: camPos,
        minDistance: Math.max(instance.visualRadius * 1.35, 0.004),
        durationSec: 1.35,
        cinematicArc: true,
      });
      return;
    }

    if (command.kind === 'focus-body' && command.bodyId) {
      const instance = this.bodyInstances.get(command.bodyId);
      const worldPos = this.bodyWorldPositions.get(command.bodyId);
      if (instance && worldPos) {
        this.flyCameraToPoint(command.bodyId, worldPos, instance.visualRadius);
        return;
      }

      // Support flying directly to any selected instanced object across any parent system
      const instancedPos = new THREE.Vector3();
      const tdb = useSimulationStore.getState().timeSnapshot.daysSinceJ2000Tdb;
      if (
        this.minorBodyField.getBodyScenePosition(
          command.bodyId,
          tdb,
          this.currentScaleMode,
          this.bodyWorldPositions,
          instancedPos,
        )
      ) {
        this.flyCameraToPoint(command.bodyId, instancedPos, 0.45);
      }
    }
  }

  private flyCameraToPoint(
    bodyId: string,
    worldPos: THREE.Vector3,
    radius: number,
  ): void {
    const bodyDesc = useSimulationStore.getState().registry.getById(bodyId);
    const parentPos =
      bodyDesc?.mission?.surfaceAnchor && bodyDesc.parentId
        ? this.bodyWorldPositions.get(bodyDesc.parentId)
        : undefined;

    const toBody = new THREE.Vector3().subVectors(
      worldPos,
      parentPos ?? this.sunPosition,
    );
    if (toBody.lengthSq() < 0.001) {
      toBody.set(0.55, 0.35, 0.76);
    }
    toBody.normalize();

    const viewDir = parentPos
      ? toBody.clone().add(new THREE.Vector3(0.25, 0.35, 0.25)).normalize()
      : toBody
          .clone()
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.85)
          .add(new THREE.Vector3(0, 0.42, 0))
          .normalize();

    const dist =
      bodyId === 'sun' ? Math.max(radius * 6.5, 22) : Math.max(radius * 4.2, 0.004);

    const camPos = worldPos.clone().addScaledVector(viewDir, dist);
    this.cameraRig.flyTo(bodyId, {
      targetPosition: worldPos,
      cameraPosition: camPos,
      minDistance: Math.max(radius * 1.32, 0.0005),
      maxDistance: 450_000,
      durationSec: 1.05,
    });
  }

  private getWorldPosForAnyBody(
    bodyId: string,
    daysSinceJ2000Tdb: number,
  ): THREE.Vector3 | undefined {
    const heroPos = this.bodyWorldPositions.get(bodyId);
    if (heroPos) return heroPos.clone();
    const out = new THREE.Vector3();
    if (
      this.minorBodyField.getBodyScenePosition(
        bodyId,
        daysSinceJ2000Tdb,
        this.currentScaleMode,
        this.bodyWorldPositions,
        out,
      )
    ) {
      return out;
    }
    return undefined;
  }

  private updateSelectedInstancedOverlay(
    state: ReturnType<typeof useSimulationStore.getState>,
    daysSinceJ2000Tdb: number,
  ): void {
    const selected = state.registry.getById(state.selectedBodyId);
    if (
      !selected ||
      selected.renderTier !== 'instanced' ||
      !selected.orbit ||
      !state.layerManager.isBodyRendered(selected)
    ) {
      this.selectedInstancedGroup.visible = false;
      return;
    }

    const pos = new THREE.Vector3();
    if (
      !this.minorBodyField.getBodyScenePosition(
        selected.id,
        daysSinceJ2000Tdb,
        this.currentScaleMode,
        this.bodyWorldPositions,
        pos,
      )
    ) {
      this.selectedInstancedGroup.visible = false;
      return;
    }

    const canonical = normalizeScaleMode(this.currentScaleMode);
    this.selectedInstancedGroup.visible = true;
    this.selectedInstancedBeacon.visible = state.layers.icons;
    this.selectedInstancedBeacon.position.copy(pos);
    this.selectedInstancedBeacon.scale.setScalar(
      canonical === 'true_scale' ? 0.18 : canonical === 'educational' ? 0.65 : 1.0,
    );
    (this.selectedInstancedBeacon.material as THREE.MeshBasicMaterial).color.set(
      selected.accentHex,
    );

    const parentBody = selected.parentId ? state.registry.getById(selected.parentId) : undefined;
    const parentPos =
      (selected.parentId ? this.bodyWorldPositions.get(selected.parentId) : undefined) ??
      this.sunPosition;

    if (
      this.selectedInstancedBodyId !== selected.id ||
      this.selectedInstancedScaleMode !== this.currentScaleMode
    ) {
      this.selectedInstancedBodyId = selected.id;
      this.selectedInstancedScaleMode = this.currentScaleMode;
      if (this.selectedInstancedOrbit) {
        this.selectedInstancedGroup.remove(this.selectedInstancedOrbit);
        this.selectedInstancedOrbit.geometry.dispose();
        (this.selectedInstancedOrbit.material as THREE.Material).dispose();
      }
      const satContext = buildSatelliteScaleContext(
        selected,
        parentBody,
        this.currentScaleMode,
      );
      const pts = generateEphemerisOrbitPathScene(
        state.ephemerisEngine,
        selected,
        daysSinceJ2000Tdb,
        this.currentScaleMode,
        160,
        satContext,
      ).map(([x, y, z]) => new THREE.Vector3(x, y, z));
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: selected.accentHex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      this.selectedInstancedOrbit = new THREE.Line(geo, mat);
      this.selectedInstancedGroup.add(this.selectedInstancedOrbit);
    }

    if (this.selectedInstancedOrbit) {
      this.selectedInstancedOrbit.visible = state.layers.orbits;
      this.selectedInstancedOrbit.position.copy(parentPos);
    }
  }

  public zoomIn(): void {
    this.cameraRig.zoomByFactor(0.75);
  }

  public zoomOut(): void {
    this.cameraRig.zoomByFactor(1.33);
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('webglcontextlost', this.handleWebGlContextLost);
    dom.addEventListener('webglcontextrestored', this.handleWebGlContextRestored);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('keydown', this.handleFlightKeyDown);
    window.addEventListener('keyup', this.handleFlightKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('webglcontextlost', this.handleWebGlContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleWebGlContextRestored);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('keydown', this.handleFlightKeyDown);
    window.removeEventListener('keyup', this.handleFlightKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
  }

  private handleWebGlContextLost = (e: Event): void => {
    e.preventDefault();
    this.isContextLost = true;
    logger.warn('engine', 'WebGL context lost — pausing render loop until restored');
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.onContextLostCallback?.(true);
  };

  private handleWebGlContextRestored = (): void => {
    this.isContextLost = false;
    logger.info('engine', 'WebGL context restored — resuming render loop');
    this.onContextLostCallback?.(false);
    this.lastFrameTimeMs = performance.now();
    if (this.rafId === null) {
      this.rafId = requestAnimationFrame(this.animate);
    }
  };

  private handleVisibilityChange = (): void => {
    this.isTabHidden = typeof document !== 'undefined' && document.hidden;
    if (!this.isTabHidden) {
      this.lastFrameTimeMs = performance.now();
    }
  };

  private handleFlightKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'TEXTAREA')
    ) {
      return;
    }
    this.cameraRig.setFlightKey(e.code, true);
  };

  private handleFlightKeyUp = (e: KeyboardEvent): void => {
    this.cameraRig.setFlightKey(e.code, false);
  };

  private handleWindowBlur = (): void => {
    this.cameraRig.clearFlightKeys();
    this.isPointerDown = false;
    this.lastDragPos = null;
  };

  private buildPickTargets(): PickTarget[] {
    const targets: PickTarget[] = [];
    for (const [bodyId, inst] of this.bodyInstances.entries()) {
      if (!inst.rootGroup.visible) continue;
      const worldPosition = this.bodyWorldPositions.get(bodyId);
      if (!worldPosition) continue;
      targets.push({ bodyId, hitMesh: inst.hitMesh, worldPosition });
    }
    return targets;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.lastDragPos = { x: e.clientX, y: e.clientY };
    this.isPointerDown = true;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    this.isPointerDown = false;
    this.lastDragPos = null;
    if (!this.pointerDownPos) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;

    // Ignore camera orbit drags
    if (dx * dx + dy * dy > 36) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const pickedId = this.selectionManager.pickBody(
      e.clientX,
      e.clientY,
      rect,
      this.camera,
      this.buildPickTargets(),
    );

    if (pickedId) {
      useSimulationStore.getState().selectBody(pickedId, true);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const store = useSimulationStore.getState();

    // Drag to look around the horizon/zenith in Surface Observer mode
    if (this.isPointerDown && this.lastDragPos && store.cameraMode === 'surface') {
      const dx = e.clientX - this.lastDragPos.x;
      const dy = e.clientY - this.lastDragPos.y;
      this.lastDragPos = { x: e.clientX, y: e.clientY };
      store.setSurfaceObserver({
        azimuthDeg: ((store.surfaceObserver.azimuthDeg - dx * 0.25) % 360 + 360) % 360,
        elevationDeg: THREE.MathUtils.clamp(
          store.surfaceObserver.elevationDeg + dy * 0.2,
          -5,
          88,
        ),
      });
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    const hoveredId = this.selectionManager.pickBody(
      e.clientX,
      e.clientY,
      rect,
      this.camera,
      this.buildPickTargets(),
      18,
    );

    if (hoveredId !== store.hoveredBodyId) {
      store.setHoveredBody(hoveredId);
    }
    this.renderer.domElement.style.cursor = hoveredId ? 'pointer' : 'grab';
  };

  private handlePointerLeave = (): void => {
    useSimulationStore.getState().setHoveredBody(null);
  };

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private animate = (nowMs: number): void => {
    if (this.isContextLost) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.animate);
    if (this.isTabHidden) {
      this.lastFrameTimeMs = nowMs;
      return;
    }

    const deltaSec = Math.min(Math.max((nowMs - this.lastFrameTimeMs) / 1000, 0.0001), 0.25);
    this.lastFrameTimeMs = nowMs;
    this.elapsedSec += deltaSec;

    const store = useSimulationStore.getState();
    store.advanceEpoch(deltaSec);
    const latestState = useSimulationStore.getState();

    // Update Starfield time uniform
    this.starfield.material.uniforms.uTime.value = this.elapsedSec;

    // Propagate orbits and update body shaders using authoritative TDB snapshot
    const ephemeris = this.updateEphemerisAndScene(latestState.timeSnapshot, this.elapsedSec);

    // Update CameraRig tracking, follow corridor, surface observer & free flight
    const trackedId = this.cameraRig.getTrackedBodyId();
    let trackedWorldPos = this.bodyWorldPositions.get(trackedId);
    if (!trackedWorldPos && this.selectedInstancedGroup.visible && this.selectedInstancedBodyId === trackedId) {
      trackedWorldPos = this.selectedInstancedBeacon.position;
    }

    let surfaceParams;
    if (latestState.cameraMode === 'surface') {
      const sObs = latestState.surfaceObserver;
      const surfInst = this.bodyInstances.get(sObs.bodyId);
      const surfPos = this.bodyWorldPositions.get(sObs.bodyId);
      if (surfInst && surfPos) {
        surfInst.spinGroup.updateMatrixWorld(true);
        surfInst.spinGroup.getWorldQuaternion(this.surfaceQuatTmp);
        surfaceParams = {
          bodyWorldPos: surfPos,
          bodyWorldQuaternion: this.surfaceQuatTmp,
          visualRadius: surfInst.visualRadius,
          latDeg: sObs.latDeg,
          lonDeg: sObs.lonDeg,
          azimuthDeg: sObs.azimuthDeg,
          elevationDeg: sObs.elevationDeg,
        };
      }
    }

    this.cameraRig.update(deltaSec, trackedWorldPos, surfaceParams);

    const renderStartMs = performance.now();
    this.renderer.render(this.scene, this.camera);
    const renderCpuMs = performance.now() - renderStartMs;

    // Project 2D HUD labels & icons ONLY for active layers and active bodies
    const needOverlayProjection = latestState.layers.labels || latestState.layers.icons;
    if (needOverlayProjection) {
      const width = this.container.clientWidth;
      const height = this.container.clientHeight;
      this.projectionInputsTmp.length = 0;
      for (let i = 0; i < latestState.bodies.length; i++) {
        const body = latestState.bodies[i];
        if (!latestState.layerManager.isBodyRendered(body)) continue;
        const worldPos = this.bodyWorldPositions.get(body.id) ?? this.zeroVecTmp;
        const inst = this.bodyInstances.get(body.id);
        const eph = ephemeris.get(body.id);
        const distKm =
          body.parentId && body.parentId !== 'sun'
            ? (eph?.parentDistanceKm ?? 0)
            : (eph?.heliocentricDistanceKm ?? 0);

        this.projectionInputsTmp.push({
          body,
          worldPosition: worldPos,
          visualRadius: inst?.visualRadius ?? 1,
          heliocentricOrParentDistanceKm: distKm,
        });
      }

      const projected = this.labelProjector.project({
        inputs: this.projectionInputsTmp,
        camera: this.camera,
        cameraTargetId: trackedId,
        selectedBodyId: latestState.selectedBodyId,
        hoveredBodyId: latestState.hoveredBodyId,
        viewportWidth: width,
        viewportHeight: height,
        enabled: true,
      });
      latestState.setProjectedLabels(projected);
      latestState.layerManager.recordFrameTelemetry({
        renderCpuMs,
        labelsProjected: latestState.layers.labels ? projected.length : 0,
        iconsRendered: latestState.layers.icons ? projected.length : 0,
      });
    } else {
      if (latestState.projectedLabels.length > 0) {
        latestState.setProjectedLabels([]);
      }
      latestState.layerManager.recordFrameTelemetry({
        renderCpuMs,
        labelsProjected: 0,
        iconsRendered: 0,
      });
    }

    // Throttle telemetry state updates (~6 Hz) to keep React HUD lightweight
    this.fpsAccumulator += deltaSec;
    this.fpsFrames += 1;
    this.telemetryTimerSec += deltaSec;
    if (this.telemetryTimerSec >= 0.16) {
      if (this.fpsAccumulator > 0) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccumulator);
      }
      this.fpsAccumulator = 0;
      this.fpsFrames = 0;
      this.telemetryTimerSec = 0;

      const camDistScene = this.cameraRig.getDistanceToTarget();
      const approxCamKm = sceneDistanceToApproxKm(camDistScene, latestState.scaleMode);
      const activeHeroCount = latestState.layerManager.filterActiveBodies(
        latestState.bodies,
      ).length;

      latestState.setTelemetry({
        cameraDistanceKm: Math.min(approxCamKm, 250 * AU_IN_KM),
        cameraTargetId: trackedId,
        fps: this.currentFps,
        visibleBodyCount: activeHeroCount + this.minorBodyField.visibleCount,
      });
      latestState.refreshLayerPerformance();

      const trackedRadius =
        this.bodyInstances.get(trackedId)?.visualRadius ?? 0.45;
      latestState.setLiveCameraView(this.cameraRig.captureViewState(trackedRadius));
    }
  };

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.storeUnsubscribe();
    this.resizeObserver.disconnect();
    this.unbindEvents();
    this.cameraRig.dispose();

    for (const inst of this.bodyInstances.values()) {
      inst.dispose();
    }
    this.bodyInstances.clear();

    for (const line of this.orbitLines.values()) {
      line.geometry.dispose();
    }
    for (const mat of this.orbitMaterials.values()) {
      mat.dispose();
    }
    for (const line of this.trajectoryHistoryLines.values()) {
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    for (const line of this.trajectoryFutureLines.values()) {
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    for (const group of this.eventMarkerGroups.values()) {
      group.traverse((child) => {
        if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose();
        if ((child as THREE.Mesh).material) {
          const mat = (child as THREE.Mesh).material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else (mat as THREE.Material).dispose();
        }
      });
    }
    this.starfield.points.geometry.dispose();
    this.starfield.material.dispose();
    this.minorBodyField.dispose();
    this.selectedInstancedBeacon.geometry.dispose();
    (this.selectedInstancedBeacon.material as THREE.Material).dispose();
    if (this.selectedInstancedOrbit) {
      this.selectedInstancedOrbit.geometry.dispose();
      (this.selectedInstancedOrbit.material as THREE.Material).dispose();
    }

    this.textureManager.dispose();
    this.bodyRegistry.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
