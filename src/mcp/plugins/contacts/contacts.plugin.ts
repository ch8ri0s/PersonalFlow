// SPDX-License-Identifier: EUPL-1.2
/**
 * Contacts Plugin — Core contact management tools.
 * Tools: add-contact, find-contacts, get-contact, update-contact, add-note
 * Prompts: just-met-someone, who-is-this
 * Story 30.2 + 30.5
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BasePlugin } from '../base.plugin';
import type { ServiceKey } from '../../types';

import { registerAddContact } from './tools/addContact';
import { registerFindContacts } from './tools/findContacts';
import { registerGetContact } from './tools/getContact';
import { registerUpdateContact } from './tools/updateContact';
import { registerAddNote } from './tools/addNote';
import { registerJustMetSomeone } from './prompts/justMetSomeone';
import { registerWhoIsThis } from './prompts/whoIsThis';

export class ContactsPlugin extends BasePlugin {
  readonly name = 'contacts';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [
    'entityService',
    'searchService',
    'noteFileService',
    'contactWorkflowService',
  ];

  register(server: McpServer): void {
    // Tools
    registerAddContact(server, this.services);
    registerFindContacts(server, this.services);
    registerGetContact(server, this.services);
    registerUpdateContact(server, this.services);
    registerAddNote(server, this.services);

    // Prompts
    registerJustMetSomeone(server);
    registerWhoIsThis(server);
  }
}
