// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Merge Field Selection IPC handler factory
 * functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the merge field selection handlers
 * actually consume. Missing-field bugs are caught at compile time instead
 * of failing at runtime, and the dependency surface of this handler is
 * explicit.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and the
 * Phase 3.1 pilots (system / search / entity / relation handlers,
 * PRs #268-#288, #300-#304).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Phase 3.1 wider — batch 5.
 */

import type { EntityService } from '../../../services/kg/EntityService.types';
import type { GraphChangePort } from '../../../services/kg/graphChange';
import type { DuplicatesFacade } from '../../../services/kg/workflows/duplicates';

export interface MergeFieldSelectionHandlerServices {
  /**
   * Entity CRUD facade — used by `merge:get-candidates` and
   * `merge:preview-with-selections` to fetch each duplicate-group member
   * via `getEntity(member.entity_id)` for candidate assembly and preview
   * generation.
   *
   * Typed against the canonical `EntityService` interface (alias for
   * `EntityServiceFacade`). Only `getEntity` is consumed here, which is
   * part of the stable interface surface, so no Entity-shape drift is
   * exposed (unlike entityHandlers / exportHandlers).
   */
  kgEntityService: EntityService | null;

  /**
   * Relationship facade — used by `merge:get-candidates` and
   * `merge:preview-with-selections` to read each member's outgoing
   * has_email / has_phone / has_meeting_id relations for option building.
   *
   * Kept as `any | null` (matching the legacy `Services` field): the
   * handler invokes `getEntityRelations(entityId, { from_entity_id })`
   * but the canonical `RelationshipServiceFacade.getEntityRelations`
   * signature expects `direction: 'incoming' | 'outgoing' | 'both'`.
   * Tightening to `RelationshipService` would surface that pre-existing
   * call-site drift; resolving it is out of scope for the
   * handler-narrowing pass.
   */
  kgRelationshipService: any;

  /**
   * DuplicatesFacade — workflow-tier facade composing detect/review/merge.
   * Consumed via the `merge` namespace for `merge:execute-with-selections`
   * (calls `mergeWithFieldSelections(params)` on the merge service for
   * N-way contact merges with explicit field choices).
   *
   * Migrated from the per-service `kgEntityMergeService` field as part
   * of PR 3c (deepening series final cleanup).
   */
  duplicatesFacade: DuplicatesFacade | null;

  /**
   * AD-28 outward channel. `merge:execute-with-selections` emits after a
   * successful N-way merge so UnifiedDataFacade drops the cached survivor
   * and live lists drop the soft-deleted duplicates. Absent in test bags.
   */
  graphChangePort?: GraphChangePort | null;
}
