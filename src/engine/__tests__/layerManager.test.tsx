import * as THREE from 'three';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { CORE_SOLAR_SYSTEM_BODIES } from '../../astronomy/catalog';
import { generateMinorBodyPopulation } from '../../astronomy/CelestialDatabase';
import {
  buildStartupBodiesForEnabledLayers,
  getLoadedLazyDatasets,
  resetLazyDatasetCache,
} from '../../astronomy/lazyCatalogs';
import { LabelOverlay } from '../../components/LabelOverlay';
import { LayersPanel } from '../../components/LayersPanel';
import { LabelProjector } from '../labels/LabelProjector';
import {
  DEFAULT_LAYER_STATE,
  LayerManager,
  buildLayerStateForPreset,
} from '../layers/LayerManager';
import { InstancedMinorBodyField } from '../renderers/InstancedMinorBodyField';
import { createInitialRegistry, useSimulationStore } from '../../state/simulationStore';

describe('Layer-Based Rendering System, Lazy Loading & Performance', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
    resetLazyDatasetCache();
  });

  it('enforces exact default startup layer state and omits disabled lazy datasets', () => {
    expect(DEFAULT_LAYER_STATE.planets).toBe(true);
    expect(DEFAULT_LAYER_STATE.comets).toBe(true);
    expect(DEFAULT_LAYER_STATE.spacecraft).toBe(true);
    expect(DEFAULT_LAYER_STATE.trails).toBe(true);
    expect(DEFAULT_LAYER_STATE.orbits).toBe(true);
    expect(DEFAULT_LAYER_STATE.labels).toBe(true);
    expect(DEFAULT_LAYER_STATE.icons).toBe(true);
    expect(DEFAULT_LAYER_STATE.userInterface).toBe(true);

    expect(DEFAULT_LAYER_STATE.naturalSatellites).toBe(false);
    expect(DEFAULT_LAYER_STATE.dwarfPlanets).toBe(false);
    expect(DEFAULT_LAYER_STATE.asteroids).toBe(false);

    const startupBodies = buildStartupBodiesForEnabledLayers(DEFAULT_LAYER_STATE);
    const startupRegistry = createInitialRegistry(DEFAULT_LAYER_STATE);

    expect(startupRegistry.size).toBe(startupBodies.length);
    expect(startupBodies.length).toBeLessThan(CORE_SOLAR_SYSTEM_BODIES.length);
    expect(startupBodies.some((b) => b.category === 'moon')).toBe(false);
    expect(startupBodies.some((b) => b.category === 'dwarf_planet')).toBe(false);
    expect(startupBodies.some((b) => b.category === 'asteroid')).toBe(false);
    expect(startupBodies.some((b) => b.classification === 'Planet')).toBe(true);
    expect(startupBodies.some((b) => b.category === 'comet')).toBe(true);
    expect(startupBodies.some((b) => b.category === 'spacecraft')).toBe(true);
    expect(getLoadedLazyDatasets()).toHaveLength(0);
  });

  it('applies all 4 presets cleanly and supports extensible category registration', () => {
    const essential = buildLayerStateForPreset('essential');
    expect(essential.planets).toBe(true);
    expect(essential.spacecraft).toBe(true);
    expect(essential.labels).toBe(true);
    expect(essential.naturalSatellites).toBe(false);
    expect(essential.trails).toBe(false);
    expect(essential.orbits).toBe(false);
    expect(essential.icons).toBe(false);

    const missionPlanning = buildLayerStateForPreset('mission-planning');
    expect(missionPlanning.planets).toBe(true);
    expect(missionPlanning.naturalSatellites).toBe(true);
    expect(missionPlanning.spacecraft).toBe(true);
    expect(missionPlanning.trails).toBe(true);
    expect(missionPlanning.orbits).toBe(true);
    expect(missionPlanning.labels).toBe(true);
    expect(missionPlanning.asteroids).toBe(false);

    const smallBody = buildLayerStateForPreset('small-body');
    expect(smallBody.asteroids).toBe(true);
    expect(smallBody.comets).toBe(true);
    expect(smallBody.dwarfPlanets).toBe(true);
    expect(smallBody.labels).toBe(true);
    expect(smallBody.planets).toBe(false);
    expect(smallBody.spacecraft).toBe(false);

    const full = buildLayerStateForPreset('full-scientific');
    expect(full.planets).toBe(true);
    expect(full.naturalSatellites).toBe(true);
    expect(full.dwarfPlanets).toBe(true);
    expect(full.comets).toBe(true);
    expect(full.asteroids).toBe(true);
    expect(full.spacecraft).toBe(true);
    expect(full.trails).toBe(true);
    expect(full.orbits).toBe(true);
    expect(full.labels).toBe(true);
    expect(full.icons).toBe(true);
    expect(full.userInterface).toBe(true);

    const mgr = new LayerManager(smallBody);
    mgr.syncCatalogObjects(CORE_SOLAR_SYSTEM_BODIES);
    const active = mgr.filterActiveBodies(CORE_SOLAR_SYSTEM_BODIES);
    // Sun (star anchor) + asteroids + comets + dwarfs + KBOs + TNOs active; planets/moons/spacecraft suspended
    expect(active.some((b) => b.id === 'sun')).toBe(true);
    expect(active.some((b) => b.id === 'earth')).toBe(false);
    expect(active.some((b) => b.category === 'moon')).toBe(false);
    expect(active.some((b) => b.category === 'asteroid')).toBe(true);
    expect(active.some((b) => b.category === 'comet')).toBe(true);
    expect(active.some((b) => b.category === 'dwarf_planet')).toBe(true);

    // Future custom category mapping without modifying core enum/switch logic
    mgr.registerCategoryMapping('interstellar_probe', 'spacecraft');
    const customLayer = mgr.getLayerForBody({
      id: 'oumuamua-probe',
      category: 'interstellar_probe' as unknown as 'spacecraft',
    });
    expect(customLayer).toBe('spacecraft');
  });

  it('suspends InstancedMinorBodyField CPU/GPU updates when Asteroids layer is disabled', () => {
    const field = new InstancedMinorBodyField();
    const asteroids = generateMinorBodyPopulation(3_000, 9911, 1);
    field.setBodies(asteroids);

    const parentPositions = new Map<string, THREE.Vector3>([
      ['sun', new THREE.Vector3(0, 0, 0)],
    ]);

    // When asteroids layer is disabled while comets stays enabled, asteroid instances are culled cleanly
    field.update(0, 'compressed', parentPositions, {
      ...DEFAULT_LAYER_STATE,
      asteroids: false,
      dwarfPlanets: false,
      comets: true,
      minorBelts: true,
    });
    expect(field.visibleCount).toBeLessThan(3_000);

    // When all small-body layers are disabled, entire GPU InstancedMesh group suspends (0 updates)
    field.update(0, 'compressed', parentPositions, {
      ...DEFAULT_LAYER_STATE,
      asteroids: false,
      dwarfPlanets: false,
      comets: false,
      minorBelts: true,
    });
    expect(field.group.visible).toBe(false);
    expect(field.visibleCount).toBe(0);

    // Enabling Asteroids + Comets + Dwarf Planets activates the full 3,000-body field
    field.update(0, 'compressed', parentPositions, {
      ...DEFAULT_LAYER_STATE,
      asteroids: true,
      dwarfPlanets: true,
      comets: true,
      minorBelts: true,
    });
    expect(field.group.visible).toBe(true);
    expect(field.visibleCount).toBe(3_000);
    field.dispose();
  });

  it('suspends label/icon projection when layers or category are disabled and isolates Labels vs Icons', () => {
    const projector = new LabelProjector();
    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 10_000);
    camera.position.set(0, 10, 50);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
    const inputs = [
      {
        body: earth,
        worldPosition: new THREE.Vector3(0, 0, 0),
        visualRadius: 1,
        heliocentricOrParentDistanceKm: 149_597_870,
      },
    ];

    const empty = projector.project({
      inputs,
      camera,
      cameraTargetId: 'sun',
      selectedBodyId: 'earth',
      hoveredBodyId: null,
      viewportWidth: 1280,
      viewportHeight: 720,
      enabled: false,
    });
    expect(empty).toHaveLength(0);

    const projected = projector.project({
      inputs,
      camera,
      cameraTargetId: 'sun',
      selectedBodyId: 'earth',
      hoveredBodyId: null,
      viewportWidth: 1280,
      viewportHeight: 720,
      enabled: true,
    });
    expect(projected).toHaveLength(1);

    useSimulationStore.setState({
      projectedLabels: projected,
      layers: { ...DEFAULT_LAYER_STATE, labels: false, icons: true },
    });

    const { rerender } = render(<LabelOverlay />);
    // Text hidden while icon targeting button stays active
    const iconBtn = screen.getByRole('button', { name: 'Earth' });
    expect(iconBtn).toBeInTheDocument();
    expect(screen.queryByText('149.60 M km')).not.toBeInTheDocument();

    act(() => {
      useSimulationStore.setState({
        layers: { ...DEFAULT_LAYER_STATE, labels: false, icons: false },
      });
    });
    rerender(<LabelOverlay />);
    expect(screen.queryByRole('button', { name: 'Earth' })).not.toBeInTheDocument();
  });

  it('persists layer changes to localStorage and renders all 11 required toggles in LayersPanel', async () => {
    await act(async () => {
      await useSimulationStore.getState().applyLayerPreset('startup-default');
    });
    useSimulationStore.setState({ isLayersOpen: true });

    render(<LayersPanel />);

    expect(
      screen.getByRole('dialog', { name: /Render and Simulation Layers/i }),
    ).toBeInTheDocument();

    const requiredSwitches = [
      'Toggle Planets',
      'Toggle Natural Satellites',
      'Toggle Dwarf Planets',
      'Toggle Comets',
      'Toggle Asteroids',
      'Toggle Spacecraft',
      'Toggle Trails',
      'Toggle Orbits',
      'Toggle Labels',
      'Toggle Icons',
      'Toggle User Interface',
    ];
    for (const label of requiredSwitches) {
      expect(screen.getByRole('switch', { name: label })).toBeInTheDocument();
    }

    // Activate Natural Satellites and confirm persistence & lazy load
    fireEvent.click(screen.getByRole('switch', { name: 'Toggle Natural Satellites' }));
    await act(async () => {
      await useSimulationStore.getState().setLayerEnabled('naturalSatellites', true);
    });
    expect(useSimulationStore.getState().layers.naturalSatellites).toBe(true);
    expect(useSimulationStore.getState().lazyDatasetsLoaded).toContain('naturalSatellites');

    const storedRaw = window.localStorage.getItem('aether.v1.layerConfig');
    expect(storedRaw).toBeTruthy();
    const parsed = JSON.parse(storedRaw!);
    expect(parsed.layers.naturalSatellites).toBe(true);
  });

  it('measures CPU frame time, object count, memory footprint, and GPU submission reduction', () => {
    const engine = useSimulationStore.getState().ephemerisEngine;
    const baselineBodies = CORE_SOLAR_SYSTEM_BODIES;
    const startupBodies = buildStartupBodiesForEnabledLayers(DEFAULT_LAYER_STATE);
    const parentPos = new Map<string, THREE.Vector3>([['sun', new THREE.Vector3(0, 0, 0)]]);

    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 10_000);
    camera.position.set(110, 125, 175);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const projector = new LabelProjector();
    const baselineField = new InstancedMinorBodyField();
    const minorPop = generateMinorBodyPopulation(5_000, 1337, 1);
    baselineField.setBodies(minorPop);

    const startupField = new InstancedMinorBodyField();

    // Estimate JSON serialized footprint of deferred vs active catalogs
    const baselineCatalogBytes = JSON.stringify(baselineBodies).length;
    const startupCatalogBytes = JSON.stringify(startupBodies).length;

    // Scenario A (Before): Eager full catalog + 5,000 minor bodies + full label projection
    const frames = 120;
    const startA = performance.now();
    for (let f = 0; f < frames; f++) {
      const tdbDays = f * 0.5;
      const eph = engine.computeSystemState(baselineBodies, tdbDays);
      baselineField.update(tdbDays, 'compressed', parentPos, {
        ...DEFAULT_LAYER_STATE,
        asteroids: true,
        dwarfPlanets: true,
        comets: true,
        minorBelts: true,
      });
      const projInputs = baselineBodies.map((b) => ({
        body: b,
        worldPosition: new THREE.Vector3(...(eph.get(b.id)?.heliocentricPositionKm ?? [0, 0, 0])).multiplyScalar(1e-6),
        visualRadius: 1,
        heliocentricOrParentDistanceKm: eph.get(b.id)?.heliocentricDistanceKm ?? 0,
      }));
      projector.project({
        inputs: projInputs,
        camera,
        cameraTargetId: 'sun',
        selectedBodyId: 'earth',
        hoveredBodyId: null,
        viewportWidth: 1280,
        viewportHeight: 720,
        enabled: true,
      });
    }
    const elapsedAMs = performance.now() - startA;

    // Scenario B (After): Layer-managed Default Startup (Moons, Dwarfs, Asteroids deferred & suspended)
    const mgr = new LayerManager(DEFAULT_LAYER_STATE);
    mgr.syncCatalogObjects(startupBodies);
    const startB = performance.now();
    for (let f = 0; f < frames; f++) {
      const tdbDays = f * 0.5;
      const active = mgr.filterActiveBodies(startupBodies);
      const eph = engine.computeSystemState(active, tdbDays);
      startupField.update(tdbDays, 'compressed', parentPos, mgr.getState());
      const projInputs = active.map((b) => ({
        body: b,
        worldPosition: new THREE.Vector3(...(eph.get(b.id)?.heliocentricPositionKm ?? [0, 0, 0])).multiplyScalar(1e-6),
        visualRadius: 1,
        heliocentricOrParentDistanceKm: eph.get(b.id)?.heliocentricDistanceKm ?? 0,
      }));
      projector.project({
        inputs: projInputs,
        camera,
        cameraTargetId: 'sun',
        selectedBodyId: 'earth',
        hoveredBodyId: null,
        viewportWidth: 1280,
        viewportHeight: 720,
        enabled: true,
      });
    }
    const elapsedBMs = performance.now() - startB;

    baselineField.dispose();
    startupField.dispose();

    const avgFrameAMs = elapsedAMs / frames;
    const avgFrameBMs = elapsedBMs / frames;
    const objectReductionPct =
      ((baselineBodies.length - startupBodies.length) / baselineBodies.length) * 100;
    const catalogMemoryReductionPct =
      ((baselineCatalogBytes - startupCatalogBytes) / baselineCatalogBytes) * 100;

    console.info(
      '[LAYER_BENCHMARK]',
      JSON.stringify({
        frames,
        baselineHeroCount: baselineBodies.length,
        startupHeroCount: startupBodies.length,
        heroObjectReductionPct: Number(objectReductionPct.toFixed(1)),
        baselineTotalWithBelt: baselineBodies.length + minorPop.length,
        startupTotalWithLazyBelt: startupBodies.length,
        baselineCatalogBytes,
        startupCatalogBytes,
        catalogMemoryReductionPct: Number(catalogMemoryReductionPct.toFixed(1)),
        avgFrameAMs: Number(avgFrameAMs.toFixed(3)),
        avgFrameBMs: Number(avgFrameBMs.toFixed(3)),
        cpuSpeedupX: Number((avgFrameAMs / Math.max(avgFrameBMs, 0.001)).toFixed(2)),
      }),
    );

    expect(startupBodies.length).toBeLessThan(baselineBodies.length);
    expect(startupCatalogBytes).toBeLessThan(baselineCatalogBytes);
    expect(avgFrameBMs).toBeLessThan(avgFrameAMs);
  });
});
