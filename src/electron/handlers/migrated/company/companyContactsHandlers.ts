// SPDX-License-Identifier: EUPL-1.2
/**
 * `company:getContacts` IPC handler — list every contact employed at a
 * company. Optionally includes former employees (default: yes). Sorts
 * current employees first, then alphabetically by display name.
 *
 * Phase 2.2a split — extracted from companyHandlers.ts.
 */
import { IPCHandlerFactory, allServices } from '../../ipcHandlerFactory';
import type { CompanyHandlerServices } from '../company-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import type { Entity } from '../../../../types/kg';
import type { Relation } from '../../../../services/kg/RelationshipService.types';

interface ContactWithEmployment {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string;
  email?: string;
  phone?: string;
  position?: string;
  employment: {
    isCurrent: boolean;
    title?: string;
    startDate?: string;
    endDate?: string;
  };
}

function transformContactWithEmployment(
  contactEntity: Entity,
  relation: Relation
): ContactWithEmployment {
  const props = contactEntity.properties || {};
  const relProps = relation.properties || {};

  const firstName = props.first_name || '';
  const lastName = props.last_name || '';

  let email: string | undefined;
  if (Array.isArray(props.emails) && props.emails.length > 0) {
    const primaryEmail = props.emails.find(
      (e: { is_primary?: boolean }) => e.is_primary
    );
    email =
      (primaryEmail?.address as string) ||
      (props.emails[0]?.address as string) ||
      undefined;
  }

  let phone: string | undefined;
  if (Array.isArray(props.phones) && props.phones.length > 0) {
    const primaryPhone = props.phones.find(
      (p: { is_primary?: boolean }) => p.is_primary
    );
    phone =
      (primaryPhone?.number as string) ||
      (props.phones[0]?.number as string) ||
      undefined;
  }

  return {
    id: contactEntity.id,
    firstName,
    lastName,
    displayName:
      props.display_name || `${firstName} ${lastName}`.trim() || 'Unknown',
    email,
    phone,
    position: relProps.title || props.job_title || undefined,
    employment: {
      isCurrent:
        relProps.is_current === true ||
        relProps.is_current === 1 ||
        relProps.is_current === 'true',
      title: relProps.title || undefined,
      startDate: relProps.start_date || undefined,
      endDate: relProps.end_date || undefined,
    },
  };
}

export function registerCompanyContactsHandlers(
  factory: IPCHandlerFactory,
  services: CompanyHandlerServices
): void {
  factory.register({
    channel: 'company:getContacts',
    schema: schemas.company.getContacts,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: {
      service: () =>
        allServices({
          kgEntityService: services.kgEntityService,
          kgRelationshipService: services.kgRelationshipService,
        }),
      error: 'Required services not available',
    },
    handler: async (
      params: {
        company_id: string;
        include_former?: boolean;
      },
      _event,
      _context,
      { kgEntityService, kgRelationshipService }
    ) => {
      logger.debug('Getting contacts for company', {
        company_id: params.company_id,
        include_former: params.include_former,
      });

      const { company_id: companyId, include_former: includeFormer = true } =
        params;

      const companyResult = await kgEntityService.getEntity(companyId);
      if (!companyResult.success || !companyResult.data) {
        return {
          success: false,
          error: 'Company not found',
        };
      }

      const relationsResult = await kgRelationshipService.queryRelations({
        to_entity_id: companyId,
        relation_type: 'works_at',
      });

      if (!relationsResult.success || !relationsResult.data) {
        return {
          success: true,
          data: {
            contacts: [],
            totalCurrent: 0,
            totalFormer: 0,
          },
        };
      }

      let relations = relationsResult.data;
      if (!includeFormer) {
        relations = relations.filter(
          (r: Relation) =>
            r.properties?.is_current === true ||
            r.properties?.is_current === 1 ||
            r.properties?.is_current === 'true'
        );
      }

      if (relations.length === 0) {
        return {
          success: true,
          data: {
            contacts: [],
            totalCurrent: 0,
            totalFormer: 0,
          },
        };
      }

      const contactIds = relations.map((r: Relation) => r.from_entity_id);
      const contactsResult = await kgEntityService.getEntitiesByIds(contactIds);

      if (!contactsResult.success || !contactsResult.data) {
        return {
          success: true,
          data: {
            contacts: [],
            totalCurrent: 0,
            totalFormer: 0,
          },
        };
      }

      const contactMap = new Map<string, Entity>();
      for (const contact of contactsResult.data) {
        contactMap.set(contact.id, contact);
      }

      const contacts: ContactWithEmployment[] = [];
      let totalCurrent = 0;
      let totalFormer = 0;

      for (const relation of relations) {
        const contact = contactMap.get(relation.from_entity_id);
        if (!contact) continue;

        const transformed = transformContactWithEmployment(contact, relation);
        contacts.push(transformed);

        if (transformed.employment.isCurrent) {
          totalCurrent++;
        } else {
          totalFormer++;
        }
      }

      contacts.sort((a, b) => {
        if (a.employment.isCurrent && !b.employment.isCurrent) return -1;
        if (!a.employment.isCurrent && b.employment.isCurrent) return 1;
        return a.displayName.localeCompare(b.displayName);
      });

      logger.debug('Company contacts fetched', {
        companyId,
        totalContacts: contacts.length,
        totalCurrent,
        totalFormer,
      });

      return {
        success: true,
        data: {
          contacts,
          totalCurrent,
          totalFormer,
        },
      };
    },
  });
}
