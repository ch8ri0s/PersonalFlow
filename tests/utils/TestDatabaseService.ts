import BetterSqlite3 from 'better-sqlite3';

/**
 * Simplified DatabaseService for testing that avoids migration dependencies
 * This provides the core database functionality needed for integration tests
 * without the complex migration system that causes import issues.
 */
export class TestDatabaseService {
  private db: BetterSqlite3.Database | null = null;
  private dbPath: string;
  private isInitialized = false;

  constructor(dbPath?: string) {
    this.dbPath = dbPath || ':memory:';
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    try {
      // Create database connection
      this.db = new BetterSqlite3(this.dbPath, {
        verbose: process.env.NODE_ENV === 'test' ? undefined : console.log,
      });

      // Set up basic configuration
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
      this.db.pragma('foreign_keys = ON');

      this.isInitialized = true;
    } catch (error) {
      throw new Error(`Failed to initialize test database: ${error}`);
    }
  }

  async shutdown(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.isInitialized = false;
    }
  }

  isConnected(): boolean {
    return this.db !== null && this.isInitialized;
  }

  // Core database operations
  async dbRun(sql: string, params: any[] = []): Promise<{ changes: number; lastID: number | string }> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      const stmt = this.db.prepare(sql);
      const result = stmt.run(params);
      return {
        changes: result.changes,
        lastID: typeof result.lastInsertRowid === 'bigint' ? Number(result.lastInsertRowid) : result.lastInsertRowid,
      };
    } catch (error) {
      throw new Error(`Database run error: ${error}`);
    }
  }

  async dbGet(sql: string, params: any[] = []): Promise<any> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      const stmt = this.db.prepare(sql);
      return stmt.get(params) || null;
    } catch (error) {
      throw new Error(`Database get error: ${error}`);
    }
  }

  async dbAll(sql: string, params: any[] = []): Promise<any[]> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      const stmt = this.db.prepare(sql);
      return stmt.all(params);
    } catch (error) {
      throw new Error(`Database all error: ${error}`);
    }
  }

  async dbExec(sql: string): Promise<void> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      this.db.exec(sql);
    } catch (error) {
      throw new Error(`Database exec error: ${error}`);
    }
  }

  // Transaction management
  async beginTransaction(): Promise<void> {
    await this.dbExec('BEGIN TRANSACTION');
  }

  async commitTransaction(): Promise<void> {
    await this.dbExec('COMMIT');
  }

  async rollbackTransaction(): Promise<void> {
    await this.dbExec('ROLLBACK');
  }

  // Utility methods for testing
  async vacuum(): Promise<void> {
    await this.dbExec('VACUUM');
  }

  async getDatabaseStats(): Promise<any> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    const pageCount = this.db.pragma('page_count', { simple: true });
    const pageSize = this.db.pragma('page_size', { simple: true });

    return {
      page_count: pageCount,
      page_size: pageSize,
      total_size: pageCount * pageSize,
    };
  }

  async checkIntegrity(): Promise<boolean> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    const result = this.db.pragma('integrity_check', { simple: true });
    return result === 'ok';
  }

  // Simple encryption/decryption for testing (not production-grade)
  encrypt(data: string): string {
    if (!data) return '';
    // Simple base64 encoding for testing
    return Buffer.from(data).toString('base64');
  }

  decrypt(encryptedData: string): string {
    if (!encryptedData) return '';
    try {
      return Buffer.from(encryptedData, 'base64').toString('utf8');
    } catch {
      return '';
    }
  }

  // SQL safety
  sqlEscape(str: string): string {
    if (!str) return '';
    return str.replace(/'/g, "''");
  }

  // Backup functionality
  async backup(backupPath: string): Promise<void> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    const backup = this.db.backup(backupPath);
    backup.executeAfter(function(totalPages, remainingPages) {
      console.log(`Backup progress: ${totalPages - remainingPages}/${totalPages}`);
    });
    await backup.executeAfter(function() {
      console.log('Backup completed');
    });
  }

  // Schema utilities for tests
  async createContactsSchema(): Promise<void> {
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS people (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        email TEXT,
        phone TEXT,
        organization TEXT,
        organization_id TEXT,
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
        last_contacted DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        user_id TEXT,
        org_id TEXT
      )
    `);

    // Also create a contacts table that maps to people for compatibility
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        email TEXT,
        phone TEXT,
        organization TEXT,
        organization_id TEXT,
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
        last_contacted DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        user_id TEXT,
        org_id TEXT
      )
    `);

    // Create contact_interactions table for ContactEmailMatcher tests
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS contact_interactions (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        interaction_type TEXT NOT NULL,
        interaction_date DATETIME NOT NULL,
        metadata TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);

    // Create indexes
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_people_email ON people(email)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_people_name ON people(first_name, last_name)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_people_org ON people(organization_id)');
    
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(first_name, last_name)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_contacts_org ON contacts(organization_id)');
  }

  async createOrganizationsSchema(): Promise<void> {
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        domain TEXT UNIQUE,
        description TEXT,
        industry TEXT,
        size TEXT,
        location TEXT,
        logo TEXT,
        website TEXT,
        linkedin TEXT,
        twitter TEXT,
        facebook TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS user_organizations (
        user_id TEXT NOT NULL,
        organization_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, organization_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
      )
    `);

    // Create indexes
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_organizations_name ON organizations(name)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_organizations_domain ON organizations(domain)');
  }

  async createTagsSchema(): Promise<void> {
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS entity_tags (
        tag_id TEXT,
        entity_id TEXT,
        entity_type TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tag_id, entity_id, entity_type),
        FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
      )
    `);

    // Create index for performance
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_entity_tags_entity ON entity_tags(entity_id, entity_type)');
  }

  async createKnowledgeGraphSchema(): Promise<void> {
    // Create entities table that matches the actual KnowledgeGraphService schema
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('person', 'company', 'event', 'project', 'location', 'skill', 'topic')),
        subtype TEXT,
        metadata JSON,
        confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
        source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'import')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create observations table
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        content TEXT NOT NULL,
        observation_type TEXT NOT NULL CHECK (observation_type IN ('identity', 'behavior', 'preference', 'goal', 'fact', 'skill', 'interest', 'communication_style', 'availability')),
        category TEXT,
        value_type TEXT DEFAULT 'text' CHECK (value_type IN ('text', 'number', 'boolean', 'date', 'json')),
        structured_value JSON,
        confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
        source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'conversation')),
        source_reference TEXT,
        tags TEXT,
        validated_by_user BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
      )
    `);

    // Create entity_relations table
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS entity_relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        relation_subtype TEXT,
        strength REAL DEFAULT 1.0 CHECK (strength >= 0.0 AND strength <= 1.0),
        confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
        is_bidirectional BOOLEAN DEFAULT FALSE,
        start_date DATE,
        end_date DATE,
        metadata JSON,
        source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'company_tracking')),
        source_reference TEXT,
        interaction_count INTEGER DEFAULT 0,
        last_interaction_date DATETIME,
        tags TEXT,
        validated_by_user BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (from_entity_id) REFERENCES entities (id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities (id) ON DELETE CASCADE,
        CHECK (from_entity_id != to_entity_id)
      )
    `);

    // Create contact_entities bridge table
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS contact_entities (
        contact_id TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        is_primary BOOLEAN DEFAULT TRUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (contact_id, entity_id),
        FOREIGN KEY (contact_id) REFERENCES people(id) ON DELETE CASCADE,
        FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
      )
    `);

    // Create company_entities bridge table
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS company_entities (
        company_id TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        is_primary BOOLEAN DEFAULT TRUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (company_id, entity_id),
        FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
      )
    `);

    // Create knowledge_graph_metadata table
    await this.dbExec(`
      CREATE TABLE IF NOT EXISTS knowledge_graph_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        value_type TEXT DEFAULT 'string' CHECK (value_type IN ('string', 'number', 'boolean', 'json')),
        description TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create indexes for performance
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_entity_relations_from ON entity_relations(from_entity_id)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_entity_relations_to ON entity_relations(to_entity_id)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_contact_entities_contact ON contact_entities(contact_id)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_contact_entities_entity ON contact_entities(entity_id)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_company_entities_company ON company_entities(company_id)');
    await this.dbExec('CREATE INDEX IF NOT EXISTS idx_company_entities_entity ON company_entities(entity_id)');

    // Insert initial metadata
    await this.dbExec(`
      INSERT OR REPLACE INTO knowledge_graph_metadata (key, value, value_type, description) VALUES 
      ('schema_version', '1.0.0', 'string', 'Knowledge graph schema version'),
      ('created_at', datetime('now'), 'string', 'When knowledge graph was initialized'),
      ('entity_count', '0', 'number', 'Total number of entities'),
      ('observation_count', '0', 'number', 'Total number of observations'),
      ('relation_count', '0', 'number', 'Total number of relations'),
      ('auto_inference_enabled', 'true', 'boolean', 'Whether AI should automatically infer relationships'),
      ('confidence_threshold', '0.7', 'number', 'Minimum confidence for auto-accepted inferences')
    `);
  }

  async createAllSchemas(): Promise<void> {
    await this.createContactsSchema();
    await this.createOrganizationsSchema();
    await this.createTagsSchema();
    await this.createKnowledgeGraphSchema();
  }

  // Test helpers
  async clearAllTables(): Promise<void> {
    const tables = [
      'entity_tags', 'tags', 'people', 'organizations', 
      'contact_entities', 'company_entities', 'observations', 'entity_relations', 'entities',
      'knowledge_graph_metadata'
    ];
    
    await this.beginTransaction();
    try {
      for (const table of tables) {
        await this.dbExec(`DELETE FROM ${table}`);
      }
      await this.commitTransaction();
    } catch (error) {
      await this.rollbackTransaction();
      throw error;
    }
  }

  async getTableRowCount(tableName: string): Promise<number> {
    const result = await this.dbGet(`SELECT COUNT(*) as count FROM ${tableName}`);
    return result.count;
  }

  async tableExists(tableName: string): Promise<boolean> {
    const result = await this.dbGet(
      `SELECT name FROM sqlite_master WHERE type='table' AND name=?`,
      [tableName]
    );
    return result !== null;
  }
}

export default TestDatabaseService;
