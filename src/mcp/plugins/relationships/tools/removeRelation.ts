// SPDX-License-Identifier: EUPL-1.2
/**
 * remove-relation tool — End or soft-delete a relation.
 *
 * Two semantics on a temporal knowledge graph:
 * - `ended_on` provided → endRelation: the relationship genuinely ended on
 *   that date (history preserved, point-in-time queries keep working).
 * - bare call → deleteRelation: the relation was wrong / never true
 *   (soft-deleted as a correction).
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { checkGate } from '../../../consent';
import type { ToolGate } from '../../../consent';
import { textResponse, errorResponse } from '../../../utils';

const inputSchema = {
  relation_id: z.string().describe('Relation ID to remove'),
  ended_on: z
    .string()
    .optional()
    .describe(
      'ISO date (YYYY-MM-DD) the relationship ended. Provide it when the relationship genuinely ended (preserves history); omit it only when the relation was incorrect and should be removed as a correction.'
    ),
};

export function registerRemoveRelation(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate
): void {
  server.registerTool(
    'remove-relation',
    {
      title: 'Remove Relation',
      description:
        'Remove a relationship between entities. With ended_on it marks the relationship as ended on that date (history preserved); without it the relation is soft-deleted as a correction.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const denied = await checkGate(gate, 'delete');
        if (denied) return denied;

        const { relation_id, ended_on } = args;

        if (ended_on) {
          const result = await (
            services.relationshipService as any
          ).endRelation(relation_id, ended_on);
          if (!result.success) {
            return errorResponse(
              `Error ending relation: ${result.error || 'Failed'}`
            );
          }
          return textResponse({
            removed: true,
            mode: 'ended',
            relation_id,
            ended_on,
            note: 'Relationship marked as ended — history preserved for point-in-time queries.',
          });
        }

        const result = await (
          services.relationshipService as any
        ).deleteRelation(relation_id);
        if (!result.success) {
          return errorResponse(
            `Error deleting relation: ${result.error || 'Failed'}`
          );
        }
        return textResponse({
          removed: true,
          mode: 'deleted',
          relation_id,
          note: 'Relation soft-deleted as a correction.',
        });
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Failed to remove relation'}`
        );
      }
    }
  );
}
