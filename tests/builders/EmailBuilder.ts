/**
 * EmailBuilder - Test data builder for Email entities
 *
 * Provides fluent API for creating Email entity test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // Simple email
 * const email = new EmailBuilder()
 *   .withAddress('john@example.com')
 *   .build();
 *
 * @example
 * // Email with metadata
 * const email = new EmailBuilder()
 *   .withAddress('jane.smith@company.com')
 *   .withType('work')
 *   .isPrimary()
 *   .withLabel('Work Email')
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateEntityOptions, EntityType } from '../../src/services/kg/EntityServiceFacade';

export class EmailBuilder {
  private id: string = uuidv4();
  private type: EntityType = 'Email';
  private name?: string;
  private data: Record<string, any> = {
    address: 'test@example.com',
  };
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set email address
   */
  withAddress(address: string): this {
    this.data.address = address;
    return this;
  }

  /**
   * Set email type (e.g., 'work', 'personal', 'other')
   */
  withType(emailType: 'work' | 'personal' | 'other' | string): this {
    this.data.type = emailType;
    return this;
  }

  /**
   * Set email subtype (alternative to type)
   */
  withSubtype(subtype: string): this {
    this.data.subtype = subtype;
    return this;
  }

  /**
   * Mark email as primary
   */
  isPrimary(): this {
    this.data.is_primary = true;
    return this;
  }

  /**
   * Mark email as verified
   */
  isVerified(): this {
    this.data.is_verified = true;
    return this;
  }

  /**
   * Set email label (e.g., 'Work Email', 'Personal Gmail')
   */
  withLabel(label: string): this {
    this.data.label = label;
    return this;
  }

  /**
   * Set email notes
   */
  withNotes(notes: string): this {
    this.data.notes = notes;
    return this;
  }

  /**
   * Set last verified date
   */
  withLastVerified(date: Date | string): this {
    this.data.last_verified = typeof date === 'string' ? date : date.toISOString();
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
   * Set source of email data
   */
  withSource(source: string): this {
    this.source = source;
    return this;
  }

  /**
   * Set user ID who created this email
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
 * Quick helper for creating default email
 */
export function createTestEmail(address?: string, overrides?: Partial<CreateEntityOptions>): CreateEntityOptions {
  const builder = new EmailBuilder();
  if (address) {
    builder.withAddress(address);
  }
  if (overrides?.data) {
    builder.withProperties(overrides.data);
  }
  const email = builder.build();
  return { ...email, ...overrides };
}
