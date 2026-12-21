// SPDX-License-Identifier: EUPL-1.2
/**
 * find-duplicates tool — List candidate duplicate contact pairs.
 * Story 32.4
 *
 * Runs the same blocked, Fellegi-Sunter-scored full scan the app uses, with
 * `persist: false`: this is a read tool, it may run on a read-only connection
 * (AD-2), and it must not add to the app's duplicate review queue. Merging
 * happens in the app, not here.
 */

import { FIND_DUPLICATES } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import type { DuplicateSuggestion } from '../../../../types/duplicate';
import type { AgentReadScope } from '../../../../types/kg/agentReadScopeToken';
import {
  textResponse,
  errorResponse,
  mapEntityToContact,
  recordNotFoundResponse,
} from '../../../utils';

/** Pairs returned per call; `total_pairs` still reports the full count. */
const MAX_PAIRS = 50;

/** Look up each contact once, in scope, and map it to the contact summary. */
async function resolveContacts(
  services: AgentHandlerServices,
  scope: AgentReadScope,
  pairs: DuplicateSuggestion[]
): Promise<Map<string, Record<string, any>>> {
  const ids = [
    ...new Set(pairs.flatMap((p) => [p.contact1_id, p.contact2_id])),
  ];
  const byId = new Map(
    (await services.agentReadService.getEntities(scope, ids)).map((e) => [
      e.id,
      e,
    ])
  );
  const contacts = new Map<string, Record<string, any>>();
  for (const id of ids) {
    const entity = byId.get(id);
    contacts.set(id, entity ? mapEntityToContact(entity) : { id });
  }
  return contacts;
}

export function createFindDuplicatesHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof FIND_DUPLICATES> {
  return async (args, { scope }) => {
    try {
      const { contact_id, threshold } = args;
      const reads = services.agentReadService;

      if (contact_id && !(await reads.getEntity(scope, contact_id))) {
        return recordNotFoundResponse(contact_id);
      }

      // Story 72.5: candidates are scoped in SQL, and a pair matched on a
      // hidden company is dropped (D2) before the count.
      const scan = await reads.runDuplicateScan(scope, {
        similarity_threshold: threshold,
      });
      if (!scan.success || !scan.data) {
        return errorResponse(
          `Error scanning for duplicates: ${scan.error || 'Failed'}`
        );
      }

      const pairs = scan.data
        .filter(
          (p) =>
            !contact_id ||
            p.contact1_id === contact_id ||
            p.contact2_id === contact_id
        )
        .sort((a, b) => b.confidence - a.confidence);
      const shown = pairs.slice(0, MAX_PAIRS);
      const contacts = await resolveContacts(services, scope, shown);

      return textResponse({
        pairs: shown.map((p) => ({
          contacts: [contacts.get(p.contact1_id), contacts.get(p.contact2_id)],
          confidence: p.confidence,
          match_reasons: p.match_reasons.map((r) => r.field ?? r.type),
        })),
        total_pairs: pairs.length,
        truncated: pairs.length > MAX_PAIRS,
      });
    } catch (error: any) {
      return errorResponse(
        `Error: ${error.message || 'Duplicate scan failed'}`
      );
    }
  };
}
