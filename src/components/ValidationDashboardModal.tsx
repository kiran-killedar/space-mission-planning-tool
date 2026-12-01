import { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { formatDistanceKm } from '../astronomy/constants';
import {
  formatValidationReportMarkdown,
  type ValidationDomain,
  type ValidationStatus,
} from '../astronomy/validationFramework';
import { useSimulationStore } from '../state/simulationStore';

function statusBadgeColor(status: ValidationStatus): string {
  if (status === 'pass') return 'var(--accent-emerald)';
  if (status === 'warn') return 'var(--accent-amber)';
  return '#f87171';
}

export function ValidationDashboardModal() {
  const isOpen = useSimulationStore((s) => s.isScientificValidationOpen);
  const report = useSimulationStore((s) => s.scientificValidationReport);
  const setScientificValidationOpen = useSimulationStore((s) => s.setScientificValidationOpen);
  const runScientificValidation = useSimulationStore((s) => s.runScientificValidation);
  const selectBody = useSimulationStore((s) => s.selectBody);

  const [activeTab, setActiveTab] = useState<ValidationDomain>('reference_dataset');
  const [onlyFailures, setOnlyFailures] = useState(false);
  const [markdownPreviewOpen, setMarkdownPreviewOpen] = useState(false);

  const markdownReport = useMemo(
    () => (report ? formatValidationReportMarkdown(report) : ''),
    [report],
  );

  if (!isOpen || !report) return null;

  const overallColor = statusBadgeColor(report.overallStatus);

  const filteredOrbital = onlyFailures
    ? report.orbitalDiagnostics.filter((d) => d.status !== 'pass')
    : report.orbitalDiagnostics;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Scientific Validation & Accuracy Dashboard"
    >
      <div
        className="modal-card"
        style={{
          width: 'min(1020px, calc(100vw - 24px))',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {report.overallStatus === 'pass' ? (
              <ShieldCheck size={17} style={{ color: 'var(--accent-emerald)' }} />
            ) : (
              <ShieldAlert size={17} style={{ color: '#f87171' }} />
            )}
            <h3 className="display-font" style={{ margin: 0, fontSize: '16.5px' }}>
              Scientific Validation &amp; Accuracy Dashboard
            </h3>
            <span
              className="mono"
              style={{
                fontSize: '10px',
                padding: '2px 7px',
                borderRadius: '4px',
                border: `1px solid ${overallColor}`,
                color: overallColor,
                fontWeight: 700,
              }}
            >
              {report.overallStatus.toUpperCase()} // {report.passedChecks}/{report.totalChecks} PASSED (
              {report.overallPassRatePct.toFixed(1)}%)
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              className="hud-icon-btn active"
              onClick={() => runScientificValidation()}
            >
              <RefreshCw size={13} />
              <span>Re-Run Audit</span>
            </button>
            <button
              type="button"
              className={`hud-icon-btn${markdownPreviewOpen ? ' active' : ''}`}
              onClick={() => setMarkdownPreviewOpen((v) => !v)}
            >
              <Download size={13} />
              <span>{markdownPreviewOpen ? 'Hide Report' : 'Accuracy Report'}</span>
            </button>
            <button
              type="button"
              className="hud-icon-btn"
              style={{ padding: '4px 6px' }}
              onClick={() => setScientificValidationOpen(false)}
              aria-label="Close Validation Dashboard"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div
          className="stat-grid"
          style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '8px' }}
        >
          <div className="stat-card">
            <div className="stat-label">Pass Rate</div>
            <div className="stat-value" style={{ color: overallColor }}>
              {report.overallPassRatePct.toFixed(1)}%
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Max Angular Residual</div>
            <div className="stat-value" style={{ color: 'var(--accent-cyan)' }}>
              {report.maxEphemerisAngularErrorDeg.toFixed(4)}°
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Max Range Error</div>
            <div className="stat-value">{report.maxRangeErrorPct.toFixed(4)}%</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Orbital Anomalies</div>
            <div
              className="stat-value"
              style={{
                color:
                  report.detectedOrbitalErrorsCount > 0 ? '#f87171' : 'var(--accent-emerald)',
              }}
            >
              {report.detectedOrbitalErrorsCount}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Time Residual Max</div>
            <div className="stat-value">{report.maxTimeResidualSec.toFixed(4)} s</div>
          </div>
        </div>

        {markdownPreviewOpen && (
          <pre
            className="stat-card mono"
            style={{
              margin: 0,
              maxHeight: '170px',
              overflowY: 'auto',
              fontSize: '10px',
              lineHeight: 1.45,
              whiteSpace: 'pre-wrap',
              color: 'var(--text-secondary)',
            }}
          >
            {markdownReport}
          </pre>
        )}

        {/* Domain Tabs */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }} role="tablist">
          {report.domainSummaries.map((dom) => {
            const active = activeTab === dom.domain;
            const icon =
              dom.domain === 'reference_dataset' ? (
                <Activity size={13} />
              ) : dom.domain === 'orbital_mechanics' ? (
                <ShieldCheck size={13} />
              ) : dom.domain === 'coordinate_frames' ? (
                <Compass size={13} />
              ) : (
                <Clock size={13} />
              );

            return (
              <button
                key={dom.domain}
                type="button"
                role="tab"
                aria-selected={active}
                className={`hud-icon-btn${active ? ' active' : ''}`}
                onClick={() => setActiveTab(dom.domain)}
              >
                {icon}
                <span>
                  {dom.label} ({dom.passedChecks}/{dom.totalChecks})
                </span>
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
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
          {activeTab === 'reference_dataset' &&
            report.referenceComparisons.map((entry) => {
              const color = statusBadgeColor(entry.status);
              return (
                <div
                  key={entry.id}
                  className="stat-card"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: '240px', flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                      {entry.status === 'pass' ? (
                        <CheckCircle2 size={13} style={{ color }} />
                      ) : (
                        <XCircle size={13} style={{ color }} />
                      )}
                      <span style={{ fontWeight: 700, fontSize: '12.5px' }}>{entry.bodyName}</span>
                      <span className="mono" style={{ fontSize: '10px', color: 'var(--accent-cyan)' }}>
                        {entry.referenceSource}
                      </span>
                    </div>
                    <div className="mono" style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                      Computed: {entry.computedSummary}
                    </div>
                    <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                      Reference: {entry.referenceSummary} · Tol: {entry.toleranceDescription}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div className="mono" style={{ textAlign: 'right', fontSize: '10.5px' }}>
                      <div>Δθ = {entry.angularErrorDeg.toFixed(4)}°</div>
                      <div style={{ color: 'var(--text-muted)' }}>
                        Δr = {entry.rangeErrorPct.toFixed(4)}%
                        {entry.positionResidualKm !== undefined
                          ? ` (${formatDistanceKm(entry.positionResidualKm)})`
                          : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="span-pill"
                      onClick={() => {
                        selectBody(entry.bodyId, true);
                        setScientificValidationOpen(false);
                      }}
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              );
            })}

          {activeTab === 'orbital_mechanics' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="mono" style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                  Auditing Kepler solver convergence, Vis-Viva energy conservation, period closure &amp; hierarchy
                </span>
                <button
                  type="button"
                  className={`span-pill${onlyFailures ? ' active' : ''}`}
                  onClick={() => setOnlyFailures((v) => !v)}
                >
                  {onlyFailures ? 'Showing Anomalies Only' : 'Show Anomalies Only'}
                </button>
              </div>
              {filteredOrbital.length === 0 ? (
                <div className="stat-card" style={{ color: 'var(--accent-emerald)', fontSize: '12px' }}>
                  Zero orbital calculation anomalies detected across all audited bodies.
                </div>
              ) : (
                filteredOrbital.slice(0, 80).map((diag) => (
                  <div
                    key={diag.id}
                    className="stat-card"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          className="mono"
                          style={{
                            fontSize: '9.5px',
                            color: statusBadgeColor(diag.status),
                            fontWeight: 700,
                          }}
                        >
                          [{diag.status.toUpperCase()}]
                        </span>
                        <span style={{ fontWeight: 600, fontSize: '12px' }}>{diag.bodyName}</span>
                        <span className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                          {diag.checkType}
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                        {diag.message}
                      </div>
                    </div>
                    <span className="mono" style={{ fontSize: '10.5px', color: 'var(--accent-cyan)' }}>
                      {diag.residualValue.toExponential(2)} {diag.unit}
                    </span>
                  </div>
                ))
              )}
            </>
          )}

          {activeTab === 'coordinate_frames' &&
            report.coordinateChecks.map((check) => (
              <div
                key={check.id}
                className="stat-card"
                style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center' }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <CheckCircle2 size={13} style={{ color: statusBadgeColor(check.status) }} />
                    <span style={{ fontWeight: 700, fontSize: '12.5px' }}>{check.title}</span>
                    <span className="mono" style={{ fontSize: '10px', color: 'var(--accent-cyan)' }}>
                      {check.transformName}
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {check.details}
                  </div>
                </div>
                <div className="mono" style={{ fontSize: '10.5px', textAlign: 'right' }}>
                  <div>
                    Residual: {check.residualValue.toExponential(2)} {check.unit}
                  </div>
                  <div style={{ color: 'var(--text-muted)' }}>
                    Tol: ≤ {check.tolerance} {check.unit}
                  </div>
                </div>
              </div>
            ))}

          {activeTab === 'time_systems' &&
            report.timeChecks.map((check) => (
              <div
                key={check.id}
                className="stat-card"
                style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center' }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <CheckCircle2 size={13} style={{ color: statusBadgeColor(check.status) }} />
                    <span style={{ fontWeight: 700, fontSize: '12.5px' }}>{check.title}</span>
                    <span className="mono" style={{ fontSize: '10px', color: 'var(--accent-amber)' }}>
                      {check.epochLabel}
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {check.details}
                  </div>
                </div>
                <div className="mono" style={{ fontSize: '10.5px', textAlign: 'right' }}>
                  <div>Computed: {check.computedValue}</div>
                  <div style={{ color: 'var(--text-muted)' }}>Expected: {check.expectedValue}</div>
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
