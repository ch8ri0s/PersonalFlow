// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatNoteService - Creates event notes from batch chat extraction
 *
 * Writes Obsidian-compatible markdown notes to {notesPath}/chat-events/{YYYY-MM-DD}-{slug}.md
 * with YAML frontmatter containing id, title, contacts, tags, and type.
 *
 * Part of Story 38-2: Event Notes + Tags + Batch Extraction
 */

import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { join, dirname } from 'path';
import yaml from 'js-yaml';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { generateSlug } from '../NoteFileService';

/** Parameters for creating a chat event note */
export interface EventNoteParams {
  event_title: string;
  event_date: string;
  contacts: Array<{ name: string; entity_id: string }>;
  tags: string[];
}

/** Result of creating an event note */
export interface EventNoteResult {
  relative_path: string;
  note_id: string;
}

/** Frontmatter structure for event notes */
interface EventNoteFrontmatter {
  id: string;
  title: string;
  createdAt: string;
  type: 'chat-event';
  tags: string[];
  contacts: Array<{ name: string; entityId: string }>;
}

export class ChatNoteService {
  private readonly notesPath: string;

  constructor(notesPath: string) {
    this.notesPath = notesPath;
  }

  /**
   * Create an event note from batch extraction data.
   * Writes to {notesPath}/chat-events/{YYYY-MM-DD}-{slug}.md
   */
  async createEventNote(
    params: EventNoteParams
  ): Promise<ServiceResult<EventNoteResult>> {
    try {
      const noteId = randomUUID();
      const slug = generateSlug(params.event_title);
      const filename = `${params.event_date}-${slug}.md`;
      const relativePath = `chat-events/${filename}`;
      const absolutePath = join(this.notesPath, relativePath);

      // Ensure directory exists
      await fs.mkdir(dirname(absolutePath), { recursive: true });

      // Build frontmatter
      const frontmatter: EventNoteFrontmatter = {
        id: noteId,
        title: params.event_title,
        createdAt: new Date().toISOString(),
        type: 'chat-event',
        tags: params.tags,
        contacts: params.contacts.map((c) => ({
          name: c.name,
          entityId: c.entity_id,
        })),
      };

      // Build body with Obsidian-compatible wikilinks
      const contactLinks = params.contacts
        .map((c) => `[[${c.name}]]`)
        .join(', ');
      const body = [
        `# ${params.event_title}`,
        '',
        `**Date:** ${params.event_date}`,
        `**Contacts:** ${contactLinks}`,
        '',
        '---',
        '',
      ].join('\n');

      // Serialize
      const frontmatterYaml = yaml.dump(frontmatter, { lineWidth: -1 }).trim();
      const fileContent = `---\n${frontmatterYaml}\n---\n${body}`;

      await fs.writeFile(absolutePath, fileContent, 'utf-8');

      logger.debug('ChatNoteService: event note created', { relativePath });

      return {
        success: true,
        data: {
          relative_path: relativePath,
          note_id: noteId,
        },
      };
    } catch (error) {
      logger.error('ChatNoteService: failed to create event note', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to create event note',
      };
    }
  }

  /**
   * Append a contact reference to an existing event note.
   * Used by Story 38.3 for adding contacts to an existing note.
   */
  async appendContactToNote(
    relativePath: string,
    contact: { name: string; entity_id: string }
  ): Promise<ServiceResult<void>> {
    try {
      const absolutePath = join(this.notesPath, relativePath);
      const existing = await fs.readFile(absolutePath, 'utf-8');

      // Find the Contacts line and append the new wikilink
      const contactsLinePattern = /(\*\*Contacts:\*\* .+)/;
      const match = contactsLinePattern.exec(existing);

      if (match) {
        const updated = existing.replace(
          match[1],
          `${match[1]}, [[${contact.name}]]`
        );
        await fs.writeFile(absolutePath, updated, 'utf-8');
      }

      logger.debug('ChatNoteService: contact appended to note', {
        relativePath,
        contact: contact.name,
      });

      return { success: true };
    } catch (error) {
      logger.error('ChatNoteService: failed to append contact to note', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to append contact to note',
      };
    }
  }
}
