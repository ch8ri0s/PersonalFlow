import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import Database from 'better-sqlite3';
import { up, down } from '../../src/database/migrations/20250101000000-add-relationship-analyses';
import { logger } from '../../src/utils/logger';

// Mock logger to avoid console output during tests
jest.mock('../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn()
  }
}));

describe('Relationship Analyses Migration', () => {
  let db: Database.Database;

  beforeEach(() => {
    // Create in-memory database for each test
    db = new Database(':memory:');
    
    // Enable foreign key constraints for testing
    db.pragma('foreign_keys = ON');
    
    // Create contacts table dependency
    db.exec(`
      CREATE TABLE contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        email TEXT,
        organization TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('Migration Up', () => {
    it('should create relationship_analyses table successfully', () => {
      expect(() => up(db)).not.toThrow();
      
      // Verify table exists
      const tables = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='relationship_analyses'
      `).all() as any[];
      
      expect(tables).toHaveLength(1);
      expect(tables[0].name).toBe('relationship_analyses');
    });

    it('should create all required columns', () => {
      up(db);
      
      const columns = db.pragma('table_info(relationship_analyses)') as any[];
      const columnNames = columns.map((col: any) => col.name);
      
      expect(columnNames).toContain('id');
      expect(columnNames).toContain('contact_id');
      expect(columnNames).toContain('relationship_score');
      expect(columnNames).toContain('relationship_label');
      expect(columnNames).toContain('next_action');
      expect(columnNames).toContain('analysis_date');
      expect(columnNames).toContain('communication_stats');
      expect(columnNames).toContain('insights');
      expect(columnNames).toContain('raw_analysis_data');
      expect(columnNames).toContain('llm_confidence');
      expect(columnNames).toContain('created_at');
      expect(columnNames).toContain('updated_at');
    });

    it('should create all required indexes', () => {
      up(db);
      
      const indexes = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='index' AND tbl_name='relationship_analyses'
      `).all() as any[];
      
      const indexNames = indexes.map((idx: any) => idx.name);
      
      expect(indexNames).toContain('idx_relationship_analyses_contact_id');
      expect(indexNames).toContain('idx_relationship_analyses_score');
      expect(indexNames).toContain('idx_relationship_analyses_date');
      expect(indexNames).toContain('idx_relationship_analyses_label');
    });

    it('should create foreign key constraint', () => {
      up(db);
      
      const foreignKeys = db.pragma('foreign_key_list(relationship_analyses)') as any[];
      
      expect(foreignKeys).toHaveLength(1);
      expect(foreignKeys[0].table).toBe('contacts');
      expect(foreignKeys[0].from).toBe('contact_id');
      expect(foreignKeys[0].to).toBe('id');
      expect(foreignKeys[0].on_delete).toBe('CASCADE');
    });

    it('should create update trigger', () => {
      up(db);
      
      const triggers = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='trigger' AND tbl_name='relationship_analyses'
      `).all() as any[];
      
      expect(triggers).toHaveLength(1);
      expect(triggers[0].name).toBe('update_relationship_analyses_updated_at');
    });

    it('should handle table already exists gracefully', () => {
      up(db);
      
      // Running migration again should not throw
      expect(() => up(db)).not.toThrow();
    });
  });

  describe('Data Insertion and Constraints', () => {
    beforeEach(() => {
      up(db);
      
      // Insert test contact
      db.prepare(`
        INSERT INTO contacts (id, first_name, last_name, email, created_at, updated_at)
        VALUES ('contact-1', 'John', 'Doe', 'john@test.com', ?, ?)
      `).run(Math.floor(Date.now() / 1000), Math.floor(Date.now() / 1000));
    });

    it('should insert valid relationship analysis', () => {
      const stmt = db.prepare(`
        INSERT INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, next_action,
          analysis_date, communication_stats, insights, llm_confidence
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const analysisData = {
        id: 'analysis-1',
        contact_id: 'contact-1',
        relationship_score: 0.85,
        relationship_label: 'Strong',
        next_action: 'Follow up',
        analysis_date: Math.floor(Date.now() / 1000),
        communication_stats: JSON.stringify({
          email_threads: 5,
          replies_sent: 8,
          replies_received: 6,
          meeting_count: 3
        }),
        insights: JSON.stringify({
          strongest_indicator: 'High engagement',
          concerns: [],
          opportunities: ['Strong relationship']
        }),
        llm_confidence: 0.9
      };

      expect(() => {
        stmt.run(
          analysisData.id,
          analysisData.contact_id,
          analysisData.relationship_score,
          analysisData.relationship_label,
          analysisData.next_action,
          analysisData.analysis_date,
          analysisData.communication_stats,
          analysisData.insights,
          analysisData.llm_confidence
        );
      }).not.toThrow();

      // Verify data was inserted
      const result = db.prepare('SELECT * FROM relationship_analyses WHERE id = ?').get('analysis-1') as any;
      expect(result).toBeDefined();
      expect(result.contact_id).toBe('contact-1');
      expect(result.relationship_score).toBe(0.85);
      expect(result.relationship_label).toBe('Strong');
    });

    it('should enforce relationship_score range constraint', () => {
      const stmt = db.prepare(`
        INSERT INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, analysis_date,
          communication_stats, insights
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      // Score too high
      expect(() => {
        stmt.run(
          'analysis-invalid-1',
          'contact-1',
          1.5, // Invalid: > 1.0
          'Strong',
          Math.floor(Date.now() / 1000),
          '{}',
          '{}'
        );
      }).toThrow();

      // Score too low
      expect(() => {
        stmt.run(
          'analysis-invalid-2',
          'contact-1',
          -0.1, // Invalid: < 0.0
          'Strong',
          Math.floor(Date.now() / 1000),
          '{}',
          '{}'
        );
      }).toThrow();
    });

    it('should enforce relationship_label constraint', () => {
      const stmt = db.prepare(`
        INSERT INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, analysis_date,
          communication_stats, insights
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      // Invalid label
      expect(() => {
        stmt.run(
          'analysis-invalid',
          'contact-1',
          0.5,
          'InvalidLabel', // Must be one of: Strong, Moderate, Weak, Inactive
          Math.floor(Date.now() / 1000),
          '{}',
          '{}'
        );
      }).toThrow();

      // Valid labels should work
      const validLabels = ['Strong', 'Moderate', 'Weak', 'Inactive'];
      validLabels.forEach((label, index) => {
        expect(() => {
          stmt.run(
            `analysis-valid-${index}`,
            'contact-1',
            0.5,
            label,
            Math.floor(Date.now() / 1000),
            '{}',
            '{}'
          );
        }).not.toThrow();
      });
    });

    it('should enforce foreign key constraint', () => {
      const stmt = db.prepare(`
        INSERT INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, analysis_date,
          communication_stats, insights
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      // Invalid contact_id
      expect(() => {
        stmt.run(
          'analysis-invalid',
          'nonexistent-contact', // Does not exist in contacts table
          0.5,
          'Moderate',
          Math.floor(Date.now() / 1000),
          '{}',
          '{}'
        );
      }).toThrow();
    });

    it('should cascade delete when contact is deleted', () => {
      // Insert analysis
      db.prepare(`
        INSERT INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, analysis_date,
          communication_stats, insights
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        'analysis-1',
        'contact-1',
        0.85,
        'Strong',
        Math.floor(Date.now() / 1000),
        '{}',
        '{}'
      );

      // Verify analysis exists
      let analysis = db.prepare('SELECT * FROM relationship_analyses WHERE id = ?').get('analysis-1');
      expect(analysis).toBeDefined();

      // Delete contact
      db.prepare('DELETE FROM contacts WHERE id = ?').run('contact-1');

      // Verify analysis was also deleted (CASCADE)
      analysis = db.prepare('SELECT * FROM relationship_analyses WHERE id = ?').get('analysis-1');
      expect(analysis).toBeUndefined();
    });

    it('should auto-update updated_at timestamp', () => {
      // Insert analysis
      db.prepare(`
        INSERT INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, analysis_date,
          communication_stats, insights
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        'analysis-1',
        'contact-1',
        0.85,
        'Strong',
        Math.floor(Date.now() / 1000),
        '{}',
        '{}'
      );

      const originalRecord = db.prepare('SELECT updated_at FROM relationship_analyses WHERE id = ?').get('analysis-1') as any;
      
      // Wait a moment
      setTimeout(() => {
        // Update the record
        db.prepare('UPDATE relationship_analyses SET next_action = ? WHERE id = ?').run('Follow up now', 'analysis-1');
        
        const updatedRecord = db.prepare('SELECT updated_at FROM relationship_analyses WHERE id = ?').get('analysis-1') as any;
        
        // updated_at should have changed
        expect(updatedRecord.updated_at).toBeGreaterThan(originalRecord.updated_at);
      }, 10);
    });
  });

  describe('Query Performance', () => {
    beforeEach(() => {
      up(db);
      
      // Insert test contact
      db.prepare(`
        INSERT INTO contacts (id, first_name, last_name, email, created_at, updated_at)
        VALUES ('contact-1', 'John', 'Doe', 'john@test.com', ?, ?)
      `).run(Math.floor(Date.now() / 1000), Math.floor(Date.now() / 1000));
    });

    it('should efficiently query by contact_id using index', () => {
      // Insert multiple analyses
      const stmt = db.prepare(`
        INSERT INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, analysis_date,
          communication_stats, insights
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      for (let i = 0; i < 100; i++) {
        stmt.run(
          `analysis-${i}`,
          'contact-1',
          0.5 + (i % 5) * 0.1,
          ['Strong', 'Moderate', 'Weak', 'Inactive'][i % 4],
          Math.floor(Date.now() / 1000) - i * 86400,
          '{}',
          '{}'
        );
      }

      // Query should use index (no table scan)
      const query = 'SELECT * FROM relationship_analyses WHERE contact_id = ?';
      const plan = db.prepare(`EXPLAIN QUERY PLAN ${query}`).all('contact-1');
      
      // Should use index, not full table scan
      const usesIndex = plan.some((step: any) => 
        step.detail.includes('idx_relationship_analyses_contact_id')
      );
      expect(usesIndex).toBe(true);
    });

    it('should efficiently query by relationship_score using index', () => {
      // Insert analyses with different scores
      const stmt = db.prepare(`
        INSERT INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, analysis_date,
          communication_stats, insights
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      for (let i = 0; i < 50; i++) {
        stmt.run(
          `analysis-${i}`,
          'contact-1',
          i / 50, // Scores from 0.0 to 0.98
          'Moderate',
          Math.floor(Date.now() / 1000),
          '{}',
          '{}'
        );
      }

      // Query for high scores should use index
      const query = 'SELECT * FROM relationship_analyses WHERE relationship_score > 0.8 ORDER BY relationship_score DESC';
      const plan = db.prepare(`EXPLAIN QUERY PLAN ${query}`).all();
      
      const usesIndex = plan.some((step: any) => 
        step.detail.includes('idx_relationship_analyses_score')
      );
      expect(usesIndex).toBe(true);
    });
  });

  describe('Migration Down', () => {
    beforeEach(() => {
      up(db);
    });

    it('should drop relationship_analyses table', () => {
      down(db);
      
      const tables = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='relationship_analyses'
      `).all();
      
      expect(tables).toHaveLength(0);
    });

    it('should drop all indexes', () => {
      down(db);
      
      const indexes = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='index' AND name LIKE 'idx_relationship_analyses_%'
      `).all();
      
      expect(indexes).toHaveLength(0);
    });

    it('should drop update trigger', () => {
      down(db);
      
      const triggers = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='trigger' AND name='update_relationship_analyses_updated_at'
      `).all();
      
      expect(triggers).toHaveLength(0);
    });

    it('should handle table not exists gracefully', () => {
      down(db);
      
      // Running down migration again should not throw
      expect(() => down(db)).not.toThrow();
    });
  });

  describe('Migration Logging', () => {
    it('should log successful migration up', () => {
      up(db);
      
      expect(logger.info).toHaveBeenCalledWith('Creating relationship_analyses table...');
      expect(logger.info).toHaveBeenCalledWith('Successfully created relationship_analyses table and indexes');
    });

    it('should log successful migration down', () => {
      up(db);
      down(db);
      
      expect(logger.info).toHaveBeenCalledWith('Dropping relationship_analyses table...');
      expect(logger.info).toHaveBeenCalledWith('Successfully dropped relationship_analyses table');
    });

    it('should log errors during migration', () => {
      // Close database to simulate error
      db.close();
      
      expect(() => up(db)).toThrow();
      expect(logger.error).toHaveBeenCalledWith('Failed to create relationship_analyses table:', expect.any(Object));
    });
  });

  describe('Data Integrity', () => {
    beforeEach(() => {
      up(db);
      
      // Insert test contact
      db.prepare(`
        INSERT INTO contacts (id, first_name, last_name, email, created_at, updated_at)
        VALUES ('contact-1', 'John', 'Doe', 'john@test.com', ?, ?)
      `).run(Math.floor(Date.now() / 1000), Math.floor(Date.now() / 1000));
    });

    it('should store and retrieve JSON data correctly', () => {
      const communicationStats = {
        email_threads: 5,
        replies_sent: 8,
        replies_received: 6,
        meeting_count: 3,
        avg_response_time: 24.5,
        communication_frequency: 12.3
      };

      const insights = {
        strongest_indicator: 'High meeting frequency indicates strong working relationship',
        concerns: ['Long gap since last contact'],
        opportunities: ['Strong relationship foundation worth maintaining'],
        relationship_trend: 'stable',
        engagement_level: 'high'
      };

      // Insert with JSON data
      db.prepare(`
        INSERT INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, analysis_date,
          communication_stats, insights
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        'analysis-1',
        'contact-1',
        0.85,
        'Strong',
        Math.floor(Date.now() / 1000),
        JSON.stringify(communicationStats),
        JSON.stringify(insights)
      );

      // Retrieve and verify JSON data
      const result = db.prepare('SELECT communication_stats, insights FROM relationship_analyses WHERE id = ?').get('analysis-1') as any;
      
      const retrievedStats = JSON.parse(result.communication_stats);
      const retrievedInsights = JSON.parse(result.insights);

      expect(retrievedStats).toEqual(communicationStats);
      expect(retrievedInsights).toEqual(insights);
    });

    it('should handle null values appropriately', () => {
      // Insert with optional null values
      db.prepare(`
        INSERT INTO relationship_analyses (
          id, contact_id, relationship_score, relationship_label, analysis_date,
          communication_stats, insights, next_action, raw_analysis_data
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        'analysis-1',
        'contact-1',
        0.85,
        'Strong',
        Math.floor(Date.now() / 1000),
        '{}',
        '{}',
        null, // next_action can be null
        null  // raw_analysis_data can be null
      );

      const result = db.prepare('SELECT next_action, raw_analysis_data FROM relationship_analyses WHERE id = ?').get('analysis-1') as any;
      
      expect(result.next_action).toBeNull();
      expect(result.raw_analysis_data).toBeNull();
    });
  });
}); 