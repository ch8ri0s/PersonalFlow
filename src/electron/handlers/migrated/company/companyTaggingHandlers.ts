// SPDX-License-Identifier: EUPL-1.2
/**
 * `company:autoTagContacts` IPC handler — find or create a Tag entity by
 * name and apply a `tagged_with` relation to every contact currently
 * employed at the given company. Idempotent per (contact, tag) pair.
 *
 * Phase 2.2a split — extracted from companyHandlers.ts.
 */
import { IPCHandlerFactory, allServices } from '../../ipcHandlerFactory';
import type { CompanyHandlerServices } from '../company-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import { broadcastKgChange } from '../../utils/kgChangeBroadcast';

export function registerCompanyTaggingHandlers(
  factory: IPCHandlerFactory,
  services: CompanyHandlerServices
): void {
  factory.register({
    channel: 'company:autoTagContacts',
    schema: schemas.company.autoTagContacts,
    rateLimit: { maxRequests: 10, windowMs: 60000 },

    requires: {
      service: () =>
        allServices({
          kgRelationshipService: services.kgRelationshipService,
          kgEntityService: services.kgEntityService,
          kgSearchService: services.kgSearchService,
        }),
      error: 'Required services not available',
    },

    handler: async (
      params: any,
      _event,
      _context,
      { kgRelationshipService, kgEntityService, kgSearchService }
    ) => {
      logger.debug('Auto-tagging contacts for company', {
        company_id: params.company_id,
        tag_name: params.tag_name,
      });

      const {
        company_id: companyId,
        tag_name: tagName,
        tag_color: tagColor,
      } = params;

      const companyResult = await kgEntityService.getEntity(companyId);
      if (!companyResult.success || !companyResult.data) {
        return {
          success: false,
          error: 'Company not found',
        };
      }

      // Find or create tag
      const tagSearchResult = await kgSearchService.searchByName(tagName, {
        entity_type: 'Tag',
        limit: 1,
      });

      let tag;
      if (tagSearchResult.success && tagSearchResult.data?.length > 0) {
        tag = tagSearchResult.data[0];
      } else {
        const tagResult = await kgEntityService.createEntity({
          type: 'Tag',
          data: {
            name: tagName,
            color: tagColor || '#3B82F6',
          },
        });

        if (!tagResult.success || !tagResult.data) {
          return {
            success: false,
            error: 'Failed to create tag',
          };
        }
        tag = tagResult.data;
      }

      // Find all contacts related to this company
      const relationsResult = await kgRelationshipService.queryRelations({
        to_entity_id: companyId,
        relation_type: 'works_at',
      });

      if (!relationsResult.success || !relationsResult.data) {
        return {
          success: true,
          data: {
            taggedCount: 0,
            totalContacts: 0,
            tag,
            companyId,
          },
        };
      }

      const contacts = relationsResult.data;
      let taggedCount = 0;

      // Sequential on purpose: check-then-create on tagged_with is not atomic,
      // so parallel iterations could race and create duplicate tag relations.
      for (const relation of contacts) {
        const contactId = relation.from_entity_id;

        const tagQuery = {
          from_entity_id: contactId,
          to_entity_id: tag.id,
          relation_type: 'tagged_with',
        };
        const existingTagResult =
          await kgRelationshipService.queryRelations(tagQuery); // NOSONAR S9382

        if (
          !existingTagResult.success ||
          !existingTagResult.data ||
          existingTagResult.data.length === 0
        ) {
          const tagRelation = {
            from: contactId,
            to: tag.id,
            type: 'tagged_with',
            properties: {},
          };
          const tagRelationResult =
            await kgRelationshipService.createRelation(tagRelation); // NOSONAR S9382

          if (tagRelationResult.success) {
            taggedCount++;
            // Refresh live views (contact list, graph) — the tagged
            // contact now carries a new tagged_with relation.
            broadcastKgChange({
              entityType: 'Contact',
              operation: 'updated',
              entityId: contactId,
            });
          }
        }
      }

      return {
        success: true,
        data: {
          taggedCount,
          totalContacts: contacts.length,
          tag,
          companyId,
        },
      };
    },
  });
}
