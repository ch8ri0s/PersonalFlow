/**
 * SocialProfileBuilder - Test data builder for SocialProfile entities
 *
 * Provides fluent API for creating SocialProfile entity test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // LinkedIn profile
 * const profile = new SocialProfileBuilder()
 *   .withPlatform('linkedin')
 *   .withUrl('https://linkedin.com/in/johndoe')
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateEntityOptions, EntityType } from '../../src/services/kg/EntityServiceFacade';

export class SocialProfileBuilder {
  private id: string = uuidv4();
  private type: EntityType = 'SocialProfile';
  private name?: string;
  private data: Record<string, any> = {
    platform: 'linkedin',
    url: 'https://linkedin.com/in/test',
  };
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set social platform
   */
  withPlatform(platform: 'linkedin' | 'twitter' | 'github' | 'facebook' | 'instagram' | string): this {
    this.data.platform = platform;
    return this;
  }

  /**
   * Set profile URL
   */
  withUrl(url: string): this {
    this.data.url = url;
    return this;
  }

  /**
   * Set profile username/handle
   */
  withUsername(username: string): this {
    this.data.username = username;
    return this;
  }

  /**
   * Set profile display name
   */
  withDisplayName(displayName: string): this {
    this.data.display_name = displayName;
    return this;
  }

  /**
   * Set profile bio
   */
  withBio(bio: string): this {
    this.data.bio = bio;
    return this;
  }

  /**
   * Set follower count
   */
  withFollowers(count: number): this {
    this.data.follower_count = count;
    return this;
  }

  /**
   * Set following count
   */
  withFollowing(count: number): this {
    this.data.following_count = count;
    return this;
  }

  /**
   * Mark profile as verified
   */
  isVerified(): this {
    this.data.is_verified = true;
    return this;
  }

  /**
   * Mark profile as primary
   */
  isPrimary(): this {
    this.data.is_primary = true;
    return this;
  }

  /**
   * Set profile avatar URL
   */
  withAvatar(avatarUrl: string): this {
    this.data.avatar_url = avatarUrl;
    return this;
  }

  /**
   * Set last updated date
   */
  withLastUpdated(date: Date | string): this {
    this.data.last_updated = typeof date === 'string' ? date : date.toISOString();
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
   * Set user ID who created this profile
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
 * Quick helper for creating default social profile
 */
export function createTestSocialProfile(
  platform?: string,
  url?: string,
  overrides?: Partial<CreateEntityOptions>
): CreateEntityOptions {
  const builder = new SocialProfileBuilder();
  if (platform) {
    builder.withPlatform(platform);
  }
  if (url) {
    builder.withUrl(url);
  }
  if (overrides?.data) {
    builder.withProperties(overrides.data);
  }
  const profile = builder.build();
  return { ...profile, ...overrides };
}

/**
 * Predefined common social profiles for testing
 */
export const CommonTestProfiles = {
  linkedin: (username: string) =>
    new SocialProfileBuilder()
      .withPlatform('linkedin')
      .withUrl(`https://linkedin.com/in/${username}`)
      .withUsername(username)
      .build(),
  twitter: (handle: string) =>
    new SocialProfileBuilder()
      .withPlatform('twitter')
      .withUrl(`https://twitter.com/${handle}`)
      .withUsername(handle)
      .build(),
  github: (username: string) =>
    new SocialProfileBuilder()
      .withPlatform('github')
      .withUrl(`https://github.com/${username}`)
      .withUsername(username)
      .build(),
};
