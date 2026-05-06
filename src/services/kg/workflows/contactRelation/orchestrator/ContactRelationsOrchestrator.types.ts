// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow dependency slice for `ContactRelationsOrchestrator`.
 *
 * `entityService`, `relationshipService`, `searchService` stay as `any`
 * here — pre-existing Phase 3.1 deferrals carried across from the
 * monolithic ContactRelationService. Per Sonar S6564, no `type X = any`
 * alias indirection is introduced.
 *
 * The orchestrator also receives the three sibling sub-services so it
 * can delegate company resolution, contact-info entity creation, and
 * generic CRUD calls instead of duplicating the bodies inline.
 */

import type { TransactionManager } from '../../../TransactionManager';
import type { CompanyRelationManager } from '../company/CompanyRelationManager';
import type { ContactInfoEntityFactory } from '../factories/ContactInfoEntityFactory';
import type { GenericRelationCrud } from '../crud/GenericRelationCrud';

export interface ContactRelationsOrchestratorServices {
  entityService: any;
  relationshipService: any;
  searchService: any;
  transactionManager?: TransactionManager;
  companyRelationManager: CompanyRelationManager;
  entityFactory: ContactInfoEntityFactory;
  genericCrud: GenericRelationCrud;
}
