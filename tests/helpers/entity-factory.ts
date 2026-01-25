/**
 * Entity Factory System for PersonalFlow CRM Testing
 *
 * Provides realistic test data generation for Knowledge Graph entities
 * following PersonalFlow's entity-relationship architecture.
 *
 * @module tests/helpers/entity-factory
 */

import { faker } from '@faker-js/faker';
import type { Entity, EntityType } from '../../src/types/kg/entity.types';

export interface EntityFactoryOptions {
  /** Override specific property values */
  overrides?: Record<string, unknown>;
  /** Generate related entities automatically */
  withRelations?: Array<{
    targetType: EntityType;
    relationType: string;
    count?: number;
  }>;
}

/**
 * Factory for generating test entities with realistic, randomized data.
 *
 * Uses @faker-js/faker for consistent, realistic test data generation.
 * All generated entities follow PersonalFlow's snake_case backend conventions.
 *
 * @example
 * ```typescript
 * // Generate a single contact
 * const contact = EntityFactory.createContact();
 *
 * // Generate with overrides
 * const contact = EntityFactory.createContact({
 *   overrides: { first_name: 'John', last_name: 'Doe' }
 * });
 * ```
 */
export class EntityFactory {
  /**
   * Create a Contact entity with realistic data
   */
  static createContact(options: EntityFactoryOptions = {}): Partial<Entity> {
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    const email = faker.internet.email({ firstName, lastName });

    return {
      type: 'Contact',
      properties: {
        first_name: firstName,
        last_name: lastName,
        email,
        bio: faker.person.bio(),
        title: faker.person.jobTitle(),
        company: faker.company.name(),
        linkedin_url: `https://linkedin.com/in/${firstName.toLowerCase()}-${lastName.toLowerCase()}`,
        twitter_handle: `@${firstName.toLowerCase()}${lastName.toLowerCase()}`,
        github_username: `${firstName.toLowerCase()}${lastName.toLowerCase()}`,
        location: faker.location.city(),
        timezone: faker.location.timeZone(),
        ...options.overrides,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Create an Email entity
   */
  static createEmail(options: EntityFactoryOptions = {}): Partial<Entity> {
    return {
      type: 'Email',
      properties: {
        address: faker.internet.email(),
        is_verified: faker.datatype.boolean(),
        is_primary: false,
        type: faker.helpers.arrayElement(['personal', 'work', 'other']),
        ...options.overrides,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Create a Phone entity
   */
  static createPhone(options: EntityFactoryOptions = {}): Partial<Entity> {
    return {
      type: 'Phone',
      properties: {
        number: faker.phone.number(),
        country_code: faker.location.countryCode(),
        is_verified: faker.datatype.boolean(),
        is_primary: false,
        type: faker.helpers.arrayElement(['mobile', 'work', 'home', 'other']),
        ...options.overrides,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Create a Company entity
   */
  static createCompany(options: EntityFactoryOptions = {}): Partial<Entity> {
    const companyName = faker.company.name();
    const domain = faker.internet.domainName();

    return {
      type: 'Company',
      properties: {
        name: companyName,
        domain,
        website: `https://${domain}`,
        industry: faker.company.buzzNoun(),
        size: faker.helpers.arrayElement([
          '1-10',
          '11-50',
          '51-200',
          '201-500',
          '501-1000',
          '1000+',
        ]),
        founded_year: faker.date.past({ years: 30 }).getFullYear(),
        description: faker.company.catchPhrase(),
        linkedin_url: `https://linkedin.com/company/${companyName.toLowerCase().replace(/\s+/g, '-')}`,
        twitter_handle: `@${companyName.toLowerCase().replace(/\s+/g, '')}`,
        location: faker.location.city(),
        ...options.overrides,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Create a Meeting entity
   */
  static createMeeting(options: EntityFactoryOptions = {}): Partial<Entity> {
    const startDate = faker.date.future();
    const endDate = new Date(startDate.getTime() + 60 * 60 * 1000); // 1 hour later

    return {
      type: 'Meeting',
      properties: {
        title: faker.lorem.words(3),
        description: faker.lorem.paragraph(),
        start_time: startDate.toISOString(),
        end_time: endDate.toISOString(),
        location: faker.helpers.arrayElement([
          faker.location.city(),
          'Zoom',
          'Google Meet',
          'Microsoft Teams',
        ]),
        status: faker.helpers.arrayElement([
          'scheduled',
          'completed',
          'cancelled',
        ]),
        notes: faker.lorem.paragraph(),
        ...options.overrides,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Create a Note entity
   */
  static createNote(options: EntityFactoryOptions = {}): Partial<Entity> {
    return {
      type: 'Note',
      properties: {
        title: faker.lorem.words(5),
        content: faker.lorem.paragraphs(3),
        tags: faker.helpers.arrayElements(
          ['important', 'follow-up', 'personal', 'work', 'project'],
          { min: 0, max: 3 }
        ),
        is_pinned: faker.datatype.boolean({ probability: 0.2 }),
        ...options.overrides,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Create a Tag entity
   */
  static createTag(options: EntityFactoryOptions = {}): Partial<Entity> {
    return {
      type: 'Tag',
      properties: {
        name: faker.lorem.word(),
        color: faker.color.rgb(),
        description: faker.lorem.sentence(),
        ...options.overrides,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Create a Task entity
   */
  static createTask(options: EntityFactoryOptions = {}): Partial<Entity> {
    return {
      type: 'Task',
      properties: {
        title: faker.lorem.words(5),
        description: faker.lorem.paragraph(),
        status: faker.helpers.arrayElement([
          'todo',
          'in_progress',
          'done',
          'cancelled',
        ]),
        priority: faker.helpers.arrayElement([
          'low',
          'medium',
          'high',
          'urgent',
        ]),
        due_date: faker.date.future().toISOString(),
        completed_at: null,
        ...options.overrides,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Create an Address entity
   */
  static createAddress(options: EntityFactoryOptions = {}): Partial<Entity> {
    return {
      type: 'Address',
      properties: {
        street: faker.location.streetAddress(),
        city: faker.location.city(),
        state: faker.location.state(),
        postal_code: faker.location.zipCode(),
        country: faker.location.country(),
        country_code: faker.location.countryCode(),
        is_primary: false,
        type: faker.helpers.arrayElement(['home', 'work', 'other']),
        ...options.overrides,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Create a SocialProfile entity
   */
  static createSocialProfile(
    options: EntityFactoryOptions = {}
  ): Partial<Entity> {
    const username = faker.internet.username();

    return {
      type: 'SocialProfile',
      properties: {
        platform: faker.helpers.arrayElement([
          'linkedin',
          'twitter',
          'github',
          'facebook',
          'instagram',
        ]),
        username,
        url: `https://example.com/${username}`,
        is_verified: faker.datatype.boolean(),
        follower_count: faker.number.int({ min: 0, max: 10000 }),
        ...options.overrides,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Generate a batch of entities of the same type
   *
   * @example
   * ```typescript
   * const contacts = EntityFactory.createBatch('Contact', 10);
   * ```
   */
  static createBatch<T extends EntityType>(
    entityType: T,
    count: number,
    options: EntityFactoryOptions = {}
  ): Array<Partial<Entity>> {
    const factoryMethod = this.getFactoryMethod(entityType);
    return Array(count)
      .fill(null)
      .map(() => factoryMethod(options));
  }

  /**
   * Create a random entity of any type
   */
  static createRandom(options: EntityFactoryOptions = {}): Partial<Entity> {
    const entityTypes: EntityType[] = [
      'Contact',
      'Email',
      'Phone',
      'Company',
      'Meeting',
      'Note',
      'Tag',
      'Task',
      'Address',
      'SocialProfile',
    ];

    const randomType = faker.helpers.arrayElement(entityTypes);
    const factoryMethod = this.getFactoryMethod(randomType);
    return factoryMethod(options);
  }

  /**
   * Get factory method for entity type
   */
  private static getFactoryMethod(
    entityType: EntityType
  ): (options: EntityFactoryOptions) => Partial<Entity> {
    const methods: Record<
      string,
      (options: EntityFactoryOptions) => Partial<Entity>
    > = {
      Contact: this.createContact,
      Email: this.createEmail,
      Phone: this.createPhone,
      Company: this.createCompany,
      Meeting: this.createMeeting,
      Note: this.createNote,
      Tag: this.createTag,
      Task: this.createTask,
      Address: this.createAddress,
      SocialProfile: this.createSocialProfile,
    };

    const method = methods[entityType];
    if (!method) {
      throw new Error(`No factory method for entity type: ${entityType}`);
    }

    return method.bind(this);
  }
}

/**
 * Quick helper functions for common test scenarios
 */

/**
 * Create a contact with minimal required fields
 */
export function createMinimalContact(): Partial<Entity> {
  return {
    type: 'Contact',
    properties: {
      first_name: faker.person.firstName(),
      last_name: faker.person.lastName(),
    },
  };
}

/**
 * Create a company with minimal required fields
 */
export function createMinimalCompany(): Partial<Entity> {
  return {
    type: 'Company',
    properties: {
      name: faker.company.name(),
    },
  };
}

/**
 * Create entities for duplicate detection testing
 * Returns two entities with similar but not identical data
 */
export function createDuplicatePair(): [Partial<Entity>, Partial<Entity>] {
  const firstName = faker.person.firstName();
  const lastName = faker.person.lastName();
  const email = faker.internet.email({ firstName, lastName });

  const entity1 = EntityFactory.createContact({
    overrides: {
      first_name: firstName,
      last_name: lastName,
      email,
    },
  });

  // Create near-duplicate with slight variations
  const entity2 = EntityFactory.createContact({
    overrides: {
      first_name: firstName,
      last_name: lastName + 'e', // Typo
      email: email.toLowerCase(),
    },
  });

  return [entity1, entity2];
}

/**
 * Create entities for fuzzy matching testing
 * Returns two entities with intentional typos/variations
 */
export function createFuzzyMatchPair(): [Partial<Entity>, Partial<Entity>] {
  const entity1 = EntityFactory.createContact({
    overrides: {
      first_name: 'John',
      last_name: 'Smith',
      email: 'john.smith@example.com',
    },
  });

  const entity2 = EntityFactory.createContact({
    overrides: {
      first_name: 'Jon', // Typo
      last_name: 'Smyth', // Alternative spelling
      email: 'johnsmith@example.com', // Missing dot
    },
  });

  return [entity1, entity2];
}
