// SPDX-License-Identifier: EUPL-1.2
/**
 * Base Plugin — abstract class implementing MCPPlugin lifecycle.
 * Story 32.1
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type {
  MCPPlugin,
  ServiceContainer,
  ServiceKey,
  ToolGate,
} from '../types';

export abstract class BasePlugin implements MCPPlugin {
  abstract readonly name: string;
  abstract readonly version: string;
  abstract readonly requiredServices: readonly ServiceKey[];

  protected services!: ServiceContainer;
  private initialized = false;

  async initialize(services: ServiceContainer): Promise<void> {
    this.services = services;
    this.initialized = true;
  }

  abstract register(server: McpServer, gate: ToolGate): void;

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    if (!this.initialized) {
      return { ok: false, message: `${this.name} plugin not initialized` };
    }
    return { ok: true };
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
  }
}
