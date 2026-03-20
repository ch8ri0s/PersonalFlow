// SPDX-License-Identifier: EUPL-1.2
/**
 * crm-summary tool — Dashboard overview of PersonalFLOW CRM health.
 * Story 30.4
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';

/** Get total relationship count via direct DB query. */
function getRelationshipCount(services: ServiceContainer): number {
  try {
    const db = services.db as any;
    const row = db.db
      .prepare('SELECT COUNT(*) as count FROM relations WHERE is_current = 1')
      .get();
    return row?.count || 0;
  } catch {
    return 0;
  }
}

/** Get count of contacts with no relationships. */
function getOrphanCount(services: ServiceContainer): number {
  try {
    const db = services.db as any;
    const row = db.db
      .prepare(
        `SELECT COUNT(*) as count FROM entities e
         WHERE e.entity_type = 'Contact' AND e.is_current = 1
         AND e.id NOT IN (
           SELECT from_entity_id FROM relations WHERE is_current = 1
           UNION
           SELECT to_entity_id FROM relations WHERE is_current = 1
         )`
      )
      .get();
    return row?.count || 0;
  } catch {
    return 0;
  }
}

/** Get count of contacts missing both email and phone. */
function getMissingInfoCount(services: ServiceContainer): number {
  try {
    const db = services.db as any;
    const row = db.db
      .prepare(
        `SELECT COUNT(*) as count FROM entities e
         WHERE e.entity_type = 'Contact' AND e.is_current = 1
         AND (e.properties IS NULL
              OR (json_extract(e.properties, '$.emails') IS NULL
                  AND json_extract(e.properties, '$.phones') IS NULL)
              OR (json_array_length(json_extract(e.properties, '$.emails')) = 0
                  AND json_array_length(json_extract(e.properties, '$.phones')) = 0))`
      )
      .get();
    return row?.count || 0;
  } catch {
    return 0;
  }
}

/** Get top 5 most-used tags. */
function getTopTags(services: ServiceContainer): { tag: string; count: number }[] {
  try {
    const db = services.db as any;
    const rows = db.db
      .prepare(
        `SELECT je.value as tag, COUNT(*) as count
         FROM entities e, json_each(json_extract(e.properties, '$.tags')) je
         WHERE e.entity_type = 'Contact' AND e.is_current = 1
         GROUP BY je.value
         ORDER BY count DESC
         LIMIT 5`
      )
      .all();
    return rows.map((r: any) => ({ tag: r.tag, count: r.count }));
  } catch {
    return [];
  }
}

export function registerCrmSummary(server: McpServer, services: ServiceContainer): void {
  server.registerTool(
    'crm-summary',
    {
      title: 'CRM Summary',
      description:
        'Get an overview of your PersonalFLOW CRM — total contacts, companies, relationships, recent additions, top tags, and data quality metrics.',
      inputSchema: z.object({}),
    },
    async () => {
      try {
        // Get total contacts
        const contactsResult = await (services.entityService as any).queryEntities({
          entity_types: ['Contact'],
          limit: 1,
          include_count: true,
        });
        const totalContacts = contactsResult.data?.total || contactsResult.data?.length || 0;

        // Get total companies
        const companiesResult = await (services.entityService as any).queryEntities({
          entity_types: ['Company'],
          limit: 1,
          include_count: true,
        });
        const totalCompanies = companiesResult.data?.total || companiesResult.data?.length || 0;

        // Get recent contacts (last 5)
        const recentResult = await (services.entityService as any).queryEntities({
          entity_types: ['Contact'],
          limit: 5,
          sort_by: 'created_at',
          sort_order: 'desc',
        });
        const recentContacts = (recentResult.data?.entities || recentResult.data || [])
          .slice(0, 5)
          .map((e: any) => ({
            id: e.id,
            first_name: e.properties?.first_name || '',
            last_name: e.properties?.last_name || '',
            created_at: e.created_at || null,
          }));

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                {
                  total_contacts: totalContacts,
                  total_companies: totalCompanies,
                  total_relationships: getRelationshipCount(services),
                  recent_contacts: recentContacts,
                  top_tags: getTopTags(services),
                  orphan_contacts: getOrphanCount(services),
                  contacts_missing_info: getMissingInfoCount(services),
                },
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
              text: `Error: ${error.message || 'Failed to generate summary'}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
