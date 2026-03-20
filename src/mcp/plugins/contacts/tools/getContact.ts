// SPDX-License-Identifier: EUPL-1.2
/**
 * get-contact tool — Full profile view of a single contact.
 * Story 30.2
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';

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
async function fetchRelationships(services: ServiceContainer, id: string): Promise<any[]> {
  try {
    const relResult = await (services.relationshipService as any).getRelations(id);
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
    const noteRels = await (services.relationshipService as any).queryRelations({
      from_entity_id: id,
      relation_type: 'has_note',
    });

    if (!noteRels.success || !noteRels.data || noteRels.data.length === 0) {
      return { notes: '', noteCount: 0 };
    }

    const noteIds = noteRels.data.map((r: any) => r.to_entity_id);
    const notesResult = await (services.entityService as any).getEntitiesByIds(noteIds);

    if (!notesResult.success || !notesResult.data) {
      return { notes: '', noteCount: 0 };
    }

    const noteContents: string[] = [];
    for (const noteEntity of notesResult.data) {
      const content = await readNoteContent(services, noteEntity);
      if (content) noteContents.push(content);
    }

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
  const props = entity.properties || {};

  return {
    contact: {
      id: entity.id,
      first_name: props.first_name || '',
      last_name: props.last_name || '',
      company: props.company || null,
      job_title: props.job_title || null,
      tags: props.tags || [],
      emails: props.emails?.map((e: any) => e.address || e) || [],
      phones: props.phones?.map((p: any) => p.number || p) || [],
      linkedin_url: props.linkedin_url || null,
      created_at: entity.created_at || null,
    },
    relationships,
    notes,
    stats: {
      total_relationships: relationships.length,
      total_notes: noteCount,
    },
  };
}

export function registerGetContact(server: McpServer, services: ServiceContainer): void {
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

        const entityResult = await (services.entityService as any).getEntity(id);
        if (!entityResult.success || !entityResult.data) {
          return {
            content: [
              {
                type: 'text' as const,
                text: `Contact not found: ${id}`,
              },
            ],
            isError: true,
          };
        }

        const entity = entityResult.data;
        const relationships = await fetchRelationships(services, id);
        const { notes, noteCount } = await fetchNotes(services, id);
        const response = buildContactProfile(entity, relationships, notes, noteCount);

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(response, null, 2),
            },
          ],
        };
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error: ${error.message || 'Failed to get contact'}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
