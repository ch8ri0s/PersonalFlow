// SPDX-License-Identifier: EUPL-1.2
/**
 * get-contact tool — Full profile view of a single contact.
 * Story 32.2
 *
 * Emails, phones, and social ties live on relations (`has_email`,
 * `has_phone`, `knows`, …), not on `entity.properties`. The previous
 * implementation called `relationshipService.getRelations`, which does
 * not exist; the throw was swallowed, so every profile came back with
 * empty relationships and empty emails.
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

/**
 * Relations that attach an attribute to a contact rather than connect it
 * to someone. Same set get-network uses — listing them as "relationships"
 * would show the contact's own email address as a connection.
 */
const ATTRIBUTE_RELATIONS = new Set([
  'tagged_with',
  'categorized_as',
  'configured_for',
  'prefers',
]);

function isAttributeRelation(rel: { relation_type?: string }): boolean {
  const type = String(rel.relation_type ?? '');
  return type.startsWith('has_') || ATTRIBUTE_RELATIONS.has(type);
}

/** Resolve an entity; name lookup failure is non-fatal. */
async function loadEntity(
  services: ServiceContainer,
  entity_id: string
): Promise<any> {
  try {
    const res = await services.entityService.getEntity(entity_id);
    return res.success && res.data ? res.data : null;
  } catch {
    return null;
  }
}

/** Map a single network relation to a simplified relationship object. */
async function mapRelation(
  services: ServiceContainer,
  rel: any,
  contact_id: string
): Promise<Record<string, any>> {
  const is_outgoing = rel.from_entity_id === contact_id;
  const other_id = is_outgoing ? rel.to_entity_id : rel.from_entity_id;
  const nested = is_outgoing ? rel.to_entity : rel.from_entity;
  const other_entity = nested || (await loadEntity(services, other_id));
  const props = other_entity?.properties || {};

  return {
    type: rel.relation_type,
    direction: is_outgoing ? 'outgoing' : 'incoming',
    contact: {
      id: other_id,
      first_name: props.first_name || '',
      last_name: props.last_name || '',
      name: other_entity?.name || props.name || null,
    },
    context: rel.properties?.context || null,
  };
}

/** Fetch every current relation for a contact. Empty on failure. */
async function fetchRelations(
  services: ServiceContainer,
  id: string
): Promise<any[]> {
  try {
    const relResult = await services.relationshipService.getEntityRelations(id);
    if (!relResult.success || !relResult.data) return [];
    return relResult.data;
  } catch {
    return [];
  }
}

function methodValue(entity: any, relation_type: string): string | null {
  const props = entity?.properties || {};
  if (relation_type === 'has_email') {
    const value = props.address || entity?.name;
    return typeof value === 'string' && value ? value : null;
  }
  if (relation_type === 'has_phone') {
    const value = props.number || entity?.name;
    return typeof value === 'string' && value ? value : null;
  }
  return null;
}

/**
 * Read emails/phones from `has_email` / `has_phone` targets. Falls back to
 * `properties.emails` / `properties.phones` only when no method relations
 * exist (legacy rows and unit-test fixtures).
 */
async function hydrateContactMethods(
  services: ServiceContainer,
  contact_id: string,
  relations: any[],
  entity: any
): Promise<{ emails: string[]; phones: string[] }> {
  const fromProps = mapEntityToContact(entity, { phones: true });
  const methodRels = relations.filter(
    (rel) =>
      (rel.relation_type === 'has_email' ||
        rel.relation_type === 'has_phone') &&
      rel.from_entity_id === contact_id
  );
  if (methodRels.length === 0) {
    return {
      emails: fromProps.emails || [],
      phones: fromProps.phones || [],
    };
  }

  const ids = [...new Set(methodRels.map((rel) => rel.to_entity_id))];
  const loaded = await services.entityService.getEntitiesByIds(ids);
  const byId = new Map(
    (loaded.success && loaded.data ? loaded.data : []).map((item) => [
      item.id,
      item,
    ])
  );

  const emails: string[] = [];
  const phones: string[] = [];
  for (const rel of methodRels) {
    const value = methodValue(byId.get(rel.to_entity_id), rel.relation_type);
    if (!value) continue;
    if (rel.relation_type === 'has_email') emails.push(value);
    else phones.push(value);
  }
  return { emails, phones };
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
  return noteEntity.properties?.content || null;
}

/** Fetch notes content for a contact via has_note relations. */
async function fetchNotes(
  services: ServiceContainer,
  id: string
): Promise<{ notes: string; noteCount: number }> {
  try {
    const noteRels = await services.relationshipService.queryRelations({
      from_entity_id: id,
      relation_type: 'has_note',
    });

    if (!noteRels.success || !noteRels.data || noteRels.data.length === 0) {
      return { notes: '', noteCount: 0 };
    }

    const noteIds = noteRels.data.map((r: any) => r.to_entity_id);
    const notesResult = await services.entityService.getEntitiesByIds(noteIds);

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
    return { notes: '', noteCount: 0 };
  }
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

        const entityResult = await services.entityService.getEntity(id);
        if (!entityResult.success || !entityResult.data) {
          return errorResponse(`Contact not found: ${id}`);
        }

        const entity = entityResult.data;
        const relations = await fetchRelations(services, id);
        const networkRels = relations.filter(
          (rel) => !isAttributeRelation(rel)
        );
        const [relationships, methods, notesResult] = await Promise.all([
          Promise.all(networkRels.map((rel) => mapRelation(services, rel, id))),
          hydrateContactMethods(services, id, relations, entity),
          fetchNotes(services, id),
        ]);
        const { notes, noteCount } = notesResult;

        const contact = mapEntityToContact(entity, {
          phones: true,
          linkedin: true,
          created_at: true,
        });
        contact.emails = methods.emails;
        contact.phones = methods.phones;

        return textResponse({
          contact,
          relationships,
          notes,
          stats: {
            total_relationships: relationships.length,
            total_notes: noteCount,
          },
        });
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Failed to get contact'}`
        );
      }
    }
  );
}
