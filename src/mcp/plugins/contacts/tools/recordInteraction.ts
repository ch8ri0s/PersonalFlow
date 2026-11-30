// SPDX-License-Identifier: EUPL-1.2
/**
 * record-interaction tool — Record that the user interacted with a contact
 * (an email, a meeting, a call) so the freshness cockpit's "last contacted"
 * axis stays current when an agent, not the in-app Gmail scan, is the one
 * reading the mailbox.
 *
 * Idempotent on `(contact_id, source, source_ref)`: re-recording the same
 * message is a no-op, and the timestamp never moves. Privacy: only the
 * contact id, source, type, instant and an opaque ref are stored — never a
 * subject, body or address.
 */

import { RECORD_INTERACTION } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { errorResponse, recordNotFoundResponse } from '../../../utils';
import { applied, writeResultResponse } from '../../../catalog/writeResults';

export {
  INTERACTION_TYPES,
  INTERACTION_SOURCES,
} from '../../../catalog/entries';

/** Canonical UTC instant, or null when the input is not a parseable date. */
export function normalizeInstant(value: string): string | null {
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export function createRecordInteractionHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof RECORD_INTERACTION> {
  return async (args, { scope }) => {
    try {
      const {
        contact_id,
        occurred_at,
        source_ref,
        interaction_type = 'email',
        source = 'agent',
      } = args;

      const iso = normalizeInstant(occurred_at);
      if (!iso) {
        return errorResponse(
          `Invalid occurred_at: "${occurred_at}" is not an ISO-8601 date`
        );
      }

      // Story 72.5: read through the agent scope.
      const entity = await services.agentReadService.getEntity(
        scope,
        contact_id
      );
      // Story 72.5: nothing visible answers like the pre-check; a visible
      // record that is not a Contact keeps the tool's own text.
      if (!entity) return recordNotFoundResponse(contact_id);
      if (entity.type !== 'Contact') {
        return errorResponse(`Contact not found: ${contact_id}`);
      }

      const repo = services.repositoryManager.getContactInteractionRepository();
      repo.recordInteraction({
        contact_id,
        source,
        interaction_type,
        occurred_at: iso,
        source_ref,
      });
      const latest = repo.getLatestInteraction(contact_id);

      const props = entity.properties || {};
      return writeResultResponse(
        applied({
          success: true,
          contact: {
            id: contact_id,
            first_name: props.first_name || '',
            last_name: props.last_name || '',
          },
          recorded: { source, interaction_type, occurred_at: iso, source_ref },
          latest_interaction: latest,
        })
      );
    } catch (error: any) {
      return errorResponse(
        `Error: ${error.message || 'Failed to record interaction'}`
      );
    }
  };
}
