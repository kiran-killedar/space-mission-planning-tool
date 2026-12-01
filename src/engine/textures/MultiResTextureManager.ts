import * as THREE from 'three';
import { APP_ENV } from '../../config/env';
import type { CelestialBodyDescriptor } from '../../types/astronomy';

export type TextureResolutionTier = 64 | 256 | 512 | 1024;

interface CachedTextureLevel {
  width: TextureResolutionTier;
  height: number;
  texture: THREE.DataTexture;
  lastUsedFrame: number;
}

interface BodyTextureEntry {
  bodyId: string;
  levels: Map<TextureResolutionTier, CachedTextureLevel>;
  activeLevel: TextureResolutionTier;
  streamingTarget: TextureResolutionTier | null;
  lastTouchedFrame: number;
}

export interface TextureCacheStats {
  cachedBodyCount: number;
  totalMipTextures: number;
  activeStreams: number;
  estimatedMemoryBytes: number;
}

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise3D(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;

  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;

  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;

  return (nxy0 + (nxy1 - nxy0) * uz) * 2 - 1;
}

function sampleEquirectFbm(
  nx: number,
  ny: number,
  nz: number,
  baseScale: number,
  octaves: number,
): number {
  let amp = 0.5;
  let freq = baseScale;
  let sum = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise3D(nx * freq, ny * freq, nz * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum;
}

function parseHexRgb(hex: string): [number, number, number] {
  const col = new THREE.Color(hex);
  return [
    Math.round(col.r * 255),
    Math.round(col.g * 255),
    Math.round(col.b * 255),
  ];
}

function mixCh(a: number, b: number, t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return a + (b - a) * c;
}

/**
 * Synthesizes an equirectangular RGBA surface DataTexture slice (rows [startRow..endRow)).
 * R, G, B encode surface albedo biome; A encodes normalized planetary roughness/elevation scalar [0..255].
 */
export function synthesizeSurfaceTextureRows(params: {
  body: CelestialBodyDescriptor;
  width: number;
  height: number;
  startRow: number;
  endRow: number;
  buffer: Uint8Array;
}): void {
  const { body, width, height, startRow, endRow, buffer } = params;
  const cPrimary = parseHexRgb(body.surface.primaryColor);
  const cSecondary = parseHexRgb(body.surface.secondaryColor);
  const cAccent = parseHexRgb(body.surface.accentColor);
  const cDeep = parseHexRgb(body.surface.deepColor);

  const isEarth = body.renderKind === 'earth_like';
  const isBanded = body.surface.banding > 0.5;
  const isCratered = body.surface.craterDensity > 0.35;
  const octaves = width >= 1024 ? 5 : width >= 512 ? 4 : 3;
  const seedShift = ((body.naifId ?? 199) % 47) * 0.71;

  for (let y = startRow; y < endRow; y++) {
    const v = (y + 0.5) / height;
    const phi = (0.5 - v) * Math.PI; // -pi/2 .. +pi/2
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = u * Math.PI * 2;
      const nx = cosPhi * Math.cos(theta);
      const ny = sinPhi;
      const nz = cosPhi * Math.sin(theta);

      const elev = sampleEquirectFbm(
        nx + seedShift,
        ny - seedShift * 0.5,
        nz + seedShift * 0.3,
        body.surface.noiseScale,
        octaves,
      );

      let r = cPrimary[0];
      let g = cPrimary[1];
      let b = cPrimary[2];
      let elevByte = Math.round(Math.max(0, Math.min(1, elev * 0.5 + 0.5)) * 255);

      if (isEarth) {
        const landMask = Math.max(0, Math.min(1, (elev - 0.01) / 0.05));
        const mountainMask = Math.max(0, Math.min(1, (elev - 0.22) / 0.3));
        const oceanT = Math.max(0, Math.min(1, (elev + 0.35) / 0.37));
        const oR = mixCh(cDeep[0], 22, oceanT);
        const oG = mixCh(cDeep[1], 108, oceanT);
        const oB = mixCh(cDeep[2], 174, oceanT);

        let lR = mixCh(cPrimary[0], cSecondary[0], Math.max(0, Math.min(1, elev / 0.35)));
        let lG = mixCh(cPrimary[1], cSecondary[1], Math.max(0, Math.min(1, elev / 0.35)));
        let lB = mixCh(cPrimary[2], cSecondary[2], Math.max(0, Math.min(1, elev / 0.35)));

        lR = mixCh(lR, cAccent[0], mountainMask * 0.72);
        lG = mixCh(lG, cAccent[1], mountainMask * 0.72);
        lB = mixCh(lB, cAccent[2], mountainMask * 0.72);

        r = mixCh(oR, lR, landMask);
        g = mixCh(oG, lG, landMask);
        b = mixCh(oB, lB, landMask);
        elevByte = Math.round((landMask > 0.5 ? 0.55 + elev * 0.45 : 0.15) * 255);
      } else if (isBanded) {
        const jetWave = 0.5 + 0.5 * Math.sin((ny * 10.5 + elev * 1.15) * Math.PI);
        const fineTurb = 0.5 + 0.5 * Math.sin((ny * 26.0 + elev * 2.2) * Math.PI);
        r = mixCh(mixCh(cDeep[0], cSecondary[0], jetWave), cPrimary[0], fineTurb * 0.55);
        g = mixCh(mixCh(cDeep[1], cSecondary[1], jetWave), cPrimary[1], fineTurb * 0.55);
        b = mixCh(mixCh(cDeep[2], cSecondary[2], jetWave), cPrimary[2], fineTurb * 0.55);

        if (body.id === 'jupiter') {
          const spotDist = Math.hypot(nx - 0.8, ny + 0.24, nz - 0.5);
          const spotMask = Math.exp(-spotDist * spotDist * 30);
          r = mixCh(r, cAccent[0], spotMask * 0.88);
          g = mixCh(g, cAccent[1], spotMask * 0.88);
          b = mixCh(b, cAccent[2], spotMask * 0.88);
        }
      } else {
        const crater = isCratered
          ? Math.max(0, 0.22 - Math.abs(sampleEquirectFbm(nx * 2.4, ny * 2.4, nz * 2.4, 3.8, 2)))
          : 0;
        const tBase = Math.max(0, Math.min(1, (elev - crater * 0.8 + 0.32) / 0.68));
        r = mixCh(cDeep[0], cPrimary[0], tBase);
        g = mixCh(cDeep[1], cPrimary[1], tBase);
        b = mixCh(cDeep[2], cPrimary[2], tBase);

        const high = Math.max(0, Math.min(1, (elev - 0.12) / 0.42));
        r = mixCh(r, cSecondary[0], high);
        g = mixCh(g, cSecondary[1], high);
        b = mixCh(b, cSecondary[2], high);
        elevByte = Math.round(Math.max(0, Math.min(1, 0.5 + elev * 0.5 - crater)) * 255);
      }

      const idx = (y * width + x) * 4;
      buffer[idx] = Math.max(0, Math.min(255, Math.round(r)));
      buffer[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      buffer[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      buffer[idx + 3] = Math.max(0, Math.min(255, elevByte));
    }
  }
}

/**
 * Multi-resolution equirectangular surface texture pyramid manager with asynchronous
 * scanline surface detail streaming and LRU VRAM cache eviction.
 */
export class MultiResTextureManager {
  private readonly entries = new Map<string, BodyTextureEntry>();
  private readonly maxCachedBodies: number;
  private readonly maxMemoryBytes: number;
  private readonly pendingCancel = new Set<string>();
  private readonly pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private frameCounter = 0;

  constructor(
    maxCachedBodies = 28,
    maxMemoryBytes = APP_ENV.textureCacheMaxBytes,
  ) {
    this.maxCachedBodies = maxCachedBodies;
    this.maxMemoryBytes = maxMemoryBytes;
  }

  public advanceFrame(): void {
    this.frameCounter += 1;
  }

  private buildDataTextureSync(
    body: CelestialBodyDescriptor,
    width: TextureResolutionTier,
  ): THREE.DataTexture {
    const height = width / 2;
    const buffer = new Uint8Array(width * height * 4);
    synthesizeSurfaceTextureRows({
      body,
      width,
      height,
      startRow: 0,
      endRow: height,
      buffer,
    });
    const tex = new THREE.DataTexture(buffer, width, height, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Immediately returns the highest cached mip up to `desiredWidth` (guaranteed >= 64px thumbnail),
   * and asynchronously streams higher resolution tiers when requested by LOD transitions.
   */
  public acquireTexture(
    body: CelestialBodyDescriptor,
    desiredWidth: TextureResolutionTier,
    onStreamed?: (texture: THREE.DataTexture, width: TextureResolutionTier) => void,
  ): { texture: THREE.DataTexture; width: TextureResolutionTier } {
    let entry = this.entries.get(body.id);
    if (!entry) {
      this.evictLruIfNeeded();
      const thumb = this.buildDataTextureSync(body, 64);
      const levels = new Map<TextureResolutionTier, CachedTextureLevel>();
      levels.set(64, {
        width: 64,
        height: 32,
        texture: thumb,
        lastUsedFrame: this.frameCounter,
      });
      entry = {
        bodyId: body.id,
        levels,
        activeLevel: 64,
        streamingTarget: null,
        lastTouchedFrame: this.frameCounter,
      };
      this.entries.set(body.id, entry);
    }

    entry.lastTouchedFrame = this.frameCounter;

    // Select highest cached level <= desiredWidth (or highest available)
    const exact = entry.levels.get(desiredWidth);
    if (exact) {
      exact.lastUsedFrame = this.frameCounter;
      entry.activeLevel = desiredWidth;
      return { texture: exact.texture, width: desiredWidth };
    }

    // Stream desired resolution asynchronously in progressive scanline chunks
    if (desiredWidth > entry.activeLevel && entry.streamingTarget !== desiredWidth) {
      this.streamResolutionAsync(body, entry, desiredWidth, onStreamed);
    }

    const candidates: TextureResolutionTier[] = [1024, 512, 256, 64];
    for (const tier of candidates) {
      if (tier <= desiredWidth) {
        const hit = entry.levels.get(tier);
        if (hit) {
          hit.lastUsedFrame = this.frameCounter;
          return { texture: hit.texture, width: tier };
        }
      }
    }

    const fallback = entry.levels.get(64)!;
    return { texture: fallback.texture, width: 64 };
  }

  private streamResolutionAsync(
    body: CelestialBodyDescriptor,
    entry: BodyTextureEntry,
    targetWidth: TextureResolutionTier,
    onStreamed?: (texture: THREE.DataTexture, width: TextureResolutionTier) => void,
  ): void {
    entry.streamingTarget = targetWidth;
    const targetHeight = targetWidth / 2;
    const buffer = new Uint8Array(targetWidth * targetHeight * 4);
    const chunkRows = targetWidth >= 1024 ? 64 : 64;
    let cursorRow = 0;

    const step = () => {
      this.pendingTimers.delete(body.id);
      if (this.pendingCancel.has(body.id) || !this.entries.has(body.id)) {
        entry.streamingTarget = null;
        return;
      }

      const endRow = Math.min(cursorRow + chunkRows, targetHeight);
      synthesizeSurfaceTextureRows({
        body,
        width: targetWidth,
        height: targetHeight,
        startRow: cursorRow,
        endRow,
        buffer,
      });
      cursorRow = endRow;

      if (cursorRow < targetHeight) {
        this.pendingTimers.set(body.id, setTimeout(step, 0));
        return;
      }

      const tex = new THREE.DataTexture(
        buffer,
        targetWidth,
        targetHeight,
        THREE.RGBAFormat,
      );
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.needsUpdate = true;

      // Prune intermediate mip levels (>64px) to save VRAM once highest mip lands
      for (const [lvlWidth, lvl] of entry.levels.entries()) {
        if (lvlWidth > 64 && lvlWidth !== targetWidth) {
          lvl.texture.dispose();
          entry.levels.delete(lvlWidth);
        }
      }

      entry.levels.set(targetWidth, {
        width: targetWidth,
        height: targetHeight,
        texture: tex,
        lastUsedFrame: this.frameCounter,
      });
      entry.activeLevel = targetWidth;
      entry.streamingTarget = null;
      this.evictMemoryOverBudget(body.id);
      onStreamed?.(tex, targetWidth);
    };

    this.pendingTimers.set(body.id, setTimeout(step, 0));
  }

  private evictMemoryOverBudget(protectedBodyId?: string): void {
    let totalBytes = 0;
    for (const entry of this.entries.values()) {
      for (const lvl of entry.levels.values()) {
        totalBytes += lvl.width * lvl.height * 4;
      }
    }

    while (totalBytes > this.maxMemoryBytes && this.entries.size > 1) {
      let oldestId: string | null = null;
      let oldestFrame = Infinity;
      for (const [id, entry] of this.entries.entries()) {
        if (id === protectedBodyId) continue;
        if (entry.lastTouchedFrame < oldestFrame) {
          oldestFrame = entry.lastTouchedFrame;
          oldestId = id;
        }
      }
      if (!oldestId) break;
      const target = this.entries.get(oldestId);
      if (target) {
        for (const lvl of target.levels.values()) {
          totalBytes -= lvl.width * lvl.height * 4;
        }
      }
      this.releaseBody(oldestId);
    }
  }

  private evictLruIfNeeded(): void {
    if (this.entries.size < this.maxCachedBodies) return;
    let oldestId: string | null = null;
    let oldestFrame = Infinity;
    for (const [id, entry] of this.entries.entries()) {
      if (entry.lastTouchedFrame < oldestFrame) {
        oldestFrame = entry.lastTouchedFrame;
        oldestId = id;
      }
    }
    if (oldestId) {
      this.releaseBody(oldestId);
    }
  }

  public releaseBody(bodyId: string): void {
    this.pendingCancel.add(bodyId);
    const timer = this.pendingTimers.get(bodyId);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.pendingTimers.delete(bodyId);
    }
    const entry = this.entries.get(bodyId);
    if (!entry) {
      this.pendingCancel.delete(bodyId);
      return;
    }
    for (const lvl of entry.levels.values()) {
      lvl.texture.dispose();
    }
    this.entries.delete(bodyId);
    this.pendingCancel.delete(bodyId);
  }

  public getCacheStats(): TextureCacheStats {
    let totalMipTextures = 0;
    let activeStreams = 0;
    let estimatedMemoryBytes = 0;

    for (const entry of this.entries.values()) {
      if (entry.streamingTarget !== null) activeStreams++;
      for (const lvl of entry.levels.values()) {
        totalMipTextures++;
        estimatedMemoryBytes += lvl.width * lvl.height * 4;
      }
    }

    return {
      cachedBodyCount: this.entries.size,
      totalMipTextures,
      activeStreams,
      estimatedMemoryBytes,
    };
  }

  public dispose(): void {
    for (const id of Array.from(this.entries.keys())) {
      this.releaseBody(id);
    }
  }
}
