// SPDX-License-Identifier: EUPL-1.2
/**
 * just-met-someone prompt — Guide AI through recording a new contact.
 * Story 32.5
 *
 * The text lives in `src/mcp/prompts/definitions.ts`, shared with the stdio
 * proxy and the skill.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerPromptDefinition } from '../../registerPromptDefinition';
import { JUST_MET_SOMEONE } from '../../../prompts/definitions';

export function registerJustMetSomeone(server: McpServer): void {
  registerPromptDefinition(server, JUST_MET_SOMEONE);
}
