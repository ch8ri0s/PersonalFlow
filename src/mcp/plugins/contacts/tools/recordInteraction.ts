// SPDX-License-Identifier: EUPL-1.2
/**
 * record-interaction tool — Record that the user interacted with a contact
 * (an email, a meeting, a call) so the freshness cockpit's "last contacted"
 * axis stays current when an assistant, reading the user's mail with its own
 * tools, is the one that saw the exchange.
 *
 * Idempotent on `(contact_id, source, source_ref)`: re-recording the same
 * message is a no-op, and the timestamp never moves. The key uses the stored
 * source: a hidden source is stored as `agent` (Story 89.5), so a ref first
 * recorded as `gmail` before 89.5 is a new row when sent again (DW-1123).
 * The schema already reads a hidden source as `agent` (Story 89.4); the
 * mapping below stays as defence for a caller that skips the schema.
 * Privacy: only the contact id, source, type, instant and an opaque ref are
 * stored — never a subject, body or address.
 */

import { RECORD_INTERACTION } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { errorResponse, recordNotFoundResponse } from '../../../utils';
import { applied, writeResultResponse } from '../../../catalog/writeResults';
import { isHiddenSource } from '../../../../shared/hiddenSources';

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
        source: requested_source = 'agent',
      } = args;
      // Story 89.5: an assistant's interaction always counts toward "Last
      // contacted". A hidden source (`gmail`, `calendar`) would be ignored by
      // every recency read, so it is stored as `agent`; the response echoes
      // the stored value.
      const source = isHiddenSource(requested_source)
        ? 'agent'
        : requested_source;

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
