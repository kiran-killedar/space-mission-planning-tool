import { useMemo, useState, type FormEvent } from 'react';
import { Crosshair, Moon, Plus, X } from 'lucide-react';
import { formatDistanceKm } from '../astronomy/constants';
import {
  analyzeSatelliteDynamics,
  computeHillSphereKm,
  computeKeplerianPeriodDays,
} from '../astronomy/satelliteSystem';
import { useSimulationStore } from '../state/simulationStore';

const SATELLITE_HOST_ORDER = [
  'earth',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
];

type MoonSenseFilter = 'all' | 'prograde' | 'retrograde' | 'inner';

export function MoonExplorerModal() {
  const isOpen = useSimulationStore((s) => s.isMoonExplorerOpen);
  const hostId = useSimulationStore((s) => s.moonExplorerHostId);
  const registry = useSimulationStore((s) => s.registry);
  const bodies = useSimulationStore((s) => s.bodies);
  const selectBody = useSimulationStore((s) => s.selectBody);
  const setMoonExplorerOpen = useSimulationStore((s) => s.setMoonExplorerOpen);
  const registerFutureMoon = useSimulationStore((s) => s.registerFutureMoon);

  const [senseFilter, setSenseFilter] = useState<MoonSenseFilter>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newMoonName, setNewMoonName] = useState('S/2026 U 1');
  const [newAxisKm, setNewAxisKm] = useState('240000');
  const [newRadiusKm, setNewRadiusKm] = useState('28');
  const [newEcc, setNewEcc] = useState('0.015');
  const [newInc, setNewInc] = useState('1.8');

  const hostCandidates = useMemo(() => {
    const ordered = SATELLITE_HOST_ORDER.map((id) => registry.getById(id)).filter(
      (b): b is NonNullable<typeof b> => Boolean(b),
    );
    const customHosts = bodies.filter(
      (b) =>
        !SATELLITE_HOST_ORDER.includes(b.id) &&
        (b.category === 'terrestrial' ||
          b.category === 'gas_giant' ||
          b.category === 'ice_giant' ||
          b.category === 'dwarf_planet'),
    );
    return [...ordered, ...customHosts];
  }, [registry, bodies]);

  const activeHost = registry.getById(hostId) ?? hostCandidates[0];

  const hostMoons = useMemo(() => {
    if (!activeHost) return [];
    return registry
      .getChildren(activeHost.id)
      .filter((b) => b.category === 'moon')
      .map((moon) => ({
        moon,
        dynamics: analyzeSatelliteDynamics(moon, activeHost),
      }))
      .sort(
        (a, b) =>
          (a.moon.orbit?.semiMajorAxisKm ?? 0) - (b.moon.orbit?.semiMajorAxisKm ?? 0),
      );
  }, [registry, activeHost, bodies]);

  const filteredMoons = useMemo(() => {
    return hostMoons.filter(({ moon, dynamics }) => {
      if (senseFilter === 'prograde') return !dynamics.isRetrograde;
      if (senseFilter === 'retrograde') return dynamics.isRetrograde;
      if (senseFilter === 'inner') return dynamics.hostRadiusMultiple < 15;
      if (senseFilter === 'all') return true;
      return Boolean(moon);
    });
  }, [hostMoons, senseFilter]);

  if (!isOpen || !activeHost) return null;

  const hillKm = computeHillSphereKm(activeHost);
  const previewPeriodDays = computeKeplerianPeriodDays(
    Number(newAxisKm) || activeHost.physical.radiusKm * 5,
    activeHost.physical.massKg,
  );

  const handleAddMoon = (e: FormEvent) => {
    e.preventDefault();
    registerFutureMoon({
      name: newMoonName,
      parentId: activeHost.id,
      semiMajorAxisKm: Number(newAxisKm) || activeHost.physical.radiusKm * 5,
      radiusKm: Number(newRadiusKm) || 20,
      eccentricity: Number(newEcc) || 0.01,
      inclinationDeg: Number(newInc) || 1.0,
    });
    setShowAddForm(false);
    setMoonExplorerOpen(false);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Planetary Satellite System Explorer"
    >
      <div
        className="modal-card"
        style={{
          width: 'min(780px, calc(100vw - 24px))',
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Moon size={16} style={{ color: 'var(--accent-cyan)' }} />
            <h3 className="display-font" style={{ margin: 0, fontSize: '16.5px' }}>
              Planetary Satellite System Explorer
            </h3>
          </div>
          <button
            type="button"
            className="hud-icon-btn"
            style={{ padding: '4px 6px' }}
            onClick={() => setMoonExplorerOpen(false)}
            aria-label="Close Moon Explorer"
          >
            <X size={14} />
          </button>
        </div>

        {/* Host Planet Tabs */}
        <div
          style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '10px' }}
          role="tablist"
          aria-label="Host planet systems"
        >
          {hostCandidates.map((host) => {
            const mCount = registry
              .getChildren(host.id)
              .filter((c) => c.category === 'moon').length;
            const active = host.id === activeHost.id;
            return (
              <button
                key={host.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`hud-icon-btn${active ? ' active' : ''}`}
                onClick={() => setMoonExplorerOpen(true, host.id)}
              >
                <span className="body-dot" style={{ backgroundColor: host.accentHex }} />
                <span>
                  {host.name} ({mCount})
                </span>
              </button>
            );
          })}
        </div>

        {/* Host Dynamics Summary */}
        <div
          className="stat-grid"
          style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', marginBottom: '10px' }}
        >
          <div className="stat-card">
            <div className="stat-label">Host Radius (Rₚ)</div>
            <div className="stat-value">
              {activeHost.physical.radiusKm.toLocaleString('en-US')} km
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Hill Sphere (rₕ)</div>
            <div className="stat-value">{formatDistanceKm(hillKm)}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Axial Obliquity</div>
            <div className="stat-value">{activeHost.physical.axialTiltDeg.toFixed(2)}°</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Cataloged Moons</div>
            <div className="stat-value">{hostMoons.length}</div>
          </div>
        </div>

        {/* Filter Bar + Add Future Moon Toggle */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '10px',
            flexWrap: 'wrap',
          }}
        >
          <div className="span-pill-group" role="group" aria-label="Satellite orbit filter">
            {(
              [
                ['all', `All (${hostMoons.length})`],
                ['prograde', 'Prograde'],
                ['retrograde', 'Retrograde'],
                ['inner', 'Inner (<15 Rₚ)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`span-pill${senseFilter === key ? ' active' : ''}`}
                onClick={() => setSenseFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="hud-icon-btn active"
            onClick={() => setShowAddForm((v) => !v)}
          >
            <Plus size={13} />
            <span>Register Future Moon</span>
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddMoon}
            className="stat-card"
            style={{ marginBottom: '10px', padding: '12px' }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '2fr 1.2fr 1fr 1fr 1fr',
                gap: '8px',
                alignItems: 'end',
              }}
            >
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="moon-name">Moon Name / Desig.</label>
                <input
                  id="moon-name"
                  value={newMoonName}
                  onChange={(e) => setNewMoonName(e.target.value)}
                  required
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="moon-a">Axis (km)</label>
                <input
                  id="moon-a"
                  type="number"
                  step="any"
                  min={Math.round(activeHost.physical.radiusKm * 1.3)}
                  value={newAxisKm}
                  onChange={(e) => setNewAxisKm(e.target.value)}
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="moon-r">Radius (km)</label>
                <input
                  id="moon-r"
                  type="number"
                  step="any"
                  min="0.5"
                  value={newRadiusKm}
                  onChange={(e) => setNewRadiusKm(e.target.value)}
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="moon-e">Ecc.</label>
                <input
                  id="moon-e"
                  type="number"
                  step="any"
                  min="0"
                  max="0.9"
                  value={newEcc}
                  onChange={(e) => setNewEcc(e.target.value)}
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="moon-i">Inc (°)</label>
                <input
                  id="moon-i"
                  type="number"
                  step="any"
                  min="0"
                  max="180"
                  value={newInc}
                  onChange={(e) => setNewInc(e.target.value)}
                />
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: '10px',
              }}
            >
              <span className="mono" style={{ fontSize: '10.5px', color: 'var(--accent-cyan)' }}>
                Kepler 3rd Law Period: {previewPeriodDays.toFixed(3)} days
              </span>
              <button type="submit" className="hud-icon-btn active">
                Inject &amp; Fly To Moon
              </button>
            </div>
          </form>
        )}

        {/* Moon List */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            paddingRight: '4px',
          }}
        >
          {filteredMoons.slice(0, 120).map(({ moon, dynamics }) => (
            <div
              key={moon.id}
              className="stat-card"
              style={{
                display: 'grid',
                gridTemplateColumns: '1.6fr 1fr 1fr 1fr 0.9fr auto',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span className="body-dot" style={{ backgroundColor: moon.accentHex }} />
                  <span style={{ fontWeight: 600, fontSize: '12.5px' }}>{moon.name}</span>
                  {dynamics.isRetrograde && (
                    <span
                      className="mono"
                      style={{
                        fontSize: '9px',
                        padding: '1px 5px',
                        borderRadius: '4px',
                        background: 'rgba(245, 158, 11, 0.16)',
                        color: 'var(--accent-amber)',
                      }}
                    >
                      RETRO
                    </span>
                  )}
                </div>
                <div className="mono" style={{ fontSize: '9.5px', color: 'var(--text-muted)' }}>
                  {moon.designation}
                </div>
              </div>

              <div>
                <div className="stat-label">Semi-Major Axis</div>
                <div className="mono" style={{ fontSize: '11px' }}>
                  {formatDistanceKm(moon.orbit?.semiMajorAxisKm ?? 0)} ({dynamics.hostRadiusMultiple.toFixed(1)} Rₚ)
                </div>
              </div>

              <div>
                <div className="stat-label">Period</div>
                <div className="mono" style={{ fontSize: '11px' }}>
                  {(moon.orbit?.orbitalPeriodDays ?? 0) >= 1
                    ? `${moon.orbit?.orbitalPeriodDays.toFixed(2)} d`
                    : `${((moon.orbit?.orbitalPeriodDays ?? 0) * 24).toFixed(2)} h`}
                </div>
              </div>

              <div>
                <div className="stat-label">Inc / Ecc</div>
                <div className="mono" style={{ fontSize: '11px' }}>
                  {moon.orbit?.inclinationDeg.toFixed(2)}° / {moon.orbit?.eccentricity.toFixed(3)}
                </div>
              </div>

              <div>
                <div className="stat-label">Radius</div>
                <div className="mono" style={{ fontSize: '11px' }}>
                  {moon.physical.radiusKm.toFixed(1)} km
                </div>
              </div>

              <button
                type="button"
                className="hud-icon-btn active"
                onClick={() => {
                  selectBody(moon.id, true);
                  setMoonExplorerOpen(false);
                }}
              >
                <Crosshair size={12} />
                <span>Focus</span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
