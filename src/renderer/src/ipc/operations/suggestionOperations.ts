// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggestion IPC Operations
 *
 * Type definitions for all AI suggestion-related IPC operations.
 * These types ensure compile-time safety for IPC calls.
 *
 * Architecture Correction Step 4.4
 *
 * Usage with IPC Client Factory:
 *   import { createIPCClient } from '../createIPCClient';
 *   import type { SuggestionOperations } from './suggestionOperations';
 *
 *   const suggestionClient = createIPCClient<SuggestionOperations>('suggestion');
 *   const result = await suggestionClient.list({ status: 'pending', limit: 10 });
 */

import type { ServiceResult } from '../createIPCClient';
import type { AGENT_SOURCE_PREFIX } from '../../../../shared/agentSurface/agentProposal';

/**
 * Suggestion operations available through IPC.
 * Each method corresponds to an IPC channel: suggestion:${methodName}
 *
 * These provide management of AI-generated suggestions including
 * listing, approval, dismissal, deferral, and bulk actions.
 */
export interface SuggestionOperations {
  /**
   * List suggestions with optional filtering
   * Channel: suggestion:list
   */
  list: (params?: {
    status?: string;
    source?: string;
    source_context?: string;
    /** Story 77.1: the From agents filter (`agent:`). */
    source_context_prefix?: typeof AGENT_SOURCE_PREFIX;
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Get suggestion counts by status
   * Channel: suggestion:counts
   */
  counts: (params?: Record<string, unknown>) => Promise<ServiceResult<unknown>>;

  /**
   * Approve a suggestion
   * Channel: suggestion:approve
   */
  approve: (params: { id: string }) => Promise<ServiceResult<unknown>>;

  /**
   * Story 77.2 — apply the ticked proposed fields onto the existing contact a
   * proposal is flagged as a possible duplicate of, and approve it. No new
   * contact is created. Refusals come back with a `code`
   * (`NOT_PENDING_CONTACT`, `NOT_FLAGGED_TARGET`, `TARGET_NOT_FOUND`,
   * `NO_FIELDS`, `EMAIL_OWNED_BY_OTHER`) and change nothing.
   * Channel: suggestion:mergeIntoExisting
   */
  mergeIntoExisting: (params: {
    suggestionId: string;
    targetEntityId: string;
    fields: { name?: boolean; email?: boolean; company?: boolean };
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Dismiss a suggestion
   * Channel: suggestion:dismiss
   */
  dismiss: (params: { id: string }) => Promise<ServiceResult<unknown>>;

  /**
   * Defer a suggestion for later review
   * Channel: suggestion:defer
   */
  defer: (params: { id: string }) => Promise<ServiceResult<unknown>>;

  /**
   * Bulk approve multiple suggestions
   * Channel: suggestion:bulkApprove
   */
  bulkApprove: (params: { ids: string[] }) => Promise<ServiceResult<unknown>>;

  /**
   * Bulk dismiss multiple suggestions
   * Channel: suggestion:bulkDismiss
   */
  bulkDismiss: (params: { ids: string[] }) => Promise<ServiceResult<unknown>>;
}
