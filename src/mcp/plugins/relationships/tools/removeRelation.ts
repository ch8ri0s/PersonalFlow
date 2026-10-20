// SPDX-License-Identifier: EUPL-1.2
/**
 * remove-relation tool — End a relation on the date it ended.
 *
 * AD-23's `end-relation`, under its shipped name (D2 of the 2026-10-05
 * reconciliation). End-only since Story 69.3: on a temporal knowledge graph,
 * ending a relationship is a write that keeps its history, while deleting one
 * asserts it was never true — an irreversible correction that stays in the
 * app's Review Console. A call without `ended_on` is refused with a typed
 * `INVALID_INPUT`; there is no delete branch.
 */

import type { AgentSurfaceServices } from '../../../types';
import type { ToolResult } from '../../../toolTypes';
import type { removeRelationEntry } from '../../../catalog/entries/relationships';
import type { EntryArgs } from '../../../catalog/types';
import { agentError } from '../../../../shared/agentSurface';
import { textResponse, errorResponse } from '../../../utils';

type RemoveRelationArgs = EntryArgs<typeof removeRelationEntry>;

export const END_DATE_REQUIRED_MESSAGE =
  'remove-relation ends a relationship and needs ended_on (YYYY-MM-DD). Nothing was changed: deleting a relation is done in the app.';

export async function removeRelationHandler(
  services: AgentSurfaceServices,
  args: RemoveRelationArgs
): Promise<ToolResult> {
  const { relation_id, ended_on } = args;
  if (!ended_on?.trim()) {
    return agentError('INVALID_INPUT', END_DATE_REQUIRED_MESSAGE);
  }

  try {
    const result = await (services.relationshipService as any).endRelation(
      relation_id,
      ended_on
    );
    if (!result.success) {
      return errorResponse(
        `Error ending relation: ${result.error || 'Failed'}`
      );
    }
    return textResponse({
      removed: true,
      mode: 'ended',
      relation_id,
      ended_on,
      note: 'Relationship marked as ended — history preserved for point-in-time queries.',
    });
  } catch (error: any) {
    return errorResponse(
      `Error: ${error.message || 'Failed to remove relation'}`
    );
  }
}
