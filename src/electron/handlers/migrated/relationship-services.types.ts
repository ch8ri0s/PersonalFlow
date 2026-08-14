// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Relationship IPC handler factory function.
 *
 * Story 55.2 (Epic 55). Follows the per-handler-domain narrow-interface pattern
 * (see duplicate-services.types.ts): the relationship handlers depend on ONLY
 * the raw database handle, from which the `EngagementSuggestionService` is
 * constructed inline per call (thin handler; mirrors the FieldPinRepository /
 * ContactSourceRecordRepository "guard on services.db" pattern). Keeping the
 * surface this narrow means a missing dependency is a compile error, not a
 * runtime surprise.
 *
 * Field names match the corresponding `Services` properties exactly so the wide
 * aggregate in src/types/serviceManager.ts is structurally assignable to this
 * interface — the call site in registerHandlers.ts needs no adapter.
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';

export interface RelationshipHandlerServices {
  /**
   * Raw database access. Story 55.2 backs
   * `relationship:getEngagementSuggestions` with an EngagementSuggestionService
   * constructed from this handle. `null` at boot before the database is ready —
   * the handler guards on it and returns a SERVICE_UNAVAILABLE envelope.
   */
  db: IDatabaseAccess | null;
}
