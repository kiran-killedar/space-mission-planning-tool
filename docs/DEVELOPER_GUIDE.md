# AETHER Developer & Architecture Guide

## 1. System Architecture

AETHER separates deterministic scientific math, WebGL rendering, state management, and React HUD presentation into cleanly decoupled layers:

```text
src/
├── config/env.ts                    # Validated runtime configuration from VITE_* env vars
├── utils/
│   ├── logger.ts                    # Leveled ring-buffer structured client logger
│   └── storage.ts                   # Quota-safe, private-browsing-safe localStorage wrapper
├── types/astronomy.ts               # SPICE/NAIF state vectors, mission, telemetry & catalog contracts
├── astronomy/                       # Pure deterministic physics, time, frames & catalog logic (WebGL-free)
│   ├── constants.ts                 # IAU physical constants & 3 scale modes
│   ├── timeEngine.ts / SimulationClock.ts
│   ├── frames.ts                    # ECLIPJ2000 <-> J2000, IAU WGCCRE planet poles, RA/Dec
│   ├── kepler.ts                    # Danby/Halley Kepler solver & secular precession
│   ├── jplStandish.ts               # Standish Table 2a planets + ELP-2000 Moon series
│   ├── jplHorizons.ts               # Horizons VECTORS parser, Cubic Hermite interpolator & timeout fetch
│   ├── ephemerisEngine.ts           # Multi-provider pipeline + SSB solar reflex calculation
│   ├── planetaryRotation.ts         # Obliquity, spin angles, subsolar point & seasonal irradiance
│   ├── satelliteSystem.ts           # Natural moon dynamics, Hill sphere & fluid Roche checks
│   ├── spacecraftFramework.ts       # Mission timelines, Catmull-Rom waypoints, surface anchors & Walker shells
│   ├── spacecraftTelemetry.ts       # DSN light-time, inverse-square solar power & 3D event markers
│   ├── CelestialDatabase.ts         # Inverted prefix/trigram search index for 25k+ bodies
│   ├── objectDiscovery.ts           # Real-time search engine & scientific metadata previewer
│   ├── dataUpdateSystem.ts          # Schema validation, SPICE PCK, MPC & CCSDS OEM ingestion + rollback
│   └── validationFramework.ts       # DE440 benchmarks, vis-viva error detector, frame/time checks & reports
├── engine/                          # Three.js / WebGL2 GPU subsystem
│   ├── capabilities.ts              # Hardware WebGL2/WebGL1 detection, mobile DPR cap & WebGPU probe
│   ├── SpaceEngine.ts               # Scene graph, context-loss recovery, trajectory arcs & event markers
│   ├── controls/CameraRig.ts        # Orbit, Follow, Surface Observer, Free 6-DOF, touch & Fly-To
│   ├── interaction/SelectionManager.ts
│   ├── labels/LabelProjector.ts
│   ├── rendering/LodManager.ts
│   ├── textures/MultiResTextureManager.ts # Scanline async texture streaming + VRAM LRU eviction
│   ├── renderers/                   # Extensible BodyRendererRegistry & InstancedMinorBodyField
│   └── shaders/                     # GLSL Rayleigh/Mie atmosphere, FBM planetary surfaces, clouds, rings
├── state/simulationStore.ts         # Zustand single source of truth
└── components/                      # Accessible HUD components wrapped in AppErrorBoundary
```

## 2. Extending the Platform

### Adding Celestial Bodies, Moons, or Spacecraft
- **Programmatic registration**: Pass a `CelestialBodyDescriptor` to `useSimulationStore.getState().registerCustomBody(descriptor)` or `CelestialDatabase.upsertMany([...])`.
- **Scaling tier**: Bodies above `CelestialDatabase.DEFAULT_HERO_MESH_BUDGET` or marked `renderTier: 'instanced'` are automatically batched into `InstancedMinorBodyField` on the GPU.
- **Custom 3D Renderers**: Implement `IBodyRenderer` (`createInstance(body, radius)`) and register via `bodyRendererRegistry.register(customRenderer)` for a custom `renderKind` string.

### Ingesting Real Mission Datasets
- Use `parseHorizonsVectorsOutput` (JPL Horizons `VECTORS`), `parseSpiceTextKernel` (`.tpc` radii/GM), `parseMpcDatasetText` (MPC JSON/CSV), or `parseCcsdsOemText` (CCSDS OEM cruise state tables) via `DatasetUpdateManager`.

## 3. Coding & Quality Standards
- **Zero headless UI side effects in `src/astronomy/`**: Keep all orbital math pure TypeScript so Node/Vitest tests execute in milliseconds without DOM/GPU dependencies.
- **Avoid per-frame allocations inside `SpaceEngine.animate`**: Reuse scratch `THREE.Vector3` and arrays (`projectionInputsTmp`) on every 60 Hz frame.
- **Memory safety**: Every newly created Three.js `BufferGeometry`, `Material`, or `DataTexture` must be disposed cleanly inside `dispose()` or LRU cache eviction (`MultiResTextureManager`).

## 4. Running Tests & Checks

```bash
npm run dev        # Hot-reloading Vite development server
npm run typecheck  # Strict tsc --noEmit verification
npm test           # Run full Vitest suite (21 files, 90+ tests)
npm run test:watch # Interactive Vitest watcher
npm run check      # Full CI gate: typecheck + test + production build
```
