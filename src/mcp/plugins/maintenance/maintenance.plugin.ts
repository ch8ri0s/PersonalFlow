// SPDX-License-Identifier: EUPL-1.2
/**
 * Maintenance Plugin — Duplicates and CRM summary.
 * Tools: find-duplicates, crm-summary
 * Prompts: weekly-review
 * Story 32.4 + 30.5
 *
 * merge-contacts was unregistered: it passed `{ winner_id, loser_id }` to
 * EntityMergeService.mergeEntities, which reads `primary_entity_id` /
 * `duplicate_entity_ids`, so every call failed. Its replacement is a
 * propose-merge tool that queues the merge for review in the app.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BasePlugin } from '../base.plugin';
import type { ServiceKey, ToolGate } from '../../types';

import { registerFindDuplicates } from './tools/findDuplicates';
import { registerCrmSummary } from './tools/crmSummary';
import { registerWeeklyReview } from './prompts/weeklyReview';

export class MaintenancePlugin extends BasePlugin {
  readonly name = 'maintenance';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [
    'entityService',
    'relationshipService',
    'duplicateDetectionService',
    'db',
  ];

  register(server: McpServer, gate: ToolGate): void {
    if (gate.allows('read')) {
      registerFindDuplicates(server, this.services);
      registerCrmSummary(server, this.services);
    }

    // Prompts are ungated — they only produce text
    registerWeeklyReview(server);
  }
}
