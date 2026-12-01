import { formatDistanceKm } from '../astronomy/constants';
import { useSimulationStore } from '../state/simulationStore';

/**
 * Renders projected 2D JPL-style HUD targeting reticles and interactive callout labels
 * synchronized with the 3D WebGL camera projection.
 */
export function LabelOverlay() {
  const projectedLabels = useSimulationStore((s) => s.projectedLabels);
  const selectBody = useSimulationStore((s) => s.selectBody);
  const setHoveredBody = useSimulationStore((s) => s.setHoveredBody);

  return (
    <div className="label-overlay" aria-label="Celestial body labels">
      {projectedLabels.map((lbl) => (
        <button
          key={lbl.id}
          type="button"
          className={`projected-label${lbl.isSelected ? ' selected' : ''}${lbl.isHovered ? ' hovered' : ''}`}
          style={{
            transform: `translate3d(${lbl.screenX}px, ${lbl.screenY}px, 0) translate(-50%, -100%)`,
            opacity: lbl.opacity,
          }}
          onClick={() => selectBody(lbl.id, true)}
          onMouseEnter={() => setHoveredBody(lbl.id)}
          onMouseLeave={() => setHoveredBody(null)}
        >
          <span className="label-chip">
            <span
              className="body-dot"
              style={{
                backgroundColor: lbl.accentHex,
                boxShadow: `0 0 8px ${lbl.accentHex}`,
              }}
            />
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
          <span className="label-stem" />
          {(lbl.isSelected || lbl.isHovered) && <span className="label-reticle-dot" />}
        </button>
      ))}
    </div>
  );
}
