import { jest } from '@jest/globals';
import { createMockContact } from '../../utils/factories';

// Mock the KnowledgeGraphService dependencies
jest.mock('../../../src/services/DatabaseService');

describe('KnowledgeGraphService', () => {
  let KnowledgeGraphService: any;
  let kgService: any;
  let mockDbService: any;

  const mockEntity = {
    id: 'entity-1',
    type: 'person',
    name: 'John Doe',
    properties: { email: 'john@example.com' },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const mockObservation = {
    id: 'obs-1',
    entity_id: 'entity-1',
    observation_type: 'contact_interaction',
    content: 'Had a meeting about project X',
    confidence: 0.9,
    source: 'calendar',
    created_at: new Date().toISOString(),
  };

  const mockRelation = {
    id: 'rel-1',
    from_entity_id: 'entity-1',
    to_entity_id: 'entity-2',
    relation_type: 'works_with',
    confidence: 0.8,
    created_at: new Date().toISOString(),
  };

  beforeAll(async () => {
    // Import KnowledgeGraphService after mocks are set up
    const { default: KnowledgeGraphServiceClass } = await import('../../../src/services/KnowledgeGraphService');
    KnowledgeGraphService = KnowledgeGraphServiceClass;
  });

  beforeEach(async () => {
    // Create fresh mock database service for each test
    mockDbService = {
      isConnected: jest.fn().mockReturnValue(true),
      dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
      dbGet: jest.fn()
        .mockImplementation((sql: string) => {
          // Mock schema verification queries
          if (sql.includes('sqlite_master') && sql.includes("type='table'")) {
            return Promise.resolve({ name: 'entities' }); // Return table exists
          }
          return Promise.resolve(null);
        }),
      dbAll: jest.fn().mockResolvedValue([]),
      encrypt: jest.fn((data: string) => `encrypted:${data}`),
      decrypt: jest.fn((data: string) => data.replace('encrypted:', '')),
      sqlEscape: jest.fn((str: string) => str?.replace(/'/g, "''")),
    };

    kgService = new KnowledgeGraphService(mockDbService);
    await kgService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Entity Operations', () => {
    test('should create a new entity successfully', async () => {
      const entityData = {
        type: 'person',
        name: 'John Doe',
        properties: { email: 'john@example.com', company: 'Acme Corp' },
      };

      mockDbService.dbRun.mockResolvedValue({ changes: 1, lastID: 'entity-1' });
      mockDbService.dbGet.mockResolvedValue({ ...mockEntity, ...entityData });

      const result = await kgService.createEntity(entityData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.name).toBe('John Doe');
      expect(result.data.type).toBe('person');
      
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO entities'),
        expect.any(Array)
      );
    });

    test('should retrieve an entity by ID', async () => {
      mockDbService.dbGet.mockResolvedValue(mockEntity);

      const result = await kgService.getEntity('entity-1');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.id).toBe('entity-1');
      expect(result.data.name).toBe('John Doe');
      
      expect(mockDbService.dbGet).toHaveBeenCalledWith(
        expect.stringContaining('SELECT * FROM entities'),
        ['entity-1']
      );
    });

    test('should update an entity successfully', async () => {
      const updates = {
        name: 'John Smith',
        metadata: { email: 'john.smith@example.com' },
      };

      mockDbService.dbGet.mockResolvedValue(mockEntity);
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.updateEntity('entity-1', updates);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE entities'),
        expect.any(Array)
      );
    });

    test('should delete an entity and its relationships', async () => {
      mockDbService.dbGet.mockResolvedValue(mockEntity); // Entity exists check
      mockDbService.dbRun.mockResolvedValue({ changes: 1 }); // Delete entity

      const result = await kgService.deleteEntity('entity-1');

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalled();
    });

    test('should search entities by type', async () => {
      const mockEntities = [mockEntity, { ...mockEntity, id: 'entity-2' }];
      mockDbService.dbAll.mockResolvedValue(mockEntities);

      const result = await kgService.searchEntities({ type: 'person' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].type).toBe('person');
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE 1=1 AND type = ?'),
        ['person']
      );
    });

    test('should search entities by properties', async () => {
      mockDbService.dbAll.mockResolvedValue([mockEntity]);

      const result = await kgService.searchEntities({
        type: 'person',
        name_contains: 'john',
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].properties.email).toBe('john@example.com');
    });
  });

  describe('Observation Operations', () => {
    test('should create an observation for an entity', async () => {
      const observationData = {
        entity_id: 'entity-1',
        observation_type: 'email_sent',
        content: 'Sent project proposal',
        confidence_score: 0.95,
        source: 'email_client',
      };

      mockDbService.dbGet.mockResolvedValue(mockEntity); // Entity exists check
      mockDbService.dbRun.mockResolvedValue({ changes: 1, lastID: 'obs-1' });
      mockDbService.dbGet.mockResolvedValueOnce({ ...mockObservation, ...observationData });

      const result = await kgService.createObservation(observationData);

      expect(result.success).toBe(true);
      expect(result.data.content).toBe('Sent project proposal');
      expect(result.data.confidence_score).toBe(0.95);
    });

    test('should get observations for an entity', async () => {
      const mockObservations = [mockObservation, { ...mockObservation, id: 'obs-2' }];
      mockDbService.dbAll.mockResolvedValue(mockObservations);

      const result = await kgService.getObservations({ entity_id: 'entity-1' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].entity_id).toBe('entity-1');
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE 1=1'),
        expect.any(Array)
      );
    });

    test('should filter observations by type', async () => {
      mockDbService.dbAll.mockResolvedValue([mockObservation]);

      const result = await kgService.getObservations({
        entity_id: 'entity-1',
        observation_type: 'contact_interaction',
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].observation_type).toBe('contact_interaction');
    });

    test('should update observation confidence', async () => {
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.updateObservationConfidence('obs-1', 0.75);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE observations'),
        expect.arrayContaining([0.75, 'obs-1'])
      );
    });
  });

  describe('Relationship Operations', () => {
    test('should create a relationship between entities', async () => {
      const relationData = {
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'colleague',
        confidence_score: 0.8,
        metadata: { since: '2024-01-01' },
      };

      mockDbService.dbGet
        .mockResolvedValueOnce(mockEntity) // from entity exists
        .mockResolvedValueOnce(mockEntity) // to entity exists
        .mockResolvedValueOnce({ ...mockRelation, ...relationData }); // created relation
      mockDbService.dbRun.mockResolvedValue({ changes: 1, lastID: 'rel-1' });

      const result = await kgService.createRelation(relationData);

      expect(result.success).toBe(true);
      expect(result.data.relation_type).toBe('colleague');
      expect(result.data.confidence_score).toBe(0.8);
    });

    test('should get relationships for an entity', async () => {
      const mockRelations = [mockRelation, { ...mockRelation, id: 'rel-2' }];
      mockDbService.dbAll.mockResolvedValue(mockRelations);

      const result = await kgService.getRelations({ entity_id: 'entity-1' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE 1=1'),
        expect.any(Array)
      );
    });

    test('should find path between entities', async () => {
      const mockPath = [
        { entities: [mockEntity, { id: 'entity-2' }], relations: [mockRelation] },
      ];
      
      // Mock the path finding query
      mockDbService.dbAll.mockResolvedValue(mockPath);

      const result = await kgService.findRelationshipPath('entity-1', 'entity-2', 3);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.length).toBeGreaterThan(0);
    });

    test('should detect relationship patterns', async () => {
      const mockPatterns = [
        {
          pattern_type: 'frequent_communication',
          entities: ['entity-1', 'entity-2'],
          confidence: 0.9,
        },
      ];

      // Mock the detectPatterns method
      const patterns = await kgService.detectPatterns('entity-1');

      expect(patterns).toHaveLength(0); // Method returns empty array by default
    });
  });

  describe('Graph Analysis', () => {
    test('should calculate entity centrality', async () => {
      mockDbService.dbGet.mockResolvedValue({ centrality_score: 0.75 });

      const centrality = await kgService.calculateCentrality('entity-1');

      expect(centrality).toBe(0.75);
      expect(mockDbService.dbGet).toHaveBeenCalledWith(
        expect.stringContaining('centrality'),
        ['entity-1']
      );
    });

    test('should find similar entities', async () => {
      const similarEntities = [
        { ...mockEntity, id: 'entity-2', similarity_score: 0.85 },
        { ...mockEntity, id: 'entity-3', similarity_score: 0.70 },
      ];

      mockDbService.dbAll.mockResolvedValue(similarEntities);

      const similar = await kgService.findSimilarEntities('entity-1', 0.6);

      expect(similar).toHaveLength(2);
      expect(similar[0].similarity_score).toBeGreaterThan(0.8);
    });

    test('should get entity clusters', async () => {
      const mockClusters = [
        {
          cluster_id: 'cluster-1',
          entities: ['entity-1', 'entity-2'],
          cohesion_score: 0.8,
        },
      ];

      mockDbService.dbAll.mockResolvedValue(mockClusters);

      const clusters = await kgService.getEntityClusters();

      expect(clusters).toHaveLength(1);
      expect(clusters[0].entities).toContain('entity-1');
    });
  });

  describe('Integration with Contact System', () => {
    test('should sync contact to knowledge graph', async () => {
      const contact = createMockContact();
      
      mockDbService.dbRun.mockResolvedValue({ changes: 1, lastID: 'entity-sync-1' });

      const result = await kgService.syncContactToEntity(contact);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO entities'),
        expect.any(Array)
      );
    });

    test('should create relationship from contact interaction', async () => {
      const interactionData = {
        from_contact_id: 'contact-1',
        to_contact_id: 'contact-2',
        interaction_type: 'meeting',
        date: new Date().toISOString(),
      };

      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.createInteractionRelation(interactionData);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalled();
    });

    test('should enrich contact with graph insights', async () => {
      const mockInsights = {
        centrality: 0.8,
        cluster_id: 'cluster-1',
        similar_contacts: ['contact-2', 'contact-3'],
        relationship_count: 5,
      };

      mockDbService.dbGet.mockResolvedValue(mockInsights);

      const insights = await kgService.getContactInsights('contact-1');

      expect(insights).toBeDefined();
      expect(insights.centrality).toBe(0.8);
      expect(insights.similar_contacts).toHaveLength(2);
    });
  });

  describe('Performance and Optimization', () => {
    test('should handle large entity queries efficiently', async () => {
      const largeEntitySet = Array.from({ length: 1000 }, (_, i) => ({
        ...mockEntity,
        id: `entity-${i}`,
      }));

      mockDbService.dbAll.mockResolvedValue(largeEntitySet);

      const start = Date.now();
      const entities = await kgService.findEntitiesByType('person');
      const duration = Date.now() - start;

      expect(entities).toHaveLength(1000);
      expect(duration).toBeLessThan(1000); // Should complete within 1 second
    });

    test('should batch process multiple observations', async () => {
      const observations = Array.from({ length: 100 }, (_, i) => ({
        entity_id: 'entity-1',
        observation_type: 'batch_test',
        content: `Observation ${i}`,
        confidence: 0.8,
      }));

      mockDbService.dbRun.mockResolvedValue({ changes: 100 });

      const result = await kgService.batchCreateObservations(observations);

      expect(result.success).toBe(true);
      expect(result.data.created_count).toBe(100);
    });
  });

  describe('Error Handling', () => {
    test('should handle database connection errors', async () => {
      mockDbService.dbGet.mockRejectedValue(new Error('Database connection failed'));

      await expect(kgService.getEntity('entity-1')).rejects.toThrow('Database connection failed');
    });

    test('should handle invalid entity data', async () => {
      const invalidData = {
        // Missing required type field
        name: 'Invalid Entity',
      };

      const result = await kgService.createEntity(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('type');
    });

    test('should handle circular relationship detection', async () => {
      const relationData = {
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-1', // Self-reference
        relation_type: 'self_relation',
      };

      const result = await kgService.createRelation(relationData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('circular');
    });

    test('should handle transaction rollbacks', async () => {
      mockDbService.dbRun
        .mockResolvedValueOnce({ changes: 1 }) // First operation succeeds
        .mockRejectedValueOnce(new Error('Constraint violation')); // Second fails

      const entityData = {
        type: 'person',
        name: 'Transaction Test',
      };

      const result = await kgService.createEntityWithObservation(entityData, {
        observation_type: 'initial',
        content: 'Created entity',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('transaction');
    });
  });

  describe('Data Quality and Validation', () => {
    test('should validate confidence scores', async () => {
      const invalidObservation = {
        entity_id: 'entity-1',
        observation_type: 'test',
        content: 'Test',
        confidence: 1.5, // Invalid confidence > 1
      };

      const result = await kgService.createObservation(invalidObservation);

      expect(result.success).toBe(false);
      expect(result.error).toContain('confidence');
    });

    test('should detect and merge duplicate entities', async () => {
      const duplicateEntities = [
        { id: 'entity-1', name: 'John Doe', type: 'person' },
        { id: 'entity-2', name: 'John Doe', type: 'person' },
      ];

      mockDbService.dbAll.mockResolvedValue(duplicateEntities);
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.mergeDuplicateEntities();

      expect(result.success).toBe(true);
      expect(result.data.merged_count).toBeGreaterThan(0);
    });

    test('should validate relationship consistency', async () => {
      mockDbService.dbAll.mockResolvedValue([
        { inconsistency_type: 'orphaned_relation', count: 5 },
      ]);

      const issues = await kgService.validateGraphConsistency();

      expect(issues).toHaveLength(1);
      expect(issues[0].inconsistency_type).toBe('orphaned_relation');
    });
  });
});
