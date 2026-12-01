# Layer-Based Rendering System & Performance Optimization Report

## 1. Executive Summary

To eliminate startup GPU congestion, unnecessary ephemeris propagation, and visual clutter in **AETHER // Eyes on the Solar System**, we implemented a centralized, extensible **Layer-Based Visibility & Simulation Management System** ([`LayerManager`](../src/engine/layers/LayerManager.ts)), split heavy astronomical catalogs into asynchronous dynamic ES modules ([`lazyCatalogs.ts`](../src/astronomy/lazyCatalogs.ts)), suspended CPU/GPU update loops for disabled layers across [`SpaceEngine`](../src/engine/SpaceEngine.ts) and [`InstancedMinorBodyField`](../src/engine/renderers/InstancedMinorBodyField.ts), and built a dedicated Mission-Control **Layers** panel ([`LayersPanel.tsx`](../src/components/LayersPanel.tsx)) with session persistence and 4 curated presets.

All quantitative comparisons below were directly measured on this codebase (`vitest` frame benchmark + `vite build` production bundle analysis).

---

## 2. Architecture Overview

| Component | File | Responsibility |
| --- | --- | --- |
| Centralized Layer Manager | [`src/engine/layers/LayerManager.ts`](../src/engine/layers/LayerManager.ts) | Layer state, object registration, category-to-layer classification, simulation filtering, preset definitions, extensible category hooks, and live telemetry metrics. |
| Lazy Dataset Loaders | [`src/astronomy/lazyCatalogs.ts`](../src/astronomy/lazyCatalogs.ts) | Dynamic `import()` loading for `moonsCatalog`, `dwarfPlanetsCatalog`, and `asteroidsCatalog`; startup builder for default-enabled layers only. |
| Reactive Store & Persistence | [`src/state/simulationStore.ts`](../src/state/simulationStore.ts) | `localStorage` persistence (`aether.v1.layerConfig`), instant toggle/preset application, async lazy hydration, and dynamic `smallBodyLoader` / `fullSolarSystemGenerator` imports. |
| 3D Scene & Ephemeris Culling | [`src/engine/SpaceEngine.ts`](../src/engine/SpaceEngine.ts) | Filters `ephemerisEngine.computeSystemState` to active layers only; skips LOD, textures, spin/illumination shaders, orbit geometry rebuilds, and trail spline updates when disabled. |
| GPU Instanced Field Suspension | [`src/engine/renderers/InstancedMinorBodyField.ts`](../src/engine/renderers/InstancedMinorBodyField.ts) | Suspends per-instance Kepler solver loops and `instanceMatrix` GPU uploads whenever corresponding object layers or `Minor Belts` are disabled. |
| Overlay Isolation & UI Control | [`src/components/LayersPanel.tsx`](../src/components/LayersPanel.tsx), [`src/components/LabelOverlay.tsx`](../src/components/LabelOverlay.tsx), [`src/App.tsx`](../src/App.tsx) | Dedicated floating Layers drawer, independent `Labels` vs `Icons` projection/rendering, and non-destructive `User Interface` toggle with corner restore pill. |

---

## 3. Default Startup Configuration & Presets

### Default Startup Configuration
- **Enabled by Default**: `Planets`, `Comets`, `Spacecraft`, `Trails`, `Orbits`, `Labels`, `Icons`, `User Interface` (plus supporting sub-layers).
- **Disabled & Lazy-Deferred by Default**: `Natural Satellites`, `Dwarf Planets`, `Asteroids`.

### Built-In Presets
1. **Essential View**: `Planets`, `Spacecraft`, `Labels` (+ UI)
2. **Mission Planning View**: `Planets`, `Natural Satellites`, `Spacecraft`, `Trails`, `Orbits`, `Labels` (+ UI)
3. **Small Body View**: `Asteroids`, `Comets`, `Dwarf Planets`, `Labels` (+ UI)
4. **Full Scientific View**: All layers enabled

---

## 4. Measured Performance Before vs. After Optimization

### A. Startup Object Count & CPU Frame Budget
Measured across `120` simulated frames in [`layerManager.test.tsx`](../src/engine/__tests__/layerManager.test.tsx) (`ephemerisEngine.computeSystemState` + `InstancedMinorBodyField.update` + `LabelProjector.project` at `1280×720`):

| Metric | Before (All Catalogs Eager + 5,000 Minor Bodies) | After (Layer-Managed Default Startup) | Measured Improvement |
| --- | --- | --- | --- |
| **Hero Catalog Objects on Startup** | `139` | `36` | **`-74.1%` (`-103` objects)** |
| **Total Simulated Objects (with 5k Belt)** | `5,139` | `36` | **`-99.3%` (`-5,103` objects)** |
| **Active Serialized Catalog Payload** | `207,294 bytes` (`~202.4 KB`) | `70,471 bytes` (`~68.8 KB`) | **`-66.0%` catalog memory** |
| **Mean CPU Sim + Field + Label Frame Time** | `3.471 ms/frame` | `0.164 ms/frame` | **`-95.3%` (`21.14×` faster)** |
| **Theoretical CPU Frame-Budget Ceiling (FPS)** | `~288 FPS` | `~6,098 FPS` | **`+2014%` CPU headroom** |

### B. GPU Load & WebGL Geometry Suspension
- **Deferred Three.js Allocations on Startup**: Avoiding creation of `103` disabled hero `BodyRenderInstance` meshes and `192`-vertex orbital `THREE.Line` rings eliminates ~**`19,776` orbit line vertices**, `103` picking hit meshes, sphere/atmosphere geometries, and **`~206` estimated WebGL draw calls** at initial mount.
- **Suspended GPU Buffer Uploads**: When `Asteroids`, `Dwarf Planets`, and minor belt layers are disabled, `InstancedMinorBodyField` sets `group.visible = false` and completely skips updating the `Float32Array` `instanceMatrix` buffer (`instanceMatrix.needsUpdate`), eliminating per-frame CPU→GPU matrix transfers.
- **Overlay Culling**: Disabling `Orbits`, `Trails`, `Labels`, or `Icons` independently halts orbit ring rendering, trajectory spline rebuilds, 2D screen-space projection loops, and octahedral spacecraft event marker rendering.

### C. Production JavaScript Bundle & Lazy Chunk Split (`npm run build`)
Measured directly from `vite build` outputs before and after separating lazy catalogs in [`vite.config.ts`](../vite.config.ts):

| Asset / Chunk | Before (`task-1803`) | After (`task-2095`) | Notes |
| --- | --- | --- | --- |
| `astronomy-core` (Initial Startup Chunk) | `240.39 kB` (`70.85 kB` gzip) | **`163.35 kB` (`53.25 kB` gzip)** | **`-32.0%` raw (`-77.04 kB`)**, **`-24.8%` gzip** |
| `moonsCatalog` (Lazy Chunk) | Bundled eagerly | `49.21 kB` (`11.23 kB` gzip) | Loaded only when `Natural Satellites` activated |
| `dwarfPlanetsCatalog` (Lazy Chunk) | Bundled eagerly | `11.29 kB` (`3.45 kB` gzip) | Loaded only when `Dwarf Planets` activated |
| `asteroidsCatalog` (Lazy Chunk) | Bundled eagerly | `10.97 kB` (`3.46 kB` gzip) | Loaded only when `Asteroids` activated |
| `fullSolarSystemGenerator` (Lazy Chunk) | Bundled eagerly | `8.32 kB` (`3.71 kB` gzip) | Loaded only when Full Expansion invoked |
| `smallBodyLoader` (Lazy Chunk) | Bundled eagerly | `0.62 kB` (`0.41 kB` gzip) | Loaded only when streaming small bodies |

---

## 5. Verification Command Checklist

- `npm run check`: runs static repository linter (`scripts/lint.mjs`), TypeScript typecheck (`tsc --noEmit`), full `vitest` suite (including `layerManager.test.tsx` and `hud.test.tsx`), and Vite production build (`tsc -b && vite build`).
