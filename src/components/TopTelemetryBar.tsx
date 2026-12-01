import { useMemo, useState, type KeyboardEvent } from 'react';
import {
  Camera,
  Compass,
  Crosshair,
  Database,
  Info,
  Layers,
  ListTree,
  Moon,
  Orbit,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { CAMERA_PRESETS } from '../astronomy/cameraPresets';
import {
  AU_IN_KM,
  SCALE_MODE_DESCRIPTORS,
  formatDistanceKm,
  normalizeScaleMode,
} from '../astronomy/constants';
import {
  buildScientificMetadataPreview,
  getDiscoveryAutocomplete,
} from '../astronomy/objectDiscovery';
import { useSimulationStore } from '../state/simulationStore';

export function TopTelemetryBar() {
  const registry = useSimulationStore((s) => s.registry);
  const ephemerisEngine = useSimulationStore((s) => s.ephemerisEngine);
  const timeSnapshot = useSimulationStore((s) => s.timeSnapshot);
  const totalCatalogCount = useSimulationStore((s) => s.totalCatalogCount);
  const selectedBodyId = useSimulationStore((s) => s.selectedBodyId);
  const activePresetId = useSimulationStore((s) => s.activePresetId);
  const scaleMode = useSimulationStore((s) => s.scaleMode);
  const coordinateOrigin = useSimulationStore((s) => s.coordinateOrigin);
  const telemetry = useSimulationStore((s) => s.telemetry);
  const searchQuery = useSimulationStore((s) => s.searchQuery);
  const isOutlinerOpen = useSimulationStore((s) => s.isOutlinerOpen);
  const isInspectorOpen = useSimulationStore((s) => s.isInspectorOpen);
  const isMoonExplorerOpen = useSimulationStore((s) => s.isMoonExplorerOpen);
  const isMissionControlOpen = useSimulationStore((s) => s.isMissionControlOpen);
  const isDiscoveryOpen = useSimulationStore((s) => s.isDiscoveryOpen);
  const isDataUpdatesOpen = useSimulationStore((s) => s.isDataUpdatesOpen);
  const isCameraSuiteOpen = useSimulationStore((s) => s.isCameraSuiteOpen);
  const isLayersOpen = useSimulationStore((s) => s.isLayersOpen);
  const layers = useSimulationStore((s) => s.layers);
  const isScientificValidationOpen = useSimulationStore((s) => s.isScientificValidationOpen);
  const cameraMode = useSimulationStore((s) => s.cameraMode);
  const isLiveLocked = useSimulationStore((s) => s.isLiveLocked);

  const triggerPreset = useSimulationStore((s) => s.triggerPreset);
  const setScaleMode = useSimulationStore((s) => s.setScaleMode);
  const setCoordinateOrigin = useSimulationStore((s) => s.setCoordinateOrigin);
  const selectBody = useSimulationStore((s) => s.selectBody);
  const setSearchQuery = useSimulationStore((s) => s.setSearchQuery);
  const setOutlinerOpen = useSimulationStore((s) => s.setOutlinerOpen);
  const setInspectorOpen = useSimulationStore((s) => s.setInspectorOpen);
  const setMoonExplorerOpen = useSimulationStore((s) => s.setMoonExplorerOpen);
  const setMissionControlOpen = useSimulationStore((s) => s.setMissionControlOpen);
  const setDiscoveryOpen = useSimulationStore((s) => s.setDiscoveryOpen);
  const setDataUpdatesOpen = useSimulationStore((s) => s.setDataUpdatesOpen);
  const setCameraSuiteOpen = useSimulationStore((s) => s.setCameraSuiteOpen);
  const setLayersOpen = useSimulationStore((s) => s.setLayersOpen);
  const setScientificValidationOpen = useSimulationStore((s) => s.setScientificValidationOpen);

  const [searchFocused, setSearchFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const selectedBody = useMemo(
    () => registry.getById(selectedBodyId),
    [registry, selectedBodyId, totalCatalogCount],
  );

  const suggestions = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    return getDiscoveryAutocomplete(registry.database, q, { limit: 8 });
  }, [registry, totalCatalogCount, searchQuery]);

  const highlightedSuggestion =
    suggestions[Math.min(activeIndex, Math.max(0, suggestions.length - 1))] ?? null;

  const activePreview = useMemo(() => {
    if (!highlightedSuggestion) return null;
    return buildScientificMetadataPreview(
      highlightedSuggestion.body,
      registry.database,
      ephemerisEngine,
      timeSnapshot,
    );
  }, [highlightedSuggestion, registry, ephemerisEngine, timeSnapshot]);

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && suggestions.length > 0) {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      if (highlightedSuggestion) {
        e.preventDefault();
        selectBody(highlightedSuggestion.body.id, true);
        setSearchQuery('');
        setSearchFocused(false);
      } else if (searchQuery.trim()) {
        setDiscoveryOpen(true);
        setSearchFocused(false);
      }
    } else if (e.key === 'Escape') {
      setSearchFocused(false);
    }
  };

  return (
    <header className="top-bar glass-panel hud-panel-reticle" role="banner">
      {/* Row 1: Flight Emblem, Camera Vantage Strip, Scientific Command Search & Telemetry */}
      <div className="top-bar-primary">
        <div className="brand-cluster">
          <button
            type="button"
            className={`hud-icon-btn${isOutlinerOpen ? ' active' : ''}`}
            onClick={() => setOutlinerOpen(!isOutlinerOpen)}
            title="Toggle System Navigator"
            aria-label="Toggle System Navigator"
          >
            <ListTree size={15} />
          </button>

          <div className="brand-mark" aria-hidden="true">
            <Orbit size={17} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <span className="brand-title">AETHER</span>
              <span
                className={`telemetry-badge ${isLiveLocked ? 'emerald' : 'amber'}`}
                style={{ fontSize: '8.5px', padding: '1px 5px' }}
              >
                {isLiveLocked ? 'LIVE' : 'SIM'}
              </span>
            </div>
            <div className="brand-subtitle">EYES ON THE SOLAR SYSTEM // JPL-GRADE 3D</div>
          </div>
        </div>

        <nav className="preset-strip" aria-label="Camera presets">
          <Compass size={13} style={{ color: 'var(--accent-cyan)', margin: '0 6px', flexShrink: 0 }} />
          {CAMERA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`preset-pill${activePresetId === preset.id ? ' active' : ''}`}
              onClick={() => triggerPreset(preset.id)}
              title={preset.description}
            >
              {preset.shortLabel}
            </button>
          ))}
        </nav>

        <div className="top-right-cluster">
          <div className="search-box">
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: '10px',
                color: 'var(--text-muted)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="search"
              className="search-input"
              placeholder="Name, desig, NAIF/NORAD, mission..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleSearchKeyDown}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              aria-label="Search celestial bodies"
            />
            {searchFocused && suggestions.length > 0 && (
              <div className="search-dropdown" role="listbox">
                {suggestions.map((item, idx) => {
                  const isActive = idx === Math.min(activeIndex, suggestions.length - 1);
                  return (
                    <button
                      key={item.body.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className="search-result-btn"
                      style={
                        isActive
                          ? {
                              background: 'rgba(56, 189, 248, 0.16)',
                              borderColor: 'rgba(56, 189, 248, 0.3)',
                            }
                          : undefined
                      }
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectBody(item.body.id, true);
                        setSearchQuery('');
                        setSearchFocused(false);
                      }}
                    >
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          minWidth: 0,
                        }}
                      >
                        <span
                          className="body-dot"
                          style={{ backgroundColor: item.body.accentHex }}
                        />
                        <span style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{item.primaryLabel}</div>
                          <div
                            className="mono"
                            style={{
                              fontSize: '9.5px',
                              color: 'var(--text-muted)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              maxWidth: '215px',
                            }}
                          >
                            {item.subLabel}
                          </div>
                        </span>
                      </span>
                      <span className="telemetry-badge" style={{ fontSize: '9px' }}>
                        {item.badge}
                      </span>
                    </button>
                  );
                })}

                {activePreview && (
                  <div
                    style={{
                      marginTop: '4px',
                      padding: '8px 10px',
                      borderRadius: '7px',
                      background: 'rgba(6, 12, 24, 0.92)',
                      borderTop: '1px solid var(--border-subtle)',
                      fontSize: '10.5px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: '4px',
                      }}
                    >
                      <span className="mono" style={{ color: 'var(--accent-cyan)', fontSize: '9.5px' }}>
                        SCIENTIFIC PREVIEW // {activePreview.body.classification}
                      </span>
                      <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '9.5px' }}>
                        {activePreview.catalogNumbers[0]}
                      </span>
                    </div>
                    <div className="mono" style={{ color: 'var(--text-secondary)', fontSize: '10px' }}>
                      Parent: {activePreview.parentName} · R=
                      {activePreview.physicalSummary.radiusKm.toLocaleString('en-US')} km
                      {activePreview.orbitSummary.semiMajorAxisKm !== null &&
                        ` · a=${
                          activePreview.orbitSummary.semiMajorAxisKm > 0.1 * AU_IN_KM
                            ? `${activePreview.orbitSummary.semiMajorAxisAu?.toFixed(2)} AU`
                            : formatDistanceKm(activePreview.orbitSummary.semiMajorAxisKm)
                        }`}
                    </div>
                    {activePreview.liveTelemetry && (
                      <div
                        className="mono"
                        style={{
                          color: 'var(--accent-emerald)',
                          fontSize: '10px',
                          marginTop: '2px',
                        }}
                      >
                        Live Range: {activePreview.liveTelemetry.heliocentricDistanceAu.toFixed(3)} AU
                        · v={activePreview.liveTelemetry.orbitalSpeedKmS.toFixed(2)} km/s
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  className="search-result-btn"
                  style={{
                    marginTop: '4px',
                    justifyContent: 'center',
                    color: 'var(--accent-cyan)',
                    borderTop: '1px solid rgba(148, 179, 224, 0.14)',
                  }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setDiscoveryOpen(true);
                    setSearchFocused(false);
                  }}
                >
                  Open Full Object Discovery Console ({totalCatalogCount.toLocaleString('en-US')})
                </button>
              </div>
            )}
          </div>

          <div
            className="telemetry-readout-pill"
            title="Camera range to target and render frame rate"
          >
            <span>RNG {formatDistanceKm(telemetry.cameraDistanceKm)}</span>
            <span style={{ color: 'var(--text-muted)' }}>|</span>
            <span style={{ color: 'var(--accent-emerald)' }}>{telemetry.fps} FPS</span>
          </div>

          <button
            type="button"
            className={`hud-icon-btn${isInspectorOpen ? ' active' : ''}`}
            onClick={() => setInspectorOpen(!isInspectorOpen)}
            title="Toggle Telemetry Inspector"
            aria-label="Toggle Telemetry Inspector"
          >
            <Info size={15} />
          </button>
        </div>
      </div>

      {/* Row 2: Scale & Origin Controls, Active Target Callout & Mission Consoles */}
      <div className="top-bar-secondary">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div className="scale-toggle" role="group" aria-label="Scale mode">
            {SCALE_MODE_DESCRIPTORS.map((descriptor) => (
              <button
                key={descriptor.id}
                type="button"
                className={normalizeScaleMode(scaleMode) === descriptor.id ? 'active' : ''}
                onClick={() => setScaleMode(descriptor.id)}
                title={descriptor.description}
              >
                {descriptor.label}
              </button>
            ))}
          </div>

          <div className="scale-toggle" role="group" aria-label="Coordinate center">
            <button
              type="button"
              className={coordinateOrigin === 'heliocentric' ? 'active' : ''}
              onClick={() => setCoordinateOrigin('heliocentric')}
              title="Sun-centered coordinates (NAIF 10)"
            >
              HELIO
            </button>
            <button
              type="button"
              className={coordinateOrigin === 'barycentric' ? 'active' : ''}
              onClick={() => setCoordinateOrigin('barycentric')}
              title="Solar System Barycenter coordinates (NAIF 0)"
            >
              SSB
            </button>
          </div>

          {selectedBody && (
            <button
              type="button"
              className="telemetry-readout-pill"
              style={{ cursor: 'pointer', color: 'var(--text-primary)' }}
              onClick={() => setInspectorOpen(true)}
              title="Current focused object"
            >
              <Crosshair size={11} style={{ color: 'var(--accent-cyan)' }} />
              <span className="body-dot" style={{ backgroundColor: selectedBody.accentHex }} />
              <span style={{ fontWeight: 600 }}>{selectedBody.name}</span>
              <span style={{ color: 'var(--text-muted)' }}>
                // {selectedBody.classification ?? selectedBody.category}
              </span>
            </button>
          )}
        </div>

        <nav className="console-nav-cluster" aria-label="Scientific consoles">
          <button
            type="button"
            className={`hud-icon-btn${isDiscoveryOpen ? ' active' : ''}`}
            onClick={() => setDiscoveryOpen(!isDiscoveryOpen)}
            title="Open Scientific Object Discovery Console"
            aria-label="Open Object Discovery"
          >
            <Sparkles size={13} />
            <span>Discover</span>
          </button>

          <button
            type="button"
            className={`hud-icon-btn${isMissionControlOpen ? ' active' : ''}`}
            onClick={() => setMissionControlOpen(!isMissionControlOpen)}
            title="Open Spacecraft & Artificial Satellite Mission Control"
            aria-label="Open Mission Control"
          >
            <Rocket size={13} />
            <span>Missions</span>
          </button>

          <button
            type="button"
            className={`hud-icon-btn${isMoonExplorerOpen ? ' active' : ''}`}
            onClick={() => setMoonExplorerOpen(!isMoonExplorerOpen)}
            title="Open Planetary Satellite System Explorer"
            aria-label="Open Moon Explorer"
          >
            <Moon size={13} />
            <span>Moons</span>
          </button>

          <button
            type="button"
            className={`hud-icon-btn${isCameraSuiteOpen ? ' active' : ''}`}
            onClick={() => setCameraSuiteOpen(!isCameraSuiteOpen)}
            title="Camera Modes, Surface Observer & Bookmarks"
            aria-label="Open Camera Suite"
          >
            <Camera size={13} />
            <span className="mono" style={{ fontSize: '10px', textTransform: 'uppercase' }}>
              {cameraMode}
            </span>
          </button>

          <button
            type="button"
            className={`hud-icon-btn${isDataUpdatesOpen ? ' active' : ''}`}
            onClick={() => setDataUpdatesOpen(!isDataUpdatesOpen)}
            title="Dynamic Astronomical Data Updates & Provenance"
            aria-label="Open Data Updates"
          >
            <Database size={13} />
            <span>Data Feeds</span>
          </button>

          <button
            type="button"
            className={`hud-icon-btn${isLayersOpen ? ' active' : ''}`}
            onClick={() => setLayersOpen(!isLayersOpen)}
            title="Open Render & Simulation Layers Panel"
            aria-label="Open Layers Panel"
          >
            <Layers size={13} />
            <span>
              Layers (
              {
                [
                  layers.planets,
                  layers.naturalSatellites,
                  layers.dwarfPlanets,
                  layers.comets,
                  layers.asteroids,
                  layers.spacecraft,
                  layers.trails,
                  layers.orbits,
                  layers.labels,
                  layers.icons,
                  layers.userInterface,
                ].filter(Boolean).length
              }
              /11)
            </span>
          </button>

          <button
            type="button"
            className={`hud-icon-btn${isScientificValidationOpen ? ' active' : ''}`}
            onClick={() => setScientificValidationOpen(!isScientificValidationOpen)}
            title="Scientific Validation & Accuracy Dashboard"
            aria-label="Open Scientific Validation"
          >
            <ShieldCheck size={13} />
            <span>Verify</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
