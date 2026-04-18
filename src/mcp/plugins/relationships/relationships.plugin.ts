// SPDX-License-Identifier: EUPL-1.2
/**
 * Relationships Plugin — Link contacts and explore network.
 * Tools: link-contacts, get-network
 * Story 32.3
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BasePlugin } from '../base.plugin';
import type { ServiceKey } from '../../types';

import { registerLinkContacts } from './tools/linkContacts';
import { registerGetNetwork } from './tools/getNetwork';

export class RelationshipsPlugin extends BasePlugin {
  readonly name = 'relationships';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [
    'entityService',
    'relationshipService',
  ];

  register(server: McpServer): void {
    registerLinkContacts(server, this.services);
    registerGetNetwork(server, this.services);
  }
}
