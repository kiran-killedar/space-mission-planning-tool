# AETHER Setup & Deployment Guide

## 1. Prerequisites

- **Node.js**: `>= 20.0.0` (LTS **Node 22** recommended; `.nvmrc` is included).
- **npm**: `>= 10.0.0`.
- **Git**: Recommended for version control and GitHub deployment.

## 2. Local Clone, Install & Run

```bash
git clone https://github.com/kiran-killedar/space-mission-planning-tool.git
cd space-mission-planning-tool

# Install locked dependencies
npm ci

# Optional: copy sample environment configuration
cp .env.example .env.local

# Verify everything builds and passes tests
npm run check

# Launch local dev server
npm run dev
```

## 3. Environment Configuration

All variables are optional and fall back to safe browser defaults inside [env.ts](../src/config/env.ts). See [.env.example](../.env.example):

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_APP_TITLE` | `AETHER // Eyes on the Solar System` | Document & telemetry title |
| `VITE_BASE_PATH` | `./` | Public asset base path (`./` works for subpaths & GitHub Pages; `/` for root domains) |
| `VITE_HORIZONS_API_BASE` | `https://ssd.jpl.nasa.gov/api/horizons.api` | JPL Horizons endpoint |
| `VITE_HORIZONS_TIMEOUT_MS` | `12000` | Fetch abort timeout (`1000`–`60000` ms) |
| `VITE_LOG_LEVEL` | `info` (dev) / `warn` (prod) | Logger verbosity (`debug \| info \| warn \| error \| silent`) |
| `VITE_ENABLE_WEBGPU_PROBE` | `true` | Asynchronous WebGPU adapter detection |
| `VITE_TEXTURE_CACHE_MAX_MB` | `64` | GPU texture LRU memory cap in MB (`16`–`512`) |
| `VITE_DEFAULT_SCALE_MODE` | `compressed` | Initial view mode (`compressed \| educational \| true_scale`) |

## 4. Initializing & Pushing to GitHub

If your local working copy is not yet attached to a remote GitHub repository:

```bash
git init -b main
git add .
git commit -m "chore: production-ready AETHER release"
git remote add origin https://github.com/kiran-killedar/space-mission-planning-tool.git
git push -u origin main
```

Once pushed, [CI Validation & Build](../.github/workflows/ci.yml) runs automatically on every push and pull request (`npm ci` -> `npm run typecheck` -> `npm test` -> `npm run build`).

## 5. Cloud & Self-Hosted Deployment

AETHER builds into pure static assets inside `dist/` with **zero backend runtime dependencies**:

### Vercel
Pre-configured via [vercel.json](../vercel.json):
1. Import the GitHub repository in Vercel.
2. Vercel auto-detects **Vite** (`npm run build` -> `dist`) and applies immutable asset caching + SPA rewrites.

### Netlify
Pre-configured via [netlify.toml](../netlify.toml):
1. Connect the GitHub repository in Netlify.
2. Netlify uses Node `22`, runs `npm run build`, publishes `dist/`, and applies security headers & SPA routing automatically.

### Cloudflare Pages
1. Connect the GitHub repository in Cloudflare Pages.
2. Set **Build command** to `npm run build` and **Build output directory** to `dist`.
3. Edge caching & security headers are configured in [public/_headers](../public/_headers).

### GitHub Pages
Pre-configured via [.github/workflows/deploy-pages.yml](../.github/workflows/deploy-pages.yml):
1. In GitHub repository **Settings → Pages**, set **Source** to **GitHub Actions**.
2. Push to `main` (or trigger manually via *workflow_dispatch*). Relative `base: './'` works automatically under `https://<user>.github.io/<repo>/`.

### Self-Hosted Docker / Nginx
Pre-configured via [Dockerfile](../Dockerfile) and [nginx.conf](../nginx.conf):

```bash
docker build -t aether-solar-system:latest .
docker run -d -p 8080:80 --name aether aether-solar-system:latest
# Health endpoint: http://localhost:8080/healthz
# App URL:        http://localhost:8080/
```
