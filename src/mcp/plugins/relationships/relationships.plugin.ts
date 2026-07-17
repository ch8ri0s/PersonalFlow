// SPDX-License-Identifier: EUPL-1.2
/**
 * Relationships Plugin — Link contacts and explore network.
 * Tools: link-contacts, get-network, remove-relation
 * Story 32.3
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BasePlugin } from '../base.plugin';
import type { ServiceKey, ToolGate } from '../../types';

import { registerLinkContacts } from './tools/linkContacts';
import { registerGetNetwork } from './tools/getNetwork';
import { registerRemoveRelation } from './tools/removeRelation';

export class RelationshipsPlugin extends BasePlugin {
  readonly name = 'relationships';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [
    'entityService',
    'relationshipService',
  ];

  register(server: McpServer, gate: ToolGate): void {
    if (gate.allows('read')) {
      registerGetNetwork(server, this.services);
    }
    if (gate.allows('write')) {
      registerLinkContacts(server, this.services, gate);
    }
    if (gate.allows('delete')) {
      registerRemoveRelation(server, this.services, gate);
    }
  }
}
