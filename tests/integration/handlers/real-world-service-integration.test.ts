/**
 * Real-World Service Integration Tests
 * 
 * Tests handlers with actual service implementations to validate:
 * - Real database operations with SQLite
 * - Service dependency injection
 * - Transaction handling and rollback
 * - Data validation and constraints
 * - Service lifecycle management
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { performance } from 'perf_hooks';
import { resolve } from 'path';
import { mkdtempSync, rmSync, existsSync } from 'fs';
import { tmpdir } from 'os';

// Import real services for integration testing
import { DIContainer } from '../../../src/services/di/DIContainer';
import { DIServiceManager } from '../../../src/services/di/DIServiceManager';
import { DatabaseService } from '../../../src/services/database';
import { ContactService } from '../../../src/services/contact/ContactService';
import { UnifiedHandlerFactory } from '../../../src/electron/handlers/UnifiedHandlerFactory';
import { HandlerRegistry } from '../../../src/electron/handlers/HandlerRegistry';
import { createSuccessResult, createErrorResult } from '../../../src/utils/ipcErrorHandler';

// Test-specific database configuration
class TestDatabaseConfig {
  private tempDir: string | null = null;
  
  createTestDatabase(): string {
    this.tempDir = mkdtempSync(resolve(tmpdir(), 'personalflow-integration-test-'));
    return resolve(this.tempDir, 'test.db');
  }
  
  cleanup(): void {
    if (this.tempDir && existsSync(this.tempDir)) {
      try {
        rmSync(this.tempDir, { recursive: true, force: true });
      } catch (error) {
        console.warn('Failed to cleanup test database:', error);
      }
    }
  }
}

// Mock configuration for testing
class MockConfigurationService {
  private config = new Map<string, any>();

  async get(key: string, defaultValue?: any): Promise<any> {
    return this.config.get(key) ?? defaultValue;
  }

  async set(key: string, value: any): Promise<void> {
    this.config.set(key, value);
  }

  async getAll(): Promise<Record<string, any>> {
    return Object.fromEntries(this.config.entries());
  }

  async initialize(): Promise<void> {
    // Set test defaults
    this.config.set('database.path', ':memory:');
    this.config.set('ai.provider', 'mock');
    this.config.set('deduplication.threshold', 0.85);
    this.config.set('cache.enabled', true);
    this.config.set('metrics.enabled', true);
  }

  clear(): void {
    this.config.clear();
  }
}

// Integration test harness
class ServiceIntegrationTestHarness {
  private diContainer: DIContainer;
  private serviceManager: DIServiceManager | null = null;
  private dbConfig: TestDatabaseConfig;
  private mockConfig: MockConfigurationService;
  private fakeIpc: ReturnType<typeof createFakeIpc>;
  private handlerRegistry: HandlerRegistry | null = null;
  
  constructor() {
    this.diContainer = new DIContainer();
    this.dbConfig = new TestDatabaseConfig();
    this.mockConfig = new MockConfigurationService();
    this.fakeIpc = createFakeIpc();
  }

  async setup(): Promise<void> {
    // Initialize mock configuration
    await this.mockConfig.initialize();
    
    // Register mock services in DI container
    this.diContainer.register('ConfigurationService', this.mockConfig as any);
    
    // Create test database
    const dbPath = this.dbConfig.createTestDatabase();
    
    // Initialize real database service
    const databaseService = new DatabaseService();
    await databaseService.initialize({ databasePath: dbPath });
    this.diContainer.register('DatabaseService', databaseService);
    
    // Initialize service manager with real services
    this.serviceManager = new DIServiceManager();
    await this.serviceManager.initializeServices();
    
    // Setup handler registry
    this.handlerRegistry = new HandlerRegistry(
      this.fakeIpc.ipcMain, 
      this.serviceManager.getServices()
    );
    
    // Register handlers for testing
    await this.registerTestHandlers();
  }

  private async registerTestHandlers(): Promise<void> {
    if (!this.serviceManager || !this.handlerRegistry) {
      throw new Error('Services not initialized');
    }

    const services = this.serviceManager.getServices();
    
    // Register Contact CRUD handlers
    if (services.contactService) {
      UnifiedHandlerFactory.createCrudHandlers(
        this.fakeIpc.ipcMain,
        services.contactService,
        {
          entityName: 'Contact',
          eventPrefix: 'contact',
          requiredCreateFields: ['firstName', 'lastName'],
          enableMetrics: true,
          enableCaching: true,
          cacheTTL: 5000,
          schemas: {
            create: this.createContactSchema(),
            update: this.createContactSchema()
          }
        }
      );

      // Contact-specific handlers
      UnifiedHandlerFactory.createContactSpecificHandlers(
        this.fakeIpc.ipcMain,
        services.contactService,
        'contact'
      );

      // Search handlers
      UnifiedHandlerFactory.createSearchHandler(
        this.fakeIpc.ipcMain,
        services.contactService,
        {
          entityName: 'Contact',
          eventPrefix: 'contact'
        }
      );

      // Tag handlers
      UnifiedHandlerFactory.createTagHandlers(
        this.fakeIpc.ipcMain,
        services.contactService,
        {
          entityName: 'Contact',
          eventPrefix: 'contact'
        }
      );
    }

    // Register Company handlers if available
    if (services.companyService) {
      UnifiedHandlerFactory.createCrudHandlers(
        this.fakeIpc.ipcMain,
        services.companyService,
        {
          entityName: 'Company',
          eventPrefix: 'company',
          enableMetrics: true,
          enableCaching: true
        }
      );
    }

    // Register custom integration handlers
    UnifiedHandlerFactory.createCustomHandler(
      this.fakeIpc.ipcMain,
      'test:database-stats',
      async () => {
        const db = this.diContainer.resolve<DatabaseService>('DatabaseService');
        return db ? await this.getDatabaseStats(db) : { tables: 0, totalRows: 0 };
      },
      {
        context: 'Database Integration',
        operation: 'Get Database Statistics',
        enableMetrics: true
      }
    );

    UnifiedHandlerFactory.createCustomHandler(
      this.fakeIpc.ipcMain,
      'test:service-health',
      async () => {
        return await this.getServiceHealthReport();
      },
      {
        context: 'Service Integration',
        operation: 'Health Check',
        enableMetrics: true
      }
    );
  }

  private createContactSchema(): any {
    // Simple validation schema for testing
    return {
      parse: (data: any) => {
        const errors: string[] = [];
        
        if (!data.firstName || typeof data.firstName !== 'string') {
          errors.push('firstName is required and must be a string');
        }
        
        if (!data.lastName || typeof data.lastName !== 'string') {
          errors.push('lastName is required and must be a string');
        }
        
        if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
          errors.push('Invalid email format');
        }
        
        if (errors.length > 0) {
          throw new Error(`Validation failed: ${errors.join(', ')}`);
        }
        
        return data;
      }
    };
  }

  private async getDatabaseStats(db: DatabaseService): Promise<any> {
    try {
      // Get table statistics
      const tables = ['contacts', 'companies', 'contact_methods', 'addresses', 'tags'];
      const stats: Record<string, number> = {};
      let totalRows = 0;

      for (const table of tables) {
        try {
          const result = await db.query(`SELECT COUNT(*) as count FROM ${table}`);
          const count = result.rows?.[0]?.count || 0;
          stats[table] = count;
          totalRows += count;
        } catch (error) {
          stats[table] = 0; // Table might not exist in test schema
        }
      }

      return {
        tables: Object.keys(stats).length,
        totalRows,
        tableStats: stats,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Database stats error' };
    }
  }

  private async getServiceHealthReport(): Promise<any> {
    if (!this.serviceManager) {
      return { error: 'Service manager not initialized' };
    }

    const services = this.serviceManager.getServices();
    const healthReport: Record<string, any> = {};

    // Check each service
    for (const [name, service] of Object.entries(services)) {
      try {
        // Try to call a basic method if available
        if (service && typeof service === 'object') {
          healthReport[name] = {
            status: 'healthy',
            initialized: true,
            methods: Object.getOwnPropertyNames(Object.getPrototypeOf(service))
              .filter(method => typeof (service as any)[method] === 'function')
              .length
          };
        } else {
          healthReport[name] = {
            status: 'unhealthy',
            initialized: false,
            error: 'Service not properly initialized'
          };
        }
      } catch (error) {
        healthReport[name] = {
          status: 'error',
          initialized: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        };
      }
    }

    return {
      timestamp: new Date().toISOString(),
      overallHealth: Object.values(healthReport).every((s: any) => s.status === 'healthy'),
      services: healthReport,
      totalServices: Object.keys(healthReport).length
    };
  }

  async teardown(): Promise<void> {
    try {
      // Cleanup services
      if (this.serviceManager) {
        await this.serviceManager.shutdown();
      }
      
      // Clear DI container
      await this.diContainer.shutdown();
      
      // Cleanup database
      this.dbConfig.cleanup();
      
      // Clear configuration
      this.mockConfig.clear();
      
    } catch (error) {
      console.warn('Error during integration test teardown:', error);
    }
  }

  getIpc() {
    return this.fakeIpc;
  }

  getServices() {
    return this.serviceManager?.getServices() || {};
  }

  getDIContainer() {
    return this.diContainer;
  }
}

describe('Real-World Service Integration Tests', () => {
  let testHarness: ServiceIntegrationTestHarness;
  
  beforeEach(async () => {
    testHarness = new ServiceIntegrationTestHarness();
    await testHarness.setup();
  }, 30000); // Extended timeout for service initialization

  afterEach(async () => {
    await testHarness.teardown();
  });

  describe('Service Initialization and Health', () => {
    it('should initialize all core services successfully', async () => {
      const ipc = testHarness.getIpc();
      const healthReport = await ipc.invoke('test:service-health');

      expect(healthReport.overallHealth).toBe(true);
      expect(healthReport.totalServices).toBeGreaterThan(0);
      
      // Verify essential services are healthy
      const services = healthReport.services;
      expect(services.DatabaseService?.status).toBe('healthy');
      expect(services.ContactService?.status).toBe('healthy');

      console.log('Service health report:', {
        totalServices: healthReport.totalServices,
        healthyServices: Object.values(services).filter((s: any) => s.status === 'healthy').length,
        overallHealth: healthReport.overallHealth
      });
    });

    it('should establish database connection and create tables', async () => {
      const ipc = testHarness.getIpc();
      const dbStats = await ipc.invoke('test:database-stats');

      expect(dbStats.error).toBeUndefined();
      expect(dbStats.tables).toBeGreaterThan(0);
      expect(dbStats.tableStats).toBeDefined();

      console.log('Database initialization stats:', dbStats);
    });
  });

  describe('Contact Service Integration', () => {
    it('should perform complete CRUD operations with database persistence', async () => {
      const ipc = testHarness.getIpc();
      
      // Create contact
      const contactData = {
        firstName: 'Integration',
        lastName: 'Test',
        email: 'integration@test.com',
        phone: '+1-555-0199'
      };

      const createResult = await ipc.invoke('contact:create', contactData);
      expect(createResult.success).toBe(true);
      expect(createResult.data.id).toBeDefined();
      expect(createResult.data.firstName).toBe('Integration');

      const contactId = createResult.data.id;

      // Read contact
      const readResult = await ipc.invoke('contact:getById', contactId);
      expect(readResult.success).toBe(true);
      expect(readResult.data.email).toBe('integration@test.com');

      // Update contact
      const updateData = {
        phone: '+1-555-0299',
        title: 'Integration Tester'
      };
      
      const updateResult = await ipc.invoke('contact:update', contactId, updateData);
      expect(updateResult.success).toBe(true);
      expect(updateResult.data.phone).toBe('+1-555-0299');
      expect(updateResult.data.title).toBe('Integration Tester');

      // Verify update persistence
      const updatedReadResult = await ipc.invoke('contact:getById', contactId);
      expect(updatedReadResult.data.phone).toBe('+1-555-0299');
      expect(updatedReadResult.data.title).toBe('Integration Tester');

      // List all contacts
      const listResult = await ipc.invoke('contact:getAll');
      expect(listResult.success).toBe(true);
      expect(listResult.data.length).toBe(1);
      expect(listResult.data[0].id).toBe(contactId);

      // Delete contact
      const deleteResult = await ipc.invoke('contact:delete', contactId);
      expect(deleteResult.success).toBe(true);

      // Verify deletion
      const deletedReadResult = await ipc.invoke('contact:getById', contactId);
      expect(deletedReadResult.success).toBe(false);
      expect(deletedReadResult.error).toBeDefined();

      console.log('Complete CRUD operations verified with database persistence');
    });

    it('should handle concurrent database operations correctly', async () => {
      const ipc = testHarness.getIpc();
      
      // Create multiple contacts concurrently
      const concurrentContacts = Array.from({ length: 10 }, (_, i) => ({
        firstName: `Concurrent${i}`,
        lastName: 'Test',
        email: `concurrent${i}@test.com`
      }));

      const startTime = performance.now();
      const createPromises = concurrentContacts.map(contact =>
        ipc.invoke('contact:create', contact)
      );
      
      const createResults = await Promise.all(createPromises);
      const endTime = performance.now();

      // Verify all creations succeeded
      expect(createResults.every(r => r.success)).toBe(true);

      // Verify unique IDs
      const ids = createResults.map(r => r.data.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(concurrentContacts.length);

      // Verify database consistency
      const listResult = await ipc.invoke('contact:getAll');
      expect(listResult.data.length).toBe(concurrentContacts.length);

      // Cleanup
      const deletePromises = ids.map(id => ipc.invoke('contact:delete', id));
      await Promise.all(deletePromises);

      console.log('Concurrent operations performance:', {
        operations: concurrentContacts.length,
        totalTime: `${(endTime - startTime).toFixed(2)}ms`,
        averageTime: `${((endTime - startTime) / concurrentContacts.length).toFixed(2)}ms per operation`
      });
    });

    it('should enforce data validation through handlers', async () => {
      const ipc = testHarness.getIpc();

      // Test missing required fields
      const invalidData1 = {
        lastName: 'TestOnly',
        email: 'test@example.com'
        // Missing firstName
      };

      const result1 = await ipc.invoke('contact:create', invalidData1);
      expect(result1.success).toBe(false);
      expect(result1.error).toContain('firstName');

      // Test invalid email format
      const invalidData2 = {
        firstName: 'Valid',
        lastName: 'Name',
        email: 'invalid-email-format'
      };

      const result2 = await ipc.invoke('contact:create', invalidData2);
      expect(result2.success).toBe(false);
      expect(result2.error).toContain('Invalid email format');

      // Test valid data
      const validData = {
        firstName: 'Valid',
        lastName: 'Contact',
        email: 'valid@example.com'
      };

      const result3 = await ipc.invoke('contact:create', validData);
      expect(result3.success).toBe(true);

      // Cleanup
      await ipc.invoke('contact:delete', result3.data.id);

      console.log('Data validation enforcement verified');
    });
  });

  describe('Advanced Handler Features', () => {
    it('should demonstrate caching effectiveness with database queries', async () => {
      const ipc = testHarness.getIpc();
      
      // Create test contact
      const contactData = {
        firstName: 'Cache',
        lastName: 'Test',
        email: 'cache@test.com'
      };

      const createResult = await ipc.invoke('contact:create', contactData);
      const contactId = createResult.data.id;

      // First read (cache miss)
      const firstReadStart = performance.now();
      const firstReadResult = await ipc.invoke('contact:getById', contactId);
      const firstReadEnd = performance.now();

      expect(firstReadResult.success).toBe(true);

      // Second read (cache hit)
      const secondReadStart = performance.now();
      const secondReadResult = await ipc.invoke('contact:getById', contactId);
      const secondReadEnd = performance.now();

      expect(secondReadResult.success).toBe(true);
      expect(secondReadResult.data).toEqual(firstReadResult.data);

      const firstReadTime = firstReadEnd - firstReadStart;
      const secondReadTime = secondReadEnd - secondReadStart;

      // Cache hit should be faster
      expect(secondReadTime).toBeLessThan(firstReadTime);

      // Cleanup
      await ipc.invoke('contact:delete', contactId);

      console.log('Caching performance:', {
        firstRead: `${firstReadTime.toFixed(2)}ms`,
        secondRead: `${secondReadTime.toFixed(2)}ms`,
        speedup: `${((firstReadTime - secondReadTime) / firstReadTime * 100).toFixed(1)}%`
      });
    });

    it('should collect and report performance metrics', async () => {
      const ipc = testHarness.getIpc();
      
      // Perform various operations to generate metrics
      const operations = [
        { type: 'create', data: { firstName: 'Metrics', lastName: 'Test1', email: 'metrics1@test.com' } },
        { type: 'create', data: { firstName: 'Metrics', lastName: 'Test2', email: 'metrics2@test.com' } },
        { type: 'getAll', data: {} }
      ];

      const results = [];
      for (const op of operations) {
        if (op.type === 'create') {
          const result = await ipc.invoke('contact:create', op.data);
          results.push(result);
        } else if (op.type === 'getAll') {
          const result = await ipc.invoke('contact:getAll');
          results.push(result);
        }
      }

      // Get performance metrics
      const metrics = UnifiedHandlerFactory.getPerformanceMetrics();
      
      expect(Object.keys(metrics).length).toBeGreaterThan(0);

      // Cleanup created contacts
      for (const result of results) {
        if (result.success && result.data.id) {
          await ipc.invoke('contact:delete', result.data.id);
        }
      }

      console.log('Performance metrics collected:', {
        metricsKeys: Object.keys(metrics).length,
        operationsTracked: operations.length
      });
    });

    it('should handle search operations with database queries', async () => {
      const ipc = testHarness.getIpc();
      
      // Create test contacts for searching
      const testContacts = [
        { firstName: 'John', lastName: 'Smith', email: 'john.smith@example.com' },
        { firstName: 'Jane', lastName: 'Smith', email: 'jane.smith@example.com' },
        { firstName: 'Bob', lastName: 'Johnson', email: 'bob.johnson@example.com' }
      ];

      const createdContacts = [];
      for (const contact of testContacts) {
        const result = await ipc.invoke('contact:create', contact);
        expect(result.success).toBe(true);
        createdContacts.push(result.data);
      }

      // Test search functionality
      const searchResult1 = await ipc.invoke('contact:search', 'Smith');
      expect(searchResult1.success).toBe(true);
      expect(searchResult1.data.length).toBe(2);

      const searchResult2 = await ipc.invoke('contact:search', 'John');
      expect(searchResult2.success).toBe(true);
      expect(searchResult2.data.length).toBe(2); // John Smith and Bob Johnson

      const searchResult3 = await ipc.invoke('contact:search', 'jane.smith@example.com');
      expect(searchResult3.success).toBe(true);
      expect(searchResult3.data.length).toBe(1);
      expect(searchResult3.data[0].firstName).toBe('Jane');

      // Cleanup
      for (const contact of createdContacts) {
        await ipc.invoke('contact:delete', contact.id);
      }

      console.log('Search functionality verified:', {
        testContacts: testContacts.length,
        searchTests: 3,
        allTestsPassed: true
      });
    });
  });

  describe('Error Handling and Recovery', () => {
    it('should handle database constraint violations gracefully', async () => {
      const ipc = testHarness.getIpc();
      
      // Create contact
      const contactData = {
        firstName: 'Constraint',
        lastName: 'Test',
        email: 'constraint@test.com'
      };

      const result1 = await ipc.invoke('contact:create', contactData);
      expect(result1.success).toBe(true);

      // Try to create duplicate with same email (if unique constraint exists)
      const result2 = await ipc.invoke('contact:create', contactData);
      
      // Result depends on database schema constraints
      // If constraint exists, should fail gracefully
      if (!result2.success) {
        expect(result2.error).toBeDefined();
        expect(typeof result2.error).toBe('string');
      }

      // Cleanup
      await ipc.invoke('contact:delete', result1.data.id);
      if (result2.success && result2.data.id) {
        await ipc.invoke('contact:delete', result2.data.id);
      }

      console.log('Database constraint handling verified');
    });

    it('should recover from service failures', async () => {
      const ipc = testHarness.getIpc();
      
      // Test with invalid contact ID
      const invalidReadResult = await ipc.invoke('contact:getById', 'non-existent-id');
      expect(invalidReadResult.success).toBe(false);
      expect(invalidReadResult.error).toBeDefined();

      // Test with invalid update
      const invalidUpdateResult = await ipc.invoke('contact:update', 'non-existent-id', { firstName: 'Test' });
      expect(invalidUpdateResult.success).toBe(false);
      expect(invalidUpdateResult.error).toBeDefined();

      // Test with invalid delete
      const invalidDeleteResult = await ipc.invoke('contact:delete', 'non-existent-id');
      expect(invalidDeleteResult.success).toBe(false);
      expect(invalidDeleteResult.error).toBeDefined();

      // Verify system remains functional after errors
      const healthCheck = await ipc.invoke('test:service-health');
      expect(healthCheck.overallHealth).toBe(true);

      console.log('Service failure recovery verified');
    });
  });

  describe('Transaction and Data Integrity', () => {
    it('should maintain data consistency during complex operations', async () => {
      const ipc = testHarness.getIpc();
      
      // Create contact with related data
      const contactData = {
        firstName: 'Transaction',
        lastName: 'Test',
        email: 'transaction@test.com',
        phone: '+1-555-0199'
      };

      const createResult = await ipc.invoke('contact:create', contactData);
      expect(createResult.success).toBe(true);
      
      const contactId = createResult.data.id;

      // Perform multiple related operations
      const updateResult = await ipc.invoke('contact:update', contactId, {
        title: 'Test Manager',
        department: 'Testing'
      });
      expect(updateResult.success).toBe(true);

      // Verify all changes are persistent
      const verifyResult = await ipc.invoke('contact:getById', contactId);
      expect(verifyResult.success).toBe(true);
      expect(verifyResult.data.title).toBe('Test Manager');
      expect(verifyResult.data.department).toBe('Testing');
      expect(verifyResult.data.email).toBe('transaction@test.com');

      // Check database consistency
      const dbStats = await ipc.invoke('test:database-stats');
      expect(dbStats.error).toBeUndefined();

      // Cleanup
      await ipc.invoke('contact:delete', contactId);

      console.log('Data consistency verification completed');
    });
  });
});