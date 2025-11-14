/**
 * ContactBuilder - Test data builder for Contact entities
 *
 * Provides fluent API for creating Contact entity test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // Simple contact
 * const contact = new ContactBuilder()
 *   .withName('John', 'Doe')
 *   .build();
 *
 * @example
 * // Contact with all fields
 * const contact = new ContactBuilder()
 *   .withName('Jane', 'Smith')
 *   .withEmail('jane@example.com')
 *   .withPhone('+41791234567')
 *   .withCompany(companyId, 'Senior Engineer')
 *   .withLinkedIn('https://linkedin.com/in/janesmith')
 *   .withBio('Software engineer specializing in backend systems')
 *   .withConfidence(0.95)
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateEntityOptions, EntityType } from '../../src/services/kg/EntityServiceFacade';

export class ContactBuilder {
  private id: string = uuidv4();
  private type: EntityType = 'Contact';
  private name?: string;
  private data: Record<string, any> = {
    first_name: 'Test',
    last_name: 'Contact',
  };
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set contact's first and last name
   */
  withName(firstName: string, lastName: string): this {
    this.data.first_name = firstName;
    this.data.last_name = lastName;
    return this;
  }

  /**
   * Set contact's first name only
   */
  withFirstName(firstName: string): this {
    this.data.first_name = firstName;
    return this;
  }

  /**
   * Set contact's last name only
   */
  withLastName(lastName: string): this {
    this.data.last_name = lastName;
    return this;
  }

  /**
   * Set contact's email address (stored separately as Email entity)
   * This is a convenience method that sets the email in properties
   */
  withEmail(email: string): this {
    this.data.email = email;
    return this;
  }

  /**
   * Set contact's phone number (stored separately as Phone entity)
   * This is a convenience method that sets the phone in properties
   */
  withPhone(phone: string): this {
    this.data.phone = phone;
    return this;
  }

  /**
   * Set contact's company and job title
   */
  withCompany(companyId: string, jobTitle?: string): this {
    this.data.company_id = companyId;
    if (jobTitle) {
      this.data.job_title = jobTitle;
    }
    return this;
  }

  /**
   * Set contact's job title
   */
  withJobTitle(jobTitle: string): this {
    this.data.job_title = jobTitle;
    return this;
  }

  /**
   * Set contact's LinkedIn URL
   */
  withLinkedIn(url: string): this {
    this.data.linkedin_url = url;
    return this;
  }

  /**
   * Set contact's bio/notes
   */
  withBio(bio: string): this {
    this.data.bio = bio;
    return this;
  }

  /**
   * Set contact's notes
   */
  withNotes(notes: string): this {
    this.data.notes = notes;
    return this;
  }

  /**
   * Set contact's location
   */
  withLocation(city?: string, country?: string): this {
    if (city) this.data.city = city;
    if (country) this.data.country = country;
    return this;
  }

  /**
   * Set contact's address
   */
  withAddress(address: string): this {
    this.data.address = address;
    return this;
  }

  /**
   * Set contact's website
   */
  withWebsite(website: string): this {
    this.data.website = website;
    return this;
  }

  /**
   * Set contact's birthday
   */
  withBirthday(birthday: string): this {
    this.data.birthday = birthday;
    return this;
  }

  /**
   * Set contact's tags (as array)
   */
  withTags(tags: string[]): this {
    this.data.tags = tags;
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
   * Set source of contact data
   */
  withSource(source: string): this {
    this.source = source;
    return this;
  }

  /**
   * Set user ID who created this contact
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
 * Quick helper for creating default contact
 */
export function createTestContact(overrides?: Partial<CreateEntityOptions>): CreateEntityOptions {
  const builder = new ContactBuilder();
  if (overrides?.data) {
    builder.withProperties(overrides.data);
  }
  const contact = builder.build();
  return { ...contact, ...overrides };
}
