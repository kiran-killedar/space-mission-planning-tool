import {
  classifyTimeMode,
  computeAstronomicalTimeSnapshot,
  epochMsToJdUtc,
  jdUtcToEpochMs,
  type AstronomicalTimeSnapshot,
  type TimeMode,
} from './timeEngine';

export interface SimulationClockConfig {
  initialEpochMs?: number;
  initialMode?: TimeMode;
  initialTimeScale?: number;
  initialDirection?: 1 | -1;
  initialPlaying?: boolean;
  nowProvider?: () => number;
}

/**
 * Authoritative scientific simulation clock driving all celestial mechanics,
 * secular orbital propagation, planetary spin angles, and HUD time telemetry.
 */
export class SimulationClock {
  private epochMs: number;
  private timeMode: TimeMode;
  private isPlaying: boolean;
  private timeScale: number;
  private timeDirection: 1 | -1;
  private isLiveLocked: boolean;
  private readonly nowProvider: () => number;

  constructor(config: SimulationClockConfig = {}) {
    this.nowProvider = config.nowProvider ?? (() => Date.now());
    const now = this.nowProvider();
    this.timeMode = config.initialMode ?? 'current';
    this.isLiveLocked = this.timeMode === 'current';
    this.epochMs = this.isLiveLocked ? now : (config.initialEpochMs ?? now);
    this.isPlaying = config.initialPlaying ?? true;
    this.timeScale = Math.max(1, config.initialTimeScale ?? 1);
    this.timeDirection = config.initialDirection ?? 1;
  }

  public getEpochMs(): number {
    return this.epochMs;
  }

  public getMode(): TimeMode {
    return this.timeMode;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getTimeScale(): number {
    return this.timeScale;
  }

  public getTimeDirection(): 1 | -1 {
    return this.timeDirection;
  }

  public isLive(): boolean {
    return this.isLiveLocked;
  }

  public getSnapshot(): AstronomicalTimeSnapshot {
    return computeAstronomicalTimeSnapshot(this.epochMs);
  }

  /**
   * Locks clock to real-time UTC wall clock (Current Time Mode).
   */
  public syncToCurrentTime(): void {
    this.epochMs = this.nowProvider();
    this.timeScale = 1;
    this.timeDirection = 1;
    this.isPlaying = true;
    this.isLiveLocked = true;
    this.timeMode = 'current';
  }

  /**
   * Jumps to an explicit UTC epoch (in ms) and automatically updates mode
   * (Historical vs Current vs Future Forecasting).
   */
  public setEpochMs(epochMs: number): void {
    this.epochMs = epochMs;
    this.isLiveLocked = false;
    this.timeMode = classifyTimeMode(epochMs, this.nowProvider(), false);
  }

  /**
   * Jumps to a specific Julian Date (UTC).
   */
  public setJulianDateUtc(jdUtc: number): void {
    this.setEpochMs(jdUtcToEpochMs(jdUtc));
  }

  public setPlaying(playing: boolean): void {
    this.isPlaying = playing;
    if (!playing) {
      this.isLiveLocked = false;
      this.timeMode = classifyTimeMode(this.epochMs, this.nowProvider(), false);
    } else if (
      this.timeScale === 1 &&
      this.timeDirection === 1 &&
      Math.abs(this.epochMs - this.nowProvider()) <= 5_000
    ) {
      this.isLiveLocked = true;
      this.timeMode = 'current';
    }
  }

  public setTimeScale(secondsPerSecond: number): void {
    this.timeScale = Math.max(1, secondsPerSecond);
    if (this.timeScale > 1.05) {
      this.isLiveLocked = false;
      this.timeMode = classifyTimeMode(this.epochMs, this.nowProvider(), false);
    }
  }

  public setTimeDirection(dir: 1 | -1): void {
    this.timeDirection = dir;
    if (dir < 0) {
      this.isLiveLocked = false;
      this.timeMode = classifyTimeMode(this.epochMs, this.nowProvider(), false);
    }
  }

  /**
   * Advances simulation time by a real-world frame delta (in seconds).
   */
  public tick(deltaRealSeconds: number): number {
    if (!this.isPlaying) {
      return this.epochMs;
    }

    const now = this.nowProvider();
    if (this.isLiveLocked && this.timeScale === 1 && this.timeDirection === 1) {
      this.epochMs = now;
      this.timeMode = 'current';
      return this.epochMs;
    }

    if (deltaRealSeconds <= 0) {
      return this.epochMs;
    }

    const clampedDelta = Math.min(deltaRealSeconds, 0.25);
    this.epochMs += clampedDelta * this.timeScale * this.timeDirection * 1_000;
    this.timeMode = classifyTimeMode(this.epochMs, now, false);
    return this.epochMs;
  }

  /**
   * Steps simulation epoch instantaneously by a signed delta in seconds
   * (useful for timeline step controls).
   */
  public stepBySeconds(deltaSimSeconds: number): number {
    this.setEpochMs(this.epochMs + deltaSimSeconds * 1_000);
    return this.epochMs;
  }

  public getJulianDateUtc(): number {
    return epochMsToJdUtc(this.epochMs);
  }
}
