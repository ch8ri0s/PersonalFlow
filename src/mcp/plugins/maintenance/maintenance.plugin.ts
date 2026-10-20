// SPDX-License-Identifier: EUPL-1.2
/**
 * Maintenance Plugin — the weekly-review prompt.
 *
 * Since Story 69.3 `find-duplicates`, `crm-summary` and `gap-analysis` are
 * agent-catalog entries (`src/mcp/catalog/entries/maintenance.ts`). There is
 * no merge tool: merging happens in the app's duplicate review (AD-23); the
 * later `propose-merge` (77.7) queues one for review.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MCPPlugin } from '../../types';

import { registerWeeklyReview } from './prompts/weeklyReview';

export class MaintenancePlugin implements MCPPlugin {
  readonly name = 'maintenance';
  readonly version = '0.1.0';

  register(server: McpServer): void {
    registerWeeklyReview(server);
  }
}
