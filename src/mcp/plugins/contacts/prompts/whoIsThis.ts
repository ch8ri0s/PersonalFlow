// SPDX-License-Identifier: EUPL-1.2
/**
 * who-is-this prompt — Pull up everything known about a person.
 * Story 32.5
 *
 * The text lives in `src/mcp/prompts/definitions.ts`, shared with the stdio
 * proxy and the skill.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerPromptDefinition } from '../../registerPromptDefinition';
import { WHO_IS_THIS } from '../../../prompts/definitions';

export function registerWhoIsThis(server: McpServer): void {
  registerPromptDefinition(server, WHO_IS_THIS);
}
