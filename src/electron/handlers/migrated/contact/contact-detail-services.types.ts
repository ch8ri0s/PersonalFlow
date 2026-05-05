// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Contact Detail IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the Contact Detail handlers actually
 * consume. Missing-field bugs are caught at compile time instead of failing
 * at runtime.
 *
 * Note: although this handler lives under `migrated/contact/`, it is NOT
 * routed through the contactWorkflowHandlers orchestrator — it is registered
 * directly from src/electron/handlers/registerHandlers.ts with the wide
 * Services aggregate, so it gets its own narrow interface.
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Phase 3.1 wider — batch 7.
 */

import type { RelationshipService } from '../../../../services/kg/RelationshipService.types';
import type { ContactHydrationService } from '../../../../services/kg/contacts/ContactHydrationService';
import type { ContactRelationService } from '../../../../services/kg/workflows/ContactRelationService';

export interface ContactDetailHandlerServices {
  /**
   * EntityService facade — used by `contact:getDetail` and the employment/notes
   * helpers to fetch the contact entity (`getEntity`) and to batch-load
   * companies, interactions, and notes referenced by relations
   * (`getEntitiesByIds`).
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather than
   * the canonical `EntityService` interface for consistency with the other
   * Phase 3.1 narrow interfaces (entity-services.types.ts, etc.) — the
   * `EntityService` interface in EntityService.types.ts is incomplete
   * relative to the facade in places, and tightening it is tracked as a
   * separate type-debt thread.
   */
  kgEntityService: any | null;

  /**
   * Relationship facade — used to query employment / notes / interaction
   * relations (`queryRelations`), batch-fetch employment relations across
   * many contacts (`getBatchRelationships`), and load a single relation by
   * id when editing employment (`getRelation`).
   */
  kgRelationshipService: RelationshipService | null;

  /**
   * Contact hydration helper — used by `contact:getDetail` to enrich the
   * contact entity with denormalised emails / phones (`hydrateContact`).
   * Optional in practice: the handler checks for presence and skips
   * hydration when unavailable.
   */
  contactHydrationService: ContactHydrationService | null;

  /**
   * Contact relation workflow — used by `contact:updateEmployment` to
   * update an existing `works_at` relation (`updateWorksAtRelation`),
   * keeping the relation's properties and bi-directional employment
   * bookkeeping in sync.
   */
  kgContactRelationService: ContactRelationService | null;
}
