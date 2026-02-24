import { vi } from 'vitest';

/**
 * Factory function to create mock database service.
 */
export function createMockDatabaseService() {
  return {
    isConnected: vi.fn().mockReturnValue(true),
    initialize: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    shutdown: vi.fn().mockResolvedValue(undefined),
    dbRun: vi.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
    dbGet: vi.fn().mockResolvedValue(null),
    dbAll: vi.fn().mockResolvedValue([]),
    beginTransaction: vi.fn().mockResolvedValue(undefined),
    commitTransaction: vi.fn().mockResolvedValue(undefined),
    rollbackTransaction: vi.fn().mockResolvedValue(undefined),
    encrypt: vi.fn().mockImplementation((data: any) => `encrypted:${data}`),
    decrypt: vi
      .fn()
      .mockImplementation((data: any) =>
        typeof data === 'string' ? data.replace('encrypted:', '') : ''
      ),
    sqlEscape: vi.fn().mockImplementation((str: any) => str?.replace(/'/g, "''")),
    prepare: vi.fn().mockReturnValue({
      run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
      get: vi.fn().mockReturnValue(null),
      all: vi.fn().mockReturnValue([]),
      finalize: vi.fn(),
    }),
  };
}

/**
 * Factory function to create better-sqlite3 mock with in-memory storage.
 */
export function createBetterSqliteMock() {
  const createMockDatabase = () => {
    // Instance-specific in-memory storage
    const tables: Record<string, any[]> = {};

    const createMockPreparedStatement = (sql: string) => {
      return {
        run: vi.fn().mockImplementation((...params: any[]) => {
          // Parse INSERT statements
          const insertMatch = sql.match(/INSERT INTO (\w+)/i);
          if (insertMatch) {
            const tableName = insertMatch[1];
            if (!tables[tableName]) tables[tableName] = [];

            // Create row object from params
            const row: Record<string, any> = {};
            const valuesMatch = sql.match(/VALUES\s*\(([\s\S]*?)\)/i);
            if (valuesMatch) {
              const placeholders = valuesMatch[1].split(',').map((p) => p.trim());
              const columnsMatch = sql.match(/\(([^)]+)\)\s*VALUES/i);
              if (columnsMatch) {
                const columns = columnsMatch[1].split(',').map((c) => c.trim());
                columns.forEach((col, i) => {
                  row[col] = params[i];
                });
                tables[tableName].push(row);
              }
            }
            return { changes: 1, lastInsertRowid: tables[tableName].length };
          }

          // Parse UPDATE statements
          const updateMatch = sql.match(/UPDATE (\w+)/i);
          if (updateMatch) {
            const tableName = updateMatch[1];
            if (tables[tableName]) {
              const setMatch = sql.match(/SET\s+([\s\S]+?)\s+WHERE/i);
              const whereMatch = sql.match(/WHERE\s+([\s\S]+)/i);

              if (setMatch && whereMatch) {
                // Parse WHERE clause
                const whereClause = whereMatch[1].trim();
                let changedCount = 0;

                // Handle complex WHERE clauses like (col1 = ? OR col2 = ?)
                tables[tableName].forEach((row) => {
                  let matches = false;

                  // Check for OR conditions
                  if (whereClause.includes(' OR ')) {
                    const orConditions = whereClause.split(' OR ');
                    matches = orConditions.some((condition) => {
                      const match = condition.match(/(\w+)\s*=\s*\?/);
                      if (match) {
                        const col = match[1];
                        const val =
                          params[
                            params.length -
                              orConditions.length +
                              orConditions.indexOf(condition)
                          ];
                        return row[col] === val;
                      }
                      return false;
                    });
                  } else {
                    // Simple WHERE col = ?
                    const simpleMatch = whereClause.match(/(\w+)\s*=\s*\?/);
                    if (simpleMatch) {
                      const col = simpleMatch[1];
                      const val = params[params.length - 1];
                      matches = row[col] === val;
                    }
                  }

                  if (matches) {
                    // Parse SET clause and update row
                    const setPairs = setMatch[1].split(',');
                    setPairs.forEach((pair, i) => {
                      const [col] = pair.trim().split('=');
                      row[col.trim()] = params[i];
                    });
                    changedCount++;
                  }
                });

                return { changes: changedCount, lastInsertRowid: 0 };
              }
              return { changes: 1 };
            }
          }

          return { changes: 0, lastInsertRowid: 0 };
        }),
        get: vi.fn().mockImplementation((...params: any[]) => {
          const selectMatch = sql.match(/SELECT .+ FROM (\w+)/i);
          if (selectMatch) {
            const tableName = selectMatch[1];
            if (tables[tableName] && tables[tableName].length > 0) {
              // Return first matching row
              const whereMatch = sql.match(/WHERE\s+(\w+)\s*=\s*\?/i);
              if (whereMatch && params.length > 0) {
                const column = whereMatch[1];
                const value = params[0];
                return (
                  tables[tableName].find((row) => row[column] === value) || null
                );
              }
              return tables[tableName][0];
            }
          }
          return null;
        }),
        all: vi.fn().mockImplementation((...params: any[]) => {
          const selectMatch = sql.match(/SELECT .+ FROM (\w+)/i);
          if (selectMatch) {
            const tableName = selectMatch[1];
            return tables[tableName] || [];
          }
          return [];
        }),
        finalize: vi.fn(),
      };
    };

    const mockDatabase = {
      prepare: vi.fn((sql: string) => createMockPreparedStatement(sql)),
      exec: vi.fn().mockImplementation((sql: string) => {
        // Handle CREATE TABLE statements
        const createMatch = sql.match(/CREATE TABLE (\w+)/gi);
        if (createMatch) {
          createMatch.forEach((stmt) => {
            const tableMatch = stmt.match(/CREATE TABLE (\w+)/i);
            if (tableMatch) {
              tables[tableMatch[1]] = [];
            }
          });
        }
      }),
      close: vi.fn(),
      pragma: vi.fn().mockReturnValue([]),
      transaction: vi.fn().mockImplementation((fn: Function) => fn),
    };

    return mockDatabase;
  };

  return { default: vi.fn(() => createMockDatabase()) };
}

/**
 * Register all service-related mocks.
 */
export function setupServiceMocks() {
  // Mock better-sqlite3 for database operations
  vi.mock('better-sqlite3', () => createBetterSqliteMock());
  vi.mock('better-sqlite3-multiple-ciphers', () => createBetterSqliteMock());

  // Mock SecureStorageService
  vi.mock('../../src/services/SecureStorageService', () => ({
    SecureStorageService: vi.fn().mockImplementation(() => ({
      isAvailable: vi.fn().mockReturnValue(true),
      generateEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
        const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
        return Promise.resolve({
          success: true,
          data: key,
        });
      }),
      getEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
        const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
        return Promise.resolve({
          success: true,
          data: key,
        });
      }),
      setEncryptionKey: vi.fn().mockResolvedValue({
        success: true,
        data: undefined,
      }),
      deleteEncryptionKey: vi.fn().mockResolvedValue({
        success: true,
        data: true,
      }),
      migrateKeyToSecureStorage: vi.fn().mockImplementation((keyId: string) => {
        const key = Buffer.alloc(
          32,
          `migrated-key-${keyId}`.repeat(10).slice(0, 32)
        );
        return Promise.resolve({
          success: true,
          data: key,
        });
      }),
    })),
    secureStorage: {
      isAvailable: vi.fn().mockReturnValue(true),
      generateEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
        const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
        return Promise.resolve({
          success: true,
          data: key,
        });
      }),
      getEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
        const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
        return Promise.resolve({
          success: true,
          data: key,
        });
      }),
      setEncryptionKey: vi.fn().mockResolvedValue({
        success: true,
        data: undefined,
      }),
      deleteEncryptionKey: vi.fn().mockResolvedValue({
        success: true,
        data: true,
      }),
      migrateKeyToSecureStorage: vi.fn().mockImplementation((keyId: string) => {
        const key = Buffer.alloc(
          32,
          `migrated-key-${keyId}`.repeat(10).slice(0, 32)
        );
        return Promise.resolve({
          success: true,
          data: key,
        });
      }),
    },
  }));

  // Mock service manager to avoid circular dependencies
  vi.mock('@/electron/serviceManager', () => ({
    getServices: vi.fn().mockReturnValue({
      analyticsService: {
        trackError: vi.fn().mockResolvedValue(undefined),
      },
    }),
  }));

  // Mock DIServiceManager
  vi.mock('../../src/services/di/DIServiceManager', () => ({
    DIServiceManager: vi.fn().mockImplementation(() => ({
      initialize: vi
        .fn()
        .mockResolvedValue({ success: true, data: { servicesInitialized: 5 } }),
      shutdown: vi.fn().mockResolvedValue(undefined),
      getService: vi.fn().mockImplementation((name: string) => {
        const mockServices = {
          DatabaseService: createMockDatabaseService(),
          ContactService: {
            create: vi
              .fn()
              .mockResolvedValue({
                success: true,
                data: { id: 'mock-contact-id' },
              }),
            getById: vi.fn().mockResolvedValue({ success: true, data: null }),
            getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
            update: vi
              .fn()
              .mockResolvedValue({
                success: true,
                data: { id: 'mock-contact-id' },
              }),
            delete: vi.fn().mockResolvedValue({ success: true, data: true }),
            checkDuplicates: vi
              .fn()
              .mockResolvedValue({
                success: true,
                data: { hasDuplicates: false },
              }),
            initialize: vi.fn().mockResolvedValue({ success: true }),
            shutdown: vi.fn().mockResolvedValue(undefined),
          },
          CompanyService: {
            create: vi
              .fn()
              .mockResolvedValue({
                success: true,
                data: { id: 'mock-company-id' },
              }),
            getById: vi.fn().mockResolvedValue({ success: true, data: null }),
            getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
            update: vi
              .fn()
              .mockResolvedValue({
                success: true,
                data: { id: 'mock-company-id' },
              }),
            delete: vi.fn().mockResolvedValue({ success: true, data: true }),
            extractFromContact: vi
              .fn()
              .mockResolvedValue({ success: true, data: null }),
            initialize: vi.fn().mockResolvedValue({ success: true }),
            shutdown: vi.fn().mockResolvedValue(undefined),
          },
          AIService: {
            generateText: vi
              .fn()
              .mockResolvedValue({ success: true, data: 'Mock AI response' }),
            analyzeText: vi
              .fn()
              .mockResolvedValue({
                success: true,
                data: { sentiment: 'neutral' },
              }),
            embedText: vi
              .fn()
              .mockResolvedValue({ success: true, data: new Float32Array(128) }),
            isConfigured: vi.fn().mockReturnValue(true),
            initialize: vi.fn().mockResolvedValue({ success: true }),
            shutdown: vi.fn().mockResolvedValue(undefined),
          },
        };
        return mockServices[name] || null;
      }),
      getServices: vi.fn().mockReturnValue({
        DatabaseService: createMockDatabaseService(),
      }),
      isServiceAvailable: vi.fn().mockReturnValue(true),
      triggerComprehensiveRefresh: vi
        .fn()
        .mockResolvedValue({ success: true, data: 'Refresh completed' }),
    })),
  }));

  // Mock TransformersService
  vi.mock('../../src/services/TransformersService', () => ({
    default: vi.fn().mockImplementation(() => ({
      initialize: vi.fn().mockResolvedValue(true),
      generateEmbedding: vi
        .fn()
        .mockResolvedValue(new Float32Array([0.1, 0.2, 0.3])),
      isAvailable: vi.fn().mockReturnValue(true),
      shutdown: vi.fn().mockResolvedValue(undefined),
    })),
  }));

  // Mock DatabaseEncryptionService
  vi.mock(
    '../../src/services/database/security/DatabaseEncryptionService',
    () => ({
      DatabaseEncryptionService: vi.fn().mockImplementation(() => ({
        initialize: vi.fn().mockResolvedValue(true),
        encrypt: vi.fn().mockImplementation((data) => `encrypted:${data}`),
        decrypt: vi
          .fn()
          .mockImplementation((data) => data.replace('encrypted:', '')),
        shutdown: vi.fn().mockResolvedValue(undefined),
      })),
    })
  );

  // Mock CompanyEntityMixin
  vi.mock('../../src/services/company/CompanyEntityMixin', () => ({
    CompanyEntityMixin: vi.fn().mockImplementation(() => ({
      entityToCompany: vi.fn().mockImplementation((entity) => {
        if (!entity) return null;
        const properties =
          typeof entity.properties === 'string'
            ? JSON.parse(entity.properties)
            : entity.properties || {};
        return {
          id: entity.id,
          name: entity.name,
          domain: properties.domain,
          industry: properties.industry,
          created_at: entity.created_at,
          updated_at: entity.updated_at,
        };
      }),
      updateCompanyEntity: vi.fn().mockResolvedValue(undefined),
    })),
  }));

  // Mock update handlers
  vi.mock('../../src/electron/handlers/simpleUpdateHandlers', () => ({
    registerSimpleUpdateHandlers: vi.fn().mockResolvedValue(undefined),
    cleanupUpdateHandlers: vi.fn(),
  }));
}

/**
 * Make createMockDatabaseService available globally for test utilities.
 */
export function setupGlobalServiceMocks() {
  global.createMockDatabaseService = createMockDatabaseService;
}
