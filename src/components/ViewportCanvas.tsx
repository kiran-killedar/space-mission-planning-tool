import { useEffect, useRef, useState } from 'react';
import {
  detectGraphicsCapabilities,
  probeWebGpuSupport,
} from '../engine/capabilities';
import { SpaceEngine } from '../engine/SpaceEngine';
import { logger } from '../utils/logger';

interface ViewportCanvasProps {
  onEngineReady: (engine: SpaceEngine | null) => void;
}

/**
 * Mounts and manages the lifecycle of the Three.js SpaceEngine inside a full-bleed viewport,
 * including hardware WebGL/WebGPU diagnostics and WebGL context loss recovery.
 */
export function ViewportCanvas({ onEngineReady }: ViewportCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const caps = detectGraphicsCapabilities();
    if (!caps.webglSupported) {
      const msg =
        'Hardware-accelerated WebGL is unavailable in this browser session. Enable hardware acceleration to launch the 3D Solar System viewport.';
      logger.warn('viewport', msg);
      setRenderError(msg);
      return;
    }

    void probeWebGpuSupport().then((gpu) => {
      if (gpu.available) {
        logger.info('viewport', 'WebGPU hardware adapter detected (WebGL2 primary active)', {
          vendor: gpu.adapterVendor,
          architecture: gpu.architecture,
        });
      }
    });

    let engine: SpaceEngine | null = null;
    try {
      engine = new SpaceEngine(container, undefined, {
        onContextLostChange: (lost) => setContextLost(lost),
      });
      setRenderError(null);
      onEngineReady(engine);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to initialize 3D WebGL renderer.';
      logger.error('viewport', 'Failed starting SpaceEngine', { error: msg });
      setRenderError(msg);
      onEngineReady(null);
    }

    return () => {
      onEngineReady(null);
      engine?.dispose();
    };
  }, [onEngineReady]);

  return (
    <div
      ref={containerRef}
      className="viewport-container"
      data-testid="space-viewport"
      aria-label="3D Solar System Visualization Viewport"
    >
      {(renderError || contextLost) && (
        <div
          className="modal-backdrop"
          style={{ position: 'absolute', zIndex: 12 }}
          role="status"
        >
          <div className="modal-card" style={{ width: 'min(440px, calc(100vw - 32px))' }}>
            <div className="mono" style={{ fontSize: '10px', color: 'var(--accent-amber)', marginBottom: '6px' }}>
              GRAPHICS SUBSYSTEM STATUS
            </div>
            <h3 className="display-font" style={{ margin: '0 0 8px', fontSize: '16px' }}>
              {contextLost ? 'WebGL Context Temporarily Suspended' : '3D Graphics Unavailable'}
            </h3>
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {contextLost
                ? 'GPU context was suspended by the browser or OS. Waiting for automatic restoration; HUD ephemeris and catalogs remain active.'
                : renderError}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
