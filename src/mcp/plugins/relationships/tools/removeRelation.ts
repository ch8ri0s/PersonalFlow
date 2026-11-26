// SPDX-License-Identifier: EUPL-1.2
/**
 * remove-relation tool — End a relation on the date it ended.
 *
 * On a temporal knowledge graph a relationship that lapsed is *ended*, not
 * removed: `endRelation` keeps the history, so point-in-time queries keep
 * working. Ending is a write (Story 69.3, AD-23).
 *
 * Removing a relation outright (a correction: "this was never true") is not
 * available to hosts. A call without `ended_on` gets a typed INVALID_INPUT
 * that points the user to the app.
 */

import { REMOVE_RELATION } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { agentErrorResult } from '../../../../shared/agentSurface/agentSurfaceTypes';
import { errorResponse } from '../../../utils';
import { applied, writeResultResponse } from '../../../catalog/writeResults';

export const REMOVE_RELATION_NEEDS_END_DATE =
  'ended_on is required: remove-relation ends a relationship on the date it ended. Deleting a relation is done in the PersonalFLOW app.';

export function createRemoveRelationHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof REMOVE_RELATION> {
  // The relation and both its endpoints were checked against the agent scope
  // before this runs (`relation_id_args`, Story 72.5).
  return async (args) => {
    try {
      const { relation_id, ended_on } = args;

      if (!ended_on?.trim()) {
        return agentErrorResult(
          'INVALID_INPUT',
          REMOVE_RELATION_NEEDS_END_DATE
        );
      }

      const result = await services.relationshipService.endRelation(
        relation_id,
        ended_on
      );
      if (!result.success) {
        return errorResponse(
          `Error ending relation: ${result.error || 'Failed'}`
        );
      }
      return writeResultResponse(
        applied({
          removed: true,
          mode: 'ended',
          relation_id,
          ended_on,
          note: 'Relationship marked as ended — history preserved for point-in-time queries.',
        })
      );
    } catch (error: any) {
      return errorResponse(
        `Error: ${error.message || 'Failed to end relation'}`
      );
    }
  };
}
