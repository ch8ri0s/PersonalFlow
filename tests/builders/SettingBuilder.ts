/**
 * SettingBuilder - Test data builder for Setting entities
 *
 * Provides fluent API for creating Setting entity test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // Simple setting
 * const setting = new SettingBuilder()
 *   .withKey('theme')
 *   .withValue('dark')
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateEntityOptions, EntityType } from '../../src/services/kg/EntityServiceFacade';

export class SettingBuilder {
  private id: string = uuidv4();
  private type: EntityType = 'Setting';
  private name?: string;
  private data: Record<string, any> = {
    key: 'test_setting',
    value: 'test_value',
  };
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set setting key
   */
  withKey(key: string): this {
    this.data.key = key;
    return this;
  }

  /**
   * Set setting value
   */
  withValue(value: any): this {
    this.data.value = value;
    return this;
  }

  /**
   * Set setting category
   */
  withCategory(category: string): this {
    this.data.category = category;
    return this;
  }

  /**
   * Set setting description
   */
  withDescription(description: string): this {
    this.data.description = description;
    return this;
  }

  /**
   * Set setting type (for validation)
   */
  withType(type: 'string' | 'number' | 'boolean' | 'object' | string): this {
    this.data.type = type;
    return this;
  }

  /**
   * Mark as user-specific setting
   */
  forUser(userId: string): this {
    this.data.user_id = userId;
    return this;
  }

  /**
   * Mark as system setting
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
   * Set source
   */
  withSource(source: string): this {
    this.source = source;
    return this;
  }

  /**
   * Set user ID who created this setting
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
 * Quick helper for creating default setting
 */
export function createTestSetting(
  key?: string,
  value?: any,
  overrides?: Partial<CreateEntityOptions>
): CreateEntityOptions {
  const builder = new SettingBuilder();
  if (key) {
    builder.withKey(key);
  }
  if (value !== undefined) {
    builder.withValue(value);
  }
  if (overrides?.data) {
    builder.withProperties(overrides.data);
  }
  const setting = builder.build();
  return { ...setting, ...overrides };
}

/**
 * Predefined common settings for testing
 */
export const CommonTestSettings = {
  theme: (value: 'light' | 'dark' = 'light') =>
    new SettingBuilder().withKey('theme').withValue(value).withCategory('ui').build(),
  language: (value: string = 'en') =>
    new SettingBuilder().withKey('language').withValue(value).withCategory('localization').build(),
  notifications: (enabled: boolean = true) =>
    new SettingBuilder().withKey('notifications_enabled').withValue(enabled).withCategory('notifications').build(),
  autoSave: (enabled: boolean = true) =>
    new SettingBuilder().withKey('auto_save').withValue(enabled).withCategory('editor').build(),
};
