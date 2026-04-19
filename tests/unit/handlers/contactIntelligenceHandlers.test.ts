/**
 * Contact Intelligence IPC Handlers Unit Tests
 * Tests for contact-specific AI/ML operation handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerContactIntelligenceHandlers } from '../../../src/electron/handlers/migrated/contactIntelligenceHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Contact Intelligence IPC Handlers', () => {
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
      kgIntelligenceService: {
        extractEntities: vi.fn(),
        enrichEntity: vi.fn(),
      },
      kgEntityService: {
        getEntity: vi.fn(),
      },
    } as any;

    // Register handlers
    registerContactIntelligenceHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 2 contact intelligence handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(2);
    });

    it('should register contact:autoTag handler', () => {
      expect(registeredHandlers.has('contact:autoTag')).toBe(true);
      const handler = registeredHandlers.get('contact:autoTag');
      expect(handler.rateLimit).toEqual({
        maxRequests: 20,
        windowMs: 60000,
      });
    });

    it('should register contact:enhance handler', () => {
      expect(registeredHandlers.has('contact:enhance')).toBe(true);
      const handler = registeredHandlers.get('contact:enhance');
      expect(handler.rateLimit).toEqual({
        maxRequests: 10,
        windowMs: 60000,
      });
    });
  });

  describe('contact:autoTag Handler', () => {
    it('should auto-tag contact successfully', async () => {
      const mockContactResult = {
        success: true,
        data: {
          id: 'contact-123',
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            job_title: 'Software Engineer',
            company: 'Tech Corp',
            bio: 'Experienced developer in cloud computing',
            location: 'San Francisco',
          },
        },
      };

      const mockExtractResult = {
        success: true,
        data: {
          entities: [
            { type: 'Tag', name: 'Developer' },
            { type: 'Skill', name: 'Cloud Computing' },
            { type: 'Tag', name: 'Engineering' },
            { type: 'Industry', name: 'Technology' },
          ],
          confidence: 0.85,
        },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockContactResult);
      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue(mockExtractResult);

      const handler = registeredHandlers.get('contact:autoTag');
      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data.contact_id).toBe('contact-123');
      expect(result.data.suggested_tags).toContain('Developer');
      expect(result.data.suggested_tags).toContain('Cloud Computing');
      expect(result.data.suggested_tags).toContain('Engineering');
      expect(result.data.confidence).toBe(0.85);
    });

    it('should return empty tags for contact without properties', async () => {
      const mockContactResult = {
        success: true,
        data: {
          id: 'contact-123',
          type: 'Contact',
          properties: {},
        },
      };

      const mockExtractResult = {
        success: true,
        data: {
          entities: [],
          confidence: 0.5,
        },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockContactResult);
      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue(mockExtractResult);

      const handler = registeredHandlers.get('contact:autoTag');
      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data.suggested_tags).toEqual([]);
    });

    it('should return error when contact not found', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Contact not found',
      });

      const handler = registeredHandlers.get('contact:autoTag');
      const result = await handler.handler({ contact_id: 'non-existent' });

      expect(result).toEqual({
        success: false,
        error: 'Contact not found',
      });
    });

    it('should return error when extraction fails', async () => {
      const mockContactResult = {
        success: true,
        data: {
          id: 'contact-123',
          type: 'Contact',
          properties: { first_name: 'John' },
        },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockContactResult);
      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Extraction failed',
        });

      const handler = registeredHandlers.get('contact:autoTag');
      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result).toEqual({
        success: false,
        error: 'Failed to extract tags',
      });
    });

    it('should return SERVICE_UNAVAILABLE when services not available', async () => {
      const servicesWithoutIntelligence = {} as Services;
      registerContactIntelligenceHandlers(factory, servicesWithoutIntelligence);

      const handler = registeredHandlers.get('contact:autoTag');

      const result = await handler.handler({ contact_id: 'contact-123' });
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence or Entity service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should limit suggested tags to 10', async () => {
      const mockContactResult = {
        success: true,
        data: {
          id: 'contact-123',
          type: 'Contact',
          properties: { bio: 'Expert in many fields' },
        },
      };

      const mockExtractResult = {
        success: true,
        data: {
          entities: Array(15)
            .fill(null)
            .map((_, i) => ({
              type: 'Tag',
              name: `Tag${i}`,
            })),
          confidence: 0.9,
        },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockContactResult);
      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue(mockExtractResult);

      const handler = registeredHandlers.get('contact:autoTag');
      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result.data.suggested_tags.length).toBeLessThanOrEqual(10);
    });

    it('should filter out non-tag entity types', async () => {
      const mockContactResult = {
        success: true,
        data: {
          id: 'contact-123',
          type: 'Contact',
          properties: { first_name: 'John' },
        },
      };

      const mockExtractResult = {
        success: true,
        data: {
          entities: [
            { type: 'Tag', name: 'Developer' },
            { type: 'Industry', name: 'Technology' },
            { type: 'Skill', name: 'Python' },
            { type: 'Company', name: 'Acme Corp' },
          ],
          confidence: 0.8,
        },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockContactResult);
      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue(mockExtractResult);

      const handler = registeredHandlers.get('contact:autoTag');
      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result.data.suggested_tags).toContain('Developer');
      expect(result.data.suggested_tags).toContain('Python');
      expect(result.data.suggested_tags).not.toContain('Technology');
      expect(result.data.suggested_tags).not.toContain('Acme Corp');
    });
  });

  describe('contact:enhance Handler', () => {
    it('should enhance contact with default enhancement types', async () => {
      const mockEnrichResult = {
        success: true,
        data: {
          entity_id: 'contact-123',
          enhancements: {
            linkedin: { profile_url: 'https://linkedin.com/in/johndoe' },
            company: { name: 'Tech Corp', industry: 'Technology' },
            skills: ['JavaScript', 'React', 'Node.js'],
          },
        },
      };

      mockServices.kgIntelligenceService!.enrichEntity = vi
        .fn()
        .mockResolvedValue(mockEnrichResult);

      const handler = registeredHandlers.get('contact:enhance');
      const result = await handler.handler({
        contact: { id: 'contact-123' },
      });

      expect(result).toEqual(mockEnrichResult);
      expect(
        mockServices.kgIntelligenceService!.enrichEntity
      ).toHaveBeenCalledWith({
        entity_id: 'contact-123',
        entity_type: 'Contact',
        enhancement_types: ['linkedin', 'company', 'skills'],
      });
    });

    it('should enhance contact with custom enhancement types', async () => {
      const mockEnrichResult = {
        success: true,
        data: {
          entity_id: 'contact-123',
          enhancements: {
            linkedin: { profile_url: 'https://linkedin.com/in/johndoe' },
          },
        },
      };

      mockServices.kgIntelligenceService!.enrichEntity = vi
        .fn()
        .mockResolvedValue(mockEnrichResult);

      const handler = registeredHandlers.get('contact:enhance');
      const result = await handler.handler({
        contact: { id: 'contact-123' },
        enhancement_types: ['linkedin'],
      });

      expect(result).toEqual(mockEnrichResult);
      expect(
        mockServices.kgIntelligenceService!.enrichEntity
      ).toHaveBeenCalledWith({
        entity_id: 'contact-123',
        entity_type: 'Contact',
        enhancement_types: ['linkedin'],
      });
    });

    it('should return SERVICE_UNAVAILABLE when intelligence service not available', async () => {
      const servicesWithoutIntelligence = { kgEntityService: {} } as Services;
      registerContactIntelligenceHandlers(factory, servicesWithoutIntelligence);

      const handler = registeredHandlers.get('contact:enhance');

      const result = await handler.handler({ contact: { id: 'contact-123' } });
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should handle enrichment failure', async () => {
      const mockEnrichResult = {
        success: false,
        error: 'Enrichment service unavailable',
      };

      mockServices.kgIntelligenceService!.enrichEntity = vi
        .fn()
        .mockResolvedValue(mockEnrichResult);

      const handler = registeredHandlers.get('contact:enhance');
      const result = await handler.handler({
        contact: { id: 'contact-123' },
      });

      expect(result).toEqual(mockEnrichResult);
    });

    it('should handle missing contact id gracefully', async () => {
      const mockEnrichResult = {
        success: true,
        data: {},
      };

      mockServices.kgIntelligenceService!.enrichEntity = vi
        .fn()
        .mockResolvedValue(mockEnrichResult);

      const handler = registeredHandlers.get('contact:enhance');
      await handler.handler({ contact: {} });

      expect(
        mockServices.kgIntelligenceService!.enrichEntity
      ).toHaveBeenCalledWith({
        entity_id: undefined,
        entity_type: 'Contact',
        enhancement_types: ['linkedin', 'company', 'skills'],
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have stricter rate limits for enhance operation', () => {
      const autoTagHandler = registeredHandlers.get('contact:autoTag');
      const enhanceHandler = registeredHandlers.get('contact:enhance');

      expect(autoTagHandler.rateLimit.maxRequests).toBe(20);
      expect(enhanceHandler.rateLimit.maxRequests).toBe(10);
    });

    it('should use 60 second windows for all handlers', () => {
      const autoTagHandler = registeredHandlers.get('contact:autoTag');
      const enhanceHandler = registeredHandlers.get('contact:enhance');

      expect(autoTagHandler.rateLimit.windowMs).toBe(60000);
      expect(enhanceHandler.rateLimit.windowMs).toBe(60000);
    });
  });
});
