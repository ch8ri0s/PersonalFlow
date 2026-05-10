// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow dependency slice for `ContactNoteWorkflow`. See sibling
 * Creation/Update workflows for the same pattern.
 *
 * Phase 3.1 narrowed `relationshipService` and `searchService` from `any`
 * to `Pick`-derived `Like` types defined in
 * `ContactWorkflowFacade.types.ts`.
 */

import type { TransactionManager } from '../../../TransactionManager';
import type { NoteFileService } from '../../../NoteFileService';
import type { EntityService } from '../../../EntityServiceFacade';
import type {
  RelationshipServiceLike,
  SearchServiceLike,
} from '../ContactWorkflowFacade.types';

export interface ContactNoteWorkflowServices {
  entityService: EntityService;
  transactionManager: TransactionManager;
  relationshipService: RelationshipServiceLike;
  searchService: SearchServiceLike;
  noteFileService?: NoteFileService;
}
