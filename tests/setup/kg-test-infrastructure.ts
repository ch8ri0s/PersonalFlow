import { vi } from 'vitest';
import type { DatabaseService } from '../../src/types/services';

/**
 * Knowledge Graph Test Infrastructure
 *
 * Provides reusable test utilities, mock factories, and performance benchmarking
 * for PersonalFlow CRM's Knowledge Graph services
 */

// Performance tracking interface
export interface PerformanceMetrics {
  operations: Array<{
    type: string;
    sql?: string;
    duration: number;
    timestamp: number;
    args?: number;
    cached?: boolean;
  }>;
  totalTime: number;
  operationCounts: Record<string, number>;
  errorCounts: Record<string, number>;
  cacheHits: number;
  cacheMisses: number;
}

// Cache simulation interface
export interface CacheMetrics {
  size: number;
  hits: number;
  misses: number;
  evictions: number;
  hitRate: number;
}

/**
 * Mock Database Factory with Performance Tracking
 * Creates enhanced database mocks with built-in performance monitoring
 */
export class MockDatabaseFactory {
  static create(
    options: {
      enablePerformanceTracking?: boolean;
      enableCacheSimulation?: boolean;
      simulateLatency?: boolean;
      maxLatency?: number;
    } = {}
  ): { db: any; metrics: PerformanceMetrics; cache: CacheMetrics } {
    const {
      enablePerformanceTracking = true,
      enableCacheSimulation = false,
      simulateLatency = false,
      maxLatency = 5,
    } = options;

    const metrics: PerformanceMetrics = {
      operations: [],
      totalTime: 0,
      operationCounts: {},
      errorCounts: {},
      cacheHits: 0,
      cacheMisses: 0,
    };

    const cacheMetrics: CacheMetrics = {
      size: 0,
      hits: 0,
      misses: 0,
      evictions: 0,
      hitRate: 0,
    };

    const mockCache = new Map();

    const simulateDelay = async () => {
      if (simulateLatency) {
        const delay = Math.random() * maxLatency;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    };

    const trackOperation = (type: string, sql?: string, cached = false) => {
      if (!enablePerformanceTracking) return;

      const operation = {
        type,
        sql: sql?.substring(0, 50) + (sql && sql.length > 50 ? '...' : ''),
        duration: Math.random() * 10, // Simulated duration
        timestamp: Date.now(),
        cached,
      };

      metrics.operations.push(operation);
      metrics.totalTime += operation.duration;
      metrics.operationCounts[type] = (metrics.operationCounts[type] || 0) + 1;

      if (cached) {
        metrics.cacheHits++;
        cacheMetrics.hits++;
      } else {
        metrics.cacheMisses++;
        cacheMetrics.misses++;
      }

      // Update cache hit rate
      const totalCacheAttempts = cacheMetrics.hits + cacheMetrics.misses;
      cacheMetrics.hitRate =
        totalCacheAttempts > 0
          ? (cacheMetrics.hits / totalCacheAttempts) * 100
          : 0;
    };

    const mockDb = {
      db: {
        prepare: vi.fn().mockImplementation((sql: string) => ({
          run: vi.fn().mockImplementation(async (...args: any[]) => {
            await simulateDelay();
            trackOperation('run', sql);
            return { changes: 1, lastInsertRowid: Date.now() };
          }),

          get: vi.fn().mockImplementation(async (...args: any[]) => {
            await simulateDelay();

            if (enableCacheSimulation) {
              const cacheKey = sql + JSON.stringify(args);
              if (mockCache.has(cacheKey)) {
                trackOperation('get', sql, true);
                return mockCache.get(cacheKey);
              }
            }

            trackOperation('get', sql, false);
            return null;
          }),

          all: vi.fn().mockImplementation(async (...args: any[]) => {
            await simulateDelay();

            if (enableCacheSimulation) {
              const cacheKey = sql + JSON.stringify(args);
              if (mockCache.has(cacheKey)) {
                trackOperation('all', sql, true);
                return mockCache.get(cacheKey);
              }
            }

            trackOperation('all', sql, false);
            return [];
          }),

          finalize: vi.fn(),
        })),

        transaction: vi.fn().mockImplementation((fn: Function) => {
          return () => {
            trackOperation('transaction');
            try {
              return fn();
            } catch (error) {
              metrics.errorCounts.transaction =
                (metrics.errorCounts.transaction || 0) + 1;
              throw error;
            }
          };
        }),

        // Cache management methods
        mockCache,
        setCacheItem: (key: string, value: any) => {
          mockCache.set(key, value);
          cacheMetrics.size = mockCache.size;
        },
        clearCache: () => {
          mockCache.clear();
          cacheMetrics.size = 0;
        },

        pragma: vi.fn().mockReturnValue([]),
        exec: vi.fn(),
        close: vi.fn(),
      },

      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      shutdown: vi.fn().mockResolvedValue(undefined),
    };

    return { db: mockDb, metrics, cache: cacheMetrics };
  }
}

/**
 * Entity Test Data Factory
 * Generates realistic test data for different entity types
 */
export class EntityTestDataFactory {
  static createContact(overrides: any = {}) {
    return {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john.doe@example.com',
      phone: '+1-555-0123',
      company: 'Acme Corporation',
      job_title: 'Software Engineer',
      linkedin_url: 'https://linkedin.com/in/johndoe',
      notes: 'Test contact for unit testing',
      tags: ['developer', 'frontend'],
      location: {
        city: 'San Francisco',
        state: 'CA',
        country: 'USA',
      },
      preferences: {
        communication_method: 'email',
        timezone: 'America/Los_Angeles',
      },
      ...overrides,
    };
  }

  static createCompany(overrides: any = {}) {
    return {
      name: 'Acme Corporation',
      domain: 'acme.com',
      industry: 'Technology',
      size: '100-500',
      founded: '2010',
      headquarters: 'San Francisco, CA',
      description: 'Leading technology company',
      website: 'https://acme.com',
      social_profiles: {
        linkedin: 'https://linkedin.com/company/acme',
        twitter: '@acme',
      },
      funding_info: {
        stage: 'Series B',
        total_funding: '$50M',
      },
      ...overrides,
    };
  }

  static createEmail(overrides: any = {}) {
    return {
      address: 'test@example.com',
      type: 'work',
      is_verified: true,
      is_primary: false,
      bounce_count: 0,
      last_verified: new Date().toISOString(),
      provider: 'gmail',
      ...overrides,
    };
  }

  static createPhone(overrides: any = {}) {
    return {
      number: '+1-555-123-4567',
      type: 'mobile',
      country_code: 'US',
      is_verified: false,
      can_sms: true,
      can_call: true,
      ...overrides,
    };
  }

  static createMeeting(overrides: any = {}) {
    return {
      title: 'Team Standup',
      start_time: '2024-12-01T09:00:00Z',
      end_time: '2024-12-01T09:30:00Z',
      timezone: 'America/Los_Angeles',
      description: 'Daily team synchronization',
      location: 'Conference Room A',
      video_platform: {
        type: 'zoom',
        meeting_id: '123-456-7890',
        password: 'standup123',
        join_url: 'https://zoom.us/j/1234567890',
      },
      recurring: {
        pattern: 'daily',
        days_of_week: [1, 2, 3, 4, 5], // Monday to Friday
        end_date: '2024-12-31',
      },
      ...overrides,
    };
  }

  static createSetting(overrides: any = {}) {
    return {
      key: 'ui.theme',
      value: JSON.stringify({ mode: 'dark', accent_color: 'blue' }),
      category: 'user_interface',
      description: 'User interface theme preferences',
      is_encrypted: false,
      user_id: 'test-user',
      ...overrides,
    };
  }

  static createEntity(type: string, overrides: any = {}) {
    const dataFactories: Record<string, () => any> = {
      Contact: () => this.createContact(),
      Company: () => this.createCompany(),
      Email: () => this.createEmail(),
      Phone: () => this.createPhone(),
      Meeting: () => this.createMeeting(),
      Setting: () => this.createSetting(),
    };

    const factory = dataFactories[type] || (() => ({ name: `Test ${type}` }));
    const data = factory();

    return {
      id: `test-${type.toLowerCase()}-${Math.random().toString(36).substring(7)}`,
      type,
      name: this.extractEntityName(type, data),
      properties: data,
      confidence: 1.0,
      source: 'test',
      is_current: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: 'test-user',
      ...overrides,
    };
  }

  private static extractEntityName(type: string, data: any): string {
    switch (type) {
      case 'Contact':
        return (
          `${data.first_name || ''} ${data.last_name || ''}`.trim() ||
          'Unnamed Contact'
        );
      case 'Company':
        return data.name || 'Unnamed Company';
      case 'Email':
        return data.address || 'unknown@email.com';
      case 'Phone':
        return data.number || 'Unknown Phone';
      case 'Meeting':
        return data.title || 'Untitled Meeting';
      case 'Setting':
        return data.key || 'Unknown Setting';
      default:
        return data.name || `Unnamed ${type}`;
    }
  }
}

/**
 * Relationship Test Data Factory
 * Generates realistic relationship test data
 */
export class RelationshipTestDataFactory {
  static createRelation(overrides: any = {}) {
    return {
      id: `rel-${Math.random().toString(36).substring(7)}`,
      from_entity_id: 'contact-123',
      to_entity_id: 'email-456',
      relation_type: 'has_email',
      properties: JSON.stringify({ is_primary: true }),
      strength: 0.8,
      confidence: 0.9,
      source: 'manual',
      is_current: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: 'test-user',
      ...overrides,
    };
  }

  static createContactEmailRelation(
    contactId: string,
    emailId: string,
    isPrimary = false
  ) {
    return this.createRelation({
      from_entity_id: contactId,
      to_entity_id: emailId,
      relation_type: 'has_email',
      properties: JSON.stringify({
        is_primary: isPrimary,
        verified: true,
        added_date: new Date().toISOString(),
      }),
    });
  }

  static createContactPhoneRelation(
    contactId: string,
    phoneId: string,
    phoneType = 'mobile'
  ) {
    return this.createRelation({
      from_entity_id: contactId,
      to_entity_id: phoneId,
      relation_type: 'has_phone',
      properties: JSON.stringify({
        phone_type: phoneType,
        is_verified: false,
        can_sms: true,
      }),
    });
  }

  static createEmploymentRelation(
    contactId: string,
    companyId: string,
    role?: string
  ) {
    return this.createRelation({
      from_entity_id: contactId,
      to_entity_id: companyId,
      relation_type: 'works_at',
      properties: JSON.stringify({
        role: role || 'Employee',
        start_date: '2023-01-01',
        employment_type: 'full_time',
        department: 'Engineering',
      }),
    });
  }

  static createMeetingParticipation(
    contactId: string,
    meetingId: string,
    status = 'confirmed'
  ) {
    return this.createRelation({
      from_entity_id: contactId,
      to_entity_id: meetingId,
      relation_type: 'participated_in',
      properties: JSON.stringify({
        status,
        role: 'participant',
        joined_at: new Date().toISOString(),
      }),
    });
  }

  static createTagRelation(entityId: string, tagId: string, reason?: string) {
    return this.createRelation({
      from_entity_id: entityId,
      to_entity_id: tagId,
      relation_type: 'tagged_with',
      properties: JSON.stringify({
        applied_date: new Date().toISOString(),
        reason: reason || 'manual_tag',
        confidence: 1.0,
      }),
    });
  }
}

/**
 * Performance Benchmark Utilities
 * Provides performance testing and benchmarking tools
 */
export class PerformanceBenchmark {
  private startTime: number = 0;
  private endTime: number = 0;
  private operations: Array<{ name: string; duration: number }> = [];

  start() {
    this.startTime = performance.now();
  }

  end() {
    this.endTime = performance.now();
  }

  getDuration(): number {
    return this.endTime - this.startTime;
  }

  async measureOperation<T>(
    name: string,
    operation: () => Promise<T>
  ): Promise<T> {
    const start = performance.now();
    const result = await operation();
    const end = performance.now();

    this.operations.push({
      name,
      duration: end - start,
    });

    return result;
  }

  getOperationStats() {
    if (this.operations.length === 0) return null;

    const durations = this.operations.map((op) => op.duration);
    const total = durations.reduce((sum, duration) => sum + duration, 0);
    const average = total / durations.length;
    const min = Math.min(...durations);
    const max = Math.max(...durations);

    return {
      total,
      average,
      min,
      max,
      count: this.operations.length,
      operations: this.operations,
    };
  }

  static async benchmarkConcurrentOperations<T>(
    name: string,
    operations: Array<() => Promise<T>>,
    concurrency = 10
  ): Promise<{
    totalDuration: number;
    averageDuration: number;
    throughput: number;
    successRate: number;
    results: Array<{ success: boolean; duration: number; error?: string }>;
  }> {
    const results: Array<{
      success: boolean;
      duration: number;
      error?: string;
    }> = [];
    const startTime = performance.now();

    // Execute operations in batches to control concurrency
    for (let i = 0; i < operations.length; i += concurrency) {
      const batch = operations.slice(i, i + concurrency);
      const batchPromises = batch.map(async (operation) => {
        const opStart = performance.now();
        try {
          await operation();
          const opEnd = performance.now();
          return { success: true, duration: opEnd - opStart };
        } catch (error) {
          const opEnd = performance.now();
          return {
            success: false,
            duration: opEnd - opStart,
            error: error instanceof Error ? error.message : 'Unknown error',
          };
        }
      });

      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);
    }

    const endTime = performance.now();
    const totalDuration = endTime - startTime;
    const successfulOps = results.filter((r) => r.success);
    const averageDuration =
      successfulOps.length > 0
        ? successfulOps.reduce((sum, r) => sum + r.duration, 0) /
          successfulOps.length
        : 0;

    return {
      totalDuration,
      averageDuration,
      throughput: (operations.length / totalDuration) * 1000, // ops per second
      successRate: (successfulOps.length / operations.length) * 100,
      results,
    };
  }

  reset() {
    this.startTime = 0;
    this.endTime = 0;
    this.operations = [];
  }
}

/**
 * Test Scenario Generator
 * Creates realistic test scenarios for comprehensive testing
 */
export class TestScenarioGenerator {
  static generateContactWorkflow() {
    return {
      contact: EntityTestDataFactory.createContact(),
      emails: [
        EntityTestDataFactory.createEmail({ is_primary: true }),
        EntityTestDataFactory.createEmail({
          type: 'personal',
          is_primary: false,
        }),
      ],
      phones: [
        EntityTestDataFactory.createPhone({ type: 'mobile' }),
        EntityTestDataFactory.createPhone({ type: 'work' }),
      ],
      company: EntityTestDataFactory.createCompany(),
      meetings: [
        EntityTestDataFactory.createMeeting({ title: 'Initial Call' }),
        EntityTestDataFactory.createMeeting({ title: 'Follow-up Meeting' }),
      ],
    };
  }

  static generateCompanyHierarchy() {
    const parentCompany = EntityTestDataFactory.createCompany({
      name: 'Parent Corp',
    });
    const subsidiaries = [
      EntityTestDataFactory.createCompany({ name: 'Subsidiary A' }),
      EntityTestDataFactory.createCompany({ name: 'Subsidiary B' }),
    ];

    return { parentCompany, subsidiaries };
  }

  static generateNetworkGraph(size: number) {
    const entities = Array.from({ length: size }, (_, i) =>
      EntityTestDataFactory.createEntity('Contact', { id: `entity-${i}` })
    );

    const relationships = [];
    for (let i = 0; i < entities.length - 1; i++) {
      // Create linear chain
      relationships.push(
        RelationshipTestDataFactory.createRelation({
          from_entity_id: entities[i].id,
          to_entity_id: entities[i + 1].id,
          relation_type: 'knows',
        })
      );

      // Add some random cross-connections
      if (i < entities.length - 5 && Math.random() > 0.7) {
        const randomTarget = i + 2 + Math.floor(Math.random() * 3);
        relationships.push(
          RelationshipTestDataFactory.createRelation({
            from_entity_id: entities[i].id,
            to_entity_id: entities[randomTarget].id,
            relation_type: 'colleague',
          })
        );
      }
    }

    return { entities, relationships };
  }
}

/**
 * Coverage Utilities
 * Helps ensure comprehensive test coverage
 */
export class CoverageHelper {
  static getAllEntityTypes() {
    return [
      'User',
      'Contact',
      'Company',
      'Tag',
      'Email',
      'Phone',
      'SocialProfile',
      'Meeting',
      'Call',
      'Note',
      'Activity',
      'Setting',
      'Preference',
      'Consent',
      'Integration',
      'VideoConferencePlatform',
      'EmailProvider',
    ] as const;
  }

  static getAllRelationTypes() {
    return [
      'has_email',
      'has_phone',
      'has_social_profile',
      'works_at',
      'reports_to',
      'manages',
      'subsidiary_of',
      'partner_with',
      'competitor_of',
      'participated_in',
      'organized',
      'invited_to',
      'tagged_with',
      'categorized_as',
      'configured_for',
      'prefers',
      'related_to',
      'associated_with',
      'derived_from',
    ] as const;
  }

  static generateEntityTypeTestMatrix() {
    return this.getAllEntityTypes().map((type) => ({
      type,
      testData: EntityTestDataFactory.createEntity(type),
      requiredFields: this.getRequiredFieldsForType(type),
      optionalFields: this.getOptionalFieldsForType(type),
    }));
  }

  static generateRelationTypeTestMatrix() {
    return this.getAllRelationTypes().map((type) => ({
      type,
      testData: RelationshipTestDataFactory.createRelation({
        relation_type: type,
      }),
      commonUseCases: this.getCommonUseCasesForRelationType(type),
    }));
  }

  private static getRequiredFieldsForType(type: string): string[] {
    const fieldMap: Record<string, string[]> = {
      Contact: ['first_name', 'last_name'],
      Company: ['name'],
      Email: ['address'],
      Phone: ['number'],
      Meeting: ['title', 'start_time'],
      Setting: ['key', 'value'],
    };
    return fieldMap[type] || ['name'];
  }

  private static getOptionalFieldsForType(type: string): string[] {
    const fieldMap: Record<string, string[]> = {
      Contact: ['email', 'phone', 'company', 'job_title', 'notes'],
      Company: ['domain', 'industry', 'size', 'founded'],
      Email: ['type', 'is_verified', 'is_primary'],
      Phone: ['type', 'country_code', 'is_verified'],
      Meeting: ['description', 'location', 'video_platform'],
      Setting: ['category', 'description', 'is_encrypted'],
    };
    return fieldMap[type] || [];
  }

  private static getCommonUseCasesForRelationType(type: string): string[] {
    const useCaseMap: Record<string, string[]> = {
      has_email: ['primary email', 'secondary email', 'work email'],
      has_phone: ['mobile phone', 'work phone', 'home phone'],
      works_at: ['current employment', 'past employment'],
      participated_in: ['meeting attendance', 'event participation'],
      tagged_with: ['classification', 'categorization'],
    };
    return useCaseMap[type] || ['basic relationship'];
  }
}

/**
 * Assertion Helpers
 * Provides custom assertions for Knowledge Graph testing
 */
export class KGAssertions {
  static assertValidEntity(entity: any) {
    expect(entity).toBeDefined();
    expect(entity.id).toBeTruthy();
    expect(entity.type).toBeTruthy();
    expect(entity.name).toBeTruthy();
    expect(entity.properties).toBeDefined();
    expect(entity.created_at).toBeTruthy();
    expect(entity.is_current).toBeDefined();
  }

  static assertValidRelation(relation: any) {
    expect(relation).toBeDefined();
    expect(relation.id).toBeTruthy();
    expect(relation.from_entity_id).toBeTruthy();
    expect(relation.to_entity_id).toBeTruthy();
    expect(relation.relation_type).toBeTruthy();
    expect(relation.created_at).toBeTruthy();
    expect(relation.is_current).toBeDefined();
  }

  static assertServiceResult<T>(result: any, shouldSucceed = true) {
    expect(result).toBeDefined();
    expect(result.success).toBe(shouldSucceed);

    if (shouldSucceed) {
      expect(result.data).toBeDefined();
      expect(result.error).toBeUndefined();
    } else {
      expect(result.error).toBeTruthy();
    }
  }

  static assertPerformanceWithinThreshold(
    duration: number,
    threshold: number,
    operation: string
  ) {
    expect(duration).toBeLessThan(threshold);
    if (process.env.VERBOSE_TESTS && duration > threshold * 0.8) {
      console.warn(
        `Performance warning: ${operation} took ${duration.toFixed(2)}ms (threshold: ${threshold}ms)`
      );
    }
  }

  static assertCacheEfficiency(metrics: PerformanceMetrics, minHitRate = 0.5) {
    const totalAttempts = metrics.cacheHits + metrics.cacheMisses;
    if (totalAttempts > 0) {
      const hitRate = metrics.cacheHits / totalAttempts;
      expect(hitRate).toBeGreaterThan(minHitRate);
    }
  }
}

// Export all utilities as a consolidated namespace
export const KGTestUtils = {
  MockDatabaseFactory,
  EntityTestDataFactory,
  RelationshipTestDataFactory,
  PerformanceBenchmark,
  TestScenarioGenerator,
  CoverageHelper,
  KGAssertions,
};
