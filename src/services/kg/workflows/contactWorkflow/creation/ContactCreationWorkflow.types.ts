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
}
