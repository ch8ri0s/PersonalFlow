// SPDX-License-Identifier: EUPL-1.2
/**
 * Contacts Plugin — contact prompts.
 * Prompts: just-met-someone, who-is-this, triage-inbox
 *
 * Its tools (find-contacts, get-contact, add-contact, update-contact,
 * add-note, record-interaction, propose-contact) are defined in the agent
 * catalog (`src/mcp/catalog/`) and registered by `registerCatalog`; their
 * handlers live in `./tools/`. Story 32.2 + 30.5 + 69.3
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BasePlugin } from '../base.plugin';
import type { ServiceKey } from '../../types';

import { registerJustMetSomeone } from './prompts/justMetSomeone';
import { registerWhoIsThis } from './prompts/whoIsThis';
import { registerTriageInbox } from './prompts/triageInbox';

export class ContactsPlugin extends BasePlugin {
  readonly name = 'contacts';
  readonly version = '0.1.0';
  /** Prompts only produce text; tool bindings live in the catalog. */
  readonly requiredServices: readonly ServiceKey[] = [];

  register(server: McpServer): void {
    registerJustMetSomeone(server);
    registerWhoIsThis(server);
    registerTriageInbox(server);
  }
}
