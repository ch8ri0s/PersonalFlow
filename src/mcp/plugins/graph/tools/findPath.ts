// SPDX-License-Identifier: EUPL-1.2
/**
 * find-path tool — Find relationship paths between two entities.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { textResponse, errorResponse } from '../../../utils';

const MAX_DEPTH = 4;

const inputSchema = {
  from_id: z.string().describe('Start entity ID'),
  to_id: z.string().describe('Target entity ID'),
  max_depth: z
    .number()
    .optional()
    .describe(`Maximum path length (default 3, max ${MAX_DEPTH})`),
};

export function registerFindPath(
  server: McpServer,
  services: ServiceContainer
): void {
  server.registerTool(
    'find-path',
    {
      title: 'Find Path',
      description:
        'Find how two PersonalFLOW entities are connected — returns relationship paths between them (e.g. contact → company → contact).',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { from_id, to_id, max_depth = 3 } = args;
        const depth = Math.min(Math.max(1, max_depth), MAX_DEPTH);

        const result = await (services.relationshipService as any).findPath(
          from_id,
          to_id,
          depth
        );

        if (!result.success || !result.data) {
          return textResponse({ paths: [], found: false });
        }

        const paths = result.data.map((path: any[]) =>
          path.map((r: any) => ({
            type: r.relation_type,
            from: r.from_entity_id,
            to: r.to_entity_id,
          }))
        );

        return textResponse({ paths, found: paths.length > 0 });
      } catch (error: any) {
        return errorResponse(`Error: ${error.message || 'Path search failed'}`);
      }
    }
  );
}
