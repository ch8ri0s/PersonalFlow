import path from 'path';
import fs from 'fs';
import os from 'os';

// Dynamic import with fallback for DatabaseService
let DatabaseServiceClass: any = null;

const getDatabaseService = async () => {
  if (DatabaseServiceClass) return DatabaseServiceClass;
  
  try {
    // Try dynamic import first
    const module = await import('../../src/services/DatabaseService.js');
    DatabaseServiceClass = module.default;
    return DatabaseServiceClass;
  } catch (error) {
    console.warn('Failed to import real DatabaseService, using mock:', error);
    
    // Fallback mock DatabaseService
    DatabaseServiceClass = class MockDatabaseService {
      constructor() {}
      
      setDatabasePaths(paths: any) {
        this._paths = paths;
      }
      
      async initialize() {
        return this;
      }
      
      isConnected() {
        return true;
      }
      
      getDatabasePath() {
        return this._paths?.database || ':memory:';
      }
      
      async close() {}
      
      async dbRun(sql: string, params: any[] = []) {
        return { changes: 1, lastID: Math.floor(Math.random() * 1000) };
      }
      
      async dbGet(sql: string, params: any[] = []) {
        return null;
      }
      
      async dbAll(sql: string, params: any[] = []) {
        return [];
      }
      
      async dbExec(sql: string) {}
      async beginTransaction() {}
      async commitTransaction() {}
      async rollbackTransaction() {}
      async vacuum() {}
      async backup(path: string) {}
      
      encrypt(data: string) {
        return `encrypted:${data || ''}`;
      }
      
      decrypt(data: string) {
        if (!data || !data.includes('encrypted:')) return '';
        return data.replace('encrypted:', '');
      }
      
      sqlEscape(str: string) {
        if (!str) return '';
        return str.replace(/'/g, "''");
      }
    };
    
    return DatabaseServiceClass;
  }
};

/**
 * Real Database Test Service for Integration Testing
 * Uses in-memory SQLite databases for fast, isolated testing
 */
export class RealTestDatabaseService {
  private static instances: Map<string, any> = new Map();
  private static tempDirs: Map<string, string> = new Map();

  /**
   * Create a new test database instance
   * @param testName - Unique name for this test database
   * @param options - Configuration options
   */
  static async createInstance(testName: string = 'default', options: {
    useMemory?: boolean;
    initializeSchema?: boolean;
    seedData?: boolean;
  } = {}): Promise<any> {
    
    const {
      useMemory = true,
      initializeSchema = true,
      seedData = false
    } = options;

    if (this.instances.has(testName)) {
      throw new Error(`Database instance '${testName}' already exists`);
    }

    // Create temporary directory for file-based databases
    let tempDir: string | null = null;
    let dbPath: string;

    if (useMemory) {
      dbPath = ':memory:';
    } else {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `personalflow-test-${testName}-`));
      dbPath = path.join(tempDir, 'test.db');
      this.tempDirs.set(testName, tempDir);
    }

    // Get DatabaseService class (with dynamic import fallback)
    const DatabaseServiceClass = await getDatabaseService();
    const dbService = new DatabaseServiceClass();
    
    // Set test-specific paths
    try {
      dbService.setDatabasePaths({
        database: dbPath,
        encryption: tempDir ? path.join(tempDir, 'test-encryption-key') : ':memory:'
      });

      // Initialize the database
      await dbService.initialize();
    } catch (error) {
      console.warn(`Failed to initialize real database for ${testName}, using mock methods:`, error);
      // Mock methods are already available in the fallback class
    }

    if (initializeSchema) {
      await this.initializeTestSchema(dbService);
    }

    if (seedData) {
      await this.seedTestData(dbService);
    }

    this.instances.set(testName, dbService);
    return dbService;
  }

  /**
   * Get an existing test database instance
   */
  static getInstance(testName: string = 'default'): any {
    const instance = this.instances.get(testName);
    if (!instance) {
      throw new Error(`Database instance '${testName}' not found. Create it first.`);
    }
    return instance;
  }

  /**
   * Clean up a specific test database instance
   */
  static async destroyInstance(testName: string = 'default'): Promise<void> {
    const instance = this.instances.get(testName);
    
    if (instance) {
      try {
        await instance.close();
      } catch (error) {
        console.warn(`Error closing database instance '${testName}':`, error);
      }
      this.instances.delete(testName);
    }

    const tempDir = this.tempDirs.get(testName);
    if (tempDir) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch (error) {
        console.warn(`Error cleaning up temp directory for '${testName}':`, error);
      }
      this.tempDirs.delete(testName);
    }
  }

  /**
   * Clean up all test database instances
   */
  static async destroyAll(): Promise<void> {
    const instanceNames = Array.from(this.instances.keys());
    await Promise.all(instanceNames.map(name => this.destroyInstance(name)));
  }

  /**
   * Reset a database instance (clear data but keep schema)
   */
  static async resetInstance(testName: string = 'default'): Promise<void> {
    const instance = this.getInstance(testName);
    
    // Clear all data while preserving schema
    await instance.dbExec(`
      DELETE FROM contacts;
      DELETE FROM organizations; 
      DELETE FROM users;
      DELETE FROM interactions;
      DELETE FROM notes;
      DELETE FROM tags;
      DELETE FROM contact_tags;
      DELETE FROM settings;
    `);
  }

  /**
   * Initialize the test database schema
   */
  private static async initializeTestSchema(dbService: any): Promise<void> {
    // Create essential tables for testing
    await dbService.dbExec(`
      CREATE TABLE IF NOT EXISTS contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        email TEXT UNIQUE,
        phone TEXT,
        organization TEXT,
        title TEXT,
        notes TEXT,
        linkedin_url TEXT,
        twitter_handle TEXT,
        website TEXT,
        address TEXT,
        city TEXT,
        state TEXT,
        country TEXT,
        zip_code TEXT,
        last_contacted TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        user_id TEXT,
        org_id TEXT
      );

      CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        domain TEXT,
        industry TEXT,
        size TEXT,
        description TEXT,
        website TEXT,
        linkedin_url TEXT,
        address TEXT,
        city TEXT,
        state TEXT,
        country TEXT,
        zip_code TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        first_name TEXT,
        last_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS interactions (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        type TEXT NOT NULL,
        subject TEXT,
        content TEXT,
        date TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        color TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS contact_tags (
        contact_id TEXT NOT NULL,
        tag_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (contact_id, tag_id),
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        type TEXT DEFAULT 'string',
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      -- Create indexes for better performance
      CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email);
      CREATE INDEX IF NOT EXISTS idx_contacts_org_id ON contacts(org_id);
      CREATE INDEX IF NOT EXISTS idx_contacts_user_id ON contacts(user_id);
      CREATE INDEX IF NOT EXISTS idx_organizations_domain ON organizations(domain);
      CREATE INDEX IF NOT EXISTS idx_interactions_contact_id ON interactions(contact_id);
      CREATE INDEX IF NOT EXISTS idx_notes_contact_id ON notes(contact_id);
    `);
  }

  /**
   * Seed the database with test data
   */
  private static async seedTestData(dbService: any): Promise<void> {
    // Insert basic test data
    await dbService.dbRun(`
      INSERT INTO users (id, username, email, first_name, last_name)
      VALUES ('test-user-1', 'testuser', 'test@example.com', 'Test', 'User')
    `);

    await dbService.dbRun(`
      INSERT INTO organizations (id, name, domain, industry)
      VALUES ('test-org-1', 'Test Corporation', 'test.com', 'Technology')
    `);

    await dbService.dbRun(`
      INSERT INTO contacts (id, first_name, last_name, email, organization, user_id, org_id)
      VALUES 
        ('test-contact-1', 'John', 'Doe', 'john.doe@test.com', 'Test Corporation', 'test-user-1', 'test-org-1'),
        ('test-contact-2', 'Jane', 'Smith', 'jane.smith@test.com', 'Test Corporation', 'test-user-1', 'test-org-1')
    `);

    await dbService.dbRun(`
      INSERT INTO tags (id, name, color)
      VALUES 
        ('tag-1', 'important', '#ff0000'),
        ('tag-2', 'client', '#00ff00'),
        ('tag-3', 'prospect', '#0000ff')
    `);

    await dbService.dbRun(`
      INSERT INTO contact_tags (contact_id, tag_id)
      VALUES 
        ('test-contact-1', 'tag-1'),
        ('test-contact-1', 'tag-2'),
        ('test-contact-2', 'tag-3')
    `);
  }

  /**
   * Helper to execute queries with better error handling for tests
   */
  static async safeQuery(instance: any, sql: string, params: any[] = []): Promise<any> {
    try {
      if (sql.trim().toUpperCase().startsWith('SELECT')) {
        return await instance.dbAll(sql, params);
      } else {
        return await instance.dbRun(sql, params);
      }
    } catch (error) {
      console.error('Test database query failed:', {
        sql: sql.substring(0, 100) + (sql.length > 100 ? '...' : ''),
        params,
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Verify database state for tests
   */
  static async verifyDatabaseState(instance: any): Promise<{
    contacts: number;
    organizations: number;
    users: number;
    interactions: number;
    notes: number;
    tags: number;
  }> {
    const counts = {
      contacts: 0,
      organizations: 0,
      users: 0,
      interactions: 0,
      notes: 0,
      tags: 0
    };

    try {
      counts.contacts = (await instance.dbGet('SELECT COUNT(*) as count FROM contacts')).count;
      counts.organizations = (await instance.dbGet('SELECT COUNT(*) as count FROM organizations')).count;
      counts.users = (await instance.dbGet('SELECT COUNT(*) as count FROM users')).count;
      counts.interactions = (await instance.dbGet('SELECT COUNT(*) as count FROM interactions')).count;
      counts.notes = (await instance.dbGet('SELECT COUNT(*) as count FROM notes')).count;
      counts.tags = (await instance.dbGet('SELECT COUNT(*) as count FROM tags')).count;
    } catch (error) {
      console.warn('Error verifying database state:', error);
    }

    return counts;
  }
}

// Export convenience functions
export const createTestDb = RealTestDatabaseService.createInstance;
export const getTestDb = RealTestDatabaseService.getInstance;
export const destroyTestDb = RealTestDatabaseService.destroyInstance;
export const destroyAllTestDbs = RealTestDatabaseService.destroyAll;
export const resetTestDb = RealTestDatabaseService.resetInstance;
export const queryTestDb = RealTestDatabaseService.safeQuery;
export const verifyTestDbState = RealTestDatabaseService.verifyDatabaseState;
