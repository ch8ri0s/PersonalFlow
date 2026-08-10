// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Detail IPC Handlers (Feature: 006-contact-details-page)
 *
 * Handles fetching hydrated contact details with employment and notes
 * for the Contact Detail Page.
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { ContactDetailHandlerServices } from './contact-detail-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import { isContact } from '../../../../services/kg/entityType';
import type { Entity } from '../../../../types/kg';
import type { Relation } from '../../../../services/kg/RelationshipService.types';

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
 * Last interaction information (Story 3-4)
 */
interface LastInteraction {
  date: string | null;
  type: 'Note' | 'Meeting' | 'Call' | null;
  summary?: string;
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
  lastInteraction?: LastInteraction;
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
  country?: string;
  country_code?: string;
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
    // id must come from the hydrated has_email/has_phone relation entity.
    // Entries lacking an id are dropped rather than given a synthetic one —
    // a synthetic id would round-trip into update/remove payloads and fail
    // silently against the backend (no relation has that to_entity_id).
    emails: ((props.emails || []) as RawEmail[])
      .filter((e) => !!e.id)
      .map((e) => ({
        id: e.id!,
        contactId: entity.id,
        email: e.address || e.email || '',
        type: e.type || 'work',
        isPrimary: e.is_primary || e.isPrimary || false,
        createdAt:
          e.created_at || entity.created_at || new Date().toISOString(),
      })),
    phones: ((props.phones || []) as RawPhone[])
      .filter((p) => !!p.id)
      .map((p) => ({
        id: p.id!,
        contactId: entity.id,
        phone: p.number || p.phone || '',
        type: p.type || 'mobile',
        isPrimary: p.is_primary || p.isPrimary || false,
        isWhatsapp: p.is_whatsapp || p.isWhatsapp || false,
        country: p.country || p.country_code || undefined,
        createdAt:
          p.created_at || entity.created_at || new Date().toISOString(),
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
    // Fix (export-drift train): `title` is the canonical works_at title key
    // (CompanyRelationManager) — it must win over the legacy fallbacks.
    position:
      relationProps.title ||
      relationProps.position ||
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
 * Fetch last interactions for multiple contacts in batch (Story 3-4, Task 4)
 * Optimized for contact list display - 2 IPC calls instead of N*2
 */
async function fetchBatchLastInteractions(
  contactIds: string[],
  services: ContactDetailHandlerServices
): Promise<Map<string, LastInteraction>> {
  const result = new Map<string, LastInteraction>();

  if (contactIds.length === 0) {
    return result;
  }

  // Initialize all contacts with null interaction
  for (const id of contactIds) {
    result.set(id, { date: null, type: null });
  }

  // Batch fetch all relations for all contacts
  const batchRelationsResult =
    await services.kgRelationshipService!.getBatchRelationships(contactIds, [
      'has_note',
      'participated_in',
    ]);

  if (!batchRelationsResult?.success || !batchRelationsResult.data) {
    return result;
  }

  const relationsByContact = batchRelationsResult.data;

  // Collect all interaction entity IDs
  const allInteractionIds = new Set<string>();
  for (const relations of Object.values(relationsByContact)) {
    for (const rel of relations as { to_entity_id: string }[]) {
      allInteractionIds.add(rel.to_entity_id);
    }
  }

  if (allInteractionIds.size === 0) {
    return result;
  }

  // Batch fetch all interaction entities
  const interactionsResult = await services.kgEntityService!.getEntitiesByIds(
    Array.from(allInteractionIds)
  );

  if (!interactionsResult.success || !interactionsResult.data) {
    return result;
  }

  // Create lookup map for interactions
  const interactionMap = new Map<string, Entity>();
  for (const entity of interactionsResult.data) {
    if (['Note', 'Meeting', 'Call'].includes(entity.type)) {
      interactionMap.set(entity.id, entity);
    }
  }

  // Process each contact's interactions
  for (const contactId of contactIds) {
    const relations = (relationsByContact[contactId] || []) as {
      to_entity_id: string;
    }[];

    // Get all valid interaction entities for this contact
    const contactInteractions: Entity[] = [];
    for (const rel of relations) {
      const entity = interactionMap.get(rel.to_entity_id);
      if (entity) {
        contactInteractions.push(entity);
      }
    }

    if (contactInteractions.length === 0) {
      continue;
    }

    // Sort by created_at descending to get most recent
    contactInteractions.sort((a, b) => {
      const dateA = new Date(a.created_at || 0).getTime();
      const dateB = new Date(b.created_at || 0).getTime();
      return dateB - dateA;
    });

    const latest = contactInteractions[0];
    const props = latest.properties || {};

    result.set(contactId, {
      date: latest.created_at || null,
      type: latest.type as 'Note' | 'Meeting' | 'Call',
      summary:
        props.title ||
        props.subject ||
        (props.content ? props.content.substring(0, 100) : undefined),
    });
  }

  return result;
}

/**
 * Fetch last interaction for a contact (Story 3-4)
 * Extracted to reduce cognitive complexity of main handler
 */
async function fetchLastInteraction(
  contactId: string,
  services: ContactDetailHandlerServices
): Promise<LastInteraction> {
  // Get all interactions (notes via has_note, meetings/calls via participated_in)
  const interactionRelations =
    await services.kgRelationshipService!.queryRelations({
      from_entity_id: contactId,
    });

  if (!interactionRelations.success || !interactionRelations.data) {
    return { date: null, type: null };
  }

  // Filter to interaction-related relations
  const interactionRels = interactionRelations.data.filter(
    (r) =>
      r.relation_type === 'has_note' || r.relation_type === 'participated_in'
  );

  if (interactionRels.length === 0) {
    return { date: null, type: null };
  }

  // Batch fetch the interaction entities
  const interactionIds = interactionRels.map((r) => r.to_entity_id);
  const interactionsResult =
    await services.kgEntityService!.getEntitiesByIds(interactionIds);

  if (!interactionsResult.success || !interactionsResult.data) {
    return { date: null, type: null };
  }

  // Filter to valid interaction types and find most recent
  const interactions = interactionsResult.data
    .filter((e) => ['Note', 'Meeting', 'Call'].includes(e.type))
    .sort((a, b) => {
      const dateA = new Date(a.created_at || 0).getTime();
      const dateB = new Date(b.created_at || 0).getTime();
      return dateB - dateA;
    });

  if (interactions.length === 0) {
    return { date: null, type: null };
  }

  const latest = interactions[0];
  const props = latest.properties || {};

  return {
    date: latest.created_at || null,
    type: latest.type as 'Note' | 'Meeting' | 'Call',
    summary:
      props.title ||
      props.subject ||
      (props.content ? props.content.substring(0, 100) : undefined),
  };
}

/**
 * Register all contact detail handlers
 */
export function registerContactDetailHandlers(
  factory: IPCHandlerFactory,
  services: ContactDetailHandlerServices
): void {
  // ===== GET CONTACT DETAIL =====
  factory.register({
    channel: 'contact:getDetail',
    schema: schemas.contactDetail.get,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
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
      if (!isContact(contactEntity)) {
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
      if (params.include_employment !== false) {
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
      if (params.include_notes) {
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

      // 5. Fetch last interaction (Story 3-4)
      let lastInteraction: LastInteraction | undefined;
      if (params.include_last_interaction !== false) {
        lastInteraction = await fetchLastInteraction(params.id, services);
      }

      const response: HydratedContactResponse = {
        contact,
        employment,
        ...(params.include_notes && notes ? { notes } : {}),
        ...(params.include_last_interaction !== false && lastInteraction
          ? { lastInteraction }
          : {}),
      };

      logger.debug('Contact detail fetched successfully', {
        contact_id: params.id,
        emailCount: contact.emails.length,
        phoneCount: contact.phones.length,
        employmentCount: employment.length,
        noteCount: notes?.length || 0,
        hasLastInteraction: !!lastInteraction?.date,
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

      // Call the updateWorksAtRelation method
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

  // ===== BATCH LAST INTERACTIONS (Story 3-4, Task 4) =====
  // For contact list display - batch fetch to avoid N+1 queries
  factory.register({
    channel: 'contact:batchLastInteractions',
    schema: schemas.contactDetail.batchLastInteractions,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params: { contact_ids: string[] }) => {
      logger.debug('Batch fetching last interactions', {
        contactCount: params.contact_ids.length,
      });

      // Validate required services
      if (!services.kgEntityService || !services.kgRelationshipService) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      // Limit batch size to prevent memory issues
      const maxBatchSize = 200;
      if (params.contact_ids.length > maxBatchSize) {
        logger.warn('Batch size exceeds limit, truncating', {
          requested: params.contact_ids.length,
          limit: maxBatchSize,
        });
      }
      const contactIds = params.contact_ids.slice(0, maxBatchSize);

      const interactionsMap = await fetchBatchLastInteractions(
        contactIds,
        services
      );

      // Convert Map to object for JSON serialization
      const interactionsObj: Record<string, LastInteraction> = {};
      for (const [id, interaction] of interactionsMap) {
        interactionsObj[id] = interaction;
      }

      logger.debug('Batch last interactions fetched', {
        contactCount: contactIds.length,
        withInteractions: Object.values(interactionsObj).filter(
          (i) => i.date !== null
        ).length,
      });

      return {
        success: true,
        data: interactionsObj,
      };
    },
  });

  logger.info('✅ Contact detail handlers registered');
}
