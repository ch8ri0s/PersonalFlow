/**
 * RelationBuilder - Test data builder for creating relationships between entities
 *
 * Provides fluent API for creating relation test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // Simple relationship
 * const relation = new RelationBuilder()
 *   .from(contactId)
 *   .to(emailId)
 *   .withType('has_email')
 *   .build();
 *
 * @example
 * // Relationship with properties
 * const relation = new RelationBuilder()
 *   .from(contactId)
 *   .to(companyId)
 *   .withType('works_at')
 *   .withProperty('position', 'Senior Engineer')
 *   .withProperty('start_date', '2024-01-01')
 *   .withProperty('is_current', true)
 *   .withConfidence(0.95)
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateRelationOptions, RelationType } from '../../src/services/kg/RelationshipService.types';

export class RelationBuilder {
  private fromEntityId?: string;
  private toEntityId?: string;
  private relationType?: RelationType | string;
  private properties: Record<string, any> = {};
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set the source entity ID
   */
  from(entityId: string): this {
    this.fromEntityId = entityId;
    return this;
  }

  /**
   * Set the target entity ID
   */
  to(entityId: string): this {
    this.toEntityId = entityId;
    return this;
  }

  /**
   * Set the relationship type
   */
  withType(type: RelationType | string): this {
    this.relationType = type;
    return this;
  }

  /**
   * Set a single property
   */
  withProperty(key: string, value: any): this {
    this.properties[key] = value;
    return this;
  }

  /**
   * Set multiple properties
   */
  withProperties(properties: Record<string, any>): this {
    this.properties = { ...this.properties, ...properties };
    return this;
  }

  /**
   * Mark as primary (convenience method)
   */
  isPrimary(): this {
    this.properties.is_primary = true;
    return this;
  }

  /**
   * Mark as current (convenience method)
   */
  isCurrent(): this {
    this.properties.is_current = true;
    return this;
  }

  /**
   * Set relationship strength (0-1)
   */
  withStrength(strength: number): this {
    this.properties.strength = Math.max(0, Math.min(1, strength));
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
   * Set source of relationship data
   */
  withSource(source: string): this {
    this.source = source;
    return this;
  }

  /**
   * Set user ID who created this relationship
   */
  withUserId(userId: string): this {
    this.userId = userId;
    return this;
  }

  /**
   * Build the CreateRelationOptions object
   */
  build(): CreateRelationOptions {
    if (!this.fromEntityId || !this.toEntityId || !this.relationType) {
      throw new Error('from, to, and type are required for building a relation');
    }

    return {
      from: this.fromEntityId,
      to: this.toEntityId,
      type: this.relationType,
      properties: Object.keys(this.properties).length > 0 ? this.properties : undefined,
      confidence: this.confidence,
      source: this.source,
      userId: this.userId,
    };
  }
}

/**
 * ContactRelationBuilder - Specialized builder for Contact relationships
 */
export class ContactRelationBuilder {
  private contactId: string;

  constructor(contactId: string) {
    this.contactId = contactId;
  }

  /**
   * Create has_email relationship
   */
  hasEmail(emailId: string, isPrimary: boolean = false): CreateRelationOptions {
    return new RelationBuilder()
      .from(this.contactId)
      .to(emailId)
      .withType('has_email')
      .withProperty('is_primary', isPrimary)
      .build();
  }

  /**
   * Create has_phone relationship
   */
  hasPhone(phoneId: string, isPrimary: boolean = false): CreateRelationOptions {
    return new RelationBuilder()
      .from(this.contactId)
      .to(phoneId)
      .withType('has_phone')
      .withProperty('is_primary', isPrimary)
      .build();
  }

  /**
   * Create works_at relationship
   */
  worksAt(companyId: string, position?: string, isCurrent: boolean = true): CreateRelationOptions {
    const builder = new RelationBuilder()
      .from(this.contactId)
      .to(companyId)
      .withType('works_at')
      .withProperty('is_current', isCurrent);

    if (position) {
      builder.withProperty('position', position);
    }

    return builder.build();
  }

  /**
   * Create participated_in relationship (for meetings)
   */
  participatedIn(meetingId: string, role?: string): CreateRelationOptions {
    const builder = new RelationBuilder()
      .from(this.contactId)
      .to(meetingId)
      .withType('participated_in');

    if (role) {
      builder.withProperty('role', role);
    }

    return builder.build();
  }

  /**
   * Create reports_to relationship
   */
  reportsTo(managerId: string): CreateRelationOptions {
    return new RelationBuilder()
      .from(this.contactId)
      .to(managerId)
      .withType('reports_to')
      .build();
  }

  /**
   * Create manages relationship
   */
  manages(subordinateId: string): CreateRelationOptions {
    return new RelationBuilder()
      .from(this.contactId)
      .to(subordinateId)
      .withType('manages')
      .build();
  }

  /**
   * Create has_social_profile relationship
   */
  hasSocialProfile(profileId: string, platform?: string): CreateRelationOptions {
    const builder = new RelationBuilder()
      .from(this.contactId)
      .to(profileId)
      .withType('has_social_profile');

    if (platform) {
      builder.withProperty('platform', platform);
    }

    return builder.build();
  }

  /**
   * Create tagged_with relationship
   */
  taggedWith(tagId: string): CreateRelationOptions {
    return new RelationBuilder()
      .from(this.contactId)
      .to(tagId)
      .withType('tagged_with')
      .build();
  }
}

/**
 * Quick helper functions for common relationships
 */
export function createContactEmailRelation(
  contactId: string,
  emailId: string,
  isPrimary: boolean = false
): CreateRelationOptions {
  return new ContactRelationBuilder(contactId).hasEmail(emailId, isPrimary);
}

export function createContactPhoneRelation(
  contactId: string,
  phoneId: string,
  isPrimary: boolean = false
): CreateRelationOptions {
  return new ContactRelationBuilder(contactId).hasPhone(phoneId, isPrimary);
}

export function createContactCompanyRelation(
  contactId: string,
  companyId: string,
  position?: string,
  isCurrent: boolean = true
): CreateRelationOptions {
  return new ContactRelationBuilder(contactId).worksAt(companyId, position, isCurrent);
}

export function createContactMeetingRelation(
  contactId: string,
  meetingId: string,
  role?: string
): CreateRelationOptions {
  return new ContactRelationBuilder(contactId).participatedIn(meetingId, role);
}
