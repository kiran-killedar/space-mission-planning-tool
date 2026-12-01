import { useMemo, useState } from 'react';
import { Crosshair, Database, Search, Sparkles, X } from 'lucide-react';
import { AU_IN_KM, formatDistanceKm } from '../astronomy/constants';
import {
  DISCOVERY_CATEGORIES,
  SEARCH_FIELD_OPTIONS,
  buildScientificMetadataPreview,
  getDiscoveryAutocomplete,
  searchDiscoveryCatalog,
  type DiscoverySortBy,
} from '../astronomy/objectDiscovery';
import { useSimulationStore } from '../state/simulationStore';

export function ObjectDiscoveryModal() {
  const isOpen = useSimulationStore((s) => s.isDiscoveryOpen);
  const registry = useSimulationStore((s) => s.registry);
  const totalCatalogCount = useSimulationStore((s) => s.totalCatalogCount);
  const searchQuery = useSimulationStore((s) => s.searchQuery);
  const discoveryCategory = useSimulationStore((s) => s.discoveryCategory);
  const discoverySearchField = useSimulationStore((s) => s.discoverySearchField);
  const catalogLoadProgress = useSimulationStore((s) => s.catalogLoadProgress);
  const ephemerisEngine = useSimulationStore((s) => s.ephemerisEngine);
  const timeSnapshot = useSimulationStore((s) => s.timeSnapshot);

  const setDiscoveryOpen = useSimulationStore((s) => s.setDiscoveryOpen);
  const setSearchQuery = useSimulationStore((s) => s.setSearchQuery);
  const setDiscoveryCategory = useSimulationStore((s) => s.setDiscoveryCategory);
  const setDiscoverySearchField = useSimulationStore((s) => s.setDiscoverySearchField);
  const streamSmallBodies = useSimulationStore((s) => s.streamSmallBodies);
  const streamFullSolarSystem = useSimulationStore((s) => s.streamFullSolarSystem);
  const selectBody = useSimulationStore((s) => s.selectBody);

  const [onlyPha, setOnlyPha] = useState(false);
  const [sortBy, setSortBy] = useState<DiscoverySortBy>('relevance');
  const [renderLimit, setRenderLimit] = useState(120);
  const [previewBodyId, setPreviewBodyId] = useState<string | null>(null);
  const [showAutocomplete, setShowAutocomplete] = useState(false);

  const result = useMemo(() => {
    return searchDiscoveryCatalog(registry.database, {
      text: searchQuery,
      searchField: discoverySearchField,
      category: discoveryCategory,
      onlyPotentiallyHazardous: onlyPha,
      sortBy,
      limit: renderLimit,
    });
  }, [
    registry,
    totalCatalogCount,
    searchQuery,
    discoverySearchField,
    discoveryCategory,
    onlyPha,
    sortBy,
    renderLimit,
  ]);

  const autocomplete = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return getDiscoveryAutocomplete(registry.database, searchQuery, {
      searchField: discoverySearchField,
      category: discoveryCategory,
      limit: 6,
    });
  }, [registry, totalCatalogCount, searchQuery, discoverySearchField, discoveryCategory]);

  const previewBody = useMemo(() => {
    if (previewBodyId) {
      const exact = registry.getById(previewBodyId);
      if (exact) return exact;
    }
    return result.hits[0]?.body ?? registry.getById('earth') ?? null;
  }, [previewBodyId, registry, result.hits]);

  const preview = useMemo(() => {
    if (!previewBody) return null;
    return buildScientificMetadataPreview(
      previewBody,
      registry.database,
      ephemerisEngine,
      timeSnapshot,
    );
  }, [previewBody, registry, ephemerisEngine, timeSnapshot]);

  if (!isOpen) return null;

  const activeFieldMeta =
    SEARCH_FIELD_OPTIONS.find((f) => f.id === discoverySearchField) ??
    SEARCH_FIELD_OPTIONS[0];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Scientific Object Discovery System"
    >
      <div
        className="modal-card"
        style={{
          width: 'min(1040px, calc(100vw - 24px))',
          height: 'min(86vh, 760px)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={16} style={{ color: 'var(--accent-cyan)' }} />
            <h3 className="display-font" style={{ margin: 0, fontSize: '16.5px' }}>
              Scientific Object Discovery System
            </h3>
            <span className="mono" style={{ fontSize: '10.5px', color: 'var(--accent-emerald)' }}>
              {result.totalMatches.toLocaleString('en-US')} /{' '}
              {result.totalCatalogCount.toLocaleString('en-US')} objects ({result.queryTimeMs.toFixed(1)} ms)
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="hud-icon-btn"
              disabled={catalogLoadProgress.loading}
              onClick={() => void streamFullSolarSystem()}
              title="Expand catalog across hundreds of moons, tens of thousands of asteroids, thousands of comets/satellites, and hundreds of spacecraft"
            >
              <Sparkles size={13} />
              <span>
                {catalogLoadProgress.loading
                  ? `Loading ${catalogLoadProgress.percent}%`
                  : '+Full System (24.5k)'}
              </span>
            </button>
            <button
              type="button"
              className="hud-icon-btn"
              disabled={catalogLoadProgress.loading}
              onClick={() => void streamSmallBodies(10_000)}
              title="Stream 10,000 additional small bodies for massive catalog discovery"
            >
              <Database size={13} />
              <span>
                {catalogLoadProgress.loading
                  ? `${catalogLoadProgress.percent}%`
                  : '+10k Small Bodies'}
              </span>
            </button>
            <button
              type="button"
              className="hud-icon-btn"
              style={{ padding: '4px 6px' }}
              onClick={() => setDiscoveryOpen(false)}
              aria-label="Close Object Discovery"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Search Input + Search Field Selector + Sort */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto auto',
            gap: '8px',
            alignItems: 'center',
          }}
        >
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: '11px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setRenderLimit(120);
                setShowAutocomplete(true);
              }}
              onFocus={() => setShowAutocomplete(true)}
              onBlur={() => setTimeout(() => setShowAutocomplete(false), 160)}
              placeholder={activeFieldMeta.placeholder}
              aria-label="Discovery catalog search input"
              style={{
                width: '100%',
                padding: '8px 12px 8px 34px',
                borderRadius: '8px',
                border: '1px solid var(--border-active)',
                background: 'rgba(5, 10, 20, 0.85)',
                color: 'var(--text-primary)',
                fontSize: '12.5px',
                outline: 'none',
              }}
            />

            {showAutocomplete && autocomplete.length > 0 && (
              <div
                className="search-dropdown"
                role="listbox"
                aria-label="Discovery autocomplete suggestions"
                style={{ left: 0, right: 0, width: '100%', maxHeight: '220px' }}
              >
                {autocomplete.map((item) => (
                  <button
                    key={item.body.id}
                    type="button"
                    className="search-result-btn"
                    onMouseEnter={() => setPreviewBodyId(item.body.id)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setPreviewBodyId(item.body.id);
                      setShowAutocomplete(false);
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="body-dot" style={{ backgroundColor: item.body.accentHex }} />
                      <span style={{ fontWeight: 600 }}>{item.primaryLabel}</span>
                      <span className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                        {item.subLabel}
                      </span>
                    </span>
                    <span className="mono" style={{ fontSize: '9.5px', color: 'var(--accent-cyan)' }}>
                      {item.badge} · {item.catalogLabel}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="span-pill-group" role="group" aria-label="Search field target">
            {SEARCH_FIELD_OPTIONS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`span-pill${discoverySearchField === f.id ? ' active' : ''}`}
                onClick={() => setDiscoverySearchField(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort discovery results"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as DiscoverySortBy)}
            style={{
              padding: '7px 10px',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              background: 'rgba(5, 10, 20, 0.85)',
              color: 'var(--text-primary)',
              fontSize: '11.5px',
            }}
          >
            <option value="relevance">Sort: Relevance</option>
            <option value="catalog">Sort: Catalog Order</option>
            <option value="name">Sort: Name (A-Z)</option>
            <option value="semiMajorAxis">Sort: Semi-Major Axis</option>
            <option value="radius">Sort: Radius (Largest)</option>
          </select>
        </div>

        {/* 7 Required Category Filter Pills + PHA toggle */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            flexWrap: 'wrap',
          }}
        >
          <div
            style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}
            role="tablist"
            aria-label="Object category filter"
          >
            {DISCOVERY_CATEGORIES.map((cat) => {
              const active = discoveryCategory === cat.id;
              const count = result.categoryCounts[cat.id] ?? 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`hud-icon-btn${active ? ' active' : ''}`}
                  onClick={() => {
                    setDiscoveryCategory(cat.id);
                    setRenderLimit(120);
                  }}
                >
                  <span>
                    {cat.label} ({count.toLocaleString('en-US')})
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className={`span-pill${onlyPha ? ' active' : ''}`}
            onClick={() => setOnlyPha((v) => !v)}
          >
            PHA Only (MOID ≤ 0.05 AU)
          </button>
        </div>

        {/* Split Results Table + Live Scientific Metadata Preview Pane */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'grid',
            gridTemplateColumns: '1.35fr 1fr',
            gap: '12px',
          }}
        >
          {/* Left: Virtualized/Paged Real-Time Hit List */}
          <div
            style={{
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '5px',
              paddingRight: '4px',
            }}
          >
            {result.hits.length === 0 ? (
              <div className="stat-card" style={{ padding: '18px', textAlign: 'center' }}>
                <div style={{ fontWeight: 600, fontSize: '13px' }}>No matching objects found</div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Try switching the category pill to All Objects or broadening the search field.
                </div>
              </div>
            ) : (
              result.hits.map((hit) => {
                const isPreviewed = preview?.body.id === hit.body.id;
                return (
                  <button
                    key={hit.body.id}
                    type="button"
                    className="stat-card"
                    onMouseEnter={() => setPreviewBodyId(hit.body.id)}
                    onFocus={() => setPreviewBodyId(hit.body.id)}
                    onClick={() => setPreviewBodyId(hit.body.id)}
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'grid',
                      gridTemplateColumns: '1.5fr 1fr auto',
                      alignItems: 'center',
                      gap: '8px',
                      borderColor: isPreviewed ? 'var(--border-active)' : undefined,
                      background: isPreviewed ? 'rgba(56, 189, 248, 0.12)' : undefined,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span className="body-dot" style={{ backgroundColor: hit.body.accentHex }} />
                        <span
                          style={{
                            fontWeight: 600,
                            fontSize: '12.5px',
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {hit.body.name}
                        </span>
                      </div>
                      <div
                        className="mono"
                        style={{
                          fontSize: '10px',
                          color: 'var(--text-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {hit.body.designation}
                        {hit.missionSummary ? ` // ${hit.missionSummary}` : ''}
                      </div>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div className="mono" style={{ fontSize: '10px', color: 'var(--accent-cyan)' }}>
                        {hit.body.classification}
                      </div>
                      <div className="mono" style={{ fontSize: '9.5px', color: 'var(--text-secondary)' }}>
                        {hit.catalogNumbers[0]}
                      </div>
                    </div>

                    <span
                      className="mono"
                      style={{
                        fontSize: '9px',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        background: 'rgba(15, 23, 42, 0.85)',
                        color: 'var(--accent-amber)',
                        textTransform: 'uppercase',
                      }}
                    >
                      {hit.primaryMatchedField}
                    </span>
                  </button>
                );
              })
            )}

            {result.totalMatches > result.hits.length && (
              <button
                type="button"
                className="hud-icon-btn"
                style={{ justifyContent: 'center', marginTop: '4px' }}
                onClick={() => setRenderLimit((n) => n + 150)}
              >
                Load More ({(result.totalMatches - result.hits.length).toLocaleString('en-US')} remaining)
              </button>
            )}
          </div>

          {/* Right: Scientific Metadata Preview Pane */}
          <div
            className="stat-card"
            style={{
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              padding: '12px',
              background: 'rgba(5, 11, 22, 0.82)',
            }}
            aria-label="Scientific metadata preview"
          >
            {preview ? (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div>
                    <div className="mono" style={{ fontSize: '9.5px', color: 'var(--accent-cyan)' }}>
                      SCIENTIFIC METADATA PREVIEW // {preview.body.classification}
                    </div>
                    <h4 className="display-font" style={{ margin: '2px 0', fontSize: '16px' }}>
                      {preview.body.name}
                    </h4>
                    <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                      {preview.body.designation} · Parent: {preview.parentName}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="hud-icon-btn active"
                    onClick={() => {
                      selectBody(preview.body.id, true);
                      setDiscoveryOpen(false);
                    }}
                  >
                    <Crosshair size={12} />
                    <span>Focus &amp; Track</span>
                  </button>
                </div>

                <p style={{ margin: 0, fontSize: '11.5px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  {preview.body.description}
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                  {preview.catalogNumbers.map((num) => (
                    <span
                      key={num}
                      className="mono"
                      style={{
                        fontSize: '9.5px',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        color: 'var(--accent-cyan)',
                      }}
                    >
                      {num}
                    </span>
                  ))}
                  <span
                    className="mono"
                    style={{
                      fontSize: '9.5px',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      border: '1px solid rgba(52, 211, 153, 0.35)',
                      color: 'var(--accent-emerald)',
                    }}
                  >
                    {preview.ephemerisSource}
                  </span>
                </div>

                <div className="stat-grid" style={{ marginTop: 0 }}>
                  {preview.liveTelemetry && (
                    <>
                      <div className="stat-card">
                        <div className="stat-label">Heliocentric Dist.</div>
                        <div className="stat-value">
                          {preview.liveTelemetry.heliocentricDistanceAu.toFixed(4)} AU
                        </div>
                      </div>
                      <div className="stat-card">
                        <div className="stat-label">Orbital Velocity</div>
                        <div className="stat-value">
                          {preview.liveTelemetry.orbitalSpeedKmS.toFixed(2)} km/s
                        </div>
                      </div>
                    </>
                  )}
                  <div className="stat-card">
                    <div className="stat-label">Radius</div>
                    <div className="stat-value">
                      {preview.physicalSummary.radiusKm.toLocaleString('en-US')} km
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Mean Temp</div>
                    <div className="stat-value">{preview.physicalSummary.meanTempK} K</div>
                  </div>
                  {preview.orbitSummary.semiMajorAxisKm !== null && (
                    <>
                      <div className="stat-card">
                        <div className="stat-label">Semi-Major Axis</div>
                        <div className="stat-value">
                          {preview.orbitSummary.semiMajorAxisKm > 0.1 * AU_IN_KM
                            ? `${preview.orbitSummary.semiMajorAxisAu?.toFixed(3)} AU`
                            : formatDistanceKm(preview.orbitSummary.semiMajorAxisKm)}
                        </div>
                      </div>
                      <div className="stat-card">
                        <div className="stat-label">Ecc / Inc</div>
                        <div className="stat-value">
                          {preview.orbitSummary.eccentricity?.toFixed(4)} /{' '}
                          {preview.orbitSummary.inclinationDeg?.toFixed(2)}°
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {preview.missionSummary && (
                  <div className="stat-card">
                    <div className="stat-label">Mission Profile ({preview.missionSummary.phase})</div>
                    <div className="mono" style={{ fontSize: '10.5px', color: 'var(--text-primary)' }}>
                      {preview.missionSummary.agency} // {preview.missionSummary.launchVehicle}
                    </div>
                    <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                      Launched {preview.missionSummary.launchDateIso}
                      {preview.missionSummary.surfaceSite
                        ? ` · Site: ${preview.missionSummary.surfaceSite}`
                        : ''}
                    </div>
                  </div>
                )}

                {preview.smallBodySummary && (
                  <div className="stat-card">
                    <div className="stat-label">Small-Body Characterization</div>
                    <div className="mono" style={{ fontSize: '10.5px', color: 'var(--text-primary)' }}>
                      {preview.smallBodySummary.orbitClass} · H={preview.smallBodySummary.absoluteMagnitudeH.toFixed(1)}
                      {preview.smallBodySummary.spectralType
                        ? ` · Spectral ${preview.smallBodySummary.spectralType}`
                        : ''}
                    </div>
                    {preview.smallBodySummary.earthMoidAu !== undefined && (
                      <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                        Earth MOID: {preview.smallBodySummary.earthMoidAu.toFixed(4)} AU
                        {preview.smallBodySummary.isPotentiallyHazardous ? ' (PHA)' : ''}
                      </div>
                    )}
                  </div>
                )}

                <div className="stat-card">
                  <div className="stat-label">Discovery &amp; Reference</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-primary)' }}>
                    {preview.discoveredBy} ({preview.discoveryYear})
                  </div>
                  {preview.primaryReference && (
                    <div className="mono" style={{ fontSize: '9.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {preview.primaryReference}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
