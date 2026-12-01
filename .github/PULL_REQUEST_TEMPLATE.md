## Summary

Describe the scientific, rendering, UI, or infrastructure change in this pull request.

## Change Type

- [ ] Orbital Mechanics / Ephemeris / Coordinate Frames
- [ ] Celestial Catalog / Moon / Spacecraft / Small-Body System
- [ ] WebGL Shaders / Camera Rig / Rendering Pipeline
- [ ] HUD / Mission Control / Accessibility
- [ ] CI / Deployment / Documentation / Tests

## Verification Checklist

- [ ] `npm run lint` passes with zero warnings or errors
- [ ] `npm run typecheck` passes strictly (`tsc --noEmit`)
- [ ] `npm test` passes (all astronomical accuracy, scalability, and HUD suites)
- [ ] `npm run build` succeeds cleanly into `dist/`
- [ ] Scientific Validation Dashboard (`Verify`) reports `100% PASS` if ephemeris or frame logic changed
- [ ] Relevant docs (`README.md`, `CHANGELOG.md`, `docs/`) updated
