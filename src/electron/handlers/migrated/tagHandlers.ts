// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag IPC Handlers
 *
 * Handles tag-specific operations:
 * - tag:list — List tags sorted by usage count (number of active tagged_with relations)
 */
import { z } from 'zod';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { TagHandlerServices } from './tag-services.types';
import { logger } from '../../../utils/logger';
import { EntityRepository } from '../../../repositories/EntityRepository';

const tagListSchema = z.object({
  sort_by: z.enum(['usage_count', 'name']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  limit: z.number().int().min(1).max(500).optional(),
});

type TagListParams = z.infer<typeof tagListSchema>;

export function registerTagHandlers(
  factory: IPCHandlerFactory,
  services: TagHandlerServices
): void {
  factory.register({
    channel: 'tag:list',
    schema: tagListSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: TagListParams) => {
      if (!services.db) {
        return {
          success: false,
          error: 'Database not available',
        };
      }

      try {
        const entityRepo = new EntityRepository(services.db);
        const tags = entityRepo.getTagsWithUsageCount({
          sortBy: params?.sort_by === 'name' ? 'name' : 'usage_count',
          order: params?.order === 'asc' ? 'ASC' : 'DESC',
          limit: params?.limit ?? 50,
        });

        // Properties are already parsed by mapRowToEntity, convert to plain objects for IPC
        const result = tags.map((tag) => ({
          id: tag.id,
          type: tag.type,
          name: tag.name,
          properties:
            typeof tag.properties === 'string'
              ? JSON.parse(tag.properties)
              : tag.properties || {},
          is_current: tag.is_current,
          created_at:
            tag.created_at instanceof Date
              ? tag.created_at.toISOString()
              : tag.created_at,
          updated_at:
            tag.updated_at instanceof Date
              ? tag.updated_at.toISOString()
              : tag.updated_at,
          usage_count: tag.usage_count,
        }));

        return {
          success: true,
          data: result,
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
