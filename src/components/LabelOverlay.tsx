import { formatDistanceKm } from '../astronomy/constants';
import { useSimulationStore } from '../state/simulationStore';

/**
 * Renders projected 2D JPL-style HUD targeting icons and text labels independently,
 * respecting the Layers Manager visibility rules for both category and overlay layers.
 */
export function LabelOverlay() {
  const projectedLabels = useSimulationStore((s) => s.projectedLabels);
  const layers = useSimulationStore((s) => s.layers);
  const registry = useSimulationStore((s) => s.registry);
  const layerManager = useSimulationStore((s) => s.layerManager);
  const selectBody = useSimulationStore((s) => s.selectBody);
  const setHoveredBody = useSimulationStore((s) => s.setHoveredBody);

  const showLabels = layers.labels;
  const showIcons = layers.icons;
  if (!showLabels && !showIcons) {
    return null;
  }

  const visibleItems = projectedLabels.filter((lbl) => {
    const body = registry.getById(lbl.id);
    if (!body) return false;
    return layerManager.isBodyRendered(body);
  });

  if (visibleItems.length === 0) {
    return null;
  }

  return (
    <div className="label-overlay" aria-label="Celestial body labels">
      {visibleItems.map((lbl) => (
        <button
          key={lbl.id}
          type="button"
          className={`projected-label${lbl.isSelected ? ' selected' : ''}${lbl.isHovered ? ' hovered' : ''}`}
          style={{
            transform: `translate3d(${lbl.screenX}px, ${lbl.screenY}px, 0) translate(-50%, -100%)`,
            opacity: lbl.opacity,
          }}
          aria-label={lbl.name}
          onClick={() => selectBody(lbl.id, true)}
          onMouseEnter={() => setHoveredBody(lbl.id)}
          onMouseLeave={() => setHoveredBody(null)}
        >
          {showLabels ? (
            <span className="label-chip">
              {showIcons && (
                <span
                  className="body-dot"
                  style={{
                    backgroundColor: lbl.accentHex,
                    boxShadow: `0 0 8px ${lbl.accentHex}`,
                  }}
                />
              )}
              <span>{lbl.name}</span>
              {(lbl.isSelected || lbl.isHovered) && lbl.distanceKm > 0 && (
                <span
                  className="mono"
                  style={{ fontSize: '9.5px', color: 'var(--accent-cyan)', marginLeft: '2px' }}
                >
                  {formatDistanceKm(lbl.distanceKm)}
                </span>
              )}
            </span>
          ) : (
            <span
              className="body-dot"
              style={{
                width: lbl.isSelected || lbl.isHovered ? '9px' : '7px',
                height: lbl.isSelected || lbl.isHovered ? '9px' : '7px',
                backgroundColor: lbl.accentHex,
                boxShadow: `0 0 10px ${lbl.accentHex}`,
              }}
            />
          )}
          {showIcons && <span className="label-stem" />}
          {showIcons && (lbl.isSelected || lbl.isHovered) && (
            <span className="label-reticle-dot" />
          )}
        </button>
      ))}
    </div>
  );
}
