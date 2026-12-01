import { Compass, Crosshair, Grid, MapPin, Moon, Trash2, X } from 'lucide-react';
import { AU_IN_KM, formatDistanceKm } from '../astronomy/constants';
import {
  formatDeclinationDms,
  formatRightAscensionHms,
} from '../astronomy/frames';
import { analyzeSatelliteDynamics } from '../astronomy/satelliteSystem';
import { computePlanetaryIlluminationState } from '../astronomy/planetaryRotation';
import {
  computeBodyMetadata,
  computeInstantaneousInclinationDeg,
} from '../astronomy/solarSystemGenerator';
import { evaluateMissionTimeline } from '../astronomy/spacecraftFramework';
import {
  computeSpacecraftTelemetry,
  formatLightTime,
  formatPowerWatts,
} from '../astronomy/spacecraftTelemetry';
import { useSimulationStore } from '../state/simulationStore';

export function InspectorPanel() {
  const isOpen = useSimulationStore((s) => s.isInspectorOpen);
  const registry = useSimulationStore((s) => s.registry);
  const bodies = useSimulationStore((s) => s.bodies);
  const selectedBodyId = useSimulationStore((s) => s.selectedBodyId);
  const customBodyIds = useSimulationStore((s) => s.customBodyIds);
  const epochMs = useSimulationStore((s) => s.epochMs);
  const timeSnapshot = useSimulationStore((s) => s.timeSnapshot);
  const ephemerisEngine = useSimulationStore((s) => s.ephemerisEngine);
  const coordinateOrigin = useSimulationStore((s) => s.coordinateOrigin);
  const referenceFrame = useSimulationStore((s) => s.referenceFrame);
  const layers = useSimulationStore((s) => s.layers);

  const selectBody = useSimulationStore((s) => s.selectBody);
  const focusBody = useSimulationStore((s) => s.focusBody);
  const setCoordinateOrigin = useSimulationStore((s) => s.setCoordinateOrigin);
  const setReferenceFrame = useSimulationStore((s) => s.setReferenceFrame);
  const toggleLayer = useSimulationStore((s) => s.toggleLayer);
  const removeCustomBody = useSimulationStore((s) => s.removeCustomBody);
  const setInspectorOpen = useSimulationStore((s) => s.setInspectorOpen);
  const setMoonExplorerOpen = useSimulationStore((s) => s.setMoonExplorerOpen);
  const jumpToMissionEvent = useSimulationStore((s) => s.jumpToMissionEvent);
  const deploySurfaceObserver = useSimulationStore((s) => s.deploySurfaceObserver);

  if (!isOpen) return null;

  const body = registry.getById(selectedBodyId) ?? bodies[0];
  if (!body) return null;

  const computeSet = bodies.some((b) => b.id === body.id) ? bodies : [...bodies, body];
  const ephemeris = ephemerisEngine.computeSystemState(computeSet, timeSnapshot, {
    origin: coordinateOrigin,
    frame: referenceFrame,
  });
  const eph = ephemeris.get(body.id);
  const children = registry.getChildren(body.id);
  const moonChildrenCount = children.filter((c) => c.category === 'moon').length;
  const parentBody = body.parentId ? registry.getById(body.parentId) : undefined;
  const satelliteDynamics =
    body.category === 'moon' && parentBody
      ? analyzeSatelliteDynamics(body, parentBody)
      : null;
  const isCustom = customBodyIds.includes(body.id);
  const metadata = computeBodyMetadata(body);
  const missionTimeline = body.mission
    ? evaluateMissionTimeline(body.mission, epochMs)
    : null;
  const illumination =
    eph && body.id !== 'sun'
      ? computePlanetaryIlluminationState(
          body,
          eph.heliocentricPositionKm,
          ephemeris.get('sun')?.heliocentricPositionKm ?? [0, 0, 0],
          timeSnapshot.daysSinceJ2000Tdb,
          ephemeris.get('earth')?.heliocentricPositionKm,
        )
      : null;
  const liveInclinationDeg =
    eph && body.orbit
      ? computeInstantaneousInclinationDeg(eph.localPositionKm, eph.localVelocityKmS)
      : null;

  // Spacecraft telemetry computation
  const earthEph = ephemeris.get('earth');
  const spacecraftTelemetry =
    body.mission && eph && earthEph
      ? computeSpacecraftTelemetry(
          body,
          eph.heliocentricPositionKm,
          eph.heliocentricVelocityKmS,
          earthEph.heliocentricPositionKm,
          eph.localVelocityKmS,
          epochMs,
        )
      : null;

  const tempC = Math.round(body.physical.meanTempK - 273.15);

  return (
    <aside className="side-drawer right-drawer glass-panel hud-panel-reticle" aria-label="Telemetry Inspector">
      <div className="drawer-header">
        <span className="drawer-title">
          <Crosshair size={12} />
          <span>Telemetry &amp; Ephemeris</span>
        </span>
        <button
          type="button"
          className="hud-icon-btn"
          style={{ padding: '3px 6px' }}
          onClick={() => setInspectorOpen(false)}
          aria-label="Close Telemetry Inspector"
        >
          <X size={13} />
        </button>
      </div>

      <div className="drawer-scroll">
        <div className="inspector-hero-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <span
              className="body-dot"
              style={{
                width: '10px',
                height: '10px',
                backgroundColor: body.accentHex,
                boxShadow: `0 0 10px ${body.accentHex}`,
              }}
            />
            <span
              className="mono"
              style={{ fontSize: '10px', color: 'var(--accent-cyan)', letterSpacing: '0.1em' }}
            >
              {body.designation}
            </span>
          </div>

          <h2
            className="display-font"
            style={{ margin: '0 0 5px', fontSize: '21px', fontWeight: 700, lineHeight: 1.15 }}
          >
            {body.name}
          </h2>
          <div
            className="mono"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              flexWrap: 'wrap',
              fontSize: '10px',
              color: 'var(--text-secondary)',
              marginBottom: '8px',
            }}
          >
            <span className="telemetry-badge">
              {body.classification ?? body.category}
            </span>
            {parentBody && <span>ORBITS: {parentBody.name.toUpperCase()}</span>}
          </div>
          <p style={{ margin: '0 0 8px', fontSize: '12px', color: 'var(--accent-amber)', lineHeight: 1.35 }}>
            {body.tagline}
          </p>
          <p style={{ margin: '0 0 10px', fontSize: '11.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {body.description}
          </p>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="hud-icon-btn active"
            style={{ flex: 1 }}
            onClick={() => focusBody(body.id)}
          >
            <Crosshair size={13} />
            <span>Fly To &amp; Track</span>
          </button>

          {body.id !== 'sun' && body.renderKind !== 'spacecraft' && (
            <button
              type="button"
              className="hud-icon-btn"
              onClick={() => deploySurfaceObserver(body.id)}
              title="Land Surface Observer on this world"
            >
              <Compass size={13} />
              <span>Surface View</span>
            </button>
          )}

          {moonChildrenCount > 0 && (
            <button
              type="button"
              className="hud-icon-btn"
              onClick={() => setMoonExplorerOpen(true, body.id)}
              title="Open Planetary Satellite System Explorer"
            >
              <Moon size={13} />
              <span>Moons ({moonChildrenCount})</span>
            </button>
          )}

          {body.id === 'moon' && (
            <button
              type="button"
              className={`hud-icon-btn${layers.lunarHexGrid ? ' active' : ''}`}
              onClick={() => toggleLayer('lunarHexGrid')}
              title="Toggle Selenographic Hex Survey Grid"
            >
              <Grid size={13} />
              <span>Hex Grid</span>
            </button>
          )}

          {isCustom && (
            <button
              type="button"
              className="hud-icon-btn"
              style={{ color: '#f87171', borderColor: 'rgba(248, 113, 113, 0.35)' }}
              onClick={() => removeCustomBody(body.id)}
              title="Remove custom world"
            >
              <Trash2 size={13} />
            </button>
          )}
          </div>
        </div>

        <div className="section-heading">SPICE Ephemeris &amp; State Vectors</div>
        <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
          <div className="scale-toggle" style={{ flex: 1 }} role="group" aria-label="Coordinate origin">
            <button
              type="button"
              style={{ flex: 1 }}
              className={coordinateOrigin === 'heliocentric' ? 'active' : ''}
              onClick={() => setCoordinateOrigin('heliocentric')}
            >
              Heliocentric
            </button>
            <button
              type="button"
              style={{ flex: 1 }}
              className={coordinateOrigin === 'barycentric' ? 'active' : ''}
              onClick={() => setCoordinateOrigin('barycentric')}
            >
              SSB Barycenter
            </button>
          </div>
          <div className="scale-toggle" role="group" aria-label="Reference frame">
            <button
              type="button"
              className={referenceFrame === 'ECLIPJ2000' ? 'active' : ''}
              onClick={() => setReferenceFrame('ECLIPJ2000')}
            >
              ECLIPJ2000
            </button>
            <button
              type="button"
              className={referenceFrame === 'J2000' ? 'active' : ''}
              onClick={() => setReferenceFrame('J2000')}
            >
              J2000
            </button>
          </div>
        </div>

        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-label">Ephemeris Source</div>
            <div className="stat-value" style={{ fontSize: '10.5px', color: 'var(--accent-cyan)' }}>
              {eph?.ephemerisSource ?? 'N/A'}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">NAIF SPICE ID</div>
            <div className="stat-value">{body.naifId ?? 'CUSTOM'}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">
              {coordinateOrigin === 'barycentric' ? 'SSB Range' : 'Solar Range'}
            </div>
            <div className="stat-value">
              {eph
                ? `${(
                  (coordinateOrigin === 'barycentric'
                    ? eph.barycentricDistanceKm
                    : eph.heliocentricDistanceKm) / AU_IN_KM
                ).toFixed(5)} AU`
                : '0.00000 AU'}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Orbital Speed</div>
            <div className="stat-value">
              {eph ? `${eph.orbitalSpeedKmS.toFixed(3)} km/s` : '0.000 km/s'}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">
              {referenceFrame === 'J2000' ? 'RA (ICRF J2000)' : 'Ecliptic Lon (λ)'}
            </div>
            <div className="stat-value" style={{ fontSize: '11px' }}>
              {eph
                ? referenceFrame === 'J2000'
                  ? formatRightAscensionHms(eph.equatorialCoords.longitudeDeg)
                  : `${eph.eclipticCoords.longitudeDeg.toFixed(3)}°`
                : '0.000°'}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">
              {referenceFrame === 'J2000' ? 'Dec (ICRF J2000)' : 'Ecliptic Lat (β)'}
            </div>
            <div className="stat-value" style={{ fontSize: '11px' }}>
              {eph
                ? referenceFrame === 'J2000'
                  ? formatDeclinationDms(eph.equatorialCoords.latitudeDeg)
                  : `${eph.eclipticCoords.latitudeDeg.toFixed(3)}°`
                : '0.000°'}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">1-Way Light Time</div>
            <div className="stat-value">
              {eph ? `${eph.lightTimeSeconds.toFixed(2)} s` : '0.00 s'}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Epoch TDB (JD)</div>
            <div className="stat-value" style={{ fontSize: '11px' }}>
              {timeSnapshot.jdTdb.toFixed(4)}
            </div>
          </div>
          {body.orbit && eph && (
            <>
              <div className="stat-card">
                <div className="stat-label">Parent Range</div>
                <div className="stat-value">{formatDistanceKm(eph.parentDistanceKm)}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">True Anomaly / Lon</div>
                <div className="stat-value">{eph.trueAnomalyDeg.toFixed(2)}°</div>
              </div>
            </>
          )}
        </div>

        {eph && (
          <div
            className="stat-card"
            style={{ marginTop: '8px', fontSize: '10.5px', lineHeight: 1.5 }}
          >
            <div className="stat-label">
              State Vector ({referenceFrame} // {coordinateOrigin.toUpperCase()})
            </div>
            <div className="mono" style={{ color: 'var(--text-secondary)' }}>
              R: [{eph.stateVector.positionKm.map((v) => Math.round(v).toLocaleString('en-US')).join(', ')}] km
            </div>
            <div className="mono" style={{ color: 'var(--accent-cyan)' }}>
              V: [{eph.stateVector.velocityKmS.map((v) => v.toFixed(3)).join(', ')}] km/s
            </div>
          </div>
        )}

        <div className="section-heading">Physical &amp; Bulk Metadata</div>
        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-label">Diameter</div>
            <div className="stat-value">
              {body.physical.radiusKm * 2 >= 1
                ? `${(body.physical.radiusKm * 2).toLocaleString('en-US')} km`
                : `${(body.physical.radiusKm * 2000).toFixed(0)} m`}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Mean Radius</div>
            <div className="stat-value">
              {body.physical.radiusKm >= 1
                ? `${body.physical.radiusKm.toLocaleString('en-US')} km`
                : `${(body.physical.radiusKm * 1000).toFixed(0)} m`}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Mass</div>
            <div className="stat-value" style={{ fontSize: '11px' }}>
              {body.physical.massKg.toExponential(2)} kg
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Surface Gravity</div>
            <div className="stat-value">{body.physical.gravityMs2.toFixed(2)} m/s²</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Escape Velocity</div>
            <div className="stat-value">{metadata.escapeVelocityKmS.toFixed(2)} km/s</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Mean Density</div>
            <div className="stat-value">{metadata.meanDensityGCm3.toFixed(2)} g/cm³</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Mean Temp</div>
            <div className="stat-value">
              {body.physical.meanTempK} K ({tempC >= 0 ? `+${tempC}` : tempC}°C)
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Axial Tilt</div>
            <div className="stat-value">{body.physical.axialTiltDeg.toFixed(2)}°</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Sidereal Day</div>
            <div className="stat-value">{body.physical.rotationPeriodHours.toFixed(1)} h</div>
          </div>
        </div>

        {illumination && (
          <>
            <div className="section-heading">Rotation, Seasons &amp; Illumination</div>
            <div className="stat-grid">
              <div className="stat-card">
                <div className="stat-label">Subsolar Lat / Lon</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {illumination.subsolarLatitudeDeg >= 0 ? '+' : ''}
                  {illumination.subsolarLatitudeDeg.toFixed(2)}° /{' '}
                  {illumination.subsolarLongitudeDeg.toFixed(1)}°
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Seasonal Lₛ / Meridian</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {illumination.solarLongitudeLsDeg.toFixed(1)}° /{' '}
                  {illumination.primeMeridianDeg.toFixed(1)}°
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Active Season</div>
                <div className="stat-value" style={{ fontSize: '10.5px', color: 'var(--accent-cyan)' }}>
                  {illumination.seasonLabel}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Solar Flux / Phase</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {Math.round(illumination.solarIrradianceWm2).toLocaleString('en-US')} W/m² ·{' '}
                  {(illumination.illuminatedFraction * 100).toFixed(0)}%
                </div>
                <div className="telemetry-meter-track">
                  <div
                    className="telemetry-meter-fill"
                    style={{ width: `${Math.round(illumination.illuminatedFraction * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </>
        )}

        {body.orbit && (
          <>
            <div className="section-heading">Orbital Elements &amp; Apsides</div>
            <div className="stat-grid">
              <div className="stat-card">
                <div className="stat-label">Eccentricity</div>
                <div className="stat-value">{body.orbit.eccentricity.toFixed(4)}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Inclination (Ecliptic)</div>
                <div className="stat-value">
                  {(liveInclinationDeg ?? body.orbit.inclinationDeg).toFixed(2)}°
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Orbital Period</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {body.orbit.orbitalPeriodDays >= 1
                    ? `${body.orbit.orbitalPeriodDays.toFixed(1)} d (${metadata.orbitalPeriodYears?.toFixed(2)} yr)`
                    : `${(body.orbit.orbitalPeriodDays * 24).toFixed(2)} h`}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Semi-Major Axis</div>
                <div className="stat-value">{formatDistanceKm(body.orbit.semiMajorAxisKm)}</div>
              </div>
              {metadata.perihelionKm !== null && metadata.aphelionKm !== null && (
                <>
                  <div className="stat-card">
                    <div className="stat-label">Periapsis</div>
                    <div className="stat-value">{formatDistanceKm(metadata.perihelionKm)}</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Apoapsis</div>
                    <div className="stat-value">{formatDistanceKm(metadata.aphelionKm)}</div>
                  </div>
                </>
              )}
            </div>
          </>
        )}

        {satelliteDynamics && parentBody && (
          <>
            <div className="section-heading">Planetary Satellite Dynamics</div>
            <div className="stat-grid">
              <div className="stat-card">
                <div className="stat-label">Host Distance</div>
                <div className="stat-value">
                  {satelliteDynamics.hostRadiusMultiple.toFixed(2)} Rₚ
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Orbital Sense</div>
                <div
                  className="stat-value"
                  style={{
                    color: satelliteDynamics.isRetrograde
                      ? 'var(--accent-amber)'
                      : 'var(--accent-emerald)',
                  }}
                >
                  {satelliteDynamics.isRetrograde ? 'Retrograde' : 'Prograde'}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Reference Plane</div>
                <div className="stat-value" style={{ fontSize: '10.5px' }}>
                  {body.orbit?.referencePlane === 'parent_equator'
                    ? `${parentBody.name} Equator`
                    : 'Ecliptic (ECLIPJ2000)'}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Hill Sphere Usage</div>
                <div className="stat-value">
                  {(satelliteDynamics.hillSphereFraction * 100).toFixed(2)}% rₕ
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Kepler 3rd Law Match</div>
                <div className="stat-value">
                  {satelliteDynamics.periodAgreementPercent.toFixed(2)}%
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Roche Status</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {satelliteDynamics.insideRocheLimit ? 'Inside Fluid Roche' : 'Outside Roche'}
                </div>
              </div>
            </div>
          </>
        )}

        {body.mission && missionTimeline && (
          <>
            <div className="section-heading">Mission Operations &amp; Timeline</div>
            <div className="stat-grid">
              <div className="stat-card">
                <div className="stat-label">Operational Phase</div>
                <div className="stat-value" style={{ color: 'var(--accent-cyan)', fontSize: '11.5px' }}>
                  {missionTimeline.phase}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Mission Status</div>
                <div className="stat-value">{body.mission.status}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Agency</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {body.mission.agency}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Launch Date (UTC)</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {body.mission.launchDateIso.slice(0, 10)}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Launch Vehicle</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {body.mission.launchVehicle}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Launch Site</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {body.mission.launchSite}
                </div>
              </div>
              {body.mission.constellationPlane && (
                <div className="stat-card">
                  <div className="stat-label">Constellation Slot</div>
                  <div className="stat-value">{body.mission.constellationPlane}</div>
                </div>
              )}
              {body.mission.surfaceAnchor && (
                <div className="stat-card">
                  <div className="stat-label">Surface Anchor</div>
                  <div className="stat-value" style={{ fontSize: '11px' }}>
                    {body.mission.surfaceAnchor.siteName} ({body.mission.surfaceAnchor.latDeg.toFixed(2)}°,{' '}
                    {body.mission.surfaceAnchor.lonDeg.toFixed(2)}°)
                  </div>
                </div>
              )}
            </div>

            {body.mission.events.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '8px' }}>
                {body.mission.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="stat-card"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="mono" style={{ fontSize: '10px', color: 'var(--accent-amber)' }}>
                        {ev.epochIso.slice(0, 10)} // {ev.kind.toUpperCase()}
                      </div>
                      <div style={{ fontSize: '11.5px', fontWeight: 600 }}>{ev.title}</div>
                      <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                        {ev.description}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="span-pill"
                      onClick={() => jumpToMissionEvent(body.id, ev.epochMs)}
                    >
                      Jump
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {spacecraftTelemetry && (
          <>
            <div className="section-heading">Spacecraft Telemetry &amp; Link Budget</div>
            <div className="stat-grid">
              <div className="stat-card">
                <div className="stat-label">Earth Range</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {formatDistanceKm(spacecraftTelemetry.earthDistanceKm)}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">1-Way Light Time</div>
                <div className="stat-value" style={{ color: 'var(--accent-cyan)' }}>
                  {formatLightTime(spacecraftTelemetry.earthLightTimeSec)}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">DSN Round-Trip</div>
                <div className="stat-value">
                  {formatLightTime(spacecraftTelemetry.dsnRoundTripSec)}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Solar Range</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {(spacecraftTelemetry.sunDistanceKm / AU_IN_KM).toFixed(3)} AU
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Solar Array Power</div>
                <div className="stat-value" style={{ color: 'var(--accent-amber)' }}>
                  {formatPowerWatts(spacecraftTelemetry.solarPowerWatts)}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Solar Irradiance</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {Math.round(spacecraftTelemetry.solarIrradianceWm2).toLocaleString('en-US')} W/m²
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Helio Speed</div>
                <div className="stat-value">
                  {spacecraftTelemetry.helioSpeedKmS.toFixed(2)} km/s
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Mission Elapsed</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {spacecraftTelemetry.missionElapsedDays >= 365.25
                    ? `${(spacecraftTelemetry.missionElapsedDays / 365.25).toFixed(1)} yr`
                    : `${Math.round(spacecraftTelemetry.missionElapsedDays)} d`}
                </div>
              </div>
              {spacecraftTelemetry.propellantFraction !== undefined && (
                <div className="stat-card">
                  <div className="stat-label">Propellant Reserve</div>
                  <div
                    className="stat-value"
                    style={{
                      color:
                        spacecraftTelemetry.propellantFraction < 0.1
                          ? '#f87171'
                          : spacecraftTelemetry.propellantFraction < 0.3
                            ? 'var(--accent-amber)'
                            : 'var(--accent-emerald)',
                    }}
                  >
                    {(spacecraftTelemetry.propellantFraction * 100).toFixed(1)}%
                  </div>
                  <div className="telemetry-meter-track">
                    <div
                      className="telemetry-meter-fill"
                      style={{
                        width: `${Math.round(spacecraftTelemetry.propellantFraction * 100)}%`,
                        background:
                          spacecraftTelemetry.propellantFraction < 0.1
                            ? 'linear-gradient(90deg, #dc2626, #f87171)'
                            : 'linear-gradient(90deg, #059669, #34d399)',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {body.mission?.subsystems && body.mission.subsystems.length > 0 && (
          <>
            <div className="section-heading">Subsystem Status</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              {body.mission.subsystems.map((sys) => (
                <div
                  key={sys.id}
                  className="stat-card"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '11.5px', fontWeight: 600 }}>{sys.name}</div>
                    <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                      {sys.kind.toUpperCase()}
                      {sys.powerWatts ? ` · ${formatPowerWatts(Math.abs(sys.powerWatts))}` : ''}
                      {sys.massKg ? ` · ${sys.massKg.toLocaleString('en-US')} kg` : ''}
                    </div>
                  </div>
                  <span
                    className="mono"
                    style={{
                      fontSize: '10px',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      fontWeight: 700,
                      color:
                        sys.status === 'nominal'
                          ? 'var(--accent-emerald)'
                          : sys.status === 'degraded'
                            ? 'var(--accent-amber)'
                            : '#f87171',
                      border: `1px solid ${
                        sys.status === 'nominal'
                          ? 'rgba(16, 185, 129, 0.3)'
                          : sys.status === 'degraded'
                            ? 'rgba(245, 158, 11, 0.3)'
                            : 'rgba(248, 113, 113, 0.3)'
                      }`,
                    }}
                  >
                    {sys.status.toUpperCase()}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        {body.mission?.maneuvers && body.mission.maneuvers.length > 0 && (
          <>
            <div className="section-heading">Propulsive Maneuver Log</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              {body.mission.maneuvers.map((burn) => {
                const executed = burn.epochMs <= epochMs;
                return (
                  <div
                    key={burn.id}
                    className="stat-card"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      opacity: executed ? 1 : 0.6,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '11.5px', fontWeight: 600 }}>{burn.label}</div>
                      <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                        ΔV: {burn.deltaVMs.toFixed(1)} m/s · {burn.durationSec}s burn
                        {burn.propellantKg ? ` · ${burn.propellantKg} kg prop` : ''}
                      </div>
                    </div>
                    <span
                      className="mono"
                      style={{
                        fontSize: '10px',
                        color: executed ? 'var(--accent-emerald)' : 'var(--text-muted)',
                      }}
                    >
                      {executed ? 'EXECUTED' : 'PLANNED'}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {body.smallBody && (
          <>
            <div className="section-heading">Small-Body Scientific Profile</div>
            <div className="stat-grid">
              <div className="stat-card">
                <div className="stat-label">MPC Designation</div>
                <div className="stat-value" style={{ fontSize: '11px' }}>
                  {body.smallBody.mpcDesignation}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Orbit Class</div>
                <div className="stat-value">{body.smallBody.orbitClass}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Abs. Magnitude (H)</div>
                <div className="stat-value">{body.smallBody.absoluteMagnitudeH.toFixed(1)}</div>
              </div>
              {body.smallBody.spectralType && (
                <div className="stat-card">
                  <div className="stat-label">Spectral Type</div>
                  <div className="stat-value">{body.smallBody.spectralType}</div>
                </div>
              )}
              {body.smallBody.earthMoidAu !== undefined && (
                <div className="stat-card">
                  <div className="stat-label">Earth MOID</div>
                  <div className="stat-value">{body.smallBody.earthMoidAu.toFixed(4)} AU</div>
                </div>
              )}
              {body.smallBody.isPotentiallyHazardous && (
                <div className="stat-card" style={{ borderColor: 'rgba(249, 115, 22, 0.5)' }}>
                  <div className="stat-label">Hazard Status</div>
                  <div className="stat-value" style={{ color: '#fb923c', fontSize: '11px' }}>
                    PHA (MOID ≤ 0.05 AU)
                  </div>
                </div>
              )}
              {body.smallBody.lagrangeNode && (
                <div className="stat-card">
                  <div className="stat-label">Trojan Node</div>
                  <div className="stat-value">Jupiter {body.smallBody.lagrangeNode}</div>
                </div>
              )}
            </div>
          </>
        )}

        {body.missionSites && body.missionSites.length > 0 && (
          <>
            <div className="section-heading">Surface Mission Sites</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {body.missionSites.map((site) => (
                <div
                  key={site.id}
                  className="stat-card"
                  style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '6px',
                    }}
                  >
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      <MapPin size={12} style={{ color: 'var(--accent-cyan)' }} />
                      {site.name}
                    </span>
                    <span className="mono" style={{ fontSize: '10px', color: 'var(--accent-amber)' }}>
                      {site.year}
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    {site.latDeg.toFixed(2)}°, {site.lonDeg.toFixed(2)}° // {site.agency}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                    {site.description}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {children.length > 0 && (
          <>
            <div className="section-heading">Orbiting Bodies &amp; Missions ({children.length})</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {children.slice(0, 24).map((child) => (
                <button
                  key={child.id}
                  type="button"
                  className="hud-icon-btn"
                  onClick={() => selectBody(child.id, child.renderTier !== 'instanced')}
                >
                  <span className="body-dot" style={{ backgroundColor: child.accentHex }} />
                  <span>{child.name}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {body.discovery && (
          <>
            <div className="section-heading">Discovery Metadata</div>
            <div className="stat-card" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ fontSize: '11.5px', color: 'var(--text-primary)' }}>
                <strong>Discoverer:</strong> {body.discovery.discoveredBy}
              </div>
              <div className="mono" style={{ fontSize: '10.5px', color: 'var(--accent-amber)' }}>
                Year: {body.discovery.discoveryYear}
                {body.discovery.discoverySite ? ` // ${body.discovery.discoverySite}` : ''}
              </div>
              {body.discovery.discoveryMethod && (
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                  Method: {body.discovery.discoveryMethod}
                </div>
              )}
            </div>
          </>
        )}

        {body.provenance && (
          <>
            <div className="section-heading">Dataset Provenance &amp; Version</div>
            <div className="stat-card" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                <span className="mono" style={{ fontSize: '10.5px', color: 'var(--accent-cyan)', fontWeight: 700 }}>
                  {body.provenance.provider} // v{body.provenance.version}
                </span>
                <span className="mono" style={{ fontSize: '9.5px', color: 'var(--accent-emerald)' }}>
                  REV #{body.provenance.revisionNumber}
                </span>
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-primary)' }}>
                {body.provenance.datasetName}
              </div>
              <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                Checksum: {body.provenance.checksum} · Fields: {body.provenance.updatedFields.join(', ')}
              </div>
              <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)' }}>
                {body.provenance.citation}
              </div>
            </div>
          </>
        )}

        {body.references && body.references.length > 0 && (
          <>
            <div className="section-heading">Scientific References</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              {body.references.map((ref, idx) => (
                <div key={`${ref.title}-${idx}`} className="stat-card">
                  <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {ref.title}
                  </div>
                  <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {ref.source} ({ref.year}){ref.identifier ? ` · ${ref.identifier}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
