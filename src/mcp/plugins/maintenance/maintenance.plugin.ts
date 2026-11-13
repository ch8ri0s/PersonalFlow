// SPDX-License-Identifier: EUPL-1.2
/**
 * Maintenance Plugin — the weekly-review prompt.
 * Prompts: weekly-review
 *
 * Its tools (find-duplicates, crm-summary, gap-analysis) are defined in the
 * agent catalog (`src/mcp/catalog/`) and registered by `registerCatalog`;
 * their handlers live in `./tools/`. Story 32.4 + 30.5 + 32.8 + 69.3
 *
 * merge-contacts is retired: no merge is reachable from a host, and a call to
 * it is refused with NOT_AVAILABLE_TO_HOSTS. Duplicates are merged in the app.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BasePlugin } from '../base.plugin';
import type { ServiceKey } from '../../types';

import { registerWeeklyReview } from './prompts/weeklyReview';

export class MaintenancePlugin extends BasePlugin {
  readonly name = 'maintenance';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [];

  register(server: McpServer): void {
    registerWeeklyReview(server);
  }
}
