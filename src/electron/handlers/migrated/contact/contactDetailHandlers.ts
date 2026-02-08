/**
 * Contact Detail IPC Handlers (Feature: 006-contact-details-page)
 *
 * Handles fetching hydrated contact details with employment and notes
 * for the Contact Detail Page.
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { Services } from '../../../../types/serviceManager';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import type { Entity, Relation } from '../../../../types/kg';

/**
 * Company structure (camelCase for frontend) for employment
 */
interface EmploymentCompany {
  id: string;
  name: string;
  industry?: string;
  description?: string;
  website?: string;
  location?: string;
}

/**
 * Employment record structure (camelCase for frontend)
 * Story 1.8: Added relationId for edit capability
 */
interface Employment {
  relationId: string;
  companyId: string;
  companyName: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
  company?: EmploymentCompany;
}

/**
 * Contact note structure (camelCase for frontend)
 */
interface ContactNote {
  id: string;
  content: string;
  title?: string;
  createdAt: string;
  createdBy?: string;
}

/**
 * Hydrated contact email (camelCase for frontend)
 */
interface ContactEmail {
  id: string;
  contactId: string;
  email: string;
  type: string;
  isPrimary: boolean;
  createdAt: string;
}

/**
 * Hydrated contact phone (camelCase for frontend)
 */
interface ContactPhone {
  id: string;
  contactId: string;
  phone: string;
  type: string;
  isPrimary: boolean;
  isWhatsapp: boolean;
  createdAt: string;
}

/**
 * Full hydrated contact response
 */
interface HydratedContactResponse {
  contact: {
    id: string;
    firstName: string;
    lastName: string;
    displayName?: string;
    jobTitle?: string;
    bio?: string;
    tags: string[];
    emails: ContactEmail[];
    phones: ContactPhone[];
    linkedin?: string;
    twitter?: string;
    github?: string;
    website?: string;
    location?: string;
    notes?: string;
    avatarUrl?: string;
    confidence?: number;
    source?: string;
    createdAt: string;
    updatedAt: string;
  };
  employment: Employment[];
  notes?: ContactNote[];
}

/**
 * Raw email structure from entity properties (snake_case from backend)
 */
interface RawEmail {
  id?: string;
  address?: string;
  email?: string;
  type?: string;
  is_primary?: boolean;
  isPrimary?: boolean;
  created_at?: string;
}

/**
 * Raw phone structure from entity properties (snake_case from backend)
 */
interface RawPhone {
  id?: string;
  number?: string;
  phone?: string;
  type?: string;
  is_primary?: boolean;
  isPrimary?: boolean;
  is_whatsapp?: boolean;
  isWhatsapp?: boolean;
  created_at?: string;
}

/**
 * Transform snake_case entity properties to camelCase contact
 */
function transformContactToFrontend(
  entity: Entity
): HydratedContactResponse['contact'] {
  const props = entity.properties || {};

  return {
    id: entity.id,
    firstName: props.first_name || '',
    lastName: props.last_name || '',
    displayName:
      props.display_name ||
      `${props.first_name || ''} ${props.last_name || ''}`.trim(),
    jobTitle: props.job_title || props.title || undefined,
    bio: props.bio || undefined,
    tags: props.tags || [],
    emails: ((props.emails || []) as RawEmail[]).map((e, idx) => ({
      id: e.id || `email-${idx}`,
      contactId: entity.id,
      email: e.address || e.email || '',
      type: e.type || 'work',
      isPrimary: e.is_primary || e.isPrimary || false,
      createdAt: e.created_at || entity.created_at || new Date().toISOString(),
    })),
    phones: ((props.phones || []) as RawPhone[]).map((p, idx) => ({
      id: p.id || `phone-${idx}`,
      contactId: entity.id,
      phone: p.number || p.phone || '',
      type: p.type || 'mobile',
      isPrimary: p.is_primary || p.isPrimary || false,
      isWhatsapp: p.is_whatsapp || p.isWhatsapp || false,
      createdAt: p.created_at || entity.created_at || new Date().toISOString(),
    })),
    linkedin: props.linkedin_url || props.linkedin || undefined,
    twitter: props.twitter_handle || props.twitter || undefined,
    github: props.github || undefined,
    website: props.website || undefined,
    location: props.location || undefined,
    notes: props.notes || undefined,
    avatarUrl: props.avatar_url || props.avatar || undefined,
    confidence: props.confidence || undefined,
    source: props.source || undefined,
    createdAt: entity.created_at || new Date().toISOString(),
    updatedAt:
      entity.updated_at || entity.created_at || new Date().toISOString(),
  };
}

/**
 * Transform works_at relation to Employment
 */
function transformToEmployment(
  relation: Relation,
  companyEntity: Entity | null
): Employment {
  const relationProps = relation.properties || {};
  const companyProps = companyEntity?.properties || {};

  // Build full company object for frontend
  const company: EmploymentCompany | undefined = companyEntity
    ? {
        id: companyEntity.id,
        name: companyEntity.name || companyProps.name || 'Unknown Company',
        industry: companyProps.industry || undefined,
        description: companyProps.description || undefined,
        website: companyProps.website || undefined,
        location:
          companyProps.location || companyProps.headquarters || undefined,
      }
    : undefined;

  return {
    relationId: relation.id,
    companyId: relation.to_entity_id || companyEntity?.id || '',
    companyName: companyEntity?.name || companyProps.name || 'Unknown Company',
    position:
      relationProps.position ||
      relationProps.title ||
      relationProps.job_title ||
      undefined,
    startDate: relationProps.start_date || undefined,
    endDate: relationProps.end_date || undefined,
    isCurrent:
      relationProps.is_current === true ||
      relationProps.is_current === 1 ||
      relationProps.is_current === 'true',
    company,
  };
}

/**
 * Transform Note entity to ContactNote
 */
function transformToNote(entity: Entity): ContactNote {
  const props = entity.properties || {};

  return {
    id: entity.id,
    content: props.content || '',
    title: props.title || undefined,
    createdAt: entity.created_at || new Date().toISOString(),
    createdBy: props.created_by || undefined,
  };
}

/**
 * Register all contact detail handlers
 */
export function registerContactDetailHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // ===== GET CONTACT DETAIL =====
  factory.register({
    channel: 'contact:getDetail',
    schema: schemas.contactDetail.get,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: {
      id: string;
      includeEmployment?: boolean;
      includeNotes?: boolean;
    }) => {
      logger.debug('Getting contact detail', {
        contactId: params.id,
        includeEmployment: params.includeEmployment,
        includeNotes: params.includeNotes,
      });

      // Validate required services
      if (!services.kgEntityService || !services.kgRelationshipService) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      // 1. Fetch contact entity
      const contactResult = await services.kgEntityService.getEntity(params.id);

      if (!contactResult.success || !contactResult.data) {
        return {
          success: false,
          error: 'Contact not found',
        };
      }

      const contactEntity = contactResult.data;

      // Verify it's a Contact type
      if (contactEntity.type !== 'Contact') {
        return {
          success: false,
          error: 'Entity is not a Contact',
        };
      }

      // 2. Hydrate contact with emails and phones
      let hydratedContact = contactEntity;
      if (services.contactHydrationService) {
        const hydrationResult =
          await services.contactHydrationService.hydrateContact(contactEntity, {
            includeEmails: true,
            includePhones: true,
            includeCompany: true,
          });
        if (hydrationResult.success && hydrationResult.data) {
          hydratedContact = hydrationResult.data;
        }
      }

      // Transform to frontend format
      const contact = transformContactToFrontend(hydratedContact);

      // 3. Fetch employment relations if requested
      let employment: Employment[] = [];
      if (params.includeEmployment !== false) {
        const relationsResult =
          await services.kgRelationshipService.queryRelations({
            from_entity_id: params.id,
            relation_type: 'works_at',
          });

        if (
          relationsResult.success &&
          relationsResult.data &&
          relationsResult.data.length > 0
        ) {
          // Batch fetch company entities
          const companyIds = relationsResult.data.map((r) => r.to_entity_id);
          const companiesResult =
            await services.kgEntityService.getEntitiesByIds(companyIds);

          const companyMap = new Map<string, Entity>();
          if (companiesResult.success && companiesResult.data) {
            for (const company of companiesResult.data) {
              companyMap.set(company.id, company);
            }
          }

          // Transform relations to employment records
          employment = relationsResult.data.map((relation) => {
            const company = companyMap.get(relation.to_entity_id) || null;
            return transformToEmployment(relation, company);
          });

          // Sort: current employment first, then by start date descending
          employment.sort((a, b) => {
            if (a.isCurrent && !b.isCurrent) return -1;
            if (!a.isCurrent && b.isCurrent) return 1;
            // Both current or both not current - sort by start date
            const dateA = a.startDate ? new Date(a.startDate).getTime() : 0;
            const dateB = b.startDate ? new Date(b.startDate).getTime() : 0;
            return dateB - dateA;
          });
        }
      }

      // 4. Fetch notes if requested
      let notes: ContactNote[] | undefined;
      if (params.includeNotes) {
        const notesRelations =
          await services.kgRelationshipService.queryRelations({
            from_entity_id: params.id,
            relation_type: 'has_note',
          });

        if (
          notesRelations.success &&
          notesRelations.data &&
          notesRelations.data.length > 0
        ) {
          const noteIds = notesRelations.data.map((r) => r.to_entity_id);
          const notesResult =
            await services.kgEntityService.getEntitiesByIds(noteIds);

          if (notesResult.success && notesResult.data) {
            notes = notesResult.data.map(transformToNote).sort((a, b) => {
              // Reverse chronological order
              const dateA = new Date(a.createdAt).getTime();
              const dateB = new Date(b.createdAt).getTime();
              return dateB - dateA;
            });
          }
        }
      }

      const response: HydratedContactResponse = {
        contact,
        employment,
        ...(params.includeNotes && notes ? { notes } : {}),
      };

      logger.debug('Contact detail fetched successfully', {
        contactId: params.id,
        emailCount: contact.emails.length,
        phoneCount: contact.phones.length,
        employmentCount: employment.length,
        noteCount: notes?.length || 0,
      });

      return {
        success: true,
        data: response,
      };
    },
  });

  // ===== UPDATE EMPLOYMENT =====
  // Story 1.8: Edit employment dates and job title (AC #2)
  factory.register({
    channel: 'contact:updateEmployment',
    schema: schemas.contactDetail.updateEmployment,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params: {
      contactId: string;
      relationId: string;
      jobTitle?: string;
      startDate?: string;
      endDate?: string;
      isCurrent?: boolean;
    }) => {
      logger.debug('Updating employment', {
        contactId: params.contactId,
        relationId: params.relationId,
      });

      // Validate required services
      if (
        !services.kgContactRelationService ||
        !services.kgRelationshipService
      ) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      // SECURITY: Verify the relation belongs to the specified contact
      // This prevents unauthorized modification of other contacts' employment records
      const relationResult = await services.kgRelationshipService.getRelation(
        params.relationId
      );
      if (!relationResult.success || !relationResult.data) {
        logger.warn('Employment relation not found', {
          contactId: params.contactId,
          relationId: params.relationId,
        });
        return {
          success: false,
          error: 'Employment record not found',
        };
      }

      const relation = relationResult.data;
      if (relation.from_entity_id !== params.contactId) {
        logger.warn('Attempted to update employment for wrong contact', {
          contactId: params.contactId,
          relationId: params.relationId,
          actualFromEntityId: relation.from_entity_id,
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
            contactId: params.contactId,
            relationId: params.relationId,
            actualRelationType: relation.relation_type,
          }
        );
        return {
          success: false,
          error: 'Invalid employment record',
        };
      }

      // Call the updateWorksAtRelation method
      const result =
        await services.kgContactRelationService.updateWorksAtRelation(
          params.relationId,
          {
            startDate: params.startDate,
            endDate: params.endDate,
            isCurrent: params.isCurrent,
            jobTitle: params.jobTitle,
          },
          params.contactId
        );

      if (!result.success) {
        logger.error('Failed to update employment', {
          contactId: params.contactId,
          relationId: params.relationId,
          error: result.error,
        });
        return {
          success: false,
          error: result.error || 'Failed to update employment',
        };
      }

      logger.info('Employment updated successfully', {
        contactId: params.contactId,
        relationId: params.relationId,
      });

      return {
        success: true,
        data: result.data,
      };
    },
  });

  logger.info('✅ Contact detail handlers registered');
}
