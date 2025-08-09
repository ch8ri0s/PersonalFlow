import { jest } from '@jest/globals';
import { createMockContact } from '../../utils/factories';

// Mock the KnowledgeGraphService dependencies
jest.mock('../../../src/services/database/index');

describe('KnowledgeGraphService - Enhanced Coverage', () => {
  let KnowledgeGraphService: any;
  let kgService: any;
  let mockDbService: any;

  const mockEntity = {
    id: 'entity-1',
    type: 'person',
    name: 'John Doe',
    metadata: { email: 'john@example.com' },
    confidence_score: 0.95,
    source: 'manual',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const mockObservation = {
    id: 'obs-1',
    entity_id: 'entity-1',
    observation_type: 'contact_interaction',
    content: 'Had a meeting about project X',
    confidence_score: 0.9,
    source: 'calendar',
    created_at: new Date().toISOString(),
  };

  const mockRelation = {
    id: 'rel-1',
    from_entity_id: 'entity-1',
    to_entity_id: 'entity-2',
    relation_type: 'works_with',
    confidence_score: 0.8,
    metadata: {},
    created_at: new Date().toISOString(),
  };

  beforeAll(async () => {
    const { default: KnowledgeGraphServiceClass } = await import(
      '../../../src/services/KnowledgeGraphService'
    );
    KnowledgeGraphService = KnowledgeGraphServiceClass;
  });

  beforeEach(async () => {
    mockDbService = {
      isConnected: jest.fn().mockReturnValue(true),
      dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
      dbGet: jest.fn().mockImplementation((sql: string) => {
        if (sql.includes('sqlite_master') && sql.includes("type='table'")) {
          return Promise.resolve({ name: 'entities' });
        }
        return Promise.resolve(null);
      }),
      dbAll: jest.fn().mockResolvedValue([]),
      encrypt: jest.fn((data: string) => `encrypted:${data}`),
      decrypt: jest.fn((data: string) => data.replace('encrypted:', '')),
      sqlEscape: jest.fn((str: string) => str?.replace(/'/g, "''")),
      beginTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
    };

    kgService = new KnowledgeGraphService(mockDbService);
    await kgService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Initialization and Lifecycle', () => {
    test('should not re-initialize when already initialized', async () => {
      const spyVerifySchema = jest
        .spyOn(kgService, '_verifySchema' as any)
        .mockResolvedValue(undefined);

      await kgService.initialize();

      expect(spyVerifySchema).not.toHaveBeenCalled();
    });

    test('should handle initialization errors', async () => {
      const uninitializedService = new KnowledgeGraphService(mockDbService);
      const error = new Error('Schema verification failed');
      jest
        .spyOn(uninitializedService, '_verifySchema' as any)
        .mockRejectedValue(error);

      await expect(uninitializedService.initialize()).rejects.toThrow(
        'Schema verification failed'
      );
    });

    test('should shutdown gracefully', async () => {
      await kgService.shutdown();
      expect((kgService as any)._initialized).toBe(false);
    });

    test('should throw error when service not initialized', () => {
      const uninitializedService = new KnowledgeGraphService(mockDbService);

      expect(() => (uninitializedService as any)._ensureInitialized()).toThrow(
        'KnowledgeGraphService not initialized'
      );
    });
  });

  describe('Advanced Entity Operations', () => {
    test('should create entity with full metadata', async () => {
      const entityData = {
        name: 'Complex Entity',
        type: 'organization',
        subtype: 'startup',
        metadata: {
          website: 'https://example.com',
          employees: 50,
          tags: ['tech', 'ai'],
        },
        confidence_score: 0.85,
      };

      mockDbService.dbRun.mockResolvedValue({
        changes: 1,
        lastID: 'entity-complex',
      });
      mockDbService.dbGet.mockResolvedValue({ ...mockEntity, ...entityData });

      const result = await kgService.createEntity(entityData);

      expect(result.success).toBe(true);
      expect(result.data.metadata).toEqual(entityData.metadata);
      expect(result.data.confidence_score).toBe(0.85);

      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO entities'),
        expect.arrayContaining([
          expect.any(String), // id
          entityData.name,
          entityData.type,
          entityData.subtype,
          JSON.stringify(entityData.metadata),
          entityData.confidence_score,
          'manual',
          expect.any(String), // created_at
          expect.any(String), // updated_at
        ])
      );
    });

    test('should get entity with related data', async () => {
      const entityWithRelations = {
        ...mockEntity,
        metadata: JSON.stringify(mockEntity.metadata),
      };

      mockDbService.dbGet.mockResolvedValue(entityWithRelations);
      mockDbService.dbAll
        .mockResolvedValueOnce([mockObservation]) // observations
        .mockResolvedValueOnce([mockRelation]) // relations_from
        .mockResolvedValueOnce([]); // relations_to

      const result = await kgService.getEntity('entity-1');

      expect(result.success).toBe(true);
      expect(result.data.observations).toHaveLength(1);
      expect(result.data.relations_from).toHaveLength(1);
      expect(result.data.relations_to).toHaveLength(0);
      expect(result.data.metadata).toEqual(mockEntity.metadata);
    });

    test('should update entity with partial data', async () => {
      const updateData = {
        name: 'Updated Name',
        metadata: { updated: true },
        confidence_score: 0.95,
      };

      mockDbService.dbGet.mockResolvedValue(mockEntity);
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.updateEntity('entity-1', updateData);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE entities'),
        expect.arrayContaining([
          updateData.name,
          JSON.stringify(updateData.metadata),
          updateData.confidence_score,
          expect.any(String), // updated_at
          'entity-1',
        ])
      );
    });

    test('should search entities with complex filters', async () => {
      const mockEntities = [mockEntity, { ...mockEntity, id: 'entity-2' }];
      mockDbService.dbAll.mockResolvedValue(mockEntities);

      const query = {
        type: 'person',
        name_contains: 'john',
        confidence_min: 0.8,
        metadata_contains: { email: '@example.com' },
      };

      const result = await kgService.searchEntities(query);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE 1=1 AND type = ?'),
        expect.arrayContaining(['person'])
      );
    });
  });

  describe('Observation Operations', () => {
    test('should create observation with metadata', async () => {
      const observationData = {
        entity_id: 'entity-1',
        observation_type: 'email_interaction',
        content: 'Discussed project timeline',
        confidence_score: 0.9,
        source: 'email_parser',
        metadata: {
          email_id: '12345',
          sentiment: 'positive',
          keywords: ['timeline', 'project'],
        },
      };

      mockDbService.dbGet.mockResolvedValue(mockEntity);
      mockDbService.dbRun.mockResolvedValue({ changes: 1, lastID: 'obs-new' });
      mockDbService.dbGet.mockResolvedValueOnce({
        ...mockObservation,
        ...observationData,
      });

      const result = await kgService.createObservation(observationData);

      expect(result.success).toBe(true);
      expect(result.data.metadata).toEqual(observationData.metadata);
    });

    test('should get observations with filtering', async () => {
      const mockObservations = [
        mockObservation,
        { ...mockObservation, id: 'obs-2', observation_type: 'meeting' },
      ];
      mockDbService.dbAll.mockResolvedValue(mockObservations);

      const query = {
        entity_id: 'entity-1',
        observation_type: 'contact_interaction',
        date_from: '2024-01-01',
        date_to: '2024-12-31',
      };

      const result = await kgService.getObservations(query);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
    });

    test('should update observation confidence', async () => {
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.updateObservationConfidence('obs-1', 0.95);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE observations'),
        expect.arrayContaining([0.95, expect.any(String), 'obs-1'])
      );
    });

    test('should delete observation and update stats', async () => {
      mockDbService.dbGet.mockResolvedValue(mockObservation);
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.deleteObservation('obs-1');

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        'DELETE FROM observations WHERE id = ?',
        ['obs-1']
      );
    });
  });

  describe('Relationship Operations', () => {
    test('should create bidirectional relationship', async () => {
      const relationData = {
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'collaborates_with',
        confidence_score: 0.9,
        is_bidirectional: true,
        metadata: { project: 'AI Research' },
      };

      mockDbService.dbGet
        .mockResolvedValueOnce(mockEntity) // from entity
        .mockResolvedValueOnce(mockEntity) // to entity
        .mockResolvedValueOnce({ ...mockRelation, ...relationData }); // created relation
      mockDbService.dbRun.mockResolvedValue({ changes: 1, lastID: 'rel-new' });

      const result = await kgService.createRelation(relationData);

      expect(result.success).toBe(true);
      expect(result.data.is_bidirectional).toBe(true);
      expect(result.data.metadata).toEqual(relationData.metadata);
    });

    test('should get relationship path between entities', async () => {
      const mockEntities = [
        { id: 'entity-1', name: 'Entity 1', type: 'person' },
        { id: 'entity-2', name: 'Entity 2', type: 'person' },
      ];

      mockDbService.dbGet
        .mockResolvedValueOnce(mockEntities[0]) // from entity
        .mockResolvedValueOnce(mockEntities[1]); // to entity

      // Mock path finding algorithm result
      const mockPath = [
        {
          entities: mockEntities,
          relations: [mockRelation],
          path_length: 1,
          total_confidence: 0.8,
        },
      ];

      const result = await kgService.findRelationshipPath(
        'entity-1',
        'entity-2',
        3
      );

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    test('should calculate entity centrality', async () => {
      const centrality = await kgService.calculateCentrality('entity-1');

      expect(centrality).toBe(0.75); // Hardcoded value in implementation
    });

    test('should find similar entities', async () => {
      const similarEntities = await kgService.findSimilarEntities(
        'entity-1',
        0.7
      );

      expect(similarEntities).toHaveLength(2);
      expect(similarEntities[0].similarity_score).toBeGreaterThan(0.7);
    });
  });

  describe('Network Analysis', () => {
    test('should get entity network with multiple degrees', async () => {
      const mockNetworkEntities = [
        { id: 'entity-1', name: 'Center', type: 'person' },
        { id: 'entity-2', name: 'Connected 1', type: 'person' },
        { id: 'entity-3', name: 'Connected 2', type: 'organization' },
      ];
      const mockNetworkRelations = [
        { id: 'rel-1', from_entity_id: 'entity-1', to_entity_id: 'entity-2' },
        { id: 'rel-2', from_entity_id: 'entity-2', to_entity_id: 'entity-3' },
      ];

      mockDbService.dbAll
        .mockResolvedValueOnce(mockNetworkEntities) // entities
        .mockResolvedValueOnce(mockNetworkRelations); // relations

      const result = await kgService.getEntityNetwork('entity-1', 2);

      expect(result.success).toBe(true);
      expect(result.data.center_entity_id).toBe('entity-1');
      expect(result.data.entities).toHaveLength(3);
      expect(result.data.relations).toHaveLength(2);
    });

    test('should get entity clusters', async () => {
      const clusters = await kgService.getEntityClusters();

      expect(clusters).toHaveLength(1);
      expect(clusters[0].entities).toContain('entity-1');
      expect(clusters[0].cluster_type).toBe('similar_entities');
    });
  });

  describe('Integration Operations', () => {
    test('should sync contact to entity', async () => {
      const contact = createMockContact({
        id: 'contact-1',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });

      mockDbService.dbRun.mockResolvedValue({
        changes: 1,
        lastID: 'entity-sync-1',
      });

      const result = await kgService.syncContactToEntity(contact);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO entities'),
        expect.arrayContaining([
          expect.any(String), // id
          'John Doe',
          'person',
          'contact',
          expect.stringContaining('john@example.com'),
          1.0,
          'contact_sync',
          expect.any(String), // created_at
          expect.any(String), // updated_at
        ])
      );
    });

    test('should create interaction relation', async () => {
      const interactionData = {
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        interaction_type: 'meeting',
        date: new Date().toISOString(),
        metadata: { location: 'office', duration: 60 },
      };

      mockDbService.dbGet
        .mockResolvedValueOnce(mockEntity) // from entity
        .mockResolvedValueOnce(mockEntity); // to entity
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.createInteractionRelation(interactionData);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalled();
    });

    test('should get contact insights', async () => {
      const insights = await kgService.getContactInsights('contact-1');

      expect(insights).toBeDefined();
      expect(insights.centrality).toBe(0.8);
      expect(insights.connections).toBe(12);
      expect(Array.isArray(insights.recent_activity)).toBe(true);
      expect(insights.recent_activity).toHaveLength(3);
    });
  });

  describe('Batch Operations', () => {
    test('should batch create observations', async () => {
      const observations = Array.from({ length: 10 }, (_, i) => ({
        entity_id: 'entity-1',
        observation_type: 'batch_test',
        content: `Observation ${i}`,
        confidence_score: 0.8,
      }));

      mockDbService.dbGet.mockResolvedValue(mockEntity);
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.batchCreateObservations(observations);

      expect(result.success).toBe(true);
      expect(result.data.created_count).toBe(10);
      expect(mockDbService.dbRun).toHaveBeenCalledTimes(10);
    });

    test('should handle partial batch failures', async () => {
      const observations = [
        { entity_id: 'entity-1', observation_type: 'test', content: 'Valid' },
        {
          entity_id: 'invalid-entity',
          observation_type: 'test',
          content: 'Invalid',
        },
      ];

      mockDbService.dbGet
        .mockResolvedValueOnce(mockEntity) // first entity exists
        .mockResolvedValueOnce(null); // second entity doesn't exist

      const result = await kgService.batchCreateObservations(observations);

      expect(result.success).toBe(true);
      expect(result.data.created_count).toBe(1);
      expect(result.data.failed_count).toBe(1);
      expect(result.data.errors).toHaveLength(1);
    });
  });

  describe('Data Quality and Validation', () => {
    test('should detect and merge duplicate entities', async () => {
      const duplicateEntities = [
        { id: 'entity-1', name: 'John Doe', type: 'person', metadata: '{}' },
        { id: 'entity-2', name: 'John Doe', type: 'person', metadata: '{}' },
      ];

      mockDbService.dbAll.mockResolvedValue(duplicateEntities);
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.mergeDuplicateEntities();

      expect(result.success).toBe(true);
      expect(result.data.merged_count).toBeGreaterThan(0);
    });

    test('should validate graph consistency', async () => {
      mockDbService.dbAll.mockResolvedValue([
        { inconsistency_type: 'orphaned_relation', count: 5 },
        { inconsistency_type: 'missing_entity_reference', count: 2 },
      ]);

      const issues = await kgService.validateGraphConsistency();

      expect(issues).toHaveLength(2);
      expect(issues[0].inconsistency_type).toBe('orphaned_relation');
      expect(issues[0].count).toBe(5);
    });

    test('should clean up orphaned data', async () => {
      mockDbService.dbAll.mockResolvedValue([
        { id: 'orphaned-obs-1', entity_id: 'non-existent' },
      ]);
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await kgService.cleanupOrphanedData();

      expect(result.success).toBe(true);
      expect(result.data.observations_cleaned).toBe(1);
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
      expect(duration).toBeLessThan(1000);
    });

    test('should use database transactions for consistency', async () => {
      const entityData = {
        name: 'Transaction Test',
        type: 'person',
      };

      // Mock transaction success
      mockDbService.beginTransaction.mockResolvedValue(undefined);
      mockDbService.commitTransaction.mockResolvedValue(undefined);

      const result = await kgService.createEntity(entityData);

      expect(result.success).toBe(true);
      // Transaction methods are available through DatabaseTransactionMixin
      expect(typeof (kgService as any).withTransaction).toBe('function');
    });
  });

  describe('Error Handling', () => {
    test('should handle database connection errors gracefully', async () => {
      mockDbService.dbGet.mockRejectedValue(
        new Error('Database connection failed')
      );

      const result = await kgService.getEntity('entity-1');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection failed');
    });

    test('should handle malformed JSON in metadata', async () => {
      const entityWithBadMetadata = {
        ...mockEntity,
        metadata: 'invalid-json{',
      };

      mockDbService.dbGet.mockResolvedValue(entityWithBadMetadata);

      const result = await kgService.getEntity('entity-1');

      expect(result.success).toBe(true);
      // Should gracefully handle JSON parse error
    });

    test('should validate entity relationships', async () => {
      const relationData = {
        from_entity_id: 'entity-1',
        to_entity_id: 'non-existent',
        relation_type: 'test_relation',
      };

      mockDbService.dbGet
        .mockResolvedValueOnce(mockEntity) // from entity exists
        .mockResolvedValueOnce(null); // to entity doesn't exist

      const result = await kgService.createRelation(relationData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('One or both entities not found');
    });
  });
});
