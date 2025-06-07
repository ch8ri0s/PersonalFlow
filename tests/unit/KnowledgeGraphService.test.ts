import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import DatabaseService from '../src/services/DatabaseService';
import KnowledgeGraphService from '../src/services/KnowledgeGraphService';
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
} from '../src/types/knowledgeGraph';
import type { Contact } from '../src/types/database';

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
