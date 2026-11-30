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
import { isCompany, isContact } from './entityType';
import type { SurvivorshipService } from './workflows/survivorship/SurvivorshipService';
import type { ContactSourceRecordRepository } from '../../repositories/ContactSourceRecordRepository';
import type { FieldPinRepository } from '../../repositories/FieldPinRepository';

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

/**
 * Story 52.5 Phase B: optional read-overlay dependencies. Omitting all
 * three keeps `EntityProjectionService` behaving exactly as before
 * (fallback guarantee) — only wired-up production roots get the golden-view
 * overlay applied on the read path.
 */
export interface EntityProjectionServiceDeps {
  survivorshipService?: SurvivorshipService;
  contactSourceRecordRepo?: ContactSourceRecordRepository;
  fieldPinRepo?: FieldPinRepository;
}

export class EntityProjectionService {
  private readonly relationRepo: RelationRepository;
  private readonly survivorshipService?: SurvivorshipService;
  private readonly contactSourceRecordRepo?: ContactSourceRecordRepository;
  private readonly fieldPinRepo?: FieldPinRepository;

  constructor(
    private readonly db: IDatabaseAccess,
    private readonly contactHydration: ContactHydrationDep | null,
    deps: EntityProjectionServiceDeps = {}
  ) {
    this.relationRepo = new RelationRepository(db);
    this.survivorshipService = deps.survivorshipService;
    this.contactSourceRecordRepo = deps.contactSourceRecordRepo;
    this.fieldPinRepo = deps.fieldPinRepo;
  }

  /**
   * Story 52.5 Phase B (AC3, AC8): overlay the read-time golden view onto a
   * hydrated Contact entity's properties, right before it's handed to
   * `transformEntityToContact`. Critical fallback: when either dependency
   * is unwired, or the entity has no raw `contact_source_records` rows, the
   * entity is returned UNCHANGED — an entity must never be blanked just
   * because survivorship isn't available or hasn't captured anything yet.
   * DW-357: only live records count — a tombstoned one (a deleted Apple
   * card) never wins a field, and an entity whose records are all
   * tombstoned takes the same unchanged fallback.
   * Errors are swallowed (non-fatal, matches the other Phase B taps).
   */
  private applySurvivorship(entityId: string, entity: Entity): Entity {
    if (!this.survivorshipService || !this.contactSourceRecordRepo) {
      return entity;
    }
    try {
      const records = this.contactSourceRecordRepo.getLiveByEntity(entityId);
      if (records.length === 0) return entity;

      const rawProperties = entity.properties;
      const properties: Record<string, unknown> =
        typeof rawProperties === 'string'
          ? JSON.parse(rawProperties)
          : ((rawProperties as Record<string, unknown> | null) ?? {});

      const pins = this.fieldPinRepo?.getByEntity(entityId) ?? [];
      const { values } = this.survivorshipService.computeGoldenView(
        entityId,
        records,
        { existingProperties: properties, pins }
      );

      return { ...entity, properties: { ...properties, ...values } };
    } catch (error) {
      logger.warn('EntityProjectionService: survivorship overlay failed', {
        entityId,
        error: error instanceof Error ? error.message : String(error),
      });
      return entity;
    }
  }

  /**
   * Project a mixed array of entities (Contact + Company + other) into
   * frontend-ready camelCase shapes. Unknown types pass through unchanged.
   */
  async projectMixed(entities: Entity[]): Promise<any[]> {
    const contactEntities = entities.filter(isContact);
    const hydratedContacts = await this.hydrateContactBatch(contactEntities);

    const companyIds = entities.filter(isCompany).map((e) => e.id);
    const companyCountsMap = await this.relationRepo.batchCountRelatedEntities(
      companyIds,
      'Contact'
    );

    return Promise.all(
      entities.map(async (entity) => {
        if (isContact(entity)) {
          const hydrated = hydratedContacts.get(entity.id) || entity;
          const withSurvivorship = this.applySurvivorship(entity.id, hydrated);
          return transformEntityToContact(withSurvivorship, this.db);
        }
        if (isCompany(entity)) {
          return transformEntityToCompany(
            entity,
            this.db,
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
        const withSurvivorship = this.applySurvivorship(entity.id, hydrated);
        return transformEntityToContact(withSurvivorship, this.db);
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
    entityToTransform = this.applySurvivorship(entity.id, entityToTransform);
    return transformEntityToContact(entityToTransform, this.db);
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
          this.db,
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
    return transformEntityToCompany(entity, this.db, preloadedContactCount);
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
