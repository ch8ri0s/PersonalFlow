// SPDX-License-Identifier: EUPL-1.2
/**
 * get-contact tool — Full profile view of a single contact.
 * Story 32.2
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import {
  textResponse,
  errorResponse,
  mapEntityToContact,
} from '../../../utils';

const inputSchema = {
  id: z.string().describe('Contact entity ID'),
};

/** Map a single relation to a simplified relationship object. */
function mapRelation(rel: any, contact_id: string): Record<string, any> {
  const is_outgoing = rel.from_entity_id === contact_id;
  const other_entity = is_outgoing ? rel.to_entity : rel.from_entity;
  const other_id = is_outgoing ? rel.to_entity_id : rel.from_entity_id;

  return {
    type: rel.relation_type,
    direction: is_outgoing ? 'outgoing' : 'incoming',
    contact: {
      id: other_id,
      first_name: other_entity?.properties?.first_name || '',
      last_name: other_entity?.properties?.last_name || '',
    },
    context: rel.properties?.context || null,
  };
}

/** Fetch and map relationships for a contact. */
async function fetchRelationships(
  services: ServiceContainer,
  id: string
): Promise<any[]> {
  try {
    const relResult = await (services.relationshipService as any).getRelations(
      id
    );
    if (!relResult.success || !relResult.data) return [];

    return relResult.data.map((rel: any) => mapRelation(rel, id));
  } catch {
    // Relationships fetch failure is non-fatal
    return [];
  }
}

/** Read a single note entity's content from disk or properties. */
async function readNoteContent(
  services: ServiceContainer,
  noteEntity: any
): Promise<string | null> {
  const filePath = noteEntity.properties?.file_path;
  if (filePath) {
    try {
      const noteFile = await services.noteFileService.readNote(filePath);
      return noteFile?.content || null;
    } catch {
      return null;
    }
  }
  // Legacy: content stored directly in properties
  return noteEntity.properties?.content || null;
}

/** Fetch notes content for a contact via has_note relations. */
async function fetchNotes(
  services: ServiceContainer,
  id: string
): Promise<{ notes: string; noteCount: number }> {
  try {
    const noteRels = await (services.relationshipService as any).queryRelations(
      {
        from_entity_id: id,
        relation_type: 'has_note',
      }
    );

    if (!noteRels.success || !noteRels.data || noteRels.data.length === 0) {
      return { notes: '', noteCount: 0 };
    }

    const noteIds = noteRels.data.map((r: any) => r.to_entity_id);
    const notesResult = await (services.entityService as any).getEntitiesByIds(
      noteIds
    );

    if (!notesResult.success || !notesResult.data) {
      return { notes: '', noteCount: 0 };
    }

    const noteContents = (
      await Promise.all(
        notesResult.data.map((noteEntity: any) =>
          readNoteContent(services, noteEntity)
        )
      )
    ).filter((c): c is string => c != null);

    return {
      notes: noteContents.filter(Boolean).join('\n\n---\n\n'),
      noteCount: notesResult.data.length,
    };
  } catch {
    // Notes fetch failure is non-fatal
    return { notes: '', noteCount: 0 };
  }
}

/** Build the full contact profile response. */
function buildContactProfile(
  entity: any,
  relationships: any[],
  notes: string,
  noteCount: number
): Record<string, any> {
  return {
    contact: mapEntityToContact(entity, {
      phones: true,
      linkedin: true,
      created_at: true,
    }),
    relationships,
    notes,
    stats: {
      total_relationships: relationships.length,
      total_notes: noteCount,
    },
  };
}

export function registerGetContact(
  server: McpServer,
  services: ServiceContainer
): void {
  server.registerTool(
    'get-contact',
    {
      title: 'Get Contact',
      description:
        'Get a full contact profile from PersonalFLOW — all fields, relationships, and markdown notes.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { id } = args;

        const entityResult = await (services.entityService as any).getEntity(
          id
        );
        if (!entityResult.success || !entityResult.data) {
          return errorResponse(`Contact not found: ${id}`);
        }

        const entity = entityResult.data;
        const relationships = await fetchRelationships(services, id);
        const { notes, noteCount } = await fetchNotes(services, id);
        const response = buildContactProfile(
          entity,
          relationships,
          notes,
          noteCount
        );

        return textResponse(response);
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Failed to get contact'}`
        );
      }
    }
  );
}
