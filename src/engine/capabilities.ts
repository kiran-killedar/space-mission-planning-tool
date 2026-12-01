import { APP_ENV } from '../config/env';

export interface GraphicsCapabilities {
  webglSupported: boolean;
  webgl2Supported: boolean;
  webgpuApiPresent: boolean;
  maxTextureSize: number;
  recommendedPixelRatio: number;
  isTouchDevice: boolean;
  rendererLabel: string;
}

export interface WebGpuProbeResult {
  available: boolean;
  adapterVendor?: string;
  architecture?: string;
}

/**
 * Detects synchronous hardware WebGL2/WebGL1 rendering support, touch form-factor,
 * and safe devicePixelRatio caps for desktop and mobile browsers.
 */
export function detectGraphicsCapabilities(): GraphicsCapabilities {
  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
  const dpr = isBrowser ? window.devicePixelRatio || 1 : 1;
  const isTouchDevice =
    isBrowser &&
    (('ontouchstart' in window && navigator.maxTouchPoints > 0) ||
      window.matchMedia?.('(pointer: coarse)').matches === true);

  const recommendedPixelRatio = Math.min(Math.max(dpr, 1), isTouchDevice ? 1.5 : 2);
  const webgpuApiPresent =
    isBrowser && typeof navigator !== 'undefined' && 'gpu' in navigator;

  if (!isBrowser) {
    return {
      webglSupported: false,
      webgl2Supported: false,
      webgpuApiPresent: false,
      maxTextureSize: 0,
      recommendedPixelRatio,
      isTouchDevice: false,
      rendererLabel: 'Non-Browser / SSR',
    };
  }

  try {
    const canvas = document.createElement('canvas');
    const gl2 = canvas.getContext('webgl2', { powerPreference: 'high-performance' });
    if (gl2) {
      const maxTex = Number(gl2.getParameter(gl2.MAX_TEXTURE_SIZE)) || 4096;
      const debugExt = gl2.getExtension('WEBGL_debug_renderer_info');
      const gpuName = debugExt
        ? String(gl2.getParameter(debugExt.UNMASKED_RENDERER_WEBGL))
        : 'Hardware WebGL2';
      return {
        webglSupported: true,
        webgl2Supported: true,
        webgpuApiPresent,
        maxTextureSize: maxTex,
        recommendedPixelRatio,
        isTouchDevice,
        rendererLabel: gpuName,
      };
    }

    const gl1 =
      canvas.getContext('webgl') ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (gl1) {
      const maxTex = Number(gl1.getParameter(gl1.MAX_TEXTURE_SIZE)) || 2048;
      return {
        webglSupported: true,
        webgl2Supported: false,
        webgpuApiPresent,
        maxTextureSize: maxTex,
        recommendedPixelRatio,
        isTouchDevice,
        rendererLabel: 'Hardware WebGL1',
      };
    }
  } catch {
    // Context creation throws when sandboxed or GPU driver disabled
  }

  return {
    webglSupported: false,
    webgl2Supported: false,
    webgpuApiPresent,
    maxTextureSize: 0,
    recommendedPixelRatio,
    isTouchDevice,
    rendererLabel: 'Unavailable',
  };
}

/**
 * Probes WebGPU adapter availability asynchronously (future WebGPU backend readiness)
 * without blocking initial WebGL2 startup.
 */
export async function probeWebGpuSupport(): Promise<WebGpuProbeResult> {
  if (!APP_ENV.enableWebGpuProbe || typeof navigator === 'undefined') {
    return { available: false };
  }
  const gpu = (
    navigator as unknown as {
      gpu?: {
        requestAdapter: () => Promise<{
          info?: { vendor?: string; architecture?: string };
        } | null>;
      };
    }
  ).gpu;

  if (!gpu || typeof gpu.requestAdapter !== 'function') {
    return { available: false };
  }

  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return { available: false };
    return {
      available: true,
      adapterVendor: adapter.info?.vendor,
      architecture: adapter.info?.architecture,
    };
  } catch {
    return { available: false };
  }
}
