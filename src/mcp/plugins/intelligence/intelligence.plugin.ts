// SPDX-License-Identifier: EUPL-1.2
/**
 * Intelligence Plugin — synthesized, cited answers over the contact graph.
 * Tools: think
 * Story 32.7
 *
 * Requires `searchService` (retrieval) and `synthesisProvider` (headless Ollama
 * synthesis). When `synthesisProvider` is absent — e.g. headlessInit could not
 * construct one — the plugin loader skips this plugin entirely (FR60c graceful
 * degradation) and `tools/list` simply omits `think`.
 *
 * Extension point: Story 32.8 registers a `gap-analysis` tool on this same
 * plugin (delegating to Epic 49 InsightsService.gapAnalysis).
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BasePlugin } from '../base.plugin';
import type { ServiceKey } from '../../types';

import { registerThink } from './tools/think';

export class IntelligencePlugin extends BasePlugin {
  readonly name = 'intelligence';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [
    'searchService',
    'synthesisProvider',
  ];

  register(server: McpServer): void {
    registerThink(server, this.services);
    // Story 32.8: registerGapAnalysis(server, this.services);
  }
}
