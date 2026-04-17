// SPDX-License-Identifier: EUPL-1.2
vi.unmock('fs');

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { ChatNoteService } from '../../../../../src/services/kg/chat/ChatNoteService';

// Mock the logger
vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('ChatNoteService', () => {
  let service: ChatNoteService;
  let testDir: string;

  beforeEach(async () => {
    testDir = join(tmpdir(), `chat-note-test-${Date.now()}`);
    await fs.mkdir(testDir, { recursive: true });
    service = new ChatNoteService(testDir);
  });

  afterEach(async () => {
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch {
      // Cleanup best-effort
    }
  });

  describe('createEventNote', () => {
    it('should create a markdown note with correct path', async () => {
      const result = await service.createEventNote({
        event_title: 'YC Dinner',
        event_date: '2026-04-16',
        contacts: [
          { name: 'Sarah Chen', entity_id: 'abc-123' },
          { name: 'Tom Liu', entity_id: 'def-456' },
        ],
        tags: ['investor', 'networking'],
      });

      expect(result.success).toBe(true);
      expect(result.data?.relative_path).toMatch(
        /^chat-events\/2026-04-16-yc-dinner\.md$/
      );
      expect(result.data?.note_id).toBeDefined();
    });

    it('should write valid frontmatter with correct fields', async () => {
      const result = await service.createEventNote({
        event_title: 'Team Meeting',
        event_date: '2026-04-17',
        contacts: [{ name: 'Alice', entity_id: 'id-1' }],
        tags: ['work'],
      });

      expect(result.success).toBe(true);
      const absolutePath = join(testDir, result.data!.relative_path);
      const content = await fs.readFile(absolutePath, 'utf-8');

      expect(content).toContain('---');
      expect(content).toContain('title: Team Meeting');
      expect(content).toContain('type: chat-event');
      expect(content).toContain('- work');
      expect(content).toContain('name: Alice');
    });

    it('should include Obsidian-compatible wikilinks in body', async () => {
      const result = await service.createEventNote({
        event_title: 'Startup Mixer',
        event_date: '2026-04-17',
        contacts: [
          { name: 'Sarah Chen', entity_id: 'abc-123' },
          { name: 'Tom Liu', entity_id: 'def-456' },
        ],
        tags: [],
      });

      const absolutePath = join(testDir, result.data!.relative_path);
      const content = await fs.readFile(absolutePath, 'utf-8');

      expect(content).toContain('# Startup Mixer');
      expect(content).toContain('**Date:** 2026-04-17');
      expect(content).toContain('**Contacts:** [[Sarah Chen]], [[Tom Liu]]');
    });

    it('should handle empty contacts', async () => {
      const result = await service.createEventNote({
        event_title: 'Solo Event',
        event_date: '2026-04-17',
        contacts: [],
        tags: [],
      });

      expect(result.success).toBe(true);
      const absolutePath = join(testDir, result.data!.relative_path);
      const content = await fs.readFile(absolutePath, 'utf-8');
      expect(content).toContain('**Contacts:** ');
    });

    it('should create the chat-events subdirectory', async () => {
      await service.createEventNote({
        event_title: 'Test',
        event_date: '2026-01-01',
        contacts: [],
        tags: [],
      });

      const chatEventsDir = join(testDir, 'chat-events');
      const stat = await fs.stat(chatEventsDir);
      expect(stat.isDirectory()).toBe(true);
    });
  });

  describe('appendContactToNote', () => {
    it('should append a contact wikilink to existing note', async () => {
      // First create a note
      const createResult = await service.createEventNote({
        event_title: 'Dinner',
        event_date: '2026-04-16',
        contacts: [{ name: 'Alice', entity_id: 'id-1' }],
        tags: [],
      });

      // Then append a contact
      const appendResult = await service.appendContactToNote(
        createResult.data!.relative_path,
        { name: 'Bob', entity_id: 'id-2' }
      );

      expect(appendResult.success).toBe(true);

      // Verify the file was updated
      const absolutePath = join(testDir, createResult.data!.relative_path);
      const content = await fs.readFile(absolutePath, 'utf-8');
      expect(content).toContain('[[Alice]], [[Bob]]');
    });

    it('should return error for non-existent file', async () => {
      const result = await service.appendContactToNote(
        'chat-events/nonexistent.md',
        { name: 'Test', entity_id: 'id-x' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });
});
