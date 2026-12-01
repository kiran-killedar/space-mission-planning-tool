# Changelog

All notable changes to **AETHER // Eyes on the Solar System** are documented in this file.

## [1.0.0] - 2026-12-01

### Added
- **Multi-Tier Ephemeris & SPICE Engine**: JPL Standish Table 2a planets, ELP-2000 lunar perturbation series, Solar System Barycenter (SSB) reflex offset, JPL Horizons `VECTORS` parser + Cubic Hermite interpolation, and `ECLIPJ2000` ↔ `J2000` frame transforms.
- **Planetary Satellite System**: Full natural moon catalogs and orbital dynamics (Hill sphere, fluid Roche status, Laplace planes) across Earth, Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto plus dynamic future moon registration.
- **Spacecraft & Telemetry Framework**: 8 spacecraft/satellite mission categories, historical/active/planned timelines, Catmull-Rom deep-space cruise splines, surface-anchored rovers/landers, 24-satellite Walker GPS constellations, DSN light-time delays, inverse-square solar array power, subsystem status manifests, maneuver burn propellant tracking, and 3D trajectory event markers.
- **Full Solar System Scalability**: Indexed `CelestialDatabase` with sub-50ms filtering across 25,000+ asteroids, comets, moons, satellites, and spacecraft paired with GPU-batched `InstancedMinorBodyField`.
- **Scaling, Rotation & High-Res Rendering**: `True Scale`, `Educational`, and `Compressed Orbit` modes; WGCCRE axial tilts, diurnal terminators, seasonal solar longitude ($L_s$), GLSL Rayleigh/Mie atmospheric scattering, cloud layers, screen-space LOD tiers, and VRAM-budgeted multi-resolution texture streaming.
- **Astronomical Camera Suite & NASA JPL HUD**: Orbit, Follow, Surface Observer, and 6-DOF Free Camera modes with fly-to transitions, persistent bookmarks, Object Discovery console, Data Feeds ingestion (NASA/JPL/SPICE/MPC/IAU/CCSDS OEM with version rollback), and Scientific Validation Dashboard.
- **Production Infrastructure**: Automated CI/CD (`.github/workflows/ci.yml`, `deploy-pages.yml`, `release.yml`), GitHub issue/PR templates, Dependabot, static linter (`scripts/lint.mjs`), Docker/Nginx self-hosting, Vercel/Netlify/Cloudflare Pages manifests, `AppErrorBoundary`, WebGL context-loss recovery, and complete `docs/` handbook.

### Fixed
- Corrected `computeDeltaTSeconds` in `src/astronomy/timeEngine.ts` to apply the 1986–2005 Espenak & Meeus quintic polynomial (eliminating a 28.2s jump at 2005.0 and aligning J2000.0 ΔT to 63.86s).
- Corrected `subsolarLongitudeDeg` in `src/astronomy/planetaryRotation.ts` to reference each IAU body's WGCCRE node $Q$ rather than the ecliptic equinox node.
