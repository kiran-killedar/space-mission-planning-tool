import { useMemo, useState } from 'react';
import { CheckCircle2, Database, FileCheck, History, RotateCcw, Upload, X } from 'lucide-react';
import {
  getBuiltInDatasetFeeds,
  type DataValidationReport,
} from '../astronomy/dataUpdateSystem';
import { useSimulationStore } from '../state/simulationStore';
import type { DatasetProviderType } from '../types/astronomy';

const PROVIDERS: readonly (DatasetProviderType | 'ALL')[] = [
  'ALL',
  'NASA',
  'JPL',
  'SPICE',
  'MPC',
  'IAU',
  'PUBLIC_MISSION',
];

const DEFAULT_CUSTOM_SAMPLE = `\\begindata
BODY399_RADII = ( 6378.1366 6378.1366 6356.7519 )
BODY499_RADII = ( 3396.19 3396.19 3376.20 )`;

export function DataUpdatesModal() {
  const isOpen = useSimulationStore((s) => s.isDataUpdatesOpen);
  const datasetVersions = useSimulationStore((s) => s.datasetVersions);
  const lastValidationReport = useSimulationStore((s) => s.lastValidationReport);
  const totalCatalogCount = useSimulationStore((s) => s.totalCatalogCount);
  const catalogRevision = useSimulationStore((s) => s.catalogRevision);

  const setDataUpdatesOpen = useSimulationStore((s) => s.setDataUpdatesOpen);
  const validateDatasetPackage = useSimulationStore((s) => s.validateDatasetPackage);
  const ingestDatasetPackage = useSimulationStore((s) => s.ingestDatasetPackage);
  const ingestRawDataset = useSimulationStore((s) => s.ingestRawDataset);
  const rollbackDatasetVersion = useSimulationStore((s) => s.rollbackDatasetVersion);

  const [activeTab, setActiveTab] = useState<'feeds' | 'custom' | 'history'>('feeds');
  const [providerFilter, setProviderFilter] = useState<DatasetProviderType | 'ALL'>('ALL');
  const [statusBanner, setStatusBanner] = useState<{
    kind: 'ok' | 'err' | 'info';
    text: string;
  } | null>(null);
  const [dryRunReport, setDryRunReport] = useState<DataValidationReport | null>(null);

  // Custom ingestion form state
  const [customProvider, setCustomProvider] = useState<DatasetProviderType>('SPICE');
  const [customDatasetName, setCustomDatasetName] = useState('Custom Scientific Update');
  const [customVersion, setCustomVersion] = useState('2026.12.0');
  const [customCitation, setCustomCitation] = useState('User Verified Astronomical Release');
  const [customTargetBodyId, setCustomTargetBodyId] = useState('earth');
  const [customPayload, setCustomPayload] = useState(DEFAULT_CUSTOM_SAMPLE);

  const builtInFeeds = useMemo(() => getBuiltInDatasetFeeds(), []);
  const filteredFeeds = useMemo(() => {
    if (providerFilter === 'ALL') return builtInFeeds;
    return builtInFeeds.filter((f) => f.provider === providerFilter);
  }, [builtInFeeds, providerFilter]);

  if (!isOpen) return null;

  const activeReport = dryRunReport ?? lastValidationReport;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Dynamic Astronomical Data Update System"
    >
      <div
        className="modal-card"
        style={{
          width: 'min(980px, calc(100vw - 24px))',
          maxHeight: '88vh',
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
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Database size={16} style={{ color: 'var(--accent-cyan)' }} />
            <h3 className="display-font" style={{ margin: 0, fontSize: '16.5px' }}>
              Dynamic Astronomical Data Update &amp; Provenance System
            </h3>
            <span className="mono" style={{ fontSize: '10.5px', color: 'var(--accent-emerald)' }}>
              REV #{catalogRevision} · {totalCatalogCount.toLocaleString('en-US')} objects
            </span>
          </div>
          <button
            type="button"
            className="hud-icon-btn"
            style={{ padding: '4px 6px' }}
            onClick={() => setDataUpdatesOpen(false)}
            aria-label="Close Data Updates"
          >
            <X size={14} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'feeds'}
            className={`hud-icon-btn${activeTab === 'feeds' ? ' active' : ''}`}
            onClick={() => setActiveTab('feeds')}
          >
            <Database size={13} />
            <span>Authoritative Feeds ({builtInFeeds.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'custom'}
            className={`hud-icon-btn${activeTab === 'custom' ? ' active' : ''}`}
            onClick={() => setActiveTab('custom')}
          >
            <Upload size={13} />
            <span>Custom Kernel / Dataset Import</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            className={`hud-icon-btn${activeTab === 'history' ? ' active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <History size={13} />
            <span>Version History &amp; Provenance ({datasetVersions.length})</span>
          </button>
        </div>

        {statusBanner && (
          <div
            className="stat-card"
            style={{
              padding: '8px 12px',
              borderColor:
                statusBanner.kind === 'err'
                  ? 'rgba(239, 68, 68, 0.55)'
                  : statusBanner.kind === 'ok'
                    ? 'rgba(52, 211, 153, 0.5)'
                    : 'var(--border-active)',
              color:
                statusBanner.kind === 'err'
                  ? '#fca5a5'
                  : statusBanner.kind === 'ok'
                    ? 'var(--accent-emerald)'
                    : 'var(--accent-cyan)',
              fontSize: '12px',
            }}
          >
            {statusBanner.text}
          </div>
        )}

        {/* Validation Summary Strip */}
        {activeReport && (
          <div
            className="stat-card"
            style={{
              padding: '7px 10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              flexWrap: 'wrap',
              fontSize: '11px',
            }}
          >
            <span className="mono" style={{ color: activeReport.valid ? 'var(--accent-emerald)' : '#fca5a5' }}>
              VALIDATION: {activeReport.valid ? 'PASSED' : 'FAILED'} · {activeReport.validRecords}/
              {activeReport.checkedRecords} valid ({activeReport.wouldCreateCount} new,{' '}
              {activeReport.wouldUpdateCount} updated)
            </span>
            {activeReport.errors.length > 0 && (
              <span className="mono" style={{ color: '#fca5a5', fontSize: '10px' }}>
                {activeReport.errors[0].field}: {activeReport.errors[0].message}
              </span>
            )}
          </div>
        )}

        {/* Tab 1: Authoritative Feeds */}
        {activeTab === 'feeds' && (
          <>
            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
              {PROVIDERS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`span-pill${providerFilter === p ? ' active' : ''}`}
                  onClick={() => setProviderFilter(p)}
                >
                  {p === 'ALL' ? 'All Authorities' : p.replace('_', ' ')}
                </button>
              ))}
            </div>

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
              {filteredFeeds.map((feed) => {
                const alreadyIngested = datasetVersions.some(
                  (v) => !v.rolledBack && v.datasetId === feed.pkg.datasetId,
                );
                return (
                  <div
                    key={feed.id}
                    className="stat-card"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: '280px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                        <span
                          className="mono"
                          style={{
                            fontSize: '9.5px',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            border: '1px solid var(--border-active)',
                            color: 'var(--accent-cyan)',
                          }}
                        >
                          {feed.provider}
                        </span>
                        <span style={{ fontWeight: 700, fontSize: '13px' }}>{feed.title}</span>
                        <span className="mono" style={{ fontSize: '10px', color: 'var(--accent-amber)' }}>
                          v{feed.version}
                        </span>
                        {alreadyIngested && (
                          <span
                            className="mono"
                            style={{ fontSize: '9.5px', color: 'var(--accent-emerald)' }}
                          >
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                        {feed.summary}
                      </div>
                      <div className="mono" style={{ fontSize: '9.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Citation: {feed.pkg.citation} · Records: {feed.pkg.records.length}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        className="hud-icon-btn"
                        onClick={() => {
                          const rep = validateDatasetPackage(feed.pkg);
                          setDryRunReport(rep);
                          setStatusBanner({
                            kind: rep.valid ? 'info' : 'err',
                            text: rep.valid
                              ? `Dry-run validated "${feed.title}" (${rep.wouldCreateCount} new, ${rep.wouldUpdateCount} updated).`
                              : `Validation failed for "${feed.title}".`,
                          });
                        }}
                      >
                        <FileCheck size={12} />
                        <span>Validate</span>
                      </button>

                      <button
                        type="button"
                        className="hud-icon-btn active"
                        onClick={() => {
                          setDryRunReport(null);
                          const res = ingestDatasetPackage(feed.pkg);
                          setStatusBanner({
                            kind: res.accepted ? 'ok' : 'err',
                            text: res.accepted
                              ? `Ingested ${feed.provider} dataset "${feed.pkg.datasetName}" v${feed.version} at Revision #${res.versionRecord?.revisionNumber}.`
                              : (res.errorMessage ?? 'Ingestion failed.'),
                          });
                        }}
                      >
                        <CheckCircle2 size={12} />
                        <span>{alreadyIngested ? 'Ingested' : 'Ingest Dataset'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Tab 2: Custom Ingestion */}
        {activeTab === 'custom' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, overflowY: 'auto' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr 0.9fr 1fr', gap: '8px' }}>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="ds-provider">Source Authority</label>
                <select
                  id="ds-provider"
                  value={customProvider}
                  onChange={(e) => setCustomProvider(e.target.value as DatasetProviderType)}
                >
                  <option value="NASA">NASA</option>
                  <option value="JPL">JPL (Horizons / SBDB)</option>
                  <option value="SPICE">NAIF SPICE Kernel</option>
                  <option value="MPC">Minor Planet Center</option>
                  <option value="IAU">IAU Nomenclature</option>
                  <option value="PUBLIC_MISSION">Public Mission (PDS/PSA)</option>
                </select>
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="ds-name">Dataset Name</label>
                <input
                  id="ds-name"
                  value={customDatasetName}
                  onChange={(e) => setCustomDatasetName(e.target.value)}
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="ds-ver">Version</label>
                <input
                  id="ds-ver"
                  value={customVersion}
                  onChange={(e) => setCustomVersion(e.target.value)}
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="ds-target">Target Body (if Horizons)</label>
                <input
                  id="ds-target"
                  value={customTargetBodyId}
                  onChange={(e) => setCustomTargetBodyId(e.target.value)}
                />
              </div>
            </div>

            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="ds-citation">Provenance Citation</label>
              <input
                id="ds-citation"
                value={customCitation}
                onChange={(e) => setCustomCitation(e.target.value)}
              />
            </div>

            <div className="form-field" style={{ marginBottom: 0, flex: 1, display: 'flex', flexDirection: 'column' }}>
              <label htmlFor="ds-payload">
                Dataset Payload (SPICE .tpc text, JPL Horizons $$SOE..$$EOE, MPC CSV/JSON, or JSON package)
              </label>
              <textarea
                id="ds-payload"
                value={customPayload}
                onChange={(e) => setCustomPayload(e.target.value)}
                rows={7}
                style={{
                  width: '100%',
                  padding: '8px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-subtle)',
                  background: 'rgba(5, 10, 20, 0.85)',
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="hud-icon-btn active"
                onClick={() => {
                  setDryRunReport(null);
                  const res = ingestRawDataset({
                    provider: customProvider,
                    rawText: customPayload,
                    datasetName: customDatasetName,
                    version: customVersion,
                    citation: customCitation,
                    targetBodyId: customTargetBodyId,
                  });
                  setStatusBanner({
                    kind: res.accepted ? 'ok' : 'err',
                    text: res.accepted
                      ? `Custom ${customProvider} dataset ingested cleanly (Revision #${res.versionRecord?.revisionNumber}).`
                      : (res.errorMessage ?? 'Custom dataset rejected.'),
                  });
                }}
              >
                <Upload size={13} />
                <span>Validate &amp; Ingest Payload</span>
              </button>
            </div>
          </div>
        )}

        {/* Tab 3: Version History & Provenance */}
        {activeTab === 'history' && (
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '7px',
              paddingRight: '4px',
            }}
          >
            {datasetVersions.map((ver) => (
              <div
                key={ver.versionId}
                className="stat-card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  opacity: ver.rolledBack ? 0.55 : 1,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontSize: '10px', color: 'var(--accent-cyan)' }}>
                      REV #{ver.revisionNumber} · {ver.provider}
                    </span>
                    <span style={{ fontWeight: 700, fontSize: '12.5px' }}>{ver.datasetName}</span>
                    <span className="mono" style={{ fontSize: '10px', color: 'var(--accent-amber)' }}>
                      v{ver.version}
                    </span>
                    {ver.rolledBack && (
                      <span className="mono" style={{ fontSize: '9.5px', color: '#fca5a5' }}>
                        ROLLED BACK
                      </span>
                    )}
                  </div>
                  <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Checksum: {ver.checksum} · Created: {ver.createdIds.length} · Updated:{' '}
                    {ver.updatedIds.length} · Ephemeris Tables: {ver.horizonsBodiesUpdated.length}
                  </div>
                  <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {ver.citation}
                  </div>
                </div>

                {ver.revisionNumber > 0 && !ver.rolledBack && (
                  <button
                    type="button"
                    className="hud-icon-btn"
                    onClick={() => {
                      const ok = rollbackDatasetVersion(ver.versionId);
                      setStatusBanner({
                        kind: ok ? 'info' : 'err',
                        text: ok
                          ? `Rolled back Revision #${ver.revisionNumber} (${ver.datasetName}). Catalog restored.`
                          : 'Unable to roll back version.',
                      });
                    }}
                  >
                    <RotateCcw size={12} />
                    <span>Rollback</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
