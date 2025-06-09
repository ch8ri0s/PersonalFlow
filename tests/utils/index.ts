// Export all test utilities for easy importing
export * from './factories';
export * from './reactTestUtils';
export * from './database';
export * from './realDatabaseTest';

// Convenience re-exports for common patterns
export { createMockContact, createMockOrganization, createBulkContacts } from './factories';
export { renderWithRouter, createMockElectronAPI, createUserEventHelpers } from './reactTestUtils';
export { setupTestDatabase, teardownTestDatabase, resetTestDatabase } from './database';
export { 
  createTestDb, 
  getTestDb, 
  destroyTestDb, 
  resetTestDb, 
  queryTestDb,
  verifyTestDbState 
} from './realDatabaseTest';

// Common test patterns and helpers
export const testPatterns = {
  // Standard test lifecycle for services with database
  async setupServiceTest(serviceName: string, options: { useRealDb?: boolean } = {}) {
    const { useRealDb = true } = options;
    
    if (useRealDb) {
      const dbService = await createTestDb(serviceName, {
        useMemory: true,
        initializeSchema: true,
        seedData: false
      });
      return { dbService };
    } else {
      const dbService = await setupTestDatabase();
      return { dbService };
    }
  },

  async teardownServiceTest(serviceName: string, options: { useRealDb?: boolean } = {}) {
    const { useRealDb = true } = options;
    
    if (useRealDb) {
      await destroyTestDb(serviceName);
    } else {
      await teardownTestDatabase();
    }
  },

  // Standard test lifecycle for components
  setupComponentTest() {
    return {
      mockElectronAPI: createMockElectronAPI(),
      userEventHelpers: createUserEventHelpers(),
    };
  },

  // Standard test lifecycle for integration tests
  async setupIntegrationTest(testName: string) {
    const dbService = await createTestDb(testName, {
      useMemory: true,
      initializeSchema: true,
      seedData: true // Integration tests often need seed data
    });

    return {
      dbService,
      mockElectronAPI: createMockElectronAPI({
        // Override specific methods to use real database
        contacts: {
          getAll: jest.fn().mockImplementation(() => 
            dbService.dbAll('SELECT * FROM contacts')
          ),
          getById: jest.fn().mockImplementation((id) =>
            dbService.dbGet('SELECT * FROM contacts WHERE id = ?', [id])
          ),
          create: jest.fn().mockImplementation((contact) =>
            dbService.dbRun(
              'INSERT INTO contacts (id, first_name, last_name, email) VALUES (?, ?, ?, ?)',
              [contact.id, contact.firstName, contact.lastName, contact.email]
            )
          ),
        }
      })
    };
  },

  async teardownIntegrationTest(testName: string) {
    await destroyTestDb(testName);
  }
};

// Common assertions for different types of tests
export const testAssertions = {
  // Database-related assertions
  async expectDatabaseToContain(dbService: any, table: string, conditions: Record<string, any>) {
    const whereClause = Object.keys(conditions)
      .map(key => `${key} = ?`)
      .join(' AND ');
    const values = Object.values(conditions);
    
    const result = await dbService.dbGet(
      `SELECT * FROM ${table} WHERE ${whereClause}`,
      values
    );
    
    expect(result).toBeDefined();
    return result;
  },

  async expectDatabaseCount(dbService: any, table: string, expectedCount: number) {
    const result = await dbService.dbGet(`SELECT COUNT(*) as count FROM ${table}`);
    expect(result.count).toBe(expectedCount);
  },

  // Contact-specific assertions
  expectValidContact(contact: any) {
    expect(contact).toMatchObject({
      id: expect.any(String),
      firstName: expect.any(String),
      lastName: expect.any(String),
    });
    
    if (contact.email) {
      expect(contact.email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    }
  },

  // Organization-specific assertions
  expectValidOrganization(organization: any) {
    expect(organization).toMatchObject({
      id: expect.any(String),
      name: expect.any(String),
    });
    
    if (organization.domain) {
      expect(organization.domain).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9-]{1,61}[a-zA-Z0-9]\.[a-zA-Z]{2,}$/);
    }
  },

  // Electron API assertions
  expectElectronAPICall(mockAPI: any, method: string, expectedArgs?: any[]) {
    expect(mockAPI[method]).toHaveBeenCalled();
    
    if (expectedArgs) {
      expect(mockAPI[method]).toHaveBeenCalledWith(...expectedArgs);
    }
  },

  // React component assertions
  expectComponentToRender(componentName: string) {
    return expect(document.querySelector(`[data-testid="${componentName}"]`)).toBeInTheDocument();
  },

  expectComponentNotToRender(componentName: string) {
    return expect(document.querySelector(`[data-testid="${componentName}"]`)).not.toBeInTheDocument();
  }
};

// Performance testing utilities
export const performanceUtils = {
  async measureAsyncOperation<T>(operation: () => Promise<T>): Promise<{ result: T; duration: number }> {
    const start = performance.now();
    const result = await operation();
    const end = performance.now();
    
    return {
      result,
      duration: end - start
    };
  },

  expectOperationToBeFast(duration: number, maxDuration: number = 100) {
    expect(duration).toBeLessThan(maxDuration);
  },

  async expectDatabaseQueryToBeFast(dbService: any, sql: string, params: any[] = [], maxDuration: number = 50) {
    const { duration } = await this.measureAsyncOperation(() =>
      dbService.dbAll(sql, params)
    );
    
    expect(duration).toBeLessThan(maxDuration);
  }
};

// Test data management
export const testDataManager = {
  // Clean up test data after each test
  async cleanupTestData(dbService: any) {
    await resetTestDb();
  },

  // Create realistic test scenarios
  async createRealisticContactScenario(dbService: any) {
    const contacts = createBulkContacts(50, {
      organization: 'Realistic Test Corp'
    });

    for (const contact of contacts) {
      await dbService.dbRun(
        `INSERT INTO contacts (id, first_name, last_name, email, organization)
         VALUES (?, ?, ?, ?, ?)`,
        [contact.id, contact.firstName, contact.lastName, contact.email, contact.organization]
      );
    }

    return contacts;
  },

  async createLargeDatasetScenario(dbService: any, size: number = 1000) {
    const contacts = createBulkContacts(size);
    
    // Batch insert for better performance
    const batchSize = 100;
    for (let i = 0; i < contacts.length; i += batchSize) {
      const batch = contacts.slice(i, i + batchSize);
      
      const placeholders = batch.map(() => '(?, ?, ?, ?, ?)').join(', ');
      const values = batch.flatMap(contact => [
        contact.id,
        contact.firstName,
        contact.lastName,
        contact.email,
        contact.organization
      ]);

      await dbService.dbRun(
        `INSERT INTO contacts (id, first_name, last_name, email, organization) VALUES ${placeholders}`,
        values
      );
    }

    return contacts;
  }
};
