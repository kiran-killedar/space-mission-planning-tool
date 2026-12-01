import { useMemo, useState } from 'react';
import { CalendarClock, Crosshair, GitBranch, Rocket, Satellite, X } from 'lucide-react';
import { evaluateMissionTimeline } from '../astronomy/spacecraftFramework';
import { computeSpacecraftTelemetry, formatLightTime, formatPowerWatts } from '../astronomy/spacecraftTelemetry';
import { useSimulationStore } from '../state/simulationStore';
import type { SpacecraftCategoryType } from '../types/astronomy';

const MISSION_TYPES: readonly (SpacecraftCategoryType | 'ALL')[] = [
  'ALL',
  'Earth Orbit Satellite',
  'Space Telescope',
  'Space Station',
  'Navigation Constellation',
  'Deep Space Probe',
  'Lander',
  'Rover',
  'Orbiter',
];

const SHORT_TYPE_LABEL: Record<SpacecraftCategoryType | 'ALL', string> = {
  ALL: 'All Craft',
  'Earth Orbit Satellite': 'Earth Sats',
  'Space Telescope': 'Telescopes',
  'Space Station': 'Stations',
  'Navigation Constellation': 'Navigation',
  'Deep Space Probe': 'Deep Space',
  Lander: 'Landers',
  Rover: 'Rovers',
  Orbiter: 'Orbiters',
};

export function MissionControlModal() {
  const isOpen = useSimulationStore((s) => s.isMissionControlOpen);
  const bodies = useSimulationStore((s) => s.bodies);
  const epochMs = useSimulationStore((s) => s.epochMs);
  const timeSnapshot = useSimulationStore((s) => s.timeSnapshot);
  const ephemerisEngine = useSimulationStore((s) => s.ephemerisEngine);
  const missionFilterType = useSimulationStore((s) => s.missionFilterType);
  const showTrajectoryHistory = useSimulationStore((s) => s.showTrajectoryHistory);
  const showTrajectoryFuture = useSimulationStore((s) => s.showTrajectoryFuture);

  const setMissionControlOpen = useSimulationStore((s) => s.setMissionControlOpen);
  const setMissionFilterType = useSimulationStore((s) => s.setMissionFilterType);
  const toggleTrajectoryArc = useSimulationStore((s) => s.toggleTrajectoryArc);
  const spawnFullGpsConstellation = useSimulationStore((s) => s.spawnFullGpsConstellation);
  const jumpToMissionEvent = useSimulationStore((s) => s.jumpToMissionEvent);
  const selectBody = useSimulationStore((s) => s.selectBody);

  const [expandedMissionId, setExpandedMissionId] = useState<string | null>('voyager-1');
  const [constellationDeployed, setConstellationDeployed] = useState(false);

  const allMissions = useMemo(
    () => bodies.filter((b) => Boolean(b.mission)),
    [bodies],
  );

  const countsByType = useMemo(() => {
    const map = new Map<SpacecraftCategoryType | 'ALL', number>();
    map.set('ALL', allMissions.length);
    for (const m of allMissions) {
      const mt = m.mission!.missionType;
      map.set(mt, (map.get(mt) ?? 0) + 1);
    }
    return map;
  }, [allMissions]);

  const visibleMissions = useMemo(() => {
    if (missionFilterType === 'ALL') return allMissions;
    return allMissions.filter((m) => m.mission?.missionType === missionFilterType);
  }, [allMissions, missionFilterType]);

  const ephemerisMap = useMemo(() => {
    if (!isOpen) return null;
    return ephemerisEngine.computeSystemState(bodies, timeSnapshot, {
      origin: 'heliocentric',
      frame: 'ECLIPJ2000',
    });
  }, [isOpen, ephemerisEngine, bodies, timeSnapshot]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Spacecraft & Artificial Satellite Mission Control"
    >
      <div
        className="modal-card"
        style={{
          width: 'min(880px, calc(100vw - 24px))',
          maxHeight: '88vh',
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
            <Rocket size={16} style={{ color: 'var(--accent-cyan)' }} />
            <h3 className="display-font" style={{ margin: 0, fontSize: '16.5px' }}>
              Spacecraft &amp; Artificial Satellite Mission Control
            </h3>
          </div>
          <button
            type="button"
            className="hud-icon-btn"
            style={{ padding: '4px 6px' }}
            onClick={() => setMissionControlOpen(false)}
            aria-label="Close Mission Control"
          >
            <X size={14} />
          </button>
        </div>

        {/* Filter tabs by spacecraft mission class */}
        <div
          style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '10px' }}
          role="tablist"
          aria-label="Mission class filter"
        >
          {MISSION_TYPES.map((type) => {
            const active = missionFilterType === type;
            const count = countsByType.get(type) ?? 0;
            return (
              <button
                key={type}
                type="button"
                role="tab"
                aria-selected={active}
                className={`hud-icon-btn${active ? ' active' : ''}`}
                onClick={() => setMissionFilterType(type)}
              >
                <span>
                  {SHORT_TYPE_LABEL[type]} ({count})
                </span>
              </button>
            );
          })}
        </div>

        {/* Trajectory Controls & Constellation Generator */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
            marginBottom: '10px',
            padding: '8px 10px',
            borderRadius: '8px',
            background: 'rgba(15, 23, 42, 0.55)',
            border: '1px solid rgba(148, 163, 184, 0.14)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <GitBranch size={13} style={{ color: 'var(--accent-cyan)' }} />
            <span className="mono" style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
              TRAJECTORIES:
            </span>
            <button
              type="button"
              className={`span-pill${showTrajectoryHistory ? ' active' : ''}`}
              onClick={() => toggleTrajectoryArc('history')}
            >
              Orbital History Arc
            </button>
            <button
              type="button"
              className={`span-pill${showTrajectoryFuture ? ' active' : ''}`}
              onClick={() => toggleTrajectoryArc('future')}
            >
              Future Projection Arc
            </button>
          </div>

          <button
            type="button"
            className={`hud-icon-btn${constellationDeployed ? '' : ' active'}`}
            onClick={() => {
              spawnFullGpsConstellation();
              setConstellationDeployed(true);
            }}
          >
            <Satellite size={13} />
            <span>
              {constellationDeployed
                ? 'GPS III 24-Sat Walker Active'
                : 'Deploy 24-Sat GPS III Walker'}
            </span>
          </button>
        </div>

        {/* Mission Cards */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            paddingRight: '4px',
          }}
        >
          {visibleMissions.map((body) => {
            const mission = body.mission!;
            const timeline = evaluateMissionTimeline(mission, epochMs);
            const eph = ephemerisMap?.get(body.id);
            const earthEph = ephemerisMap?.get('earth');
            const telemetry =
              eph && earthEph
                ? computeSpacecraftTelemetry(
                    body,
                    eph.heliocentricPositionKm,
                    eph.heliocentricVelocityKmS,
                    earthEph.heliocentricPositionKm,
                    eph.localVelocityKmS,
                    epochMs,
                  )
                : null;
            const isExpanded = expandedMissionId === body.id;
            const statusColor =
              mission.status === 'Active'
                ? 'var(--accent-emerald)'
                : mission.status === 'Planned'
                  ? 'var(--accent-cyan)'
                  : 'var(--accent-amber)';

            return (
              <div
                key={body.id}
                className="stat-card"
                style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                      <span className="body-dot" style={{ backgroundColor: body.accentHex }} />
                      <span style={{ fontWeight: 700, fontSize: '13px' }}>{body.name}</span>
                      <span
                        className="mono"
                        style={{
                          fontSize: '9.5px',
                          padding: '1px 6px',
                          borderRadius: '4px',
                          border: `1px solid ${statusColor}`,
                          color: statusColor,
                        }}
                      >
                        {mission.status.toUpperCase()} // {timeline.phase.toUpperCase()}
                      </span>
                      <span className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                        {mission.missionType}
                      </span>
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                      {body.tagline}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      type="button"
                      className="hud-icon-btn"
                      onClick={() => setExpandedMissionId(isExpanded ? null : body.id)}
                    >
                      <CalendarClock size={12} />
                      <span>Events ({mission.events.length})</span>
                    </button>
                    <button
                      type="button"
                      className="hud-icon-btn active"
                      onClick={() => {
                        selectBody(body.id, true);
                        setMissionControlOpen(false);
                      }}
                    >
                      <Crosshair size={12} />
                      <span>Track Craft</span>
                    </button>
                  </div>
                </div>

                {/* Launch & Operations Strip */}
                <div
                  className="stat-grid"
                  style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px' }}
                >
                  <div>
                    <div className="stat-label">Agency</div>
                    <div className="mono" style={{ fontSize: '10.5px' }}>{mission.agency}</div>
                  </div>
                  <div>
                    <div className="stat-label">Launch Date</div>
                    <div className="mono" style={{ fontSize: '10.5px' }}>
                      {mission.launchDateIso.slice(0, 10)}
                    </div>
                  </div>
                  <div>
                    <div className="stat-label">Launch Vehicle</div>
                    <div className="mono" style={{ fontSize: '10.5px' }}>{mission.launchVehicle}</div>
                  </div>
                  <div>
                    <div className="stat-label">
                      {mission.surfaceAnchor
                        ? 'Surface Site'
                        : mission.constellationPlane
                          ? 'Orbital Plane'
                          : 'Launch Site'}
                    </div>
                    <div className="mono" style={{ fontSize: '10.5px' }}>
                      {mission.surfaceAnchor
                        ? mission.surfaceAnchor.siteName
                        : mission.constellationPlane
                          ? mission.constellationPlane
                          : mission.launchSite}
                    </div>
                  </div>
                </div>

                {telemetry && (
                  <div
                    className="stat-grid"
                    style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px' }}
                  >
                    <div>
                      <div className="stat-label">DSN Round-Trip</div>
                      <div className="mono" style={{ fontSize: '10.5px', color: 'var(--accent-cyan)' }}>
                        {formatLightTime(telemetry.dsnRoundTripSec)}
                      </div>
                    </div>
                    <div>
                      <div className="stat-label">Helio Speed</div>
                      <div className="mono" style={{ fontSize: '10.5px' }}>
                        {telemetry.helioSpeedKmS.toFixed(2)} km/s
                      </div>
                    </div>
                    <div>
                      <div className="stat-label">Solar Power</div>
                      <div className="mono" style={{ fontSize: '10.5px', color: 'var(--accent-amber)' }}>
                        {formatPowerWatts(telemetry.solarPowerWatts)}
                      </div>
                    </div>
                    <div>
                      <div className="stat-label">Subsystems</div>
                      <div className="mono" style={{ fontSize: '10.5px' }}>
                        {mission.subsystems
                          ? `${mission.subsystems.filter((s) => s.status === 'nominal').length}/${mission.subsystems.length} NOMINAL`
                          : 'NOMINAL'}
                      </div>
                    </div>
                  </div>
                )}

                {/* Chronological Mission Events Timeline */}
                {isExpanded && mission.events.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                      marginTop: '2px',
                      paddingTop: '8px',
                      borderTop: '1px solid rgba(148, 163, 184, 0.14)',
                    }}
                  >
                    {mission.events.map((ev) => {
                      const reached = ev.epochMs <= epochMs;
                      return (
                        <div
                          key={ev.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '5px 8px',
                            borderRadius: '6px',
                            background: reached
                              ? 'rgba(16, 185, 129, 0.08)'
                              : 'rgba(15, 23, 42, 0.45)',
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span
                                className="mono"
                                style={{
                                  fontSize: '10px',
                                  color: reached ? 'var(--accent-emerald)' : 'var(--accent-amber)',
                                }}
                              >
                                {ev.epochIso.slice(0, 10)}
                              </span>
                              <span style={{ fontWeight: 600, fontSize: '11.5px' }}>
                                {ev.title}
                              </span>
                            </div>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                              {ev.description}
                            </div>
                          </div>

                          <button
                            type="button"
                            className="span-pill"
                            onClick={() => jumpToMissionEvent(body.id, ev.epochMs)}
                          >
                            Jump to Event
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
