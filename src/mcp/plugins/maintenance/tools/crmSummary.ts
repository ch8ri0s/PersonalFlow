// SPDX-License-Identifier: EUPL-1.2
/**
 * crm-summary tool — Dashboard overview of PersonalFLOW CRM health.
 * Story 32.4
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { textResponse, errorResponse } from '../../../utils';

/*
 * The helpers below hold no try/catch: a query error reaches the tool's
 * error response instead of reporting 0, which reads as a healthy base.
 */

/**
 * The `properties` array at `key`, or NULL when properties is not valid JSON
 * or the value is not an array (a string `emails` or `tags` occurs in real
 * data, see `entityToContact`). Nested CASE, not AND, so `json_type` never
 * runs on invalid JSON and raises.
 */
function arraySql(key: string): string {
  return `CASE WHEN json_valid(e.properties) THEN
            CASE WHEN json_type(e.properties, '$.${key}') = 'array'
              THEN json_extract(e.properties, '$.${key}') END
          END`;
}

/** Entry count of the `properties` array at `key`; 0 when not an array. */
function arrayLengthSql(key: string): string {
  return `COALESCE(json_array_length(${arraySql(key)}), 0)`;
}

/** Get total relationship count via direct DB query. */
function getRelationshipCount(services: ServiceContainer): number {
  const db = services.db as any;
  const row = db.db
    .prepare('SELECT COUNT(*) as count FROM relations WHERE is_current = 1')
    .get();
  return row?.count || 0;
}

/**
 * Get count of contacts with no relationships: no current relation names the
 * contact as either endpoint. This is the `orphan` gap predicate of
 * `GapRollupRepository` (Epic 49, Story 49.2); the tool keeps its own copy of
 * the SQL so it does not import a repository, and `gapRollupParity.test.ts`
 * holds `orphan_contacts` equal to the rollup's `orphan.total`.
 */
function getOrphanCount(services: ServiceContainer): number {
  const db = services.db as any;
  const row = db.db
    .prepare(
      `SELECT COUNT(*) as count FROM entities e
       WHERE e.type = 'Contact' AND e.is_current = 1 AND e.deleted_at IS NULL
       AND e.id NOT IN (
         SELECT from_entity_id FROM relations WHERE is_current = 1
         UNION
         SELECT to_entity_id FROM relations WHERE is_current = 1
       )`
    )
    .get();
  return row?.count || 0;
}

/**
 * Get count of contacts missing both email and phone, read from properties
 * only: no entries in either array, where invalid JSON or a non-array value
 * counts as no entries. A separate predicate from the Epic 49 `missing_email` /
 * `missing_phone` gap types (which also read relations and ignore blank
 * values); it is not a gap type and the rollup does not reproduce it.
 */
function getMissingInfoCount(services: ServiceContainer): number {
  const db = services.db as any;
  const row = db.db
    .prepare(
      `SELECT COUNT(*) as count FROM entities e
       WHERE e.type = 'Contact' AND e.is_current = 1
       AND ${arrayLengthSql('emails')} = 0
       AND ${arrayLengthSql('phones')} = 0`
    )
    .get();
  return row?.count || 0;
}

/** Get top 5 most-used tags. */
function getTopTags(
  services: ServiceContainer
): { tag: string; count: number }[] {
  const db = services.db as any;
  const rows = db.db
    .prepare(
      `SELECT je.value as tag, COUNT(*) as count
       FROM entities e, json_each(${arraySql('tags')}) je
       WHERE e.type = 'Contact' AND e.is_current = 1
       GROUP BY je.value
       ORDER BY count DESC
       LIMIT 5`
    )
    .all();
  return rows.map((r: any) => ({ tag: r.tag, count: r.count }));
}

export function registerCrmSummary(
  server: McpServer,
  services: ServiceContainer
): void {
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
        // `total` is the full match count (a separate COUNT), so a 1-row
        // page is enough for the two totals.
        const [contactsResult, companiesResult, recentResult] =
          await Promise.all([
            services.entityService.queryEntities(
              { type: 'Contact' },
              { limit: 1 }
            ),
            services.entityService.queryEntities(
              { type: 'Company' },
              { limit: 1 }
            ),
            services.entityService.queryEntities(
              { type: 'Contact' },
              { limit: 5, order_by: 'created_at', order_direction: 'DESC' }
            ),
          ]);

        const failed = [contactsResult, companiesResult, recentResult].find(
          (result) => !result.success || !result.data
        );
        if (failed) {
          return errorResponse(
            `Error: ${failed.error || 'Failed to query entities'}`
          );
        }

        const totalContacts = contactsResult.data?.total ?? 0;
        const totalCompanies = companiesResult.data?.total ?? 0;
        const recentContacts = (recentResult.data?.entities ?? []).map((e) => ({
          id: e.id,
          first_name: e.properties?.first_name || '',
          last_name: e.properties?.last_name || '',
          created_at: e.created_at || null,
        }));

        return textResponse({
          total_contacts: totalContacts,
          total_companies: totalCompanies,
          total_relationships: getRelationshipCount(services),
          recent_contacts: recentContacts,
          top_tags: getTopTags(services),
          orphan_contacts: getOrphanCount(services),
          contacts_missing_info: getMissingInfoCount(services),
        });
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Failed to generate summary'}`
        );
      }
    }
  );
}
