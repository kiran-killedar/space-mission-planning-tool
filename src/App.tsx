import { useCallback, useEffect, useRef } from 'react';
import { CAMERA_PRESETS } from './astronomy/cameraPresets';
import { CalendarEpochModal } from './components/CalendarEpochModal';
import { CameraControlModal } from './components/CameraControlModal';
import { CustomPlanetModal } from './components/CustomPlanetModal';
import { DataUpdatesModal } from './components/DataUpdatesModal';
import { InspectorPanel } from './components/InspectorPanel';
import { LabelOverlay } from './components/LabelOverlay';
import { MissionControlModal } from './components/MissionControlModal';
import { MoonExplorerModal } from './components/MoonExplorerModal';
import { ObjectDiscoveryModal } from './components/ObjectDiscoveryModal';
import { SystemOutliner } from './components/SystemOutliner';
import { TimeControlDock } from './components/TimeControlDock';
import { TopTelemetryBar } from './components/TopTelemetryBar';
import { ValidationDashboardModal } from './components/ValidationDashboardModal';
import { ViewportCanvas } from './components/ViewportCanvas';
import type { SpaceEngine } from './engine/SpaceEngine';
import { useSimulationStore } from './state/simulationStore';

export function App() {
  const engineRef = useRef<SpaceEngine | null>(null);

  const handleEngineReady = useCallback((engine: SpaceEngine | null) => {
    engineRef.current = engine;
  }, []);

  const handleZoomIn = useCallback(() => {
    engineRef.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    engineRef.current?.zoomOut();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA');
      if (isInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        useSimulationStore.getState().togglePlaying();
      } else if (e.key === '/') {
        e.preventDefault();
        const searchEl = document.querySelector<HTMLInputElement>(
          'input[aria-label="Search celestial bodies"]',
        );
        searchEl?.focus();
      } else if (e.key === '=' || e.key === '+') {
        engineRef.current?.zoomIn();
      } else if (e.key === '-' || e.key === '_') {
        engineRef.current?.zoomOut();
      } else if (e.key >= '1' && e.key <= '6') {
        const preset = CAMERA_PRESETS[Number(e.key) - 1];
        if (preset) {
          useSimulationStore.getState().triggerPreset(preset.id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <main className="hud-root">
      <ViewportCanvas onEngineReady={handleEngineReady} />
      <LabelOverlay />
      <TopTelemetryBar />
      <SystemOutliner />
      <InspectorPanel />
      <TimeControlDock onZoomIn={handleZoomIn} onZoomOut={handleZoomOut} />
      <CalendarEpochModal />
      <CustomPlanetModal />
      <MoonExplorerModal />
      <MissionControlModal />
      <ObjectDiscoveryModal />
      <DataUpdatesModal />
      <CameraControlModal />
      <ValidationDashboardModal />
    </main>
  );
}

export default App;
