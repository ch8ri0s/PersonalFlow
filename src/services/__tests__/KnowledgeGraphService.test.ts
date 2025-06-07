import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import DatabaseService from '../DatabaseService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import type { 
  Entity, 
  Observation, 
  EntityRelation,
  CreateEntityRequest,
  CreateObservationRequest,
  CreateEntityRelationRequest,
  EntityQuery,
  ObservationQuery,
  RelationQuery
} from '../../types/knowledgeGraph';
import type { Contact } from '../../types/database';

// Mock the Electron app object
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test'),
  },
}));

describe('KnowledgeGraphService', () => {
  let dbService: DatabaseService;
  let kgService: KnowledgeGraphService;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-kg-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const encryptionKeyPath = path.join(tmpDir, 'encryption.key');

  beforeAll(async () => {
    // Initialize database service with test paths
    dbService = new DatabaseService({ dbPath, keyPath: encryptionKeyPath });
    await dbService.initialize();

    // Create knowledge graph schema
    await createKnowledgeGraphSchema(dbService);

    // Create related tables for integration tests
    await createSupportingTables(dbService);

    // Initialize knowledge graph service
    kgService = new KnowledgeGraphService(dbService);
    await kgService.initialize();
  });

  afterAll(async () => {
    // Clean up
    if (dbService) {
      await dbService.shutdown();
    }

    // Remove test files
    try {
      if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
      if (fs.existsSync(encryptionKeyPath)) fs.unlinkSync(encryptionKeyPath);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (err) {
      console.error('Error cleaning up test files:', err);
    }
  });

  describe('Service Initialization', () => {
    test('should initialize successfully with valid database', async () => {
      const newKgService = new KnowledgeGraphService(dbService);
      await expect(newKgService.initialize()).resolves.not.toThrow();
      await newKgService.shutdown();
    });

    test('should throw error with null database service', () => {
      expect(() => new KnowledgeGraphService(null as any)).toThrow('Database service is required');
    });

    test('should handle multiple initialization calls gracefully', async () => {
      await expect(kgService.initialize()).resolves.not.toThrow();
      await expect(kgService.initialize()).resolves.not.toThrow();
    });
  });

  describe('Entity Operations', () => {
    let testEntityId: string;

    describe('Create Entity', () => {
      test('should create a person entity successfully', async () => {
        const entityData: CreateEntityRequest = {
          name: 'John Doe',
          type: 'person',
          metadata: { department: 'Engineering' },
          confidence_score: 0.95,
          source: 'manual'
        };

        const result = await kgService.createEntity(entityData);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        
        const entity = result.data as Entity;
        testEntityId = entity.id;

        expect(entity.name).toBe(entityData.name);
        expect(entity.type).toBe(entityData.type);
        expect(entity.confidence_score).toBe(entityData.confidence_score);
        expect(entity.source).toBe(entityData.source);
        expect(entity.metadata).toEqual(entityData.metadata);
        expect(entity.id).toBeDefined();
        expect(entity.created_at).toBeDefined();
        expect(entity.updated_at).toBeDefined();
      });

      test('should create a company entity with minimal data', async () => {
        const entityData: CreateEntityRequest = {
          name: 'Acme Corp',
          type: 'company'
        };

        const result = await kgService.createEntity(entityData);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();

        const entity = result.data as Entity;
        expect(entity.name).toBe(entityData.name);
        expect(entity.type).toBe(entityData.type);
        expect(entity.confidence_score).toBe(1.0); // default
        expect(entity.source).toBe('manual'); // default
      });

      test('should handle invalid entity type', async () => {
        const entityData = {
          name: 'Invalid Entity',
          type: 'invalid_type' as any
        };

        const result = await kgService.createEntity(entityData);
        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      });
    });

    describe('Get Entity', () => {
      test('should retrieve entity by ID', async () => {
        const result = await kgService.getEntity(testEntityId);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();

        const entity = result.data as Entity;
        expect(entity.id).toBe(testEntityId);
        expect(entity.name).toBe('John Doe');
        expect(entity.type).toBe('person');
      });

      test('should return error for non-existent entity', async () => {
        const result = await kgService.getEntity('non-existent-id');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Entity not found');
      });

      test('should populate related observations and relations', async () => {
        // First add an observation
        await kgService.addObservation({
          entity_id: testEntityId,
          content: 'john.doe@example.com',
          observation_type: 'identity',
          category: 'email'
        });

        const result = await kgService.getEntity(testEntityId);
        const entity = result.data as Entity;

        expect(entity.observations).toBeDefined();
        expect(entity.relations_from).toBeDefined();
        expect(entity.relations_to).toBeDefined();
      });
    });

    describe('Update Entity', () => {
      test('should update entity fields successfully', async () => {
        const updates = {
          name: 'John Smith',
          confidence_score: 0.98,
          metadata: { department: 'Engineering', level: 'Senior' }
        };

        const result = await kgService.updateEntity(testEntityId, updates);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();

        const entity = result.data as Entity;
        expect(entity.name).toBe(updates.name);
        expect(entity.confidence_score).toBe(updates.confidence_score);
        expect(entity.metadata).toEqual(updates.metadata);
        expect(entity.updated_at).not.toBe(entity.created_at);
      });

      test('should handle partial updates', async () => {
        const updates = { name: 'John Updated' };

        const result = await kgService.updateEntity(testEntityId, updates);

        expect(result.success).toBe(true);
        const entity = result.data as Entity;
        expect(entity.name).toBe(updates.name);
        expect(entity.type).toBe('person'); // should remain unchanged
      });

      test('should return error for non-existent entity', async () => {
        const result = await kgService.updateEntity('non-existent', { name: 'Test' });

        expect(result.success).toBe(false);
        expect(result.error).toBe('Entity not found');
      });
    });

    describe('Delete Entity', () => {
      test('should delete entity successfully', async () => {
        // Create a temporary entity for deletion
        const createResult = await kgService.createEntity({
          name: 'Temp Entity',
          type: 'person'
        });
        const tempId = (createResult.data as Entity).id;

        const deleteResult = await kgService.deleteEntity(tempId);

        expect(deleteResult.success).toBe(true);
        expect(deleteResult.data).toBe(true);

        // Verify entity is deleted
        const getResult = await kgService.getEntity(tempId);
        expect(getResult.success).toBe(false);
      });

      test('should return error for non-existent entity', async () => {
        const result = await kgService.deleteEntity('non-existent');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Entity not found');
      });
    });

    describe('Search Entities', () => {
      beforeAll(async () => {
        // Create test entities for search
        await kgService.createEntity({ name: 'Alice Developer', type: 'person' });
        await kgService.createEntity({ name: 'Bob Designer', type: 'person' });
        await kgService.createEntity({ name: 'TechCorp', type: 'company' });
        await kgService.createEntity({ name: 'DesignStudio', type: 'company' });
      });

      test('should search entities by type', async () => {
        const query: EntityQuery = { type: 'person' };
        const result = await kgService.searchEntities(query);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();

        const entities = result.data as Entity[];
        expect(entities.length).toBeGreaterThanOrEqual(3); // John, Alice, Bob + any others
        entities.forEach(entity => {
          expect(entity.type).toBe('person');
        });
      });

      test('should search entities by name pattern', async () => {
        const query: EntityQuery = { name_contains: 'Tech' };
        const result = await kgService.searchEntities(query);

        expect(result.success).toBe(true);
        const entities = result.data as Entity[];
        expect(entities.length).toBeGreaterThanOrEqual(1);
        expect(entities.some(e => e.name.includes('Tech'))).toBe(true);
      });

      test('should search with multiple filters', async () => {
        const query: EntityQuery = {
          type: 'person',
          name_contains: 'Alice',
          confidence_min: 0.5
        };
        const result = await kgService.searchEntities(query);

        expect(result.success).toBe(true);
        const entities = result.data as Entity[];
        expect(entities.length).toBeGreaterThanOrEqual(1);
        expect(entities[0].name).toContain('Alice');
        expect(entities[0].type).toBe('person');
      });

      test('should handle pagination', async () => {
        const query: EntityQuery = { limit: 2, offset: 0 };
        const result = await kgService.searchEntities(query);

        expect(result.success).toBe(true);
        const entities = result.data as Entity[];
        expect(entities.length).toBeLessThanOrEqual(2);
      });

      test('should return empty array for no matches', async () => {
        const query: EntityQuery = { name_contains: 'NonExistentName' };
        const result = await kgService.searchEntities(query);

        expect(result.success).toBe(true);
        expect(result.data).toEqual([]);
      });
    });
  });

  describe('Observation Operations', () => {
    let testEntityId: string;
    let testObservationId: string;

    beforeAll(async () => {
      // Create entity for observation tests
      const entityResult = await kgService.createEntity({
        name: 'Observation Test Entity',
        type: 'person'
      });
      testEntityId = (entityResult.data as Entity).id;
    });

    describe('Add Observation', () => {
      test('should add observation successfully', async () => {
        const observationData: CreateObservationRequest = {
          entity_id: testEntityId,
          content: 'test@example.com',
          observation_type: 'identity',
          category: 'email',
          confidence_score: 0.9,
          source: 'manual'
        };

        const result = await kgService.addObservation(observationData);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();

        const observation = result.data as Observation;
        testObservationId = observation.id;

        expect(observation.entity_id).toBe(testEntityId);
        expect(observation.content).toBe(observationData.content);
        expect(observation.observation_type).toBe(observationData.observation_type);
        expect(observation.category).toBe(observationData.category);
        expect(observation.confidence_score).toBe(observationData.confidence_score);
        expect(observation.validated_by_user).toBe(false);
      });

      test('should add observation with structured value', async () => {
        const structuredData = { phone: '+1-555-0123', type: 'mobile' };
        const observationData: CreateObservationRequest = {
          entity_id: testEntityId,
          content: 'Mobile phone',
          observation_type: 'identity',
          category: 'phone',
          value_type: 'json',
          structured_value: structuredData
        };

        const result = await kgService.addObservation(observationData);

        expect(result.success).toBe(true);
        const observation = result.data as Observation;
        expect(observation.structured_value).toEqual(structuredData);
      });

      test('should return error for non-existent entity', async () => {
        const observationData: CreateObservationRequest = {
          entity_id: 'non-existent-entity',
          content: 'test content',
          observation_type: 'fact'
        };

        const result = await kgService.addObservation(observationData);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Entity not found');
      });
    });

    describe('Get Observations', () => {
      test('should get observations by entity', async () => {
        const query: ObservationQuery = { entity_id: testEntityId };
        const result = await kgService.getObservations(query);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();

        const observations = result.data as Observation[];
        expect(observations.length).toBeGreaterThanOrEqual(2);
        observations.forEach(obs => {
          expect(obs.entity_id).toBe(testEntityId);
        });
      });

      test('should filter observations by type', async () => {
        const query: ObservationQuery = {
          entity_id: testEntityId,
          observation_type: 'identity'
        };
        const result = await kgService.getObservations(query);

        expect(result.success).toBe(true);
        const observations = result.data as Observation[];
        observations.forEach(obs => {
          expect(obs.observation_type).toBe('identity');
        });
      });

      test('should search observations by content', async () => {
        const query: ObservationQuery = {
          content_contains: 'example.com'
        };
        const result = await kgService.getObservations(query);

        expect(result.success).toBe(true);
        const observations = result.data as Observation[];
        expect(observations.length).toBeGreaterThanOrEqual(1);
        expect(observations[0].content).toContain('example.com');
      });
    });

    describe('Update Observation', () => {
      test('should update observation successfully', async () => {
        const updates = {
          content: 'updated@example.com',
          confidence_score: 0.95,
          validated_by_user: true
        };

        const result = await kgService.updateObservation(testObservationId, updates);

        expect(result.success).toBe(true);
        const observation = result.data as Observation;
        expect(observation.content).toBe(updates.content);
        expect(observation.confidence_score).toBe(updates.confidence_score);
        expect(observation.validated_by_user).toBe(updates.validated_by_user ? 1 : 0);
      });

      test('should return error for non-existent observation', async () => {
        const result = await kgService.updateObservation('non-existent', { content: 'test' });

        expect(result.success).toBe(false);
        expect(result.error).toBe('Observation not found');
      });
    });

    describe('Delete Observation', () => {
      test('should delete observation successfully', async () => {
        // Create a temporary observation
        const createResult = await kgService.addObservation({
          entity_id: testEntityId,
          content: 'Temporary observation',
          observation_type: 'fact'
        });
        const tempId = (createResult.data as Observation).id;

        const deleteResult = await kgService.deleteObservation(tempId);

        expect(deleteResult.success).toBe(true);
        expect(deleteResult.data).toBe(true);
      });

      test('should return error for non-existent observation', async () => {
        const result = await kgService.deleteObservation('non-existent');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Observation not found');
      });
    });
  });

  describe('Relationship Operations', () => {
    let entity1Id: string;
    let entity2Id: string;
    let testRelationId: string;

    beforeAll(async () => {
      // Create entities for relationship tests
      const entity1Result = await kgService.createEntity({
        name: 'Entity One',
        type: 'person'
      });
      entity1Id = (entity1Result.data as Entity).id;

      const entity2Result = await kgService.createEntity({
        name: 'Entity Two',
        type: 'company'
      });
      entity2Id = (entity2Result.data as Entity).id;
    });

    describe('Create Relation', () => {
      test('should create relationship successfully', async () => {
        const relationData: CreateEntityRelationRequest = {
          from_entity_id: entity1Id,
          to_entity_id: entity2Id,
          relation_type: 'employee_of',
          strength: 0.9,
          confidence_score: 0.95,
          metadata: { role: 'Software Engineer' },
          source: 'manual'
        };

        const result = await kgService.createRelation(relationData);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();

        const relation = result.data as EntityRelation;
        testRelationId = relation.id;

        expect(relation.from_entity_id).toBe(entity1Id);
        expect(relation.to_entity_id).toBe(entity2Id);
        expect(relation.relation_type).toBe(relationData.relation_type);
        expect(relation.strength).toBe(relationData.strength);
        expect(relation.confidence_score).toBe(relationData.confidence_score);
        expect(relation.metadata).toEqual(relationData.metadata);
        expect(relation.interaction_count).toBe(0);
        expect(relation.validated_by_user).toBe(false);
      });

      test('should create bidirectional relationship', async () => {
        const relationData: CreateEntityRelationRequest = {
          from_entity_id: entity1Id,
          to_entity_id: entity2Id,
          relation_type: 'colleague',
          is_bidirectional: true
        };

        const result = await kgService.createRelation(relationData);

        expect(result.success).toBe(true);
        const relation = result.data as EntityRelation;
        expect(relation.is_bidirectional).toBe(true);
      });

      test('should return error for non-existent entities', async () => {
        const relationData: CreateEntityRelationRequest = {
          from_entity_id: 'non-existent-1',
          to_entity_id: 'non-existent-2',
          relation_type: 'test'
        };

        const result = await kgService.createRelation(relationData);

        expect(result.success).toBe(false);
        expect(result.error).toBe('One or both entities not found');
      });
    });

    describe('Get Relations', () => {
      test('should get relations by from_entity_id', async () => {
        const query: RelationQuery = { from_entity_id: entity1Id };
        const result = await kgService.getRelations(query);

        expect(result.success).toBe(true);
        const relations = result.data as EntityRelation[];
        expect(relations.length).toBeGreaterThanOrEqual(1);
        relations.forEach(rel => {
          expect(rel.from_entity_id).toBe(entity1Id);
        });
      });

      test('should get relations by entity_id (both directions)', async () => {
        const query: RelationQuery = { entity_id: entity1Id };
        const result = await kgService.getRelations(query);

        expect(result.success).toBe(true);
        const relations = result.data as EntityRelation[];
        expect(relations.length).toBeGreaterThanOrEqual(1);
        relations.forEach(rel => {
          expect(rel.from_entity_id === entity1Id || rel.to_entity_id === entity1Id).toBe(true);
        });
      });
    });
  });

  describe('Network Analysis', () => {
    let centerEntityId: string;
    let connectedEntity1Id: string;

    beforeAll(async () => {
      // Create a small network for testing
      const centerResult = await kgService.createEntity({
        name: 'Network Center',
        type: 'person'
      });
      centerEntityId = (centerResult.data as Entity).id;

      const connected1Result = await kgService.createEntity({
        name: 'Connected One',
        type: 'person'
      });
      connectedEntity1Id = (connected1Result.data as Entity).id;

      // Create relationships
      await kgService.createRelation({
        from_entity_id: centerEntityId,
        to_entity_id: connectedEntity1Id,
        relation_type: 'colleague',
        strength: 0.8
      });
    });

    describe('Get Entity Network', () => {
      test('should get 1-degree network', async () => {
        const result = await kgService.getEntityNetwork(centerEntityId, 1);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();

        const network = result.data!;
        expect(network.center_entity.id).toBe(centerEntityId);
        expect(network.degrees).toBe(1);
        expect(network.entities.length).toBeGreaterThanOrEqual(2); // center + connected
        expect(network.relations.length).toBeGreaterThanOrEqual(1);
        expect(network.total_nodes).toBe(network.entities.length);
        expect(network.total_edges).toBe(network.relations.length);
      });

      test('should return error for non-existent entity', async () => {
        const result = await kgService.getEntityNetwork('non-existent');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Center entity not found');
      });
    });
  });

  describe('Analytics and Error Handling', () => {
    describe('Entity Statistics', () => {
      test('should get comprehensive entity stats', async () => {
        const result = await kgService.getEntityStats();

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();

        const stats = result.data!;
        expect(stats.total_entities).toBeGreaterThan(0);
        expect(stats.total_observations).toBeGreaterThan(0);
        expect(stats.total_relations).toBeGreaterThan(0);
        expect(stats.entities_by_type).toBeDefined();
        expect(stats.observations_by_type).toBeDefined();
        expect(stats.relations_by_type).toBeDefined();
        expect(stats.average_confidence).toBeGreaterThan(0);
        expect(stats.top_connected_entities).toBeDefined();
      });
    });

    describe('Error Handling', () => {
      test('should handle service not initialized', async () => {
        const uninitializedService = new KnowledgeGraphService(dbService);
        
        await expect(uninitializedService.createEntity({ name: 'Test', type: 'person' }))
          .rejects.toThrow('KnowledgeGraphService not initialized');
      });

      test('should handle database errors gracefully', async () => {
        // Mock database failure
        const dbError = new Error('Database connection failed');
        jest.spyOn(dbService, 'dbRun').mockRejectedValueOnce(dbError);

        const result = await kgService.createEntity({ name: 'Test', type: 'person' });

        expect(result.success).toBe(false);
        expect(result.error).toContain('Database connection failed');

        // Restore mock
        jest.restoreAllMocks();
      });

      test('should handle invalid confidence scores', async () => {
        const entityData = {
          name: 'Invalid Confidence',
          type: 'person' as const,
          confidence_score: 1.5 // Invalid: > 1.0
        };

        const result = await kgService.createEntity(entityData);
        expect(result.success).toBe(false);
      });
    });
  });

});

// Helper function to create knowledge graph schema
async function createKnowledgeGraphSchema(db: DatabaseService): Promise<void> {
  await db.dbRun(`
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

  await db.dbRun(`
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

  await db.dbRun(`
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

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS contact_entities (
      contact_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (contact_id, entity_id),
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS company_entities (
      company_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (company_id, entity_id),
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS knowledge_graph_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      value_type TEXT DEFAULT 'string' CHECK (value_type IN ('string', 'number', 'boolean', 'json')),
      description TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create indexes
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name)',
    'CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)',
    'CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_from ON entity_relations(from_entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_to ON entity_relations(to_entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_type ON entity_relations(relation_type)'
  ];

  for (const index of indexes) {
    await db.dbRun(index);
  }

  // Insert initial metadata
  await db.dbRun(`
    INSERT OR REPLACE INTO knowledge_graph_metadata (key, value, value_type, description) VALUES 
    ('schema_version', '1.0.0', 'string', 'Knowledge graph schema version'),
    ('entity_count', '0', 'number', 'Total number of entities'),
    ('observation_count', '0', 'number', 'Total number of observations'),
    ('relation_count', '0', 'number', 'Total number of relations')
  `);
}

// Helper function to create supporting tables for integration tests
async function createSupportingTables(db: DatabaseService): Promise<void> {
  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT,
      email TEXT,
      phone TEXT,
      job_title TEXT,
      linkedin TEXT,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS migrations (
      name TEXT PRIMARY KEY,
      executed_at TEXT NOT NULL
    )
  `);
}
