// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared types for BulkImport helpers
 * Extracted to avoid circular dependencies
 */

import type { EntityType } from '../../EntityService.types';

export interface BulkImportItem {
  entity_type: EntityType;
  data: Record<string, any>;
  external_id?: string;
  source?: string;
}

export interface BulkImportOptions {
  data?: BulkImportItem[]; // Legacy parameter name
  items?: BulkImportItem[]; // Preferred parameter name
  batch_size?: number;
  auto_deduplicate?: boolean;
  /**
   * CSV duplicate mode. `auto_deduplicate` alone cannot tell skip from
   * update: both used to call `updateEntity` and clobber live CRM fields
   * when the user picked "Skip Duplicates (Recommended)".
   */
  duplicate_handling?: 'skip' | 'update' | 'create_anyway';
  /**
   * Legacy SearchService similarity floor, read ONLY when the canonical
   * contact matcher is not wired (default 0.7) and for nothing else.
   * DW-1294: with the matcher wired (production), contacts are duplicates
   * when the UnifiedDedupMatcher band is `auto`; no caller passes this.
   */
  duplicate_threshold?: number;
  create_relations?: boolean;
  fail_on_error?: boolean;
  user_id?: string;
  source?: string;
  /**
   * Optional AbortSignal — when the signal fires, the import stops
   * gracefully BETWEEN batches. Work already committed in prior
   * batches stays, the batch currently in-flight completes its
   * transaction (batches are atomic at the DB layer), but no
   * further batches start. The result gains a warning marking
   * partial completion.
   *
   * Story 10.1 post-review W3 fix.
   */
  abort_signal?: AbortSignal;
}
