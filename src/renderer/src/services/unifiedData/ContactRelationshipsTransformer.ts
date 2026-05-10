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
  async transformMany(entities: any[]): Promise<any[]> {
    const shortCircuit =
      ContactRelationshipsTransformer.checkAlreadyHydrated(entities);
    if (shortCircuit) return shortCircuit;

    const contactIds = entities.map((e) => e.id);

    try {
      const relationsByContact = await this.fetchRelationsBatch(contactIds);
      if (!relationsByContact) {
        return entities.map((entity) => this.fallbackEmpty(entity));
      }

      const entityMap =
        await this.fetchRelatedEntitiesBatch(relationsByContact);
      if (!entityMap) {
        return entities.map((entity) => this.fallbackEmpty(entity));
      }

      const transformedContacts = entities.map((entity) =>
        this.hydrateContact(entity, relationsByContact, entityMap)
      );

      await this.enrichWithLastInteractions(transformedContacts, contactIds);

      return transformedContacts;
    } catch (error) {
      logger.error(
        'Error loading contact relationships in batch:',
        error as Record<string, any>
      );
      return entities.map((entity) => this.fallbackEmpty(entity));
    }
  }

  /**
   * Stage 1 — short-circuit checks: empty input → []; backend-already-
   * hydrated input (first entity has populated `emails`/`phones`
   * arrays) → return the entities untouched. Returns `null` when the
   * orchestrator should proceed with the batch fetch.
   */
  private static checkAlreadyHydrated(entities: any[]): any[] | null {
    if (!entities || entities.length === 0) return [];
    const firstEntity = entities[0];
    if (
      Array.isArray(firstEntity?.emails) &&
      Array.isArray(firstEntity?.phones)
    ) {
      return entities;
    }
    return null;
  }

  /**
   * Stage 2 — single batched relation fetch (1 IPC call). Returns the
   * `relationsByContact` map on success, or `null` when the batch
   * call failed (caller falls back to empty data per contact).
   */
  private async fetchRelationsBatch(
    contactIds: string[]
  ): Promise<Record<string, any> | null> {
    const relationResult = await kgRelationClient.getBatch({
      entity_ids: contactIds,
      relation_types: ['has_email', 'has_phone', 'works_at'],
    });
    if (!relationResult?.success) {
      logger.warn('Batch relation fetch failed, falling back to empty data');
      return null;
    }
    return relationResult.data || {};
  }

  /**
   * Stage 3 — single batched entity fetch for every related entity
   * referenced by the relation map (1 IPC call). Returns an empty
   * Map when there are no related entities, the populated Map on
   * success, or `null` when the batch call failed.
   */
  private async fetchRelatedEntitiesBatch(
    relationsByContact: Record<string, any>
  ): Promise<Map<string, any> | null> {
    const entityIdsToFetch = new Set<string>();
    for (const relations of Object.values(relationsByContact)) {
      for (const relation of relations as any[]) {
        entityIdsToFetch.add(relation.toEntityId);
      }
    }

    const entityMap = new Map<string, any>();
    if (entityIdsToFetch.size === 0) return entityMap;

    const entitiesResult = await kgEntityClient.getBatch({
      ids: Array.from(entityIdsToFetch),
    });
    if (!entitiesResult?.success) {
      logger.warn('Batch entity fetch failed, falling back to empty data');
      return null;
    }
    for (const entity of entitiesResult.data || []) {
      entityMap.set(entity.id, entity);
    }
    return entityMap;
  }

  /**
   * Stage 5 — Story 3-4, Task 4: batched last-interaction enrichment
   * (1 IPC call). Mutates the contacts in place. Non-fatal: logs and
   * swallows errors so a failure here doesn't prevent contact
   * display.
   */
  private async enrichWithLastInteractions(
    transformedContacts: any[],
    contactIds: string[]
  ): Promise<void> {
    try {
      const lastInteractionsResult = await contactClient.batchLastInteractions({
        contactIds,
      });
      if (lastInteractionsResult?.success && lastInteractionsResult.data) {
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
  }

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

    contact.emails = this.mapContactInfoRelations({
      relations,
      entityMap,
      relationType: 'has_email',
      contactId: entity.id,
      build: (e, props) => ({
        email: props.address || e.name,
        type: props.subtype || 'work',
      }),
    });

    contact.phones = this.mapContactInfoRelations({
      relations,
      entityMap,
      relationType: 'has_phone',
      contactId: entity.id,
      build: (e, props) => ({
        phone: props.number || e.name,
        type: props.subtype || 'work',
        is_whatsapp: props.is_whatsapp || false,
      }),
    });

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

  /**
   * Shared mapper for relation-bearing contact info (emails, phones).
   * Pre-split this was two near-identical 17-line blocks tripping
   * SonarCloud's CPD; collapsed here so the per-type variation lives
   * in the `build` callback.
   */
  private mapContactInfoRelations({
    relations,
    entityMap,
    relationType,
    contactId,
    build,
  }: {
    relations: any[];
    entityMap: Map<string, any>;
    relationType: string;
    contactId: string;
    build: (sourceEntity: any, props: any) => Record<string, any>;
  }): any[] {
    return relations
      .filter((r: any) => r.relationType === relationType)
      .map((r: any) => {
        const sourceEntity = entityMap.get(r.toEntityId);
        if (!sourceEntity) return null;

        const props = sourceEntity.properties || {};
        const relationProps = r.properties || {};
        return {
          id: sourceEntity.id,
          contact_id: contactId,
          ...build(sourceEntity, props),
          is_primary: relationProps.isPrimary ?? false,
          created_at: sourceEntity.createdAt,
        };
      })
      .filter(Boolean);
  }

  private entityToContactBase(entity: any): any {
    // Pre-transformed entities pass through after backfilling displayName.
    const pretransformed =
      ContactRelationshipsTransformer.passThroughPretransformedEntity(entity);
    if (pretransformed) return pretransformed;

    if (!entity?.properties) {
      logger.warn('Invalid entity passed to entityToContactBase:', entity);
      return entity;
    }

    return ContactRelationshipsTransformer.buildContactFromProperties(entity);
  }

  /**
   * Pre-transformed pass-through: backend may emit Contacts with
   * top-level `firstName`/`lastName` and no `properties` blob. Returns
   * the entity (with `displayName` backfilled when missing) on the
   * pre-transformed shape, or `null` when the orchestrator should fall
   * through to the property-based builder. Return type is plain `any`
   * (not `any | null`) per Sonar typescript:S6571 — `any` already
   * subsumes `null`, so the union is redundant.
   */
  private static passThroughPretransformedEntity(entity: any): any {
    if (entity?.firstName === undefined || entity.properties) return null;
    if (!entity.displayName) {
      entity.displayName = ContactRelationshipsTransformer.resolveDisplayName(
        undefined,
        undefined,
        entity.firstName,
        entity.lastName
      );
    }
    return entity;
  }

  /**
   * Resolve the display name via the legacy fallback cascade:
   * `display_name` → `entity.name` → `${first} ${last}`.trim() →
   * `'Unnamed Contact'`. Centralized so both the pretransformed
   * pass-through and the property-based builder share the exact same
   * fallback semantics (load-bearing for legacy fixtures).
   */
  private static resolveDisplayName(
    displayName: string | undefined,
    entityName: string | undefined,
    firstName: string | undefined,
    lastName: string | undefined
  ): string {
    return (
      displayName ||
      entityName ||
      `${firstName || ''} ${lastName || ''}`.trim() ||
      'Unnamed Contact'
    );
  }

  /**
   * Build a camelCase contact object from a snake_case
   * `entity.properties` blob. The 11 `prop || null` mappings are
   * the snake→camel boundary; per-field branching is intrinsic.
   */
  private static buildContactFromProperties(entity: any): any {
    const props = entity.properties;
    const firstName = props.first_name || '';
    const lastName = props.last_name || '';
    return {
      id: entity.id,
      firstName,
      lastName,
      displayName: ContactRelationshipsTransformer.resolveDisplayName(
        props.display_name,
        entity.name,
        firstName,
        lastName
      ),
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
}
