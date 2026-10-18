// SPDX-License-Identifier: EUPL-1.2
/**
 * Contacts Plugin — Core contact management tools.
 * Tools: add-contact, find-contacts, get-contact, update-contact, add-note,
 *        record-interaction, propose-contact, delete-contact
 * Prompts: just-met-someone, who-is-this, triage-inbox
 * Story 32.2 + 30.5
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BasePlugin } from '../base.plugin';
import type { ServiceKey, ToolGate } from '../../types';

import { registerAddContact } from './tools/addContact';
import { registerFindContacts } from './tools/findContacts';
import { registerGetContact } from './tools/getContact';
import { registerUpdateContact } from './tools/updateContact';
import { registerAddNote } from './tools/addNote';
import { registerRecordInteraction } from './tools/recordInteraction';
import { registerProposeContact } from './tools/proposeContact';
import { registerDeleteContact } from './tools/deleteContact';
import { registerJustMetSomeone } from './prompts/justMetSomeone';
import { registerWhoIsThis } from './prompts/whoIsThis';
import { registerTriageInbox } from './prompts/triageInbox';

export class ContactsPlugin extends BasePlugin {
  readonly name = 'contacts';
  readonly version = '0.1.0';
  readonly requiredServices: readonly ServiceKey[] = [
    'entityService',
    'searchService',
    'noteFileService',
    'contactWorkflowService',
    'contactRelationService',
    'repositoryManager',
    'aiSuggestionRepository',
  ];

  register(server: McpServer, gate: ToolGate): void {
    // Read tools
    if (gate.allows('read')) {
      registerFindContacts(server, this.services);
      registerGetContact(server, this.services);
    }

    // Write tools (runtime-rechecked via the gate)
    if (gate.allows('write')) {
      registerAddContact(server, this.services, gate);
      registerUpdateContact(server, this.services, gate);
      registerAddNote(server, this.services, gate);
      registerRecordInteraction(server, this.services, gate);
      registerProposeContact(server, this.services, gate);
    }

    // Delete tools (default off; runtime-rechecked via the gate)
    if (gate.allows('delete')) {
      registerDeleteContact(server, this.services, gate);
    }

    // Prompts are ungated — they only produce text
    registerJustMetSomeone(server);
    registerWhoIsThis(server);
    registerTriageInbox(server);
  }
}
