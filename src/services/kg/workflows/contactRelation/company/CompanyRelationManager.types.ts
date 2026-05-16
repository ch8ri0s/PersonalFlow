// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow dependency slice for `CompanyRelationManager`.
 *
 * `entityService`, `relationshipService`, `searchService` stay as `any`
 * here — pre-existing Phase 3.1 deferrals carried across from the
 * monolithic ContactRelationService. Per Sonar S6564, no `type X = any`
 * alias indirection is introduced.
 */

import type { TransactionManager } from '../../../TransactionManager';

export interface CompanyRelationManagerServices {
  entityService: any;
  relationshipService: any;
  searchService: any;
  transactionManager?: TransactionManager;
}
