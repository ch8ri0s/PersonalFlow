// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Detail IPC Handlers (Feature: 006-contact-details-page)
 *
 * Thin IPC boundary: Zod parse, delegate to ContactDetailReadService,
 * wrap employment updates.
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { ContactDetailHandlerServices } from './contact-detail-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import { ContactDetailReadService } from '../../../../services/kg/contacts/ContactDetailReadService';

export function registerContactDetailHandlers(
  factory: IPCHandlerFactory,
  services: ContactDetailHandlerServices
): void {
  const readService = new ContactDetailReadService(services);

  factory.register({
    channel: 'contact:getDetail',
    schema: schemas.contactDetail.get,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: {
      id: string;
      include_employment?: boolean;
      include_notes?: boolean;
      include_last_interaction?: boolean;
    }) => {
      logger.debug('Getting contact detail', {
        contact_id: params.id,
        include_employment: params.include_employment,
        include_notes: params.include_notes,
      });
      const result = await readService.getDetail(params);
      if (result.success && result.data) {
        logger.debug('Contact detail fetched successfully', {
          contact_id: params.id,
          emailCount: result.data.contact.emails.length,
          phoneCount: result.data.contact.phones.length,
          employmentCount: result.data.employment.length,
          noteCount: result.data.notes?.length || 0,
          hasLastInteraction: !!result.data.lastInteraction?.date,
        });
      }
      return result;
    },
  });

  factory.register({
    channel: 'contact:updateEmployment',
    schema: schemas.contactDetail.updateEmployment,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params: {
      contact_id: string;
      relation_id: string;
      job_title?: string;
      start_date?: string;
      end_date?: string;
      is_current?: boolean;
    }) => {
      logger.debug('Updating employment', {
        contact_id: params.contact_id,
        relation_id: params.relation_id,
      });

      if (
        !services.kgContactRelationService ||
        !services.kgRelationshipService
      ) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      const relationResult = await services.kgRelationshipService.getRelation(
        params.relation_id
      );
      if (!relationResult.success || !relationResult.data) {
        logger.warn('Employment relation not found', {
          contact_id: params.contact_id,
          relation_id: params.relation_id,
        });
        return {
          success: false,
          error: 'Employment record not found',
        };
      }

      const relation = relationResult.data;
      if (relation.from_entity_id !== params.contact_id) {
        logger.warn('Attempted to update employment for wrong contact', {
          contact_id: params.contact_id,
          relation_id: params.relation_id,
          actual_from_entity_id: relation.from_entity_id,
        });
        return {
          success: false,
          error: 'Employment record does not belong to this contact',
        };
      }

      if (relation.relation_type !== 'works_at') {
        logger.warn(
          'Attempted to update non-employment relation as employment',
          {
            contact_id: params.contact_id,
            relation_id: params.relation_id,
            actual_relation_type: relation.relation_type,
          }
        );
        return {
          success: false,
          error: 'Invalid employment record',
        };
      }

      const result =
        await services.kgContactRelationService.updateWorksAtRelation(
          params.relation_id,
          {
            startDate: params.start_date,
            endDate: params.end_date,
            isCurrent: params.is_current,
            jobTitle: params.job_title,
          },
          params.contact_id
        );

      if (!result.success) {
        logger.error('Failed to update employment', {
          contact_id: params.contact_id,
          relation_id: params.relation_id,
          error: result.error,
        });
        return {
          success: false,
          error: result.error || 'Failed to update employment',
        };
      }

      logger.info('Employment updated successfully', {
        contact_id: params.contact_id,
        relation_id: params.relation_id,
      });

      return {
        success: true,
        data: result.data,
      };
    },
  });

  factory.register({
    channel: 'contact:batchLastInteractions',
    schema: schemas.contactDetail.batchLastInteractions,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params: { contact_ids: string[] }) => {
      logger.debug('Batch fetching last interactions', {
        contactCount: params.contact_ids.length,
      });
      const result = await readService.batchLastInteractions(
        params.contact_ids
      );
      if (result.success && result.data) {
        logger.debug('Batch last interactions fetched', {
          contactCount: params.contact_ids.length,
          withInteractions: Object.values(result.data).filter(
            (i) => i.date !== null
          ).length,
        });
      }
      return result;
    },
  });

  logger.info('Contact detail handlers registered');
}
