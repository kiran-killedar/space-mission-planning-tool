import { create } from 'zustand';
import { APP_ENV } from '../config/env';
import { safeStorageGet, safeStorageSet } from '../utils/storage';
import { BodyCatalogRegistry } from '../astronomy/BodyCatalogRegistry';
import {
  buildStartupBodiesForEnabledLayers,
  getLoadedLazyDatasets,
  loadLazyDataset,
  type LazyDatasetKey,
} from '../astronomy/lazyCatalogs';
import { INITIAL_CAMERA_BOOKMARKS, getCameraPreset } from '../astronomy/cameraPresets';
import { J2000_UTC_MS, MS_PER_DAY, normalizeScaleMode } from '../astronomy/constants';
import {
  ScientificEphemerisEngine,
  defaultEphemerisEngine,
} from '../astronomy/ephemerisEngine';
import { parseHorizonsVectorsOutput } from '../astronomy/jplHorizons';
import type { FullSystemExpansionConfig } from '../astronomy/fullSolarSystemGenerator';
import {
  DatasetUpdateManager,
  parseRawDatasetPayload,
  type DataValidationReport,
  type DatasetIngestionResult,
  type DatasetPackageInput,
  type DatasetVersionRecord,
} from '../astronomy/dataUpdateSystem';
import {
  createFutureMoonDescriptor,
  type FutureMoonInput,
} from '../astronomy/satelliteSystem';
import type {
  DiscoveryCategoryFilter,
  DiscoverySearchField,
} from '../astronomy/objectDiscovery';
import { generateNavigationConstellation } from '../astronomy/spacecraftFramework';
import {
  runScientificValidationSuite,
  type ScientificValidationReport,
} from '../astronomy/validationFramework';
import { SimulationClock } from '../astronomy/SimulationClock';
import {
  ASTRONOMICAL_MILESTONES,
  DAYS_PER_JULIAN_YEAR,
  SPEED_PRESETS,
  type AstronomicalTimeSnapshot,
  type TimeMode,
} from '../astronomy/timeEngine';
import {
  DEFAULT_LAYER_STATE,
  LAYER_DEFINITIONS,
  LayerManager,
  getLazyDatasetsRequiredForLayers,
  inferMatchingPreset,
  type LayerPerformanceSnapshot,
  type LayerPresetId,
  type LayerStateMap,
} from '../engine/layers/LayerManager';
import type {
  CameraBookmark,
  CameraMode,
  CameraPresetId,
  CelestialBodyDescriptor,
  CoordinateOrigin,
  DatasetProviderType,
  ObjectClassification,
  ProjectedLabel,
  ReferenceFrame,
  ScaleMode,
  SpacecraftCategoryType,
  SurfaceObserverConfig,
} from '../types/astronomy';

export type SimulationLayers = LayerStateMap;

const LAZY_DATASET_COUNTS: Record<LazyDatasetKey, number> = {
  naturalSatellites: 24,
  dwarfPlanets: 9,
  asteroids: 8,
};

interface PersistedLayerConfig {
  layers?: Partial<Record<keyof LayerStateMap, unknown>>;
  preset?: LayerPresetId;
}

function loadInitialLayerState(): LayerStateMap {
  const saved = safeStorageGet<PersistedLayerConfig | null>('layerConfig', null);
  const next: LayerStateMap = { ...DEFAULT_LAYER_STATE };
  if (saved?.layers && typeof saved.layers === 'object') {
    for (const def of LAYER_DEFINITIONS) {
      const candidate = saved.layers[def.id];
      if (typeof candidate === 'boolean') {
        next[def.id] = candidate;
      }
    }
  }
  return next;
}

function persistLayerConfig(layers: LayerStateMap, preset: LayerPresetId): void {
  safeStorageSet('layerConfig', { layers, preset });
}

function computeDeferredCatalogCount(): number {
  const loaded = new Set(getLoadedLazyDatasets());
  let deferred = 0;
  for (const key of Object.keys(LAZY_DATASET_COUNTS) as LazyDatasetKey[]) {
    if (!loaded.has(key)) {
      deferred += LAZY_DATASET_COUNTS[key];
    }
  }
  return deferred;
}

export interface CameraCommand {
  nonce: number;
  kind: 'preset' | 'focus-body' | 'bookmark';
  presetId?: CameraPresetId;
  bodyId?: string;
  bookmark?: CameraBookmark;
}

export interface SimulationState {
  registry: BodyCatalogRegistry;
  bodies: CelestialBodyDescriptor[];
  heroBodies: CelestialBodyDescriptor[];
  instancedBodies: CelestialBodyDescriptor[];
  totalCatalogCount: number;
  activeClassFilter: ObjectClassification | 'ALL';
  catalogLoadProgress: {
    loading: boolean;
    loaded: number;
    total: number;
    percent: number;
  };
  customBodyIds: string[];

  /** Authoritative scientific ephemeris engine (Horizons + JPL Standish + ELP + SSB). */
  ephemerisEngine: ScientificEphemerisEngine;
  coordinateOrigin: CoordinateOrigin;
  referenceFrame: ReferenceFrame;
  horizonsTablesCount: number;

  /** Authoritative scientific simulation clock driving all ephemeris math. */
  clock: SimulationClock;
  epochMs: number;
  timeSnapshot: AstronomicalTimeSnapshot;
  timeMode: TimeMode;
  isLiveLocked: boolean;
  isPlaying: boolean;
  /** Simulation speed multiplier in simulated seconds per real second. */
  timeScale: number;
  timeDirection: 1 | -1;

  /** Timeline scrubber window span in days and center anchor timestamp. */
  timelineSpanDays: number;
  timelineAnchorMs: number;
  isCalendarOpen: boolean;

  selectedBodyId: string;
  hoveredBodyId: string | null;
  activePresetId: CameraPresetId | null;
  cameraCommand: CameraCommand;
  cameraMode: CameraMode;
  focusTrackingEnabled: boolean;
  surfaceObserver: SurfaceObserverConfig;
  cameraBookmarks: CameraBookmark[];
  isCameraSuiteOpen: boolean;
  liveCameraView: {
    offsetDirection: [number, number, number];
    distanceInRadii: number;
  };

  scaleMode: ScaleMode;
  layerManager: LayerManager;
  layers: LayerStateMap;
  activeLayerPreset: LayerPresetId;
  isLayersOpen: boolean;
  lazyDatasetLoading: Record<LazyDatasetKey, boolean>;
  lazyDatasetsLoaded: LazyDatasetKey[];
  layerPerformance: LayerPerformanceSnapshot;

  projectedLabels: ProjectedLabel[];
  telemetry: {
    cameraDistanceKm: number;
    cameraTargetId: string;
    fps: number;
    visibleBodyCount: number;
  };

  searchQuery: string;
  isOutlinerOpen: boolean;
  isInspectorOpen: boolean;
  isCustomPlanetOpen: boolean;
  isMoonExplorerOpen: boolean;
  moonExplorerHostId: string;
  isMissionControlOpen: boolean;
  missionFilterType: SpacecraftCategoryType | 'ALL';
  showTrajectoryHistory: boolean;
  showTrajectoryFuture: boolean;
  isDiscoveryOpen: boolean;
  discoveryCategory: DiscoveryCategoryFilter;
  discoverySearchField: DiscoverySearchField;
  dataUpdateManager: DatasetUpdateManager;
  catalogRevision: number;
  datasetVersions: DatasetVersionRecord[];
  lastValidationReport: DataValidationReport | null;
  isDataUpdatesOpen: boolean;
  isScientificValidationOpen: boolean;
  scientificValidationReport: ScientificValidationReport | null;

  // Selection & Camera Actions
  selectBody: (id: string, focusCamera?: boolean) => void;
  focusBody: (id: string) => void;
  setHoveredBody: (id: string | null) => void;
  triggerPreset: (presetId: CameraPresetId) => void;
  clearActivePreset: () => void;
  setCameraMode: (mode: CameraMode) => void;
  setFocusTracking: (enabled: boolean) => void;
  setSurfaceObserver: (patch: Partial<SurfaceObserverConfig>) => void;
  deploySurfaceObserver: (
    bodyId: string,
    latDeg?: number,
    lonDeg?: number,
    siteName?: string,
  ) => void;
  saveCameraBookmark: (label: string) => CameraBookmark;
  jumpToCameraBookmark: (id: string) => void;
  removeCameraBookmark: (id: string) => void;
  setCameraSuiteOpen: (open: boolean) => void;
  setLiveCameraView: (view: {
    offsetDirection: [number, number, number];
    distanceInRadii: number;
  }) => void;

  // Scientific Time Engine Actions
  setTimeMode: (mode: TimeMode) => void;
  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  setTimeScale: (scale: number) => void;
  applySpeedPreset: (presetId: string) => void;
  setTimeDirection: (dir: 1 | -1) => void;
  setEpochMs: (ms: number, recenterTimeline?: boolean) => void;
  setJulianDateUtc: (jdUtc: number) => void;
  stepEpochSeconds: (deltaSimSeconds: number) => void;
  advanceEpoch: (deltaRealSeconds: number) => void;
  jumpToNow: () => void;
  jumpToMilestone: (milestoneId: string) => void;
  setTimelineSpanDays: (days: number) => void;
  setCalendarOpen: (open: boolean) => void;

  // Ephemeris Frame, Origin & Horizons Actions
  setCoordinateOrigin: (origin: CoordinateOrigin) => void;
  setReferenceFrame: (frame: ReferenceFrame) => void;
  importHorizonsVectors: (bodyId: string, rawText: string, frame?: ReferenceFrame) => number;

  // Layer & Catalog Actions
  setScaleMode: (mode: ScaleMode) => void;
  toggleLayer: (layer: keyof LayerStateMap) => void;
  setLayerEnabled: (layer: keyof LayerStateMap, enabled: boolean) => Promise<void>;
  applyLayerPreset: (presetId: Exclude<LayerPresetId, 'custom'>) => Promise<void>;
  setLayersOpen: (open: boolean) => void;
  ensureLazyDatasetForLayer: (key: LazyDatasetKey) => Promise<void>;
  refreshLayerPerformance: () => void;
  setActiveClassFilter: (cls: ObjectClassification | 'ALL') => void;
  loadMinorBodyPopulation: (count: number) => Promise<void>;
  streamSmallBodies: (count: number) => Promise<void>;
  streamFullSolarSystem: (config?: Partial<FullSystemExpansionConfig>) => Promise<void>;
  registerCustomBody: (descriptor: CelestialBodyDescriptor) => void;
  registerFutureMoon: (input: FutureMoonInput) => CelestialBodyDescriptor | null;
  removeCustomBody: (id: string) => void;

  setProjectedLabels: (labels: ProjectedLabel[]) => void;
  setTelemetry: (telemetry: SimulationState['telemetry']) => void;
  setSearchQuery: (query: string) => void;
  setOutlinerOpen: (open: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  setCustomPlanetOpen: (open: boolean) => void;
  setMoonExplorerOpen: (open: boolean, hostId?: string) => void;
  setMissionControlOpen: (open: boolean) => void;
  setMissionFilterType: (filter: SpacecraftCategoryType | 'ALL') => void;
  toggleTrajectoryArc: (arc: 'history' | 'future') => void;
  spawnFullGpsConstellation: () => number;
  jumpToMissionEvent: (bodyId: string, eventEpochMs: number, targetBodyId?: string) => void;
  setDiscoveryOpen: (open: boolean) => void;
  setDiscoveryCategory: (category: DiscoveryCategoryFilter) => void;
  setDiscoverySearchField: (field: DiscoverySearchField) => void;
  setDataUpdatesOpen: (open: boolean) => void;
  validateDatasetPackage: (pkg: DatasetPackageInput) => DataValidationReport;
  ingestDatasetPackage: (pkg: DatasetPackageInput) => DatasetIngestionResult;
  ingestRawDataset: (params: {
    provider: DatasetProviderType;
    rawText: string;
    datasetName?: string;
    version?: string;
    citation?: string;
    targetBodyId?: string;
  }) => DatasetIngestionResult;
  rollbackDatasetVersion: (versionId: string) => boolean;
  setScientificValidationOpen: (open: boolean) => void;
  runScientificValidation: () => ScientificValidationReport;
}

export function createInitialRegistry(
  initialLayers: Readonly<LayerStateMap> = DEFAULT_LAYER_STATE,
): BodyCatalogRegistry {
  return new BodyCatalogRegistry(buildStartupBodiesForEnabledLayers(initialLayers));
}

function syncClockFields(clock: SimulationClock) {
  return {
    epochMs: clock.getEpochMs(),
    timeSnapshot: clock.getSnapshot(),
    timeMode: clock.getMode(),
    isLiveLocked: clock.isLive(),
    isPlaying: clock.getIsPlaying(),
    timeScale: clock.getTimeScale(),
    timeDirection: clock.getTimeDirection(),
  };
}

export const useSimulationStore = create<SimulationState>((set, get) => {
  const initialLayers = loadInitialLayerState();
  const layerManager = new LayerManager(initialLayers);
  const registry = createInitialRegistry(initialLayers);
  layerManager.syncCatalogObjects(registry.getAll());
  const dataUpdateManager = new DatasetUpdateManager();
  const clock = new SimulationClock({
    initialMode: 'current',
    initialTimeScale: 1,
    initialPlaying: true,
  });

  // Hydrate persisted lazy datasets asynchronously if enabled from a previous session
  const requiredPersistedLazy = getLazyDatasetsRequiredForLayers(initialLayers);
  if (requiredPersistedLazy.length > 0 && typeof window !== 'undefined') {
    queueMicrotask(() => {
      for (const key of requiredPersistedLazy) {
        void get().ensureLazyDatasetForLayer(key);
      }
    });
  }

  return {
    registry,
    bodies: registry.getHeroBodies(),
    heroBodies: registry.getHeroBodies(),
    instancedBodies: registry.getInstancedBodies(),
    totalCatalogCount: registry.size,
    activeClassFilter: 'ALL',
    catalogLoadProgress: {
      loading: false,
      loaded: 0,
      total: 0,
      percent: 0,
    },
    customBodyIds: [],

    ephemerisEngine: defaultEphemerisEngine,
    coordinateOrigin: 'heliocentric',
    referenceFrame: 'ECLIPJ2000',
    horizonsTablesCount: defaultEphemerisEngine.horizonsProvider.getTables().length,

    clock,
    ...syncClockFields(clock),

    timelineSpanDays: DAYS_PER_JULIAN_YEAR,
    timelineAnchorMs: clock.getEpochMs(),
    isCalendarOpen: false,

    selectedBodyId: 'earth',
    hoveredBodyId: null,
    activePresetId: 'solar-overview',
    cameraCommand: {
      nonce: 1,
      kind: 'preset',
      presetId: 'solar-overview',
    },
    cameraMode: 'orbit',
    focusTrackingEnabled: true,
    surfaceObserver: {
      bodyId: 'earth',
      siteName: 'Mauna Kea Observatory',
      latDeg: 19.82,
      lonDeg: -155.47,
      azimuthDeg: 180,
      elevationDeg: 18,
    },
    cameraBookmarks: safeStorageGet<CameraBookmark[]>(
      'cameraBookmarks',
      [...INITIAL_CAMERA_BOOKMARKS],
    ),
    isCameraSuiteOpen: false,
    liveCameraView: {
      offsetDirection: [0.55, 0.35, 0.76],
      distanceInRadii: 4.2,
    },

    scaleMode: APP_ENV.defaultScaleMode,
    layerManager,
    layers: { ...layerManager.getState() },
    activeLayerPreset: inferMatchingPreset(initialLayers),
    isLayersOpen: false,
    lazyDatasetLoading: {
      naturalSatellites: false,
      dwarfPlanets: false,
      asteroids: false,
    },
    lazyDatasetsLoaded: getLoadedLazyDatasets(),
    layerPerformance: layerManager.getPerformanceSnapshot(
      registry.size + computeDeferredCatalogCount(),
    ),

    projectedLabels: [],
    telemetry: {
      cameraDistanceKm: 0,
      cameraTargetId: 'sun',
      fps: 60,
      visibleBodyCount: registry.getAll().length,
    },

    searchQuery: '',
    isOutlinerOpen: true,
    isInspectorOpen: true,
    isCustomPlanetOpen: false,
    isMoonExplorerOpen: false,
    moonExplorerHostId: 'jupiter',
    isMissionControlOpen: false,
    missionFilterType: 'ALL',
    showTrajectoryHistory: true,
    showTrajectoryFuture: true,
    isDiscoveryOpen: false,
    discoveryCategory: 'all',
    discoverySearchField: 'all',
    dataUpdateManager,
    catalogRevision: dataUpdateManager.getCurrentRevision(),
    datasetVersions: dataUpdateManager.getVersionHistory(),
    lastValidationReport: null,
    isDataUpdatesOpen: false,
    isScientificValidationOpen: false,
    scientificValidationReport: null,

    selectBody: (id, focusCamera = true) => {
      const exists = get().registry.getById(id);
      if (!exists) return;

      set((state) => ({
        selectedBodyId: id,
        isInspectorOpen: true,
        activePresetId: focusCamera ? null : state.activePresetId,
        cameraCommand: focusCamera
          ? {
              nonce: state.cameraCommand.nonce + 1,
              kind: 'focus-body',
              bodyId: id,
            }
          : state.cameraCommand,
      }));
    },

    focusBody: (id) => {
      const exists = get().registry.getById(id);
      if (!exists) return;
      set((state) => ({
        selectedBodyId: id,
        activePresetId: null,
        cameraCommand: {
          nonce: state.cameraCommand.nonce + 1,
          kind: 'focus-body',
          bodyId: id,
        },
      }));
    },

    setHoveredBody: (id) => set({ hoveredBodyId: id }),

    triggerPreset: (presetId) => {
      const preset = getCameraPreset(presetId);
      if (!preset) return;
      set((state) => ({
        activePresetId: presetId,
        selectedBodyId: preset.targetBodyId,
        cameraMode: state.cameraMode === 'surface' ? 'orbit' : state.cameraMode,
        focusTrackingEnabled: true,
        scaleMode: preset.recommendedScaleMode
          ? normalizeScaleMode(preset.recommendedScaleMode)
          : state.scaleMode,
        cameraCommand: {
          nonce: state.cameraCommand.nonce + 1,
          kind: 'preset',
          presetId,
        },
      }));
    },

    clearActivePreset: () => set({ activePresetId: null }),

    setCameraMode: (cameraMode) =>
      set((state) => {
        if (cameraMode === 'surface') {
          const target = state.registry.getById(state.surfaceObserver.bodyId)
            ? state.surfaceObserver.bodyId
            : state.selectedBodyId !== 'sun'
              ? state.selectedBodyId
              : 'earth';
          return {
            cameraMode,
            focusTrackingEnabled: true,
            selectedBodyId: target,
            surfaceObserver: {
              ...state.surfaceObserver,
              bodyId: target,
            },
          };
        }
        return { cameraMode };
      }),

    setFocusTracking: (focusTrackingEnabled) => set({ focusTrackingEnabled }),

    setSurfaceObserver: (patch) =>
      set((state) => ({
        surfaceObserver: {
          ...state.surfaceObserver,
          ...patch,
        },
      })),

    deploySurfaceObserver: (bodyId, latDeg = 0, lonDeg = 0, siteName) => {
      const { registry: reg } = get();
      const body = reg.getById(bodyId);
      if (!body || body.id === 'sun') return;
      const defaultSite = body.missionSites?.[0];
      set((state) => ({
        cameraMode: 'surface',
        focusTrackingEnabled: true,
        selectedBodyId: bodyId,
        activePresetId: null,
        isCameraSuiteOpen: false,
        surfaceObserver: {
          bodyId,
          siteName: siteName ?? (defaultSite && latDeg === 0 && lonDeg === 0 ? defaultSite.name : `${body.name} Surface Station`),
          latDeg: latDeg === 0 && lonDeg === 0 && defaultSite ? defaultSite.latDeg : latDeg,
          lonDeg: latDeg === 0 && lonDeg === 0 && defaultSite ? defaultSite.lonDeg : lonDeg,
          azimuthDeg: state.surfaceObserver.azimuthDeg,
          elevationDeg: Math.max(state.surfaceObserver.elevationDeg, 12),
        },
      }));
    },

    saveCameraBookmark: (label) => {
      const state = get();
      const cleanLabel = label.trim() || `Vantage (${state.selectedBodyId})`;
      const bookmark: CameraBookmark = {
        id: `bm-custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        label: cleanLabel,
        createdAtIso: new Date().toISOString(),
        cameraMode: state.cameraMode,
        targetBodyId:
          state.cameraMode === 'surface'
            ? state.surfaceObserver.bodyId
            : state.selectedBodyId,
        offsetDirection: [...state.liveCameraView.offsetDirection],
        distanceInRadii: state.liveCameraView.distanceInRadii,
        scaleMode: state.scaleMode,
        epochMs: state.epochMs,
        surfaceObserver:
          state.cameraMode === 'surface'
            ? { ...state.surfaceObserver }
            : undefined,
      };
      set((prev) => {
        const next = [bookmark, ...prev.cameraBookmarks].slice(0, 32);
        safeStorageSet('cameraBookmarks', next);
        return { cameraBookmarks: next };
      });
      return bookmark;
    },

    jumpToCameraBookmark: (id) => {
      const state = get();
      const bookmark = state.cameraBookmarks.find((b) => b.id === id);
      if (!bookmark) return;
      if (!state.registry.getById(bookmark.targetBodyId)) return;

      if (bookmark.epochMs !== undefined) {
        state.clock.setEpochMs(bookmark.epochMs);
      }

      set((prev) => ({
        ...(bookmark.epochMs !== undefined ? syncClockFields(prev.clock) : {}),
        cameraMode: bookmark.cameraMode,
        focusTrackingEnabled: true,
        selectedBodyId: bookmark.targetBodyId,
        activePresetId: null,
        isCameraSuiteOpen: false,
        scaleMode: normalizeScaleMode(bookmark.scaleMode),
        surfaceObserver: bookmark.surfaceObserver
          ? { ...bookmark.surfaceObserver }
          : prev.surfaceObserver,
        cameraCommand: {
          nonce: prev.cameraCommand.nonce + 1,
          kind: 'bookmark',
          bookmark,
        },
      }));
    },

    removeCameraBookmark: (id) =>
      set((state) => {
        const next = state.cameraBookmarks.filter((b) => b.id !== id);
        safeStorageSet('cameraBookmarks', next);
        return { cameraBookmarks: next };
      }),

    setCameraSuiteOpen: (isCameraSuiteOpen) => set({ isCameraSuiteOpen }),

    setLiveCameraView: (liveCameraView) => set({ liveCameraView }),

    setTimeMode: (mode) => {
      const { clock: c } = get();
      const now = Date.now();
      if (mode === 'current') {
        c.syncToCurrentTime();
        set({
          ...syncClockFields(c),
          timelineAnchorMs: c.getEpochMs(),
        });
        return;
      }

      if (mode === 'historical') {
        if (c.getEpochMs() >= now - 5_000) {
          // Jump to J2000.0 reference epoch if not already in the past
          c.setEpochMs(J2000_UTC_MS);
        }
        if (c.getTimeScale() <= 1.05) {
          c.setTimeScale(86_400);
        }
        c.setPlaying(true);
        set({
          ...syncClockFields(c),
          timelineAnchorMs: c.getEpochMs(),
        });
        return;
      }

      // 'future' forecasting mode
      if (c.getEpochMs() <= now + 5_000) {
        c.setEpochMs(now + 10 * DAYS_PER_JULIAN_YEAR * MS_PER_DAY);
      }
      if (c.getTimeScale() <= 1.05) {
        c.setTimeScale(86_400);
      }
      c.setTimeDirection(1);
      c.setPlaying(true);
      set({
        ...syncClockFields(c),
        timelineAnchorMs: c.getEpochMs(),
      });
    },

    setPlaying: (playing) => {
      const { clock: c } = get();
      c.setPlaying(playing);
      set(syncClockFields(c));
    },

    togglePlaying: () => {
      const { clock: c } = get();
      c.setPlaying(!c.getIsPlaying());
      set(syncClockFields(c));
    },

    setTimeScale: (scale) => {
      const { clock: c } = get();
      c.setTimeScale(scale);
      set(syncClockFields(c));
    },

    applySpeedPreset: (presetId) => {
      const preset = SPEED_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const { clock: c } = get();
      c.setTimeScale(preset.secondsPerSecond);
      if (preset.secondsPerSecond === 1 && c.isLive()) {
        c.syncToCurrentTime();
      }
      set(syncClockFields(c));
    },

    setTimeDirection: (dir) => {
      const { clock: c } = get();
      c.setTimeDirection(dir);
      set(syncClockFields(c));
    },

    setEpochMs: (ms, recenterTimeline = true) => {
      const { clock: c, timelineAnchorMs, timelineSpanDays } = get();
      c.setEpochMs(ms);
      const halfSpanMs = (timelineSpanDays * MS_PER_DAY) / 2;
      const outOfWindow = Math.abs(ms - timelineAnchorMs) > halfSpanMs;
      set({
        ...syncClockFields(c),
        timelineAnchorMs: recenterTimeline || outOfWindow ? ms : timelineAnchorMs,
      });
    },

    setJulianDateUtc: (jdUtc) => {
      const { clock: c } = get();
      c.setJulianDateUtc(jdUtc);
      set({
        ...syncClockFields(c),
        timelineAnchorMs: c.getEpochMs(),
      });
    },

    stepEpochSeconds: (deltaSimSeconds) => {
      const { clock: c, timelineAnchorMs, timelineSpanDays } = get();
      const nextMs = c.stepBySeconds(deltaSimSeconds);
      const halfSpanMs = (timelineSpanDays * MS_PER_DAY) / 2;
      const outOfWindow = Math.abs(nextMs - timelineAnchorMs) > halfSpanMs;
      set({
        ...syncClockFields(c),
        timelineAnchorMs: outOfWindow ? nextMs : timelineAnchorMs,
      });
    },

    advanceEpoch: (deltaRealSeconds) => {
      const { clock: c } = get();
      if (!c.getIsPlaying() || deltaRealSeconds <= 0) return;
      c.tick(deltaRealSeconds);
      set(syncClockFields(c));
    },

    jumpToNow: () => {
      const { clock: c } = get();
      c.syncToCurrentTime();
      set({
        ...syncClockFields(c),
        timelineAnchorMs: c.getEpochMs(),
      });
    },

    jumpToMilestone: (milestoneId) => {
      const milestone = ASTRONOMICAL_MILESTONES.find((m) => m.id === milestoneId);
      if (!milestone) return;
      const { clock: c, registry: reg } = get();
      c.setEpochMs(milestone.epochMs);
      if (c.getTimeScale() <= 1.05) {
        c.setTimeScale(3_600);
      }
      if (milestone.focusBodyId === 'moon' && !reg.getById('moon')) {
        void get().setLayerEnabled('naturalSatellites', true).then(() => {
          if (get().registry.getById('moon')) {
            get().selectBody('moon', true);
          }
        });
      }
      const focusTarget =
        milestone.focusBodyId && reg.getById(milestone.focusBodyId)
          ? milestone.focusBodyId
          : milestone.focusBodyId === 'moon'
            ? 'moon'
            : undefined;

      set((state) => ({
        ...syncClockFields(c),
        timelineAnchorMs: milestone.epochMs,
        isCalendarOpen: false,
        selectedBodyId: focusTarget ?? state.selectedBodyId,
        activePresetId: focusTarget ? null : state.activePresetId,
        cameraCommand:
          focusTarget && reg.getById(focusTarget)
            ? {
                nonce: state.cameraCommand.nonce + 1,
                kind: 'focus-body',
                bodyId: focusTarget,
              }
            : state.cameraCommand,
      }));
    },

    setTimelineSpanDays: (days) =>
      set((state) => ({
        timelineSpanDays: Math.max(1, days),
        timelineAnchorMs: state.epochMs,
      })),

    setCalendarOpen: (isCalendarOpen) => set({ isCalendarOpen }),

    setCoordinateOrigin: (coordinateOrigin) => set({ coordinateOrigin }),
    setReferenceFrame: (referenceFrame) => set({ referenceFrame }),
    importHorizonsVectors: (bodyId, rawText, frame = 'ECLIPJ2000') => {
      const { ephemerisEngine, registry: reg } = get();
      const body = reg.getById(bodyId);
      const samples = parseHorizonsVectorsOutput(rawText, frame, 'KM-S');
      ephemerisEngine.horizonsProvider.registerTable({
        bodyId,
        naifId: body?.naifId ?? 0,
        centerNaifId: body?.parentId === 'earth' ? 399 : 10,
        frame,
        samples,
      });
      set({
        horizonsTablesCount: ephemerisEngine.horizonsProvider.getTables().length,
      });
      return samples.length;
    },

    setScaleMode: (mode) => set({ scaleMode: normalizeScaleMode(mode) }),

    ensureLazyDatasetForLayer: async (key) => {
      const state = get();
      if (state.lazyDatasetLoading[key]) return;
      set((prev) => ({
        lazyDatasetLoading: { ...prev.lazyDatasetLoading, [key]: true },
      }));
      try {
        const res = await loadLazyDataset(key);
        const { registry: reg, layerManager: lm } = get();
        reg.bulkRegister(res.bodies);
        const allBodies = reg.getAll();
        lm.syncCatalogObjects(allBodies);
        const loaded = getLoadedLazyDatasets();
        lm.recordFrameTelemetry({ lazyDatasetsLoaded: loaded });
        const hero = reg.getHeroBodies();
        set({
          bodies: hero,
          heroBodies: hero,
          instancedBodies: reg.getInstancedBodies(),
          totalCatalogCount: reg.size,
          lazyDatasetLoading: { ...get().lazyDatasetLoading, [key]: false },
          lazyDatasetsLoaded: loaded,
          layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
        });
      } catch {
        set((prev) => ({
          lazyDatasetLoading: { ...prev.lazyDatasetLoading, [key]: false },
        }));
      }
    },

    refreshLayerPerformance: () => {
      const { layerManager: lm, registry: reg } = get();
      const loaded = getLoadedLazyDatasets();
      lm.recordFrameTelemetry({ lazyDatasetsLoaded: loaded });
      set({
        lazyDatasetsLoaded: loaded,
        layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
      });
    },

    toggleLayer: (layer) => {
      const { layerManager: lm, registry: reg } = get();
      const enabled = lm.toggleLayer(layer);
      const nextLayers = { ...lm.getState() };
      const preset = lm.getActivePreset();
      persistLayerConfig(nextLayers, preset);

      set({
        layers: nextLayers,
        activeLayerPreset: preset,
        layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
      });

      if (enabled) {
        const def = LAYER_DEFINITIONS.find((d) => d.id === layer);
        if (def?.lazyDatasetKey) {
          void get().ensureLazyDatasetForLayer(def.lazyDatasetKey);
        }
      }
    },

    setLayerEnabled: async (layer, enabled) => {
      const { layerManager: lm, registry: reg } = get();
      lm.setLayer(layer, enabled);
      const nextLayers = { ...lm.getState() };
      const preset = lm.getActivePreset();
      persistLayerConfig(nextLayers, preset);

      set({
        layers: nextLayers,
        activeLayerPreset: preset,
        layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
      });

      if (enabled) {
        const def = LAYER_DEFINITIONS.find((d) => d.id === layer);
        if (def?.lazyDatasetKey) {
          await get().ensureLazyDatasetForLayer(def.lazyDatasetKey);
        }
      }
    },

    applyLayerPreset: async (presetId) => {
      const { layerManager: lm, registry: reg } = get();
      const nextLayers = lm.applyPreset(presetId);
      persistLayerConfig(nextLayers, presetId);
      set({
        layers: nextLayers,
        activeLayerPreset: presetId,
        layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
      });

      const requiredLazy = getLazyDatasetsRequiredForLayers(nextLayers);
      if (requiredLazy.length > 0) {
        await Promise.all(requiredLazy.map((key) => get().ensureLazyDatasetForLayer(key)));
      }
    },

    setLayersOpen: (isLayersOpen) => set({ isLayersOpen }),

    setActiveClassFilter: (activeClassFilter) => set({ activeClassFilter }),

    loadMinorBodyPopulation: async (count) => {
      const { generateMinorBodyPopulation } = await import('../astronomy/CelestialDatabase');
      const { registry: reg, layerManager: lm } = get();
      const startSeq = reg.getInstancedBodies().length + 1;
      const batch = generateMinorBodyPopulation(count, 424242, startSeq);
      reg.bulkRegister(batch);
      lm.syncCatalogObjects(reg.getAll());
      set({
        heroBodies: reg.getHeroBodies(),
        instancedBodies: reg.getInstancedBodies(),
        bodies: reg.getHeroBodies(),
        totalCatalogCount: reg.size,
        layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
      });
    },

    streamSmallBodies: async (count) => {
      const { streamSmallBodyCatalog } = await import('../astronomy/smallBodyLoader');
      const { registry: reg, layerManager: lm } = get();
      const startSeq = reg.getInstancedBodies().length + 1;
      set({
        catalogLoadProgress: { loading: true, loaded: 0, total: count, percent: 0 },
      });
      await streamSmallBodyCatalog(count, reg.database, startSeq, {
        chunkSize: 2_500,
        onProgress: (p) => {
          lm.syncCatalogObjects(reg.getAll());
          set({
            instancedBodies: reg.getInstancedBodies(),
            totalCatalogCount: reg.size,
            catalogLoadProgress: {
              loading: p.loaded < p.total,
              loaded: p.loaded,
              total: p.total,
              percent: p.percent,
            },
            layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
          });
        },
      });
    },

    streamFullSolarSystem: async (config) => {
      const { streamFullSolarSystemExpansion } = await import(
        '../astronomy/fullSolarSystemGenerator'
      );
      const { registry: reg, layerManager: lm } = get();
      set({
        catalogLoadProgress: { loading: true, loaded: 0, total: 100, percent: 0 },
      });
      await streamFullSolarSystemExpansion(reg.database, config, {
        chunkSize: 3_500,
        onProgress: (p) => {
          const hero = reg.getHeroBodies();
          lm.syncCatalogObjects(reg.getAll());
          set({
            bodies: hero,
            heroBodies: hero,
            instancedBodies: reg.getInstancedBodies(),
            totalCatalogCount: reg.size,
            catalogLoadProgress: {
              loading: p.loaded < p.total,
              loaded: p.loaded,
              total: p.total,
              percent: p.percent,
            },
            layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
          });
        },
      });
    },

    registerCustomBody: (descriptor) => {
      const { registry: reg, layerManager: lm } = get();
      reg.registerBody(descriptor);
      lm.registerObject(descriptor);
      const hero = reg.getHeroBodies();
      set((state) => ({
        bodies: hero,
        heroBodies: hero,
        instancedBodies: reg.getInstancedBodies(),
        totalCatalogCount: reg.size,
        customBodyIds: state.customBodyIds.includes(descriptor.id)
          ? state.customBodyIds
          : [...state.customBodyIds, descriptor.id],
        selectedBodyId: descriptor.id,
        activePresetId: null,
        cameraCommand: {
          nonce: state.cameraCommand.nonce + 1,
          kind: 'focus-body',
          bodyId: descriptor.id,
        },
        layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
      }));
    },

    registerFutureMoon: (input) => {
      const { registry: reg, layerManager: lm } = get();
      const hostBody = reg.getById(input.parentId);
      if (!hostBody) return null;

      const moon = createFutureMoonDescriptor(input, hostBody);
      reg.registerBody(moon);
      lm.registerObject(moon);
      const hero = reg.getHeroBodies();
      set((state) => ({
        bodies: hero,
        heroBodies: hero,
        instancedBodies: reg.getInstancedBodies(),
        totalCatalogCount: reg.size,
        customBodyIds: [...state.customBodyIds, moon.id],
        selectedBodyId: moon.id,
        activePresetId: null,
        cameraCommand: {
          nonce: state.cameraCommand.nonce + 1,
          kind: 'focus-body',
          bodyId: moon.id,
        },
        layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
      }));
      return moon;
    },

    removeCustomBody: (id) => {
      const { registry: reg, layerManager: lm, selectedBodyId } = get();
      const removed = reg.unregisterBody(id);
      if (!removed) return;
      lm.unregisterObject(id);
      const hero = reg.getHeroBodies();
      set((state) => ({
        bodies: hero,
        heroBodies: hero,
        instancedBodies: reg.getInstancedBodies(),
        totalCatalogCount: reg.size,
        customBodyIds: state.customBodyIds.filter((cid) => cid !== id),
        selectedBodyId: selectedBodyId === id ? 'sun' : selectedBodyId,
        layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
      }));
    },

    setProjectedLabels: (projectedLabels) => set({ projectedLabels }),
    setTelemetry: (telemetry) => set({ telemetry }),
    setSearchQuery: (searchQuery) => set({ searchQuery }),
    setOutlinerOpen: (isOutlinerOpen) => set({ isOutlinerOpen }),
    setInspectorOpen: (isInspectorOpen) => set({ isInspectorOpen }),
    setCustomPlanetOpen: (isCustomPlanetOpen) => set({ isCustomPlanetOpen }),
    setMoonExplorerOpen: (isMoonExplorerOpen, hostId) => {
      if (isMoonExplorerOpen && !get().layers.naturalSatellites) {
        void get().setLayerEnabled('naturalSatellites', true);
      }
      set((state) => ({
        isMoonExplorerOpen,
        moonExplorerHostId: hostId ?? state.moonExplorerHostId,
      }));
    },

    setMissionControlOpen: (isMissionControlOpen) => set({ isMissionControlOpen }),

    setMissionFilterType: (missionFilterType) => set({ missionFilterType }),

    toggleTrajectoryArc: (arc) =>
      set((state) =>
        arc === 'history'
          ? { showTrajectoryHistory: !state.showTrajectoryHistory }
          : { showTrajectoryFuture: !state.showTrajectoryFuture },
      ),

    spawnFullGpsConstellation: () => {
      const { registry: reg } = get();
      const sats = generateNavigationConstellation({
        constellationName: 'GPS III',
        idPrefix: 'gps-iii',
        parentId: 'earth',
        planes: 6,
        satsPerPlane: 4,
        semiMajorAxisKm: 26_560,
        inclinationDeg: 55.0,
        orbitalPeriodDays: 0.4986,
        launchDateIso: '2018-12-23T13:51:00Z',
        agency: 'USSF / NASA',
        accentHex: '#34d399',
      });
      for (const sat of sats) {
        reg.registerBody(sat);
        get().layerManager.registerObject(sat);
      }
      const hero = reg.getHeroBodies();
      set({
        bodies: hero,
        heroBodies: hero,
        instancedBodies: reg.getInstancedBodies(),
        totalCatalogCount: reg.size,
        layerPerformance: get().layerManager.getPerformanceSnapshot(
          reg.size + computeDeferredCatalogCount(),
        ),
      });
      return sats.length;
    },

    jumpToMissionEvent: (bodyId, eventEpochMs, targetBodyId) => {
      const { clock: c, registry: reg } = get();
      c.setEpochMs(eventEpochMs);
      const focusId =
        targetBodyId && reg.getById(targetBodyId)
          ? targetBodyId
          : reg.getById(bodyId)
            ? bodyId
            : undefined;

      set((state) => ({
        ...syncClockFields(c),
        timelineAnchorMs: eventEpochMs,
        isMissionControlOpen: false,
        isInspectorOpen: true,
        selectedBodyId: focusId ?? state.selectedBodyId,
        activePresetId: focusId ? null : state.activePresetId,
        cameraCommand: focusId
          ? {
              nonce: state.cameraCommand.nonce + 1,
              kind: 'focus-body',
              bodyId: focusId,
            }
          : state.cameraCommand,
      }));
    },

    setDiscoveryOpen: (isDiscoveryOpen) => set({ isDiscoveryOpen }),
    setDiscoveryCategory: (discoveryCategory) => set({ discoveryCategory }),
    setDiscoverySearchField: (discoverySearchField) => set({ discoverySearchField }),
    setDataUpdatesOpen: (isDataUpdatesOpen) => set({ isDataUpdatesOpen }),

    validateDatasetPackage: (pkg) => {
      const { registry: reg, dataUpdateManager: mgr } = get();
      const report = mgr.validate(pkg, reg);
      set({ lastValidationReport: report });
      return report;
    },

    ingestDatasetPackage: (pkg) => {
      const { registry: reg, ephemerisEngine: eng, dataUpdateManager: mgr, layerManager: lm } = get();
      const res = mgr.ingestPackage(pkg, reg, eng);
      if (res.accepted) {
        lm.syncCatalogObjects(reg.getAll());
        const hero = reg.getHeroBodies();
        set({
          bodies: hero,
          heroBodies: hero,
          instancedBodies: reg.getInstancedBodies(),
          totalCatalogCount: reg.size,
          horizonsTablesCount: eng.horizonsProvider.getTables().length,
          catalogRevision: mgr.getCurrentRevision(),
          datasetVersions: mgr.getVersionHistory(),
          lastValidationReport: res.report,
          layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
        });
      } else {
        set({ lastValidationReport: res.report });
      }
      return res;
    },

    ingestRawDataset: (params) => {
      try {
        const pkg = parseRawDatasetPayload(params);
        return get().ingestDatasetPackage(pkg);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to parse dataset payload.';
        const failedReport: DataValidationReport = {
          valid: false,
          errors: [
            {
              severity: 'error',
              recordIndex: -1,
              targetId: 'payload',
              field: 'parse',
              message: msg,
            },
          ],
          warnings: [],
          checkedRecords: 0,
          validRecords: 0,
          wouldCreateCount: 0,
          wouldUpdateCount: 0,
        };
        set({ lastValidationReport: failedReport });
        return {
          accepted: false,
          versionRecord: null,
          report: failedReport,
          errorMessage: msg,
        };
      }
    },

    rollbackDatasetVersion: (versionId) => {
      const { registry: reg, ephemerisEngine: eng, dataUpdateManager: mgr, layerManager: lm } = get();
      const ok = mgr.rollbackVersion(versionId, reg, eng);
      if (!ok) return false;
      lm.syncCatalogObjects(reg.getAll());
      const hero = reg.getHeroBodies();
      set((state) => ({
        bodies: hero,
        heroBodies: hero,
        instancedBodies: reg.getInstancedBodies(),
        totalCatalogCount: reg.size,
        horizonsTablesCount: eng.horizonsProvider.getTables().length,
        catalogRevision: state.catalogRevision + 1,
        datasetVersions: mgr.getVersionHistory(),
        layerPerformance: lm.getPerformanceSnapshot(reg.size + computeDeferredCatalogCount()),
      }));
      return true;
    },

    setScientificValidationOpen: (isScientificValidationOpen) => {
      if (isScientificValidationOpen && !get().scientificValidationReport) {
        const { registry: reg, ephemerisEngine: eng, timeSnapshot, layers } = get();
        const deferredParentIds = layers.naturalSatellites ? undefined : new Set(['moon']);
        const report = runScientificValidationSuite(
          reg.getHeroBodies(),
          eng,
          timeSnapshot.daysSinceJ2000Tdb,
          { deferredParentIds },
        );
        set({ isScientificValidationOpen: true, scientificValidationReport: report });
        return;
      }
      set({ isScientificValidationOpen });
    },

    runScientificValidation: () => {
      const { registry: reg, ephemerisEngine: eng, timeSnapshot, layers } = get();
      const deferredParentIds = layers.naturalSatellites ? undefined : new Set(['moon']);
      const report = runScientificValidationSuite(
        reg.getHeroBodies(),
        eng,
        timeSnapshot.daysSinceJ2000Tdb,
        { deferredParentIds },
      );
      set({ scientificValidationReport: report });
      return report;
    },
  };
});
