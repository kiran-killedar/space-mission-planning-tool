import { describe, expect, it } from 'vitest';
import { CORE_SOLAR_SYSTEM_BODIES } from '../../astronomy/catalog';
import { createDefaultBodyRendererRegistry } from '../renderers/BodyRendererRegistry';
import { GlobeGeometryPool, evaluateGlobeLod } from '../rendering/LodManager';
import { MultiResTextureManager } from '../textures/MultiResTextureManager';

describe('High-Resolution Celestial Rendering, LOD & Multi-Res Texture Streaming', () => {
  const earth = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
  const mercury = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mercury')!;
  const venus = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'venus')!;
  const mars = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'mars')!;
  const moon = CORE_SOLAR_SYSTEM_BODIES.find((b) => b.id === 'moon')!;

  it('evaluates screen-space LOD tiers and pools high-resolution globe geometries cleanly', () => {
    const closeLod = evaluateGlobeLod({
      visualRadius: 1.42,
      cameraDistance: 5.0,
      viewportHeight: 900,
      fovDeg: 46,
      isSelected: true,
      isStar: false,
    });
    expect(closeLod.tier).toBe(0);
    expect(closeLod.requestedTextureWidth).toBe(1024);
    expect(closeLod.enableClouds).toBe(true);
    expect(closeLod.enableAtmosphere).toBe(true);

    const distantLod = evaluateGlobeLod({
      visualRadius: 0.4,
      cameraDistance: 350.0,
      viewportHeight: 900,
      fovDeg: 46,
      isSelected: false,
      isStar: false,
    });
    expect(distantLod.tier).toBe(3);
    expect(distantLod.requestedTextureWidth).toBe(64);
    expect(distantLod.enableClouds).toBe(false);
    expect(distantLod.enableAtmosphere).toBe(false);

    // Verify shared GlobeGeometryPool returns 128x96 ultra globe at LOD 0 and reuses pooled instances
    const pool = new GlobeGeometryPool();
    const g0a = pool.getSphereGeometry(0);
    const g0b = pool.getSphereGeometry(0);
    const g3 = pool.getSphereGeometry(3);
    expect(g0a).toBe(g0b);
    expect(g0a.parameters.widthSegments).toBe(128);
    expect(g0a.parameters.heightSegments).toBe(96);
    expect(g3.parameters.widthSegments).toBe(16);
    pool.dispose();
  });

  it('streams multi-resolution equirectangular surface textures asynchronously with LRU eviction', async () => {
    const texManager = new MultiResTextureManager(3);

    // Immediate thumbnail + progressive 256px stream
    const immediate = texManager.acquireTexture(earth, 256);
    expect(immediate.width).toBe(64);
    expect(immediate.texture.image.width).toBe(64);

    const streamed = await new Promise<{ width: number; height: number }>((resolve) => {
      texManager.acquireTexture(mars, 256, (tex, width) => {
        resolve({ width, height: tex.image.height });
      });
    });
    expect(streamed.width).toBe(256);
    expect(streamed.height).toBe(128);

    // Verify LRU eviction maintains <= 3 cached bodies when streaming a 4th world
    texManager.advanceFrame();
    texManager.acquireTexture(mercury, 64);
    texManager.advanceFrame();
    texManager.acquireTexture(venus, 64);
    texManager.advanceFrame();
    texManager.acquireTexture(mars, 64);
    texManager.advanceFrame();
    texManager.acquireTexture(moon, 64);

    const stats = texManager.getCacheStats();
    expect(stats.cachedBodyCount).toBe(3);
    expect(stats.estimatedMemoryBytes).toBeGreaterThan(0);

    texManager.dispose();
  });

  it('builds cloud decks, PBR shaders, and swaps geometry/textures dynamically across LOD transitions', () => {
    const registry = createDefaultBodyRendererRegistry();
    const texManager = new MultiResTextureManager(10);

    const earthInst = registry.createInstance(earth, 1.42);
    const moonInst = registry.createInstance(moon, 0.36);

    // Cloud deck exists on Earth & Venus, omitted on airless Moon
    expect(earthInst.cloudMesh).toBeDefined();
    expect(earthInst.cloudMaterial).toBeDefined();
    expect(earthInst.atmosphereMesh).toBeDefined();
    expect(moonInst.cloudMesh).toBeUndefined();

    // Apply LOD 0 ultra detail & streamed texture
    const { texture } = texManager.acquireTexture(earth, 64);
    earthInst.setLodState?.({
      lodTier: 0,
      surfaceGeometry: registry.geometryPool.getSphereGeometry(0),
      atmosphereGeometry: registry.geometryPool.getAtmosphereGeometry(0),
      surfaceTexture: texture,
      enableClouds: true,
      enableAtmosphere: true,
    });

    expect(earthInst.currentLodTier).toBe(0);
    expect(earthInst.surfaceMaterial?.uniforms.uLodTier.value).toBe(0);
    expect(earthInst.surfaceMaterial?.uniforms.uHasSurfaceMap.value).toBe(1);
    expect(earthInst.cloudMesh?.visible).toBe(true);
    expect(earthInst.atmosphereMesh?.visible).toBe(true);

    // Switch to LOD 3 distant proxy -> culls clouds & atmosphere while keeping performance geometry
    earthInst.setLodState?.({
      lodTier: 3,
      surfaceGeometry: registry.geometryPool.getSphereGeometry(3),
      enableClouds: false,
      enableAtmosphere: false,
    });
    expect(earthInst.currentLodTier).toBe(3);
    expect(earthInst.cloudMesh?.visible).toBe(false);
    expect(earthInst.atmosphereMesh?.visible).toBe(false);

    earthInst.dispose();
    moonInst.dispose();
    texManager.dispose();
    registry.dispose();
  });
});
