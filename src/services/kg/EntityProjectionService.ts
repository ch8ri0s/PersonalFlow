// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityProjectionService
 *
 * Centralizes the hydration + transformation logic that was previously
 * duplicated across entityHandlers.ts and systemHandlers.ts. Converts
 * backend snake_case entities into frontend-ready camelCase shapes.
 *
 * Architecture Correction Plan — Step 3.
 */

import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { Entity } from '../../types/kg/entity.types';
import { transformEntityToContact } from '../transformers/entityToContact';
import { transformEntityToCompany } from '../transformers/entityToCompany';
import { RelationRepository } from '../../repositories/RelationRepository';
import { logger } from '../../utils/logger';

/**
 * Minimal interface for the ContactHydrationService dependency.
 * Avoids importing the full class to keep this module lightweight.
 */
interface ContactHydrationDep {
  hydrateContacts(
    entities: Entity[],
    options?: { gracefulFallback?: boolean }
  ): Promise<{ success: boolean; data?: Entity[] }>;
  hydrateContact(
    entity: Entity,
    options?: { gracefulFallback?: boolean }
  ): Promise<{ success: boolean; data?: Entity }>;
}

export class EntityProjectionService {
  private relationRepo: RelationRepository;

  constructor(
    private db: IDatabaseAccess,
    private contactHydration: ContactHydrationDep | null
  ) {
    this.relationRepo = new RelationRepository(db);
  }

  /**
   * Project a mixed array of entities (Contact + Company + other) into
   * frontend-ready camelCase shapes. Unknown types pass through unchanged.
   */
  async projectMixed(entities: Entity[]): Promise<any[]> {
    const contactEntities = entities.filter((e) => e.type === 'Contact');
    const hydratedContacts = await this.hydrateContactBatch(contactEntities);

    const companyIds = entities
      .filter((e) => e.type === 'Company')
      .map((e) => e.id);
    const companyCountsMap = await this.relationRepo.batchCountRelatedEntities(
      companyIds,
      'Contact'
    );

    return Promise.all(
      entities.map(async (entity) => {
        if (entity.type === 'Contact') {
          const hydrated = hydratedContacts.get(entity.id) || entity;
          /**
           * The `as any` casts on `this.db` bridge IDatabaseAccess →
           * the transformer's DatabaseService interface. This is a
           * separate type-debt item from the Entity-shape unification
           * (Phase 4) and is tracked as a follow-up.
           */
          return transformEntityToContact(hydrated, this.db as any);
        }
        if (entity.type === 'Company') {
          return transformEntityToCompany(
            entity,
            this.db as any,
            companyCountsMap.get(entity.id) ?? 0
          );
        }
        return entity;
      })
    );
  }

  /**
   * Project a list of Contact entities with hydration.
   */
  async projectContacts(entities: Entity[]): Promise<any[]> {
    const hydratedContacts = await this.hydrateContactBatch(entities);

    return Promise.all(
      entities.map(async (entity) => {
        const hydrated = hydratedContacts.get(entity.id) || entity;
        return transformEntityToContact(hydrated, this.db as any);
      })
    );
  }

  /**
   * Project a single Contact entity with hydration.
   */
  async projectContact(entity: Entity): Promise<any> {
    let entityToTransform = entity;
    if (this.contactHydration) {
      const result = await this.contactHydration.hydrateContact(entity, {
        gracefulFallback: true,
      });
      if (result.success && result.data) {
        entityToTransform = result.data;
      }
    }
    return transformEntityToContact(entityToTransform, this.db as any);
  }

  /**
   * Project a list of Company entities with batch contact counts.
   */
  async projectCompanies(entities: Entity[]): Promise<any[]> {
    const companyIds = entities.map((e) => e.id);
    const companyCountsMap = await this.relationRepo.batchCountRelatedEntities(
      companyIds,
      'Contact'
    );

    return Promise.all(
      entities.map(async (entity) =>
        transformEntityToCompany(
          entity,
          this.db as any,
          companyCountsMap.get(entity.id) ?? 0
        )
      )
    );
  }

  /**
   * Project a single Company entity, optionally with a pre-loaded contact count.
   */
  async projectCompany(
    entity: Entity,
    preloadedContactCount?: number
  ): Promise<any> {
    return transformEntityToCompany(
      entity,
      this.db as any,
      preloadedContactCount
    );
  }

  /**
   * Batch-hydrate contacts and return a Map keyed by entity ID.
   */
  private async hydrateContactBatch(
    entities: Entity[]
  ): Promise<Map<string, Entity>> {
    const hydrated = new Map<string, Entity>();
    if (entities.length === 0 || !this.contactHydration) {
      return hydrated;
    }
    try {
      const result = await this.contactHydration.hydrateContacts(entities, {
        gracefulFallback: true,
      });
      if (result.success && result.data) {
        result.data.forEach((c) => hydrated.set(c.id, c));
      }
    } catch (error) {
      logger.warn('Contact hydration failed, using raw entities', {
        error: error instanceof Error ? error.message : String(error),
        count: entities.length,
      });
    }
    return hydrated;
  }
}
