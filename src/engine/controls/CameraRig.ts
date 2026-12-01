import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DEG_TO_RAD } from '../../astronomy/constants';
import type { CameraMode } from '../../types/astronomy';

export interface CameraFlyToOptions {
  targetPosition: THREE.Vector3;
  cameraPosition: THREE.Vector3;
  minDistance: number;
  maxDistance?: number;
  durationSec?: number;
  cinematicArc?: boolean;
}

export interface SurfaceUpdateParams {
  bodyWorldPos: THREE.Vector3;
  bodyWorldQuaternion: THREE.Quaternion;
  visualRadius: number;
  latDeg: number;
  lonDeg: number;
  azimuthDeg: number;
  elevationDeg: number;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * Multi-mode astronomical camera rig supporting:
 * - Orbit Body (damped orbital pan/rotate/zoom locked to moving target)
 * - Follow Body (velocity-aligned trailing chase corridor with spring damping)
 * - Surface Observer (body-fixed horizon planetarium view with local zenith up-vector)
 * - Free Camera (6-DOF inertial damped flight with optional focus gimbal tracking)
 * - Cinematic Fly-To Transitions (quintic smootherstep + mid-course ecliptic arc lift)
 */
export class CameraRig {
  public readonly controls: OrbitControls;
  private readonly camera: THREE.PerspectiveCamera;

  private mode: CameraMode = 'orbit';
  private focusTrackingEnabled = true;

  private trackedBodyId = 'sun';
  private lastTrackedPosition = new THREE.Vector3(0, 0, 0);
  private hasTrackedPosition = false;

  // Cinematic transition state
  private transitionActive = false;
  private transitionElapsed = 0;
  private transitionDuration = 1.25;
  private transitionArcLift = 0;
  private startCameraPos = new THREE.Vector3();
  private endCameraPos = new THREE.Vector3();
  private startTargetPos = new THREE.Vector3();
  private endTargetPos = new THREE.Vector3();
  private startUp = new THREE.Vector3(0, 1, 0);
  private pendingTargetOffset = new THREE.Vector3();

  // Velocity-aligned follow smoothing state
  private readonly chaseVelSmoothed = new THREE.Vector3(0, 0, 0);

  // 6-DOF Free Flight state
  private readonly activeFlightKeys = new Set<string>();
  private readonly flightVelocity = new THREE.Vector3(0, 0, 0);

  // Scratch vectors to avoid per-frame allocations
  private readonly tmpDelta = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpDesiredOffset = new THREE.Vector3();
  private readonly tmpArcVec = new THREE.Vector3();
  private onUserInterrupt?: () => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    onUserInterrupt?: () => void,
  ) {
    this.camera = camera;
    this.onUserInterrupt = onUserInterrupt;

    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.068;
    this.controls.enablePan = true;
    this.controls.panSpeed = 0.75;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 1.15;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.minDistance = 0.0005;
    this.controls.maxDistance = 450_000;

    this.controls.addEventListener('start', this.handleUserInteractionStart);
  }

  private handleUserInteractionStart = (): void => {
    if (this.transitionActive) {
      this.transitionActive = false;
      this.camera.up.copy(WORLD_UP);
      this.onUserInterrupt?.();
    }
  };

  public getMode(): CameraMode {
    return this.mode;
  }

  public setMode(nextMode: CameraMode): void {
    if (this.mode === nextMode) return;
    const leavingSurface = this.mode === 'surface' && nextMode !== 'surface';
    this.mode = nextMode;
    this.controls.enabled = nextMode !== 'surface';
    this.flightVelocity.set(0, 0, 0);

    if (leavingSurface) {
      this.camera.up.copy(WORLD_UP);
    }
  }

  public isFocusTrackingEnabled(): boolean {
    return this.focusTrackingEnabled;
  }

  public setFocusTracking(enabled: boolean): void {
    this.focusTrackingEnabled = enabled;
  }

  public setFlightKey(code: string, pressed: boolean): void {
    if (pressed) {
      this.activeFlightKeys.add(code);
    } else {
      this.activeFlightKeys.delete(code);
    }
  }

  public clearFlightKeys(): void {
    this.activeFlightKeys.clear();
    this.flightVelocity.set(0, 0, 0);
  }

  public getTrackedBodyId(): string {
    return this.trackedBodyId;
  }

  public setTrackedBody(bodyId: string, currentWorldPos: THREE.Vector3): void {
    this.trackedBodyId = bodyId;
    this.lastTrackedPosition.copy(currentWorldPos);
    this.hasTrackedPosition = true;
    this.chaseVelSmoothed.set(0, 0, 0);
  }

  public isTransitioning(): boolean {
    return this.transitionActive;
  }

  public flyTo(bodyId: string, options: CameraFlyToOptions): void {
    this.trackedBodyId = bodyId;
    this.lastTrackedPosition.copy(options.targetPosition);
    this.hasTrackedPosition = true;
    this.flightVelocity.set(0, 0, 0);

    if (this.mode !== 'surface') {
      this.controls.enabled = true;
    }

    this.controls.minDistance = Math.max(0.0003, options.minDistance);
    this.controls.maxDistance = options.maxDistance ?? 450_000;

    this.startCameraPos.copy(this.camera.position);
    this.startTargetPos.copy(this.controls.target);
    this.endTargetPos.copy(options.targetPosition);
    this.endCameraPos.copy(options.cameraPosition);
    this.pendingTargetOffset.subVectors(this.endCameraPos, this.endTargetPos);
    this.startUp.copy(this.camera.up);

    const travelDist = this.startTargetPos.distanceTo(this.endTargetPos);
    this.transitionArcLift =
      options.cinematicArc === false || travelDist < 1.5
        ? 0
        : Math.min(travelDist * 0.18, 65);

    this.transitionElapsed = 0;
    this.transitionDuration = options.durationSec ?? 1.25;
    this.transitionActive = true;
  }

  /**
   * Adjusts zoom smoothly by a multiplicative distance factor (< 1 zooms in, > 1 zooms out).
   */
  public zoomByFactor(factor: number): void {
    if (this.mode === 'surface') return;
    this.transitionActive = false;
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const currentDist = offset.length();
    const nextDist = THREE.MathUtils.clamp(
      currentDist * factor,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    offset.setLength(nextDist);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  public getDistanceToTarget(): number {
    return this.camera.position.distanceTo(this.controls.target);
  }

  public getOffsetVector(): THREE.Vector3 {
    return new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
  }

  /**
   * Captures current view parameters relative to a body radius for saving Camera Bookmarks.
   */
  public captureViewState(bodyVisualRadius: number): {
    offsetDirection: [number, number, number];
    distanceInRadii: number;
  } {
    const offset = this.getOffsetVector();
    const dist = Math.max(offset.length(), 1e-4);
    const dir = offset.normalize();
    return {
      offsetDirection: [dir.x, dir.y, dir.z],
      distanceInRadii: dist / Math.max(bodyVisualRadius, 0.0004),
    };
  }

  /**
   * Re-anchors camera target and offset seamlessly when switching visualization scale modes,
   * preserving viewing orientation and relative framing without breaking navigation.
   */
  public reanchorForScaleTransition(params: {
    targetWorldPos: THREE.Vector3;
    nextOffset: THREE.Vector3;
    minDistance: number;
    maxDistance?: number;
  }): void {
    const { targetWorldPos, nextOffset, minDistance, maxDistance = 450_000 } = params;
    this.transitionActive = false;
    this.lastTrackedPosition.copy(targetWorldPos);
    this.hasTrackedPosition = true;
    this.controls.minDistance = Math.max(0.0003, minDistance);
    this.controls.maxDistance = maxDistance;
    this.controls.target.copy(targetWorldPos);
    this.camera.position.copy(targetWorldPos).add(nextOffset);
    this.controls.update();
  }

  /**
   * Updates body-fixed Surface Observer horizon framing (zenith camera.up aligned to
   * local planetary surface normal rotating with axial tilt and sidereal spin).
   */
  public updateSurfaceObserver(params: SurfaceUpdateParams): void {
    const {
      bodyWorldPos,
      bodyWorldQuaternion,
      visualRadius,
      latDeg,
      lonDeg,
      azimuthDeg,
      elevationDeg,
    } = params;

    const lat = latDeg * DEG_TO_RAD;
    const lon = lonDeg * DEG_TO_RAD;

    const localNormal = new THREE.Vector3(
      Math.cos(lat) * Math.cos(lon),
      Math.sin(lat),
      Math.cos(lat) * Math.sin(lon),
    ).normalize();

    const worldNormal = localNormal.clone().applyQuaternion(bodyWorldQuaternion).normalize();
    const northAxis = WORLD_UP.clone().applyQuaternion(bodyWorldQuaternion).normalize();

    // Tangent East = normalize(northAxis x worldNormal)
    const east = new THREE.Vector3().crossVectors(northAxis, worldNormal);
    if (east.lengthSq() < 1e-6) {
      east.set(1, 0, 0).applyQuaternion(bodyWorldQuaternion);
    }
    east.normalize();
    const north = new THREE.Vector3().crossVectors(worldNormal, east).normalize();

    const az = azimuthDeg * DEG_TO_RAD;
    const el = THREE.MathUtils.clamp(elevationDeg, -10, 88) * DEG_TO_RAD;
    const horiz = new THREE.Vector3()
      .addScaledVector(north, Math.cos(az))
      .addScaledVector(east, Math.sin(az))
      .normalize();
    const lookDir = new THREE.Vector3()
      .addScaledVector(horiz, Math.cos(el))
      .addScaledVector(worldNormal, Math.sin(el))
      .normalize();

    const eyeRadius = visualRadius * 1.018;
    this.camera.position.copy(bodyWorldPos).addScaledVector(worldNormal, eyeRadius);
    this.camera.up.copy(worldNormal);
    this.controls.target
      .copy(this.camera.position)
      .addScaledVector(lookDir, Math.max(visualRadius * 3.0, 0.5));
    this.camera.lookAt(this.controls.target);
    this.lastTrackedPosition.copy(bodyWorldPos);
    this.hasTrackedPosition = true;
  }

  private applyFreeFlightStep(
    deltaSec: number,
    currentTrackedWorldPos?: THREE.Vector3,
  ): void {
    const dt = Math.min(deltaSec, 0.05);
    const boost =
      this.activeFlightKeys.has('ShiftLeft') || this.activeFlightKeys.has('ShiftRight')
        ? 3.2
        : 1.0;

    const camForward = new THREE.Vector3();
    this.camera.getWorldDirection(camForward);
    const camRight = new THREE.Vector3().crossVectors(camForward, this.camera.up).normalize();
    const camUp = new THREE.Vector3().crossVectors(camRight, camForward).normalize();

    const wishDir = new THREE.Vector3(0, 0, 0);
    if (this.activeFlightKeys.has('KeyW') || this.activeFlightKeys.has('ArrowUp')) {
      wishDir.add(camForward);
    }
    if (this.activeFlightKeys.has('KeyS') || this.activeFlightKeys.has('ArrowDown')) {
      wishDir.sub(camForward);
    }
    if (this.activeFlightKeys.has('KeyD') || this.activeFlightKeys.has('ArrowRight')) {
      wishDir.add(camRight);
    }
    if (this.activeFlightKeys.has('KeyA') || this.activeFlightKeys.has('ArrowLeft')) {
      wishDir.sub(camRight);
    }
    if (this.activeFlightKeys.has('KeyE')) {
      wishDir.add(camUp);
    }
    if (this.activeFlightKeys.has('KeyQ')) {
      wishDir.sub(camUp);
    }

    const baseSpeed = Math.max(this.getDistanceToTarget() * 0.85, 0.35) * boost;
    if (wishDir.lengthSq() > 0) {
      wishDir.normalize();
      this.flightVelocity.addScaledVector(wishDir, baseSpeed * dt * 6.0);
    }

    // Smooth exponential inertial damping
    const damping = Math.exp(-5.5 * dt);
    this.flightVelocity.multiplyScalar(damping);

    if (this.flightVelocity.lengthSq() > 1e-10) {
      this.tmpDelta.copy(this.flightVelocity).multiplyScalar(dt);
      this.camera.position.add(this.tmpDelta);
      if (!this.focusTrackingEnabled) {
        this.controls.target.add(this.tmpDelta);
      }
    }

    if (this.focusTrackingEnabled && currentTrackedWorldPos) {
      this.controls.target.lerp(currentTrackedWorldPos, 1 - Math.exp(-8.0 * dt));
    }
  }

  /**
   * Advances camera tracking, follow smoothing, free-flight kinematics, and
   * cinematic curved fly-to transitions on every render frame.
   */
  public update(
    deltaSec: number,
    currentTrackedWorldPos?: THREE.Vector3,
    surfaceParams?: SurfaceUpdateParams,
  ): void {
    const dt = Math.min(deltaSec, 0.05);

    // Surface Observer Mode uses direct planetarium zenith coordinates
    if (this.mode === 'surface' && !this.transitionActive && surfaceParams) {
      this.updateSurfaceObserver(surfaceParams);
      return;
    }

    // 1. Track moving celestial body delta (when Focus Tracking enabled or flying to moving target)
    if (currentTrackedWorldPos && this.hasTrackedPosition) {
      this.tmpDelta.subVectors(currentTrackedWorldPos, this.lastTrackedPosition);
      this.lastTrackedPosition.copy(currentTrackedWorldPos);

      if (this.transitionActive) {
        if (this.tmpDelta.lengthSq() > 0) {
          this.endTargetPos.copy(currentTrackedWorldPos);
          this.endCameraPos.copy(currentTrackedWorldPos).add(this.pendingTargetOffset);
        }
      } else if (this.focusTrackingEnabled && this.mode === 'orbit') {
        if (this.tmpDelta.lengthSq() > 0) {
          this.controls.target.add(this.tmpDelta);
          this.camera.position.add(this.tmpDelta);
        }
      } else if (this.focusTrackingEnabled && this.mode === 'follow') {
        // Prograde trajectory-aligned chase camera with smooth exponential spring damping
        this.controls.target.add(this.tmpDelta);
        this.camera.position.add(this.tmpDelta);

        if (dt > 0 && this.tmpDelta.lengthSq() > 1e-10) {
          this.tmpForward.copy(this.tmpDelta).normalize();
          this.chaseVelSmoothed.lerp(this.tmpForward, 1 - Math.exp(-3.2 * dt));
          if (this.chaseVelSmoothed.lengthSq() > 0.25) {
            this.chaseVelSmoothed.normalize();
            const currentDist = Math.max(this.getDistanceToTarget(), this.controls.minDistance);
            // Compute gentle trailing prograde chase vector behind & slightly above orbital tangent
            this.tmpDesiredOffset
              .copy(this.chaseVelSmoothed)
              .multiplyScalar(-0.88)
              .addScaledVector(WORLD_UP, 0.32)
              .normalize()
              .multiplyScalar(currentDist);
            this.tmpUp.subVectors(this.camera.position, this.controls.target);
            this.tmpRight.lerpVectors(
              this.tmpUp,
              this.tmpDesiredOffset,
              1 - Math.exp(-1.4 * dt),
            );
            this.tmpRight.setLength(currentDist);
            this.camera.position.copy(this.controls.target).add(this.tmpRight);
          }
        }
      }
    }

    // 2. Smoothly interpolate curved cinematic fly-to transitions
    if (this.transitionActive) {
      this.transitionElapsed += dt;
      const rawT = Math.min(this.transitionElapsed / this.transitionDuration, 1);
      // Quintic smootherstep for silky acceleration and deceleration
      const eased = rawT * rawT * rawT * (rawT * (rawT * 6 - 15) + 10);

      this.controls.target.lerpVectors(this.startTargetPos, this.endTargetPos, eased);
      this.camera.position.lerpVectors(this.startCameraPos, this.endCameraPos, eased);

      if (this.transitionArcLift > 0) {
        const arcFactor = Math.sin(Math.PI * eased) * this.transitionArcLift;
        this.tmpArcVec.set(0, arcFactor, 0);
        this.camera.position.add(this.tmpArcVec);
      }

      if (this.mode !== 'surface') {
        this.camera.up.lerpVectors(this.startUp, WORLD_UP, eased).normalize();
      }

      if (rawT >= 1) {
        this.transitionActive = false;
        if (this.mode !== 'surface') {
          this.camera.up.copy(WORLD_UP);
        }
      }
    } else if (this.mode === 'free') {
      this.applyFreeFlightStep(dt, currentTrackedWorldPos);
    }

    this.controls.update();
  }

  public dispose(): void {
    this.controls.removeEventListener('start', this.handleUserInteractionStart);
    this.controls.dispose();
  }
}
