/**
 * PhoneBuilder - Test data builder for Phone entities
 *
 * Provides fluent API for creating Phone entity test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // Simple phone
 * const phone = new PhoneBuilder()
 *   .withNumber('+41791234567')
 *   .build();
 *
 * @example
 * // Phone with metadata
 * const phone = new PhoneBuilder()
 *   .withNumber('+1-555-123-4567')
 *   .withType('mobile')
 *   .isPrimary()
 *   .withCountryCode('US')
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateEntityOptions, EntityType } from '../../src/services/kg/EntityServiceFacade';

export class PhoneBuilder {
  private id: string = uuidv4();
  private type: EntityType = 'Phone';
  private name?: string;
  private data: Record<string, any> = {
    number: '+1234567890',
  };
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set phone number
   */
  withNumber(number: string): this {
    this.data.number = number;
    return this;
  }

  /**
   * Set phone type (e.g., 'mobile', 'work', 'home', 'fax')
   */
  withType(phoneType: 'mobile' | 'work' | 'home' | 'fax' | 'other' | string): this {
    this.data.type = phoneType;
    return this;
  }

  /**
   * Set phone subtype (alternative to type)
   */
  withSubtype(subtype: string): this {
    this.data.subtype = subtype;
    return this;
  }

  /**
   * Mark phone as primary
   */
  isPrimary(): this {
    this.data.is_primary = true;
    return this;
  }

  /**
   * Mark phone as verified
   */
  isVerified(): this {
    this.data.is_verified = true;
    return this;
  }

  /**
   * Set country code (e.g., 'US', 'CH', 'UK')
   */
  withCountryCode(countryCode: string): this {
    this.data.country_code = countryCode;
    return this;
  }

  /**
   * Set phone extension
   */
  withExtension(extension: string): this {
    this.data.extension = extension;
    return this;
  }

  /**
   * Set phone label (e.g., 'Work Mobile', 'Personal')
   */
  withLabel(label: string): this {
    this.data.label = label;
    return this;
  }

  /**
   * Set phone notes
   */
  withNotes(notes: string): this {
    this.data.notes = notes;
    return this;
  }

  /**
   * Set formatted display number
   */
  withFormattedNumber(formatted: string): this {
    this.data.formatted_number = formatted;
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
   * Set source of phone data
   */
  withSource(source: string): this {
    this.source = source;
    return this;
  }

  /**
   * Set user ID who created this phone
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
 * Quick helper for creating default phone
 */
export function createTestPhone(number?: string, overrides?: Partial<CreateEntityOptions>): CreateEntityOptions {
  const builder = new PhoneBuilder();
  if (number) {
    builder.withNumber(number);
  }
  if (overrides?.data) {
    builder.withProperties(overrides.data);
  }
  const phone = builder.build();
  return { ...phone, ...overrides };
}
