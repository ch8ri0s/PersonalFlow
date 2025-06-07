import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';
import DatabaseService from '../DatabaseService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import type { Entity, EntityRelation } from '../../types/knowledgeGraph';

// Mock the Electron app object
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test'),
  },
}));

describe('KnowledgeGraphService Performance Tests', () => {
  let dbService: DatabaseService;
  let kgService: KnowledgeGraphService;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-kg-perf-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const encryptionKeyPath = path.join(tmpDir, 'encryption.key');

  beforeAll(async () => {
    dbService = new DatabaseService({ dbPath, keyPath: encryptionKeyPath });
    await dbService.initialize();
    await createPerformanceSchema(dbService);
    kgService = new KnowledgeGraphService(dbService);
    await kgService.initialize();
  });

  afterAll(async () => {
    if (dbService) {
      await dbService.shutdown();
    }
    try {
      if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
      if (fs.existsSync(encryptionKeyPath)) fs.unlinkSync(encryptionKeyPath);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (err) {
      console.error('Error cleaning up test files:', err);
    }
  });

  describe('Bulk Operations Performance', () => {
    test('should handle bulk entity creation efficiently', async () => {
      const startTime = Date.now();
      const entityPromises = [];

      // Create 100 entities
      for (let i = 0; i < 100; i++) {
        entityPromises.push(
          kgService.createEntity({
            name: `Bulk Entity ${i}`,
            type: i % 2 === 0 ? 'person' : 'company',
            confidence_score: Math.random() * 0.5 + 0.5
          })
        );
      }

      const results = await Promise.all(entityPromises);
      const endTime = Date.now();

      // All should succeed
      expect(results.every(r => r.success)).toBe(true);
      
      // Should complete in reasonable time (less than 5 seconds)
      expect(endTime - startTime).toBeLessThan(5000);
      
      console.log(`Created 100 entities in ${endTime - startTime}ms`);
    });

    test('should handle large relationship networks', async () => {
      // Create a network of 50 entities with interconnections
      const entities: string[] = [];
      
      for (let i = 0; i < 50; i++) {
        const result = await kgService.createEntity({
          name: `Network Entity ${i}`,
          type: 'person'
        });
        entities.push((result.data as Entity).id);
      }

      // Create relationships between adjacent entities
      const startTime = Date.now();
      
      for (let i = 0; i < entities.length - 1; i++) {
        await kgService.createRelation({
          from_entity_id: entities[i],
          to_entity_id: entities[i + 1],
          relation_type: 'colleague',
          strength: Math.random() * 0.5 + 0.5
        });
      }

      // Add some cross-connections
      for (let i = 0; i < 10; i++) {
        const from = entities[Math.floor(Math.random() * entities.length)];
        const to = entities[Math.floor(Math.random() * entities.length)];
        if (from !== to) {
          await kgService.createRelation({
            from_entity_id: from,
            to_entity_id: to,
            relation_type: 'friend',
            strength: Math.random() * 0.5 + 0.5
          });
        }
      }

      const endTime = Date.now();
      console.log(`Created network relationships in ${endTime - startTime}ms`);

      // Test network analysis performance
      const analysisStartTime = Date.now();
      const networkResult = await kgService.getEntityNetwork(entities[0], 3);
      const analysisEndTime = Date.now();

      expect(networkResult.success).toBe(true);
      expect(networkResult.data?.entities.length).toBeGreaterThan(1);
      
      console.log(`Network analysis completed in ${analysisEndTime - analysisStartTime}ms`);
      expect(analysisEndTime - analysisStartTime).toBeLessThan(2000); // Should be fast
    });
  });

  describe('Search Performance', () => {
    beforeAll(async () => {
      // Create test data for search
      for (let i = 0; i < 200; i++) {
        await kgService.createEntity({
          name: `Search Test ${i}`,
          type: i % 3 === 0 ? 'person' : i % 3 === 1 ? 'company' : 'skill',
          confidence_score: Math.random()
        });
      }
    });

    test('should perform entity searches efficiently', async () => {
      const searches = [
        { type: 'person' },
        { name_contains: 'Test' },
        { confidence_min: 0.8 },
        { type: 'company', confidence_min: 0.5 }
      ];

      for (const query of searches) {
        const startTime = Date.now();
        const result = await kgService.searchEntities(query);
        const endTime = Date.now();

        expect(result.success).toBe(true);
        expect(endTime - startTime).toBeLessThan(500); // Should be very fast
        
        console.log(`Search query ${JSON.stringify(query)} completed in ${endTime - startTime}ms`);
      }
    });

    test('should handle pagination efficiently', async () => {
      const pageSize = 20;
      const startTime = Date.now();

      for (let page = 0; page < 5; page++) {
        const result = await kgService.searchEntities({
          limit: pageSize,
          offset: page * pageSize
        });

        expect(result.success).toBe(true);
        expect(result.data?.length).toBeLessThanOrEqual(pageSize);
      }

      const endTime = Date.now();
      console.log(`Paginated search (5 pages) completed in ${endTime - startTime}ms`);
      expect(endTime - startTime).toBeLessThan(1000);
    });
  });

  describe('Memory and Resource Usage', () => {
    test('should handle concurrent operations without memory leaks', async () => {
      // Track initial memory usage
      const initialMemory = process.memoryUsage();

      // Run many concurrent operations
      const operations = [];
      
      for (let i = 0; i < 50; i++) {
        operations.push(
          kgService.createEntity({
            name: `Concurrent Entity ${i}`,
            type: 'person'
          }),
          kgService.searchEntities({ type: 'person', limit: 10 }),
          kgService.getEntityStats()
        );
      }

      await Promise.all(operations);

      // Check memory usage didn't grow excessively
      const finalMemory = process.memoryUsage();
      const memoryGrowth = finalMemory.heapUsed - initialMemory.heapUsed;
      
      console.log(`Memory growth: ${Math.round(memoryGrowth / 1024 / 1024)}MB`);
      
      // Memory growth should be reasonable (less than 100MB for this test)
      expect(memoryGrowth).toBeLessThan(100 * 1024 * 1024);
    });

    test('should cleanup resources properly', async () => {
      // Create and delete many entities
      const entityIds = [];
      
      for (let i = 0; i < 50; i++) {
        const result = await kgService.createEntity({
          name: `Cleanup Test ${i}`,
          type: 'person'
        });
        entityIds.push((result.data as Entity).id);
      }

      // Delete all entities
      const deleteStartTime = Date.now();
      
      for (const id of entityIds) {
        await kgService.deleteEntity(id);
      }
      
      const deleteEndTime = Date.now();
      console.log(`Deleted 50 entities in ${deleteEndTime - deleteStartTime}ms`);

      // Verify cleanup
      const statsResult = await kgService.getEntityStats();
      expect(statsResult.success).toBe(true);
      
      // The entity count should reflect the deletions
      const entityCount = statsResult.data?.total_entities || 0;
      expect(entityCount).toBeLessThan(300); // Should be much less after deletions
    });
  });
});

// Helper function to create performance test schema
async function createPerformanceSchema(db: DatabaseService): Promise<void> {
  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      subtype TEXT,
      metadata JSON,
      confidence_score REAL DEFAULT 1.0,
      source TEXT DEFAULT 'manual',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      content TEXT NOT NULL,
      observation_type TEXT NOT NULL,
      category TEXT,
      value_type TEXT DEFAULT 'text',
      structured_value JSON,
      confidence_score REAL DEFAULT 1.0,
      source TEXT DEFAULT 'manual',
      source_reference TEXT,
      tags TEXT,
      validated_by_user BOOLEAN DEFAULT FALSE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS entity_relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      relation_subtype TEXT,
      strength REAL DEFAULT 1.0,
      confidence_score REAL DEFAULT 1.0,
      is_bidirectional BOOLEAN DEFAULT FALSE,
      start_date DATE,
      end_date DATE,
      metadata JSON,
      source TEXT DEFAULT 'manual',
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

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS knowledge_graph_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      value_type TEXT DEFAULT 'string',
      description TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create performance indexes
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name)',
    'CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)',
    'CREATE INDEX IF NOT EXISTS idx_entities_confidence ON entities(confidence_score)',
    'CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_from ON entity_relations(from_entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_to ON entity_relations(to_entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_type ON entity_relations(relation_type)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_strength ON entity_relations(strength)'
  ];

  for (const index of indexes) {
    await db.dbRun(index);
  }

  // Initialize metadata
  await db.dbRun(`
    INSERT OR REPLACE INTO knowledge_graph_metadata (key, value, value_type, description) VALUES 
    ('schema_version', '1.0.0', 'string', 'Knowledge graph schema version'),
    ('entity_count', '0', 'number', 'Total number of entities'),
    ('observation_count', '0', 'number', 'Total number of observations'),
    ('relation_count', '0', 'number', 'Total number of relations')
  `);
}
