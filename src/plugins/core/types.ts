// SPDX-License-Identifier: EUPL-1.2
/**
 * General-purpose Plugin System Types
 *
 * Defines the contract that all PersonalFLOW plugins must implement.
 * Inspired by the MCP plugin system (src/mcp/types.ts) but decoupled
 * from MCP-specific concerns.
 *
 * @see docs/architecture-decisions/plugin-architecture-analysis.md
 */

import type { ServiceContainer, ServiceKey } from '../../mcp/types';

/**
 * Plugin lifecycle interface.
 *
 * Every PersonalFLOW plugin (Network, Gmail, Apple Contacts, etc.)
 * implements this interface. The PluginRegistry manages discovery,
 * initialization order, and shutdown.
 */
export interface IPlugin {
  /** Unique plugin identifier (e.g., "network", "gmail", "apple-contacts"). */
  readonly name: string;

  /** Semver version string. */
  readonly version: string;

  /** Human-readable description for UI/logs. */
  readonly description: string;

  /** Service keys this plugin requires from the core. */
  readonly requiredServices: readonly ServiceKey[];

  /** IPC channel prefixes this plugin registers (e.g., ["kg:network:"]). */
  readonly channels: readonly string[];

  /** Initialize the plugin with the core service container. */
  initialize(services: ServiceContainer): Promise<void>;

  /** Register IPC handlers, start background tasks, etc. */
  activate(): Promise<void>;

  /** Health check — returns ok:true if the plugin is functional. */
  healthCheck(): Promise<{ ok: boolean; message?: string }>;

  /** Graceful shutdown — cleanup resources, stop timers. */
  shutdown(): Promise<void>;
}

/** Plugin metadata extracted from the plugin instance. */
export interface PluginMetadata {
  name: string;
  version: string;
  description: string;
  requiredServices: readonly ServiceKey[];
  channels: readonly string[];
  status: PluginStatus;
}

export type PluginStatus =
  | 'registered'
  | 'initializing'
  | 'active'
  | 'error'
  | 'shutdown';
