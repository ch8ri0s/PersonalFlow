// SPDX-License-Identifier: EUPL-1.2
/**
 * weekly-review prompt — Review CRM health and surface what needs attention.
 * Story 32.5; step 4 draws on gap-analysis since Story 32.8, so the agent and
 * the app's What to Fix list share one definition of missing data.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerWeeklyReview(server: McpServer): void {
  server.registerPrompt(
    'weekly-review',
    {
      title: 'Weekly Review',
      description:
        'Review your PersonalFLOW contacts and surface what needs attention — duplicates, orphans, and profile gaps from gap-analysis.',
    },
    async () => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Run a weekly review of my PersonalFLOW CRM:

1. Get the overall summary using crm-summary
2. Report: total contacts, new this week, top tags
3. Find likely duplicates using find-duplicates — list the top pairs (I merge them in the app)
4. Call gap-analysis with no contact for gap counts and the prioritized list (the app's What to Fix list). Report the open count per gap type and the top contacts with their gaps; treat only what gap-analysis returns as missing data
5. For contacts added this week, suggest recording how I met them
6. Give me a prioritized action list: what should I clean up or follow up on?`,
          },
        },
      ],
    })
  );
}
