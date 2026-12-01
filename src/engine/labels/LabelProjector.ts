import * as THREE from 'three';
import type { CelestialBodyDescriptor, ProjectedLabel } from '../../types/astronomy';

export interface LabelProjectionInput {
  body: CelestialBodyDescriptor;
  worldPosition: THREE.Vector3;
  visualRadius: number;
  heliocentricOrParentDistanceKm: number;
}

const CATEGORY_PRIORITY: Record<CelestialBodyDescriptor['category'], number> = {
  star: 6,
  terrestrial: 5,
  gas_giant: 5,
  ice_giant: 5,
  dwarf_planet: 4,
  lagrange_observatory: 3,
  spacecraft: 3,
  artificial_satellite: 2,
  comet: 3,
  asteroid: 2,
  kuiper_belt_object: 2,
  trans_neptunian_object: 2,
  moon: 2,
};

/**
 * Projects 3D world positions of celestial bodies onto 2D viewport coordinates,
 * computes distance-adaptive opacity, and resolves screen-space label collisions
 * so labels remain clean and legible at every zoom level.
 */
export class LabelProjector {
  private readonly tmpVec = new THREE.Vector3();

  public project(params: {
    inputs: readonly LabelProjectionInput[];
    camera: THREE.Camera;
    cameraTargetId: string;
    selectedBodyId: string;
    hoveredBodyId: string | null;
    viewportWidth: number;
    viewportHeight: number;
    enabled: boolean;
  }): ProjectedLabel[] {
    const {
      inputs,
      camera,
      cameraTargetId,
      selectedBodyId,
      hoveredBodyId,
      viewportWidth,
      viewportHeight,
      enabled,
    } = params;

    if (!enabled || viewportWidth <= 0 || viewportHeight <= 0) {
      return [];
    }

    interface Candidate {
      label: ProjectedLabel;
      priority: number;
      camDist: number;
    }

    const candidates: Candidate[] = [];
    const camPos = camera.position;

    for (const item of inputs) {
      const { body, worldPosition, visualRadius, heliocentricOrParentDistanceKm } = item;
      const isSelected = body.id === selectedBodyId;
      const isHovered = body.id === hoveredBodyId;

      this.tmpVec.copy(worldPosition);
      const camDist = camPos.distanceTo(this.tmpVec);
      this.tmpVec.project(camera);

      // Clip behind camera or outside NDC bounds
      if (this.tmpVec.z < -1 || this.tmpVec.z > 1) {
        continue;
      }

      const screenX = (this.tmpVec.x * 0.5 + 0.5) * viewportWidth;
      const screenY = (-this.tmpVec.y * 0.5 + 0.5) * viewportHeight;

      if (
        screenX < -60 ||
        screenX > viewportWidth + 60 ||
        screenY < -40 ||
        screenY > viewportHeight + 40
      ) {
        continue;
      }

      // Distance-adaptive visibility for moons & spacecraft so system overview stays clean
      let opacity = 1.0;
      const isSubBody =
        body.category === 'moon' ||
        body.category === 'spacecraft' ||
        body.category === 'artificial_satellite' ||
        body.category === 'lagrange_observatory';
      const isMinorBody =
        body.category === 'asteroid' ||
        body.category === 'comet' ||
        body.category === 'kuiper_belt_object' ||
        body.category === 'trans_neptunian_object';
      const isFocusedChild =
        body.parentId === cameraTargetId || body.parentId === selectedBodyId;

      if ((isSubBody || isMinorBody) && !isSelected && !isHovered && !isFocusedChild) {
        const fadeLimit = isMinorBody ? 95 : 42;
        if (camDist > fadeLimit) {
          continue;
        }
        opacity = THREE.MathUtils.clamp(
          1.0 - (camDist - fadeLimit * 0.45) / (fadeLimit * 0.55),
          0.0,
          0.9,
        );
      }

      // Lift label slightly above the visual sphere center in screen space
      const verticalLift = Math.min(28, Math.max(10, (visualRadius / Math.max(camDist, 0.5)) * 220));

      const priority =
        (isSelected ? 100 : 0) +
        (isHovered ? 50 : 0) +
        (CATEGORY_PRIORITY[body.category] ?? 1);

      candidates.push({
        priority,
        camDist,
        label: {
          id: body.id,
          name: body.name,
          designation: body.designation,
          category: body.category,
          accentHex: body.accentHex,
          screenX,
          screenY: screenY - verticalLift,
          visible: true,
          opacity,
          distanceKm: heliocentricOrParentDistanceKm,
          isSelected,
          isHovered,
          parentId: body.parentId,
        },
      });
    }

    // Sort highest priority first, then nearer to camera
    candidates.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.camDist - b.camDist;
    });

    // Greedy 2D AABB collision filtering
    const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const results: ProjectedLabel[] = [];

    for (const candidate of candidates) {
      const lbl = candidate.label;
      const estWidth = Math.max(78, lbl.name.length * 7.5 + 28);
      const estHeight = 24;
      const box = {
        x1: lbl.screenX - estWidth * 0.5,
        y1: lbl.screenY - estHeight,
        x2: lbl.screenX + estWidth * 0.5,
        y2: lbl.screenY + 4,
      };

      const collides =
        !lbl.isSelected &&
        !lbl.isHovered &&
        placedBoxes.some(
          (other) =>
            box.x1 < other.x2 &&
            box.x2 > other.x1 &&
            box.y1 < other.y2 &&
            box.y2 > other.y1,
        );

      if (!collides) {
        placedBoxes.push(box);
        results.push(lbl);
      }
    }

    return results;
  }
}
