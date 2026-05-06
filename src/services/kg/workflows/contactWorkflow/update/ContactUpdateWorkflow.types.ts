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

// `contactRelationService` stays as `any` until Phase 3.1 narrows it to
// the facade type — alias indirection removed per Sonar S6564.

export interface ContactUpdateWorkflowServices {
  entityService: EntityService;
  transactionManager: TransactionManager;
  contactRelationService: any;
  opikService?: OpikService;
  dedupeKeyService?: DedupeKeyService;
}
