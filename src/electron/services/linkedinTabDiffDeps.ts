// SPDX-License-Identifier: EUPL-1.2
/**
 * Dependency-injection interface types for the LinkedIn tab apply-diff
 * orchestrator.
 *
 * Extracted from linkedinTabDiff.ts so the contact-scalar and relation-apply
 * helper modules can depend on these shapes without importing back into
 * linkedinTabDiff.ts (which imports their implementations) — breaking an import
 * cycle. Re-exported from linkedinTabDiff.ts for backward compatibility.
 */

import type {
  Entity,
  EntityType,
  EntityUpdateData,
} from '../../types/kg/entity.types';
import type {
  CreateRelationOptions,
  Relation,
} from '../../services/kg/RelationshipService.types';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { ObservationCreateData } from '../../repositories/ObservationRepository';
import type {
  EntityLookupLike,
  RelationQueryLookupLike,
} from './linkedinTabContactResolver';

export interface RelationshipServiceLike extends RelationQueryLookupLike {
  endRelation(
    id: string,
    asOfDate: string,
    userId?: string
  ): Promise<ServiceResult<Relation>>;
  createRelation(
    options: CreateRelationOptions
  ): Promise<ServiceResult<Relation>>;
  updateRelation(
    id: string,
    updates: { properties?: Record<string, unknown> },
    userId?: string
  ): Promise<ServiceResult<Relation>>;
}

export interface EntityWriteServiceLike extends EntityLookupLike {
  createEntity(options: {
    type: EntityType;
    name?: string;
    data: Record<string, unknown>;
    userId?: string;
    confidence?: number;
    source?: string;
  }): Promise<ServiceResult<Entity>>;
  queryEntities(
    filters: { type?: EntityType; properties?: Record<string, unknown> },
    options?: { limit?: number }
  ): Promise<ServiceResult<{ entities: Entity[] }>>;
  /**
   * Story 44.4: update a contact entity's scalar properties
   * (headline / location).
   *
   * Story 44.2 P10 hooked `kg:entity:update` to auto-write an audit
   * observation when the IPC caller attaches an `observation:` payload.
   * `EntityUpdateData` deliberately has NO `observation` field — the
   * apply-diff handler writes observations explicitly inside its own
   * transaction, and this type prevents the double-write that would
   * happen if the IPC payload shape leaked into this surface.
   */
  updateEntity(
    id: string,
    updates: EntityUpdateData
  ): Promise<ServiceResult<Entity>>;
}

export interface ObservationWriteLike {
  create(observation: ObservationCreateData): void;
}

export interface TransactionLike {
  withTransaction<T>(fn: () => Promise<T>): Promise<T>;
}

export interface ApplyDiffDeps {
  entityService: EntityWriteServiceLike;
  relationService: RelationshipServiceLike;
  observationRepository: ObservationWriteLike;
  transactionManager: TransactionLike;
}
