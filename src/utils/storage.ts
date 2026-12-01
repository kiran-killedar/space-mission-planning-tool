import { logger } from './logger';

const STORAGE_PREFIX = 'aether.v1.';

/**
 * Safely reads and JSON-parses a key from localStorage, returning `fallback`
 * cleanly if storage is unavailable (private browsing / SSR / corrupt JSON).
 */
export function safeStorageGet<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return fallback;
    }
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    logger.warn('storage', `Failed reading key "${key}"`, {
      error: err instanceof Error ? err.message : String(err),
    });
    return fallback;
  }
}

/**
 * Safely serializes and stores a value into localStorage with payload size
 * bounds and graceful QuotaExceededError / SecurityError handling.
 */
export function safeStorageSet<T>(key: string, value: T, maxBytes = 256_000): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    const encoded = JSON.stringify(value);
    if (encoded.length > maxBytes) {
      logger.warn('storage', `Refusing oversized payload for "${key}"`, {
        bytes: encoded.length,
        maxBytes,
      });
      return false;
    }
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, encoded);
    return true;
  } catch (err) {
    logger.warn('storage', `Failed writing key "${key}"`, {
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/**
 * Safely removes a namespaced key from localStorage.
 */
export function safeStorageRemove(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
    }
  } catch {
    // Ignore storage access restriction errors during cleanup
  }
}
