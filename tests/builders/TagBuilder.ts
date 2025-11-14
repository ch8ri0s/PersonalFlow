/**
 * TagBuilder - Test data builder for Tag entities
 *
 * Provides fluent API for creating Tag entity test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // Simple tag
 * const tag = new TagBuilder()
 *   .withName('VIP')
 *   .build();
 *
 * @example
 * // Tag with metadata
 * const tag = new TagBuilder()
 *   .withName('Enterprise Client')
 *   .withColor('#FF5733')
 *   .withCategory('business')
 *   .withDescription('High-value enterprise customers')
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateEntityOptions, EntityType } from '../../src/services/kg/EntityServiceFacade';

export class TagBuilder {
  private id: string = uuidv4();
  private type: EntityType = 'Tag';
  private name?: string;
  private data: Record<string, any> = {
    name: 'Test Tag',
  };
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set tag name
   */
  withName(name: string): this {
    this.data.name = name;
    return this;
  }

  /**
   * Set tag label (alternative to name)
   */
  withLabel(label: string): this {
    this.data.label = label;
    return this;
  }

  /**
   * Set tag color (hex color code)
   */
  withColor(color: string): this {
    this.data.color = color;
    return this;
  }

  /**
   * Set tag category (for grouping tags)
   */
  withCategory(category: string): this {
    this.data.category = category;
    return this;
  }

  /**
   * Set tag description
   */
  withDescription(description: string): this {
    this.data.description = description;
    return this;
  }

  /**
   * Set tag priority (for sorting)
   */
  withPriority(priority: number): this {
    this.data.priority = priority;
    return this;
  }

  /**
   * Set tag icon
   */
  withIcon(icon: string): this {
    this.data.icon = icon;
    return this;
  }

  /**
   * Mark tag as system tag (not user-editable)
   */
  isSystem(): this {
    this.data.is_system = true;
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
   * Set source of tag data
   */
  withSource(source: string): this {
    this.source = source;
    return this;
  }

  /**
   * Set user ID who created this tag
   */
  withUserId(userId: string): this {
    this.userId = userId;
    return this;
  }

  /**
   * Set custom entity ID (useful for relationships)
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
   * Build entity data only (for direct entity creation)
   */
  buildData(): Record<string, any> {
    return { ...this.data };
  }

  /**
   * Build with explicit name override
   */
  buildWithName(name: string): CreateEntityOptions {
    return {
      ...this.build(),
      name,
    };
  }
}

/**
 * Quick helper for creating default tag
 */
export function createTestTag(name?: string, overrides?: Partial<CreateEntityOptions>): CreateEntityOptions {
  const builder = new TagBuilder();
  if (name) {
    builder.withName(name);
  }
  if (overrides?.data) {
    builder.withProperties(overrides.data);
  }
  const tag = builder.build();
  return { ...tag, ...overrides };
}

/**
 * Predefined common tags for testing
 */
export const CommonTestTags = {
  vip: () => new TagBuilder().withName('VIP').withColor('#FFD700').withCategory('priority').build(),
  client: () => new TagBuilder().withName('Client').withColor('#4CAF50').withCategory('business').build(),
  lead: () => new TagBuilder().withName('Lead').withColor('#2196F3').withCategory('sales').build(),
  partner: () => new TagBuilder().withName('Partner').withColor('#9C27B0').withCategory('business').build(),
  investor: () => new TagBuilder().withName('Investor').withColor('#FF5722').withCategory('finance').build(),
  friend: () => new TagBuilder().withName('Friend').withColor('#E91E63').withCategory('personal').build(),
  family: () => new TagBuilder().withName('Family').withColor('#F44336').withCategory('personal').build(),
};
