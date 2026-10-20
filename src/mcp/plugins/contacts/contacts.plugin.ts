// SPDX-License-Identifier: EUPL-1.2
/**
 * Contacts Plugin — contact prompts.
 * Prompts: just-met-someone, who-is-this, triage-inbox
 *
 * Since Story 69.3 the contact tools are agent-catalog entries
 * (`src/mcp/catalog/entries/contacts.ts`), registered by
 * `src/mcp/registerCatalog.ts`. Prompts stay here, ungated: they only produce
 * text.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MCPPlugin } from '../../types';

import { registerJustMetSomeone } from './prompts/justMetSomeone';
import { registerWhoIsThis } from './prompts/whoIsThis';
import { registerTriageInbox } from './prompts/triageInbox';

export class ContactsPlugin implements MCPPlugin {
  readonly name = 'contacts';
  readonly version = '0.1.0';

  register(server: McpServer): void {
    registerJustMetSomeone(server);
    registerWhoIsThis(server);
    registerTriageInbox(server);
  }
}
