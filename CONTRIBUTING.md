# Contributing & Repository Management Workflow

AETHER uses a clean, GitHub-native trunk-based development flow to keep `main` deployable at all times.

## 1. Branching Strategy

- **`main`**: Protected release trunk; must pass `npm run check` (`lint`, `typecheck`, `test`, `build`).
- **Feature branches**: `feat/<scope>` (e.g. `feat/europa-clipper-telemetry`)
- **Bug fixes**: `fix/<scope>` (e.g. `fix/delta-t-1986-seam`)
- **Chores & Docs**: `chore/<scope>` / `docs/<scope>`

Merge completed task branches into `main` via Pull Request using squash or atomic fast-forward commits.

## 2. Conventional Commit Format

Write concise, clear commit messages following [Conventional Commits](https://www.conventionalcommits.org/):

- `feat(ephemeris): add CCSDS OEM spacecraft trajectory parser`
- `fix(time): correct Espenak-Meeus Delta-T polynomial boundary at 1986.0`
- `perf(textures): prune stale mip tiers and enforce VRAM LRU ceiling`
- `ui(hud): upgrade NASA JPL Mission-Control panels and reticle overlays`
- `ci(release): add semantic tag release packaging workflow`
- `docs: add User Guide, Developer Guide, and Deployment Guide`

## 3. Automated Pre-Commit & CI Gate

Before committing, merging, or tagging a release, run:

```bash
npm run check
```

This executes sequentially:
1. `npm run lint` — Repository manifest checks, strict TypeScript hygiene, forbidden unsafe sink & raw console checks
2. `npm run typecheck` — Strict `tsc --noEmit` verification
3. `npm test` — Full Vitest astronomical accuracy, scalability, and HUD suite
4. `npm run build` — Code-split production bundle into `dist/`

## 4. Tagging & Publishing Releases

Bump `package.json` version + update `CHANGELOG.md`, then tag:

```bash
git tag -a v1.0.1 -m "Release v1.0.1"
git push origin v1.0.1
```

GitHub Actions ([.github/workflows/release.yml](.github/workflows/release.yml)) automatically runs the verification gate, packages `dist/`, and publishes a GitHub Release with generated notes.
