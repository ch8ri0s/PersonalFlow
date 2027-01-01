/**
 * Search IPC Handlers Unit Tests
 * Tests for search IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerSearchHandlers } from '../../../src/electron/handlers/migrated/searchHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  CONTACT_SEARCH_QUERY_MAX,
  searchContactsSchema,
  searchFindAllPathsSchema,
  searchFindPathSchema,
} from '../../../src/electron/validation/searchSchemas';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('Search IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    ({ factory, registeredHandlers } = makeMockFactory());

    // Create mock services
    mockServices = {
      kgSearchService: {
        searchByName: vi.fn(),
        findByEmail: vi.fn(),
        findByPhone: vi.fn(),
        semanticSearch: vi.fn(),
        fullTextSearch: vi.fn(),
        searchContacts: vi.fn(),
        findDuplicates: vi.fn(),
        findPath: vi.fn(),
        findAllPaths: vi.fn(),
        getConnectionDegrees: vi.fn(),
        getConnectionsByDegree: vi.fn(),
      },
    } as any;

    // Register handlers
    registerSearchHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      // kg:search:quick was removed — the facade has no quickSearch method.
      expectRegisteredChannels(factory, [
        'kg:search:semantic',
        'kg:search:fullText',
        'kg:search:contacts',
        'kg:search:hybrid',
        'kg:search:findPath',
        'kg:search:findAllPaths',
        'kg:search:getConnectionDegrees',
        'kg:search:getConnectionsByDegree',
      ]);
    });
  });

  describe('kg:search:semantic Handler', () => {
    it('should perform semantic search', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            id: 'entity-1',
            type: 'Contact',
            name: 'Software Engineer',
            similarity: 0.95,
          },
          {
            id: 'entity-2',
            type: 'Contact',
            name: 'Developer',
            similarity: 0.87,
          },
        ],
      };

      mockServices.kgSearchService!.semanticSearch = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:semantic');
      const result = await handler.handler({
        query: 'software developer',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.semanticSearch).toHaveBeenCalledWith(
        {
          query: 'software developer',
          entity_types: undefined,
          limit: undefined,
          similarity_threshold: undefined,
          use_embeddings: true,
        }
      );
    });

    it('should perform semantic search with entity types filter', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            id: 'entity-1',
            type: 'Contact',
            name: 'Software Engineer',
            similarity: 0.95,
          },
        ],
      };

      mockServices.kgSearchService!.semanticSearch = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:semantic');
      const result = await handler.handler({
        query: 'software developer',
        entity_types: ['Contact'],
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.semanticSearch).toHaveBeenCalledWith(
        {
          query: 'software developer',
          entity_types: ['Contact'],
          limit: undefined,
          similarity_threshold: undefined,
          use_embeddings: true,
        }
      );
    });

    it('should perform semantic search with limit and threshold', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            id: 'entity-1',
            type: 'Contact',
            name: 'Software Engineer',
            similarity: 0.95,
          },
        ],
      };

      mockServices.kgSearchService!.semanticSearch = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:semantic');
      const result = await handler.handler({
        query: 'software developer',
        limit: 5,
        threshold: 0.8,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.semanticSearch).toHaveBeenCalledWith(
        {
          query: 'software developer',
          entity_types: undefined,
          limit: 5,
          similarity_threshold: 0.8,
          use_embeddings: true,
        }
      );
    });
  });

  describe('kg:search:fullText Handler', () => {
    it('should perform full-text search', async () => {
      const mockResult = {
        success: true,
        data: [
          { id: 'entity-1', type: 'Contact', name: 'John Doe' },
          { id: 'entity-2', type: 'Company', name: 'John Doe Inc' },
        ],
      };

      mockServices.kgSearchService!.fullTextSearch = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:fullText');
      const result = await handler.handler({
        query: 'John Doe',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.fullTextSearch).toHaveBeenCalledWith(
        'John Doe',
        undefined
      );
    });

    it('should perform full-text search with entity types', async () => {
      const mockResult = {
        success: true,
        data: [{ id: 'entity-1', type: 'Contact', name: 'John Doe' }],
      };

      mockServices.kgSearchService!.fullTextSearch = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:fullText');
      const result = await handler.handler({
        query: 'John Doe',
        entity_types: ['Contact'],
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.fullTextSearch).toHaveBeenCalledWith(
        'John Doe',
        ['Contact']
      );
    });
  });

  describe('kg:search:contacts Handler (Story 90.4)', () => {
    it('delegates to searchContacts with the entity types and limit', async () => {
      const mockResult = {
        success: true,
        data: [{ entity: { id: 'c-1', type: 'Contact', name: 'Alice' } }],
      };
      mockServices.kgSearchService!.searchContacts = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:contacts');
      const result = await handler.handler({
        query: 'Al 079 123 45 67',
        entity_types: ['Contact', 'Company'],
        limit: 50,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.searchContacts).toHaveBeenCalledWith(
        'Al 079 123 45 67',
        { entity_types: ['Contact', 'Company'], limit: 50 }
      );
    });

    it('caps the query at 256 characters and defaults the limit to 50', () => {
      expect(CONTACT_SEARCH_QUERY_MAX).toBe(256);
      const atCap = searchContactsSchema.safeParse({ query: '9'.repeat(256) });
      expect(atCap.success).toBe(true);
      expect(atCap.data?.limit).toBe(50);
      expect(
        searchContactsSchema.safeParse({ query: '9'.repeat(257) }).success
      ).toBe(false);
      expect(searchContactsSchema.safeParse({ query: '' }).success).toBe(false);
      expect(
        searchContactsSchema.safeParse({ query: 'Al', limit: 101 }).success
      ).toBe(false);
    });
  });

  // NOTE: `kg:search:quick` handler was removed — the facade has no
  // `quickSearch` method (call would have thrown at runtime), the channel
  // was never exposed in preload, and no renderer code invoked it.

  describe('intro path schemas (Story 95.4)', () => {
    const TO = '22222222-2222-4222-8222-222222222222';
    const FROM = '11111111-1111-4111-8111-111111111111';

    it.each([
      ['findPath', searchFindPathSchema],
      ['findAllPaths', searchFindAllPathsSchema],
    ] as const)(
      '%s: from_entity_id is optional, max_depth 1-4 (default 4)',
      (_name, schema) => {
        expect(schema.parse({ to_entity_id: TO })).toMatchObject({
          to_entity_id: TO,
          max_depth: 4,
        });
        expect(
          schema.parse({ to_entity_id: TO }).from_entity_id
        ).toBeUndefined();
        expect(
          schema.parse({ to_entity_id: TO, from_entity_id: FROM })
            .from_entity_id
        ).toBe(FROM);
        expect(
          schema.safeParse({ to_entity_id: TO, max_depth: 1 }).success
        ).toBe(true);
        expect(
          schema.safeParse({ to_entity_id: TO, max_depth: 4 }).success
        ).toBe(true);
        expect(
          schema.safeParse({ to_entity_id: TO, max_depth: 0 }).success
        ).toBe(false);
        expect(
          schema.safeParse({ to_entity_id: TO, max_depth: 5 }).success
        ).toBe(false);
        expect(schema.safeParse({}).success).toBe(false);
        expect(schema.safeParse({ to_entity_id: 'not-a-uuid' }).success).toBe(
          false
        );
      }
    );

    it('findAllPaths: max_paths 1-5 (default 5)', () => {
      expect(
        searchFindAllPathsSchema.parse({ to_entity_id: TO }).max_paths
      ).toBe(5);
      const ok = (max_paths: number) =>
        searchFindAllPathsSchema.safeParse({ to_entity_id: TO, max_paths })
          .success;
      expect(ok(1)).toBe(true);
      expect(ok(5)).toBe(true);
      expect(ok(0)).toBe(false);
      expect(ok(6)).toBe(false);
    });
  });

  describe('kg:search:findPath Handler (Story 95.4)', () => {
    it('delegates the query to the search service', async () => {
      const mockResult = {
        success: true,
        data: {
          found: true,
          path: ['contact-1', 'contact-2'],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'contact-1',
              to_entity_id: 'contact-2',
              relation_type: 'knows',
            },
          ],
        },
      };
      mockServices.kgSearchService!.findPath = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:findPath');
      const result = await handler.handler({
        to_entity_id: 'contact-2',
        max_depth: 4,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findPath).toHaveBeenCalledWith({
        from_entity_id: undefined,
        to_entity_id: 'contact-2',
        max_depth: 4,
      });
    });

    it('passes a given origin through', async () => {
      mockServices.kgSearchService!.findPath = vi
        .fn()
        .mockResolvedValue({ success: true, data: { found: false } });

      const handler = registeredHandlers.get('kg:search:findPath');
      await handler.handler({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 2,
      });

      expect(mockServices.kgSearchService!.findPath).toHaveBeenCalledWith({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 2,
      });
    });

    it('should return error when service not available', async () => {
      registerSearchHandlers(factory, {} as Services);

      const handler = registeredHandlers.get('kg:search:findPath');
      const result = await handler.handler({
        to_entity_id: 'contact-2',
        max_depth: 4,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Search service not available');
    });
  });

  describe('kg:search:findAllPaths Handler (Story 95.4)', () => {
    it('delegates the query and returns the ranked result', async () => {
      const mockResult = {
        success: true,
        data: {
          found: true,
          paths: [
            {
              path: ['contact-1', 'company-1', 'contact-2'],
              relations: [],
              introductions: 1,
              weight: 3,
            },
          ],
          totalPathsFound: 1,
          ask_first_id: 'contact-1',
          already_known: false,
          no_origins: false,
        },
      };
      mockServices.kgSearchService!.findAllPaths = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:findAllPaths');
      const result = await handler.handler({
        to_entity_id: 'contact-2',
        max_depth: 4,
        max_paths: 5,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findAllPaths).toHaveBeenCalledWith({
        from_entity_id: undefined,
        to_entity_id: 'contact-2',
        max_depth: 4,
        max_paths: 5,
      });
    });

    it('should return error when service not available', async () => {
      registerSearchHandlers(factory, {} as Services);

      const handler = registeredHandlers.get('kg:search:findAllPaths');
      const result = await handler.handler({
        to_entity_id: 'contact-2',
        max_depth: 4,
        max_paths: 5,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Search service not available');
    });
  });

  describe('kg:search:getConnectionDegrees Handler (Story 3.6)', () => {
    it('should get connection degree counts', async () => {
      const mockResult = {
        success: true,
        data: { degree1: 5, degree2: 12, degree3: 30 },
      };

      mockServices.kgSearchService!.getConnectionDegrees = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:getConnectionDegrees');
      const result = await handler.handler({
        entity_id: 'contact-1',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgSearchService!.getConnectionDegrees
      ).toHaveBeenCalledWith('contact-1');
    });

    it('should return error when service not available', async () => {
      const servicesWithoutSearch = {} as Services;
      registerSearchHandlers(factory, servicesWithoutSearch);

      const handler = registeredHandlers.get('kg:search:getConnectionDegrees');
      const result = await handler.handler({ entity_id: 'contact-1' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Search service not available');
    });
  });

  describe('kg:search:getConnectionsByDegree Handler (Story 3.6)', () => {
    it('should get 2nd degree connections with via info', async () => {
      const mockResult = {
        success: true,
        data: {
          connections: [
            {
              entity: {
                id: 'contact-3',
                entity_type: 'Contact',
                properties: { first_name: 'Jane' },
              },
              degree: 2,
              viaEntities: [
                {
                  id: 'company-1',
                  entity_type: 'Company',
                  properties: { name: 'Acme' },
                },
              ],
              viaRelations: ['works_at'],
            },
          ],
          total: 1,
          hasMore: false,
        },
      };

      mockServices.kgSearchService!.getConnectionsByDegree = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get(
        'kg:search:getConnectionsByDegree'
      );
      const result = await handler.handler({
        entity_id: 'contact-1',
        degree: 2,
        limit: 20,
        offset: 0,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgSearchService!.getConnectionsByDegree
      ).toHaveBeenCalledWith('contact-1', 2, { limit: 20, offset: 0 });
    });

    it('should get 3rd degree connections with full path', async () => {
      const mockResult = {
        success: true,
        data: {
          connections: [
            {
              entity: {
                id: 'contact-4',
                entity_type: 'Contact',
                properties: { first_name: 'Bob' },
              },
              degree: 3,
              viaEntities: [
                {
                  id: 'company-1',
                  entity_type: 'Company',
                  properties: { name: 'Acme' },
                },
                {
                  id: 'contact-2',
                  entity_type: 'Contact',
                  properties: { first_name: 'Jane' },
                },
              ],
              viaRelations: ['works_at', 'knows'],
            },
          ],
          total: 1,
          hasMore: false,
        },
      };

      mockServices.kgSearchService!.getConnectionsByDegree = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get(
        'kg:search:getConnectionsByDegree'
      );
      const result = await handler.handler({
        entity_id: 'contact-1',
        degree: 3,
        limit: 10,
        offset: 0,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgSearchService!.getConnectionsByDegree
      ).toHaveBeenCalledWith('contact-1', 3, { limit: 10, offset: 0 });
    });

    it('should support pagination', async () => {
      const mockResult = {
        success: true,
        data: { connections: [], total: 100, hasMore: true },
      };

      mockServices.kgSearchService!.getConnectionsByDegree = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get(
        'kg:search:getConnectionsByDegree'
      );
      await handler.handler({
        entity_id: 'contact-1',
        degree: 2,
        limit: 20,
        offset: 40,
      });

      expect(
        mockServices.kgSearchService!.getConnectionsByDegree
      ).toHaveBeenCalledWith('contact-1', 2, { limit: 20, offset: 40 });
    });

    it('should return error when service not available', async () => {
      const servicesWithoutSearch = {} as Services;
      registerSearchHandlers(factory, servicesWithoutSearch);

      const handler = registeredHandlers.get(
        'kg:search:getConnectionsByDegree'
      );
      const result = await handler.handler({
        entity_id: 'contact-1',
        degree: 2,
        limit: 20,
        offset: 0,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Search service not available');
    });
  });

  describe('Error Handling', () => {
    it('should handle service errors in semantic search', async () => {
      mockServices.kgSearchService!.semanticSearch = vi
        .fn()
        .mockRejectedValue(new Error('Embedding service unavailable'));

      const handler = registeredHandlers.get('kg:search:semantic');

      await expect(handler.handler({ query: 'test' })).rejects.toThrow(
        'Embedding service unavailable'
      );
    });
  });
});
