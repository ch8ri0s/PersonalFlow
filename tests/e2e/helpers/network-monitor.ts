// tests/e2e/helpers/network-monitor.ts

import { Page, Request, Response } from '@playwright/test';
import type { NetworkEntry } from './types';

/**
 * Monitors network requests for failures, slow responses, and 5xx errors.
 */
export class NetworkMonitor {
  private entries: NetworkEntry[] = [];
  private pending = new Map<string, { request: Request; startTime: number }>();

  constructor(private readonly page: Page) {
    this.page.on('request', (request) => {
      this.pending.set(request.url() + request.method(), {
        request,
        startTime: Date.now(),
      });
    });

    this.page.on('response', (response) => {
      this.recordResponse(response);
    });

    this.page.on('requestfailed', (request) => {
      const key = request.url() + request.method();
      const start = this.pending.get(key);
      this.pending.delete(key);
      this.entries.push({
        url: request.url(),
        method: request.method(),
        status: null,
        timing: start ? Date.now() - start.startTime : 0,
        failure: request.failure()?.errorText ?? 'Unknown failure',
        timestamp: Date.now(),
      });
    });
  }

  private recordResponse(response: Response): void {
    const request = response.request();
    const key = request.url() + request.method();
    const start = this.pending.get(key);
    this.pending.delete(key);

    this.entries.push({
      url: request.url(),
      method: request.method(),
      status: response.status(),
      timing: start ? Date.now() - start.startTime : 0,
      failure: null,
      timestamp: Date.now(),
    });
  }

  /** Requests that failed completely (no response). */
  get failures(): NetworkEntry[] {
    return this.entries.filter((e) => e.failure !== null);
  }

  /** Requests that returned 5xx status. */
  get serverErrors(): NetworkEntry[] {
    return this.entries.filter((e) => e.status !== null && e.status >= 500);
  }

  /** Requests that took longer than the threshold (default 3000ms). */
  getSlowRequests(thresholdMs = 3000): NetworkEntry[] {
    return this.entries.filter((e) => e.timing > thresholdMs);
  }

  /** All entries since a given timestamp. */
  getEntriesSince(timestamp: number): NetworkEntry[] {
    return this.entries.filter((e) => e.timestamp > timestamp);
  }

  /** Format failures for a defect report. */
  formatFailures(): string {
    const issues = [...this.failures, ...this.serverErrors];
    if (issues.length === 0) return '';
    return issues
      .map(
        (e) =>
          `[${new Date(e.timestamp).toISOString()}] ${e.method} ${e.url} -> ${e.status ?? 'FAILED'} (${e.timing}ms)${e.failure ? ` -- ${e.failure}` : ''}`
      )
      .join('\n');
  }

  clear(): void {
    this.entries.length = 0;
    this.pending.clear();
  }
}
