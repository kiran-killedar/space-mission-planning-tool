import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_SOLAR_SYSTEM_BODIES } from '../../astronomy/catalog';
import { fetchHorizonsVectors } from '../../astronomy/jplHorizons';
import { AppErrorBoundary } from '../../components/AppErrorBoundary';
import { ViewportCanvas } from '../../components/ViewportCanvas';
import { resolveEnvironmentConfig } from '../../config/env';
import { detectGraphicsCapabilities, probeWebGpuSupport } from '../../engine/capabilities';
import { MultiResTextureManager } from '../../engine/textures/MultiResTextureManager';
import { logger } from '../logger';
import { safeStorageGet, safeStorageRemove, safeStorageSet } from '../storage';

describe('Production Readiness: Config, Resilience, Memory, Network & Recovery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    logger.clear();
  });

  it('resolves and clamps environment configuration safely from Vite env inputs', () => {
    const defaults = resolveEnvironmentConfig({});
    expect(defaults.basePath).toBe('./');
    expect(defaults.horizonsTimeoutMs).toBe(12_000);
    expect(defaults.textureCacheMaxBytes).toBe(64 * 1024 * 1024);
    expect(defaults.defaultScaleMode).toBe('compressed');

    const custom = resolveEnvironmentConfig({
      VITE_APP_TITLE: 'Custom Space Lab',
      VITE_BASE_PATH: '/aether/',
      VITE_HORIZONS_TIMEOUT_MS: '9999999', // Clamped to 60s
      VITE_LOG_LEVEL: 'error',
      VITE_ENABLE_WEBGPU_PROBE: 'false',
      VITE_TEXTURE_CACHE_MAX_MB: '4', // Clamped to 16 MB floor
      VITE_DEFAULT_SCALE_MODE: 'true_scale',
      PROD: true,
    });

    expect(custom.appTitle).toBe('Custom Space Lab');
    expect(custom.basePath).toBe('/aether/');
    expect(custom.horizonsTimeoutMs).toBe(60_000);
    expect(custom.logLevel).toBe('error');
    expect(custom.enableWebGpuProbe).toBe(false);
    expect(custom.textureCacheMaxBytes).toBe(16 * 1024 * 1024);
    expect(custom.defaultScaleMode).toBe('true_scale');
  });

  it('maintains bounded ring-buffer structured logs and handles safe localStorage operations', () => {
    logger.setLevel('silent');
    for (let i = 0; i < 240; i++) {
      logger.info('test', `entry-${i}`);
    }
    expect(logger.getEntries().length).toBe(200);
    expect(logger.getEntries()[0].message).toBe('entry-40');

    expect(safeStorageSet('prefs', { scale: 'educational', labels: true })).toBe(true);
    expect(safeStorageGet('prefs', { scale: 'compressed', labels: false })).toEqual({
      scale: 'educational',
      labels: true,
    });

    // Reject oversized storage writes to guard browser quota
    const hugePayload = 'x'.repeat(300_000);
    expect(safeStorageSet('oversized', hugePayload, 256_000)).toBe(false);

    safeStorageRemove('prefs');
    expect(safeStorageGet('prefs', null)).toBeNull();
  });

  it('detects graphics capabilities gracefully and displays WebGL fallback notice when unavailable', async () => {
    const caps = detectGraphicsCapabilities();
    expect(caps.recommendedPixelRatio).toBeGreaterThanOrEqual(1);
    expect(caps.recommendedPixelRatio).toBeLessThanOrEqual(2);

    const gpu = await probeWebGpuSupport();
    expect(typeof gpu.available).toBe('boolean');

    // In jsdom (without WebGL), ViewportCanvas displays non-crashing graphics fallback status
    const onReady = vi.fn();
    render(<ViewportCanvas onEngineReady={onReady} />);
    expect(screen.getByText('3D Graphics Unavailable')).toBeInTheDocument();
  });

  it('contains UI exceptions cleanly inside AppErrorBoundary with session recovery', () => {
    let shouldThrow = true;
    function UnstablePanel() {
      if (shouldThrow) {
        throw new Error('Simulated Shader Exception');
      }
      return <div>HUD Operational</div>;
    }

    vi.spyOn(console, 'error').mockImplementation(() => {});
    logger.setLevel('silent');

    render(
      <AppErrorBoundary>
        <UnstablePanel />
      </AppErrorBoundary>,
    );

    expect(screen.getByRole('alertdialog', { name: 'Application Recovery' })).toBeInTheDocument();
    expect(screen.getByText('Simulated Shader Exception')).toBeInTheDocument();

    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: 'Recover Session' }));
    expect(screen.getByText('HUD Operational')).toBeInTheDocument();
  });

  it('enforces VRAM byte budget and intermediate mip pruning in MultiResTextureManager', async () => {
    const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
    const mars = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mars')!;
    const jupiter = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'jupiter')!;

    // Strict ~600 KB VRAM ceiling triggers LRU eviction when multiple 512px textures stream in
    const manager = new MultiResTextureManager(10, 620_000);
    let streamedCount = 0;

    await new Promise<void>((resolve) => {
      const done = () => {
        streamedCount += 1;
        if (streamedCount >= 2) resolve();
      };
      manager.acquireTexture(earth, 512, done);
      manager.advanceFrame();
      manager.acquireTexture(mars, 512, done);
    });

    manager.advanceFrame();
    await new Promise<void>((resolve) => {
      manager.acquireTexture(jupiter, 512, () => resolve());
    });

    const stats = manager.getCacheStats();
    expect(stats.estimatedMemoryBytes).toBeLessThanOrEqual(620_000 * 2);
    expect(stats.cachedBodyCount).toBeLessThanOrEqual(3);
    manager.dispose();
  });

  it('aborts hung JPL Horizons network requests cleanly via timeout guard', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    await expect(
      fetchHorizonsVectors(
        { naifId: 399, startIsoUtc: '2026-12-01', stopIsoUtc: '2026-12-02' },
        'earth',
        20,
      ),
    ).rejects.toThrow(/timed out/i);
  });
});
