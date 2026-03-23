/**
 * Test Lifecycle Helpers for PersonalFlow CRM
 *
 * Reduces boilerplate setup/teardown across test files with reusable
 * hook-based utilities for database, service, and mock management.
 *
 * All helpers use Vitest's beforeEach/afterEach hooks internally and
 * return getter functions to access instances after setup completes.
 *
 * @module tests/helpers/test-lifecycle
 *
 * @example
 * ```typescript
 * // Database-only tests
 * import { useTestDatabase } from '../helpers/test-lifecycle';
 *
 * describe('MyService', () => {
 *   const { getDb } = useTestDatabase();
 *
 *   it('should work', () => {
 *     const db = getDb();
 *     // Use db...
 *   });
 * });
 *
 * // Full integration tests
 * import { useIntegrationTestSetup } from '../helpers/test-lifecycle';
 *
 * describe('MyFeature', () => {
 *   const { getDb, getServices } = useIntegrationTestSetup();
 *
 *   it('should work end-to-end', () => {
 *     const { entityService, relationshipService } = getServices();
 *     // Use services...
 *   });
 * });
 * ```
 */

import { beforeEach, afterEach, vi } from 'vitest';
import type Database from 'better-sqlite3';
import {
  createTestDatabaseService,
  cleanTestDatabase,
  type TestDatabase,
} from './test-database';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createIntelligenceServiceFacade,
} from './facade-factory';
import { MockTransformersService, MockOpikService } from './mock-ai-services';
import type { DatabaseService } from '../../src/types/services';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../src/services/kg/SearchServiceFacade';
import type { IntelligenceServiceFacade } from '../../src/services/kg/IntelligenceServiceFacade';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Database setup options
 */
export interface DatabaseOptions {
  /**
   * Database mode (default: 'memory')
   * - 'memory': In-memory database (recommended for most tests)
   * - 'file': File-based database (for specific scenarios)
   */
  mode?: 'memory' | 'file';

  /**
   * Custom schema initialization function
   * Called after standard schema is created
   */
  schema?: (db: Database.Database) => void;

  /**
   * Seed data function
   * Called after schema initialization
   */
  seed?: (db: Database.Database) => Promise<void> | void;

  /**
   * Enable verbose logging (default: false)
   */
  verbose?: boolean;
}

/**
 * Service setup options
 */
export interface ServiceOptions {
  /**
   * Use mock AI services instead of real implementations
   * Default: true
   */
  mockAI?: boolean;

  /**
   * Additional services to skip initialization
   */
  skipServices?: Array<'entity' | 'relationship' | 'search' | 'intelligence'>;
}

/**
 * Integration test setup options
 */
export interface IntegrationTestOptions
  extends DatabaseOptions,
    ServiceOptions {
  /**
   * Predefined seed scenario
   * - 'contacts': Standard contact test data
   * - 'companies': Company and employment test data
   * - 'duplicates': Duplicate detection test data
   * - 'relationships': Complex relationship graph
   * - 'empty': No seed data
   */
  seedScenario?:
    | 'contacts'
    | 'companies'
    | 'duplicates'
    | 'relationships'
    | 'empty';
}

/**
 * All facade services
 */
export interface AllServices {
  entityService: EntityServiceFacade;
  relationshipService: RelationshipServiceFacade;
  searchService: SearchServiceFacade;
  intelligenceService?: IntelligenceServiceFacade;
}

/**
 * Timer state for performance testing
 */
interface TimerState {
  startTime: number | null;
  elapsed: number;
}

// ============================================================================
// Cleanup Registry (Internal)
// ============================================================================

/**
 * Internal cleanup callback registry
 * Ensures cleanup functions run in reverse order (LIFO)
 */
class CleanupRegistry {
  private callbacks: Array<() => Promise<void> | void> = [];

  register(callback: () => Promise<void> | void): void {
    this.callbacks.push(callback);
  }

  async runAll(): Promise<void> {
    // Run in reverse order (last registered = first cleaned)
    const reversed = [...this.callbacks].reverse();
    for (const callback of reversed) {
      await callback();
    }
    this.callbacks = [];
  }

  clear(): void {
    this.callbacks = [];
  }
}

// ============================================================================
// Database Lifecycle Helper
// ============================================================================

/**
 * Hook-based database helper that manages setup and teardown automatically.
 *
 * Returns getter functions to access database instance after setup completes.
 * Database is automatically closed in afterEach hook.
 *
 * @example
 * ```typescript
 * describe('MyService', () => {
 *   const { getDb, getService } = useTestDatabase();
 *
 *   it('should query database', () => {
 *     const db = getDb();
 *     const service = getService();
 *     const count = db.instance.prepare('SELECT COUNT(*) FROM entities').get();
 *     expect(count).toBeDefined();
 *   });
 * });
 * ```
 *
 * @param options - Database configuration options
 * @returns Object with getter functions for database access
 */
export function useTestDatabase(options: DatabaseOptions = {}): {
  getDb: () => TestDatabase;
  getService: () => DatabaseService;
} {
  let testDb: TestDatabase | null = null;
  let dbService: DatabaseService | null = null;

  beforeEach(async () => {
    // Create in-memory database with schema
    dbService = createTestDatabaseService({
      mode: options.mode || 'memory',
      verbose: options.verbose || false,
    });

    // Wrap in TestDatabase for additional utilities
    testDb = {
      instance: dbService.db,
      onCleanup: () => {},
      transaction: async <T>(fn: (db: Database.Database) => T | Promise<T>) => {
        return await dbService!.withTransaction(() => fn(dbService!.db));
      },
      clear: async () => {
        cleanTestDatabase(dbService!);
      },
      getStats: () => ({
        entities: (
          dbService!.db
            .prepare('SELECT COUNT(*) as count FROM entities')
            .get() as {
            count: number;
          }
        ).count,
        relations: (
          dbService!.db
            .prepare('SELECT COUNT(*) as count FROM relations')
            .get() as {
            count: number;
          }
        ).count,
        observations: (
          dbService!.db
            .prepare('SELECT COUNT(*) as count FROM observations')
            .get() as {
            count: number;
          }
        ).count,
        size: 0,
      }),
      close: async () => {
        await dbService!.shutdown();
      },
    } as TestDatabase;

    // Apply custom schema if provided
    if (options.schema) {
      options.schema(dbService.db);
    }

    // Seed data if provided
    if (options.seed) {
      await options.seed(dbService.db);
    }
  });

  afterEach(async () => {
    if (dbService) {
      cleanTestDatabase(dbService);
      await dbService.shutdown();
    }
    testDb = null;
    dbService = null;
  });

  return {
    getDb: () => {
      if (!testDb) {
        throw new Error(
          'Database not initialized. Ensure test is within describe block.'
        );
      }
      return testDb;
    },
    getService: () => {
      if (!dbService) {
        throw new Error(
          'DatabaseService not initialized. Ensure test is within describe block.'
        );
      }
      return dbService;
    },
  };
}

// ============================================================================
// Service Lifecycle Helper
// ============================================================================

/**
 * Hook-based service helper that creates all KG facades with proper dependencies.
 *
 * Returns getter functions to access service instances after setup completes.
 * Services are tied to the provided database instance.
 *
 * @example
 * ```typescript
 * describe('MyFeature', () => {
 *   const { getDb } = useTestDatabase();
 *   const { getEntityService, getRelationshipService } = useTestServices(
 *     () => getDb().instance
 *   );
 *
 *   it('should create entity', async () => {
 *     const entityService = getEntityService();
 *     const result = await entityService.createEntity({...});
 *     expect(result.success).toBe(true);
 *   });
 * });
 * ```
 *
 * @param getDatabase - Function that returns the database instance
 * @param options - Service configuration options
 * @returns Object with getter functions for service access
 */
export function useTestServices(
  getDatabase: () => Database.Database,
  options: ServiceOptions = {}
): {
  getEntityService: () => EntityServiceFacade;
  getRelationshipService: () => RelationshipServiceFacade;
  getSearchService: () => SearchServiceFacade;
  getIntelligenceService: () => IntelligenceServiceFacade | null;
} {
  let entityService: EntityServiceFacade | null = null;
  let relationshipService: RelationshipServiceFacade | null = null;
  let searchService: SearchServiceFacade | null = null;
  let intelligenceService: IntelligenceServiceFacade | null = null;

  beforeEach(() => {
    const db = getDatabase();
    const skipServices = options.skipServices || [];

    // Create services in dependency order
    if (!skipServices.includes('entity')) {
      entityService = createEntityServiceFacade(db);
    }

    if (!skipServices.includes('relationship')) {
      relationshipService = createRelationshipServiceFacade(db);
    }

    if (!skipServices.includes('search')) {
      searchService = createSearchServiceFacade(db);
    }

    // Intelligence service requires all other services + optional AI
    if (
      !skipServices.includes('intelligence') &&
      entityService &&
      relationshipService &&
      searchService
    ) {
      const aiProvider = options.mockAI !== false ? undefined : undefined; // TODO: Add AI provider
      intelligenceService = createIntelligenceServiceFacade(
        db,
        entityService,
        relationshipService,
        searchService,
        aiProvider
      );
    }
  });

  afterEach(() => {
    // Services don't need explicit cleanup (database handles it)
    entityService = null;
    relationshipService = null;
    searchService = null;
    intelligenceService = null;
  });

  return {
    getEntityService: () => {
      if (!entityService) {
        throw new Error('EntityService not initialized or was skipped.');
      }
      return entityService;
    },
    getRelationshipService: () => {
      if (!relationshipService) {
        throw new Error('RelationshipService not initialized or was skipped.');
      }
      return relationshipService;
    },
    getSearchService: () => {
      if (!searchService) {
        throw new Error('SearchService not initialized or was skipped.');
      }
      return searchService;
    },
    getIntelligenceService: () => {
      return intelligenceService;
    },
  };
}

// ============================================================================
// Mock Management Helper
// ============================================================================

/**
 * Hook-based mock management that automatically clears and restores mocks.
 *
 * Runs vi.clearAllMocks() in beforeEach and vi.restoreAllMocks() in afterEach.
 * Essential for test isolation when using Vitest mocks.
 *
 * @example
 * ```typescript
 * describe('MyComponent', () => {
 *   useMockReset();
 *
 *   const mockFn = vi.fn();
 *
 *   it('should call mock', () => {
 *     mockFn();
 *     expect(mockFn).toHaveBeenCalledOnce();
 *   });
 *
 *   it('should have clean mock state', () => {
 *     // mockFn is automatically cleared before this test
 *     expect(mockFn).not.toHaveBeenCalled();
 *   });
 * });
 * ```
 */
export function useMockReset(): void {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
}

// ============================================================================
// Integration Test Setup (Combined)
// ============================================================================

/**
 * Hook-based integration test setup that combines database and services.
 *
 * Provides a complete test environment with database, all facades, and
 * optional seed data scenarios. Handles all setup and teardown automatically.
 *
 * @example
 * ```typescript
 * describe('Contact Workflow Integration', () => {
 *   const { getDb, getServices } = useIntegrationTestSetup({
 *     seedScenario: 'contacts',
 *   });
 *
 *   it('should create and query contacts', async () => {
 *     const { entityService } = getServices();
 *     const result = await entityService.createEntity({...});
 *
 *     const contacts = await entityService.listEntities('Contact');
 *     expect(contacts.length).toBeGreaterThan(0);
 *   });
 * });
 * ```
 *
 * @param options - Combined database and service options
 * @returns Object with getters for database and all services
 */
export function useIntegrationTestSetup(options: IntegrationTestOptions = {}): {
  getDb: () => TestDatabase;
  getDbService: () => DatabaseService;
  getServices: () => AllServices;
} {
  // Apply seed scenario to database options
  const dbOptions: DatabaseOptions = {
    mode: options.mode || 'memory',
    verbose: options.verbose || false,
    schema: options.schema,
    seed: options.seed || getSeedFunction(options.seedScenario),
  };

  const { getDb, getService } = useTestDatabase(dbOptions);
  const {
    getEntityService,
    getRelationshipService,
    getSearchService,
    getIntelligenceService,
  } = useTestServices(() => getService().db, {
    mockAI: options.mockAI,
    skipServices: options.skipServices,
  });

  return {
    getDb,
    getDbService: getService,
    getServices: () => ({
      entityService: getEntityService(),
      relationshipService: getRelationshipService(),
      searchService: getSearchService(),
      intelligenceService: getIntelligenceService() || undefined,
    }),
  };
}

/**
 * Get seed function for predefined scenarios
 */
function getSeedFunction(
  scenario?: string
): ((db: Database.Database) => Promise<void> | void) | undefined {
  if (!scenario || scenario === 'empty') {
    return undefined;
  }

  // Seed scenarios can be implemented based on test needs
  // For now, return undefined (custom seed functions can be provided via options.seed)
  return undefined;
}

// ============================================================================
// Timer/Performance Helper
// ============================================================================

/**
 * Hook-based timer for performance testing and assertions.
 *
 * Provides simple timing utilities for measuring test execution time
 * and asserting performance requirements.
 *
 * @example
 * ```typescript
 * describe('Performance Tests', () => {
 *   const timer = useTestTimer();
 *
 *   it('should complete within 100ms', () => {
 *     timer.start();
 *     // ... perform operation
 *     timer.assertWithin(100);
 *   });
 *
 *   it('should measure elapsed time', () => {
 *     timer.start();
 *     // ... perform operation
 *     const elapsed = timer.elapsed();
 *     expect(elapsed).toBeLessThan(100);
 *   });
 * });
 * ```
 *
 * @returns Timer control methods
 */
export function useTestTimer(): {
  start: () => void;
  elapsed: () => number;
  assertWithin: (maxMs: number) => void;
  reset: () => void;
} {
  const state: TimerState = {
    startTime: null,
    elapsed: 0,
  };

  return {
    start: () => {
      state.startTime = performance.now();
    },

    elapsed: () => {
      if (state.startTime === null) {
        throw new Error('Timer not started. Call timer.start() first.');
      }
      state.elapsed = performance.now() - state.startTime;
      return state.elapsed;
    },

    assertWithin: (maxMs: number) => {
      if (state.startTime === null) {
        throw new Error('Timer not started. Call timer.start() first.');
      }
      const elapsed = performance.now() - state.startTime;
      state.elapsed = elapsed;

      if (elapsed > maxMs) {
        throw new Error(
          `Performance assertion failed: expected operation to complete within ${maxMs}ms, but took ${elapsed.toFixed(2)}ms`
        );
      }
    },

    reset: () => {
      state.startTime = null;
      state.elapsed = 0;
    },
  };
}

// ============================================================================
// Cleanup Registry Helper
// ============================================================================

/**
 * Hook-based cleanup registry for custom cleanup functions.
 *
 * Allows tests to register cleanup functions that run after each test,
 * ensuring proper resource cleanup in the correct order (reverse of registration).
 *
 * @example
 * ```typescript
 * describe('MyTest', () => {
 *   const cleanup = useCleanup();
 *
 *   it('should cleanup resources', async () => {
 *     const resource = await createResource();
 *     cleanup.register(() => resource.dispose());
 *
 *     // Test with resource...
 *     // Cleanup happens automatically after test
 *   });
 * });
 * ```
 *
 * @returns Cleanup registration function
 */
export function useCleanup(): {
  register: (cleanupFn: () => Promise<void> | void) => void;
} {
  const registry = new CleanupRegistry();

  afterEach(async () => {
    await registry.runAll();
  });

  return {
    register: (cleanupFn: () => Promise<void> | void) => {
      registry.register(cleanupFn);
    },
  };
}

// ============================================================================
// Composite Helpers (Advanced Patterns)
// ============================================================================

/**
 * Combined database + services + mocks for full test isolation.
 *
 * Recommended for most integration tests as it provides complete isolation
 * with automatic cleanup.
 *
 * @example
 * ```typescript
 * describe('End-to-End Feature', () => {
 *   const test = useFullTestIsolation();
 *
 *   it('should work end-to-end', async () => {
 *     const { entityService } = test.getServices();
 *     const db = test.getDb();
 *
 *     // All mocks are cleared, database is fresh
 *     await entityService.createEntity({...});
 *     expect(db.getStats().entities).toBe(1);
 *   });
 * });
 * ```
 */
export function useFullTestIsolation(options: IntegrationTestOptions = {}) {
  useMockReset();
  return useIntegrationTestSetup(options);
}

/**
 * Minimal setup for database-only tests (no services, no mocks).
 *
 * Use when testing database queries, migrations, or repository layers
 * that don't need the full service stack.
 *
 * @example
 * ```typescript
 * describe('Repository Tests', () => {
 *   const { getDb } = useDatabaseOnly();
 *
 *   it('should query database', () => {
 *     const db = getDb();
 *     const result = db.instance.prepare('SELECT 1').get();
 *     expect(result).toBeDefined();
 *   });
 * });
 * ```
 */
export function useDatabaseOnly(options: DatabaseOptions = {}) {
  return useTestDatabase(options);
}

/**
 * Service-only setup with externally provided database.
 *
 * Use when you need to control database lifecycle separately from services,
 * or when sharing a database across multiple service configurations.
 *
 * @example
 * ```typescript
 * describe('Service Tests', () => {
 *   const { getDb } = useTestDatabase();
 *   const { getEntityService } = useServicesOnly(() => getDb().instance);
 *
 *   it('should use services', async () => {
 *     const entityService = getEntityService();
 *     // Use service...
 *   });
 * });
 * ```
 */
export function useServicesOnly(
  getDatabase: () => Database.Database,
  options: ServiceOptions = {}
) {
  return useTestServices(getDatabase, options);
}

// ============================================================================
// Type Exports
// ============================================================================

// Re-export types for convenience
export type {
  DatabaseOptions,
  ServiceOptions,
  IntegrationTestOptions,
  AllServices,
};
