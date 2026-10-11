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

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { checkGate } from '../../../consent';
import type { ToolGate } from '../../../consent';
import { textResponse, errorResponse } from '../../../utils';

export const INTERACTION_TYPES = ['email', 'meeting', 'call', 'message'] as const;
export const INTERACTION_SOURCES = ['agent', 'gmail', 'calendar'] as const;

const inputSchema = {
  contact_id: z.string().describe('Contact entity ID (from find-contacts)'),
  occurred_at: z
    .string()
    .describe('ISO-8601 instant the interaction happened (message date)'),
  source_ref: z
    .string()
    .min(1)
    .describe(
      'Stable id of the underlying message or event (e.g. the Gmail message id). Recording the same ref twice is a no-op.'
    ),
  interaction_type: z
    .enum(INTERACTION_TYPES)
    .optional()
    .describe('Kind of interaction (default: email)'),
  source: z
    .enum(INTERACTION_SOURCES)
    .optional()
    .describe(
      "Provenance channel (default: agent). Use 'gmail' with the Gmail message id so the in-app Gmail scan and you never double-count the same email."
    ),
};

/** Canonical UTC instant, or null when the input is not a parseable date. */
export function normalizeInstant(value: string): string | null {
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export function registerRecordInteraction(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate
): void {
  server.registerTool(
    'record-interaction',
    {
      title: 'Record Interaction',
      description:
        "Record an email, meeting, call or message with a contact so PersonalFLOW's 'last contacted' stays current. Idempotent per source_ref; stores no message content.",
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const denied = await checkGate(gate, 'write');
        if (denied) return denied;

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
  );
}
