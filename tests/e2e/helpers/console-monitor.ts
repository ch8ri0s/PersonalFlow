// tests/e2e/helpers/console-monitor.ts

import { Page, expect } from '@playwright/test';
import type { ConsoleEntry } from './types';

/**
 * Monitors renderer console for errors and warnings.
 * Attach to a Page immediately after obtaining it — console events
 * fire only while the listener is registered.
 */
export class ConsoleMonitor {
  private entries: ConsoleEntry[] = [];

  constructor(private readonly page: Page) {
    this.page.on('console', (msg) => {
      const entry: ConsoleEntry = {
        text: msg.text(),
        type: msg.type() as ConsoleEntry['type'],
        location: msg.location(),
        timestamp: Date.now(),
      };
      this.entries.push(entry);
    });

    this.page.on('pageerror', (error) => {
      this.entries.push({
        text: error.message,
        type: 'error',
        stack: error.stack ?? undefined,
        timestamp: Date.now(),
      });
    });
  }

  /** All captured errors (console.error + uncaught exceptions). */
  get errors(): ConsoleEntry[] {
    return this.entries.filter((e) => e.type === 'error');
  }

  /** All captured warnings. */
  get warnings(): ConsoleEntry[] {
    return this.entries.filter((e) => e.type === 'warning');
  }

  /** All captured entries (any type). */
  get all(): ConsoleEntry[] {
    return [...this.entries];
  }

  /** Errors that appeared after the given timestamp. */
  getErrorsSince(timestamp: number): ConsoleEntry[] {
    return this.errors.filter((e) => e.timestamp > timestamp);
  }

  /**
   * Assert that no unexpected console errors were logged.
   * Pass `ignorePatterns` to suppress known noise (e.g. React DevTools).
   */
  assertNoErrors(ignorePatterns: RegExp[] = []): void {
    const unexpected = this.errors.filter(
      (e) => !ignorePatterns.some((p) => p.test(e.text))
    );
    if (unexpected.length > 0) {
      const summary = unexpected
        .map((e) => `  [${new Date(e.timestamp).toISOString()}] ${e.text}`)
        .join('\n');
      expect(
        unexpected,
        `Expected no console errors, but found ${unexpected.length}:\n${summary}`
      ).toHaveLength(0);
    }
  }

  /** Reset captured entries (useful between tests sharing a page). */
  clear(): void {
    this.entries.length = 0;
  }

  /** Format errors for inclusion in a defect report. */
  formatErrors(): string {
    return this.errors
      .map((e) => {
        let line = `[${new Date(e.timestamp).toISOString()}] ${e.text}`;
        if (e.stack) line += `\n${e.stack}`;
        return line;
      })
      .join('\n\n');
  }
}
