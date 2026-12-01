import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, History, Sparkles, X } from 'lucide-react';
import {
  ASTRONOMICAL_MILESTONES,
  daysInUtcMonth,
  epochMsToUtcParts,
  utcPartsToEpochMs,
} from '../astronomy/timeEngine';
import { useSimulationStore } from '../state/simulationStore';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function CalendarEpochModal() {
  const isOpen = useSimulationStore((s) => s.isCalendarOpen);
  const epochMs = useSimulationStore((s) => s.epochMs);
  const timeSnapshot = useSimulationStore((s) => s.timeSnapshot);
  const setCalendarOpen = useSimulationStore((s) => s.setCalendarOpen);
  const setEpochMs = useSimulationStore((s) => s.setEpochMs);
  const setJulianDateUtc = useSimulationStore((s) => s.setJulianDateUtc);
  const jumpToNow = useSimulationStore((s) => s.jumpToNow);
  const jumpToMilestone = useSimulationStore((s) => s.jumpToMilestone);

  const initialParts = epochMsToUtcParts(epochMs);
  const [year, setYear] = useState(initialParts.year);
  const [month, setMonth] = useState(initialParts.month);
  const [day, setDay] = useState(initialParts.day);
  const [hour, setHour] = useState(initialParts.hour);
  const [minute, setMinute] = useState(initialParts.minute);
  const [second, setSecond] = useState(initialParts.second);
  const [jdInput, setJdInput] = useState(timeSnapshot.jdUtc.toFixed(5));

  useEffect(() => {
    if (!isOpen) return;
    const p = epochMsToUtcParts(epochMs);
    setYear(p.year);
    setMonth(p.month);
    setDay(p.day);
    setHour(p.hour);
    setMinute(p.minute);
    setSecond(p.second);
    setJdInput(timeSnapshot.jdUtc.toFixed(5));
  }, [isOpen, epochMs, timeSnapshot.jdUtc]);

  if (!isOpen) return null;

  const numDays = daysInUtcMonth(year, month);
  const firstDayRef = new Date(0);
  firstDayRef.setUTCFullYear(year, month - 1, 1);
  firstDayRef.setUTCHours(0, 0, 0, 0);
  const startWeekday = firstDayRef.getUTCDay();

  const applyUtcParts = (nextDay = day) => {
    const clampedDay = Math.min(Math.max(nextDay, 1), daysInUtcMonth(year, month));
    setDay(clampedDay);
    const nextMs = utcPartsToEpochMs({
      year,
      month,
      day: clampedDay,
      hour,
      minute,
      second,
    });
    setEpochMs(nextMs, true);
  };

  const shiftMonth = (delta: number) => {
    let nextMonth = month + delta;
    let nextYear = year;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    setYear(nextYear);
    setMonth(nextMonth);
    setDay((prev) => Math.min(prev, daysInUtcMonth(nextYear, nextMonth)));
  };

  const handleApplyForm = (e: FormEvent) => {
    e.preventDefault();
    applyUtcParts(day);
  };

  const handleApplyJd = () => {
    const parsed = Number(jdInput);
    if (!Number.isFinite(parsed)) return;
    setJulianDateUtc(parsed);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Astronomical UTC Calendar & Epoch Control"
    >
      <div className="modal-card" style={{ width: 'min(560px, calc(100vw - 24px))' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Calendar size={16} style={{ color: 'var(--accent-cyan)' }} />
            <h3 className="display-font" style={{ margin: 0, fontSize: '16px' }}>
              UTC Calendar &amp; Astronomical Epoch
            </h3>
          </div>
          <button
            type="button"
            className="hud-icon-btn"
            style={{ padding: '4px 6px' }}
            onClick={() => setCalendarOpen(false)}
            aria-label="Close calendar"
          >
            <X size={14} />
          </button>
        </div>

        {/* High Precision Time Scales Readout */}
        <div
          className="stat-grid"
          style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginBottom: '12px' }}
        >
          <div className="stat-card">
            <div className="stat-label">JD (UTC)</div>
            <div className="stat-value" style={{ fontSize: '11.5px' }}>
              {timeSnapshot.jdUtc.toFixed(5)}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">JD (TDB)</div>
            <div className="stat-value" style={{ fontSize: '11.5px' }}>
              {timeSnapshot.jdTdb.toFixed(5)}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">ΔT (TT − UTC)</div>
            <div className="stat-value" style={{ fontSize: '11.5px' }}>
              {timeSnapshot.deltaTSeconds.toFixed(2)} s
            </div>
          </div>
        </div>

        {/* Month / Year Navigation + Calendar Grid */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '6px',
          }}
        >
          <button
            type="button"
            className="hud-icon-btn"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
          >
            <ChevronLeft size={14} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <select
              aria-label="UTC Month"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="speed-select"
            >
              {MONTH_NAMES.map((mName, idx) => (
                <option key={mName} value={idx + 1}>
                  {mName}
                </option>
              ))}
            </select>

            <input
              aria-label="UTC Year"
              type="number"
              value={year}
              onChange={(e) => setYear(Number(e.target.value) || 0)}
              style={{
                width: '82px',
                padding: '5px 8px',
                borderRadius: '7px',
                border: '1px solid var(--border-subtle)',
                background: 'rgba(4, 9, 18, 0.85)',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
              }}
            />
          </div>

          <button
            type="button"
            className="hud-icon-btn"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="calendar-grid" style={{ marginBottom: '2px' }}>
          {WEEKDAYS.map((wd) => (
            <div
              key={wd}
              className="mono"
              style={{
                textAlign: 'center',
                fontSize: '10px',
                color: 'var(--text-muted)',
                padding: '2px 0',
              }}
            >
              {wd}
            </div>
          ))}
        </div>

        <div className="calendar-grid">
          {Array.from({ length: startWeekday }).map((_, idx) => (
            <div key={`blank-${idx}`} />
          ))}
          {Array.from({ length: numDays }).map((_, idx) => {
            const dNum = idx + 1;
            const isSelected = dNum === day;
            return (
              <button
                key={dNum}
                type="button"
                className={`calendar-day-btn${isSelected ? ' selected' : ''}`}
                onClick={() => applyUtcParts(dNum)}
              >
                {dNum}
              </button>
            );
          })}
        </div>

        {/* Exact UTC Time + Julian Date Input */}
        <form onSubmit={handleApplyForm} style={{ marginTop: '12px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: '8px', alignItems: 'end' }}>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="utc-hour">Hour (UTC)</label>
              <input
                id="utc-hour"
                type="number"
                min={0}
                max={23}
                value={hour}
                onChange={(e) => setHour(Number(e.target.value))}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="utc-minute">Minute</label>
              <input
                id="utc-minute"
                type="number"
                min={0}
                max={59}
                value={minute}
                onChange={(e) => setMinute(Number(e.target.value))}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="utc-second">Second</label>
              <input
                id="utc-second"
                type="number"
                min={0}
                max={59}
                value={second}
                onChange={(e) => setSecond(Number(e.target.value))}
              />
            </div>
            <button type="submit" className="hud-icon-btn active" style={{ height: '33px' }}>
              <Clock size={13} />
              <span>Set UTC</span>
            </button>
          </div>
        </form>

        <div
          style={{
            display: 'flex',
            gap: '8px',
            alignItems: 'center',
            marginTop: '10px',
          }}
        >
          <input
            aria-label="Julian Date UTC"
            type="number"
            step="0.0001"
            value={jdInput}
            onChange={(e) => setJdInput(e.target.value)}
            style={{
              flex: 1,
              padding: '6px 10px',
              borderRadius: '7px',
              border: '1px solid var(--border-subtle)',
              background: 'rgba(4, 9, 18, 0.85)',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
            }}
          />
          <button type="button" className="hud-icon-btn" onClick={handleApplyJd}>
            Jump to JD
          </button>
          <button
            type="button"
            className="hud-icon-btn active"
            onClick={() => {
              jumpToNow();
              setCalendarOpen(false);
            }}
          >
            Live UTC
          </button>
        </div>

        {/* Historical & Future Milestones */}
        <div className="section-heading" style={{ marginTop: '14px' }}>
          Historical &amp; Future Epochs
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
          {ASTRONOMICAL_MILESTONES.map((m) => (
            <button
              key={m.id}
              type="button"
              className="stat-card"
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                border: '1px solid var(--border-subtle)',
              }}
              onClick={() => jumpToMilestone(m.id)}
              title={m.description}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {m.label}
                </span>
                {m.mode === 'historical' ? (
                  <History size={11} style={{ color: 'var(--accent-amber)' }} />
                ) : (
                  <Sparkles size={11} style={{ color: 'var(--accent-cyan)' }} />
                )}
              </div>
              <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {m.isoUtc.replace('T', ' ').replace('Z', ' UTC')}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
