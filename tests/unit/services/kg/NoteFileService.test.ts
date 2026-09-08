// SPDX-License-Identifier: EUPL-1.2
/**
 * NoteFileService frontmatter round-trip — locks js-yaml dump/load behavior
 * used on the production note path (SEC-01).
 */
vi.unmock('fs');

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, rm, readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  NoteFileService,
  type NoteFileMetadata,
  sanitizePathSegment,
  generateSlug,
} from '../../../../src/services/kg/NoteFileService';

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function meta(overrides: Partial<NoteFileMetadata> = {}): NoteFileMetadata {
  return {
    id: 'note-1',
    entityId: 'ent-1',
    entityType: 'Contact',
    entityName: 'Ada Lovelace',
    title: 'Meeting Notes',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    format: 'markdown',
    tags: ['work', 'follow-up'],
    ...overrides,
  };
}

describe('NoteFileService YAML frontmatter', () => {
  let notesDir: string;
  let service: NoteFileService;

  beforeEach(async () => {
    notesDir = await mkdtemp(join(tmpdir(), 'pflow-notes-'));
    service = new NoteFileService(notesDir);
  });

  afterEach(async () => {
    await rm(notesDir, { recursive: true, force: true });
  });

  it('writeNote/readNote round-trips metadata and body through js-yaml', async () => {
    const metadata = meta();
    const body = 'Discussed analytical engine.\n\nNext: publish notes.';
    const relativePath = await service.writeNote(metadata, body);
    const read = await service.readNote(relativePath);

    expect(read.content).toBe(body);
    expect(read.metadata.id).toBe(metadata.id);
    expect(read.metadata.entityId).toBe(metadata.entityId);
    expect(read.metadata.entityName).toBe(metadata.entityName);
    expect(read.metadata.title).toBe(metadata.title);
    expect(read.metadata.tags).toEqual(metadata.tags);
    expect(read.metadata.format).toBe('markdown');
  });

  it('writes Obsidian-compatible --- YAML --- fences on disk', async () => {
    const relativePath = await service.writeNote(meta(), 'Body');
    const raw = await readFile(join(notesDir, relativePath), 'utf-8');
    expect(raw.startsWith('---\n')).toBe(true);
    expect(raw).toContain('\n---\nBody');
    expect(raw).toContain('title: Meeting Notes');
    expect(raw).toContain('entityId: ent-1');
  });

  it('treats malformed frontmatter as plain content instead of throwing', async () => {
    const relativePath = 'Contact/Broken/bad.md';
    const abs = join(notesDir, relativePath);
    await mkdir(join(notesDir, 'Contact/Broken'), { recursive: true });
    await writeFile(
      abs,
      '---\ntitle: "unterminated\n---\nStill readable body\n',
      'utf-8'
    );

    const read = await service.readNote(relativePath);
    expect(read.content).toContain('Still readable body');
  });

  it('sanitizePathSegment and generateSlug stay filesystem-safe', () => {
    expect(sanitizePathSegment('A/B:C*?"<>|')).toBe('ABC');
    expect(generateSlug('Hello, World!')).toBe('hello-world');
  });
});
