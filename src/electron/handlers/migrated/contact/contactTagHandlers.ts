/**
 * Contact Tag IPC Handlers (Feature: 006-contact-details-page)
 *
 * Handles tag management operations for contacts:
 * - Update tags (set/add/remove operations)
 * - Get available tags across all contacts
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { Services } from '../../../../types/serviceManager';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';

/**
 * Update tags request params
 */
interface UpdateTagsParams {
  contactId: string;
  tags: string[];
  operation: 'set' | 'add' | 'remove';
}

/**
 * Get available tags request params
 */
interface GetAvailableTagsParams {
  search?: string;
  limit?: number;
}

/**
 * Register all contact tag handlers
 */
export function registerContactTagHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // ===== UPDATE CONTACT TAGS =====
  factory.register({
    channel: 'contact:updateTags',
    schema: schemas.contactDetail.updateTags,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params: UpdateTagsParams) => {
      logger.debug('Updating contact tags', {
        contactId: params.contactId,
        operation: params.operation,
        tagCount: params.tags.length,
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
        };
      }

      // 1. Fetch current contact
      const contactResult = await services.kgEntityService.getEntity(params.contactId);

      if (!contactResult.success || !contactResult.data) {
        return {
          success: false,
          error: 'Contact not found',
        };
      }

      const contact = contactResult.data;

      // Verify it's a Contact type
      if (contact.type !== 'Contact') {
        return {
          success: false,
          error: 'Entity is not a Contact',
        };
      }

      // 2. Get current tags
      const currentTags: string[] = contact.properties?.tags || [];

      // 3. Apply operation
      let newTags: string[];

      switch (params.operation) {
        case 'set':
          // Replace all tags
          newTags = [...new Set(params.tags)];
          break;

        case 'add':
          // Add to existing tags (deduplicated)
          newTags = [...new Set([...currentTags, ...params.tags])];
          break;

        case 'remove': {
          // Remove specified tags
          const tagsToRemove = new Set(params.tags.map(t => t.toLowerCase()));
          newTags = currentTags.filter(t => !tagsToRemove.has(t.toLowerCase()));
          break;
        }

        default:
          return {
            success: false,
            error: `Invalid operation: ${params.operation}`,
          };
      }

      // 4. Update contact entity
      const updateResult = await services.kgEntityService.updateEntity(
        params.contactId,
        {
          tags: newTags,
        }
      );

      if (!updateResult.success) {
        return {
          success: false,
          error: updateResult.error || 'Failed to update tags',
        };
      }

      logger.debug('Contact tags updated successfully', {
        contactId: params.contactId,
        previousTagCount: currentTags.length,
        newTagCount: newTags.length,
        operation: params.operation,
      });

      return {
        success: true,
        data: {
          contactId: params.contactId,
          tags: newTags,
        },
      };
    },
  });

  // ===== GET AVAILABLE TAGS =====
  factory.register({
    channel: 'contact:getAvailableTags',
    schema: schemas.contactDetail.getAvailableTags,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: GetAvailableTagsParams) => {
      logger.debug('Getting available tags', {
        search: params.search,
        limit: params.limit,
      });

      if (!services.db?.db?.prepare) {
        return {
          success: false,
          error: 'Database not available',
        };
      }

      try {
        const limit = params.limit || 50;

        // Query unique tags from Contact entities
        // Tags are stored as JSON array in properties column
        let sql: string;
        let sqlParams: any[];

        if (params.search) {
          // Search for tags matching the search term
          sql = `
            WITH extracted_tags AS (
              SELECT DISTINCT json_each.value as tag
              FROM entities,
                   json_each(json_extract(entities.properties, '$.tags'))
              WHERE entities.type = 'Contact'
                AND entities.deleted_at IS NULL
                AND entities.is_current = 1
                AND json_each.value IS NOT NULL
                AND LOWER(json_each.value) LIKE LOWER(?)
            )
            SELECT tag FROM extracted_tags
            ORDER BY tag ASC
            LIMIT ?
          `;
          sqlParams = [`%${params.search}%`, limit];
        } else {
          // Get all unique tags
          sql = `
            WITH extracted_tags AS (
              SELECT DISTINCT json_each.value as tag
              FROM entities,
                   json_each(json_extract(entities.properties, '$.tags'))
              WHERE entities.type = 'Contact'
                AND entities.deleted_at IS NULL
                AND entities.is_current = 1
                AND json_each.value IS NOT NULL
            )
            SELECT tag FROM extracted_tags
            ORDER BY tag ASC
            LIMIT ?
          `;
          sqlParams = [limit];
        }

        const stmt = services.db.db.prepare(sql);
        const rows = stmt.all(...sqlParams) as Array<{ tag: string }>;

        const tags = rows.map(row => row.tag).filter(Boolean);

        // Get total count (without limit)
        const countSql = `
          SELECT COUNT(DISTINCT json_each.value) as total
          FROM entities,
               json_each(json_extract(entities.properties, '$.tags'))
          WHERE entities.type = 'Contact'
            AND entities.deleted_at IS NULL
            AND entities.is_current = 1
            AND json_each.value IS NOT NULL
            ${params.search ? "AND LOWER(json_each.value) LIKE LOWER(?)" : ''}
        `;
        const countParams = params.search ? [`%${params.search}%`] : [];
        const countStmt = services.db.db.prepare(countSql);
        const countResult = countStmt.get(...countParams) as { total: number } | undefined;
        const total = countResult?.total || 0;

        logger.debug('Available tags fetched', {
          tagCount: tags.length,
          total,
          hasSearch: !!params.search,
        });

        return {
          success: true,
          data: {
            tags,
            total,
          },
        };
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.error('Failed to get available tags', {
          error: errorMessage,
          search: params.search,
        });

        return {
          success: false,
          error: `Failed to get available tags: ${errorMessage}`,
        };
      }
    },
  });

  logger.info('✅ Contact tag handlers registered');
}
