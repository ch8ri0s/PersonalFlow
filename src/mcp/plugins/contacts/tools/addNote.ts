// SPDX-License-Identifier: EUPL-1.2
/**
 * add-note tool — Add a timestamped note to a contact via ContactWorkflowService.
 * Story 32.2
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { checkGate } from '../../../consent';
import type { ToolGate } from '../../../consent';
import { textResponse, errorResponse } from '../../../utils';

const inputSchema = {
  contact_id: z.string().describe('Contact entity ID'),
  content: z.string().describe('Markdown note content to add'),
  heading: z
    .string()
    .optional()
    .describe('Note title/heading (defaults to ISO date)'),
};

export function registerAddNote(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate
): void {
  server.registerTool(
    'add-note',
    {
      title: 'Add Note',
      description:
        'Add a markdown note to a PersonalFLOW contact. Creates a Note entity with a .md file on disk.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const denied = await checkGate(gate, 'write');
        if (denied) return denied;

        const { contact_id, content, heading } = args;

        // Verify contact exists and get name
        const entityResult = await (services.entityService as any).getEntity(
          contact_id
        );
        if (!entityResult.success || !entityResult.data) {
          return errorResponse(`Contact not found: ${contact_id}`);
        }

        const entity = entityResult.data;
        const props = entity.properties || {};
        const noteTitle = heading || new Date().toISOString().split('T')[0];

        // Use ContactWorkflowService.addNote which handles:
        // 1. Creating Note entity
        // 2. Creating has_note relation
        // 3. Writing .md file via NoteFileService
        const result = await (services.contactWorkflowService as any).addNote({
          contactId: contact_id,
          content,
          title: noteTitle,
          format: 'markdown',
        });

        if (!result.success) {
          return errorResponse(
            `Error adding note: ${result.error || 'Failed'}`
          );
        }

        return textResponse({
          success: true,
          contact: {
            id: contact_id,
            first_name: props.first_name || '',
            last_name: props.last_name || '',
          },
        });
      } catch (error: any) {
        return errorResponse(`Error: ${error.message || 'Failed to add note'}`);
      }
    }
  );
}
