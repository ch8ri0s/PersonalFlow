/**
 * Unit tests for Contact Query IPC Handlers
 * Tests relationship queries, validation, and duplicate checking
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import { registerContactQueryHandlers } from '../../../../src/electron/handlers/migrated/contact/contactQueryHandlers';
import type { Services } from '../../../../src/types/serviceManager';

describe('contactQueryHandlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Partial<Services>;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create mock services
    mockServices = {
      kgEntityService: {
        getEntity: vi.fn(),
        getEntitiesByIds: vi.fn(),
      } as any,
      kgRelationshipService: {
        queryRelations: vi.fn(),
      } as any,
      kgSearchService: {
        findByEmail: vi.fn(),
        findByPhone: vi.fn(),
        searchByName: vi.fn(),
      } as any,
    };

    // Create factory and capture registered handlers
    registeredHandlers = new Map();
    factory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    // Register handlers
    registerContactQueryHandlers(factory, mockServices as Services);

    vi.clearAllMocks();
  });

  describe('contact:getRelationships', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:getRelationships');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should return empty array when no relations found', async () => {
      const handler = registeredHandlers.get('contact:getRelationships');

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result).toEqual({ success: true, data: [] });
    });

    it('should fetch relationships using batch operation (N+1 fix)', async () => {
      const handler = registeredHandlers.get('contact:getRelationships');

      const mockRelations = [
        { to_entity_id: 'entity-1' },
        { to_entity_id: 'entity-2' },
        { to_entity_id: 'entity-3' },
      ];

      const mockEntities = [
        { id: 'entity-1', type: 'Email' },
        { id: 'entity-2', type: 'Phone' },
        { id: 'entity-3', type: 'Company' },
      ];

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockRelations,
        });

      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockEntities,
        });

      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      expect(result.data[0]).toHaveProperty('relation');
      expect(result.data[0]).toHaveProperty('entity');

      // Verify batch operation was used
      expect(
        mockServices.kgEntityService!.getEntitiesByIds
      ).toHaveBeenCalledWith(['entity-1', 'entity-2', 'entity-3']);

      // Verify individual getEntity was NOT called (N+1 prevention)
      expect(mockServices.kgEntityService!.getEntity).not.toHaveBeenCalled();
    });

    it('should filter out entities that failed to fetch', async () => {
      const handler = registeredHandlers.get('contact:getRelationships');

      const mockRelations = [
        { to_entity_id: 'entity-1' },
        { to_entity_id: 'entity-2' },
        { to_entity_id: 'entity-missing' },
      ];

      // Only return 2 entities (entity-missing not found)
      const mockEntities = [
        { id: 'entity-1', type: 'Email' },
        { id: 'entity-2', type: 'Phone' },
      ];

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockRelations,
        });

      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockEntities,
        });

      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2); // Missing entity filtered out
    });

    it('should handle batch fetch failure gracefully', async () => {
      const handler = registeredHandlers.get('contact:getRelationships');

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [{ to_entity_id: 'entity-1' }],
        });

      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Database error',
        });

      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result).toEqual({ success: true, data: [] });
    });
  });

  describe('contact:streamlined:validate', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:streamlined:validate');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should validate contact with valid data', async () => {
      const handler = registeredHandlers.get('contact:streamlined:validate');

      const result = await handler.handler({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.valid).toBe(true);
      expect(result.data.errors).toHaveLength(0);
    });

    it('should require at least one identifier', async () => {
      const handler = registeredHandlers.get('contact:streamlined:validate');

      const result = await handler.handler({
        contact_data: {},
      });

      expect(result.success).toBe(true);
      expect(result.data.valid).toBe(false);
      expect(result.data.errors).toContain(
        'Contact must have at least a name, email, or phone'
      );
    });

    it('should validate email format', async () => {
      const handler = registeredHandlers.get('contact:streamlined:validate');

      const result = await handler.handler({
        contact_data: {
          first_name: 'John',
          email: 'invalid-email',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.valid).toBe(false);
      expect(result.data.errors).toContain('Invalid email format');
    });

    it('should validate phone format', async () => {
      const handler = registeredHandlers.get('contact:streamlined:validate');

      const result = await handler.handler({
        contact_data: {
          first_name: 'John',
          phone: 'abc-def-ghij',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.valid).toBe(false);
      expect(result.data.errors).toContain('Invalid phone format');
    });

    it('should accept valid phone formats', async () => {
      const handler = registeredHandlers.get('contact:streamlined:validate');

      const validPhones = [
        '123-456-7890',
        '(123) 456-7890',
        '+1 123 456 7890',
        '1234567890',
      ];

      for (const phone of validPhones) {
        const result = await handler.handler({
          contact_data: {
            first_name: 'John',
            phone,
          },
        });

        expect(result.data.valid).toBe(true);
      }
    });
  });

});
