// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow dependency slice for `ContactUpdateWorkflow`. See sibling
 * Creation/Note workflows for the same pattern.
 *
 * `ContactRelationServiceDep` remains `any` here because it is a
 * pre-existing Phase 3.1 deferral carried across from the monolithic
 * ContactWorkflowService.
 */

import type { TransactionManager } from '../../../TransactionManager';
import type { OpikService } from '../../../integrations/OpikService';
import type { DedupeKeyService } from '../../deduplication/DedupeKeyService';
import type { EntityService } from '../../../EntityServiceFacade';

// Remaining DI types still use 'any' — narrowed in subsequent phases
type ContactRelationServiceDep = any;

export interface ContactUpdateWorkflowServices {
  entityService: EntityService;
  transactionManager: TransactionManager;
  contactRelationService: ContactRelationServiceDep;
  opikService?: OpikService;
  dedupeKeyService?: DedupeKeyService;
}
