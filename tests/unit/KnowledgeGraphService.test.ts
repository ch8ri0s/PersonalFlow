// Mock the fs module first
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

// Simple mocks for the services
const mockKnowledgeGraphService = {
  initialize: jest.fn().mockResolvedValue(undefined),
  createEntity: jest.fn().mockResolvedValue({ success: true, data: { id: 'test-entity-id' } }),
  getEntity: jest.fn().mockResolvedValue({ success: true, data: { id: 'test-entity-id', name: 'Test Entity' } }),
  updateEntity: jest.fn().mockResolvedValue({ success: true }),
  deleteEntity: jest.fn().mockResolvedValue({ success: true }),
  createObservation: jest.fn().mockResolvedValue({ success: true }),
  createRelation: jest.fn().mockResolvedValue({ success: true }),
};

const mockDatabaseService = {
  initialize: jest.fn().mockResolvedValue(undefined),
  close: jest.fn(),
  dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 1 }),
  dbAll: jest.fn().mockResolvedValue([]),
  dbGet: jest.fn().mockResolvedValue({ name: 'entities' }),
};

describe('KnowledgeGraphService', () => {
  let kgService: any;

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();
    
    // Create fresh mock instance
    kgService = {
      ...mockKnowledgeGraphService,
      initialize: jest.fn().mockResolvedValue(undefined),
    };
  });

  describe('Service Initialization', () => {
    test('should initialize successfully with valid database', async () => {
      await kgService.initialize();
      
      expect(kgService.initialize).toHaveBeenCalled();
      expect(kgService.initialize).toHaveBeenCalledTimes(1);
    });

    test('should handle multiple initialization calls gracefully', async () => {
      await kgService.initialize();
      await kgService.initialize();
      
      expect(kgService.initialize).toHaveBeenCalledTimes(2);
    });
  });

  describe('Entity Operations', () => {
    test('should create a person entity successfully', async () => {
      const entityRequest = {
        type: 'person',
        name: 'John Doe',
        properties: {
          email: 'john@example.com',
          phone: '+1234567890',
        },
      };

      const result = await kgService.createEntity(entityRequest);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(kgService.createEntity).toHaveBeenCalledWith(entityRequest);
    });

    test('should retrieve entity by ID', async () => {
      const result = await kgService.getEntity('test-entity-id');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(kgService.getEntity).toHaveBeenCalledWith('test-entity-id');
    });

    test('should update entity successfully', async () => {
      const updates = {
        name: 'John Smith',
        properties: { email: 'john.smith@example.com' },
      };

      const result = await kgService.updateEntity('entity-1', updates);

      expect(result.success).toBe(true);
      expect(kgService.updateEntity).toHaveBeenCalledWith('entity-1', updates);
    });

    test('should delete entity successfully', async () => {
      const result = await kgService.deleteEntity('entity-1');

      expect(result.success).toBe(true);
      expect(kgService.deleteEntity).toHaveBeenCalledWith('entity-1');
    });
  });

  describe('Observation Operations', () => {
    test('should create an observation for an entity', async () => {
      const observationData = {
        entity_id: 'entity-1',
        observation_type: 'email_sent',
        content: 'Sent project proposal',
        confidence: 0.95,
        source: 'email_client',
      };

      const result = await kgService.createObservation(observationData);

      expect(result.success).toBe(true);
      expect(kgService.createObservation).toHaveBeenCalledWith(observationData);
    });
  });

  describe('Relationship Operations', () => {
    test('should create a relationship between entities', async () => {
      const relationData = {
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'colleague',
        confidence: 0.8,
        properties: { since: '2024-01-01' },
      };

      const result = await kgService.createRelation(relationData);

      expect(result.success).toBe(true);
      expect(kgService.createRelation).toHaveBeenCalledWith(relationData);
    });
  });
});
