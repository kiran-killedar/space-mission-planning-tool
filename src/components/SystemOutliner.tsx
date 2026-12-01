import { useMemo, useState } from 'react';
import { Database, ListTree, Plus, Search, Sparkles, X } from 'lucide-react';
import { ALL_OBJECT_CLASSIFICATIONS } from '../astronomy/CelestialDatabase';
import { CAMERA_PRESETS } from '../astronomy/cameraPresets';
import { useSimulationStore } from '../state/simulationStore';
import type { CelestialBodyDescriptor, ObjectClassification } from '../types/astronomy';

const SHORT_CLASS_LABELS: Record<ObjectClassification, string> = {
  Star: 'Stars',
  Planet: 'Planets',
  'Dwarf Planet': 'Dwarfs',
  'Natural Satellite': 'Moons',
  'Artificial Satellite': 'Art. Sats',
  Spacecraft: 'Craft',
  'Earth Orbit Satellite': 'Earth Sats',
  'Space Telescope': 'Telescopes',
  'Space Station': 'Stations',
  'Navigation Constellation': 'Nav Sats',
  'Deep Space Probe': 'Probes',
  Lander: 'Landers',
  Rover: 'Rovers',
  Orbiter: 'Orbiters',
  'Main Belt Asteroid': 'MBA',
  'Near-Earth Object': 'NEO',
  'Potentially Hazardous Asteroid': 'PHA',
  'Trojan Asteroid': 'Trojans',
  Centaur: 'Centaurs',
  Asteroid: 'Asteroids',
  'Short-Period Comet': 'SP Comets',
  'Long-Period Comet': 'LP Comets',
  Comet: 'Comets',
  'Kuiper Belt Object': 'KBOs',
  'Trans-Neptunian Object': 'TNOs',
  'Lagrange Point Observatory': 'Lagrange',
};

export function SystemOutliner() {
  const isOpen = useSimulationStore((s) => s.isOutlinerOpen);
  const registry = useSimulationStore((s) => s.registry);
  const bodies = useSimulationStore((s) => s.bodies);
  const totalCatalogCount = useSimulationStore((s) => s.totalCatalogCount);
  const activeClassFilter = useSimulationStore((s) => s.activeClassFilter);
  const catalogLoadProgress = useSimulationStore((s) => s.catalogLoadProgress);
  const selectedBodyId = useSimulationStore((s) => s.selectedBodyId);
  const activePresetId = useSimulationStore((s) => s.activePresetId);

  const selectBody = useSimulationStore((s) => s.selectBody);
  const setHoveredBody = useSimulationStore((s) => s.setHoveredBody);
  const setActiveClassFilter = useSimulationStore((s) => s.setActiveClassFilter);
  const streamSmallBodies = useSimulationStore((s) => s.streamSmallBodies);
  const triggerPreset = useSimulationStore((s) => s.triggerPreset);
  const setOutlinerOpen = useSimulationStore((s) => s.setOutlinerOpen);
  const setCustomPlanetOpen = useSimulationStore((s) => s.setCustomPlanetOpen);

  const [localFilter, setLocalFilter] = useState('');

  const queryResult = useMemo(() => {
    const countsByClass = registry.getClassificationCounts();
    if (activeClassFilter === 'ALL') {
      return {
        items: bodies,
        totalMatches: totalCatalogCount,
        countsByClass,
      };
    }
    const targetClasses: ObjectClassification[] =
      activeClassFilter === 'Comet'
        ? ['Comet', 'Short-Period Comet', 'Long-Period Comet']
        : activeClassFilter === 'Space Telescope'
          ? ['Space Telescope', 'Lagrange Point Observatory']
          : [activeClassFilter];

    return registry.query({
      classifications: targetClasses,
      limit: 80,
      sortBy: 'semiMajorAxis',
    });
  }, [registry, bodies, totalCatalogCount, activeClassFilter]);

  if (!isOpen) return null;

  const trimmedLocal = localFilter.trim().toLowerCase();
  const childrenMap = new Map<string | null, CelestialBodyDescriptor[]>();
  if (activeClassFilter === 'ALL' && !trimmedLocal) {
    for (const body of bodies) {
      const list = childrenMap.get(body.parentId) ?? [];
      list.push(body);
      childrenMap.set(body.parentId, list);
    }
  }

  const renderNode = (body: CelestialBodyDescriptor, depth: number) => {
    const children =
      activeClassFilter === 'ALL' && !trimmedLocal ? (childrenMap.get(body.id) ?? []) : [];
    const isSelected = body.id === selectedBodyId;

    return (
      <div key={body.id}>
        <button
          type="button"
          className={`outliner-item${isSelected ? ' selected' : ''}`}
          style={{ paddingLeft: `${8 + depth * 12}px` }}
          aria-label={`Select ${body.name}`}
          onClick={() => selectBody(body.id, true)}
          onMouseEnter={() => setHoveredBody(body.id)}
          onMouseLeave={() => setHoveredBody(null)}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
            <span
              className="body-dot"
              style={{
                backgroundColor: body.accentHex,
                boxShadow: isSelected ? `0 0 8px ${body.accentHex}` : undefined,
              }}
            />
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {body.name}
            </span>
            {children.length > 0 && depth > 0 && (
              <span className="mono" style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
                ({children.length})
              </span>
            )}
          </span>
          <span
            className="mono"
            style={{ fontSize: '9px', color: 'var(--text-muted)', textTransform: 'uppercase' }}
          >
            {body.classification
              ? SHORT_CLASS_LABELS[body.classification]
              : body.category.slice(0, 4)}
          </span>
        </button>
        {children.map((child) => renderNode(child, depth + 1))}
      </div>
    );
  };

  const roots = childrenMap.get(null) ?? [];
  const filteredFlatItems = trimmedLocal
    ? queryResult.items.filter(
        (b) =>
          b.name.toLowerCase().includes(trimmedLocal) ||
          b.designation.toLowerCase().includes(trimmedLocal),
      )
    : queryResult.items;

  const totalKnownComets =
    (queryResult.countsByClass['Comet'] ?? 0) +
    (queryResult.countsByClass['Short-Period Comet'] ?? 0) +
    (queryResult.countsByClass['Long-Period Comet'] ?? 0);

  return (
    <aside className="side-drawer left-drawer glass-panel hud-panel-reticle" aria-label="System Navigator">
      <div className="drawer-header">
        <span className="drawer-title">
          <ListTree size={12} />
          <span>Catalog ({totalCatalogCount.toLocaleString('en-US')})</span>
        </span>
        <button
          type="button"
          className="hud-icon-btn"
          style={{ padding: '3px 6px' }}
          onClick={() => setOutlinerOpen(false)}
          aria-label="Close System Navigator"
        >
          <X size={13} />
        </button>
      </div>

      {/* Inline Navigator Quick Filter */}
      <div className="outliner-filter-input-wrap">
        <Search
          size={11}
          style={{
            position: 'absolute',
            left: '18px',
            top: '50%',
            transform: 'translateY(-35%)',
            color: 'var(--text-muted)',
            pointerEvents: 'none',
          }}
        />
        <input
          type="search"
          className="outliner-filter-input"
          placeholder="Filter hierarchy or name..."
          value={localFilter}
          onChange={(e) => setLocalFilter(e.target.value)}
          aria-label="Filter navigator objects"
        />
      </div>

      {/* Classification Filter Chips */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '4px',
          padding: '6px 10px 8px',
          borderBottom: '1px solid var(--border-subtle)',
          maxHeight: '108px',
          overflowY: 'auto',
        }}
        role="group"
        aria-label="Object classification filter"
      >
        <button
          type="button"
          className={`span-pill${activeClassFilter === 'ALL' ? ' active' : ''}`}
          onClick={() => setActiveClassFilter('ALL')}
        >
          All ({totalCatalogCount.toLocaleString('en-US')})
        </button>
        {ALL_OBJECT_CLASSIFICATIONS.map((cls) => {
          const count =
            cls === 'Comet' ? totalKnownComets : (queryResult.countsByClass[cls] ?? 0);
          if (count === 0) return null;
          return (
            <button
              key={cls}
              type="button"
              className={`span-pill${activeClassFilter === cls ? ' active' : ''}`}
              onClick={() => setActiveClassFilter(cls)}
              title={`${cls} (${count})`}
            >
              {SHORT_CLASS_LABELS[cls]} ({count})
            </button>
          );
        })}
      </div>

      <div className="drawer-scroll">
        {activeClassFilter === 'ALL' && !trimmedLocal ? (
          <div>{roots.map((root) => renderNode(root, 0))}</div>
        ) : (
          <div>
            {filteredFlatItems.map((item) => renderNode(item, 0))}
            {queryResult.totalMatches > queryResult.items.length && !trimmedLocal && (
              <div
                className="mono"
                style={{
                  fontSize: '10px',
                  color: 'var(--text-muted)',
                  padding: '6px 8px',
                  textAlign: 'center',
                }}
              >
                Showing {queryResult.items.length} of{' '}
                {queryResult.totalMatches.toLocaleString('en-US')} indexed matches
              </div>
            )}
          </div>
        )}

        <div className="section-heading" style={{ marginTop: '16px' }}>
          <span>Camera Views</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {CAMERA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`outliner-item${activePresetId === preset.id ? ' selected' : ''}`}
              onClick={() => triggerPreset(preset.id)}
            >
              <span>{preset.label}</span>
            </button>
          ))}
        </div>

        <div className="section-heading" style={{ marginTop: '16px' }}>
          <span>Dynamic Small-Body Catalogs</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
            <button
              type="button"
              className="hud-icon-btn"
              disabled={catalogLoadProgress.loading}
              onClick={() => void streamSmallBodies(2500)}
              title="Stream 2,500 MBAs, NEOs, PHAs, Trojans, Centaurs & Comets"
            >
              <Database size={12} />
              <span>+2,500 Bodies</span>
            </button>
            <button
              type="button"
              className="hud-icon-btn"
              disabled={catalogLoadProgress.loading}
              onClick={() => void streamSmallBodies(10000)}
              title="Stream 10,000 small bodies in non-blocking chunks"
            >
              <Database size={12} />
              <span>+10,000 Bodies</span>
            </button>
          </div>

          {catalogLoadProgress.loading && (
            <div className="stat-card" style={{ padding: '6px 8px' }}>
              <div className="mono" style={{ fontSize: '9.5px', color: 'var(--accent-cyan)' }}>
                Streaming: {catalogLoadProgress.loaded.toLocaleString('en-US')} /{' '}
                {catalogLoadProgress.total.toLocaleString('en-US')} ({catalogLoadProgress.percent}%)
              </div>
              <div className="telemetry-meter-track">
                <div
                  className="telemetry-meter-fill"
                  style={{ width: `${catalogLoadProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            className="hud-icon-btn active"
            style={{ width: '100%', justifyContent: 'center', padding: '7px 10px' }}
            onClick={() => setCustomPlanetOpen(true)}
          >
            <Plus size={14} />
            <span>Synthesize Future Planet</span>
            <Sparkles size={12} />
          </button>
        </div>
      </div>
    </aside>
  );
}
