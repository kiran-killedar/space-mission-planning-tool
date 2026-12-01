import { beforeEach, describe, expect, it } from 'vitest';
import { SimulationClock } from '../../astronomy/SimulationClock';
import { useSimulationStore } from '../simulationStore';

describe('Simulation Store & Clock Integration', () => {
  beforeEach(() => {
    const clock = new SimulationClock({
      initialMode: 'historical',
      initialEpochMs: 1_700_000_000_000,
      initialTimeScale: 100,
      initialDirection: 1,
      initialPlaying: true,
    });
    useSimulationStore.setState({
      clock,
      epochMs: clock.getEpochMs(),
      timeSnapshot: clock.getSnapshot(),
      timeMode: clock.getMode(),
      isLiveLocked: clock.isLive(),
      isPlaying: true,
      timeScale: 100,
      timeDirection: 1,
    });
  });

  it('advances epoch proportionally to timeScale and timeDirection', () => {
    const t0 = 1_700_000_000_000;
    useSimulationStore.getState().advanceEpoch(0.05);
    expect(useSimulationStore.getState().epochMs).toBe(t0 + 5_000);

    useSimulationStore.getState().setTimeDirection(-1);
    useSimulationStore.getState().advanceEpoch(0.05);
    expect(useSimulationStore.getState().epochMs).toBe(t0);
    expect(useSimulationStore.getState().timeSnapshot.jdTdb).toBeGreaterThan(0);
  });

  it('switches between historical, future, and current modes and applies century speeds', () => {
    useSimulationStore.getState().setTimeMode('future');
    expect(useSimulationStore.getState().timeMode).toBe('future');

    useSimulationStore.getState().applySpeedPreset('100y');
    expect(useSimulationStore.getState().timeScale).toBe(3_155_760_000);

    useSimulationStore.getState().setTimeMode('historical');
    expect(useSimulationStore.getState().timeMode).toBe('historical');

    useSimulationStore.getState().setTimeMode('current');
    expect(useSimulationStore.getState().timeMode).toBe('current');
    expect(useSimulationStore.getState().isLiveLocked).toBe(true);
    expect(useSimulationStore.getState().timeScale).toBe(1);
  });

  it('toggles scientific layers cleanly', () => {
    const initial = useSimulationStore.getState().layers.lunarHexGrid;
    useSimulationStore.getState().toggleLayer('lunarHexGrid');
    expect(useSimulationStore.getState().layers.lunarHexGrid).toBe(!initial);
  });
});
