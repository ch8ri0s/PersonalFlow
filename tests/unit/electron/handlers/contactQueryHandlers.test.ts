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
      deduplicationService: {
        findDuplicates: vi.fn(),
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

      mockServices.kgRelationshipService!.queryRelations = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await handler.handler({ contactId: 'contact-123' });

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

      mockServices.kgRelationshipService!.queryRelations = vi.fn().mockResolvedValue({
        success: true,
        data: mockRelations,
      });

      mockServices.kgEntityService!.getEntitiesByIds = vi.fn().mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      const result = await handler.handler({ contactId: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      expect(result.data[0]).toHaveProperty('relation');
      expect(result.data[0]).toHaveProperty('entity');

      // Verify batch operation was used
      expect(mockServices.kgEntityService!.getEntitiesByIds).toHaveBeenCalledWith(
        ['entity-1', 'entity-2', 'entity-3']
      );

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

      mockServices.kgRelationshipService!.queryRelations = vi.fn().mockResolvedValue({
        success: true,
        data: mockRelations,
      });

      mockServices.kgEntityService!.getEntitiesByIds = vi.fn().mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      const result = await handler.handler({ contactId: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2); // Missing entity filtered out
    });

    it('should handle batch fetch failure gracefully', async () => {
      const handler = registeredHandlers.get('contact:getRelationships');

      mockServices.kgRelationshipService!.queryRelations = vi.fn().mockResolvedValue({
        success: true,
        data: [{ to_entity_id: 'entity-1' }],
      });

      mockServices.kgEntityService!.getEntitiesByIds = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const result = await handler.handler({ contactId: 'contact-123' });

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
        contactData: {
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
        contactData: {},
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
        contactData: {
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
        contactData: {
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
          contactData: {
            first_name: 'John',
            phone,
          },
        });

        expect(result.data.valid).toBe(true);
      }
    });
  });

  describe('contact:streamlined:checkDuplicates', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:streamlined:checkDuplicates');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should use DeduplicationService when available', async () => {
      const handler = registeredHandlers.get('contact:streamlined:checkDuplicates');

      mockServices.deduplicationService!.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          entityCluster: {
            entities: [
              { id: 'temp-check-123', type: 'Contact' },
              { id: 'contact-1', type: 'Contact', properties: { first_name: 'John' } },
            ],
            avgSimilarity: 0.85,
          },
        },
      });

      const result = await handler.handler({
        contactData: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.has_duplicates).toBe(true);
      expect(result.data.duplicates).toHaveLength(1); // Excludes temp entity
      expect(mockServices.deduplicationService!.findDuplicates).toHaveBeenCalledWith({
        entity: expect.objectContaining({
          type: 'Contact',
          properties: expect.objectContaining({
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          }),
        }),
        entityType: 'Contact',
        threshold: 0.8,
      });
    });

    it('should fall back to legacy SearchService when DeduplicationService unavailable', async () => {
      const handler = registeredHandlers.get('contact:streamlined:checkDuplicates');

      // Remove deduplicationService
      delete mockServices.deduplicationService;

      const mockDuplicates = [
        { id: 'contact-1', properties: { first_name: 'John' } },
      ];

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: mockDuplicates,
      });

      const result = await handler.handler({
        contactData: {
          email: 'john@example.com',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.has_duplicates).toBe(true);
      expect(mockServices.kgSearchService!.findByEmail).toHaveBeenCalled();
    });

    it('should find duplicates by email', async () => {
      const handler = registeredHandlers.get('contact:streamlined:checkDuplicates');

      const mockDuplicates = [
        { id: 'contact-1', properties: { first_name: 'John' } },
        { id: 'contact-2', properties: { first_name: 'Jane' } },
      ];

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: mockDuplicates,
      });

      const result = await handler.handler({
        contactData: {
          email: 'john@example.com',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.has_duplicates).toBe(true);
      expect(result.data.duplicates).toHaveLength(2);
      expect(result.data.count).toBe(2);
    });

    it('should find duplicates by phone (fallback)', async () => {
      const handler = registeredHandlers.get('contact:streamlined:checkDuplicates');

      const mockDuplicates = [{ id: 'contact-1' }];

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockServices.kgSearchService!.findByPhone = vi.fn().mockResolvedValue({
        success: true,
        data: mockDuplicates,
      });

      const result = await handler.handler({
        contactData: {
          phone: '123-456-7890',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.has_duplicates).toBe(true);
      expect(mockServices.kgSearchService!.findByPhone).toHaveBeenCalled();
    });

    it('should find duplicates by name (fallback)', async () => {
      const handler = registeredHandlers.get('contact:streamlined:checkDuplicates');

      const mockDuplicates = [{ id: 'contact-1', score: 0.9 }];

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockServices.kgSearchService!.findByPhone = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: mockDuplicates,
      });

      const result = await handler.handler({
        contactData: {
          first_name: 'John',
          last_name: 'Doe',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.has_duplicates).toBe(true);
      expect(mockServices.kgSearchService!.searchByName).toHaveBeenCalledWith('John Doe');
    });

    it('should filter low-confidence name matches', async () => {
      const handler = registeredHandlers.get('contact:streamlined:checkDuplicates');

      const mockResults = [
        { id: 'contact-1', score: 0.9 }, // High confidence
        { id: 'contact-2', score: 0.5 }, // Low confidence
      ];

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: mockResults,
      });

      const result = await handler.handler({
        contactData: {
          first_name: 'John',
          last_name: 'Doe',
        },
      });

      // Only high-confidence match should be returned
      expect(result.data.duplicates).toHaveLength(1);
      expect(result.data.duplicates[0].score).toBeGreaterThan(0.8);
    });

    it('should return max 5 duplicates', async () => {
      const handler = registeredHandlers.get('contact:streamlined:checkDuplicates');

      const mockDuplicates = Array.from({ length: 10 }, (_, i) => ({
        id: `contact-${i}`,
      }));

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: mockDuplicates,
      });

      const result = await handler.handler({
        contactData: {
          email: 'john@example.com',
        },
      });

      expect(result.data.duplicates).toHaveLength(5);
      expect(result.data.count).toBe(10); // Total count should be 10
    });
  });

  describe('contact:checkDuplicatesWithDecision', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should use DeduplicationService for Gmail suggestions when available', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      mockServices.deduplicationService!.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          entityCluster: {
            entities: [
              { id: 'temp-check-123', type: 'Contact' },
              { id: 'contact-1', type: 'Contact', properties: { first_name: 'John' } },
            ],
            avgSimilarity: 0.85,
          },
        },
      });

      const result = await handler.handler({
        formData: {
          firstName: 'John',
          lastName: 'Doe',
          email: 'john@example.com',
          company: 'Acme Corp',
        },
        backgroundMode: false,
      });

      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(true);
      expect(result.data.recommendedAction).toBe('review'); // 85% = review
      expect(result.data.highestConfidence).toBe(85);
      expect(mockServices.deduplicationService!.findDuplicates).toHaveBeenCalledWith({
        entity: expect.objectContaining({
          type: 'Contact',
          properties: expect.objectContaining({
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            company: 'Acme Corp',
          }),
        }),
        entityType: 'Contact',
        threshold: 0.8,
      });
    });

    it('should recommend merge for high confidence duplicates (>= 90%)', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      mockServices.deduplicationService!.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          entityCluster: {
            entities: [
              { id: 'temp-check-123', type: 'Contact' },
              { id: 'contact-1', type: 'Contact', properties: { first_name: 'John' } },
            ],
            avgSimilarity: 0.95,
          },
        },
      });

      const result = await handler.handler({
        formData: {
          firstName: 'John',
          lastName: 'Doe',
          email: 'john@example.com',
        },
        backgroundMode: false,
      });

      expect(result.data.recommendedAction).toBe('merge');
      expect(result.data.highestConfidence).toBe(95);
      expect(result.data.shouldShowMergeScreen).toBe(true);
    });

    it('should recommend create for low confidence (< 70%)', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      mockServices.deduplicationService!.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          entityCluster: {
            entities: [
              { id: 'temp-check-123', type: 'Contact' },
              { id: 'contact-1', type: 'Contact', properties: { first_name: 'John' } },
            ],
            avgSimilarity: 0.65,
          },
        },
      });

      const result = await handler.handler({
        formData: {
          firstName: 'John',
          lastName: 'Smith',
        },
        backgroundMode: false,
      });

      expect(result.data.recommendedAction).toBe('create');
      expect(result.data.shouldShowMergeScreen).toBe(false);
    });

    it('should fall back to legacy SearchService when DeduplicationService unavailable', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      // Remove deduplicationService to test fallback
      delete mockServices.deduplicationService;

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'contact-1' }],
      });

      const result = await handler.handler({
        formData: {
          emails: [{ address: 'john@example.com' }],
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(true);
      expect(mockServices.kgSearchService!.findByEmail).toHaveBeenCalled();
    });

    it('should handle ensemble scoring with email + name + company', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      mockServices.deduplicationService!.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          entityCluster: {
            entities: [
              { id: 'temp-check-123', type: 'Contact' },
              { id: 'contact-1', type: 'Contact', properties: { first_name: 'John' } },
            ],
            avgSimilarity: 0.82, // Combined email (35%) + name (40%) + company (10%)
          },
        },
      });

      const result = await handler.handler({
        formData: {
          firstName: 'John',
          lastName: 'Doe',
          email: 'john@example.com',
          company: 'Acme Corp',
        },
      });

      expect(result.data.hasDuplicates).toBe(true);
      expect(result.data.recommendedAction).toBe('review'); // 82% = review
    });

    it('should skip duplicate check when flag is set', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      const result = await handler.handler({
        skipDuplicateCheck: true,
        formData: {},
      });

      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(false);
      expect(result.data.recommendedAction).toBe('create');
      expect(result.data.shouldShowMergeScreen).toBe(false);
    });

    it('should check duplicates by email in parallel', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      const mockDuplicates = [{ id: 'contact-1' }];

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: mockDuplicates,
      });

      const result = await handler.handler({
        formData: {
          emails: [{ address: 'john@example.com' }, { address: 'john@work.com' }],
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(true);

      // Verify parallel execution - both emails should be checked
      expect(mockServices.kgSearchService!.findByEmail).toHaveBeenCalledTimes(2);
    });

    it('should check duplicates by phone in parallel', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      const mockDuplicates = [{ id: 'contact-1' }];

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockServices.kgSearchService!.findByPhone = vi.fn().mockResolvedValue({
        success: true,
        data: mockDuplicates,
      });

      const result = await handler.handler({
        formData: {
          phones: [{ number: '123-456-7890' }, { number: '098-765-4321' }],
        },
      });

      expect(result.success).toBe(true);
      expect(mockServices.kgSearchService!.findByPhone).toHaveBeenCalledTimes(2);
    });

    it('should recommend merge for high confidence (>=0.9)', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'contact-1' }],
      });

      const result = await handler.handler({
        formData: {
          emails: [{ address: 'john@example.com' }],
        },
      });

      expect(result.data.recommendedAction).toBe('merge');
      expect(result.data.highestConfidence).toBeGreaterThanOrEqual(90); // Percentage
    });

    it('should recommend merge for phone match (0.9 confidence)', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockServices.kgSearchService!.findByPhone = vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'contact-1' }],
      });

      const result = await handler.handler({
        formData: {
          phones: [{ number: '123-456-7890' }],
        },
      });

      // Phone match has 0.9 confidence which is >= 0.9, so should recommend merge
      expect(result.data.recommendedAction).toBe('merge');
      expect(result.data.highestConfidence).toBe(90); // Phone confidence is 0.9
    });

    it('should remove duplicate entries across search types', async () => {
      const handler = registeredHandlers.get('contact:checkDuplicatesWithDecision');

      const sameDuplicate = { id: 'contact-1' };

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
        success: true,
        data: [sameDuplicate],
      });

      mockServices.kgSearchService!.findByPhone = vi.fn().mockResolvedValue({
        success: true,
        data: [sameDuplicate],
      });

      const result = await handler.handler({
        formData: {
          emails: [{ address: 'john@example.com' }],
          phones: [{ number: '123-456-7890' }],
        },
      });

      // Should only include the duplicate once
      expect(result.data.duplicatesForMerge).toHaveLength(1);
    });
  });
});
