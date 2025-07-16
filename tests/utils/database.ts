import path from 'path';
import fs from 'fs';
import os from 'os';

// Mock DatabaseService for testing
export class TestDatabaseService {
  private static instance: any = null;
  private static tempDir: string | null = null;
  private db: any = null;

  static async setup(): Promise<any> {
    if (!this.instance) {
      this.tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-test-'));
      
      // Create a mock database service for testing
      this.instance = {
        isConnected: jest.fn().mockReturnValue(true),
        initialize: jest.fn().mockResolvedValue(undefined),
        close: jest.fn().mockResolvedValue(undefined),
        shutdown: jest.fn().mockResolvedValue(undefined),
        
        // Database operations
        dbRun: jest.fn().mockImplementation(async (sql: string, params?: any) => {
          // Simple mock implementation
          if (sql.includes('INSERT')) {
            return { changes: 1, lastID: Math.floor(Math.random() * 1000) };
          }
          return { changes: 1 };
        }),
        
        dbAll: jest.fn().mockImplementation(async (sql: string, params?: any) => {
          // Return mock data based on query type
          if (sql.includes('contacts')) {
            return [];
          }
          if (sql.includes('organizations')) {
            return [];
          }
          return [];
        }),
        
        dbGet: jest.fn().mockImplementation(async (sql: string, params?: any) => {
          return null;
        }),
        
        dbExec: jest.fn().mockResolvedValue(undefined),
        
        // Transaction methods
        beginTransaction: jest.fn().mockResolvedValue(undefined),
        commitTransaction: jest.fn().mockResolvedValue(undefined),
        rollbackTransaction: jest.fn().mockResolvedValue(undefined),
        
        // Encryption methods
        encrypt: jest.fn((data: string) => `encrypted:${data || ''}`),
        decrypt: jest.fn((data: string) => {
          if (!data || typeof data !== 'string' || !data.includes('encrypted:')) {
            return '';
          }
          return data.replace('encrypted:', '');
        }),
        
        // Utility methods
        sqlEscape: jest.fn((str: string) => {
          if (!str) return '';
          return str.replace(/'/g, "''");
        }),
        
        // Path management
        setDatabasePaths: jest.fn(),
        getDatabasePath: jest.fn().mockReturnValue(':memory:'),
        
        // Backup and maintenance
        backup: jest.fn().mockResolvedValue(undefined),
        restore: jest.fn().mockResolvedValue(undefined),
        vacuum: jest.fn().mockResolvedValue(undefined),
      };
      
      // Set up global reference if needed
      if (typeof global !== 'undefined') {
        global.setTestDbService?.(this.instance);
      }
    }
    return this.instance;
  }

  static async teardown(): Promise<void> {
    if (this.instance) {
      try {
        await this.instance.close();
      } catch (error) {
        console.warn('Error closing test database:', error);
      }
      this.instance = null;
    }
    
    if (this.tempDir) {
      try {
        fs.rmSync(this.tempDir, { recursive: true, force: true });
      } catch (error) {
        console.warn('Error cleaning up test directory:', error);
      }
      this.tempDir = null;
    }
  }

  static async reset(): Promise<void> {
    if (this.instance) {
      // Reset all mock implementations
      Object.values(this.instance).forEach((method: any) => {
        if (jest.isMockFunction(method)) {
          method.mockClear();
        }
      });
      
      // Re-setup the default mock implementations
      this.instance.dbRun.mockImplementation(async (sql: string, params?: any) => {
        if (sql.includes('INSERT')) {
          return { changes: 1, lastID: Math.floor(Math.random() * 1000) };
        }
        return { changes: 1 };
      });
      
      this.instance.dbAll.mockImplementation(async (sql: string, params?: any) => {
        return [];
      });
      
      this.instance.dbGet.mockImplementation(async (sql: string, params?: any) => {
        return null;
      });
    }
  }

  static getInstance(): any {
    return this.instance;
  }
}

// Export singleton pattern helpers
export const setupTestDatabase = TestDatabaseService.setup;
export const teardownTestDatabase = TestDatabaseService.teardown;
export const resetTestDatabase = TestDatabaseService.reset;
