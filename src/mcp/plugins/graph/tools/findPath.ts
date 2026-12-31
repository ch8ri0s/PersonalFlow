// SPDX-License-Identifier: EUPL-1.2
/**
 * find-path tool (Story 95.6) — how the user can get introduced to a person
 * or to someone at an organisation: the app's intro paths
 * (`IntroPathService`, as `kg:search:findAllPaths`), read through the
 * caller's agent scope. Paths start from the people the user marked
 * "I know them" (or from `from_id`) and come back in the app's order; the
 * tool only renames keys and never re-sorts or filters.
 */

import { FIND_PATH } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import type {
  IntroPath,
  IntroPathsResult,
} from '../../../../services/kg/SearchService.types';
import { textResponse, errorResponse } from '../../../utils';
import { HANDLER_FAILED_MESSAGE } from '../../../../shared/agentSurface/agentSurfaceTypes';

/** One path as the tool returns it: ids only. */
function toToolPath(path: IntroPath) {
  return {
    entities: path.path,
    hops: path.relations.map((r) => ({
      type: r.relation_type,
      from: r.from_entity_id,
      to: r.to_entity_id,
    })),
    introductions: path.introductions,
  };
}

/** The tool payload for one finder result. */
export function toFindPathPayload(result: IntroPathsResult) {
  return {
    paths: result.paths.map(toToolPath),
    ask_first: result.ask_first_id,
    found: result.found,
    already_known: result.already_known,
    no_origins: result.no_origins,
    target_kind: result.target_kind,
    known_employee_ids: result.known_employee_ids,
    no_employees: result.no_employees,
  };
}

export function createFindPathHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof FIND_PATH> {
  return async (args, { scope }) => {
    try {
      const { from_id, to_id, max_depth } = args;
      // The finder clamps max_depth to 1–4 and defaults it to 4.
      const result = await services.agentReadService.findPath(scope, {
        to_entity_id: to_id,
        ...(from_id === undefined ? {} : { from_entity_id: from_id }),
        ...(max_depth === undefined ? {} : { max_depth }),
      });

      if (!result.success || !result.data) {
        return errorResponse('Error: Path search failed');
      }
      return textResponse(toFindPathPayload(result.data));
    } catch (error: unknown) {
      // Logged by error name only: a message may carry contact data.
      const name =
        error instanceof Error ? error.name : `service error (${typeof error})`;
      // eslint-disable-next-line no-console -- stderr: stdout is the MCP transport
      console.error(`[agent] find-path failed: ${name}`);
      return errorResponse(HANDLER_FAILED_MESSAGE);
    }
  };
}
