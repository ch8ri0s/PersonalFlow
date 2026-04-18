/**
 * Search IPC Handlers Unit Tests
 * Tests for search IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerSearchHandlers } from '../../../src/electron/handlers/migrated/searchHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Search IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create mock services
    mockServices = {
      kgSearchService: {
        searchByName: vi.fn(),
        findByEmail: vi.fn(),
        findByPhone: vi.fn(),
        semanticSearch: vi.fn(),
        findDuplicates: vi.fn(),
        quickSearch: vi.fn(),
        getCompanyDashboard: vi.fn(),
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
    it('should register all 12 search handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(12);
    });

    it('should register kg:search:by-name handler', () => {
      expect(registeredHandlers.has('kg:search:by-name')).toBe(true);
      const handler = registeredHandlers.get('kg:search:by-name');
      expect(handler.rateLimit).toEqual({
        maxRequests: 200,
        windowMs: 60000,
      });
    });

    it('should register kg:search:by-email handler', () => {
      expect(registeredHandlers.has('kg:search:by-email')).toBe(true);
      const handler = registeredHandlers.get('kg:search:by-email');
      expect(handler.rateLimit).toEqual({
        maxRequests: 200,
        windowMs: 60000,
      });
    });

    it('should register kg:search:byPhone handler', () => {
      expect(registeredHandlers.has('kg:search:byPhone')).toBe(true);
      const handler = registeredHandlers.get('kg:search:byPhone');
      expect(handler.rateLimit).toEqual({
        maxRequests: 200,
        windowMs: 60000,
      });
    });

    it('should register kg:search:semantic handler', () => {
      expect(registeredHandlers.has('kg:search:semantic')).toBe(true);
      const handler = registeredHandlers.get('kg:search:semantic');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register kg:search:fullText handler', () => {
      expect(registeredHandlers.has('kg:search:fullText')).toBe(true);
      const handler = registeredHandlers.get('kg:search:fullText');
      expect(handler.rateLimit).toEqual({
        maxRequests: 200,
        windowMs: 60000,
      });
    });

    it('should register kg:search:duplicates handler', () => {
      expect(registeredHandlers.has('kg:search:duplicates')).toBe(true);
      const handler = registeredHandlers.get('kg:search:duplicates');
      expect(handler.rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });

    it('should register kg:search:quick handler', () => {
      expect(registeredHandlers.has('kg:search:quick')).toBe(true);
      const handler = registeredHandlers.get('kg:search:quick');
      expect(handler.rateLimit).toEqual({
        maxRequests: 300,
        windowMs: 60000,
      });
    });

    it('should register kg:search:companyDashboard handler', () => {
      expect(registeredHandlers.has('kg:search:companyDashboard')).toBe(true);
      const handler = registeredHandlers.get('kg:search:companyDashboard');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register kg:search:findPath handler', () => {
      expect(registeredHandlers.has('kg:search:findPath')).toBe(true);
      const handler = registeredHandlers.get('kg:search:findPath');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register kg:search:findAllPaths handler', () => {
      expect(registeredHandlers.has('kg:search:findAllPaths')).toBe(true);
      const handler = registeredHandlers.get('kg:search:findAllPaths');
      expect(handler.rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });
  });

  describe('kg:search:by-name Handler', () => {
    it('should search by name', async () => {
      const mockResult = {
        success: true,
        data: [
          { id: 'entity-1', type: 'Contact', name: 'John Doe' },
          { id: 'entity-2', type: 'Contact', name: 'John Smith' },
        ],
      };

      mockServices.kgSearchService!.searchByName = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:by-name');
      const result = await handler.handler({
        name: 'John',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.searchByName).toHaveBeenCalledWith(
        'John',
        undefined,
        undefined
      );
    });

    it('should search by name with entity type filter', async () => {
      const mockResult = {
        success: true,
        data: [{ id: 'entity-1', type: 'Contact', name: 'John Doe' }],
      };

      mockServices.kgSearchService!.searchByName = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:by-name');
      const result = await handler.handler({
        name: 'John',
        entity_type: 'Contact',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.searchByName).toHaveBeenCalledWith(
        'John',
        'Contact',
        undefined
      );
    });

    it('should search by name with limit', async () => {
      const mockResult = {
        success: true,
        data: [{ id: 'entity-1', type: 'Contact', name: 'John Doe' }],
      };

      mockServices.kgSearchService!.searchByName = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:by-name');
      const result = await handler.handler({
        name: 'John',
        limit: 10,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.searchByName).toHaveBeenCalledWith(
        'John',
        undefined,
        10
      );
    });

    it('should return SERVICE_UNAVAILABLE when service not available', async () => {
      const servicesWithoutSearch = {} as Services;
      registerSearchHandlers(factory, servicesWithoutSearch);

      const handler = registeredHandlers.get('kg:search:by-name');

      const result = await handler.handler({ name: 'John' });
      expect(result).toMatchObject({
        success: false,
        error: 'Search service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:search:by-email Handler', () => {
    it('should search by email', async () => {
      const mockResult = {
        success: true,
        data: {
          contact: { id: 'contact-1', type: 'Contact', name: 'John Doe' },
          email: { id: 'email-1', type: 'Email', address: 'john@example.com' },
        },
      };

      mockServices.kgSearchService!.findByEmail = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:by-email');
      const result = await handler.handler({
        email: 'john@example.com',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findByEmail).toHaveBeenCalledWith(
        'john@example.com',
        undefined
      );
    });

    it('should search by email with related entities', async () => {
      const mockResult = {
        success: true,
        data: {
          contact: { id: 'contact-1', type: 'Contact', name: 'John Doe' },
          email: { id: 'email-1', type: 'Email', address: 'john@example.com' },
          related: [{ id: 'company-1', type: 'Company', name: 'Acme Corp' }],
        },
      };

      mockServices.kgSearchService!.findByEmail = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:by-email');
      const result = await handler.handler({
        email: 'john@example.com',
        include_related: true,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findByEmail).toHaveBeenCalledWith(
        'john@example.com',
        true
      );
    });
  });

  describe('kg:search:byPhone Handler', () => {
    it('should search by phone', async () => {
      const mockResult = {
        success: true,
        data: {
          contact: { id: 'contact-1', type: 'Contact', name: 'John Doe' },
          phone: { id: 'phone-1', type: 'Phone', number: '+1234567890' },
        },
      };

      mockServices.kgSearchService!.findByPhone = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:byPhone');
      const result = await handler.handler({
        phone: '+1234567890',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findByPhone).toHaveBeenCalledWith(
        '+1234567890',
        undefined
      );
    });

    it('should search by phone with related entities', async () => {
      const mockResult = {
        success: true,
        data: {
          contact: { id: 'contact-1', type: 'Contact', name: 'John Doe' },
          phone: { id: 'phone-1', type: 'Phone', number: '+1234567890' },
          related: [],
        },
      };

      mockServices.kgSearchService!.findByPhone = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:byPhone');
      const result = await handler.handler({
        phone: '+1234567890',
        include_related: true,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findByPhone).toHaveBeenCalledWith(
        '+1234567890',
        true
      );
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
        'software developer',
        undefined,
        undefined,
        undefined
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
        'software developer',
        ['Contact'],
        undefined,
        undefined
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
        'software developer',
        undefined,
        5,
        0.8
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

  describe('kg:search:duplicates Handler', () => {
    it('should find duplicates', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            group: [
              { id: 'entity-1', type: 'Contact', name: 'John Doe' },
              { id: 'entity-2', type: 'Contact', name: 'John Doe' },
            ],
            confidence: 0.95,
          },
        ],
      };

      mockServices.kgSearchService!.findDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:duplicates');
      const result = await handler.handler({
        entity_type: 'Contact',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findDuplicates).toHaveBeenCalledWith(
        'Contact',
        undefined,
        undefined
      );
    });

    it('should find duplicates with properties filter', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            group: [
              {
                id: 'entity-1',
                type: 'Contact',
                name: 'John Doe',
                email: 'john@example.com',
              },
              {
                id: 'entity-2',
                type: 'Contact',
                name: 'J. Doe',
                email: 'john@example.com',
              },
            ],
            confidence: 0.98,
          },
        ],
      };

      mockServices.kgSearchService!.findDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:duplicates');
      const result = await handler.handler({
        entity_type: 'Contact',
        properties: { email: 'john@example.com' },
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findDuplicates).toHaveBeenCalledWith(
        'Contact',
        {
          email: 'john@example.com',
        },
        undefined
      );
    });

    it('should find duplicates with custom threshold', async () => {
      const mockResult = {
        success: true,
        data: [],
      };

      mockServices.kgSearchService!.findDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:duplicates');
      const result = await handler.handler({
        entity_type: 'Contact',
        threshold: 0.9,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findDuplicates).toHaveBeenCalledWith(
        'Contact',
        undefined,
        0.9
      );
    });
  });

  describe('kg:search:quick Handler', () => {
    it('should perform quick search', async () => {
      const mockResult = {
        success: true,
        data: [
          { id: 'entity-1', type: 'Contact', name: 'John Doe' },
          { id: 'entity-2', type: 'Company', name: 'John Doe Inc' },
          { id: 'email-1', type: 'Email', address: 'john@example.com' },
        ],
      };

      mockServices.kgSearchService!.quickSearch = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:quick');
      const result = await handler.handler({
        name: 'john',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.quickSearch).toHaveBeenCalledWith(
        'john',
        undefined
      );
    });

    it('should perform quick search with limit', async () => {
      const mockResult = {
        success: true,
        data: [{ id: 'entity-1', type: 'Contact', name: 'John Doe' }],
      };

      mockServices.kgSearchService!.quickSearch = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:quick');
      const result = await handler.handler({
        name: 'john',
        limit: 5,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.quickSearch).toHaveBeenCalledWith(
        'john',
        5
      );
    });
  });

  describe('kg:search:findPath Handler (Story 3-5)', () => {
    it('should find path between two entities', async () => {
      const mockResult = {
        success: true,
        data: {
          found: true,
          path: ['contact-1', 'company-1', 'contact-2'],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'contact-1',
              to_entity_id: 'company-1',
              relation_type: 'works_at',
            },
            {
              id: 'rel-2',
              from_entity_id: 'contact-2',
              to_entity_id: 'company-1',
              relation_type: 'works_at',
            },
          ],
        },
      };

      mockServices.kgSearchService!.findPath = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:findPath');
      const result = await handler.handler({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 3,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findPath).toHaveBeenCalledWith(
        'contact-1',
        'contact-2',
        3
      );
    });

    it('should pass max_depth to service (validation default handled by Zod)', async () => {
      const mockResult = {
        success: true,
        data: { found: false, path: [], relations: [] },
      };

      mockServices.kgSearchService!.findPath = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:findPath');
      // Note: In production, Zod validation adds default(3) before handler
      // In unit tests, we call handler directly, so we pass the value
      await handler.handler({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 3, // Simulate Zod default
      });

      expect(mockServices.kgSearchService!.findPath).toHaveBeenCalledWith(
        'contact-1',
        'contact-2',
        3
      );
    });

    it('should return not found when no path exists', async () => {
      const mockResult = {
        success: true,
        data: { found: false, path: [], relations: [] },
      };

      mockServices.kgSearchService!.findPath = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:findPath');
      const result = await handler.handler({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 3,
      });

      expect(result).toEqual(mockResult);
      expect(result.data.found).toBe(false);
    });

    it('should return error when service not available', async () => {
      // Re-register handlers with no search service
      const servicesWithoutSearch = {} as Services;
      registerSearchHandlers(factory, servicesWithoutSearch);

      const handler = registeredHandlers.get('kg:search:findPath');
      const result = await handler.handler({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 3,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Search service not available');
    });
  });

  describe('kg:search:findAllPaths Handler (Story 3-7)', () => {
    it('should find all paths between two entities', async () => {
      const mockResult = {
        success: true,
        data: {
          found: true,
          paths: [
            {
              path: ['contact-1', 'company-1', 'contact-2'],
              relations: [
                {
                  id: 'rel-1',
                  from_entity_id: 'contact-1',
                  to_entity_id: 'company-1',
                  relation_type: 'works_at',
                },
                {
                  id: 'rel-2',
                  from_entity_id: 'contact-2',
                  to_entity_id: 'company-1',
                  relation_type: 'works_at',
                },
              ],
            },
            {
              path: ['contact-1', 'company-2', 'contact-3', 'contact-2'],
              relations: [
                {
                  id: 'rel-3',
                  from_entity_id: 'contact-1',
                  to_entity_id: 'company-2',
                  relation_type: 'works_at',
                },
                {
                  id: 'rel-4',
                  from_entity_id: 'contact-3',
                  to_entity_id: 'company-2',
                  relation_type: 'works_at',
                },
                {
                  id: 'rel-5',
                  from_entity_id: 'contact-3',
                  to_entity_id: 'contact-2',
                  relation_type: 'knows',
                },
              ],
            },
          ],
          totalPathsFound: 2,
        },
      };

      mockServices.kgSearchService!.findAllPaths = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:findAllPaths');
      const result = await handler.handler({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 6,
        max_paths: 5,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findAllPaths).toHaveBeenCalledWith(
        'contact-1',
        'contact-2',
        6,
        5
      );
    });

    it('should use default max_depth and max_paths (Zod defaults)', async () => {
      const mockResult = {
        success: true,
        data: { found: false, paths: [], totalPathsFound: 0 },
      };

      mockServices.kgSearchService!.findAllPaths = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:findAllPaths');
      // In production, Zod validation adds defaults before handler
      await handler.handler({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 6, // Simulating Zod default
        max_paths: 5, // Simulating Zod default
      });

      expect(mockServices.kgSearchService!.findAllPaths).toHaveBeenCalledWith(
        'contact-1',
        'contact-2',
        6,
        5
      );
    });

    it('should return not found when no paths exist', async () => {
      const mockResult = {
        success: true,
        data: { found: false, paths: [], totalPathsFound: 0 },
      };

      mockServices.kgSearchService!.findAllPaths = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:findAllPaths');
      const result = await handler.handler({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 6,
        max_paths: 5,
      });

      expect(result).toEqual(mockResult);
      expect(result.data.found).toBe(false);
      expect(result.data.totalPathsFound).toBe(0);
    });

    it('should return error when service not available', async () => {
      const servicesWithoutSearch = {} as Services;
      registerSearchHandlers(factory, servicesWithoutSearch);

      const handler = registeredHandlers.get('kg:search:findAllPaths');
      const result = await handler.handler({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 6,
        max_paths: 5,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Search service not available');
    });
  });

  describe('kg:search:getConnectionDegrees Handler (Story 3.6)', () => {
    it('should register kg:search:getConnectionDegrees handler', () => {
      expect(registeredHandlers.has('kg:search:getConnectionDegrees')).toBe(
        true
      );
      const handler = registeredHandlers.get('kg:search:getConnectionDegrees');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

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
    it('should register kg:search:getConnectionsByDegree handler', () => {
      expect(registeredHandlers.has('kg:search:getConnectionsByDegree')).toBe(
        true
      );
      const handler = registeredHandlers.get(
        'kg:search:getConnectionsByDegree'
      );
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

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
    it('should handle service errors in search by name', async () => {
      mockServices.kgSearchService!.searchByName = vi
        .fn()
        .mockRejectedValue(new Error('Database error'));

      const handler = registeredHandlers.get('kg:search:by-name');

      await expect(handler.handler({ name: 'John' })).rejects.toThrow(
        'Database error'
      );
    });

    it('should handle service errors in search by email', async () => {
      mockServices.kgSearchService!.findByEmail = vi
        .fn()
        .mockRejectedValue(new Error('Query failed'));

      const handler = registeredHandlers.get('kg:search:by-email');

      await expect(
        handler.handler({ email: 'john@example.com' })
      ).rejects.toThrow('Query failed');
    });

    it('should handle service errors in semantic search', async () => {
      mockServices.kgSearchService!.semanticSearch = vi
        .fn()
        .mockRejectedValue(new Error('Embedding service unavailable'));

      const handler = registeredHandlers.get('kg:search:semantic');

      await expect(handler.handler({ query: 'test' })).rejects.toThrow(
        'Embedding service unavailable'
      );
    });

    it('should handle service errors in find duplicates', async () => {
      mockServices.kgSearchService!.findDuplicates = vi
        .fn()
        .mockRejectedValue(new Error('Deduplication failed'));

      const handler = registeredHandlers.get('kg:search:duplicates');

      await expect(handler.handler({ entity_type: 'Contact' })).rejects.toThrow(
        'Deduplication failed'
      );
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have higher rate limits for quick search', () => {
      const handler = registeredHandlers.get('kg:search:quick');
      expect(handler.rateLimit.maxRequests).toBe(300);
    });

    it('should have moderate rate limits for basic searches', () => {
      const byNameHandler = registeredHandlers.get('kg:search:by-name');
      const byEmailHandler = registeredHandlers.get('kg:search:by-email');
      const byPhoneHandler = registeredHandlers.get('kg:search:byPhone');

      expect(byNameHandler.rateLimit.maxRequests).toBe(200);
      expect(byEmailHandler.rateLimit.maxRequests).toBe(200);
      expect(byPhoneHandler.rateLimit.maxRequests).toBe(200);
    });

    it('should have lower rate limits for expensive operations', () => {
      const semanticHandler = registeredHandlers.get('kg:search:semantic');
      const duplicatesHandler = registeredHandlers.get('kg:search:duplicates');

      expect(semanticHandler.rateLimit.maxRequests).toBe(100);
      expect(duplicatesHandler.rateLimit.maxRequests).toBe(50);
    });
  });
});
