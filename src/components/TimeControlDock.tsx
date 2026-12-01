import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  FastForward,
  Hexagon,
  Layers,
  Orbit,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  Sparkles,
  Tag,
  Wind,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MS_PER_DAY } from '../astronomy/constants';
import {
  DAYS_PER_JULIAN_CENTURY,
  DAYS_PER_JULIAN_YEAR,
  SPEED_PRESETS,
  formatSimulationSpeed,
  formatUtcTimestamp,
} from '../astronomy/timeEngine';
import { useSimulationStore } from '../state/simulationStore';

interface TimeControlDockProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
}

const TIMELINE_SPANS = [
  { id: '1d', label: '±12h', days: 1 },
  { id: '1m', label: '±15d', days: 30 },
  { id: '1y', label: '±6m', days: DAYS_PER_JULIAN_YEAR },
  { id: '10y', label: '±5y', days: DAYS_PER_JULIAN_YEAR * 10 },
  { id: '100y', label: '±50y', days: DAYS_PER_JULIAN_CENTURY },
] as const;

const MAX_LOG_SPEED = Math.log10(3_155_760_000); // 1 century / sec

export function TimeControlDock({ onZoomIn, onZoomOut }: TimeControlDockProps) {
  const epochMs = useSimulationStore((s) => s.epochMs);
  const timeSnapshot = useSimulationStore((s) => s.timeSnapshot);
  const timeMode = useSimulationStore((s) => s.timeMode);
  const isLiveLocked = useSimulationStore((s) => s.isLiveLocked);
  const isPlaying = useSimulationStore((s) => s.isPlaying);
  const timeScale = useSimulationStore((s) => s.timeScale);
  const timeDirection = useSimulationStore((s) => s.timeDirection);
  const timelineSpanDays = useSimulationStore((s) => s.timelineSpanDays);
  const timelineAnchorMs = useSimulationStore((s) => s.timelineAnchorMs);
  const isCalendarOpen = useSimulationStore((s) => s.isCalendarOpen);
  const isLayersOpen = useSimulationStore((s) => s.isLayersOpen);
  const layers = useSimulationStore((s) => s.layers);

  const setTimeMode = useSimulationStore((s) => s.setTimeMode);
  const togglePlaying = useSimulationStore((s) => s.togglePlaying);
  const setTimeScale = useSimulationStore((s) => s.setTimeScale);
  const applySpeedPreset = useSimulationStore((s) => s.applySpeedPreset);
  const setTimeDirection = useSimulationStore((s) => s.setTimeDirection);
  const setEpochMs = useSimulationStore((s) => s.setEpochMs);
  const stepEpochSeconds = useSimulationStore((s) => s.stepEpochSeconds);
  const jumpToNow = useSimulationStore((s) => s.jumpToNow);
  const setTimelineSpanDays = useSimulationStore((s) => s.setTimelineSpanDays);
  const setCalendarOpen = useSimulationStore((s) => s.setCalendarOpen);
  const setLayersOpen = useSimulationStore((s) => s.setLayersOpen);
  const toggleLayer = useSimulationStore((s) => s.toggleLayer);

  const halfSpanMs = (timelineSpanDays * MS_PER_DAY) / 2;
  const minTimelineMs = timelineAnchorMs - halfSpanMs;
  const maxTimelineMs = timelineAnchorMs + halfSpanMs;
  const clampedTimelineVal = Math.min(Math.max(epochMs, minTimelineMs), maxTimelineMs);
  const stepSimSeconds = (timelineSpanDays * 86_400) / 24;

  const sliderVal = Math.log10(Math.max(1, timeScale));
  const matchedPreset = SPEED_PRESETS.find(
    (p) => Math.abs(p.secondsPerSecond - timeScale) / p.secondsPerSecond < 0.05,
  );

  return (
    <footer className="bottom-dock glass-panel hud-panel-reticle" role="contentinfo">
      {/* Row 1: Scientific Timeline Scrubber & Span Controls */}
      <div className="dock-timeline-row">
        <span
          className="mono"
          style={{ fontSize: '9.5px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}
        >
          {formatUtcTimestamp(minTimelineMs).slice(0, 10)}
        </span>

        <button
          type="button"
          className="hud-icon-btn"
          style={{ padding: '2px 5px' }}
          onClick={() => stepEpochSeconds(-stepSimSeconds)}
          title="Step backward on timeline"
          aria-label="Step Timeline Backward"
        >
          <ChevronLeft size={12} />
        </button>

        <input
          type="range"
          min={minTimelineMs}
          max={maxTimelineMs}
          step={Math.max(1_000, Math.round((halfSpanMs * 2) / 500))}
          value={clampedTimelineVal}
          onChange={(e) => setEpochMs(Number(e.target.value), false)}
          className="timeline-slider"
          aria-label="Timeline epoch scrubber"
        />

        <button
          type="button"
          className="hud-icon-btn"
          style={{ padding: '2px 5px' }}
          onClick={() => stepEpochSeconds(stepSimSeconds)}
          title="Step forward on timeline"
          aria-label="Step Timeline Forward"
        >
          <ChevronRight size={12} />
        </button>

        <span
          className="mono"
          style={{ fontSize: '9.5px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}
        >
          {formatUtcTimestamp(maxTimelineMs).slice(0, 10)}
        </span>

        <div className="span-pill-group" role="group" aria-label="Timeline window span">
          {TIMELINE_SPANS.map((span) => (
            <button
              key={span.id}
              type="button"
              className={`span-pill${Math.abs(timelineSpanDays - span.days) < 0.5 ? ' active' : ''}`}
              onClick={() => setTimelineSpanDays(span.days)}
            >
              {span.label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 2: Time Modes, UTC Clock, Transport, Speed Presets (sec to centuries), Layers & Zoom */}
      <div className="dock-main-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div className="time-mode-group" role="group" aria-label="Simulation time mode">
            <button
              type="button"
              className={`time-mode-btn${timeMode === 'historical' ? ' active-historical' : ''}`}
              onClick={() => setTimeMode('historical')}
              title="Historical epoch exploration"
            >
              HIST
            </button>
            <button
              type="button"
              className={`time-mode-btn${timeMode === 'current' ? ' active-current' : ''}`}
              onClick={() => setTimeMode('current')}
              title="Current real-time UTC synchronization"
            >
              {isLiveLocked && <span className="live-pulse" />}
              LIVE
            </button>
            <button
              type="button"
              className={`time-mode-btn${timeMode === 'future' ? ' active-future' : ''}`}
              onClick={() => setTimeMode('future')}
              title="Future orbital forecasting mode"
            >
              FUTURE
            </button>
          </div>

          <button
            type="button"
            className="time-clock-btn"
            onClick={() => setCalendarOpen(!isCalendarOpen)}
            title="Open UTC Calendar & Julian Date Picker"
            aria-label="Open UTC Calendar"
          >
            <span className="time-utc" data-testid="utc-clock">
              {timeSnapshot.isoUtc}
            </span>
            <span className="time-rate">
              JD {timeSnapshot.jdUtc.toFixed(2)} //{' '}
              {isPlaying ? formatSimulationSpeed(timeScale, timeDirection) : 'PAUSED'}
            </span>
          </button>
        </div>

        <div className="transport-group">
          <button
            type="button"
            className={`hud-icon-btn${timeDirection === -1 ? ' active' : ''}`}
            onClick={() => setTimeDirection(-1)}
            title="Reverse Simulation Time"
            aria-label="Reverse Time"
          >
            <Rewind size={13} />
          </button>

          <button
            type="button"
            className="hud-icon-btn active"
            onClick={togglePlaying}
            title={isPlaying ? 'Pause Ephemeris' : 'Resume Ephemeris'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            style={{ padding: '6px 12px' }}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
          </button>

          <button
            type="button"
            className={`hud-icon-btn${timeDirection === 1 ? ' active' : ''}`}
            onClick={() => setTimeDirection(1)}
            title="Forward Simulation Time"
            aria-label="Forward Time"
          >
            <FastForward size={13} />
          </button>

          <input
            type="range"
            min={0}
            max={MAX_LOG_SPEED}
            step={0.05}
            value={Math.min(sliderVal, MAX_LOG_SPEED)}
            onChange={(e) => setTimeScale(Math.pow(10, Number(e.target.value)))}
            className="speed-slider"
            aria-label="Simulation speed multiplier"
          />

          <select
            className="speed-select"
            aria-label="Simulation speed preset"
            value={matchedPreset ? matchedPreset.id : 'custom'}
            onChange={(e) => applySpeedPreset(e.target.value)}
          >
            {!matchedPreset && <option value="custom">Custom</option>}
            {SPEED_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.shortLabel}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`hud-icon-btn${isCalendarOpen ? ' active' : ''}`}
            onClick={() => setCalendarOpen(!isCalendarOpen)}
            title="Calendar & Epoch Controls"
            aria-label="Calendar Controls"
          >
            <Calendar size={13} />
          </button>

          <button
            type="button"
            className="hud-icon-btn"
            onClick={jumpToNow}
            title="Sync Clock to Current UTC Time"
          >
            <RotateCcw size={12} />
            <span>NOW</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div className="layer-strip" role="group" aria-label="Visualization layers">
            <button
              type="button"
              className={`hud-icon-btn${isLayersOpen ? ' active' : ''}`}
              onClick={() => setLayersOpen(!isLayersOpen)}
              title="Open Full Layers Manager Panel (L)"
              aria-label="Toggle Layers Drawer"
            >
              <Layers size={13} />
            </button>
            <button
              type="button"
              className={`hud-icon-btn${layers.orbits ? ' active' : ''}`}
              onClick={() => toggleLayer('orbits')}
              title="Toggle Orbital Paths"
            >
              <Orbit size={13} />
            </button>
            <button
              type="button"
              className={`hud-icon-btn${layers.labels ? ' active' : ''}`}
              onClick={() => toggleLayer('labels')}
              title="Toggle Body Labels"
            >
              <Tag size={13} />
            </button>
            <button
              type="button"
              className={`hud-icon-btn${layers.atmospheres ? ' active' : ''}`}
              onClick={() => toggleLayer('atmospheres')}
              title="Toggle Atmospheric Scattering"
            >
              <Wind size={13} />
            </button>
            <button
              type="button"
              className={`hud-icon-btn${layers.lunarHexGrid ? ' active' : ''}`}
              onClick={() => toggleLayer('lunarHexGrid')}
              title="Toggle Lunar Selenographic Hex Grid"
            >
              <Hexagon size={13} />
            </button>
            <button
              type="button"
              className={`hud-icon-btn${layers.eclipticGrid ? ' active' : ''}`}
              onClick={() => toggleLayer('eclipticGrid')}
              title="Toggle Ecliptic Polar Coordinate Grid"
              aria-label="Toggle Ecliptic Grid"
            >
              <Compass size={13} />
            </button>
            <button
              type="button"
              className={`hud-icon-btn${layers.minorBelts ? ' active' : ''}`}
              onClick={() => toggleLayer('minorBelts')}
              title="Toggle Asteroid & Kuiper Belt GPU Fields"
              aria-label="Toggle Minor Belts"
            >
              <Sparkles size={13} />
            </button>
          </div>

          <button
            type="button"
            className="hud-icon-btn"
            onClick={onZoomIn}
            title="Smooth Zoom In"
            aria-label="Zoom In"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className="hud-icon-btn"
            onClick={onZoomOut}
            title="Smooth Zoom Out"
            aria-label="Zoom Out"
          >
            <ZoomOut size={14} />
          </button>
        </div>
      </div>
    </footer>
  );
}
