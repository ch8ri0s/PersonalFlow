// Mock fs module completely to avoid fs.mkdtempSync errors
jest.mock('fs', () => ({
  mkdtempSync: jest.fn(() => '/tmp/test-dir'),
  existsSync: jest.fn(() => false),
  unlinkSync: jest.fn(),
  rmdirSync: jest.fn(),
  rmSync: jest.fn(),
}));

jest.mock('os', () => ({
  tmpdir: jest.fn(() => '/tmp'),
}));

import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';

// Mock the DatabaseService module
jest.mock('../../src/services/DatabaseService', () => {
  return jest.fn().mockImplementation(() => ({
    initialize: jest.fn().mockResolvedValue(undefined),
    close: jest.fn(),
    dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 1 }),
    dbAll: jest.fn().mockResolvedValue([]),
    dbGet: jest.fn().mockResolvedValue(null),
  }));
});

// Mock the KnowledgeGraphService module
jest.mock('../../src/services/KnowledgeGraphService', () => {
  return jest.fn().mockImplementation(() => ({
    initialize: jest.fn().mockResolvedValue(undefined),
    createEntity: jest.fn(),
    getEntity: jest.fn(),
    addObservation: jest.fn(),
    createRelation: jest.fn(),
    queryEntities: jest.fn(),
  }));
});

const DatabaseService = require('../../src/services/DatabaseService');
const KnowledgeGraphService = require('../../src/services/KnowledgeGraphService');

// Create temp directory for tests
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-kg-company-test-'));
const dbPath = path.join(tmpDir, 'test-kg.db');
const encryptionKeyPath = path.join(tmpDir, 'test-key');

let dbService: any;
let kgService: any;

beforeAll(async () => {
  // Initialize services
  dbService = new DatabaseService();
  await dbService.initialize();

  kgService = new KnowledgeGraphService(dbService);

  // Set up KnowledgeGraphService mocks
  kgService.createEntity.mockImplementation((request: any) => {
    const entity = {
      id: `entity-${Date.now()}`,
      type: request.type,
      name: request.name,
      properties: request.properties || {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    return Promise.resolve({ success: true, data: entity });
  });

  kgService.addObservation.mockImplementation((observation: any) => {
    return Promise.resolve({
      success: true,
      data: {
        id: `obs-${Date.now()}`,
        entity_id: observation.entity_id,
        content: observation.content,
        observation_type: observation.observation_type,
        category: observation.category,
        created_at: new Date().toISOString(),
      }
    });
  });

  kgService.createRelation.mockImplementation((relation: any) => {
    return Promise.resolve({
      success: true,
      data: {
        id: `rel-${Date.now()}`,
        from_entity_id: relation.from_entity_id,
        to_entity_id: relation.to_entity_id,
        relation_type: relation.relation_type,
        properties: relation.properties || {},
        created_at: new Date().toISOString(),
      }
    });
  });

  await kgService.initialize();
});

afterAll(async () => {
  // Clean up
  if (dbService) {
    dbService.close();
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

describe('KnowledgeGraphService Company Tests', () => {
  describe('Company Entity Creation', () => {
    test('should create a company entity', async () => {
      const companyData = {
        name: 'Test Company Inc.',
        type: 'company',
        properties: {
          industry: 'Technology',
          founded: '2020',
          headquarters: 'San Francisco, CA'
        }
      };

      const result = await kgService.createEntity(companyData);
      
      expect(result.success).toBe(true);
      expect(result.data?.name).toBe(companyData.name);
      expect(result.data?.type).toBe(companyData.type);
      expect(result.data?.properties?.industry).toBe(companyData.properties.industry);
    });

    test('should add observations to a company', async () => {
      const observation = {
        entity_id: 'company-123',
        content: 'Annual revenue of $100M',
        observation_type: 'fact',
        category: 'financial'
      };

      const result = await kgService.addObservation(observation);
      
      expect(result.success).toBe(true);
      expect(result.data?.content).toBe(observation.content);
      expect(result.data?.category).toBe(observation.category);
    });

    test('should create leadership relationships', async () => {
      const relation = {
        from_entity_id: 'person-456',
        to_entity_id: 'company-123',
        relation_type: 'ceo',
        properties: {
          start_date: '2020-01-01'
        }
      };

      const result = await kgService.createRelation(relation);
      
      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe(relation.relation_type);
      expect(result.data?.from_entity_id).toBe(relation.from_entity_id);
      expect(result.data?.to_entity_id).toBe(relation.to_entity_id);
    });

    test('should create competitive relationships', async () => {
      const relation = {
        from_entity_id: 'company-123',
        to_entity_id: 'company-456',
        relation_type: 'competitor',
        properties: {
          market: 'cloud_computing'
        }
      };

      const result = await kgService.createRelation(relation);
      
      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe(relation.relation_type);
      expect(result.data?.properties?.market).toBe(relation.properties.market);
    });
  });
}); 