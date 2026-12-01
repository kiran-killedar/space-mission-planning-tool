# AETHER // Eyes on the Solar System

Browser-based 3D scientific Solar System visualization platform inspired by **NASA JPL Eyes on the Solar System**. Designed as a zero-install, responsive web application managed through Git and GitHub, supporting desktop and mobile browsers with hardware-accelerated WebGL2 rendering (plus WebGPU capability detection) and one-click deployment to modern cloud providers or Docker/Nginx.

## Technology Stack & Engineering Rationale

| Layer | Chosen Technology | Purpose & Scientific Rationale |
| --- | --- | --- |
| **Language** | **TypeScript 5.8** (`strict: true`) | Compile-time safety across 6-DOF SPICE state vectors (`ECLIPJ2000`/`J2000`), units (km, AU, rad, JD TDB), and extensible body schemas. |
| **3D Engine** | **Three.js 0.176** (WebGL2 + Custom GLSL) | Hardware-accelerated 3D rendering with logarithmic depth buffer from meter-scale spacecraft to >166 AU interstellar cruise trajectories, GPU `InstancedMesh` fields for 25,000+ minor bodies, LOD mesh tiers, and progressive texture streaming. |
| **UI Framework** | **React 19** + **lucide-react** | Composable NASA JPL Mission-Control floating HUD panels wrapped in fault-containment `AppErrorBoundary`, desktop/mobile responsive breakpoints, and WCAG keyboard navigation. |
| **State & Indexing** | **Zustand 5** + Prefix/Trigram Index | Decouples the 60 FPS WebGL propagation loop from throttled 6 Hz HUD telemetry updates; enables sub-50ms search over 25,000+ objects completely in the browser. |
| **Build & CI** | **Vite 7** + **GitHub Actions** | Code-split ES2022 static bundles (`dist/`), configurable environment variables, and automated typecheck/test/build pipelines. |
| **Verification** | **Vitest + Testing Library + jsdom** | Automated unit tests, DE440 reference benchmarks, time/frame coordinate regression checks, and interactive HUD integration tests. |

## Documentation

- **[User Guide](docs/USER_GUIDE.md)** — Camera & touch controls, scale modes, time engine, spacecraft mission control, discovery console, and validation dashboard.
- **[Developer & Architecture Guide](docs/DEVELOPER_GUIDE.md)** — Module breakdown, ephemeris pipeline, SPICE frames, extending renderers/datasets, and memory optimization patterns.
- **[Setup & Deployment Guide](docs/DEPLOYMENT.md)** — Environment configuration (`.env.example`), GitHub setup, CI/CD, Vercel, Netlify, Cloudflare Pages, GitHub Pages, and Docker/Nginx self-hosting.
- **[Contributing Guide](CONTRIBUTING.md)** & **[Changelog](CHANGELOG.md)** — Branching strategy, Conventional Commits, automated release pipeline, and version history.

## Quick Start

```bash
npm ci              # Install dependencies
cp .env.example .env.local # Optional: customize environment settings
npm run dev         # Start local Vite development server
npm run lint        # Static code quality, security & manifest lint checks
npm run check       # Run lint, strict typecheck, all Vitest tests & production build
npm run preview     # Preview production dist/ bundle locally
```

## Architecture Snapshot

```text
.github/
├── ISSUE_TEMPLATE/                 # Structured Bug Report & Feature Request forms
├── workflows/                      # ci.yml, deploy-pages.yml & release.yml
├── PULL_REQUEST_TEMPLATE.md        # PR checklist (science accuracy + npm run check)
└── dependabot.yml                  # Automated npm & Actions updates
docs/                               # USER_GUIDE.md, DEVELOPER_GUIDE.md, DEPLOYMENT.md
scripts/lint.mjs                    # Zero-dependency security, hygiene & manifest linter
Dockerfile / nginx.conf             # Self-hosted edge container deployment
vercel.json / netlify.toml / _headers # Zero-config cloud host manifests
src/
├── config/env.ts                   # Environment variable schema & clamping
├── utils/                          # Structured ring-buffer logger & safe localStorage wrapper
├── types/astronomy.ts              # SPICE/NAIF contracts, mission telemetry & catalog schemas
├── astronomy/                      # Ephemeris, JPL Standish, Horizons, SPICE frames, validation & catalogs
├── engine/                         # WebGL2 SpaceEngine, WebGL/WebGPU capabilities, shaders, CameraRig, LOD & textures
├── state/simulationStore.ts        # Reactive catalog, clock, camera & persistence store
└── components/                     # NASA JPL Mission-Control floating HUD drawers, consoles & ErrorBoundary
```

## Quick Controls

- **Left-drag / 1-finger drag**: Orbit tracked object
- **Right-drag / 2-finger pinch-pan**: Pan & zoom
- **Scroll / `+` `-`**: Damped zoom
- **Click body or 2D reticle label**: Select, inspect telemetry, and smoothly fly to target
- **`/`**: Jump straight to scientific catalog search
- **`Space`**: Play / Pause orbital propagation
- **`1`–`6`**: Camera vantage presets
