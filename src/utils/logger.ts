import { APP_ENV, type LogLevel } from '../config/env';

export interface LogEntry {
  timestampIso: string;
  level: Exclude<LogLevel, 'silent'>;
  scope: string;
  message: string;
  context?: Record<string, unknown>;
}

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

const MAX_LOG_RING_SIZE = 200;

class StructuredLogger {
  private level: LogLevel;
  private readonly buffer: LogEntry[] = [];

  constructor(initialLevel: LogLevel = APP_ENV.logLevel) {
    this.level = initialLevel;
  }

  public setLevel(level: LogLevel): void {
    this.level = level;
  }

  public getLevel(): LogLevel {
    return this.level;
  }

  public getEntries(): readonly LogEntry[] {
    return this.buffer;
  }

  public clear(): void {
    this.buffer.length = 0;
  }

  private emit(
    level: Exclude<LogLevel, 'silent'>,
    scope: string,
    message: string,
    context?: Record<string, unknown>,
  ): void {
    const entry: LogEntry = {
      timestampIso: new Date().toISOString(),
      level,
      scope,
      message,
      context,
    };

    if (this.buffer.length >= MAX_LOG_RING_SIZE) {
      this.buffer.shift();
    }
    this.buffer.push(entry);

    if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[this.level]) {
      return;
    }

    const prefix = `[AETHER:${scope}] ${message}`;
    if (level === 'error') {
      console.error(prefix, context ?? '');
    } else if (level === 'warn') {
      console.warn(prefix, context ?? '');
    } else if (level === 'info') {
      console.info(prefix, context ?? '');
    } else {
      console.debug(prefix, context ?? '');
    }
  }

  public debug(scope: string, message: string, context?: Record<string, unknown>): void {
    this.emit('debug', scope, message, context);
  }

  public info(scope: string, message: string, context?: Record<string, unknown>): void {
    this.emit('info', scope, message, context);
  }

  public warn(scope: string, message: string, context?: Record<string, unknown>): void {
    this.emit('warn', scope, message, context);
  }

  public error(scope: string, message: string, context?: Record<string, unknown>): void {
    this.emit('error', scope, message, context);
  }
}

export const logger = new StructuredLogger();
