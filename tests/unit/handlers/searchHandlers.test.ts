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
      },
    } as any;

    // Register handlers
    registerSearchHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 8 search handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(8);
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

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue(mockResult);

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

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue(mockResult);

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

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:by-name');
      const result = await handler.handler({
        name: 'John',
        limit: 10,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.searchByName).toHaveBeenCalledWith('John', undefined, 10);
    });

    it('should throw error when service not available', async () => {
      const servicesWithoutSearch = {} as Services;
      registerSearchHandlers(factory, servicesWithoutSearch);

      const handler = registeredHandlers.get('kg:search:by-name');

      await expect(handler.handler({ name: 'John' })).rejects.toThrow(
        'Search service not available'
      );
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

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue(mockResult);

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

      mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue(mockResult);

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

      mockServices.kgSearchService!.findByPhone = vi.fn().mockResolvedValue(mockResult);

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

      mockServices.kgSearchService!.findByPhone = vi.fn().mockResolvedValue(mockResult);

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
          { id: 'entity-1', type: 'Contact', name: 'Software Engineer', similarity: 0.95 },
          { id: 'entity-2', type: 'Contact', name: 'Developer', similarity: 0.87 },
        ],
      };

      mockServices.kgSearchService!.semanticSearch = vi.fn().mockResolvedValue(mockResult);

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
        data: [{ id: 'entity-1', type: 'Contact', name: 'Software Engineer', similarity: 0.95 }],
      };

      mockServices.kgSearchService!.semanticSearch = vi.fn().mockResolvedValue(mockResult);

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
        data: [{ id: 'entity-1', type: 'Contact', name: 'Software Engineer', similarity: 0.95 }],
      };

      mockServices.kgSearchService!.semanticSearch = vi.fn().mockResolvedValue(mockResult);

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

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:fullText');
      const result = await handler.handler({
        query: 'John Doe',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.searchByName).toHaveBeenCalledWith(
        'John Doe',
        undefined,
        undefined
      );
    });

    it('should perform full-text search with entity types', async () => {
      const mockResult = {
        success: true,
        data: [{ id: 'entity-1', type: 'Contact', name: 'John Doe' }],
      };

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:fullText');
      const result = await handler.handler({
        query: 'John Doe',
        entityTypes: ['Contact'],
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.searchByName).toHaveBeenCalledWith(
        'John Doe',
        ['Contact'],
        undefined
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

      mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue(mockResult);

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
              { id: 'entity-1', type: 'Contact', name: 'John Doe', email: 'john@example.com' },
              { id: 'entity-2', type: 'Contact', name: 'J. Doe', email: 'john@example.com' },
            ],
            confidence: 0.98,
          },
        ],
      };

      mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:duplicates');
      const result = await handler.handler({
        entity_type: 'Contact',
        properties: { email: 'john@example.com' },
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.findDuplicates).toHaveBeenCalledWith('Contact', {
        email: 'john@example.com',
      }, undefined);
    });

    it('should find duplicates with custom threshold', async () => {
      const mockResult = {
        success: true,
        data: [],
      };

      mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue(mockResult);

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

      mockServices.kgSearchService!.quickSearch = vi.fn().mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:quick');
      const result = await handler.handler({
        name: 'john',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.quickSearch).toHaveBeenCalledWith('john', undefined);
    });

    it('should perform quick search with limit', async () => {
      const mockResult = {
        success: true,
        data: [{ id: 'entity-1', type: 'Contact', name: 'John Doe' }],
      };

      mockServices.kgSearchService!.quickSearch = vi.fn().mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:search:quick');
      const result = await handler.handler({
        name: 'john',
        limit: 5,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSearchService!.quickSearch).toHaveBeenCalledWith('john', 5);
    });
  });

  describe('Error Handling', () => {
    it('should handle service errors in search by name', async () => {
      mockServices.kgSearchService!.searchByName = vi
        .fn()
        .mockRejectedValue(new Error('Database error'));

      const handler = registeredHandlers.get('kg:search:by-name');

      await expect(handler.handler({ name: 'John' })).rejects.toThrow('Database error');
    });

    it('should handle service errors in search by email', async () => {
      mockServices.kgSearchService!.findByEmail = vi
        .fn()
        .mockRejectedValue(new Error('Query failed'));

      const handler = registeredHandlers.get('kg:search:by-email');

      await expect(handler.handler({ email: 'john@example.com' })).rejects.toThrow('Query failed');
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
