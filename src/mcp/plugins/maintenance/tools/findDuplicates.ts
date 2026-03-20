// SPDX-License-Identifier: EUPL-1.2
/**
 * find-duplicates tool — Scan for potential duplicate contacts.
 * Story 30.4
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';

const inputSchema = {
  contact_id: z
    .string()
    .optional()
    .describe('Specific contact to check for duplicates (omit for global scan)'),
  threshold: z
    .number()
    .optional()
    .describe('Similarity threshold 0.0-1.0 (default: 0.7)'),
};

export function registerFindDuplicates(server: McpServer, services: ServiceContainer): void {
  server.registerTool(
    'find-duplicates',
    {
      title: 'Find Duplicates',
      description: 'Scan PersonalFLOW for potential duplicate contacts.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { contact_id, threshold = 0.7 } = args;

        let result: any;
        if (contact_id) {
          result = await (services.duplicateDetectionService as any).findDuplicatesForEntity(
            contact_id,
            { threshold }
          );
        } else {
          result = await (services.duplicateDetectionService as any).scanForDuplicates({
            threshold,
          });
        }

        if (!result.success) {
          return {
            content: [
              {
                type: 'text' as const,
                text: `Error scanning for duplicates: ${result.error || 'Failed'}`,
              },
            ],
            isError: true,
          };
        }

        const mapContact = (c: any) => ({
          id: c.id || c.entity_id,
          first_name: c.properties?.first_name || c.first_name || '',
          last_name: c.properties?.last_name || c.last_name || '',
          emails: c.properties?.emails?.map((e: any) => e.address || e) || [],
          similarity_score: c.score || c.similarity_score || 0,
        });

        const groups = (result.data || []).map((group: any) => ({
          contacts: (group.entities || group.contacts || []).map(mapContact),
          suggested_winner: group.suggested_winner || group.entities?.[0]?.id || null,
        }));

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                { groups, total_groups: groups.length },
                null,
                2
              ),
            },
          ],
        };
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error: ${error.message || 'Duplicate scan failed'}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
