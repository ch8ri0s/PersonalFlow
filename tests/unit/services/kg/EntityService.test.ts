import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EntityService } from '../../../../src/services/kg/EntityService';
import type { DatabaseService } from '../../../../src/types/services';

describe('EntityService', () => {
  let entityService: EntityService;
  let mockDb: any;

  beforeEach(() => {
    // Mock database
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue({
          run: vi.fn().mockReturnValue({ changes: 1 }),
          get: vi.fn(),
          all: vi.fn().mockReturnValue([]),
        }),
        transaction: vi.fn((fn) => fn),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn(),
    };

    entityService = new EntityService(mockDb as DatabaseService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Entity Creation', () => {
    it('should create a contact entity with validation', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+1234567890',
      };

      mockDb.db.prepare().get.mockReturnValue(null); // No existing entity

      const result = await entityService.createEntity({
        type: 'Contact',
        data: contactData,
      });

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        type: 'Contact',
        name: 'John Doe',
        properties: contactData,
      });
    });

    it('should create a company entity', async () => {
      const companyData = {
        name: 'Acme Corp',
        domain: 'acme.com',
        industry: 'Technology',
        size: '50-200',
      };

      const result = await entityService.createEntity({
        type: 'Company',
        data: companyData,
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Company');
      expect(result.data?.name).toBe('Acme Corp');
    });

    it('should create a setting entity for LLM configuration', async () => {
      const settingData = {
        key: 'llm.provider',
        value: JSON.stringify({ provider: 'openai', model: 'gpt-4' }),
        category: 'ai',
        description: 'LLM provider configuration',
      };

      const result = await entityService.createEntity({
        type: 'Setting',
        data: settingData,
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Setting');
    });

    it('should create an MCP server configuration entity', async () => {
      const mcpData = {
        name: 'code-assistant',
        transport: 'stdio',
        command: 'node',
        args: JSON.stringify(['./mcp-server.js']),
        capabilities: JSON.stringify(['completion', 'chat']),
        is_enabled: true,
      };

      const result = await entityService.createEntity({
        type: 'MCPServer',
        data: mcpData,
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('MCPServer');
    });

    it('should handle entity creation failure', async () => {
      mockDb.db.prepare().run.mockImplementation(() => {
        throw new Error('Database error');
      });

      const result = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
    });
  });

  describe('Entity Retrieval', () => {
    it('should get entity by ID', async () => {
      const mockEntity = {
        id: '123',
        type: 'Contact',
        name: 'John Doe',
        properties: '{"first_name":"John","last_name":"Doe"}',
        is_current: 1,
        created_at: new Date().toISOString(),
      };

      mockDb.db.prepare().get.mockReturnValue(mockEntity);

      const result = await entityService.getEntity('123');

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('123');
      expect(result.data?.properties).toEqual({
        first_name: 'John',
        last_name: 'Doe',
      });
    });

    it('should return null for non-existent entity', async () => {
      mockDb.db.prepare().get.mockReturnValue(null);

      const result = await entityService.getEntity('nonexistent');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });
  });

  describe('Entity Update', () => {
    it('should update entity properties', async () => {
      const existingEntity = {
        id: '123',
        type: 'Contact',
        name: 'John Doe',
        properties: '{"first_name":"John","last_name":"Doe"}',
        is_current: 1,
      };

      mockDb.db.prepare().get.mockReturnValue(existingEntity);

      const result = await entityService.updateEntity({
        id: '123',
        data: { first_name: 'Jane', last_name: 'Smith' },
      });

      expect(result.success).toBe(true);
      expect(mockDb.db.prepare().run).toHaveBeenCalled();
    });

    it('should fail to update non-existent entity', async () => {
      mockDb.db.prepare().get.mockReturnValue(null);

      const result = await entityService.updateEntity({
        id: 'nonexistent',
        data: { name: 'Test' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('Entity Deletion', () => {
    it('should soft delete entity', async () => {
      mockDb.db.prepare().run.mockReturnValue({ changes: 1 });

      const result = await entityService.deleteEntity('123');

      expect(result.success).toBe(true);
      expect(mockDb.db.prepare).toHaveBeenCalled();
      // Verify soft delete (setting is_current = 0)
      const sqlCall = mockDb.db.prepare.mock.calls[0][0];
      expect(sqlCall).toContain('is_current = 0');
    });
  });

  describe('Entity Query', () => {
    it('should query entities by type', async () => {
      const mockContacts = [
        { id: '1', type: 'Contact', name: 'John Doe', properties: '{}' },
        { id: '2', type: 'Contact', name: 'Jane Smith', properties: '{}' },
      ];

      mockDb.db.prepare().all.mockReturnValue(mockContacts);

      const result = await entityService.getEntitiesByType('Contact');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
    });

    it('should search entities by name', async () => {
      const mockResults = [
        { id: '1', type: 'Contact', name: 'John Doe', properties: '{}' },
      ];

      mockDb.db.prepare().all.mockReturnValue(mockResults);

      const result = await entityService.searchByName('John');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
    });

    it('should handle complex property queries', async () => {
      mockDb.db.prepare().all.mockReturnValue([]);

      const result = await entityService.queryEntities({
        type: 'Contact',
        properties: { company: 'Acme Corp' },
        limit: 10,
      });

      expect(result.success).toBe(true);
      // Verify JSON extraction in query
      const sqlCall = mockDb.db.prepare.mock.calls[0][0];
      expect(sqlCall).toContain('json_extract');
    });
  });

  describe('Batch Operations', () => {
    it('should batch create entities', async () => {
      const entities = [
        { type: 'Contact' as const, data: { first_name: 'John' } },
        { type: 'Contact' as const, data: { first_name: 'Jane' } },
      ];

      const result = await entityService.batchCreate(entities);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
    });
  });

  describe('Temporal Features', () => {
    it('should retrieve entity history', async () => {
      const history = [
        { id: '123', version: 1, created_at: '2024-01-01', is_current: 0 },
        { id: '123', version: 2, created_at: '2024-01-02', is_current: 1 },
      ];

      mockDb.db.prepare().all.mockReturnValue(history);

      const result = await entityService.getEntityHistory('123');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
    });
  });

  describe('Entity Type Validation', () => {
    it('should extract correct names for different entity types', async () => {
      const testCases = [
        {
          type: 'Contact' as const,
          data: { first_name: 'John', last_name: 'Doe' },
          expected: 'John Doe',
        },
        {
          type: 'Company' as const,
          data: { name: 'Acme Corp' },
          expected: 'Acme Corp',
        },
        {
          type: 'Email' as const,
          data: { address: 'test@example.com' },
          expected: 'test@example.com',
        },
        {
          type: 'Phone' as const,
          data: { number: '+1234567890' },
          expected: '+1234567890',
        },
        {
          type: 'Meeting' as const,
          data: { title: 'Team Standup' },
          expected: 'Team Standup',
        },
        {
          type: 'Setting' as const,
          data: { key: 'theme.mode' },
          expected: 'theme.mode',
        },
        {
          type: 'MCPServer' as const,
          data: { name: 'assistant' },
          expected: 'assistant',
        },
      ];

      for (const testCase of testCases) {
        const result = await entityService.createEntity({
          type: testCase.type,
          data: testCase.data,
        });

        expect(result.data?.name).toBe(testCase.expected);
      }
    });
  });
});
