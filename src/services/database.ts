// SPDX-License-Identifier: EUPL-1.2
/**
 * Database Service - LEGACY STUB FOR TEST COMPATIBILITY
 *
 * WARNING: This is a stub re-export to support legacy tests with incorrect imports.
 * The actual PersonalFlow architecture uses DatabaseAccess from src/services/kg/.
 *
 * For production code, import from:
 * - import type { DatabaseService } from '../types/services';
 * - Use DatabaseAccess from src/services/kg/DatabaseAccess
 *
 * DO NOT use this file in production code.
 */

import Database from 'better-sqlite3';

/**
 * Stub DatabaseService for legacy test compatibility
 */
class DatabaseService {
  private db: Database.Database | null = null;

  constructor(private dbPath?: string) {}

  static async getInstance(dbPath: string): Promise<DatabaseService> {
    const instance = new DatabaseService(dbPath);
    await instance.initialize();
    return instance;
  }

  async initialize(): Promise<void> {
    if (this.dbPath) {
      this.db = new Database(this.dbPath);
    }
  }

  async shutdown(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  getDb(): Database.Database {
    if (!this.db) {
      throw new Error('Database not initialized');
    }
    return this.db;
  }
}

export default DatabaseService;
export type { DatabaseService };
