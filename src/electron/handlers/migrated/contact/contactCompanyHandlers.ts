// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Company IPC Handlers
 *
 * Handles company change operations for contacts, including
 * closing previous employment and creating new works_at relations.
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { ContactCompanyHandlerServices } from './contact-company-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import { sanitizeStrings } from '../../../../services/kg/validators/SanitizationHelpers';
import { isCompany, isContact } from '../../../../services/kg/entityType';
import type { Entity } from '../../../../types/kg';

export function registerContactCompanyHandlers(
  factory: IPCHandlerFactory,
  services: ContactCompanyHandlerServices
): void {
  // ===== CHANGE COMPANY =====
  // Closes previous employment and creates new works_at relation
  factory.register({
    channel: 'contact:changeCompany',
    schema: schemas.contactDetail.changeCompany,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async (params: {
      contact_id: string;
      company_id?: string;
      company_name?: string;
      job_title?: string;
    }) => {
      logger.debug('Changing company for contact', {
        contact_id: params.contact_id,
        company_id: params.company_id,
        company_name: params.company_name,
      });

      // Validate required services
      if (!services.kgEntityService || !services.kgContactRelationService) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      // Sanitize user-supplied string fields before passing to service layer
      const sanitizedParams = {
        company_name: params.company_name,
        job_title: params.job_title,
      };
      sanitizeStrings(sanitizedParams);

      // 1. Get the contact entity
      const contactResult = await services.kgEntityService.getEntity(
        params.contact_id
      );
      if (!contactResult.success || !contactResult.data) {
        return {
          success: false,
          error: 'Contact not found',
        };
      }

      if (!isContact(contactResult.data)) {
        return {
          success: false,
          error: 'Entity is not a Contact',
        };
      }

      // 2. Resolve company entity
      let companyEntity: Entity | null = null;

      if (params.company_id) {
        const companyResult = await services.kgEntityService.getEntity(
          params.company_id
        );
        if (!companyResult.success || !companyResult.data) {
          return { success: false, error: 'Company not found' };
        }
        companyEntity = companyResult.data;

        if (!isCompany(companyResult.data)) {
          return {
            success: false,
            error: 'Entity is not a Company',
          };
        }
      } else if (sanitizedParams.company_name) {
        // Find or create company with deduplication
        const foundCompany =
          await services.kgContactRelationService.findOrCreateCompany(
            sanitizedParams.company_name
          );
        if (!foundCompany) {
          return {
            success: false,
            error: 'Failed to find or create company',
          };
        }
        companyEntity = foundCompany;
      }

      if (!companyEntity) {
        return {
          success: false,
          error: 'Either companyId or companyName is required',
        };
      }

      // 3. Use ContactRelationService.createWorksAtRelation which
      //    internally calls closePreviousEmployment()
      const relation =
        await services.kgContactRelationService.createWorksAtRelation(
          contactResult.data,
          companyEntity,
          {
            jobTitle: sanitizedParams.job_title,
            isCurrent: true,
          }
        );

      if (!relation) {
        return {
          success: false,
          error: 'Failed to create employment relationship',
        };
      }

      logger.info('Company changed successfully for contact', {
        contact_id: params.contact_id,
        company_id: companyEntity.id,
        relation_id: relation.id,
      });

      return {
        success: true,
        data: {
          relationId: relation.id,
          companyId: companyEntity.id,
        },
      };
    },
  });

  logger.info('✅ Contact company handlers registered');
}
