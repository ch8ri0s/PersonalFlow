/**
 * Company IPC Handlers Unit Tests
 * Tests for company search, tagging, and enrichment operations
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { registerCompanyHandlers } from '../../../src/electron/handlers/migrated/companyHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Company IPC Handlers', () => {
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
      },
      kgEntityService: {
        getEntity: vi.fn(),
        getEntitiesByIds: vi.fn(),
        createEntity: vi.fn(),
        updateEntity: vi.fn(),
      },
      kgRelationshipService: {
        queryRelations: vi.fn(),
        createRelation: vi.fn(),
      },
      kgIntelligenceService: {
        extractEntities: vi.fn(),
      },
    } as any;

    // Register handlers
    registerCompanyHandlers(factory, mockServices);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Handler Registration', () => {
    it('should register company:search handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'company:search',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register company:autoTagContacts handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'company:autoTagContacts',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 10,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register company:bulkEnrichment handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'company:bulkEnrichment',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 5,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register company:getContacts handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'company:getContacts',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register all 5 company handlers', () => {
      // 3 original + 1 (company:getContacts) + 1 (company:deleteOrphans)
      expect(factory.register).toHaveBeenCalledTimes(5);
    });
  });

  describe('company:search Handler', () => {
    it('should search companies successfully', async () => {
      const mockCompanies = [
        {
          id: 'company-1',
          name: 'Acme Corp',
          properties: {
            name: 'Acme Corp',
            domain: 'acme.com',
            industry: 'Technology',
            employee_count: '51-200',
            location: 'San Francisco',
            description: 'Technology company',
          },
        },
        {
          id: 'company-2',
          name: 'TechCo',
          properties: {
            name: 'TechCo',
            domain: 'techco.com',
            website: 'https://techco.com',
            size: '11-50',
            headquarters: 'New York',
          },
        },
      ];

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompanies,
      });

      const handlerConfig = registeredHandlers.get('company:search');
      const result = await handlerConfig.handler({
        query: 'Tech',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data.companies).toHaveLength(2);
      expect(result.data.hasMore).toBe(false);
      expect(result.data.totalCount).toBe(2);

      // Verify transformation to frontend format
      expect(result.data.companies[0]).toEqual({
        id: 'company-1',
        name: 'Acme Corp',
        domain: 'acme.com',
        employeeCount: '51-200',
        industry: 'Technology',
        location: 'San Francisco',
        description: 'Technology company',
      });

      expect(mockServices.kgSearchService!.searchByName).toHaveBeenCalledWith(
        'Tech',
        'Company'
      );
    });

    it('should return empty results for short query', async () => {
      const handlerConfig = registeredHandlers.get('company:search');
      const result = await handlerConfig.handler({
        query: 'A', // Single character
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data.companies).toHaveLength(0);
      expect(result.data.hasMore).toBe(false);
      expect(result.data.totalCount).toBe(0);

      // Should not call search service for short queries
      expect(mockServices.kgSearchService!.searchByName).not.toHaveBeenCalled();
    });

    it('should return empty results for empty query', async () => {
      const handlerConfig = registeredHandlers.get('company:search');
      const result = await handlerConfig.handler({
        query: '  ',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data.companies).toHaveLength(0);
      expect(mockServices.kgSearchService!.searchByName).not.toHaveBeenCalled();
    });

    it('should trim query before searching', async () => {
      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      const handlerConfig = registeredHandlers.get('company:search');
      await handlerConfig.handler({
        query: '  TechCorp  ',
        limit: 10,
      });

      expect(mockServices.kgSearchService!.searchByName).toHaveBeenCalledWith(
        'TechCorp',
        'Company'
      );
    });

    it('should indicate hasMore when results exceed limit', async () => {
      const mockCompanies = Array(11)
        .fill(null)
        .map((_, i) => ({
          id: `company-${i}`,
          name: `Company ${i}`,
          properties: { name: `Company ${i}` },
        }));

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompanies,
      });

      const handlerConfig = registeredHandlers.get('company:search');
      const result = await handlerConfig.handler({
        query: 'Company',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data.companies).toHaveLength(10); // Limited to 10
      expect(result.data.hasMore).toBe(true);
      expect(result.data.totalCount).toBe(11);
    });

    it('should handle search service error', async () => {
      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const handlerConfig = registeredHandlers.get('company:search');
      const result = await handlerConfig.handler({
        query: 'Tech',
        limit: 10,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');
    });

    it('should handle missing search service', async () => {
      mockServices.kgSearchService = undefined;

      const handlerConfig = registeredHandlers.get('company:search');

      const result = await handlerConfig.handler({ query: 'Tech', limit: 10 });
      expect(result).toMatchObject({
        success: false,
        error: 'Search service is not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should use default limit if not provided', async () => {
      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      const handlerConfig = registeredHandlers.get('company:search');
      await handlerConfig.handler({
        query: 'Tech',
      });

      expect(mockServices.kgSearchService!.searchByName).toHaveBeenCalledWith(
        'Tech',
        'Company'
      );
    });

    it('should handle company with minimal properties', async () => {
      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            id: 'company-1',
            name: 'MinimalCorp',
            properties: {},
          },
        ],
      });

      const handlerConfig = registeredHandlers.get('company:search');
      const result = await handlerConfig.handler({
        query: 'Minimal',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data.companies[0]).toEqual({
        id: 'company-1',
        name: 'MinimalCorp',
        domain: undefined,
        employeeCount: undefined,
        industry: undefined,
        location: undefined,
        description: undefined,
      });
    });
  });

  describe('company:autoTagContacts Handler', () => {
    it('should auto-tag contacts by company successfully', async () => {
      const companyId = 'company-123';
      const tagName = 'Tech Team';
      const tagColor = '#FF5733';

      // Mock company exists
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: companyId,
          type: 'Company',
          name: 'TechCorp',
          properties: {},
        },
      });

      // Mock tag search - tag doesn't exist
      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      // Mock tag creation
      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'tag-123',
          type: 'Tag',
          name: tagName,
          properties: { name: tagName, color: tagColor },
        },
      });

      // Mock contacts at company
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: [
            { from_entity_id: 'contact-1', to_entity_id: companyId },
            { from_entity_id: 'contact-2', to_entity_id: companyId },
            { from_entity_id: 'contact-3', to_entity_id: companyId },
          ],
        })
        .mockResolvedValue({
          success: true,
          data: [], // No existing tags
        });

      // Mock tag relation creation
      mockServices.kgRelationshipService!.createRelation = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'relation-123' },
        });

      const handlerConfig = registeredHandlers.get('company:autoTagContacts');
      const result = await handlerConfig.handler({
        company_id: companyId,
        tag_name: tagName,
        tag_color: tagColor,
      });

      expect(result.success).toBe(true);
      expect(result.data.taggedCount).toBe(3);
      expect(result.data.totalContacts).toBe(3);
      expect(result.data.tag.name).toBe(tagName);
      expect(result.data.companyId).toBe(companyId);

      // Verify tag creation
      expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith({
        type: 'Tag',
        data: {
          name: tagName,
          color: tagColor,
        },
      });

      // Verify tag relations created for all contacts
      expect(
        mockServices.kgRelationshipService!.createRelation
      ).toHaveBeenCalledTimes(3);
    });

    it('should reuse existing tag if found', async () => {
      const companyId = 'company-123';
      const tagName = 'Existing Tag';

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: companyId, type: 'Company', name: 'TechCorp' },
      });

      // Mock tag search - tag exists
      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            id: 'tag-456',
            type: 'Tag',
            name: tagName,
            properties: { name: tagName, color: '#000000' },
          },
        ],
      });

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: [{ from_entity_id: 'contact-1', to_entity_id: companyId }],
        })
        .mockResolvedValue({
          success: true,
          data: [],
        });

      mockServices.kgRelationshipService!.createRelation = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'relation-123' },
        });

      const handlerConfig = registeredHandlers.get('company:autoTagContacts');
      const result = await handlerConfig.handler({
        company_id: companyId,
        tag_name: tagName,
      });

      expect(result.success).toBe(true);
      expect(result.data.tag.id).toBe('tag-456');

      // Should NOT create new tag
      expect(mockServices.kgEntityService!.createEntity).not.toHaveBeenCalled();
    });

    it('should skip contacts that already have the tag', async () => {
      const companyId = 'company-123';
      const tagName = 'Tech Team';

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: companyId, type: 'Company', name: 'TechCorp' },
      });

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'tag-123', type: 'Tag', name: tagName, properties: {} }],
      });

      // Mock 2 contacts at company
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: [
            { from_entity_id: 'contact-1', to_entity_id: companyId },
            { from_entity_id: 'contact-2', to_entity_id: companyId },
          ],
        })
        .mockResolvedValueOnce({
          success: true,
          data: [{ from_entity_id: 'contact-1', to_entity_id: 'tag-123' }], // contact-1 already tagged
        })
        .mockResolvedValueOnce({
          success: true,
          data: [], // contact-2 not tagged
        });

      mockServices.kgRelationshipService!.createRelation = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'relation-123' },
        });

      const handlerConfig = registeredHandlers.get('company:autoTagContacts');
      const result = await handlerConfig.handler({
        company_id: companyId,
        tag_name: tagName,
      });

      expect(result.success).toBe(true);
      expect(result.data.taggedCount).toBe(1); // Only contact-2 tagged
      expect(result.data.totalContacts).toBe(2);

      // Should only create one tag relation (for contact-2)
      expect(
        mockServices.kgRelationshipService!.createRelation
      ).toHaveBeenCalledTimes(1);
    });

    it('should handle company with no contacts', async () => {
      const companyId = 'company-123';
      const tagName = 'Empty Company';

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: companyId, type: 'Company', name: 'EmptyCorp' },
      });

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'tag-123', type: 'Tag', name: tagName, properties: {} }],
      });

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handlerConfig = registeredHandlers.get('company:autoTagContacts');
      const result = await handlerConfig.handler({
        company_id: companyId,
        tag_name: tagName,
      });

      expect(result.success).toBe(true);
      expect(result.data.taggedCount).toBe(0);
      expect(result.data.totalContacts).toBe(0);
    });

    it('should return error if company not found', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Company not found',
      });

      const handlerConfig = registeredHandlers.get('company:autoTagContacts');
      const result = await handlerConfig.handler({
        company_id: 'non-existent',
        tag_name: 'Test Tag',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Company not found');
    });

    it('should return error if tag creation fails', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-123', type: 'Company', name: 'TechCorp' },
      });

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const handlerConfig = registeredHandlers.get('company:autoTagContacts');
      const result = await handlerConfig.handler({
        company_id: 'company-123',
        tag_name: 'Test Tag',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to create tag');
    });

    it('should use default blue color if not provided', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-123', type: 'Company', name: 'TechCorp' },
      });

      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'tag-123', type: 'Tag', name: 'Test', properties: {} },
      });

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handlerConfig = registeredHandlers.get('company:autoTagContacts');
      await handlerConfig.handler({
        company_id: 'company-123',
        tag_name: 'Test Tag',
      });

      expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith({
        type: 'Tag',
        data: {
          name: 'Test Tag',
          color: '#3B82F6', // Default blue
        },
      });
    });

    it('should handle missing required services', async () => {
      mockServices.kgRelationshipService = undefined;

      const handlerConfig = registeredHandlers.get('company:autoTagContacts');

      const result = await handlerConfig.handler({
        company_id: 'company-123',
        tag_name: 'Test',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Required services not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('company:bulkEnrichment Handler', () => {
    beforeEach(async () => {
      // Mock BrowserWindow for progress updates
      const { BrowserWindow } = await import('electron');

      // Add getAllWindows static method if it doesn't exist
      if (!BrowserWindow.getAllWindows) {
        (BrowserWindow as any).getAllWindows = vi.fn();
      }

      vi.mocked(BrowserWindow.getAllWindows).mockReturnValue([
        {
          webContents: {
            send: vi.fn(),
          },
        } as any,
      ]);
    });

    it('should enrich companies successfully', async () => {
      const companyIds = ['company-1', 'company-2'];

      // Mock company data
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'company-1',
            name: 'TechCorp',
            properties: { domain: 'techcorp.com' },
          },
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'company-2',
            name: 'StartupCo',
            properties: { website: 'https://startupc.com' },
          },
        });

      // Mock enrichment extraction
      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { industry: 'Technology', employee_count: '51-200' },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { industry: 'SaaS', employee_count: '11-50' },
        });

      // Mock update
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-1' },
      });

      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');
      const result = await handlerConfig.handler({ company_ids: companyIds });

      expect(result.success).toBe(true);
      expect(result.data.total).toBe(2);
      expect(result.data.enriched).toBe(2);
      expect(result.data.failed).toBe(0);
      expect(result.data.companies).toHaveLength(2);

      // Verify enrichment was called
      expect(
        mockServices.kgIntelligenceService!.extractEntities
      ).toHaveBeenCalledTimes(2);

      // Verify update was called with enriched data
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledTimes(
        2
      );
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'company-1',
        {
          properties: expect.objectContaining({
            domain: 'techcorp.com',
            industry: 'Technology',
            employee_count: '51-200',
            enriched_at: expect.any(String),
          }),
        }
      );
    });

    it('should accept selectedCompanyIds parameter', async () => {
      const selectedCompanyIds = ['company-1'];

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-1', name: 'TechCorp', properties: {} },
      });

      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-1' },
      });

      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');
      const result = await handlerConfig.handler({
        selected_company_ids: selectedCompanyIds,
      });

      expect(result.success).toBe(true);
      expect(result.data.total).toBe(1);
    });

    it('should return error if no companies selected', async () => {
      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');
      const result = await handlerConfig.handler({ company_ids: [] });

      expect(result.success).toBe(false);
      expect(result.error).toBe('No companies selected');
    });

    it('should return error if batch size exceeds maximum', async () => {
      const companyIds = Array(51)
        .fill(null)
        .map((_, i) => `company-${i}`);

      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');
      const result = await handlerConfig.handler({ company_ids: companyIds });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Batch size exceeds maximum of 50');
    });

    it('should handle enrichment failures gracefully', async () => {
      const companyIds = ['company-1', 'company-2'];

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'company-1', name: 'TechCorp', properties: {} },
        })
        .mockResolvedValueOnce({
          success: false,
          error: 'Company not found',
        });

      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-1' },
      });

      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');
      const result = await handlerConfig.handler({ company_ids: companyIds });

      expect(result.success).toBe(true);
      expect(result.data.enriched).toBe(1);
      expect(result.data.failed).toBe(1);
      expect(result.data.errors).toHaveLength(1);
      expect(result.data.errors[0]).toContain('Company company-2 not found');
    });

    it('should handle update failures', async () => {
      const companyIds = ['company-1'];

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'company-1',
          name: 'TechCorp',
          properties: { domain: 'tech.com' },
        },
      });

      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Update failed',
      });

      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');
      const result = await handlerConfig.handler({ company_ids: companyIds });

      expect(result.success).toBe(true);
      expect(result.data.enriched).toBe(0);
      expect(result.data.failed).toBe(1);
      expect(result.data.errors[0]).toContain('Failed to update');
    });

    it('should send progress updates to renderer', async () => {
      const { BrowserWindow } = await import('electron');

      // Add getAllWindows static method if it doesn't exist
      if (!BrowserWindow.getAllWindows) {
        (BrowserWindow as any).getAllWindows = vi.fn();
      }

      const companyIds = ['company-1', 'company-2'];
      const mockWindow = {
        webContents: {
          send: vi.fn(),
        },
      };

      vi.mocked(BrowserWindow.getAllWindows).mockReturnValue([
        mockWindow as any,
      ]);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'company-1',
          name: 'TechCorp',
          properties: { domain: 'tech.com' },
        },
      });

      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-1' },
      });

      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');
      await handlerConfig.handler({ company_ids: companyIds });

      // Should send progress for each company + final completion
      expect(mockWindow.webContents.send).toHaveBeenCalled();

      // Check for progress updates
      const progressCalls = (
        mockWindow.webContents.send as any
      ).mock.calls.filter(
        (call: any) => call[0] === 'company:bulkEnrichmentProgress'
      );

      expect(progressCalls.length).toBeGreaterThan(0);

      // Check final completion update
      const lastCall = progressCalls[progressCalls.length - 1];
      expect(lastCall[1]).toMatchObject({
        total: 2,
        processed: 2,
        enriched: 2,
        failed: 0,
        status: 'completed',
      });
    });

    it('should handle companies without domain/website', async () => {
      const companyIds = ['company-1'];

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-1', name: 'TechCorp', properties: {} },
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-1' },
      });

      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');
      const result = await handlerConfig.handler({ company_ids: companyIds });

      expect(result.success).toBe(true);

      // Should not call intelligence service if no domain/website
      expect(
        mockServices.kgIntelligenceService!.extractEntities
      ).not.toHaveBeenCalled();

      // Should still update with enriched_at timestamp
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'company-1',
        {
          properties: expect.objectContaining({
            enriched_at: expect.any(String),
          }),
        }
      );
    });

    it('should handle enrichment extraction failures gracefully', async () => {
      const companyIds = ['company-1'];

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'company-1',
          name: 'TechCorp',
          properties: { domain: 'tech.com' },
        },
      });

      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockRejectedValue(new Error('API timeout'));

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-1' },
      });

      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');
      const result = await handlerConfig.handler({ company_ids: companyIds });

      // Should continue despite extraction failure
      expect(result.success).toBe(true);
      expect(result.data.enriched).toBe(1);

      // Should still update with enriched_at
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalled();
    });

    it('should handle missing required services', async () => {
      mockServices.kgEntityService = undefined;

      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');

      const result = await handlerConfig.handler({
        company_ids: ['company-1'],
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Required services not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should handle exception during enrichment', async () => {
      const companyIds = ['company-1'];

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockRejectedValue(new Error('Database connection lost'));

      const handlerConfig = registeredHandlers.get('company:bulkEnrichment');
      const result = await handlerConfig.handler({ company_ids: companyIds });

      expect(result.success).toBe(true);
      expect(result.data.failed).toBe(1);
      expect(result.data.errors[0]).toContain('Database connection lost');
    });
  });

  describe('company:getContacts Handler', () => {
    it('should return contacts with employment data for a company', async () => {
      const companyId = 'company-123';

      // Mock company exists
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: companyId, type: 'Company', name: 'TechCorp' },
      });

      // Mock works_at relations
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [
            {
              from_entity_id: 'contact-1',
              to_entity_id: companyId,
              properties: {
                is_current: true,
                title: 'Engineer',
                start_date: '2024-01-01',
              },
            },
            {
              from_entity_id: 'contact-2',
              to_entity_id: companyId,
              properties: {
                is_current: false,
                title: 'Manager',
                end_date: '2023-12-01',
              },
            },
          ],
        });

      // Mock contact entities
      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [
            {
              id: 'contact-1',
              type: 'Contact',
              properties: {
                first_name: 'John',
                last_name: 'Doe',
                emails: [{ address: 'john@example.com', is_primary: true }],
              },
            },
            {
              id: 'contact-2',
              type: 'Contact',
              properties: { first_name: 'Jane', last_name: 'Smith' },
            },
          ],
        });

      const handlerConfig = registeredHandlers.get('company:getContacts');
      const result = await handlerConfig.handler({
        company_id: companyId,
        include_former: true,
      });

      expect(result.success).toBe(true);
      expect(result.data.contacts).toHaveLength(2);
      expect(result.data.totalCurrent).toBe(1);
      expect(result.data.totalFormer).toBe(1);

      // Verify transformation
      const currentContact = result.data.contacts.find(
        (c: any) => c.employment.isCurrent === true
      );
      expect(currentContact).toMatchObject({
        id: 'contact-1',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
        employment: {
          isCurrent: true,
          title: 'Engineer',
          startDate: '2024-01-01',
        },
      });
    });

    it('should filter to current employees only when includeFormer is false', async () => {
      const companyId = 'company-123';

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: companyId, type: 'Company', name: 'TechCorp' },
      });

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [
            {
              from_entity_id: 'contact-1',
              to_entity_id: companyId,
              properties: { is_current: true, title: 'Engineer' },
            },
            {
              from_entity_id: 'contact-2',
              to_entity_id: companyId,
              properties: { is_current: false, title: 'Manager' },
            },
          ],
        });

      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [
            {
              id: 'contact-1',
              type: 'Contact',
              properties: { first_name: 'John', last_name: 'Doe' },
            },
          ],
        });

      const handlerConfig = registeredHandlers.get('company:getContacts');
      const result = await handlerConfig.handler({
        company_id: companyId,
        include_former: false,
      });

      expect(result.success).toBe(true);
      expect(result.data.contacts).toHaveLength(1);
      expect(result.data.totalCurrent).toBe(1);
      expect(result.data.totalFormer).toBe(0);
    });

    it('should return empty result for company with no contacts', async () => {
      const companyId = 'company-123';

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: companyId, type: 'Company', name: 'EmptyCorp' },
      });

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handlerConfig = registeredHandlers.get('company:getContacts');
      const result = await handlerConfig.handler({ company_id: companyId });

      expect(result.success).toBe(true);
      expect(result.data.contacts).toHaveLength(0);
      expect(result.data.totalCurrent).toBe(0);
      expect(result.data.totalFormer).toBe(0);
    });

    it('should return error if company not found', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Company not found',
      });

      const handlerConfig = registeredHandlers.get('company:getContacts');
      const result = await handlerConfig.handler({
        company_id: 'non-existent',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Company not found');
    });

    it('should sort contacts with current first', async () => {
      const companyId = 'company-123';

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: companyId, type: 'Company', name: 'TechCorp' },
      });

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [
            {
              from_entity_id: 'contact-1',
              to_entity_id: companyId,
              properties: { is_current: false },
            },
            {
              from_entity_id: 'contact-2',
              to_entity_id: companyId,
              properties: { is_current: true },
            },
            {
              from_entity_id: 'contact-3',
              to_entity_id: companyId,
              properties: { is_current: false },
            },
          ],
        });

      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [
            {
              id: 'contact-1',
              type: 'Contact',
              properties: { first_name: 'Alice', last_name: 'Z' },
            },
            {
              id: 'contact-2',
              type: 'Contact',
              properties: { first_name: 'Bob', last_name: 'A' },
            },
            {
              id: 'contact-3',
              type: 'Contact',
              properties: { first_name: 'Charlie', last_name: 'M' },
            },
          ],
        });

      const handlerConfig = registeredHandlers.get('company:getContacts');
      const result = await handlerConfig.handler({ company_id: companyId });

      expect(result.success).toBe(true);
      // Current employee should be first
      expect(result.data.contacts[0].employment.isCurrent).toBe(true);
      // Former employees should be after
      expect(result.data.contacts[1].employment.isCurrent).toBe(false);
      expect(result.data.contacts[2].employment.isCurrent).toBe(false);
    });

    it('should handle missing required services', async () => {
      mockServices.kgEntityService = undefined;

      const handlerConfig = registeredHandlers.get('company:getContacts');

      const result = await handlerConfig.handler({ company_id: 'company-123' });
      expect(result).toMatchObject({
        success: false,
        error: 'Required services not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have strictest limits for bulk enrichment', () => {
      const bulkConfig = registeredHandlers.get('company:bulkEnrichment');
      const searchConfig = registeredHandlers.get('company:search');
      const tagConfig = registeredHandlers.get('company:autoTagContacts');

      expect(bulkConfig.rateLimit.maxRequests).toBe(5);
      expect(bulkConfig.rateLimit.maxRequests).toBeLessThan(
        tagConfig.rateLimit.maxRequests
      );
      expect(bulkConfig.rateLimit.maxRequests).toBeLessThan(
        searchConfig.rateLimit.maxRequests
      );
    });

    it('should have moderate limits for auto-tagging', () => {
      const tagConfig = registeredHandlers.get('company:autoTagContacts');

      expect(tagConfig.rateLimit.maxRequests).toBe(10);
      expect(tagConfig.rateLimit.windowMs).toBe(60000);
    });

    it('should have highest limits for search operations', () => {
      const searchConfig = registeredHandlers.get('company:search');

      expect(searchConfig.rateLimit.maxRequests).toBe(100);
      expect(searchConfig.rateLimit.windowMs).toBe(60000);
    });

    it('should use consistent time windows', () => {
      const configs = Array.from(registeredHandlers.values());
      const windows = configs.map((c) => c.rateLimit.windowMs);

      // All should use 60 second windows
      expect(windows.every((w) => w === 60000)).toBe(true);
    });
  });

  describe('Validation Integration', () => {
    it('should have Zod schema for company:search', () => {
      const config = registeredHandlers.get('company:search');
      expect(config.schema).toBeDefined();
      expect(config.schema).toHaveProperty('parse');
    });

    it('should have Zod schema for company:autoTagContacts', () => {
      const config = registeredHandlers.get('company:autoTagContacts');
      expect(config.schema).toBeDefined();
      expect(config.schema).toHaveProperty('parse');
    });

    it('should have Zod schema for company:bulkEnrichment', () => {
      const config = registeredHandlers.get('company:bulkEnrichment');
      expect(config.schema).toBeDefined();
      expect(config.schema).toHaveProperty('parse');
    });
  });

  describe('Error Handling', () => {
    it('should handle service throwing exceptions', async () => {
      mockServices.kgSearchService!.searchByName = vi
        .fn()
        .mockRejectedValue(new Error('Database connection failed'));

      const handlerConfig = registeredHandlers.get('company:search');

      await expect(
        handlerConfig.handler({ query: 'Tech', limit: 10 })
      ).rejects.toThrow('Database connection failed');
    });

    it('should handle null data in service response', async () => {
      mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('company:search');
      const result = await handlerConfig.handler({
        query: 'Tech',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data.companies).toHaveLength(0);
    });
  });
});
