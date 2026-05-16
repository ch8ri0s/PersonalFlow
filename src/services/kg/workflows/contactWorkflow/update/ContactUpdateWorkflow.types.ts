// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow dependency slice for `ContactUpdateWorkflow`. See sibling
 * Creation/Note workflows for the same pattern.
 *
 * Phase 3.1 narrowed `contactRelationService` from `any` to the
 * `Pick`-derived `ContactRelationServiceLike` defined in
 * `ContactWorkflowFacade.types.ts`.
 */

import type { TransactionManager } from '../../../TransactionManager';
import type { OpikService } from '../../../integrations/OpikService';
import type { DedupeKeyService } from '../../deduplication/DedupeKeyService';
import type { EntityService } from '../../../EntityServiceFacade';
import type { ContactRelationServiceLike } from '../ContactWorkflowFacade.types';

export interface ContactUpdateWorkflowServices {
  entityService: EntityService;
  transactionManager: TransactionManager;
  contactRelationService: ContactRelationServiceLike;
  opikService?: OpikService;
  dedupeKeyService?: DedupeKeyService;
}
