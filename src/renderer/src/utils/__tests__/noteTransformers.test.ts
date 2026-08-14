// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for noteTransformers — mapNoteEntityToNote.
 *
 * Pins the projection of a Note KG entity (as returned by contact:getNotes
 * through the camelCase IPC client) into the flat renderer Note shape:
 * title + content + dates must round-trip, and the creation-time
 * file_path patch must not surface as an "(Edited)" timestamp delta.
 */
import { describe, it, expect } from 'vitest';
import { mapNoteEntityToNote, type NoteEntityLike } from '../noteTransformers';

describe('mapNoteEntityToNote', () => {
  it('round-trips title, content, format, and dates from properties', () => {
    const entity: NoteEntityLike = {
      id: 'note-1',
      properties: {
        title: 'Q1 meeting recap',
        content: 'Discussed roadmap and budget.',
        format: 'markdown',
        entityId: 'company-1',
        entityType: 'Company',
      },
      createdAt: '2026-08-07T10:00:00.000Z',
      updatedAt: '2026-08-08T15:30:00.000Z',
    };

    expect(mapNoteEntityToNote(entity)).toEqual({
      id: 'note-1',
      title: 'Q1 meeting recap',
      content: 'Discussed roadmap and budget.',
      format: 'markdown',
      entityId: 'company-1',
      entityType: 'Company',
      createdAt: '2026-08-07T10:00:00.000Z',
      updatedAt: '2026-08-08T15:30:00.000Z',
    });
  });

  it('prefers the legacy data container over properties', () => {
    const entity: NoteEntityLike = {
      id: 'note-2',
      data: { title: 'From data', content: 'Data content' },
      properties: { title: 'From properties', content: 'Properties content' },
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const note = mapNoteEntityToNote(entity);
    expect(note.title).toBe('From data');
    expect(note.content).toBe('Data content');
  });

  it('maps a missing title to undefined and defaults format to plain', () => {
    const entity: NoteEntityLike = {
      id: 'note-3',
      properties: { content: 'No title here' },
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const note = mapNoteEntityToNote(entity);
    expect(note.title).toBeUndefined();
    expect(note.format).toBe('plain');
    expect(note.content).toBe('No title here');
  });

  it('falls back to a valid ISO date when createdAt is missing', () => {
    const note = mapNoteEntityToNote({ id: 'note-4', properties: {} });

    expect(Number.isNaN(new Date(note.createdAt).getTime())).toBe(false);
    // No "(Edited)" marker material: updatedAt mirrors createdAt.
    expect(note.updatedAt).toBe(note.createdAt);
  });

  it('mirrors createdAt into updatedAt when updatedAt is missing', () => {
    const note = mapNoteEntityToNote({
      id: 'note-5',
      properties: { title: 'T', content: 'C' },
      createdAt: '2026-08-07T10:00:00.000Z',
    });

    expect(note.updatedAt).toBe('2026-08-07T10:00:00.000Z');
  });

  it('normalizes the creation-time file_path patch (updatedAt a few ms after createdAt) back to createdAt', () => {
    // addNote creates the entity, then patches file_path into properties in
    // the same transaction — bumping updated_at by milliseconds. A fresh
    // note must not read as edited.
    const note = mapNoteEntityToNote({
      id: 'note-6',
      properties: { title: 'Fresh', content: 'New note' },
      createdAt: '2026-08-07T10:00:00.100Z',
      updatedAt: '2026-08-07T10:00:00.150Z',
    });

    expect(note.updatedAt).toBe('2026-08-07T10:00:00.100Z');
    expect(note.updatedAt).toBe(note.createdAt);
  });

  it('preserves updatedAt for a genuine later edit', () => {
    const note = mapNoteEntityToNote({
      id: 'note-7',
      properties: { title: 'Edited', content: 'Changed' },
      createdAt: '2026-08-07T10:00:00.000Z',
      updatedAt: '2026-08-07T10:00:05.000Z',
    });

    expect(note.updatedAt).toBe('2026-08-07T10:00:05.000Z');
    expect(note.updatedAt).not.toBe(note.createdAt);
  });

  it('defaults entityId/entityType to empty strings when absent', () => {
    const note = mapNoteEntityToNote({
      id: 'note-8',
      properties: { content: 'Bare note' },
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    expect(note.entityId).toBe('');
    expect(note.entityType).toBe('');
  });
});
