// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag IPC Handlers
 *
 * Handles tag-specific operations:
 * - tag:list — List tags sorted by usage count (number of active tagged_with relations)
 */
import { z } from 'zod';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { logger } from '../../../utils/logger';

const tagListSchema = z.object({
  sort_by: z.enum(['usage_count', 'name']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  limit: z.number().int().min(1).max(500).optional(),
});

type TagListParams = z.infer<typeof tagListSchema>;

export function registerTagHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  factory.register({
    channel: 'tag:list',
    schema: tagListSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: TagListParams) => {
      if (!services.db?.db?.prepare) {
        return {
          success: false,
          error: 'Database not available',
        };
      }

      try {
        const limit = params?.limit ?? 50;
        const sortBy = params?.sort_by === 'name' ? 'e.name' : 'usage_count';
        const order = params?.order === 'asc' ? 'ASC' : 'DESC';

        const sql = `
          SELECT e.id, e.type, e.name, e.properties, e.is_current,
                 e.created_at, e.updated_at,
                 COUNT(r.id) as usage_count
          FROM entities e
          LEFT JOIN relations r ON r.to_entity_id = e.id
            AND r.relation_type = 'tagged_with' AND r.is_current = 1
          WHERE e.type = 'Tag' AND e.is_current = 1
          GROUP BY e.id
          ORDER BY ${sortBy} ${order}
          LIMIT ?
        `;

        const rows = services.db.db.prepare(sql).all(limit) as Array<{
          id: string;
          type: string;
          name: string;
          properties: string;
          is_current: number;
          created_at: string;
          updated_at: string;
          usage_count: number;
        }>;

        const tags = rows.map((row) => {
          let props = {};
          try {
            props =
              typeof row.properties === 'string'
                ? JSON.parse(row.properties)
                : row.properties || {};
          } catch {
            // ignore parse errors
          }
          return {
            id: row.id,
            type: row.type,
            name: row.name,
            properties: props,
            is_current: row.is_current,
            created_at: row.created_at,
            updated_at: row.updated_at,
            usage_count: row.usage_count,
          };
        });

        return {
          success: true,
          data: tags,
        };
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        logger.error('tag:list handler failed', { error: errorMessage });
        return {
          success: false,
          error: `Failed to list tags: ${errorMessage}`,
        };
      }
    },
  });

  logger.info('Tag handlers registered');
}
