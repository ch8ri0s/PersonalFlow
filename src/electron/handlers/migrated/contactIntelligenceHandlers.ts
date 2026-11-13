// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Intelligence IPC Handlers using Factory Pattern
 * Handles contact-specific AI/ML operations like auto-tagging and enhancement
 */
import { IPCHandlerFactory, allServices } from '../ipcHandlerFactory';
import type { ContactIntelligenceHandlerServices } from './contact-intelligence-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { isSkill, isTag } from '../../../services/kg/entityType';

export function registerContactIntelligenceHandlers(
  factory: IPCHandlerFactory,
  services: ContactIntelligenceHandlerServices
): void {
  // ===== AUTO-TAG CONTACT =====
  factory.register({
    channel: 'contact:autoTag',
    schema: schemas.contactIntelligence.autoTag,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute

    requires: {
      service: () =>
        allServices({
          kgIntelligenceService: services.kgIntelligenceService,
          kgEntityService: services.kgEntityService,
        }),
      error: 'Intelligence or Entity service not available',
    },

    handler: async (
      params: any,
      _event,
      _context,
      { kgIntelligenceService, kgEntityService }
    ) => {
      logger.debug('Intelligence: Auto-tagging contact', {
        contact_id: params.contact_id,
      });

      // Get contact entity
      const contactResult = await kgEntityService.getEntity(params.contact_id);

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
      const extractResult = await kgIntelligenceService.extractEntities({
        text,
        entity_types: ['Tag', 'Skill', 'Industry'],
      });

      if (!extractResult.success || !extractResult.data) {
        return { success: false, error: 'Failed to extract tags' };
      }

      // Extract suggested tags from the result
      const suggestedTags = extractResult.data.entities
        ?.filter((e: any) => isTag(e) || isSkill(e))
        .map((e: any) => e.name || e.properties?.name)
        .filter(Boolean)
        .slice(0, 10); // Limit to 10 tags

      return {
        success: true,
        data: {
          contact_id: params.contact_id,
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
    requires: {
      service: () => services.kgIntelligenceService,
      error: 'Intelligence service not available',
    },
    handler: async (params: any, _event, _context, kgIntelligenceService) => {
      logger.debug('Intelligence: Enhancing contact', {
        contactId: params.contact?.id,
      });

      // Map to enrichEntity
      return await kgIntelligenceService.enrichEntity({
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
