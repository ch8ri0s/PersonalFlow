// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow dependency slice for `ContactNoteWorkflow`. See sibling
 * Creation/Update workflows for the same pattern.
 *
 * `RelationshipServiceDep`/`SearchServiceDep` remain `any` here because
 * they are pre-existing Phase 3.1 deferrals carried across from the
 * monolithic ContactWorkflowService.
 */

import type { TransactionManager } from '../../../TransactionManager';
import type { NoteFileService } from '../../../NoteFileService';
import type { EntityService } from '../../../EntityServiceFacade';

// `relationshipService` and `searchService` stay as `any` until Phase 3.1
// narrows them to facade types — alias indirection removed per Sonar S6564.

export interface ContactNoteWorkflowServices {
  entityService: EntityService;
  transactionManager: TransactionManager;
  relationshipService: any;
  searchService: any;
  noteFileService?: NoteFileService;
}
