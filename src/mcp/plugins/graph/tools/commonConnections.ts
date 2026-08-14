// SPDX-License-Identifier: EUPL-1.2
/**
 * common-connections tool — Entities connected to both of two entities.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { textResponse, errorResponse, mapEntitySummary } from '../../../utils';

const MAX_RESULTS = 50;

const inputSchema = {
  entity_id_a: z.string().describe('First entity ID'),
  entity_id_b: z.string().describe('Second entity ID'),
};

export function registerCommonConnections(
  server: McpServer,
  services: ServiceContainer
): void {
  server.registerTool(
    'common-connections',
    {
      title: 'Common Connections',
      description:
        'Find entities connected to BOTH given PersonalFLOW entities — shared contacts, companies, or tags.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { entity_id_a, entity_id_b } = args;

        const result = await (
          services.relationshipService as any
        ).findCommonConnections(entity_id_a, entity_id_b);

        if (!result.success || !result.data) {
          return textResponse({ connections: [], total: 0 });
        }

        const connections = result.data.map((item: any) =>
          mapEntitySummary(item.entity ?? item)
        );

        return textResponse({
          connections: connections.slice(0, MAX_RESULTS),
          total: connections.length,
          truncated: connections.length > MAX_RESULTS,
        });
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Common connections search failed'}`
        );
      }
    }
  );
}
