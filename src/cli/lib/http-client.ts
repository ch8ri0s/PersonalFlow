// SPDX-License-Identifier: EUPL-1.2
/**
 * HTTP client for connected mode — forwards CLI commands to the running Electron app.
 *
 * Note: In v1, connected mode is a stub that falls back to standalone.
 * The Electron app does not yet expose workflow endpoints for CLI use.
 * This file provides the interface so the entry point can be wired up
 * and connected mode can be implemented in a future version.
 */

export interface HttpClientOptions {
  port?: number;
  timeoutMs?: number;
}

/**
 * Placeholder for connected mode HTTP client.
 * Returns null — callers should fall back to standalone mode.
 */
export function createHttpClient(_options: HttpClientOptions = {}): null {
  // v1: connected mode detection works, but command proxying
  // requires new HTTP endpoints on the Electron app.
  // For now, all commands use standalone mode.
  return null;
}
