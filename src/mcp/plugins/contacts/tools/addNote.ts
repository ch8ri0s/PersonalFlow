// SPDX-License-Identifier: EUPL-1.2
/**
 * add-note tool — Add a timestamped note to a contact via ContactWorkflowService.
 * Story 32.2
 */

import { ADD_NOTE } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { textResponse, errorResponse } from '../../../utils';

export function createAddNoteHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof ADD_NOTE> {
  return async (args) => {
    try {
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
        return errorResponse(`Error adding note: ${result.error || 'Failed'}`);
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
  };
}
