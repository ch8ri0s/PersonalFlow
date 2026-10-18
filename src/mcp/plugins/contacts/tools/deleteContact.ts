// SPDX-License-Identifier: EUPL-1.2
/**
 * delete-contact tool — Soft-delete a contact with cascade preview.
 *
 * Called with `confirm: false` (default) it returns the cascade impact
 * WITHOUT deleting, giving agents a natural two-step confirmation flow.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { checkGate } from '../../../consent';
import type { ToolGate } from '../../../consent';
import { textResponse, errorResponse } from '../../../utils';

const inputSchema = {
  contact_id: z.string().describe('Contact entity ID to delete'),
  confirm: z
    .boolean()
    .optional()
    .describe(
      'Must be true to actually delete. Call with false (or omit) first to preview the impact, and confirm with the user before deleting.'
    ),
};

/** Resolve a display name from entity properties, falling back to the ID. */
function displayName(entity: any): string {
  const p = entity.properties || {};
  const name = `${p.first_name || ''} ${p.last_name || ''}`.trim();
  return name || entity.name || entity.id;
}

/** Fetch the contact and its cascade impact; null when the contact is missing. */
async function loadContactAndCascade(
  services: ServiceContainer,
  contact_id: string
): Promise<{
  contact: { id: string; name: string };
  cascade: {
    relations_ended: number | null;
    observations_retained: number | null;
  };
} | null> {
  const entityResult = await (services.entityService as any).getEntity(
    contact_id
  );
  // Same gate as record-interaction: this tool must not soft-delete a
  // Company, Note, Consent, or other entity an agent copied from
  // query-entities / search-graph.
  if (!entityResult.success || entityResult.data?.type !== 'Contact') {
    return null;
  }

  const impactResult = await (services.entityService as any).getCascadeImpact(
    contact_id
  );
  const impact = impactResult?.success ? impactResult.data : null;

  return {
    contact: { id: contact_id, name: displayName(entityResult.data) },
    cascade: {
      relations_ended: impact?.relationCount ?? null,
      observations_retained: impact?.observationCount ?? null,
    },
  };
}

export function registerDeleteContact(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate
): void {
  server.registerTool(
    'delete-contact',
    {
      title: 'Delete Contact',
      description:
        'Soft-delete a PersonalFLOW contact (restorable from the app). Without confirm:true it only previews the cascade impact (relations ended, observations retained).',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const denied = await checkGate(gate, 'delete');
        if (denied) return denied;

        const { contact_id, confirm = false } = args;

        const loaded = await loadContactAndCascade(services, contact_id);
        if (!loaded) {
          return errorResponse(`Contact not found: ${contact_id}`);
        }
        const { contact, cascade } = loaded;

        if (!confirm) {
          return textResponse({
            deleted: false,
            requires_confirmation: true,
            contact,
            cascade,
            note: 'No changes made. Confirm with the user, then call delete-contact again with confirm: true.',
          });
        }

        const deleteResult = await (services.entityService as any).deleteEntity(
          contact_id
        );
        if (!deleteResult.success) {
          return errorResponse(
            `Error deleting contact: ${deleteResult.error || 'Delete failed'}`
          );
        }

        return textResponse({
          deleted: true,
          contact,
          cascade,
          note: 'Soft delete — the contact can be restored from PersonalFLOW.',
        });
      } catch (error: any) {
        return errorResponse(`Error: ${error.message || 'Delete failed'}`);
      }
    }
  );
}
