// SPDX-License-Identifier: EUPL-1.2
/**
 * Batch-loaded contact transformation for UnifiedDataService.
 *
 * Eliminates the N+1 IPC fan-out that previously did 200+ calls for
 * 100 contacts: one batched relation fetch + one batched entity fetch
 * (for emails/phones/companies) + one batched last-interaction fetch.
 * Total: 3 IPC roundtrips regardless of the contact count.
 *
 * Detection short-circuits: if the backend already hydrated the contact
 * (`emails` / `phones` arrays present), this returns the entities
 * untouched.
 *
 * Phase 2.3a split — extracted from UnifiedDataService.ts.
 */
import { logger } from '../../utils/logger';
import {
  contactClient,
  kgRelationClient,
  kgEntityClient,
} from '../../ipc/clients';

export class ContactRelationshipsTransformer {
  /* eslint-disable complexity, sonarjs/cognitive-complexity --
     inherited from pre-split UnifiedDataService; named-stage
     decomposition (validate, fetchRelations, fetchEntities, hydrate,
     enrichWithLastInteractions) is queued for Phase 2.3b. */
  async transformMany(entities: any[]): Promise<any[]> {
    if (!entities || entities.length === 0) {
      return [];
    }

    const firstEntity = entities[0];
    if (
      firstEntity &&
      Array.isArray(firstEntity.emails) &&
      Array.isArray(firstEntity.phones)
    ) {
      // Backend already hydrated — skip the batch fetch entirely
      return entities;
    }

    const contactIds = entities.map((e) => e.id);

    try {
      const relationResult = await kgRelationClient.getBatch({
        entity_ids: contactIds,
        relation_types: ['has_email', 'has_phone', 'works_at'],
      });

      if (!relationResult?.success) {
        logger.warn('Batch relation fetch failed, falling back to empty data');
        return entities.map((entity) => this.fallbackEmpty(entity));
      }

      const relationsByContact = relationResult.data || {};

      const entityIdsToFetch = new Set<string>();
      for (const relations of Object.values(relationsByContact)) {
        for (const relation of relations as any[]) {
          entityIdsToFetch.add(relation.toEntityId);
        }
      }

      const entityMap = new Map<string, any>();

      if (entityIdsToFetch.size > 0) {
        const entitiesResult = await kgEntityClient.getBatch({
          ids: Array.from(entityIdsToFetch),
        });

        if (!entitiesResult?.success) {
          logger.warn('Batch entity fetch failed, falling back to empty data');
          return entities.map((entity) => this.fallbackEmpty(entity));
        }

        for (const entity of entitiesResult.data || []) {
          entityMap.set(entity.id, entity);
        }
      }

      const transformedContacts = entities.map((entity) =>
        this.hydrateContact(entity, relationsByContact, entityMap)
      );

      // Story 3-4, Task 4: batch-fetch last interactions
      try {
        const lastInteractionsResult =
          await contactClient.batchLastInteractions({ contactIds });

        if (
          lastInteractionsResult?.success &&
          lastInteractionsResult.data
        ) {
          for (const contact of transformedContacts) {
            const interaction = lastInteractionsResult.data[contact.id];
            if (interaction) {
              contact.lastInteraction = interaction;
            }
          }
        }
      } catch (interactionError) {
        logger.warn(
          'Failed to fetch last interactions for contacts:',
          interactionError as Record<string, any>
        );
        // Non-fatal: contacts still display, just without last interaction
      }

      return transformedContacts;
    } catch (error) {
      logger.error(
        'Error loading contact relationships in batch:',
        error as Record<string, any>
      );
      return entities.map((entity) => this.fallbackEmpty(entity));
    }
  }

  /* eslint-enable complexity, sonarjs/cognitive-complexity */

  async transformOne(entity: any): Promise<any> {
    const contacts = await this.transformMany([entity]);
    return contacts[0];
  }

  private fallbackEmpty(entity: any): any {
    const contact = this.entityToContactBase(entity);
    contact.emails = [];
    contact.phones = [];
    return contact;
  }

  private hydrateContact(
    entity: any,
    relationsByContact: Record<string, any>,
    entityMap: Map<string, any>
  ): any {
    const contact = this.entityToContactBase(entity);
    const relations = (relationsByContact[entity.id] || []) as any[];

    contact.emails = relations
      .filter((r: any) => r.relationType === 'has_email')
      .map((r: any) => {
        const emailEntity = entityMap.get(r.toEntityId);
        if (!emailEntity) return null;

        const emailProps = emailEntity.properties || {};
        const relationProps = r.properties || {};
        return {
          id: emailEntity.id,
          contact_id: entity.id,
          email: emailProps.address || emailEntity.name,
          type: emailProps.subtype || 'work',
          is_primary: relationProps.isPrimary ?? false,
          created_at: emailEntity.createdAt,
        };
      })
      .filter(Boolean);

    contact.phones = relations
      .filter((r: any) => r.relationType === 'has_phone')
      .map((r: any) => {
        const phoneEntity = entityMap.get(r.toEntityId);
        if (!phoneEntity) return null;

        const phoneProps = phoneEntity.properties || {};
        const relationProps = r.properties || {};
        return {
          id: phoneEntity.id,
          contact_id: entity.id,
          phone: phoneProps.number || phoneEntity.name,
          type: phoneProps.subtype || 'work',
          is_whatsapp: phoneProps.is_whatsapp || false,
          is_primary: relationProps.isPrimary ?? false,
          created_at: phoneEntity.createdAt,
        };
      })
      .filter(Boolean);

    const worksAtRelation = relations.find(
      (r: any) => r.relationType === 'works_at'
    );
    if (worksAtRelation) {
      const companyEntity = entityMap.get(worksAtRelation.toEntityId);
      if (companyEntity) {
        contact.company = companyEntity.name;
        contact.company_id = companyEntity.id;
      }
    }

    if (contact.emails.length > 0 && !contact.email) {
      const primary =
        contact.emails.find((e: any) => e.is_primary) || contact.emails[0];
      contact.email = primary.email;
    }

    if (contact.phones.length > 0 && !contact.phone) {
      const primary =
        contact.phones.find((p: any) => p.is_primary) || contact.phones[0];
      contact.phone = primary.phone;
    }

    return contact;
  }

  /* eslint-disable complexity --
     inherited from pre-split UnifiedDataService; the cascade of
     property fallbacks (display_name → entity.name → first+last →
     'Unnamed Contact') is load-bearing across legacy fixtures.
     Named-stage decomposition queued for Phase 2.3b. */
  private entityToContactBase(entity: any): any {
    // Pre-transformed entities (from the backend) come through with
    // top-level firstName/lastName and no `properties` blob — pass them
    // through after backfilling displayName if missing.
    if (entity && entity.firstName !== undefined && !entity.properties) {
      if (!entity.displayName) {
        entity.displayName =
          `${entity.firstName || ''} ${entity.lastName || ''}`.trim() ||
          'Unnamed Contact';
      }
      return entity;
    }

    if (!entity || !entity.properties) {
      logger.warn('Invalid entity passed to entityToContactBase:', entity);
      return entity;
    }

    const props = entity.properties;

    const firstName = props.first_name || '';
    const lastName = props.last_name || '';

    const displayName =
      props.display_name ||
      entity.name ||
      `${firstName} ${lastName}`.trim() ||
      'Unnamed Contact';

    // Convert snake_case (backend) to camelCase (frontend)
    return {
      id: entity.id,
      firstName,
      lastName,
      displayName,
      email: props.email || null,
      phone: props.phone || null,
      company: props.company || null,
      jobTitle: props.job_title || null,
      bio: props.bio || null,
      notes: props.notes || null,
      linkedin: props.linkedin || null,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      userId: props.user_id || null,
    };
  }
  /* eslint-enable complexity */
}
