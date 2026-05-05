// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow dependency slice for `ContactCreationWorkflow`. Mirrors the same
 * pattern PR #253 introduced for handler factories — each sub-service
 * declares the exact set of services it touches, so the composition root
 * can pass only what's required and tests can stub minimally.
 *
 * `SearchServiceDep`/`ContactRelationServiceDep` remain `any` here because
 * they are pre-existing Phase 3.1 deferrals carried across from the
 * monolithic ContactWorkflowService.
 */

import type { TransactionManager } from '../../../TransactionManager';
import type { ValidationService } from '../../../ValidationService';
import type { OpikService } from '../../../integrations/OpikService';
import type { DedupeKeyService } from '../../deduplication/DedupeKeyService';
import type { DuplicateDetectionServiceInterface } from '../../../../../types/services';
import type { EntityService } from '../../../EntityServiceFacade';

// Remaining DI types still use 'any' — narrowed in subsequent phases
type SearchServiceDep = any;
type ContactRelationServiceDep = any;

export interface ContactCreationWorkflowServices {
  entityService: EntityService;
  searchService: SearchServiceDep;
  transactionManager: TransactionManager;
  validationService: ValidationService;
  contactRelationService: ContactRelationServiceDep;
  opikService?: OpikService;
  dedupeKeyService?: DedupeKeyService;
  duplicateDetectionService?: DuplicateDetectionServiceInterface;
}
