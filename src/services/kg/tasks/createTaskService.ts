// SPDX-License-Identifier: EUPL-1.2
/**
 * Composition helper: builds the TaskService from the KG service facades, or
 * returns null when either facade is not available (handlers then answer
 * SERVICE_UNAVAILABLE, while the pure `kg:task:parseDue` keeps working).
 */
import type { EntityServiceFacade } from '../EntityServiceFacade';
import type { RelationshipServiceFacade } from '../RelationshipServiceFacade';
import { TaskService } from './TaskService';

export function createTaskService(deps: {
  kgEntityService?: EntityServiceFacade | null;
  kgRelationshipService?: RelationshipServiceFacade | null;
}): TaskService | null {
  if (!deps.kgEntityService || !deps.kgRelationshipService) return null;
  return new TaskService({
    entityService: deps.kgEntityService,
    relationshipService: deps.kgRelationshipService,
  });
}
