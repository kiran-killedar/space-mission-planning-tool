import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarEpochModal } from '../CalendarEpochModal';
import { CameraControlModal } from '../CameraControlModal';
import { CustomPlanetModal } from '../CustomPlanetModal';
import { DataUpdatesModal } from '../DataUpdatesModal';
import { InspectorPanel } from '../InspectorPanel';
import { LayersPanel } from '../LayersPanel';
import { MissionControlModal } from '../MissionControlModal';
import { MoonExplorerModal } from '../MoonExplorerModal';
import { ObjectDiscoveryModal } from '../ObjectDiscoveryModal';
import { SystemOutliner } from '../SystemOutliner';
import { TimeControlDock } from '../TimeControlDock';
import { TopTelemetryBar } from '../TopTelemetryBar';
import { ValidationDashboardModal } from '../ValidationDashboardModal';
import { useSimulationStore } from '../../state/simulationStore';

describe('NASA Eyes HUD & Simulation Time Engine Integration', () => {
  beforeEach(() => {
    useSimulationStore.getState().jumpToNow();
    useSimulationStore.setState({
      selectedBodyId: 'earth',
      activePresetId: 'solar-overview',
      activeClassFilter: 'ALL',
      scaleMode: 'compressed',
      isOutlinerOpen: true,
      isInspectorOpen: true,
      isCustomPlanetOpen: false,
      isMoonExplorerOpen: false,
      isMissionControlOpen: false,
      missionFilterType: 'ALL',
      isDiscoveryOpen: false,
      discoveryCategory: 'all',
      discoverySearchField: 'all',
      isDataUpdatesOpen: false,
      isCameraSuiteOpen: false,
      isLayersOpen: false,
      isScientificValidationOpen: false,
      scientificValidationReport: null,
      cameraMode: 'orbit',
      focusTrackingEnabled: true,
      isCalendarOpen: false,
      searchQuery: '',
    });
  });

  it('displays selected body telemetry, filters small bodies, and searches by designation', async () => {
    render(
      <>
        <TopTelemetryBar />
        <SystemOutliner />
        <InspectorPanel />
        <LayersPanel />
      </>,
    );

    expect(screen.getByRole('heading', { name: 'Earth' })).toBeInTheDocument();
    expect(screen.getByText(/12,742 km/)).toBeInTheDocument();
    expect(screen.getByText(/Rotation, Seasons & Illumination/i)).toBeInTheDocument();
    expect(screen.getByText(/JPL-STANDISH-2A/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'SSB Barycenter' }));
    expect(useSimulationStore.getState().coordinateOrigin).toBe('barycentric');

    fireEvent.click(screen.getByRole('button', { name: 'J2000' }));
    expect(useSimulationStore.getState().referenceFrame).toBe('J2000');

    // Open Layers panel and activate Full Scientific View to lazy-load Asteroids, Dwarfs & Moons
    fireEvent.click(screen.getByRole('button', { name: 'Open Layers Panel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Full Scientific View' }));
    const trojanBtn = await screen.findByRole(
      'button',
      { name: /Trojans \(/i },
      { timeout: 5_000 },
    );

    // Filter outliner by Trojan Asteroids and select (588) Achilles
    fireEvent.click(trojanBtn);
    fireEvent.click(screen.getByRole('button', { name: /Select \(588\) Achilles/i }));
    expect(useSimulationStore.getState().selectedBodyId).toBe('achilles');
    expect(screen.getByText('Trojan Node')).toBeInTheDocument();

    // Search by MPC designation '2004 MN4' -> select (99942) Apophis PHA
    const searchInput = screen.getByLabelText('Search celestial bodies');
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: '2004 MN4' } });
    fireEvent.mouseDown(screen.getByText('(99942) Apophis'));
    expect(useSimulationStore.getState().selectedBodyId).toBe('apophis');
    expect(screen.getByText(/PHA \(MOID ≤ 0\.05 AU\)/i)).toBeInTheDocument();

    // Reset filter to All and verify Moon metadata
    fireEvent.click(screen.getByRole('button', { name: /^All \(/i }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Select Moon' }, { timeout: 5_000 }),
    );
    expect(useSimulationStore.getState().selectedBodyId).toBe('moon');
    expect(screen.getByRole('heading', { name: 'Moon' })).toBeInTheDocument();
    expect(screen.getByText(/ELP2000-SERIES/i)).toBeInTheDocument();
    expect(screen.getByText(/Tranquility Base \(Apollo 11\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Discovery Metadata/i)).toBeInTheDocument();
    expect(screen.getByText(/Scientific References/i)).toBeInTheDocument();
  }, 15_000);

  it('streams large small-body catalogs asynchronously from SystemOutliner', async () => {
    render(<SystemOutliner />);
    fireEvent.click(screen.getByRole('button', { name: /\+2,500 Bodies/i }));
    await waitFor(
      () => {
        expect(useSimulationStore.getState().totalCatalogCount).toBeGreaterThan(2500);
      },
      { timeout: 10_000 },
    );
  });

  it('switches camera presets and scale modes from TopTelemetryBar', () => {
    render(<TopTelemetryBar />);

    fireEvent.click(screen.getByRole('button', { name: 'Saturn' }));
    expect(useSimulationStore.getState().activePresetId).toBe('saturn-rings');
    expect(useSimulationStore.getState().selectedBodyId).toBe('saturn');

    fireEvent.click(screen.getByRole('button', { name: 'True Scale' }));
    expect(useSimulationStore.getState().scaleMode).toBe('true_scale');

    fireEvent.click(screen.getByRole('button', { name: 'Educational' }));
    expect(useSimulationStore.getState().scaleMode).toBe('educational');

    fireEvent.click(screen.getByRole('button', { name: 'Compressed Orbit' }));
    expect(useSimulationStore.getState().scaleMode).toBe('compressed');
  });

  it('controls time modes, speed presets (seconds to centuries), timeline steps, and zoom', () => {
    const zoomIn = vi.fn();
    const zoomOut = vi.fn();
    render(
      <>
        <TimeControlDock onZoomIn={zoomIn} onZoomOut={zoomOut} />
        <CalendarEpochModal />
      </>,
    );

    // Switch to Historical & Future modes
    fireEvent.click(screen.getByRole('button', { name: 'HIST' }));
    expect(useSimulationStore.getState().timeMode).toBe('historical');

    fireEvent.click(screen.getByRole('button', { name: 'FUTURE' }));
    expect(useSimulationStore.getState().timeMode).toBe('future');

    // Select 1 century/s preset
    fireEvent.change(screen.getByLabelText('Simulation speed preset'), {
      target: { value: '100y' },
    });
    expect(useSimulationStore.getState().timeScale).toBe(3_155_760_000);

    // Pause and reverse
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(useSimulationStore.getState().isPlaying).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Reverse Time' }));
    expect(useSimulationStore.getState().timeDirection).toBe(-1);

    // Open UTC Calendar and jump to Apollo 11 milestone
    fireEvent.click(screen.getByRole('button', { name: 'Calendar Controls' }));
    expect(
      screen.getByRole('dialog', { name: /Astronomical UTC Calendar/i }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Apollo 11 Lunar Landing/i }));
    expect(useSimulationStore.getState().timeMode).toBe('historical');
    expect(useSimulationStore.getState().selectedBodyId).toBe('moon');

    // Sync back to LIVE UTC
    fireEvent.click(screen.getByRole('button', { name: 'LIVE' }));
    expect(useSimulationStore.getState().timeMode).toBe('current');

    // Zoom controls
    fireEvent.click(screen.getByRole('button', { name: 'Zoom In' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom Out' }));
    expect(zoomIn).toHaveBeenCalledTimes(1);
    expect(zoomOut).toHaveBeenCalledTimes(1);
  });

  it('synthesizes a future planetary body via CustomPlanetModal', () => {
    useSimulationStore.setState({ isCustomPlanetOpen: true });
    render(<CustomPlanetModal />);

    const nameInput = screen.getByLabelText(/Designation \/ Name/i);
    fireEvent.change(nameInput, { target: { value: 'Proxima Centauri d' } });
    fireEvent.click(screen.getByRole('button', { name: /Inject & Focus World/i }));

    const state = useSimulationStore.getState();
    const added = state.bodies.find((b) => b.name === 'Proxima Centauri d');
    expect(added).toBeDefined();
    expect(state.selectedBodyId).toBe(added?.id);
    expect(state.isCustomPlanetOpen).toBe(false);
  });

  it('explores planetary moons and registers a future moon via MoonExplorerModal', async () => {
    await act(async () => {
      await useSimulationStore.getState().setLayerEnabled('dwarfPlanets', true);
    });
    render(
      <>
        <TopTelemetryBar />
        <MoonExplorerModal />
        <InspectorPanel />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open Moon Explorer' }));
    expect(
      screen.getByRole('dialog', { name: /Planetary Satellite System Explorer/i }),
    ).toBeInTheDocument();

    const plutoTab = await screen.findByRole(
      'tab',
      { name: /Pluto \(5\)/i },
      { timeout: 5_000 },
    );
    fireEvent.click(plutoTab);
    expect(screen.getByText('Charon')).toBeInTheDocument();
    expect(screen.getByText('Hydra')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Register Future Moon/i }));
    fireEvent.change(screen.getByLabelText(/Moon Name/i), {
      target: { value: 'S/2026 P 6' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Inject & Fly To Moon/i }));

    const state = useSimulationStore.getState();
    const newMoon = state.bodies.find((b) => b.name === 'S/2026 P 6');
    expect(newMoon).toBeDefined();
    expect(newMoon?.parentId).toBe('pluto');
    expect(state.selectedBodyId).toBe(newMoon?.id);
    expect(screen.getByText('Planetary Satellite Dynamics')).toBeInTheDocument();
  });

  it('filters spacecraft classes, deploys 24-sat GPS constellation, and jumps to mission events', () => {
    render(
      <>
        <TopTelemetryBar />
        <MissionControlModal />
        <InspectorPanel />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open Mission Control' }));
    expect(
      screen.getByRole('dialog', {
        name: /Spacecraft & Artificial Satellite Mission Control/i,
      }),
    ).toBeInTheDocument();

    // Deploy full 24-satellite GPS III Walker constellation
    fireEvent.click(screen.getByRole('button', { name: /Deploy 24-Sat GPS III Walker/i }));
    const gpsCount = useSimulationStore
      .getState()
      .bodies.filter((b) => b.mission?.missionType === 'Navigation Constellation').length;
    expect(gpsCount).toBe(24);

    // Filter to Deep Space Probes and jump to Voyager 1 Saturn Flyby event
    fireEvent.click(screen.getByRole('tab', { name: /Deep Space \(/i }));
    expect(screen.getByText('Voyager 1')).toBeInTheDocument();

    const jumpButtons = screen.getAllByRole('button', { name: 'Jump to Event' });
    expect(jumpButtons.length).toBeGreaterThanOrEqual(3);
    // Voyager 1 is initially expanded; event[2] is 1980 Saturn Closest Approach
    fireEvent.click(jumpButtons[2]);

    const afterState = useSimulationStore.getState();
    expect(afterState.selectedBodyId).toBe('voyager-1');
    expect(afterState.timeMode).toBe('historical');
    expect(screen.getByText(/Mission Operations & Timeline/i)).toBeInTheDocument();
    expect(screen.getByText(/Titan IIIE \/ Centaur/i)).toBeInTheDocument();
  });

  it('discovers objects by catalog number, mission, and category filter with scientific metadata preview', () => {
    render(
      <>
        <TopTelemetryBar />
        <ObjectDiscoveryModal />
      </>,
    );

    // Autocomplete in TopTelemetryBar by NORAD catalog number
    const topSearch = screen.getByLabelText('Search celestial bodies');
    fireEvent.focus(topSearch);
    fireEvent.change(topSearch, { target: { value: 'NORAD:25544' } });
    expect(screen.getByText('International Space Station')).toBeInTheDocument();
    expect(screen.getByText(/CATALOG #/i)).toBeInTheDocument();
    expect(screen.getByText(/SCIENTIFIC PREVIEW/i)).toBeInTheDocument();

    // Open full Scientific Object Discovery System
    fireEvent.change(topSearch, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open Object Discovery' }));
    expect(
      screen.getByRole('dialog', { name: /Scientific Object Discovery System/i }),
    ).toBeInTheDocument();

    // Verify all 7 category filters exist and work
    for (const label of [
      /^Planets \(/,
      /^Dwarf Planets \(/,
      /^Moons \(/,
      /^Asteroids \(/,
      /^Comets \(/,
      /^Satellites \(/,
      /^Spacecraft \(/,
    ]) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }

    // Filter to Spacecraft & search by Mission Name "Mars 2020" / "Perseverance"
    fireEvent.click(screen.getByRole('tab', { name: /^Spacecraft \(/ }));
    const discSearch = screen.getByLabelText('Discovery catalog search input');
    fireEvent.change(discSearch, { target: { value: 'Jezero Crater' } });

    const previewPane = screen.getByLabelText('Scientific metadata preview');
    expect(previewPane).toHaveTextContent('Perseverance');
    expect(previewPane).toHaveTextContent('SCIENTIFIC METADATA PREVIEW // Rover');

    fireEvent.click(screen.getByRole('button', { name: /Focus & Track/i }));
    expect(useSimulationStore.getState().selectedBodyId).toBe('perseverance');
    expect(useSimulationStore.getState().isDiscoveryOpen).toBe(false);
  });

  it('ingests authoritative MPC dataset via DataUpdatesModal, tracks provenance, and supports rollback', async () => {
    await act(async () => {
      await useSimulationStore.getState().setLayerEnabled('asteroids', true);
    });
    render(
      <>
        <TopTelemetryBar />
        <DataUpdatesModal />
        <InspectorPanel />
      </>,
    );

    const initialSize = useSimulationStore.getState().totalCatalogCount;
    fireEvent.click(screen.getByRole('button', { name: 'Open Data Updates' }));
    expect(
      screen.getByRole('dialog', { name: /Dynamic Astronomical Data Update System/i }),
    ).toBeInTheDocument();

    // Filter to MPC feed, dry-run validate, then ingest
    fireEvent.click(screen.getByRole('button', { name: 'MPC' }));
    fireEvent.click(screen.getByRole('button', { name: 'Validate' }));
    expect(screen.getByText(/VALIDATION: PASSED/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ingest Dataset' }));
    expect(useSimulationStore.getState().totalCatalogCount).toBe(initialSize + 1);

    // Select newly ingested 2024 YR4 and verify provenance card in InspectorPanel
    act(() => {
      useSimulationStore.getState().selectBody('2024-yr4', false);
    });
    expect(screen.getByRole('heading', { name: '2024 YR4' })).toBeInTheDocument();
    expect(screen.getByText(/Dataset Provenance & Version/i)).toBeInTheDocument();
    expect(screen.getByText(/MPC \/\/ v2026\.11\.1/i)).toBeInTheDocument();

    // Verify Version History tab & rollback restores original catalog size
    fireEvent.click(screen.getByRole('tab', { name: /Version History & Provenance/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Rollback' }));
    expect(useSimulationStore.getState().totalCatalogCount).toBe(initialSize);
  });

  it('switches camera modes, deploys Surface Observer, and manages Camera Bookmarks', () => {
    render(
      <>
        <TopTelemetryBar />
        <CameraControlModal />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open Camera Suite' }));
    expect(
      screen.getByRole('dialog', { name: /Astronomical Camera & Bookmark Suite/i }),
    ).toBeInTheDocument();

    // Switch through Follow Body, Free Camera & Focus Lock
    fireEvent.click(screen.getByRole('radio', { name: /Follow Body/i }));
    expect(useSimulationStore.getState().cameraMode).toBe('follow');

    fireEvent.click(screen.getByRole('radio', { name: /Free Camera/i }));
    expect(useSimulationStore.getState().cameraMode).toBe('free');

    fireEvent.click(screen.getByRole('button', { name: /Focus Lock ON/i }));
    expect(useSimulationStore.getState().focusTrackingEnabled).toBe(false);

    // Save a custom bookmark
    fireEvent.change(screen.getByLabelText('New camera bookmark name'), {
      target: { value: 'Deep Cruise Vantage' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Bookmark/i }));
    expect(screen.getByText('Deep Cruise Vantage')).toBeInTheDocument();

    // Engage Surface Observer quick preset
    fireEvent.click(screen.getByRole('button', { name: 'Mars: Jezero' }));
    expect(useSimulationStore.getState().cameraMode).toBe('surface');
    expect(useSimulationStore.getState().surfaceObserver.bodyId).toBe('mars');
    expect(useSimulationStore.getState().surfaceObserver.siteName).toBe('Jezero Crater');

    // Fly to curated bookmark & delete custom bookmark
    fireEvent.click(screen.getByRole('button', { name: 'Open Camera Suite' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete bookmark Deep Cruise Vantage' }));
    expect(screen.queryByText('Deep Cruise Vantage')).not.toBeInTheDocument();

    const flyToBtns = screen.getAllByRole('button', { name: 'Fly To' });
    fireEvent.click(flyToBtns[1]); // Saturn Ring-Plane Grazing
    expect(useSimulationStore.getState().selectedBodyId).toBe('saturn');
    expect(useSimulationStore.getState().cameraMode).toBe('orbit');
  });

  it('opens Scientific Validation Dashboard and displays reference, orbital, frame, and time checks', () => {
    render(
      <>
        <TopTelemetryBar />
        <ValidationDashboardModal />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open Scientific Validation' }));
    expect(
      screen.getByRole('dialog', { name: /Scientific Validation & Accuracy Dashboard/i }),
    ).toBeInTheDocument();

    expect(screen.getAllByText(/100\.0%/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('JPL DE440 (J2000.0 ECLIPJ2000)', { exact: false }).length).toBeGreaterThanOrEqual(8);

    fireEvent.click(screen.getByRole('tab', { name: /Orbital Error & Conservation Audit/i }));
    fireEvent.click(screen.getByRole('button', { name: /Show Anomalies Only/i }));
    expect(screen.getByText(/Zero orbital calculation anomalies detected/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /SPICE Coordinate Transformations/i }));
    expect(screen.getByText(/IAU Prime Meridian Solar Noon Alignment/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Astronomical Time Systems/i }));
    expect(screen.getByText(/Delta-T Polynomial Continuity/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Accuracy Report' }));
    expect(screen.getByText(/# AETHER Scientific Validation & Accuracy Report/i)).toBeInTheDocument();
  });

  it('supports mission-control HUD landmarks, local navigator filtering, and layer toggles', () => {
    render(
      <>
        <TopTelemetryBar />
        <SystemOutliner />
        <InspectorPanel />
        <TimeControlDock onZoomIn={vi.fn()} onZoomOut={vi.fn()} />
      </>,
    );

    // Verify top-level landmarks & mission console strip
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Scientific consoles' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'System Navigator' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Telemetry Inspector' })).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();

    // Filter outliner locally by Saturn
    const navFilter = screen.getByLabelText('Filter navigator objects');
    fireEvent.change(navFilter, { target: { value: 'Saturn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Select Saturn' }));
    expect(useSimulationStore.getState().selectedBodyId).toBe('saturn');
    expect(screen.getByRole('heading', { name: 'Saturn' })).toBeInTheDocument();

    // Toggle Ecliptic Grid & Minor Belts layers from the bottom dock
    const initialEcliptic = useSimulationStore.getState().layers.eclipticGrid;
    const initialBelts = useSimulationStore.getState().layers.minorBelts;
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Ecliptic Grid' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Minor Belts' }));
    expect(useSimulationStore.getState().layers.eclipticGrid).toBe(!initialEcliptic);
    expect(useSimulationStore.getState().layers.minorBelts).toBe(!initialBelts);
  });
});
