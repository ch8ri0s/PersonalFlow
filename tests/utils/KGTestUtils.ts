import { vi } from 'vitest';
import type { Entity, EntityType } from '../../src/services/kg/EntityServiceFacade';
import type { Relation } from '../../src/services/kg/RelationshipService.types';
import type { DatabaseService } from '../../src/types/services';

/**
 * Test utilities for Knowledge Graph testing
 * Provides consistent test data factories and mock database implementations
 */

export interface TestEntity {
  id: string;
  type: EntityType;
  name: string;
  properties: Record<string, any>;
  confidence?: number;
  source?: string;
  is_current?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface TestRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties?: Record<string, any>;
  strength?: number;
  confidence?: number;
  is_current?: boolean;
  created_at?: string;
}

/**
 * Test data factory for creating consistent test entities
 */
export class KGTestDataFactory {
  private static counter = 0;

  static createContact(
    overrides: Partial<TestEntity['properties']> = {}
  ): TestEntity {
    const id = `contact-${++this.counter}`;
    return {
      id,
      type: 'Contact',
      name: `${overrides.first_name || 'Test'} ${overrides.last_name || 'Contact'}`,
      properties: {
        first_name: 'Test',
        last_name: 'Contact',
        email: `test${this.counter}@example.com`,
        phone: `+123456789${this.counter}`,
        ...overrides,
      },
      confidence: 1.0,
      source: 'test',
      is_current: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  static createCompany(
    overrides: Partial<TestEntity['properties']> = {}
  ): TestEntity {
    const id = `company-${++this.counter}`;
    return {
      id,
      type: 'Company',
      name: overrides.name || `Test Company ${this.counter}`,
      properties: {
        name: `Test Company ${this.counter}`,
        industry: 'Technology',
        size: 'medium',
        website: `https://company${this.counter}.com`,
        ...overrides,
      },
      confidence: 1.0,
      source: 'test',
      is_current: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  static createEmail(
    overrides: Partial<TestEntity['properties']> = {}
  ): TestEntity {
    const id = `email-${++this.counter}`;
    const address = overrides.address || `email${this.counter}@example.com`;
    return {
      id,
      type: 'Email',
      name: address,
      properties: {
        address,
        type: 'work',
        verified: true,
        ...overrides,
      },
      confidence: 1.0,
      source: 'test',
      is_current: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  static createPhone(
    overrides: Partial<TestEntity['properties']> = {}
  ): TestEntity {
    const id = `phone-${++this.counter}`;
    const number = overrides.number || `+123456789${this.counter}`;
    return {
      id,
      type: 'Phone',
      name: number,
      properties: {
        number,
        type: 'mobile',
        country_code: '+1',
        ...overrides,
      },
      confidence: 1.0,
      source: 'test',
      is_current: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  static createTag(
    overrides: Partial<TestEntity['properties']> = {}
  ): TestEntity {
    const id = `tag-${++this.counter}`;
    const name = overrides.name || `Tag ${this.counter}`;
    return {
      id,
      type: 'Tag',
      name,
      properties: {
        name,
        color: 'blue',
        description: `Test tag ${this.counter}`,
        ...overrides,
      },
      confidence: 1.0,
      source: 'test',
      is_current: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  static createRelation(
    fromId: string,
    toId: string,
    type: string,
    overrides: Partial<TestRelation> = {}
  ): TestRelation {
    const id = `rel-${++this.counter}`;
    return {
      id,
      from_entity_id: fromId,
      to_entity_id: toId,
      relation_type: type,
      properties: {},
      strength: 1.0,
      confidence: 1.0,
      is_current: true,
      created_at: new Date().toISOString(),
      ...overrides,
    };
  }

  static createBatchContacts(count: number): TestEntity[] {
    return Array.from({ length: count }, (_, i) =>
      this.createContact({
        first_name: `Contact${i}`,
        last_name: 'Batch',
        email: `contact${i}@batch.com`,
      })
    );
  }

  static createCompleteContactWithRelations(): {
    contact: TestEntity;
    email: TestEntity;
    phone: TestEntity;
    company: TestEntity;
    relations: TestRelation[];
  } {
    const contact = this.createContact({
      first_name: 'Complete',
      last_name: 'Contact',
      company: 'Test Company',
      title: 'Software Engineer',
    });

    const email = this.createEmail({
      address: contact.properties.email,
    });

    const phone = this.createPhone({
      number: contact.properties.phone,
    });

    const company = this.createCompany({
      name: contact.properties.company,
    });

    const relations = [
      this.createRelation(contact.id, email.id, 'has_email', {
        properties: { is_primary: true },
      }),
      this.createRelation(contact.id, phone.id, 'has_phone', {
        properties: { phone_type: 'mobile' },
      }),
      this.createRelation(contact.id, company.id, 'works_at', {
        properties: { role: contact.properties.title },
      }),
    ];

    return { contact, email, phone, company, relations };
  }

  static reset(): void {
    this.counter = 0;
  }
}

/**
 * DEPRECATED: Use createMockDatabase from tests/helpers/mockDatabase.ts instead
 * or real SQLite :memory: databases for integration tests.
 *
 * This section was removed as part of mock consolidation cleanup.
 * See tests/README.md for current mocking guidance.
 */

/**
 * Test assertion helpers
 */
export class KGTestAssertions {
  static expectValidEntity(entity: any): void {
    expect(entity).toBeDefined();
    expect(entity.id).toBeDefined();
    expect(entity.type).toBeDefined();
    expect(entity.name).toBeDefined();
    expect(entity.properties).toBeDefined();
    expect(typeof entity.properties).toBe('object');
  }

  static expectValidRelation(relation: any): void {
    expect(relation).toBeDefined();
    expect(relation.id).toBeDefined();
    expect(relation.from_entity_id).toBeDefined();
    expect(relation.to_entity_id).toBeDefined();
    expect(relation.relation_type).toBeDefined();
  }

  static expectServiceResult(result: any, shouldSucceed: boolean = true): void {
    expect(result).toBeDefined();
    expect(result.success).toBe(shouldSucceed);

    if (shouldSucceed) {
      expect(result.data).toBeDefined();
      expect(result.error).toBeUndefined();
    } else {
      expect(result.error).toBeDefined();
    }
  }

  static expectEntityMatchesData(
    entity: any,
    expectedData: Record<string, any>
  ): void {
    this.expectValidEntity(entity);

    Object.entries(expectedData).forEach(([key, value]) => {
      if (entity.properties[key] !== undefined) {
        expect(entity.properties[key]).toBe(value);
      }
    });
  }

  static expectRelationConnects(
    relation: any,
    fromId: string,
    toId: string,
    type: string
  ): void {
    this.expectValidRelation(relation);
    expect(relation.from_entity_id).toBe(fromId);
    expect(relation.to_entity_id).toBe(toId);
    expect(relation.relation_type).toBe(type);
  }
}

/**
 * Performance test helpers
 */
export class KGPerformanceTestUtils {
  static async measureTime<T>(
    operation: () => Promise<T>
  ): Promise<{ result: T; time: number }> {
    const start = Date.now();
    const result = await operation();
    const time = Date.now() - start;
    return { result, time };
  }

  static expectTimeWithin(
    actualTime: number,
    maxTime: number,
    operation: string
  ): void {
    expect(actualTime).toBeLessThan(maxTime);
    console.log(
      `${operation} completed in ${actualTime}ms (max: ${maxTime}ms)`
    );
  }

  static async createLargeDataset(
    mockDb: MockKGDatabase,
    entityCount: number,
    relationCount: number
  ): Promise<{ entities: TestEntity[]; relations: TestRelation[] }> {
    const entities: TestEntity[] = [];
    const relations: TestRelation[] = [];

    // Create entities
    for (let i = 0; i < entityCount; i++) {
      const entity = mockDb.createEntity({
        type: 'Contact',
        name: `Performance Contact ${i}`,
        properties: {
          first_name: `Contact${i}`,
          last_name: 'Performance',
          email: `perf${i}@example.com`,
        },
      });
      entities.push(entity);
    }

    // Create relations
    for (let i = 0; i < relationCount && i < entityCount - 1; i++) {
      const relation = mockDb.createRelation({
        from_entity_id: entities[i].id,
        to_entity_id: entities[i + 1].id,
        relation_type: 'related_to',
        properties: { performance_test: true },
      });
      relations.push(relation);
    }

    return { entities, relations };
  }
}

/**
 * Integration test helpers
 */
export class KGIntegrationTestUtils {
  static createCompleteTestScenario(mockDb: MockKGDatabase): {
    contact: TestEntity;
    company: TestEntity;
    email: TestEntity;
    phone: TestEntity;
    tag: TestEntity;
    relations: TestRelation[];
  } {
    // Create entities
    const contact = mockDb.createEntity(
      KGTestDataFactory.createContact({
        first_name: 'Integration',
        last_name: 'Test',
        company: 'Test Corp',
        title: 'Senior Developer',
      })
    );

    const company = mockDb.createEntity(
      KGTestDataFactory.createCompany({
        name: 'Test Corp',
        industry: 'Software',
      })
    );

    const email = mockDb.createEntity(
      KGTestDataFactory.createEmail({
        address: contact.properties.email,
      })
    );

    const phone = mockDb.createEntity(
      KGTestDataFactory.createPhone({
        number: contact.properties.phone,
      })
    );

    const tag = mockDb.createEntity(
      KGTestDataFactory.createTag({
        name: 'Senior',
        color: 'blue',
      })
    );

    // Create relations
    const relations = [
      mockDb.createRelation({
        from_entity_id: contact.id,
        to_entity_id: email.id,
        relation_type: 'has_email',
        properties: { is_primary: true },
      }),
      mockDb.createRelation({
        from_entity_id: contact.id,
        to_entity_id: phone.id,
        relation_type: 'has_phone',
        properties: { phone_type: 'mobile' },
      }),
      mockDb.createRelation({
        from_entity_id: contact.id,
        to_entity_id: company.id,
        relation_type: 'works_at',
        properties: { role: contact.properties.title },
      }),
      mockDb.createRelation({
        from_entity_id: contact.id,
        to_entity_id: tag.id,
        relation_type: 'tagged_with',
        properties: { assigned_by: 'system' },
      }),
    ];

    return { contact, company, email, phone, tag, relations };
  }

  static validateCompleteScenario(
    scenario: ReturnType<
      typeof KGIntegrationTestUtils.createCompleteTestScenario
    >,
    mockDb: MockKGDatabase
  ): void {
    // Verify all entities exist
    expect(mockDb.getEntity(scenario.contact.id)).toBeTruthy();
    expect(mockDb.getEntity(scenario.company.id)).toBeTruthy();
    expect(mockDb.getEntity(scenario.email.id)).toBeTruthy();
    expect(mockDb.getEntity(scenario.phone.id)).toBeTruthy();
    expect(mockDb.getEntity(scenario.tag.id)).toBeTruthy();

    // Verify all relations exist
    scenario.relations.forEach((relation) => {
      expect(mockDb.getRelation(relation.id)).toBeTruthy();
    });

    // Verify network connectivity
    const contactRelations = mockDb.getEntityRelations(scenario.contact.id);
    expect(contactRelations.length).toBe(4);

    // Verify specific relation types
    const relationTypes = contactRelations.map((r) => r.relation_type);
    expect(relationTypes).toContain('has_email');
    expect(relationTypes).toContain('has_phone');
    expect(relationTypes).toContain('works_at');
    expect(relationTypes).toContain('tagged_with');
  }
}
