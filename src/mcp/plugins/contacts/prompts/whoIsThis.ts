// SPDX-License-Identifier: EUPL-1.2
/**
 * who-is-this prompt — Pull up everything known about a person.
 * Story 32.5
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerWhoIsThis(server: McpServer): void {
  server.registerPrompt(
    'who-is-this',
    {
      title: 'Who Is This?',
      description:
        'Pull up everything you know about a person — full profile, relationships, notes, and how you are connected.',
      argsSchema: {
        person_name: z
          .string()
          .describe("Person's name or partial info (email, company)"),
      },
    },
    async ({ person_name }) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `I need to remember who ${person_name} is.

Look them up in my PersonalFLOW CRM and give me the full picture:
1. Search for them using find-contacts — try name, email, and company variations
2. If found, get their full profile using get-contact — include all notes
3. Show their network using get-network — who they know and how
4. Summarize: who they are, how I know them, key notes, and who connects us
5. If multiple matches, show me all candidates and ask which one
6. If not found, tell me and offer to create them`,
          },
        },
      ],
    })
  );
}
