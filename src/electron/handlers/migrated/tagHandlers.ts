// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag IPC Handlers
 *
 * Handles tag-specific operations:
 * - tag:list — List tags sorted by usage count (number of active tagged_with relations)
 * - tag:search — Resolve tags by name (issue #743)
 */
import { z } from 'zod';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { TagHandlerServices } from './tag-services.types';
import { logger } from '../../../utils/logger';
import { EntityRepository } from '../../../repositories/EntityRepository';
import type { Entity } from '../../../types/kg/entity.types';

const tagListSchema = z.object({
  sort_by: z.enum(['usage_count', 'name']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  limit: z.number().int().min(1).max(500).optional(),
});

type TagListParams = z.infer<typeof tagListSchema>;

const tagSearchSchema = z.object({
  query: z.string().min(1).max(200),
  limit: z.number().int().min(1).max(500).optional(),
});

type TagSearchParams = z.infer<typeof tagSearchSchema>;

/**
 * Tag entity → IPC payload. `properties` is already parsed by mapRowToEntity,
 * but older rows can still carry a JSON string, so normalise both shapes.
 */
function toTagPayload(tag: Entity & { usage_count: number }) {
  return {
    id: tag.id,
    type: tag.type,
    name: tag.name,
    properties:
      typeof tag.properties === 'string'
        ? JSON.parse(tag.properties)
        : tag.properties || {},
    is_current: tag.is_current,
    created_at: tag.created_at,
    updated_at: tag.updated_at,
    usage_count: tag.usage_count,
  };
}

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

        return {
          success: true,
          data: tags.map(toTagPayload),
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

  factory.register({
    channel: 'tag:search',
    schema: tagSearchSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: TagSearchParams) => {
      if (!services.db) {
        return {
          success: false,
          error: 'Database not available',
        };
      }

      try {
        const entityRepo = new EntityRepository(services.db);
        const tags = entityRepo.searchTagsByName({
          query: params.query,
          limit: params.limit ?? 50,
        });

        return {
          success: true,
          data: tags.map(toTagPayload),
        };
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        logger.error('tag:search handler failed', { error: errorMessage });
        return {
          success: false,
          error: `Failed to search tags: ${errorMessage}`,
        };
      }
    },
  });

  logger.info('Tag handlers registered');
}
