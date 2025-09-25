import { vi } from 'vitest';
import type { Entity, EntityType } from '../../src/services/kg/EntityService';
import type { Relation } from '../../src/services/kg/RelationshipService';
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
 * Mock database service for testing
 * Provides in-memory storage and query simulation
 */
export class MockKGDatabase {
  private entities = new Map<string, TestEntity>();
  private relations = new Map<string, TestRelation>();
  private counter = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.entities.clear();
    this.relations.clear();
    this.counter = 0;
    KGTestDataFactory.reset();
  }

  // Entity operations
  createEntity(entity: Omit<TestEntity, 'id'>): TestEntity {
    const id = entity.id || `entity-${++this.counter}`;
    const fullEntity: TestEntity = {
      id,
      confidence: 1.0,
      source: 'test',
      is_current: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ...entity,
    };

    this.entities.set(id, fullEntity);
    return fullEntity;
  }

  getEntity(id: string): TestEntity | null {
    return this.entities.get(id) || null;
  }

  updateEntity(id: string, updates: Partial<TestEntity>): TestEntity | null {
    const entity = this.entities.get(id);
    if (!entity) return null;

    const updated = {
      ...entity,
      ...updates,
      updated_at: new Date().toISOString(),
    };

    this.entities.set(id, updated);
    return updated;
  }

  deleteEntity(id: string): boolean {
    const entity = this.entities.get(id);
    if (!entity) return false;

    entity.is_current = false;
    entity.updated_at = new Date().toISOString();
    return true;
  }

  queryEntities(filters: {
    type?: EntityType;
    name?: string;
    properties?: Record<string, any>;
    is_current?: boolean;
    limit?: number;
    offset?: number;
  }): TestEntity[] {
    let results = Array.from(this.entities.values());

    // Apply filters
    if (filters.type) {
      results = results.filter((e) => e.type === filters.type);
    }

    if (filters.name) {
      results = results.filter((e) =>
        e.name.toLowerCase().includes(filters.name!.toLowerCase())
      );
    }

    if (filters.is_current !== undefined) {
      results = results.filter((e) => e.is_current === filters.is_current);
    } else {
      results = results.filter((e) => e.is_current === true);
    }

    if (filters.properties) {
      results = results.filter((e) => {
        return Object.entries(filters.properties!).every(([key, value]) => {
          return e.properties[key] === value;
        });
      });
    }

    // Sort by created_at descending
    results.sort(
      (a, b) =>
        new Date(b.created_at!).getTime() - new Date(a.created_at!).getTime()
    );

    // Apply pagination
    const offset = filters.offset || 0;
    const limit = filters.limit || results.length;
    return results.slice(offset, offset + limit);
  }

  // Relation operations
  createRelation(relation: Omit<TestRelation, 'id'>): TestRelation {
    const id = `relation-${++this.counter}`;
    const fullRelation: TestRelation = {
      id,
      strength: 1.0,
      confidence: 1.0,
      is_current: true,
      created_at: new Date().toISOString(),
      ...relation,
    };

    this.relations.set(id, fullRelation);
    return fullRelation;
  }

  getRelation(id: string): TestRelation | null {
    return this.relations.get(id) || null;
  }

  queryRelations(filters: {
    from_entity_id?: string;
    to_entity_id?: string;
    relation_type?: string;
    is_current?: boolean;
  }): TestRelation[] {
    let results = Array.from(this.relations.values());

    if (filters.from_entity_id) {
      results = results.filter(
        (r) => r.from_entity_id === filters.from_entity_id
      );
    }

    if (filters.to_entity_id) {
      results = results.filter((r) => r.to_entity_id === filters.to_entity_id);
    }

    if (filters.relation_type) {
      results = results.filter(
        (r) => r.relation_type === filters.relation_type
      );
    }

    if (filters.is_current !== undefined) {
      results = results.filter((r) => r.is_current === filters.is_current);
    } else {
      results = results.filter((r) => r.is_current === true);
    }

    return results.sort(
      (a, b) =>
        new Date(b.created_at!).getTime() - new Date(a.created_at!).getTime()
    );
  }

  getEntityRelations(
    entityId: string,
    direction: 'incoming' | 'outgoing' | 'both' = 'both'
  ): TestRelation[] {
    const relations = Array.from(this.relations.values());

    let filtered: TestRelation[] = [];

    if (direction === 'outgoing') {
      filtered = relations.filter((r) => r.from_entity_id === entityId);
    } else if (direction === 'incoming') {
      filtered = relations.filter((r) => r.to_entity_id === entityId);
    } else {
      filtered = relations.filter(
        (r) => r.from_entity_id === entityId || r.to_entity_id === entityId
      );
    }

    return filtered.filter((r) => r.is_current !== false);
  }

  // Utility methods
  getAllEntities(): TestEntity[] {
    return Array.from(this.entities.values());
  }

  getAllRelations(): TestRelation[] {
    return Array.from(this.relations.values());
  }

  getEntityCount(): number {
    return this.entities.size;
  }

  getRelationCount(): number {
    return this.relations.size;
  }
}

/**
 * Create a mock database service for testing KG services
 */
export function createMockKGDatabaseService(): {
  db: DatabaseService;
  mockDb: MockKGDatabase;
} {
  const mockDb = new MockKGDatabase();

  const db = {
    db: {
      prepare: vi.fn().mockImplementation((sql: string) => ({
        run: vi.fn().mockImplementation((...params: any[]) => {
          if (sql.includes('INSERT INTO entities')) {
            const [id, type, name, properties, confidence, source] = params;
            mockDb.createEntity({
              id,
              type,
              name,
              properties: JSON.parse(properties || '{}'),
              confidence,
              source,
            });
            return { changes: 1 };
          }

          if (sql.includes('INSERT INTO relations')) {
            const [id, fromId, toId, relationType, properties] = params;
            mockDb.createRelation({
              id,
              from_entity_id: fromId,
              to_entity_id: toId,
              relation_type: relationType,
              properties: JSON.parse(properties || '{}'),
            });
            return { changes: 1 };
          }

          if (sql.includes('UPDATE entities')) {
            const entityId = params[params.length - 1];
            const name = params[0];
            const properties = JSON.parse(params[1] || '{}');
            mockDb.updateEntity(entityId, { name, properties });
            return { changes: 1 };
          }

          return { changes: 0 };
        }),

        get: vi.fn().mockImplementation((id: string) => {
          if (sql.includes('entities')) {
            const entity = mockDb.getEntity(id);
            return entity
              ? {
                  ...entity,
                  properties: JSON.stringify(entity.properties),
                  is_current: entity.is_current ? 1 : 0,
                }
              : null;
          }

          if (sql.includes('relations')) {
            const relation = mockDb.getRelation(id);
            return relation
              ? {
                  ...relation,
                  properties: JSON.stringify(relation.properties || {}),
                  is_current: relation.is_current ? 1 : 0,
                }
              : null;
          }

          return null;
        }),

        all: vi.fn().mockImplementation((...params: any[]) => {
          if (sql.includes('SELECT * FROM entities')) {
            const filters: any = {};

            if (sql.includes('type = ?')) {
              filters.type = params[0];
            }

            if (sql.includes('name LIKE ?')) {
              const nameParam = params.find(
                (p) => typeof p === 'string' && p.includes('%')
              );
              if (nameParam) {
                filters.name = nameParam.replace(/%/g, '');
              }
            }

            const entities = mockDb.queryEntities(filters);
            return entities.map((e) => ({
              ...e,
              properties: JSON.stringify(e.properties),
              is_current: e.is_current ? 1 : 0,
              score: 10,
            }));
          }

          if (sql.includes('SELECT * FROM relations')) {
            const filters: any = {};

            if (sql.includes('from_entity_id = ?')) {
              filters.from_entity_id = params[0];
            }

            if (sql.includes('to_entity_id = ?')) {
              filters.to_entity_id = params[1] || params[0];
            }

            const relations = mockDb.queryRelations(filters);
            return relations.map((r) => ({
              ...r,
              properties: JSON.stringify(r.properties || {}),
              is_current: r.is_current ? 1 : 0,
            }));
          }

          return [];
        }),
      })),

      exec: vi.fn(),
      transaction: vi.fn((fn: Function) => fn()),
    },
    isConnected: vi.fn().mockReturnValue(true),
    initialize: vi.fn().mockResolvedValue(undefined),
  };

  return { db: db as any, mockDb };
}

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
