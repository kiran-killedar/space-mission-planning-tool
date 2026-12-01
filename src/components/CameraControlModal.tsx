import { useMemo, useState, type FormEvent } from 'react';
import {
  Bookmark,
  Camera,
  Compass,
  Crosshair,
  Eye,
  Navigation,
  Orbit,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useSimulationStore } from '../state/simulationStore';
import type { CameraMode } from '../types/astronomy';

const CAMERA_MODES: readonly {
  id: CameraMode;
  label: string;
  desc: string;
}[] = [
  {
    id: 'orbit',
    label: 'Orbit Body',
    desc: 'Damped spherical orbit locked smoothly to moving celestial body center.',
  },
  {
    id: 'follow',
    label: 'Follow Body',
    desc: 'Prograde trajectory-aligned chase view tracking velocity corridor.',
  },
  {
    id: 'surface',
    label: 'Surface Observer',
    desc: 'Planetarium zenith horizon locked onto rotating planet or moon coordinates.',
  },
  {
    id: 'free',
    label: 'Free Camera',
    desc: '6-DOF damped spaceflight (WASD/Arrows + Q/E vertical + Shift boost).',
  },
];

const QUICK_SURFACE_SITES = [
  { label: 'Earth: Mauna Kea', bodyId: 'earth', siteName: 'Mauna Kea Observatory', latDeg: 19.82, lonDeg: -155.47 },
  { label: 'Moon: Apollo 11', bodyId: 'moon', siteName: 'Tranquility Base', latDeg: 0.67, lonDeg: 23.47 },
  { label: 'Mars: Jezero', bodyId: 'mars', siteName: 'Jezero Crater', latDeg: 18.38, lonDeg: 77.58 },
  { label: 'Mars: Olympus Mons', bodyId: 'mars', siteName: 'Olympus Mons Summit', latDeg: 18.65, lonDeg: -133.8 },
  { label: 'Titan: Huygens', bodyId: 'titan', siteName: 'Huygens Landing Site', latDeg: -10.2, lonDeg: 192.4 },
] as const;

export function CameraControlModal() {
  const isOpen = useSimulationStore((s) => s.isCameraSuiteOpen);
  const cameraMode = useSimulationStore((s) => s.cameraMode);
  const focusTrackingEnabled = useSimulationStore((s) => s.focusTrackingEnabled);
  const selectedBodyId = useSimulationStore((s) => s.selectedBodyId);
  const surfaceObserver = useSimulationStore((s) => s.surfaceObserver);
  const cameraBookmarks = useSimulationStore((s) => s.cameraBookmarks);
  const bodies = useSimulationStore((s) => s.bodies);

  const setCameraSuiteOpen = useSimulationStore((s) => s.setCameraSuiteOpen);
  const setCameraMode = useSimulationStore((s) => s.setCameraMode);
  const setFocusTracking = useSimulationStore((s) => s.setFocusTracking);
  const setSurfaceObserver = useSimulationStore((s) => s.setSurfaceObserver);
  const deploySurfaceObserver = useSimulationStore((s) => s.deploySurfaceObserver);
  const saveCameraBookmark = useSimulationStore((s) => s.saveCameraBookmark);
  const jumpToCameraBookmark = useSimulationStore((s) => s.jumpToCameraBookmark);
  const removeCameraBookmark = useSimulationStore((s) => s.removeCameraBookmark);

  const [bookmarkName, setBookmarkName] = useState('');

  const landableBodies = useMemo(
    () =>
      bodies.filter(
        (b) =>
          b.id !== 'sun' &&
          b.renderKind !== 'spacecraft' &&
          b.physical.radiusKm > 5,
      ),
    [bodies],
  );

  if (!isOpen) return null;

  const handleSaveBookmark = (e: FormEvent) => {
    e.preventDefault();
    saveCameraBookmark(bookmarkName);
    setBookmarkName('');
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Astronomical Camera & Bookmark Suite"
    >
      <div
        className="modal-card"
        style={{
          width: 'min(860px, calc(100vw - 24px))',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Camera size={16} style={{ color: 'var(--accent-cyan)' }} />
            <h3 className="display-font" style={{ margin: 0, fontSize: '16.5px' }}>
              Astronomical Camera &amp; Bookmark Control
            </h3>
          </div>
          <button
            type="button"
            className="hud-icon-btn"
            style={{ padding: '4px 6px' }}
            onClick={() => setCameraSuiteOpen(false)}
            aria-label="Close Camera Suite"
          >
            <X size={14} />
          </button>
        </div>

        {/* Camera Modes Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: '8px',
          }}
          role="radiogroup"
          aria-label="Camera navigation mode"
        >
          {CAMERA_MODES.map((m) => {
            const active = cameraMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={active}
                className="stat-card"
                onClick={() => setCameraMode(m.id)}
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: active ? 'var(--border-active)' : undefined,
                  background: active ? 'rgba(56, 189, 248, 0.14)' : undefined,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontWeight: 700,
                    fontSize: '12.5px',
                    color: active ? 'var(--accent-cyan)' : 'var(--text-primary)',
                  }}
                >
                  {m.id === 'orbit' && <Orbit size={13} />}
                  {m.id === 'follow' && <Navigation size={13} />}
                  {m.id === 'surface' && <Compass size={13} />}
                  {m.id === 'free' && <Eye size={13} />}
                  <span>{m.label}</span>
                </div>
                <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '4px', lineHeight: 1.35 }}>
                  {m.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* Focus Tracking Lock Strip */}
        <div
          className="stat-card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600 }}>
              <Crosshair size={13} style={{ color: 'var(--accent-cyan)' }} />
              <span>Focus Tracking Lock (Active Target: {selectedBodyId.toUpperCase()})</span>
            </div>
            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
              Keeps orbital target centered smoothly across high-speed time-lapse or free-flight flybys.
            </div>
          </div>
          <button
            type="button"
            className={`hud-icon-btn${focusTrackingEnabled ? ' active' : ''}`}
            onClick={() => setFocusTracking(!focusTrackingEnabled)}
          >
            <span>{focusTrackingEnabled ? 'Focus Lock ON' : 'Focus Lock OFF'}</span>
          </button>
        </div>

        {/* Surface Observer Configuration */}
        <div className="stat-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600 }}>
              <Compass size={13} style={{ color: 'var(--accent-amber)' }} />
              <span>Surface Observer Coordinates</span>
            </div>
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              {QUICK_SURFACE_SITES.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className="span-pill"
                  onClick={() => deploySurfaceObserver(s.bodyId, s.latDeg, s.lonDeg, s.siteName)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.3fr 1fr 1fr 1fr 1fr',
              gap: '8px',
              alignItems: 'end',
            }}
          >
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="surf-body">Host World</label>
              <select
                id="surf-body"
                value={surfaceObserver.bodyId}
                onChange={(e) => setSurfaceObserver({ bodyId: e.target.value })}
              >
                {landableBodies.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="surf-lat">Latitude (°)</label>
              <input
                id="surf-lat"
                type="number"
                step="any"
                min="-90"
                max="90"
                value={surfaceObserver.latDeg}
                onChange={(e) => setSurfaceObserver({ latDeg: Number(e.target.value) })}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="surf-lon">Longitude (°)</label>
              <input
                id="surf-lon"
                type="number"
                step="any"
                min="-180"
                max="360"
                value={surfaceObserver.lonDeg}
                onChange={(e) => setSurfaceObserver({ lonDeg: Number(e.target.value) })}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="surf-az">Azimuth (°)</label>
              <input
                id="surf-az"
                type="number"
                step="any"
                min="0"
                max="360"
                value={surfaceObserver.azimuthDeg}
                onChange={(e) => setSurfaceObserver({ azimuthDeg: Number(e.target.value) })}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="surf-el">Elevation (°)</label>
              <input
                id="surf-el"
                type="number"
                step="any"
                min="-5"
                max="88"
                value={surfaceObserver.elevationDeg}
                onChange={(e) => setSurfaceObserver({ elevationDeg: Number(e.target.value) })}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="hud-icon-btn active"
              onClick={() =>
                deploySurfaceObserver(
                  surfaceObserver.bodyId,
                  surfaceObserver.latDeg,
                  surfaceObserver.lonDeg,
                  surfaceObserver.siteName,
                )
              }
            >
              <Compass size={12} />
              <span>Engage Surface Observer Horizon</span>
            </button>
          </div>
        </div>

        {/* Camera Bookmarks */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minHeight: 0 }}>
          <form
            onSubmit={handleSaveBookmark}
            style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <Bookmark size={14} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
            <input
              type="text"
              value={bookmarkName}
              onChange={(e) => setBookmarkName(e.target.value)}
              placeholder="Save current vantage as bookmark..."
              aria-label="New camera bookmark name"
              style={{
                flex: 1,
                padding: '7px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-subtle)',
                background: 'rgba(5, 10, 20, 0.85)',
                color: 'var(--text-primary)',
                fontSize: '12px',
              }}
            />
            <button type="submit" className="hud-icon-btn active">
              <Plus size={13} />
              <span>Save Bookmark</span>
            </button>
          </form>

          <div
            style={{
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              paddingRight: '4px',
            }}
          >
            {cameraBookmarks.map((bm) => (
              <div
                key={bm.id}
                className="stat-card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <span style={{ fontWeight: 600, fontSize: '12.5px' }}>{bm.label}</span>
                    <span
                      className="mono"
                      style={{
                        fontSize: '9.5px',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--accent-cyan)',
                        textTransform: 'uppercase',
                      }}
                    >
                      {bm.cameraMode}
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    Target: {bm.targetBodyId.toUpperCase()} · Scale: {bm.scaleMode}
                    {bm.surfaceObserver ? ` · Site: ${bm.surfaceObserver.siteName}` : ''}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    type="button"
                    className="hud-icon-btn active"
                    onClick={() => jumpToCameraBookmark(bm.id)}
                  >
                    <Crosshair size={12} />
                    <span>Fly To</span>
                  </button>
                  <button
                    type="button"
                    className="hud-icon-btn"
                    style={{ padding: '5px 7px' }}
                    aria-label={`Delete bookmark ${bm.label}`}
                    onClick={() => removeCameraBookmark(bm.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
