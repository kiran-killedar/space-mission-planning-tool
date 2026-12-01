import { Layers, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  LAYER_DEFINITIONS,
  LAYER_PRESETS,
  type LayerDefinition,
  type LayerStateMap,
} from '../engine/layers/LayerManager';
import { useSimulationStore } from '../state/simulationStore';

const GROUP_META: Array<{ id: LayerDefinition['group']; heading: string }> = [
  { id: 'objects', heading: 'Celestial & Spacecraft Catalog Layers' },
  { id: 'overlays', heading: 'Trajectories, Annotations & HUD' },
  { id: 'interface', heading: 'Interface Visibility' },
  { id: 'scientific', heading: 'Atmospheric & Coordinate Sub-Layers' },
];

export function LayersPanel() {
  const isOpen = useSimulationStore((s) => s.isLayersOpen);
  const layers = useSimulationStore((s) => s.layers);
  const activeLayerPreset = useSimulationStore((s) => s.activeLayerPreset);
  const lazyDatasetLoading = useSimulationStore((s) => s.lazyDatasetLoading);
  const lazyDatasetsLoaded = useSimulationStore((s) => s.lazyDatasetsLoaded);
  const layerPerformance = useSimulationStore((s) => s.layerPerformance);
  const telemetry = useSimulationStore((s) => s.telemetry);

  const toggleLayer = useSimulationStore((s) => s.toggleLayer);
  const applyLayerPreset = useSimulationStore((s) => s.applyLayerPreset);
  const setLayersOpen = useSimulationStore((s) => s.setLayersOpen);

  if (!isOpen) return null;

  const isAnyLazyLoading = Object.values(lazyDatasetLoading).some(Boolean);

  return (
    <section
      className="layers-floating-panel glass-panel hud-panel-reticle"
      role="dialog"
      aria-label="Render and Simulation Layers"
    >
      <div className="drawer-header">
        <span className="drawer-title">
          <Layers size={13} />
          <span>Render &amp; Simulation Layers</span>
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            className="hud-icon-btn"
            style={{ padding: '3px 7px', fontSize: '10px' }}
            onClick={() => void applyLayerPreset('startup-default')}
            title="Restore Default Startup Configuration"
            aria-label="Reset Default Layers"
          >
            <RotateCcw size={11} />
            <span>Reset</span>
          </button>
          <button
            type="button"
            className="hud-icon-btn"
            style={{ padding: '3px 6px' }}
            onClick={() => setLayersOpen(false)}
            aria-label="Close Layers Panel"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="layers-panel-body">
        {/* Live Optimization Metrics Strip */}
        <div className="layers-perf-grid" aria-label="Layer performance metrics">
          <div className="stat-card" style={{ padding: '6px 8px' }}>
            <div className="mono" style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
              ACTIVE SIMULATED
            </div>
            <div className="mono" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--accent-cyan)' }}>
              {layerPerformance.activeSimulatedObjects}
            </div>
          </div>
          <div className="stat-card" style={{ padding: '6px 8px' }}>
            <div className="mono" style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
              SUSPENDED / DEFERRED
            </div>
            <div className="mono" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--accent-emerald)' }}>
              {layerPerformance.suspendedObjects}
            </div>
          </div>
          <div className="stat-card" style={{ padding: '6px 8px' }}>
            <div className="mono" style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
              DRAW CALLS SAVED
            </div>
            <div className="mono" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--accent-amber)' }}>
              ~{layerPerformance.estimatedDrawCallsSaved}
            </div>
          </div>
          <div className="stat-card" style={{ padding: '6px 8px' }}>
            <div className="mono" style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
              FRAME RATE / SIM CPU
            </div>
            <div className="mono" style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
              {telemetry.fps} FPS · {layerPerformance.lastSimCpuMs.toFixed(2)}ms
            </div>
          </div>
        </div>

        {/* Presets Bar */}
        <div className="section-heading" style={{ marginTop: '10px' }}>
          <span>Layer Presets</span>
          <span className="mono" style={{ fontSize: '9px', color: 'var(--accent-cyan)' }}>
            {activeLayerPreset.toUpperCase()}
          </span>
        </div>
        <div className="layers-preset-grid" role="group" aria-label="Layer presets">
          {LAYER_PRESETS.filter((p) => p.id !== 'startup-default').map((preset) => {
            const active = activeLayerPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className={`layer-preset-btn${active ? ' active' : ''}`}
                aria-pressed={active}
                onClick={() => void applyLayerPreset(preset.id)}
                title={preset.description}
              >
                <Sparkles size={11} />
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>

        {isAnyLazyLoading && (
          <div
            className="mono"
            role="status"
            style={{
              marginTop: '8px',
              padding: '6px 8px',
              borderRadius: '7px',
              background: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              fontSize: '10px',
              color: 'var(--accent-cyan)',
            }}
          >
            Streaming lazy astronomical catalog dataset...
          </div>
        )}

        {/* Categorized Layer Switches */}
        {GROUP_META.map((group) => {
          const defs = LAYER_DEFINITIONS.filter((d) => d.group === group.id);
          return (
            <div key={group.id} style={{ marginTop: '12px' }}>
              <div className="section-heading">
                <span>{group.heading}</span>
              </div>
              <div
                className={
                  group.id === 'scientific' ? 'layers-compact-grid' : 'layers-switch-list'
                }
              >
                {defs.map((def) => {
                  const enabled = layers[def.id];
                  const objCount = layerPerformance.layerObjectCounts[def.id as keyof LayerStateMap] ?? 0;
                  const isLoading = def.lazyDatasetKey
                    ? lazyDatasetLoading[def.lazyDatasetKey]
                    : false;
                  const isLoaded = def.lazyDatasetKey
                    ? lazyDatasetsLoaded.includes(def.lazyDatasetKey)
                    : true;

                  return (
                    <button
                      key={def.id}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={`Toggle ${def.label}`}
                      className={`layer-toggle-row${enabled ? ' enabled' : ''}`}
                      onClick={() => toggleLayer(def.id)}
                      title={def.description}
                    >
                      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', minWidth: 0 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600 }}>
                          <span>{def.label}</span>
                          {def.group === 'objects' && (
                            <span className="mono" style={{ fontSize: '9.5px', color: 'var(--text-muted)' }}>
                              ({objCount})
                            </span>
                          )}
                          {def.lazyDatasetKey && (
                            <span
                              className={`telemetry-badge ${isLoaded ? 'emerald' : 'amber'}`}
                              style={{ fontSize: '8px', padding: '0 4px' }}
                            >
                              {isLoading ? 'LOADING' : isLoaded ? 'LOADED' : 'LAZY'}
                            </span>
                          )}
                        </span>
                        {group.id !== 'scientific' && (
                          <span
                            style={{
                              fontSize: '10px',
                              color: 'var(--text-muted)',
                              textAlign: 'left',
                              lineHeight: 1.25,
                              marginTop: '2px',
                            }}
                          >
                            {def.description}
                          </span>
                        )}
                      </span>
                      <span className={`layer-switch-pill${enabled ? ' on' : ''}`}>
                        {enabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
