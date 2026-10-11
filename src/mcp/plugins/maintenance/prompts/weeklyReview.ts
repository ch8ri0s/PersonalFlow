// SPDX-License-Identifier: EUPL-1.2
/**
 * weekly-review prompt — Review CRM health and surface what needs attention.
 * Story 32.5
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerWeeklyReview(server: McpServer): void {
  server.registerPrompt(
    'weekly-review',
    {
      title: 'Weekly Review',
      description:
        'Review your PersonalFLOW contacts and surface what needs attention — duplicates, orphans, missing info.',
    },
    async () => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Run a weekly review of my PersonalFLOW CRM:

1. Get the overall summary using crm-summary
2. Report: total contacts, new this week, top tags, orphan contacts (with zero relationships)
3. Find likely duplicates using find-duplicates — list the top pairs (I merge them in the app)
4. Surface contacts missing key info (no email, no company, no tags)
5. Highlight recently added contacts that have no notes yet
6. Give me a prioritized action list: what should I clean up or follow up on?`,
          },
        },
      ],
    })
  );
}
