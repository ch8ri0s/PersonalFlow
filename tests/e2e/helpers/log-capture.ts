// tests/e2e/helpers/log-capture.ts

import { ElectronApplication } from '@playwright/test';

interface LogLine {
  text: string;
  stream: 'stdout' | 'stderr';
  timestamp: number;
}

const SQLITE_ERROR_PATTERN =
  /SQLITE_(?:BUSY|LOCKED|NOTADB|CORRUPT|CANTOPEN|IOERR)/;
const UNHANDLED_PATTERN =
  /(?:Unhandled rejection|unhandledRejection|UnhandledPromiseRejection)/i;

/**
 * Captures stdout/stderr from the Electron main process.
 * Must be attached before the app starts doing work.
 */
export class LogCapture {
  private lines: LogLine[] = [];

  constructor(electronApp: ElectronApplication) {
    const proc = electronApp.process();

    proc.stdout?.on('data', (data: Buffer) => {
      const text = data.toString().trim();
      if (text) {
        this.lines.push({ text, stream: 'stdout', timestamp: Date.now() });
      }
    });

    proc.stderr?.on('data', (data: Buffer) => {
      const text = data.toString().trim();
      if (text) {
        this.lines.push({ text, stream: 'stderr', timestamp: Date.now() });
      }
    });
  }

  /** All captured log lines. */
  get all(): LogLine[] {
    return [...this.lines];
  }

  /** Lines from stderr only. */
  get stderr(): LogLine[] {
    return this.lines.filter((l) => l.stream === 'stderr');
  }

  /** Lines matching SQLite error patterns. */
  get sqliteErrors(): LogLine[] {
    return this.lines.filter((l) => SQLITE_ERROR_PATTERN.test(l.text));
  }

  /** Lines matching unhandled rejection patterns. */
  get unhandledRejections(): LogLine[] {
    return this.lines.filter((l) => UNHANDLED_PATTERN.test(l.text));
  }

  /**
   * Assert no fatal errors in main process (SQLITE_NOTADB, unhandled rejections).
   */
  assertNoFatalErrors(): void {
    const fatal = this.lines.filter(
      (l) =>
        /SQLITE_NOTADB|SQLITE_CORRUPT/.test(l.text) ||
        UNHANDLED_PATTERN.test(l.text)
    );
    if (fatal.length > 0) {
      const summary = fatal.map((l) => `  [${l.stream}] ${l.text}`).join('\n');
      throw new Error(`Fatal main process errors detected:\n${summary}`);
    }
  }

  /** Get the last N lines around a timestamp (for defect evidence). */
  getLinesAround(timestamp: number, windowMs = 5000, maxLines = 50): string {
    const start = timestamp - windowMs;
    const end = timestamp + windowMs;
    return this.lines
      .filter((l) => l.timestamp >= start && l.timestamp <= end)
      .slice(-maxLines)
      .map((l) => `[${l.stream}] ${l.text}`)
      .join('\n');
  }

  clear(): void {
    this.lines.length = 0;
  }
}
