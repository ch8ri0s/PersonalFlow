// SPDX-License-Identifier: EUPL-1.2
/**
 * link-contacts tool — Create a typed relationship between two contacts.
 * Story 30.3
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';

const RELATION_TYPES = [
  'knows',
  'colleague_of',
  'classmate_of',
  'neighbor_of',
  'family_of',
  'referred_by',
  'met_at',
  'works_at',
  'formerly_at',
  'mentored_by',
  'reports_to',
  'introduced_by',
] as const;

const inputSchema = {
  from_id: z.string().describe('Source contact entity ID'),
  to_id: z.string().describe('Target contact entity ID'),
  type: z
    .enum(RELATION_TYPES)
    .describe('Relationship type'),
  context: z
    .string()
    .optional()
    .describe('Context for the relationship (e.g., "Met at Web Summit 2025")'),
};

/** Resolve display name for an entity, falling back to its ID. */
async function resolveEntityName(services: ServiceContainer, entity_id: string): Promise<string> {
  try {
    const res = await (services.entityService as any).getEntity(entity_id);
    if (res.success && res.data) {
      const p = res.data.properties || {};
      const name = `${p.first_name || ''} ${p.last_name || ''}`.trim();
      return name || entity_id;
    }
  } catch {
    // Name resolution failure is non-fatal
  }
  return entity_id;
}

/** Build the success response for a newly created relation. */
function buildLinkResponse(opts: {
  relation: any;
  from_id: string;
  to_id: string;
  from_name: string;
  to_name: string;
  rel_type: string;
  context?: string;
}): { content: { type: 'text'; text: string }[] } {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            relation: {
              id: opts.relation.id,
              type: opts.rel_type,
              from: { id: opts.from_id, name: opts.from_name },
              to: { id: opts.to_id, name: opts.to_name },
              context: opts.context || null,
            },
          },
          null,
          2
        ),
      },
    ],
  };
}

export function registerLinkContacts(server: McpServer, services: ServiceContainer): void {
  server.registerTool(
    'link-contacts',
    {
      title: 'Link Contacts',
      description:
        'Create a typed relationship between two PersonalFLOW contacts with optional context.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { from_id, to_id, type, context } = args;

        const result = await (services.relationshipService as any).createRelation({
          from_entity_id: from_id,
          to_entity_id: to_id,
          relation_type: type,
          properties: context ? { context } : {},
        });

        if (!result.success || !result.data) {
          return {
            content: [
              {
                type: 'text' as const,
                text: `Error creating relation: ${result.error || 'Failed'}`,
              },
            ],
            isError: true,
          };
        }

        const [from_name, to_name] = await Promise.all([
          resolveEntityName(services, from_id),
          resolveEntityName(services, to_id),
        ]);

        return buildLinkResponse({
          relation: result.data, from_id, to_id, from_name, to_name, rel_type: type, context,
        });
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error: ${error.message || 'Failed to link contacts'}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
