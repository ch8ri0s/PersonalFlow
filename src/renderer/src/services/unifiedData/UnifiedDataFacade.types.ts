// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for UnifiedDataService.
 *
 * Phase 2.3a split — relocated from
 * `src/renderer/src/services/UnifiedDataService.ts`. Three of the four
 * types (`EntityType`, `UnifiedQuery`, `QueryResult`) are also part of
 * the canonical IPC contract in `src/types/ipc.ts`; we re-export them
 * here rather than duplicating the definitions, so the renderer stays
 * in lockstep with `IpcCommands['kg:query']` and SonarCloud's CPD has
 * nothing to flag. `QueryOperation` is the canonical IPC union (which
 * also includes `'list'` — wider than the pre-split renderer copy, so
 * adoption is non-breaking). `Change` stays local since it's a
 * renderer-side notification shape, not part of the IPC contract.
 */

export type {
  EntityType,
  QueryOperation,
  UnifiedQuery,
  QueryResult,
} from '../../../../types/ipc';

import type { EntityType } from '../../../../types/ipc';

/**
 * Entity types a renderer can subscribe to. Wider than `EntityType`: tag
 * creates broadcast `kg:change` with `tag` (Story 86.5), task writes with
 * `task` (M9) and suggestion writes with `suggestion` (Story 80.3), none of
 * which any `UnifiedQuery` ever targets.
 */
export type SubscribableEntityType = EntityType | 'tag' | 'task' | 'suggestion';

export interface Change {
  entityType: EntityType;
  operation: 'created' | 'updated' | 'deleted';
  entityId: string;
  /** Merged ids of a coalesced broadcast (Story 80.1); `entityId` is the first. */
  entityIds?: string[];
  data?: any;
}
