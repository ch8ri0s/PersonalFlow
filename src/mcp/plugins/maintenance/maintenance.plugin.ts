// SPDX-License-Identifier: EUPL-1.2
/**
 * Maintenance Plugin — Duplicates, merge, and CRM summary.
 * Tools: find-duplicates, merge-contacts, crm-summary
 * Prompts: weekly-review
 * Story 32.4 + 30.5
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BasePlugin } from '../base.plugin';
import type { ServiceKey } from '../../types';

import { registerFindDuplicates } from './tools/findDuplicates';
import { registerMergeContacts } from './tools/mergeContacts';
import { registerCrmSummary } from './tools/crmSummary';
import { registerWeeklyReview } from './prompts/weeklyReview';

export class MaintenancePlugin extends BasePlugin {
  readonly name = 'maintenance';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [
    'entityService',
    'relationshipService',
    'duplicateDetectionService',
    'entityMergeService',
    'db',
  ];

  register(server: McpServer): void {
    registerFindDuplicates(server, this.services);
    registerMergeContacts(server, this.services);
    registerCrmSummary(server, this.services);

    // Prompts
    registerWeeklyReview(server);
  }
}
