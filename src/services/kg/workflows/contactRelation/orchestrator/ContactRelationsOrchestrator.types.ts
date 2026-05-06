// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow dependency slice for `ContactRelationsOrchestrator`.
 *
 * `entityService`, `relationshipService`, `searchService` stay as `any`
 * here — pre-existing Phase 3.1 deferrals carried across from the
 * monolithic ContactRelationService. Per Sonar S6564, no `type X = any`
 * alias indirection is introduced.
 *
 * Only `companyRelationManager` is delegated today (the company branch of
 * `createContactRelations` calls `findOrCreateCompany`/`createWorksAtRelation`
 * via the manager). The email/phone/video/tag branches still inline the
 * `entityService.createEntity` + `relationshipService.createRelation` calls
 * verbatim from the pre-split monolith — Phase 2.5b will route them
 * through the sibling sub-services and reintroduce those deps.
 */

import type { CompanyRelationManager } from '../company/CompanyRelationManager';

export interface ContactRelationsOrchestratorServices {
  entityService: any;
  relationshipService: any;
  searchService: any;
  companyRelationManager: CompanyRelationManager;
}
