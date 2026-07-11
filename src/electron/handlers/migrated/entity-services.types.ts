// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Entity IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields, src/types/serviceManager.ts) used inside
 * src/electron/handlers/migrated/entityHandlers.ts. The narrow interface
 * lists only the services this handler actually consumes, so missing-field
 * bugs are caught at compile time and unrelated service refactors no longer
 * cascade through entityHandlers.
 *
 * Field names match the legacy `Services` interface exactly so wiring in
 * registerHandlers.ts doesn't change. Real class types are used where the
 * surrounding code permits (entityProjectionService); kgEntityService stays
 * `any | null` for now — see the per-field note below for context.
 *
 * If you add a field, update both this interface AND the handler — the
 * narrow shape is the contract for entityHandlers.
 *
 * Established by PR #253's per-handler narrow-interface pattern; this file
 * is the pilot for migrating the remaining ~30 handler factory files.
 */

import type { EntityProjectionService } from '../../../services/kg/EntityProjectionService';
import type { ObservationRepository } from '../../../repositories/ObservationRepository';
import type { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';
import type { FieldProvenanceRepository } from '../../../repositories/FieldProvenanceRepository';
import type { FieldPinRepository } from '../../../repositories/FieldPinRepository';
import type { SurvivorshipService } from '../../../services/kg/workflows/survivorship/SurvivorshipService';

export interface EntityHandlerServices {
  /**
   * EntityService facade — entity CRUD, search, query, batch, navigation.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than the real `EntityServiceFacade` class for two reasons:
   *
   * 1. The `EntityService` interface in EntityService.types.ts is
   *    incomplete (omits createEntityWithDuplicateCheck, getCascadeImpact,
   *    restoreEntity, getEntitiesByIds, getEntityNavigation that this
   *    handler calls), so it cannot be used as the type here.
   *
   * 2. Importing the concrete `EntityServiceFacade` class exposes
   *    pre-existing `Entity` shape mismatches between EntityServiceFacade
   *    (returns `types/kg/entity.types.Entity`) and EntityProjectionService
   *    (consumes `types/database.Entity`) that the legacy `any | null` in
   *    Services masked. Resolving that drift is out of scope for the
   *    handler-narrowing pilot — it's a service-layer typing fix that
   *    should ship in its own PR.
   *
   * Once those two upstream issues are addressed, this should be tightened
   * to `EntityServiceFacade | null` (or the completed `EntityService`
   * interface) following the PR #253 pattern.
   */
  kgEntityService: any;
  /** Projects Contact/Company entities into frontend-ready shapes. */
  entityProjectionService: EntityProjectionService | null;
  /**
   * Observation writer used by `kg:entity:update` when a caller attaches
   * an `observation` payload to its update params (P10 — Save URL,
   * future audit flows). Optional/nullable: when unwired, the handler
   * silently skips the observation write and logs at warn level — the
   * caller's update still succeeds.
   */
  observationRepository?: ObservationRepository | null;
  /**
   * Raw source-record writer used by `kg:entity:update` for Contact
   * entities — Story 52.1 Phase B: records a `manual` connector row after
   * a successful manual field edit. Optional/nullable: when unwired, the
   * handler silently skips the write and logs at warn level — the
   * caller's update still succeeds.
   */
  contactSourceRecordRepository?: ContactSourceRecordRepository | null;
  /**
   * Field-provenance writer used by `kg:entity:update` for Contact
   * entities — Story 52.5 Phase B: after a successful manual field edit,
   * records which source decided each field so the displayed value and its
   * provenance row can never disagree (AC4/AC5). Optional/nullable: when
   * unwired (or `survivorshipService` is unwired), the handler silently
   * skips the write and logs at warn level.
   */
  fieldProvenanceRepository?: FieldProvenanceRepository | null;
  /**
   * Read-time per-field survivorship engine — Story 52.5 Phase B. Paired
   * with `contactSourceRecordRepository` + `fieldProvenanceRepository` to
   * compute the golden view for the provenance write above.
   */
  survivorshipService?: SurvivorshipService | null;
  /**
   * Per-field pin store — Story 52.5 review. When wired, the manual-edit
   * provenance tap includes pins in the golden view so a pinned field's
   * provenance names the pinned source (matching the read overlay), never
   * the un-pinned winner (AC4). Optional/nullable: when unwired, pins are
   * simply absent from the provenance computation.
   */
  fieldPinRepository?: FieldPinRepository | null;
}
