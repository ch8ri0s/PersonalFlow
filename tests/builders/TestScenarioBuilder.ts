/**
 * TestScenarioBuilder - Orchestrates complex test scenarios
 *
 * Provides fluent API for building complete test scenarios involving
 * multiple entities, relationships, and workflow states. Designed to
 * work with both mock services and real SQLite databases.
 *
 * @example
 * // Create deduplication scenario
 * const scenario = await new TestScenarioBuilder(db)
 *   .withContact('john', { first_name: 'John', last_name: 'Doe', email: 'john@example.com' })
 *   .withContact('duplicate', { first_name: 'John', last_name: 'Doe', email: 'john@example.com' })
 *   .withCompany('acme', { name: 'Acme Corp' })
 *   .linkContactToCompany('john', 'acme', { position: 'Engineer' })
 *   .build();
 *
 * @example
 * // Create import scenario
 * const scenario = await new TestScenarioBuilder(db)
 *   .withBulkContacts(100)
 *   .withDuplicatesAt([10, 20, 30])
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type Database from 'better-sqlite3';
import type { EntityType, CreateEntityOptions, Entity } from '../../src/services/kg/EntityServiceFacade';
import type { CreateRelationOptions, Relation, RelationType } from '../../src/services/kg/RelationshipService.types';

/**
 * Scenario entity with alias for easy reference
 */
export interface ScenarioEntity {
  alias: string;
  id: string;
  type: EntityType;
  data: Record<string, any>;
  created?: boolean;
}

/**
 * Scenario relation definition
 */
export interface ScenarioRelation {
  fromAlias: string;
  toAlias: string;
  type: RelationType | string;
  properties?: Record<string, any>;
  id?: string;
  created?: boolean;
}

/**
 * Built scenario with all entities and relations
 */
export interface BuiltScenario {
  entities: Map<string, ScenarioEntity>;
  relations: ScenarioRelation[];
  getEntity: (alias: string) => ScenarioEntity;
  getEntityId: (alias: string) => string;
  getAllContacts: () => ScenarioEntity[];
  getAllCompanies: () => ScenarioEntity[];
  getDuplicatePairs: () => Array<[ScenarioEntity, ScenarioEntity]>;
  stats: {
    contactCount: number;
    companyCount: number;
    emailCount: number;
    phoneCount: number;
    relationCount: number;
    duplicatePairCount: number;
  };
}

/**
 * Mock service interface for when not using real database
 */
export interface MockServiceProvider {
  entityService?: {
    createEntity: (type: EntityType, data: Record<string, any>, options?: any) => Promise<{ success: boolean; data?: Entity; error?: string }>;
  };
  relationshipService?: {
    createRelation: (fromId: string, toId: string, type: string, properties?: Record<string, any>) => Promise<{ success: boolean; data?: Relation; error?: string }>;
  };
}

export class TestScenarioBuilder {
  private entities: Map<string, ScenarioEntity> = new Map();
  private relations: ScenarioRelation[] = [];
  private duplicatePairs: Array<[string, string]> = [];
  private db?: Database;
  private mockServices?: MockServiceProvider;
  private bulkConfig?: {
    count: number;
    duplicateIndices: number[];
    prefix?: string;
  };

  constructor(dbOrMocks?: Database | MockServiceProvider) {
    if (dbOrMocks && 'prepare' in dbOrMocks) {
      this.db = dbOrMocks;
    } else if (dbOrMocks) {
      this.mockServices = dbOrMocks;
    }
  }

  /**
   * Add a contact entity with an alias
   */
  withContact(alias: string, data: Partial<{
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    bio: string;
    job_title: string;
    linkedin_url: string;
    city: string;
    country: string;
    company_id: string;
  }>): this {
    const id = uuidv4();
    this.entities.set(alias, {
      alias,
      id,
      type: 'Contact',
      data: {
        first_name: data.first_name || 'Test',
        last_name: data.last_name || 'Contact',
        ...data,
      },
    });
    return this;
  }

  /**
   * Add a company entity with an alias
   */
  withCompany(alias: string, data: Partial<{
    name: string;
    industry: string;
    size: string;
    website: string;
    description: string;
    employee_count: number;
  }>): this {
    const id = uuidv4();
    this.entities.set(alias, {
      alias,
      id,
      type: 'Company',
      data: {
        name: data.name || 'Test Company',
        ...data,
      },
    });
    return this;
  }

  /**
   * Add an email entity with an alias
   */
  withEmail(alias: string, data: Partial<{
    address: string;
    type: 'work' | 'personal' | 'other';
    is_primary: boolean;
    is_verified: boolean;
    label: string;
  }>): this {
    const id = uuidv4();
    this.entities.set(alias, {
      alias,
      id,
      type: 'Email',
      data: {
        address: data.address || 'test@example.com',
        type: data.type || 'work',
        ...data,
      },
    });
    return this;
  }

  /**
   * Add a phone entity with an alias
   */
  withPhone(alias: string, data: Partial<{
    number: string;
    type: 'mobile' | 'work' | 'home' | 'other';
    country_code: string;
    is_primary: boolean;
    formatted_number: string;
  }>): this {
    const id = uuidv4();
    this.entities.set(alias, {
      alias,
      id,
      type: 'Phone',
      data: {
        number: data.number || '+1234567890',
        type: data.type || 'mobile',
        ...data,
      },
    });
    return this;
  }

  /**
   * Add a tag entity with an alias
   */
  withTag(alias: string, data: Partial<{
    name: string;
    color: string;
    category: string;
    description: string;
  }>): this {
    const id = uuidv4();
    this.entities.set(alias, {
      alias,
      id,
      type: 'Tag',
      data: {
        name: data.name || 'Test Tag',
        ...data,
      },
    });
    return this;
  }

  /**
   * Add a meeting entity with an alias
   */
  withMeeting(alias: string, data: Partial<{
    title: string;
    start_time: string;
    end_time: string;
    location: string;
    status: 'scheduled' | 'completed' | 'cancelled';
    notes: string;
  }>): this {
    const id = uuidv4();
    this.entities.set(alias, {
      alias,
      id,
      type: 'Meeting',
      data: {
        title: data.title || 'Test Meeting',
        start_time: data.start_time || new Date().toISOString(),
        ...data,
      },
    });
    return this;
  }

  /**
   * Add a generic entity with an alias
   */
  withEntity(alias: string, type: EntityType, data: Record<string, any>): this {
    const id = uuidv4();
    this.entities.set(alias, {
      alias,
      id,
      type,
      data,
    });
    return this;
  }

  /**
   * Link a contact to an email
   */
  linkContactToEmail(contactAlias: string, emailAlias: string, properties?: {
    is_primary?: boolean;
  }): this {
    this.relations.push({
      fromAlias: contactAlias,
      toAlias: emailAlias,
      type: 'has_email',
      properties,
    });
    return this;
  }

  /**
   * Link a contact to a phone
   */
  linkContactToPhone(contactAlias: string, phoneAlias: string, properties?: {
    is_primary?: boolean;
    phone_type?: string;
  }): this {
    this.relations.push({
      fromAlias: contactAlias,
      toAlias: phoneAlias,
      type: 'has_phone',
      properties,
    });
    return this;
  }

  /**
   * Link a contact to a company
   */
  linkContactToCompany(contactAlias: string, companyAlias: string, properties?: {
    position?: string;
    is_current?: boolean;
    start_date?: string;
    end_date?: string;
  }): this {
    this.relations.push({
      fromAlias: contactAlias,
      toAlias: companyAlias,
      type: 'works_at',
      properties: {
        is_current: properties?.is_current ?? true,
        ...properties,
      },
    });
    return this;
  }

  /**
   * Link a contact to a tag
   */
  linkContactToTag(contactAlias: string, tagAlias: string): this {
    this.relations.push({
      fromAlias: contactAlias,
      toAlias: tagAlias,
      type: 'tagged_with',
    });
    return this;
  }

  /**
   * Link a contact to a meeting
   */
  linkContactToMeeting(contactAlias: string, meetingAlias: string, properties?: {
    role?: 'organizer' | 'attendee' | 'optional';
    response?: 'accepted' | 'declined' | 'tentative';
  }): this {
    this.relations.push({
      fromAlias: contactAlias,
      toAlias: meetingAlias,
      type: 'participated_in',
      properties,
    });
    return this;
  }

  /**
   * Add a generic relation
   */
  withRelation(fromAlias: string, toAlias: string, type: RelationType | string, properties?: Record<string, any>): this {
    this.relations.push({
      fromAlias,
      toAlias,
      type,
      properties,
    });
    return this;
  }

  /**
   * Mark two contacts as duplicates
   */
  markAsDuplicates(alias1: string, alias2: string): this {
    this.duplicatePairs.push([alias1, alias2]);
    return this;
  }

  /**
   * Add bulk contacts with sequential naming
   */
  withBulkContacts(count: number, options?: {
    prefix?: string;
    startIndex?: number;
    emailDomain?: string;
  }): this {
    const prefix = options?.prefix || 'bulk';
    const startIndex = options?.startIndex || 0;
    const emailDomain = options?.emailDomain || 'example.com';

    for (let i = startIndex; i < startIndex + count; i++) {
      this.withContact(`${prefix}_${i}`, {
        first_name: `${prefix}${i}`,
        last_name: 'Contact',
        email: `${prefix}${i}@${emailDomain}`,
      });
    }

    this.bulkConfig = {
      count,
      duplicateIndices: [],
      prefix,
    };

    return this;
  }

  /**
   * Create duplicate contacts at specific indices in bulk set
   */
  withDuplicatesAt(indices: number[]): this {
    if (!this.bulkConfig) {
      throw new Error('Call withBulkContacts before withDuplicatesAt');
    }

    const prefix = this.bulkConfig.prefix || 'bulk';

    indices.forEach(index => {
      if (index >= this.bulkConfig!.count) {
        throw new Error(`Duplicate index ${index} exceeds bulk count ${this.bulkConfig!.count}`);
      }

      const originalAlias = `${prefix}_${index}`;
      const duplicateAlias = `${prefix}_${index}_dup`;
      const original = this.entities.get(originalAlias);

      if (original) {
        // Create duplicate with same identifying data
        this.withContact(duplicateAlias, {
          first_name: original.data.first_name,
          last_name: original.data.last_name,
          email: original.data.email,
        });
        this.markAsDuplicates(originalAlias, duplicateAlias);
      }
    });

    this.bulkConfig.duplicateIndices = indices;
    return this;
  }

  /**
   * Create a complete contact scenario with email, phone, and company
   */
  withCompleteContact(alias: string, data: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    company_name: string;
    job_title?: string;
  }): this {
    const emailAlias = `${alias}_email`;
    const phoneAlias = `${alias}_phone`;
    const companyAlias = `${alias}_company`;

    this.withContact(alias, {
      first_name: data.first_name,
      last_name: data.last_name,
      job_title: data.job_title,
    });

    this.withEmail(emailAlias, {
      address: data.email,
      type: 'work',
      is_primary: true,
    });

    this.withPhone(phoneAlias, {
      number: data.phone,
      type: 'mobile',
      is_primary: true,
    });

    this.withCompany(companyAlias, {
      name: data.company_name,
    });

    this.linkContactToEmail(alias, emailAlias, { is_primary: true });
    this.linkContactToPhone(alias, phoneAlias, { is_primary: true });
    this.linkContactToCompany(alias, companyAlias, {
      position: data.job_title,
      is_current: true,
    });

    return this;
  }

  /**
   * Create a merge conflict scenario (two contacts with overlapping but different data)
   */
  withMergeConflictScenario(alias: string, options?: {
    conflictFields?: ('phone' | 'email' | 'company' | 'job_title')[];
  }): this {
    const conflicts = options?.conflictFields || ['phone', 'email'];

    // Primary contact
    this.withContact(`${alias}_primary`, {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@primary.com',
      phone: '+1111111111',
      job_title: 'Senior Engineer',
    });

    // Secondary contact with conflicts
    this.withContact(`${alias}_secondary`, {
      first_name: 'John',
      last_name: 'Doe',
      email: conflicts.includes('email') ? 'john@secondary.com' : 'john@primary.com',
      phone: conflicts.includes('phone') ? '+2222222222' : '+1111111111',
      job_title: conflicts.includes('job_title') ? 'Lead Engineer' : 'Senior Engineer',
    });

    // Create associated entities for more complex merges
    if (conflicts.includes('email')) {
      this.withEmail(`${alias}_primary_email`, { address: 'john@primary.com' });
      this.withEmail(`${alias}_secondary_email`, { address: 'john@secondary.com' });
      this.linkContactToEmail(`${alias}_primary`, `${alias}_primary_email`, { is_primary: true });
      this.linkContactToEmail(`${alias}_secondary`, `${alias}_secondary_email`, { is_primary: true });
    }

    if (conflicts.includes('company')) {
      this.withCompany(`${alias}_company_a`, { name: 'Company A' });
      this.withCompany(`${alias}_company_b`, { name: 'Company B' });
      this.linkContactToCompany(`${alias}_primary`, `${alias}_company_a`, { position: 'Engineer', is_current: true });
      this.linkContactToCompany(`${alias}_secondary`, `${alias}_company_b`, { position: 'Lead', is_current: true });
    }

    this.markAsDuplicates(`${alias}_primary`, `${alias}_secondary`);

    return this;
  }

  /**
   * Build the scenario (optionally persisting to database)
   */
  async build(options?: { persist?: boolean }): Promise<BuiltScenario> {
    const persist = options?.persist ?? false;

    if (persist && this.db) {
      await this.persistToDatabase();
    } else if (persist && this.mockServices) {
      await this.persistToMocks();
    }

    return {
      entities: this.entities,
      relations: this.relations,
      getEntity: (alias: string) => {
        const entity = this.entities.get(alias);
        if (!entity) {
          throw new Error(`Entity with alias '${alias}' not found`);
        }
        return entity;
      },
      getEntityId: (alias: string) => {
        const entity = this.entities.get(alias);
        if (!entity) {
          throw new Error(`Entity with alias '${alias}' not found`);
        }
        return entity.id;
      },
      getAllContacts: () => {
        return Array.from(this.entities.values()).filter(e => e.type === 'Contact');
      },
      getAllCompanies: () => {
        return Array.from(this.entities.values()).filter(e => e.type === 'Company');
      },
      getDuplicatePairs: () => {
        return this.duplicatePairs.map(([alias1, alias2]) => [
          this.entities.get(alias1)!,
          this.entities.get(alias2)!,
        ]);
      },
      stats: {
        contactCount: Array.from(this.entities.values()).filter(e => e.type === 'Contact').length,
        companyCount: Array.from(this.entities.values()).filter(e => e.type === 'Company').length,
        emailCount: Array.from(this.entities.values()).filter(e => e.type === 'Email').length,
        phoneCount: Array.from(this.entities.values()).filter(e => e.type === 'Phone').length,
        relationCount: this.relations.length,
        duplicatePairCount: this.duplicatePairs.length,
      },
    };
  }

  /**
   * Persist entities and relations to real SQLite database
   */
  private async persistToDatabase(): Promise<void> {
    if (!this.db) return;

    const now = new Date().toISOString();

    // Insert all entities
    const insertEntity = this.db.prepare(`
      INSERT INTO entities (id, type, name, properties, confidence, source, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const entity of this.entities.values()) {
      const name = this.getEntityName(entity);
      insertEntity.run(
        entity.id,
        entity.type,
        name,
        JSON.stringify(entity.data),
        1.0,
        'test_scenario',
        now,
        now
      );
      entity.created = true;
    }

    // Insert all relations
    const insertRelation = this.db.prepare(`
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, strength, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const relation of this.relations) {
      const fromEntity = this.entities.get(relation.fromAlias);
      const toEntity = this.entities.get(relation.toAlias);

      if (fromEntity && toEntity) {
        relation.id = uuidv4();
        insertRelation.run(
          relation.id,
          fromEntity.id,
          toEntity.id,
          relation.type,
          JSON.stringify(relation.properties || {}),
          1.0,
          now,
          now
        );
        relation.created = true;
      }
    }
  }

  /**
   * Persist entities and relations to mock services
   */
  private async persistToMocks(): Promise<void> {
    if (!this.mockServices?.entityService) return;

    // Create all entities via mock service
    for (const entity of this.entities.values()) {
      const result = await this.mockServices.entityService.createEntity(
        entity.type,
        entity.data
      );
      if (result.success && result.data) {
        entity.id = result.data.id;
        entity.created = true;
      }
    }

    // Create all relations via mock service
    if (this.mockServices.relationshipService) {
      for (const relation of this.relations) {
        const fromEntity = this.entities.get(relation.fromAlias);
        const toEntity = this.entities.get(relation.toAlias);

        if (fromEntity && toEntity) {
          const result = await this.mockServices.relationshipService.createRelation(
            fromEntity.id,
            toEntity.id,
            relation.type,
            relation.properties
          );
          if (result.success && result.data) {
            relation.id = result.data.id;
            relation.created = true;
          }
        }
      }
    }
  }

  /**
   * Get display name for an entity based on its type and data
   */
  private getEntityName(entity: ScenarioEntity): string {
    switch (entity.type) {
      case 'Contact':
        return `${entity.data.first_name || ''} ${entity.data.last_name || ''}`.trim() || 'Unknown Contact';
      case 'Company':
        return entity.data.name || 'Unknown Company';
      case 'Email':
        return entity.data.address || 'Unknown Email';
      case 'Phone':
        return entity.data.number || 'Unknown Phone';
      case 'Tag':
        return entity.data.name || 'Unknown Tag';
      case 'Meeting':
        return entity.data.title || 'Unknown Meeting';
      default:
        return entity.data.name || `${entity.type}-${entity.id.slice(0, 8)}`;
    }
  }

  /**
   * Convert scenario to BulkImportItems for use with BulkImportService
   */
  toBulkImportItems(): Array<{
    entity_type: EntityType;
    data: Record<string, any>;
    external_id?: string;
  }> {
    return Array.from(this.entities.values()).map(entity => ({
      entity_type: entity.type,
      data: entity.data,
      external_id: entity.alias,
    }));
  }

  /**
   * Reset the builder for reuse
   */
  reset(): this {
    this.entities.clear();
    this.relations = [];
    this.duplicatePairs = [];
    this.bulkConfig = undefined;
    return this;
  }
}

/**
 * Preset scenarios for common test cases
 */
export const ScenarioPresets = {
  /**
   * Simple contact with all related entities
   */
  simpleContactWithRelations: () => new TestScenarioBuilder()
    .withCompleteContact('john', {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
      phone: '+1234567890',
      company_name: 'Acme Corp',
      job_title: 'Senior Engineer',
    }),

  /**
   * Two contacts that are duplicates
   */
  duplicateContacts: () => new TestScenarioBuilder()
    .withContact('original', {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
    })
    .withContact('duplicate', {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
    })
    .markAsDuplicates('original', 'duplicate'),

  /**
   * Contacts with merge conflicts
   */
  mergeConflict: () => new TestScenarioBuilder()
    .withMergeConflictScenario('conflict', {
      conflictFields: ['email', 'phone', 'company'],
    }),

  /**
   * Multiple contacts at same company
   */
  companyTeam: (companyName: string, teamSize: number) => {
    const builder = new TestScenarioBuilder()
      .withCompany('company', { name: companyName });

    for (let i = 0; i < teamSize; i++) {
      const alias = `team_member_${i}`;
      builder
        .withContact(alias, {
          first_name: `Team`,
          last_name: `Member${i}`,
          email: `team${i}@${companyName.toLowerCase().replace(/\s+/g, '')}.com`,
        })
        .linkContactToCompany(alias, 'company', { position: `Role ${i}`, is_current: true });
    }

    return builder;
  },

  /**
   * Large import scenario for stress testing
   */
  bulkImport: (count: number, duplicatePercentage: number = 10) => {
    const duplicateCount = Math.floor(count * (duplicatePercentage / 100));
    const duplicateIndices = Array.from(
      { length: duplicateCount },
      (_, i) => Math.floor((i / duplicateCount) * count)
    );

    return new TestScenarioBuilder()
      .withBulkContacts(count)
      .withDuplicatesAt(duplicateIndices);
  },

  /**
   * Meeting with multiple attendees
   */
  meetingWithAttendees: (attendeeCount: number) => {
    const builder = new TestScenarioBuilder()
      .withMeeting('meeting', {
        title: 'Team Meeting',
        status: 'scheduled',
      });

    for (let i = 0; i < attendeeCount; i++) {
      const alias = `attendee_${i}`;
      builder
        .withContact(alias, {
          first_name: `Attendee`,
          last_name: `${i}`,
        })
        .linkContactToMeeting(alias, 'meeting', {
          role: i === 0 ? 'organizer' : 'attendee',
          response: 'accepted',
        });
    }

    return builder;
  },

  /**
   * Contact network (contacts connected to each other)
   */
  contactNetwork: (size: number) => {
    const builder = new TestScenarioBuilder();

    // Create contacts
    for (let i = 0; i < size; i++) {
      builder.withContact(`contact_${i}`, {
        first_name: `Contact`,
        last_name: `${i}`,
        email: `contact${i}@network.com`,
      });
    }

    // Create connections (each contact knows the next 2)
    for (let i = 0; i < size; i++) {
      const nextIndex = (i + 1) % size;
      const nextNextIndex = (i + 2) % size;
      builder
        .withRelation(`contact_${i}`, `contact_${nextIndex}`, 'knows')
        .withRelation(`contact_${i}`, `contact_${nextNextIndex}`, 'knows');
    }

    return builder;
  },
};

export default TestScenarioBuilder;
