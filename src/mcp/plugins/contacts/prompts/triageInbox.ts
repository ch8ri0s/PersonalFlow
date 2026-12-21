// SPDX-License-Identifier: EUPL-1.2
/**
 * triage-inbox prompt — Reconcile recent email with the CRM (see `TRIAGE_INBOX`).
 *
 * The text lives in `src/mcp/prompts/definitions.ts`, shared with the stdio
 * proxy and the skill.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerPromptDefinition } from '../../registerPromptDefinition';
import { TRIAGE_INBOX } from '../../../prompts/definitions';

export function registerTriageInbox(server: McpServer): void {
  registerPromptDefinition(server, TRIAGE_INBOX);
}
