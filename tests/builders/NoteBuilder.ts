/**
 * NoteBuilder - Test data builder for Note entities
 *
 * Provides fluent API for creating Note entity test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // Simple note
 * const note = new NoteBuilder()
 *   .withContent('Meeting notes from Q4 planning')
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateEntityOptions, EntityType } from '../../src/services/kg/EntityServiceFacade';

export class NoteBuilder {
  private id: string = uuidv4();
  private type: EntityType = 'Note';
  private name?: string;
  private data: Record<string, any> = {
    content: 'Test note content',
  };
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set note content
   */
  withContent(content: string): this {
    this.data.content = content;
    return this;
  }

  /**
   * Set note title
   */
  withTitle(title: string): this {
    this.data.title = title;
    return this;
  }

  /**
   * Set note type (e.g., 'meeting', 'call', 'general')
   */
  withType(noteType: string): this {
    this.data.note_type = noteType;
    return this;
  }

  /**
   * Set note category
   */
  withCategory(category: string): this {
    this.data.category = category;
    return this;
  }

  /**
   * Set note tags
   */
  withTags(tags: string[]): this {
    this.data.tags = tags;
    return this;
  }

  /**
   * Mark note as pinned
   */
  isPinned(): this {
    this.data.is_pinned = true;
    return this;
  }

  /**
   * Mark note as archived
   */
  isArchived(): this {
    this.data.is_archived = true;
    return this;
  }

  /**
   * Set note author
   */
  withAuthor(authorId: string): this {
    this.data.author_id = authorId;
    return this;
  }

  /**
   * Set related entity ID (contact, company, meeting, etc.)
   */
  relatedTo(entityId: string, entityType: string): this {
    this.data.related_entity_id = entityId;
    this.data.related_entity_type = entityType;
    return this;
  }

  /**
   * Set note date
   */
  withDate(date: Date | string): this {
    this.data.note_date = typeof date === 'string' ? date : date.toISOString();
    return this;
  }

  /**
   * Set confidence score (0-1)
   */
  withConfidence(confidence: number): this {
    this.confidence = Math.max(0, Math.min(1, confidence));
    return this;
  }

  /**
   * Set source
   */
  withSource(source: string): this {
    this.source = source;
    return this;
  }

  /**
   * Set user ID who created this note
   */
  withUserId(userId: string): this {
    this.userId = userId;
    return this;
  }

  /**
   * Set custom entity ID
   */
  withId(id: string): this {
    this.id = id;
    return this;
  }

  /**
   * Set custom property
   */
  withProperty(key: string, value: any): this {
    this.data[key] = value;
    return this;
  }

  /**
   * Set multiple custom properties
   */
  withProperties(properties: Record<string, any>): this {
    this.data = { ...this.data, ...properties };
    return this;
  }

  /**
   * Build the CreateEntityOptions object
   */
  build(): CreateEntityOptions {
    return {
      type: this.type,
      name: this.name,
      data: this.data,
      confidence: this.confidence,
      source: this.source,
      userId: this.userId,
    };
  }

  /**
   * Build entity data only
   */
  buildData(): Record<string, any> {
    return { ...this.data };
  }
}

/**
 * Quick helper for creating default note
 */
export function createTestNote(content?: string, overrides?: Partial<CreateEntityOptions>): CreateEntityOptions {
  const builder = new NoteBuilder();
  if (content) {
    builder.withContent(content);
  }
  if (overrides?.data) {
    builder.withProperties(overrides.data);
  }
  const note = builder.build();
  return { ...note, ...overrides };
}
