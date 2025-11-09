/**
 * UserBuilder - Test data builder for User entities
 *
 * Provides fluent API for creating User entity test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // Simple user
 * const user = new UserBuilder()
 *   .withUsername('john.doe')
 *   .withEmail('john@example.com')
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateEntityOptions, EntityType } from '../../src/services/kg/EntityServiceFacade';

export class UserBuilder {
  private id: string = uuidv4();
  private type: EntityType = 'User';
  private name?: string;
  private data: Record<string, any> = {
    username: 'testuser',
    email: 'test@example.com',
  };
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set username
   */
  withUsername(username: string): this {
    this.data.username = username;
    return this;
  }

  /**
   * Set email
   */
  withEmail(email: string): this {
    this.data.email = email;
    return this;
  }

  /**
   * Set user role
   */
  withRole(role: 'admin' | 'user' | 'viewer' | string): this {
    this.data.role = role;
    return this;
  }

  /**
   * Set user display name
   */
  withDisplayName(displayName: string): this {
    this.data.display_name = displayName;
    return this;
  }

  /**
   * Set user first and last name
   */
  withName(firstName: string, lastName: string): this {
    this.data.first_name = firstName;
    this.data.last_name = lastName;
    return this;
  }

  /**
   * Mark user as active
   */
  isActive(): this {
    this.data.is_active = true;
    return this;
  }

  /**
   * Mark user as inactive
   */
  isInactive(): this {
    this.data.is_active = false;
    return this;
  }

  /**
   * Set user preferences
   */
  withPreferences(preferences: Record<string, any>): this {
    this.data.preferences = preferences;
    return this;
  }

  /**
   * Set user timezone
   */
  withTimezone(timezone: string): this {
    this.data.timezone = timezone;
    return this;
  }

  /**
   * Set user language
   */
  withLanguage(language: string): this {
    this.data.language = language;
    return this;
  }

  /**
   * Set user avatar URL
   */
  withAvatar(avatarUrl: string): this {
    this.data.avatar_url = avatarUrl;
    return this;
  }

  /**
   * Set last login date
   */
  withLastLogin(date: Date | string): this {
    this.data.last_login = typeof date === 'string' ? date : date.toISOString();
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
   * Set source of user data
   */
  withSource(source: string): this {
    this.source = source;
    return this;
  }

  /**
   * Set user ID who created this user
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
 * Quick helper for creating default user
 */
export function createTestUser(username?: string, overrides?: Partial<CreateEntityOptions>): CreateEntityOptions {
  const builder = new UserBuilder();
  if (username) {
    builder.withUsername(username);
  }
  if (overrides?.data) {
    builder.withProperties(overrides.data);
  }
  const user = builder.build();
  return { ...user, ...overrides };
}
