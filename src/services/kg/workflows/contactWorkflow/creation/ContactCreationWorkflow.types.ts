// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow dependency slice for `ContactCreationWorkflow`. Mirrors the same
 * pattern PR #253 introduced for handler factories — each sub-service
 * declares the exact set of services it touches, so the composition root
 * can pass only what's required and tests can stub minimally.
 *
 * Phase 3.1 narrowed `searchService` and `contactRelationService` from
 * `any` to `Pick`-derived `Like` types defined in
 * `ContactWorkflowFacade.types.ts`.
 */

import type { TransactionManager } from '../../../TransactionManager';
import type { ValidationService } from '../../../ValidationService';
import type { OpikService } from '../../../integrations/OpikService';
import type { DedupeKeyService } from '../../deduplication/DedupeKeyService';
import type { DuplicateDetectionServiceInterface } from '../../../../../types/services';
import type { EntityService } from '../../../EntityServiceFacade';
import type { UnifiedDedupMatcher } from '../../deduplication/scoring/UnifiedDedupMatcher';
import type { GraphChangePort } from '../../../graphChange/GraphChangePort';
import type {
  SearchServiceLike,
  ContactRelationServiceLike,
} from '../ContactWorkflowFacade.types';

export interface ContactCreationWorkflowServices {
  entityService: EntityService;
  searchService: SearchServiceLike;
  transactionManager: TransactionManager;
  validationService: ValidationService;
  contactRelationService: ContactRelationServiceLike;
  opikService?: OpikService;
  dedupeKeyService?: DedupeKeyService;
  duplicateDetectionService?: DuplicateDetectionServiceInterface;
  /**
   * Story 52.4 Phase 3: routes the creation-time auto-merge DECISION
   * through the same Fellegi-Sunter engine the live pipeline and
   * background scan use. Optional — when absent (e.g. existing unit
   * tests that construct this workflow directly), `trySimilarityDedup`
   * falls back to the pre-52.4 raw-similarity-threshold behavior so no
   * caller is forced to wire it.
   */
  unifiedMatcher?: UnifiedDedupMatcher;
  /**
   * DW-303 (AD-28): announces a review group the background duplicate
   * check queued, so the renderer refreshes. Omitted → nothing is announced.
   */
  graphChangePort?: GraphChangePort;
}
