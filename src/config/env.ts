import type { CanonicalScaleMode } from '../types/astronomy';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

export interface AppEnvironmentConfig {
  appTitle: string;
  basePath: string;
  horizonsApiBase: string;
  horizonsTimeoutMs: number;
  logLevel: LogLevel;
  enableWebGpuProbe: boolean;
  textureCacheMaxBytes: number;
  defaultScaleMode: CanonicalScaleMode;
  isDev: boolean;
  isProd: boolean;
}

const VALID_LOG_LEVELS = new Set<LogLevel>(['debug', 'info', 'warn', 'error', 'silent']);

function readEnvString(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : fallback;
}

function readEnvInt(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(Math.round(num), min), max);
}

function readEnvBool(raw: unknown, fallback: boolean): boolean {
  if (typeof raw !== 'string') return fallback;
  const norm = raw.trim().toLowerCase();
  if (norm === 'true' || norm === '1' || norm === 'yes') return true;
  if (norm === 'false' || norm === '0' || norm === 'no') return false;
  return fallback;
}

function readScaleMode(raw: unknown, fallback: CanonicalScaleMode): CanonicalScaleMode {
  if (raw === 'true_scale' || raw === 'educational' || raw === 'compressed') {
    return raw;
  }
  return fallback;
}

/**
 * Loads validated environment configuration from Vite `import.meta.env`
 * with strict bounds clamping and zero required secrets.
 */
export function resolveEnvironmentConfig(
  metaEnv: Record<string, unknown> = (import.meta.env ?? {}) as Record<string, unknown>,
): AppEnvironmentConfig {
  const rawLevel = typeof metaEnv.VITE_LOG_LEVEL === 'string' ? metaEnv.VITE_LOG_LEVEL.trim().toLowerCase() : '';
  const isDev = Boolean(metaEnv.DEV);
  const logLevel: LogLevel = VALID_LOG_LEVELS.has(rawLevel as LogLevel)
    ? (rawLevel as LogLevel)
    : isDev
      ? 'info'
      : 'warn';

  const maxMb = readEnvInt(metaEnv.VITE_TEXTURE_CACHE_MAX_MB, 64, 16, 512);

  return {
    appTitle: readEnvString(metaEnv.VITE_APP_TITLE, 'AETHER // Eyes on the Solar System'),
    basePath: readEnvString(metaEnv.VITE_BASE_PATH, './'),
    horizonsApiBase: readEnvString(
      metaEnv.VITE_HORIZONS_API_BASE,
      'https://ssd.jpl.nasa.gov/api/horizons.api',
    ),
    horizonsTimeoutMs: readEnvInt(metaEnv.VITE_HORIZONS_TIMEOUT_MS, 12_000, 1_000, 60_000),
    logLevel,
    enableWebGpuProbe: readEnvBool(metaEnv.VITE_ENABLE_WEBGPU_PROBE, true),
    textureCacheMaxBytes: maxMb * 1024 * 1024,
    defaultScaleMode: readScaleMode(metaEnv.VITE_DEFAULT_SCALE_MODE, 'compressed'),
    isDev,
    isProd: Boolean(metaEnv.PROD),
  };
}

export const APP_ENV = resolveEnvironmentConfig();
