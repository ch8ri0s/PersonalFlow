// SPDX-License-Identifier: EUPL-1.2
/**
 * just-met-someone prompt — Guide AI through recording a new contact.
 * Story 32.5
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerJustMetSomeone(server: McpServer): void {
  server.registerPrompt(
    'just-met-someone',
    {
      title: 'Just Met Someone',
      description:
        'Record a new contact you just met — creates contact, adds how-we-met context, links to company and mutual connections.',
      argsSchema: {
        person_name: z.string().describe("Person's name"),
        context: z.string().describe('Where/how you met them'),
        details: z
          .string()
          .optional()
          .describe(
            'Anything else you remember — company, role, topics, shared connections'
          ),
      },
    },
    async ({ person_name, context, details }) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `I just met ${person_name} — ${context}.${details ? `\n\nHere's what I remember: ${details}` : ''}

Help me record this in my PersonalFLOW CRM:
1. Check if they already exist using find-contacts (search by name)
2. If not found, create them with add-contact — include how_we_met context and any details I mentioned
3. If I mentioned their company, make sure company is set (add-contact handles company creation automatically)
4. Add a note capturing the context of how we met and anything noteworthy using add-note
5. If I mentioned other people we both know, link them using link-contacts
6. Show me the final profile using get-contact`,
          },
        },
      ],
    })
  );
}
