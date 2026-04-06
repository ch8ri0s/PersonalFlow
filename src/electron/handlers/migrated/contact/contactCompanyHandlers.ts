// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Company IPC Handlers
 *
 * Handles company change operations for contacts, including
 * closing previous employment and creating new works_at relations.
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { Services } from '../../../../types/serviceManager';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import type { Entity } from '../../../../types/kg';

export function registerContactCompanyHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // ===== CHANGE COMPANY =====
  // Closes previous employment and creates new works_at relation
  factory.register({
    channel: 'contact:changeCompany',
    schema: schemas.contactDetail.changeCompany,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async (params: {
      contactId: string;
      companyId?: string;
      companyName?: string;
      jobTitle?: string;
    }) => {
      logger.debug('Changing company for contact', {
        contactId: params.contactId,
        companyId: params.companyId,
        companyName: params.companyName,
      });

      // Validate required services
      if (!services.kgEntityService || !services.kgContactRelationService) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      // 1. Get the contact entity
      const contactResult = await services.kgEntityService.getEntity(
        params.contactId
      );
      if (!contactResult.success || !contactResult.data) {
        return {
          success: false,
          error: 'Contact not found',
        };
      }

      if (contactResult.data.type !== 'Contact') {
        return {
          success: false,
          error: 'Entity is not a Contact',
        };
      }

      // 2. Resolve company entity
      let companyEntity: Entity | null = null;

      if (params.companyId) {
        const companyResult = await services.kgEntityService.getEntity(
          params.companyId
        );
        if (!companyResult.success || !companyResult.data) {
          return { success: false, error: 'Company not found' };
        }
        companyEntity = companyResult.data;

        if (companyResult.data.type !== 'Company') {
          return {
            success: false,
            error: 'Entity is not a Company',
          };
        }
      } else if (params.companyName) {
        // Find or create company with deduplication
        const foundCompany =
          await services.kgContactRelationService.findOrCreateCompany(
            params.companyName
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
            jobTitle: params.jobTitle,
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
        contactId: params.contactId,
        companyId: companyEntity.id,
        relationId: relation.id,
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
