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

import type { AgentSurfaceServices } from '../../../types';
import type { ToolResult } from '../../../toolTypes';
import type { recordInteractionEntry } from '../../../catalog/entries/contacts';
import type { EntryArgs } from '../../../catalog/types';
import { textResponse, errorResponse } from '../../../utils';

/** Canonical UTC instant, or null when the input is not a parseable date. */
export function normalizeInstant(value: string): string | null {
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

type RecordInteractionArgs = EntryArgs<typeof recordInteractionEntry>;

export async function recordInteractionHandler(
  services: AgentSurfaceServices,
  args: RecordInteractionArgs
): Promise<ToolResult> {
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

    const entityResult = await (services.entityService as any).getEntity(
      contact_id
    );
    const entity = entityResult?.success ? entityResult.data : null;
    if (entity?.type !== 'Contact') {
      return errorResponse(`Contact not found: ${contact_id}`);
    }

    // Transitional direct repository write (D1); moves onto a service in 70.2.
    const repo = services.legacyDataAccess.contactInteractionRepository;
    repo.recordInteraction({
      contact_id,
      source,
      interaction_type,
      occurred_at: iso,
      source_ref,
    });
    const latest = repo.getLatestInteraction(contact_id);

    const props = entity.properties || {};
    return textResponse({
      success: true,
      contact: {
        id: contact_id,
        first_name: props.first_name || '',
        last_name: props.last_name || '',
      },
      recorded: { source, interaction_type, occurred_at: iso, source_ref },
      latest_interaction: latest,
    });
  } catch (error: any) {
    return errorResponse(
      `Error: ${error.message || 'Failed to record interaction'}`
    );
  }
}
