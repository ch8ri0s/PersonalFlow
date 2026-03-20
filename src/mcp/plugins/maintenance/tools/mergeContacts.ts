// SPDX-License-Identifier: EUPL-1.2
/**
 * merge-contacts tool — Merge two duplicate contacts.
 * Story 30.4
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';

const inputSchema = {
  winner_id: z.string().describe('Contact ID to keep (winner)'),
  loser_id: z.string().describe('Contact ID to merge into winner (will be soft-deleted)'),
  preview: z
    .boolean()
    .optional()
    .describe('If true, shows what would happen without merging (default: false)'),
};

type MergeToolResult = {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
};

/** Preview what a merge would do without performing it. */
async function previewMerge(
  services: ServiceContainer,
  winner_id: string,
  loser_id: string
): Promise<MergeToolResult> {
  const [winnerRes, loserRes] = await Promise.all([
    (services.entityService as any).getEntity(winner_id),
    (services.entityService as any).getEntity(loser_id),
  ]);

  if (!winnerRes.success || !loserRes.success) {
    return {
      content: [
        {
          type: 'text' as const,
          text: `Error: One or both contacts not found. Winner: ${winnerRes.success}, Loser: ${loserRes.success}`,
        },
      ],
      isError: true,
    };
  }

  const winner = winnerRes.data;
  const loser = loserRes.data;

  let loser_rel_count = 0;
  try {
    const relRes = await (services.relationshipService as any).getRelations(loser_id);
    if (relRes.success && relRes.data) {
      loser_rel_count = relRes.data.length;
    }
  } catch {
    // Non-fatal
  }

  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            preview: true,
            winner: {
              id: winner.id,
              first_name: winner.properties?.first_name || '',
              last_name: winner.properties?.last_name || '',
            },
            loser: {
              id: loser.id,
              first_name: loser.properties?.first_name || '',
              last_name: loser.properties?.last_name || '',
            },
            relationships_transferred: loser_rel_count,
            notes_merged: true,
            message:
              'This is a preview. Call again with preview: false to perform the merge.',
          },
          null,
          2
        ),
      },
    ],
  };
}

/** Execute the actual merge and build the response. */
async function executeMerge(
  services: ServiceContainer,
  winner_id: string,
  loser_id: string
): Promise<MergeToolResult> {
  const result = await (services.entityMergeService as any).mergeEntities({
    winner_id,
    loser_id,
  });

  if (!result.success) {
    return {
      content: [
        {
          type: 'text' as const,
          text: `Error merging contacts: ${result.error || 'Merge failed'}`,
        },
      ],
      isError: true,
    };
  }

  const merged = result.data;

  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            merged_contact: {
              id: merged?.id || winner_id,
              first_name: merged?.properties?.first_name || '',
              last_name: merged?.properties?.last_name || '',
            },
            relationships_transferred: merged?.relationships_transferred || 0,
            notes_merged: true,
            undo_available: true,
          },
          null,
          2
        ),
      },
    ],
  };
}

export function registerMergeContacts(server: McpServer, services: ServiceContainer): void {
  server.registerTool(
    'merge-contacts',
    {
      title: 'Merge Contacts',
      description:
        'Merge two duplicate PersonalFLOW contacts. The loser is soft-deleted and all data transferred to the winner.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { winner_id, loser_id, preview = false } = args;

        if (preview) {
          return await previewMerge(services, winner_id, loser_id);
        }

        return await executeMerge(services, winner_id, loser_id);
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error: ${error.message || 'Merge failed'}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
