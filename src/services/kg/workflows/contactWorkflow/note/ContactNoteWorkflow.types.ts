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

// Remaining DI types still use 'any' — narrowed in subsequent phases
type RelationshipServiceDep = any;
type SearchServiceDep = any;

export interface ContactNoteWorkflowServices {
  entityService: EntityService;
  transactionManager: TransactionManager;
  relationshipService: RelationshipServiceDep;
  searchService: SearchServiceDep;
  noteFileService?: NoteFileService;
}
