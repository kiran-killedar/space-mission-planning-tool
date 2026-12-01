import * as THREE from 'three';
import {
  DEG_TO_RAD,
  TWO_PI,
  kmToSceneDistance,
  kmToSceneRadius,
  normalizeScaleMode,
  type SatelliteScaleContext,
} from '../../astronomy/constants';
import { inferClassification } from '../../astronomy/CelestialDatabase';
import {
  eclipJ2000ToThreeYUp,
  parentEquatorToEclipJ2000Vec,
  threeYUpToEclipJ2000,
} from '../../astronomy/frames';
import {
  classifyBodyToLayer,
  DEFAULT_LAYER_STATE,
  type LayerStateMap,
} from '../layers/LayerManager';
import type {
  CelestialBodyDescriptor,
  ObjectClassification,
  ScaleMode,
} from '../../types/astronomy';

/**
 * High-throughput GPU InstancedMesh renderer for tens of thousands of objects across
 * the full Solar System: Main Belt Asteroids, NEOs, PHAs, Trojans, Centaurs, Comets,
 * KBOs/TNOs, hundreds of natural satellites, thousands of artificial satellites, and
 * hundreds of spacecraft — all propagating relative to their true parent body in SoA typed buffers.
 */
export class InstancedMinorBodyField {
  public readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh | null = null;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshBasicMaterial;

  private bodies: CelestialBodyDescriptor[] = [];
  private indexById = new Map<string, number>();
  private classes: ObjectClassification[] = [];
  private bodyLayers: (keyof LayerStateMap)[] = [];
  private presentLayers = new Set<keyof LayerStateMap>();
  private parentIds: string[] = [];
  private isSatelliteOrbit = new Uint8Array(0);
  private isMinorBeltFlag = new Uint8Array(0);
  private hasNonBeltBodies = false;

  // Precomputed SoA Keplerian parameters
  private semiMajorKm = new Float64Array(0);
  private ecc = new Float32Array(0);
  private incRad = new Float32Array(0);
  private omegaBigRad = new Float32Array(0);
  private omegaSmallRad = new Float32Array(0);
  private m0Rad = new Float32Array(0);
  private meanMotionRadPerDay = new Float64Array(0);
  private scaleWeights = new Float32Array(0);

  // Precomputed parent equatorial basis (3x3 Y-up columns) when referencePlane === 'parent_equator'
  private useParentEq = new Uint8Array(0);
  private eqBasis = new Float32Array(0);

  // Precomputed per-instance parent scale context
  private satParentRadiusKm = new Float64Array(0);
  private satParentVisSchematic = new Float32Array(0);
  private satParentVisEducational = new Float32Array(0);
  private satRingOuterRatio = new Float32Array(0);

  private lastDaysTdb = Number.NaN;
  private lastScaleMode: ScaleMode | null = null;
  private lastFilterKey = '';
  private lastAnchorHash = Number.NaN;
  private lastMinorBeltVisible = true;
  private lastLayerSig = '';
  private activeRenderedCount = 0;

  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly zeroScale = new THREE.Vector3(0, 0, 0);
  private readonly fallbackOrigin = new THREE.Vector3(0, 0, 0);

  constructor() {
    this.group.name = 'instanced-solar-system-population';
    this.geometry = new THREE.IcosahedronGeometry(1, 0);
    this.material = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.82,
    });
  }

  public get count(): number {
    return this.bodies.length;
  }

  public get visibleCount(): number {
    return this.group.visible ? this.activeRenderedCount : 0;
  }

  public setBodies(
    instancedBodies: readonly CelestialBodyDescriptor[],
    parentBodiesById?: ReadonlyMap<string, CelestialBodyDescriptor>,
  ): void {
    this.bodies = instancedBodies.filter((b) => b.orbit !== null);
    this.indexById.clear();
    this.presentLayers.clear();
    const n = this.bodies.length;

    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = null;
    }

    this.lastDaysTdb = Number.NaN;
    this.lastLayerSig = '';
    this.activeRenderedCount = 0;
    this.hasNonBeltBodies = false;
    if (n === 0) return;

    this.classes = new Array<ObjectClassification>(n);
    this.bodyLayers = new Array<keyof LayerStateMap>(n);
    this.parentIds = new Array<string>(n);
    this.isSatelliteOrbit = new Uint8Array(n);
    this.isMinorBeltFlag = new Uint8Array(n);
    this.semiMajorKm = new Float64Array(n);
    this.ecc = new Float32Array(n);
    this.incRad = new Float32Array(n);
    this.omegaBigRad = new Float32Array(n);
    this.omegaSmallRad = new Float32Array(n);
    this.m0Rad = new Float32Array(n);
    this.meanMotionRadPerDay = new Float64Array(n);
    this.scaleWeights = new Float32Array(n);

    this.useParentEq = new Uint8Array(n);
    this.eqBasis = new Float32Array(n * 9);
    this.satParentRadiusKm = new Float64Array(n);
    this.satParentVisSchematic = new Float32Array(n);
    this.satParentVisEducational = new Float32Array(n);
    this.satRingOuterRatio = new Float32Array(n);

    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const color = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const b = this.bodies[i];
      const o = b.orbit!;
      const pId = b.parentId ?? 'sun';
      this.indexById.set(b.id, i);
      this.classes[i] = inferClassification(b);
      const layerId = classifyBodyToLayer(b);
      this.bodyLayers[i] = layerId;
      this.presentLayers.add(layerId);
      this.parentIds[i] = pId;

      const isSat = pId !== 'sun' && b.parentId !== null;
      this.isSatelliteOrbit[i] = isSat ? 1 : 0;

      const isBelt =
        b.category === 'asteroid' ||
        b.category === 'comet' ||
        b.category === 'kuiper_belt_object' ||
        b.category === 'trans_neptunian_object';
      this.isMinorBeltFlag[i] = isBelt ? 1 : 0;
      if (!isBelt) this.hasNonBeltBodies = true;

      this.semiMajorKm[i] = o.semiMajorAxisKm;
      this.ecc[i] = Math.min(Math.max(o.eccentricity, 0), 0.9998);
      this.incRad[i] = o.inclinationDeg * DEG_TO_RAD;
      this.omegaBigRad[i] = o.ascendingNodeDeg * DEG_TO_RAD;
      this.omegaSmallRad[i] = o.argPeriapsisDeg * DEG_TO_RAD;
      this.m0Rad[i] = o.meanAnomalyJ2000Deg * DEG_TO_RAD;
      // Preserve true sub-day orbital angular speed (critical for LEO satellites & inner moons)
      this.meanMotionRadPerDay[i] = TWO_PI / Math.max(o.orbitalPeriodDays, 1e-4);
      this.scaleWeights[i] = isSat ? 0.52 : 1.0;

      // Precompute parent equatorial Laplace transform basis in Y-up coordinates
      if (o.referencePlane === 'parent_equator' && b.parentId) {
        this.useParentEq[i] = 1;
        const c0 = eclipJ2000ToThreeYUp(
          parentEquatorToEclipJ2000Vec(b.parentId, threeYUpToEclipJ2000([1, 0, 0])),
        );
        const c1 = eclipJ2000ToThreeYUp(
          parentEquatorToEclipJ2000Vec(b.parentId, threeYUpToEclipJ2000([0, 1, 0])),
        );
        const c2 = eclipJ2000ToThreeYUp(
          parentEquatorToEclipJ2000Vec(b.parentId, threeYUpToEclipJ2000([0, 0, 1])),
        );
        const base = i * 9;
        this.eqBasis[base] = c0[0];
        this.eqBasis[base + 1] = c0[1];
        this.eqBasis[base + 2] = c0[2];
        this.eqBasis[base + 3] = c1[0];
        this.eqBasis[base + 4] = c1[1];
        this.eqBasis[base + 5] = c1[2];
        this.eqBasis[base + 6] = c2[0];
        this.eqBasis[base + 7] = c2[1];
        this.eqBasis[base + 8] = c2[2];
      }

      const parentDesc = parentBodiesById?.get(pId);
      if (isSat && parentDesc) {
        this.satParentRadiusKm[i] = parentDesc.physical.radiusKm;
        this.satParentVisSchematic[i] = kmToSceneRadius(
          parentDesc.physical.radiusKm,
          'compressed',
          parentDesc.category,
          parentDesc.schematicRadiusScale ?? 1,
        );
        this.satParentVisEducational[i] = kmToSceneRadius(
          parentDesc.physical.radiusKm,
          'educational',
          parentDesc.category,
          parentDesc.schematicRadiusScale ?? 1,
        );
        this.satRingOuterRatio[i] = parentDesc.rings?.outerRadiusRatio ?? 0;
      }

      color.set(b.accentHex || '#94a3b8');
      this.mesh.setColorAt(i, color);
    }
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.mesh);
  }

  private resolveParentOrigin(
    i: number,
    parentPositions: THREE.Vector3 | ReadonlyMap<string, THREE.Vector3>,
  ): THREE.Vector3 {
    if (parentPositions instanceof THREE.Vector3) {
      return parentPositions;
    }
    return (
      parentPositions.get(this.parentIds[i]) ??
      parentPositions.get('sun') ??
      this.fallbackOrigin
    );
  }

  private computeInstanceScenePos(
    i: number,
    daysSinceJ2000Tdb: number,
    scaleMode: ScaleMode,
    parentPositions: THREE.Vector3 | ReadonlyMap<string, THREE.Vector3>,
    out: THREE.Vector3,
  ): void {
    const e = this.ecc[i];
    let M = (this.m0Rad[i] + this.meanMotionRadPerDay[i] * daysSinceJ2000Tdb) % TWO_PI;
    if (M < 0) M += TWO_PI;
    if (M > Math.PI) M -= TWO_PI;

    let E =
      e > 0.85 && Math.abs(M) < 0.35
        ? Math.sign(M || 1) * Math.cbrt(6 * Math.abs(M) + 1e-9)
        : M + Math.sign(Math.sin(M)) * 0.85 * e;

    for (let it = 0; it < 7; it++) {
      const sinE = Math.sin(E);
      const cosE = Math.cos(E);
      const f = E - e * sinE - M;
      const f1 = 1 - e * cosE;
      const dE = f / (f1 - (f * e * sinE) / (2 * f1));
      E -= dE;
      if (Math.abs(dE) < 1e-6) break;
    }

    const cosE = Math.cos(E);
    const sinE = Math.sin(E);
    const a = this.semiMajorKm[i];
    const r = a * (1 - e * cosE);
    const xOrb = a * (cosE - e);
    const yOrb = a * Math.sqrt(Math.max(0, 1 - e * e)) * sinE;

    const cosO = Math.cos(this.omegaBigRad[i]);
    const sinO = Math.sin(this.omegaBigRad[i]);
    const cosW = Math.cos(this.omegaSmallRad[i]);
    const sinW = Math.sin(this.omegaSmallRad[i]);
    const cosI = Math.cos(this.incRad[i]);
    const sinI = Math.sin(this.incRad[i]);

    const xEcl =
      (cosO * cosW - sinO * sinW * cosI) * xOrb +
      (-cosO * sinW - sinO * cosW * cosI) * yOrb;
    const yEcl =
      (sinO * cosW + cosO * sinW * cosI) * xOrb +
      (-sinO * sinW + cosO * cosW * cosI) * yOrb;
    const zEcl = sinW * sinI * xOrb + cosW * sinI * yOrb;

    // Default Y-up coordinates
    let ux = xEcl;
    let uy = zEcl;
    let uz = -yEcl;

    if (this.useParentEq[i] === 1) {
      const base = i * 9;
      const rx =
        this.eqBasis[base] * ux +
        this.eqBasis[base + 3] * uy +
        this.eqBasis[base + 6] * uz;
      const ry =
        this.eqBasis[base + 1] * ux +
        this.eqBasis[base + 4] * uy +
        this.eqBasis[base + 7] * uz;
      const rz =
        this.eqBasis[base + 2] * ux +
        this.eqBasis[base + 5] * uy +
        this.eqBasis[base + 8] * uz;
      ux = rx;
      uy = ry;
      uz = rz;
    }

    const isSat = this.isSatelliteOrbit[i] === 1;
    const canonicalMode = normalizeScaleMode(scaleMode);
    let satCtx: SatelliteScaleContext | undefined;
    if (isSat && canonicalMode !== 'true_scale' && this.satParentRadiusKm[i] > 0) {
      satCtx = {
        parentRadiusKm: this.satParentRadiusKm[i],
        parentSceneRadius:
          canonicalMode === 'educational'
            ? this.satParentVisEducational[i]
            : this.satParentVisSchematic[i],
        parentHasRings: this.satRingOuterRatio[i] > 0,
        ringOuterRatio: this.satRingOuterRatio[i] || undefined,
      };
    }

    const scaledDist = kmToSceneDistance(r, canonicalMode, isSat, satCtx);
    const factor = r > 1 ? scaledDist / r : 0;
    const parentOrigin = this.resolveParentOrigin(i, parentPositions);

    out.set(
      parentOrigin.x + ux * factor,
      parentOrigin.y + uy * factor,
      parentOrigin.z + uz * factor,
    );
  }

  /**
   * Computes the current 3D scene position for an instanced object around its parent body.
   */
  public getBodyScenePosition(
    id: string,
    daysSinceJ2000Tdb: number,
    scaleMode: ScaleMode,
    parentPositions: THREE.Vector3 | ReadonlyMap<string, THREE.Vector3>,
    out: THREE.Vector3,
  ): boolean {
    const idx = this.indexById.get(id);
    if (idx === undefined) return false;
    this.computeInstanceScenePos(idx, daysSinceJ2000Tdb, scaleMode, parentPositions, out);
    return true;
  }

  public update(
    daysSinceJ2000Tdb: number,
    scaleMode: ScaleMode,
    parentPositions: THREE.Vector3 | ReadonlyMap<string, THREE.Vector3>,
    layersOrBeltsVisible: boolean | Readonly<LayerStateMap>,
    activeClassFilter: ObjectClassification | 'ALL' = 'ALL',
  ): void {
    const layerState: Readonly<LayerStateMap> =
      typeof layersOrBeltsVisible === 'boolean'
        ? { ...DEFAULT_LAYER_STATE, minorBelts: layersOrBeltsVisible }
        : layersOrBeltsVisible;

    const visibleMinorBelts = layerState.minorBelts;
    let anyPresentLayerEnabled = false;
    for (const lid of this.presentLayers) {
      if (layerState[lid]) {
        anyPresentLayerEnabled = true;
        break;
      }
    }

    const hasVisibleGroup =
      anyPresentLayerEnabled && (visibleMinorBelts || this.hasNonBeltBodies) && this.mesh !== null;
    this.group.visible = hasVisibleGroup;
    if (!this.group.visible || !this.mesh) {
      this.activeRenderedCount = 0;
      return;
    }

    const layerSig = `${Number(layerState.planets)}${Number(layerState.naturalSatellites)}${Number(layerState.dwarfPlanets)}${Number(layerState.comets)}${Number(layerState.asteroids)}${Number(layerState.spacecraft)}${Number(visibleMinorBelts)}`;
    const filterKey = String(activeClassFilter);
    const anchorHash =
      parentPositions instanceof THREE.Vector3
        ? parentPositions.x + parentPositions.y * 3 + parentPositions.z * 7
        : (parentPositions.get('sun')?.x ?? 0) +
          (parentPositions.get('earth')?.x ?? 0) * 1.3 +
          (parentPositions.get('saturn')?.x ?? 0) * 1.7;

    if (
      daysSinceJ2000Tdb === this.lastDaysTdb &&
      scaleMode === this.lastScaleMode &&
      filterKey === this.lastFilterKey &&
      anchorHash === this.lastAnchorHash &&
      visibleMinorBelts === this.lastMinorBeltVisible &&
      layerSig === this.lastLayerSig
    ) {
      return;
    }

    this.lastDaysTdb = daysSinceJ2000Tdb;
    this.lastScaleMode = scaleMode;
    this.lastFilterKey = filterKey;
    this.lastAnchorHash = anchorHash;
    this.lastMinorBeltVisible = visibleMinorBelts;
    this.lastLayerSig = layerSig;

    const canonicalMode = normalizeScaleMode(scaleMode);
    const n = this.bodies.length;
    const baseScale =
      canonicalMode === 'true_scale'
        ? 0.04
        : canonicalMode === 'educational'
          ? 0.11
          : 0.16;

    const filterAll = activeClassFilter === 'ALL';
    const isCometGroup = activeClassFilter === 'Comet';
    const isTelescopeGroup = activeClassFilter === 'Space Telescope';
    let visibleTotal = 0;

    for (let i = 0; i < n; i++) {
      if (!layerState[this.bodyLayers[i]] || (!visibleMinorBelts && this.isMinorBeltFlag[i] === 1)) {
        this.dummyPos.set(0, 0, 0);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.zeroScale);
        this.mesh.setMatrixAt(i, this.dummyMatrix);
        continue;
      }

      const cls = this.classes[i];
      const matchesFilter =
        filterAll ||
        cls === activeClassFilter ||
        (isCometGroup && (cls === 'Short-Period Comet' || cls === 'Long-Period Comet')) ||
        (isTelescopeGroup && cls === 'Lagrange Point Observatory');

      if (!matchesFilter) {
        this.dummyPos.set(0, 0, 0);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.zeroScale);
        this.mesh.setMatrixAt(i, this.dummyMatrix);
        continue;
      }

      this.computeInstanceScenePos(
        i,
        daysSinceJ2000Tdb,
        scaleMode,
        parentPositions,
        this.dummyPos,
      );
      this.dummyScale.setScalar(baseScale * this.scaleWeights[i]);
      this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.mesh.setMatrixAt(i, this.dummyMatrix);
      visibleTotal += 1;
    }

    this.activeRenderedCount = visibleTotal;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = null;
    }
    this.geometry.dispose();
    this.material.dispose();
  }
}
