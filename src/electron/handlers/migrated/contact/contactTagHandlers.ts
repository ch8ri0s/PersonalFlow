// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Tag IPC Handlers (Feature: 006-contact-details-page)
 *
 * Handles tag management operations for contacts:
 * - Update tags (set/add/remove operations) with dual-write (properties.tags + tagged_with)
 * - Get available tags across all contacts
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { ContactTagHandlerServices } from './contact-tag-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import { sanitizeTagList } from '../../../../services/kg/utils/tagUtils';
import { TagNormalizationService } from '../../../../services/kg/workflows/TagNormalizationService';
import { EntityRepository } from '../../../../repositories/EntityRepository';
import { isCompany, isContact } from '../../../../services/kg/entityType';
import { broadcastKgChange } from '../../utils/kgChangeBroadcast';

/**
 * Update tags request params
 */
interface UpdateTagsParams {
  contact_id: string;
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
  services: ContactTagHandlerServices
): void {
  // ===== UPDATE CONTACT TAGS =====
  factory.register({
    channel: 'contact:updateTags',
    schema: schemas.contactDetail.updateTags,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params: UpdateTagsParams) => {
      logger.debug('Updating contact tags', {
        contact_id: params.contact_id,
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
      const contactResult = await services.kgEntityService.getEntity(
        params.contact_id
      );

      if (!contactResult.success || !contactResult.data) {
        return {
          success: false,
          error: 'Contact not found',
        };
      }

      const contact = contactResult.data;

      // Verify it's a taggable entity type (Contact or Company)
      if (!isContact(contact) && !isCompany(contact)) {
        return {
          success: false,
          error: 'Entity is not a taggable type (Contact or Company)',
        };
      }

      // Sanitize input tags
      const sanitizedInputTags = sanitizeTagList(params.tags);

      // 2. Get current tags
      const currentTags: string[] = contact.properties?.tags || [];

      // 3. Apply operation
      let newTags: string[];

      switch (params.operation) {
        case 'set':
          newTags = sanitizedInputTags;
          break;

        case 'add':
          newTags = sanitizeTagList([...currentTags, ...sanitizedInputTags]);
          break;

        case 'remove': {
          const tagsToRemove = new Set(
            sanitizedInputTags.map((t) => t.toLowerCase())
          );
          const sanitizedCurrentTags = sanitizeTagList(currentTags);
          newTags = sanitizedCurrentTags.filter(
            (t) => !tagsToRemove.has(t.toLowerCase())
          );
          break;
        }

        default:
          return {
            success: false,
            error: `Invalid operation: ${params.operation}`,
          };
      }

      // 4. Update properties.tags on contact entity (backward compatibility)
      const updateResult = await services.kgEntityService.updateEntity(
        params.contact_id,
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

      // 5. Dual-write: sync tagged_with relations via TagNormalizationService
      if (services.kgRelationshipService && services.db) {
        try {
          const tagNormService = new TagNormalizationService(
            services.db,
            services.kgEntityService,
            services.kgRelationshipService
          );
          await tagNormService.normalizeEntityTags(params.contact_id);
        } catch (error) {
          // Log but don't fail — properties.tags is already updated
          logger.warn('Failed to sync tagged_with relations', {
            contact_id: params.contact_id,
            error: (error as Error).message,
          });
        }
      }

      // Live views refresh via kg:change — every write path that mutates
      // entities must broadcast (same contract as the bulk handlers).
      // Lowercase entityType is the renderer cache key ('contact' /
      // 'company' — this channel accepts both taggable types).
      broadcastKgChange({
        entityType: contact.type.toLowerCase(),
        operation: 'updated',
        entityId: params.contact_id,
      });

      logger.debug('Contact tags updated successfully', {
        contact_id: params.contact_id,
        previousTagCount: currentTags.length,
        newTagCount: newTags.length,
        operation: params.operation,
      });

      return {
        success: true,
        data: {
          contactId: params.contact_id,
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

      if (!services.db) {
        return {
          success: false,
          error: 'Database not available',
        };
      }

      try {
        const entityRepo = new EntityRepository(services.db);
        const tags = entityRepo.getAvailableTags({
          search: params.search,
          limit: params.limit || 50,
        });
        const total = entityRepo.getAvailableTagCount(params.search);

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
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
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

  logger.info('Contact tag handlers registered');
}
