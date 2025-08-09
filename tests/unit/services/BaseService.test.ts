import { jest } from '@jest/globals';
import { BaseService } from '../../../src/services/BaseService';
import type { DatabaseService as DatabaseServiceType } from '../../../src/types/services';

// Mock logger without TDZ
jest.mock('../../../src/utils/logger', () => {
  const mock = {
    info: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    warn: jest.fn(),
  };
  (global as any).__baseServiceLogger = mock;
  return { logger: mock };
});

// Create a concrete test service extending BaseService
class TestService extends BaseService {
  public initializeServiceCalled = false;
  public initializeServiceError: Error | null = null;

  constructor(serviceName: string, db?: DatabaseServiceType) {
    super(serviceName, db);
  }

  protected async initializeService(): Promise<void> {
    this.initializeServiceCalled = true;
    if (this.initializeServiceError) {
      throw this.initializeServiceError;
    }
    // Simulate some initialization work
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  // Public wrapper for testing protected methods
  public async callWithErrorHandling<T>(
    operation: () => Promise<T>,
    operationName: string
  ) {
    return (this as any).withErrorHandling(operation, operationName);
  }

  public async testEnsureInitialized(): Promise<ReturnType<any>> {
    return (this as any).ensureInitialized();
  }

  public testEnsureInitializedSync(): void {
    this.ensureInitializedSync();
  }
}

// Mock database service
const createMockDatabase = (
  connected: boolean = true,
  initializeSuccess: boolean = true
): DatabaseServiceType => ({
  isConnected: jest.fn().mockReturnValue(connected),
  initialize: jest.fn().mockImplementation(async () => {
    if (!initializeSuccess) {
      throw new Error('Database initialization failed');
    }
  }),
  dbGet: jest.fn().mockResolvedValue({ result: 1 }),
  dbAll: jest.fn(),
  dbRun: jest.fn(),
  dbExec: jest.fn(),
  shutdown: jest.fn(),
  beginTransaction: jest.fn(),
  commitTransaction: jest.fn(),
  rollbackTransaction: jest.fn(),
  backup: jest.fn(),
  restore: jest.fn(),
  vacuum: jest.fn(),
  getTableInfo: jest.fn(),
  getTableNames: jest.fn(),
  getIndexes: jest.fn(),
  createIndex: jest.fn(),
  dropIndex: jest.fn(),
  getVersion: jest.fn(),
  migrate: jest.fn(),
  runMigrations: jest.fn(),
  revertLastMigration: jest.fn(),
  createMigration: jest.fn(),
  getPendingMigrations: jest.fn(),
  getExecutedMigrations: jest.fn(),
  getRawDatabase: jest.fn(),
  getEncryptionKeyStatus: jest.fn(),
  migrateLegacyEncryptionKey: jest.fn(),
  regenerateEncryptionKey: jest.fn(),
  getCurrentEncryptionKey: jest.fn(),
});

describe('BaseService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    test('should initialize with service name and optional database', () => {
      const db = createMockDatabase();
      const service = new TestService('TestService', db);

      expect(service.getServiceName()).toBe('TestService');
      expect(service.isInitialized()).toBe(false);
    });

    test('should work without database service', () => {
      const service = new TestService('TestService');

      expect(service.getServiceName()).toBe('TestService');
      expect(service.isInitialized()).toBe(false);
    });
  });

  describe('initialize', () => {
    test('should initialize successfully without database', async () => {
      const service = new TestService('TestService');

      await service.initialize();

      expect(service.isInitialized()).toBe(true);
      expect(service.initializeServiceCalled).toBe(true);
      expect((global as any).__baseServiceLogger.info).toHaveBeenCalledWith(
        'TestService initialized successfully'
      );
    });

    test('should initialize successfully with connected database', async () => {
      const db = createMockDatabase(true);
      const service = new TestService('TestService', db);

      await service.initialize();

      expect(service.isInitialized()).toBe(true);
      expect(service.initializeServiceCalled).toBe(true);
      expect(db.initialize).not.toHaveBeenCalled(); // Already connected
      expect((global as any).__baseServiceLogger.info).toHaveBeenCalledWith(
        'TestService initialized successfully'
      );
    });

    test('should initialize database if not connected', async () => {
      const db = createMockDatabase(false);
      // Mock the database to become connected after initialize
      (db.isConnected as jest.Mock)
        .mockReturnValueOnce(false)
        .mockReturnValue(true);

      const service = new TestService('TestService', db);

      await service.initialize();

      expect(service.isInitialized()).toBe(true);
      expect(db.initialize).toHaveBeenCalled();
      expect(db.dbGet).toHaveBeenCalledWith('SELECT 1');
    });

    test('should not initialize twice', async () => {
      const service = new TestService('TestService');

      await service.initialize();
      await service.initialize(); // Second call

      expect(service.initializeServiceCalled).toBe(true);
      expect((global as any).__baseServiceLogger.info).toHaveBeenCalledTimes(1);
    });

    test('should handle database connection failure', async () => {
      const db = createMockDatabase(false, false);
      (db.isConnected as jest.Mock).mockReturnValue(false);

      const service = new TestService('TestService', db);

      await expect(service.initialize()).rejects.toThrow(
        'Database initialization failed'
      );
      expect(service.isInitialized()).toBe(false);
      expect((global as any).__baseServiceLogger.error).toHaveBeenCalledWith(
        'Failed to initialize TestService:',
        expect.objectContaining({
          error: 'Database initialization failed',
        })
      );
    });

    test('should handle database failing to connect after initialization', async () => {
      const db = createMockDatabase(false);
      (db.isConnected as jest.Mock).mockReturnValue(false); // Never becomes connected

      const service = new TestService('TestService', db);

      await expect(service.initialize()).rejects.toThrow(
        'Database failed to connect after initialization'
      );
      expect(service.isInitialized()).toBe(false);
    });

    test('should handle service-specific initialization errors', async () => {
      const service = new TestService('TestService');
      service.initializeServiceError = new Error(
        'Service initialization failed'
      );

      await expect(service.initialize()).rejects.toThrow(
        'Service initialization failed'
      );
      expect(service.isInitialized()).toBe(false);
      expect((global as any).__baseServiceLogger.error).toHaveBeenCalledWith(
        'Failed to initialize TestService:',
        expect.objectContaining({
          error: 'Service initialization failed',
        })
      );
    });

    test('should handle database connectivity test failure with retries', async () => {
      const db = createMockDatabase(false);
      (db.isConnected as jest.Mock)
        .mockReturnValueOnce(false)
        .mockReturnValue(true);
      (db.dbGet as jest.Mock).mockRejectedValue(
        new Error('Connection test failed')
      );

      const service = new TestService('TestService', db);

      await expect(service.initialize()).rejects.toThrow(
        'Database connectivity test failed'
      );
      expect(db.dbGet).toHaveBeenCalledTimes(3); // Should retry 3 times
    });
  });

  describe('ensureInitialized', () => {
    test('should initialize if not already initialized', async () => {
      const service = new TestService('TestService');

      const result = await (service as any).callWithErrorHandling(async () => {
        return 'success';
      }, 'test operation');

      expect(result.success).toBe(true);
      expect(result.data).toBe('success');
    });

    test('should return failure result if database connection is lost', async () => {
      const db = createMockDatabase(true);
      const service = new TestService('TestService', db);
      
      await service.initialize();
      
      // Simulate database connection loss
      (db.isConnected as jest.Mock).mockReturnValue(false);

      const result = await service.testEnsureInitialized();

      expect(result.success).toBe(false);
      expect(result.error).toBe('TestService database connection lost');
    });
  });

  describe('ensureInitializedSync', () => {
    test('should throw if not initialized', () => {
      const service = new TestService('TestService');

      expect(() => service.testEnsureInitializedSync()).toThrow(
        'TestService not initialized. Call initialize() first.'
      );
    });

    test('should not throw if initialized', async () => {
      const service = new TestService('TestService');
      await service.initialize();

      expect(() => service.testEnsureInitializedSync()).not.toThrow();
    });

    test('should throw if database not connected', async () => {
      const db = createMockDatabase(true);
      const service = new TestService('TestService', db);

      await service.initialize();

      // Simulate database connection loss
      (db.isConnected as jest.Mock).mockReturnValue(false);

      expect(() => service.testEnsureInitializedSync()).toThrow(
        'TestService database not connected'
      );
    });
  });

  describe('withErrorHandling', () => {
    test('should wrap operation with proper error handling', async () => {
      const service = new TestService('TestService');
      const operation = jest.fn().mockResolvedValue('success');

      const result = await (service as any).callWithErrorHandling(operation, 'test operation');

      expect(result.success).toBe(true);
      expect(result.data).toBe('success');
      expect(operation).toHaveBeenCalled();
    });

    test('should return failure result on operation errors', async () => {
      const service = new TestService('TestService');
      const operationError = new Error('Operation failed');
      const operation = jest.fn().mockRejectedValue(operationError);

      const result = await (service as any).callWithErrorHandling(operation, 'test operation');
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Operation failed');
    });
  });

  describe('shutdown', () => {
    test('should reset initialization state and log shutdown', async () => {
      const service = new TestService('TestService');
      await service.initialize();

      await service.shutdown();

      expect(service.isInitialized()).toBe(false);
      expect((global as any).__baseServiceLogger.info).toHaveBeenCalledWith(
        'TestService shutdown completed'
      );
    });
  });

  describe('utility methods', () => {
    test('getServiceName should return service name', () => {
      const service = new TestService('MyTestService');
      expect(service.getServiceName()).toBe('MyTestService');
    });

    test('isInitialized should return initialization state', async () => {
      const service = new TestService('TestService');

      expect(service.isInitialized()).toBe(false);

      await service.initialize();

      expect(service.isInitialized()).toBe(true);
    });
  });
});
