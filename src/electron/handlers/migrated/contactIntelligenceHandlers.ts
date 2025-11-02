/**
 * Contact Intelligence IPC Handlers using Factory Pattern
 * Handles contact-specific AI/ML operations like auto-tagging and enhancement
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerContactIntelligenceHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // ===== AUTO-TAG CONTACT =====
  factory.register({
    channel: 'contact:autoTag',
    schema: schemas.contactIntelligence.autoTag,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    // eslint-disable-next-line complexity
    handler: async (params: any) => {
      logger.debug('Intelligence: Auto-tagging contact', {
        contactId: params.contactId,
      });

      if (!services.kgIntelligenceService || !services.kgEntityService) {
        throw new Error('Intelligence or Entity service not available');
      }

      // Get contact entity
      const contactResult = await services.kgEntityService.getEntity(
        params.contactId
      );

      if (!contactResult.success || !contactResult.data) {
        return { success: false, error: 'Contact not found' };
      }

      const contact = contactResult.data;
      const props = contact.properties || {};

      // Build text for analysis
      const text = [
        props.first_name,
        props.last_name,
        props.job_title,
        props.company,
        props.bio,
        props.location,
      ]
        .filter(Boolean)
        .join(' ');

      // Use intelligence service to extract entities/tags
      const extractResult =
        await services.kgIntelligenceService.extractEntities({
          text,
          entity_types: ['Tag', 'Skill', 'Industry'],
        });

      if (!extractResult.success || !extractResult.data) {
        return { success: false, error: 'Failed to extract tags' };
      }

      // Extract suggested tags from the result
      const suggestedTags = extractResult.data.entities
        ?.filter((e: any) => e.type === 'Tag' || e.type === 'Skill')
        .map((e: any) => e.name || e.properties?.name)
        .filter(Boolean)
        .slice(0, 10); // Limit to 10 tags

      return {
        success: true,
        data: {
          contact_id: params.contactId,
          suggested_tags: suggestedTags || [],
          confidence: extractResult.data.confidence || 0.5,
        },
      };
    },
  });

  // ===== ENHANCE CONTACT (Alias for enrichEntity) =====
  factory.register({
    channel: 'contact:enhance',
    schema: schemas.contactIntelligence.enhance,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute (expensive)
    handler: async (params: any) => {
      logger.debug('Intelligence: Enhancing contact', {
        contactId: params.contact?.id,
      });

      if (!services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      // Map to enrichEntity
      return await services.kgIntelligenceService.enrichEntity({
        entity_id: params.contact?.id,
        entity_type: 'Contact',
        enhancement_types: params.enhancement_types || [
          'linkedin',
          'company',
          'skills',
        ],
      });
    },
  });

  logger.info(
    '✅ Contact intelligence handlers registered with factory pattern'
  );
}
