import * as THREE from 'three';

export interface PickTarget {
  bodyId: string;
  hitMesh: THREE.Mesh;
  worldPosition: THREE.Vector3;
}

/**
 * Dual-stage celestial body picker combining exact Three.js raycasting
 * with screen-space proximity fallback for distant moons and spacecraft.
 */
export class SelectionManager {
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly tmpProjected = new THREE.Vector3();

  public pickBody(
    clientX: number,
    clientY: number,
    rect: DOMRect,
    camera: THREE.Camera,
    targets: readonly PickTarget[],
    screenFallbackRadiusPx = 22,
  ): string | null {
    if (rect.width <= 0 || rect.height <= 0 || targets.length === 0) {
      return null;
    }

    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    this.pointerNdc.x = (localX / rect.width) * 2 - 1;
    this.pointerNdc.y = -(localY / rect.height) * 2 + 1;

    // Stage 1: Exact 3D ray intersection against body hit-spheres
    this.raycaster.setFromCamera(this.pointerNdc, camera);
    const meshes = targets.map((t) => t.hitMesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length > 0) {
      const hitId = hits[0].object.userData.bodyId;
      if (typeof hitId === 'string') {
        return hitId;
      }
    }

    // Stage 2: Screen-space proximity fallback so distant planets/moons remain clickable
    let closestId: string | null = null;
    let closestDistSq = screenFallbackRadiusPx * screenFallbackRadiusPx;

    for (const target of targets) {
      this.tmpProjected.copy(target.worldPosition).project(camera);
      if (this.tmpProjected.z < -1 || this.tmpProjected.z > 1) continue;

      const sx = (this.tmpProjected.x * 0.5 + 0.5) * rect.width;
      const sy = (-this.tmpProjected.y * 0.5 + 0.5) * rect.height;
      const dx = sx - localX;
      const dy = sy - localY;
      const distSq = dx * dx + dy * dy;

      if (distSq < closestDistSq) {
        closestDistSq = distSq;
        closestId = target.bodyId;
      }
    }

    return closestId;
  }
}
