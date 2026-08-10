// SPDX-License-Identifier: EUPL-1.2
/**
 * Note Transformers
 *
 * Maps Note KG entities returned by the `contact:getNotes` IPC handler
 * (already camelCased by the IPC client) to the flat renderer `Note` shape.
 *
 * A Note entity stores the note fields the UI needs inside `properties`
 * (title, content, format — content is hydrated from the on-disk .md file
 * by the handler), while the timestamps live on the entity row
 * (createdAt/updatedAt). Rendering the raw entity therefore shows
 * "Untitled" + "Invalid Date" — always go through this mapper.
 */
import type { Note } from '../types/domain/note';

/**
 * `ContactNoteWorkflow.addNote` creates the note entity and then patches
 * `file_path` into its properties inside the same transaction, which bumps
 * `updated_at` a few milliseconds after `created_at`. An "update" inside
 * this window is creation noise, not a user edit — normalize it so fresh
 * notes don't render an "(Edited)" marker.
 */
const CREATION_WRITE_WINDOW_MS = 2000;

/**
 * Loose shape of a Note entity as delivered by `contact:getNotes` through
 * the camelCase-transforming IPC client. `data` is a legacy container some
 * responses used before `properties` became canonical — when both are
 * present, `data` wins (mirrors the historical lookup order).
 */
export interface NoteEntityLike {
  id: string;
  data?: Record<string, unknown> | null;
  properties?: Record<string, unknown> | null;
  createdAt?: string;
  updatedAt?: string;
}

/** Renderer note shape: the domain `Note` plus the editor format flag. */
export type MappedNote = Note & { format: 'plain' | 'markdown' };

function pickField(entity: NoteEntityLike, field: string): unknown {
  return entity.data?.[field] ?? entity.properties?.[field];
}

function normalizeUpdatedAt(
  createdAt: string,
  updatedAt: string | undefined
): string {
  if (!updatedAt) return createdAt;
  const createdMs = new Date(createdAt).getTime();
  const updatedMs = new Date(updatedAt).getTime();
  if (
    Number.isFinite(createdMs) &&
    Number.isFinite(updatedMs) &&
    Math.abs(updatedMs - createdMs) < CREATION_WRITE_WINDOW_MS
  ) {
    return createdAt;
  }
  return updatedAt;
}

/**
 * Project a Note KG entity (camelCase) into the flat renderer `Note`.
 * Round-trips title, content, format, and both timestamps.
 */
export function mapNoteEntityToNote(entity: NoteEntityLike): MappedNote {
  const createdAt = entity.createdAt || new Date().toISOString();
  const format = pickField(entity, 'format');

  return {
    id: entity.id,
    title: (pickField(entity, 'title') as string | undefined) || undefined,
    content: (pickField(entity, 'content') as string | undefined) || '',
    format: format === 'markdown' ? 'markdown' : 'plain',
    entityId: (pickField(entity, 'entityId') as string | undefined) || '',
    entityType: (pickField(entity, 'entityType') as string | undefined) || '',
    createdAt,
    updatedAt: normalizeUpdatedAt(createdAt, entity.updatedAt),
  };
}
