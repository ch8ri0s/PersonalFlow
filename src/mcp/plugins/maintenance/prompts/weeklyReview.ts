// SPDX-License-Identifier: EUPL-1.2
/**
 * weekly-review prompt — Review CRM health and surface what needs attention.
 * Story 32.5
 *
 * The text lives in `src/mcp/prompts/definitions.ts`, shared with the stdio
 * proxy and the skill.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerPromptDefinition } from '../../registerPromptDefinition';
import { WEEKLY_REVIEW } from '../../../prompts/definitions';

export function registerWeeklyReview(server: McpServer): void {
  registerPromptDefinition(server, WEEKLY_REVIEW);
}
