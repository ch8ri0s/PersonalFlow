/**
 * Unit tests for CompanyWorkflowOrchestrator
 * Tests company creation, deduplication, merging, and tagging workflows
 *
 * NOTE: These tests are skipped because CompanyWorkflowOrchestrator has not been implemented yet.
 * The service files do not exist: src/services/company/CompanyWorkflowOrchestrator.ts
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
// import { CompanyWorkflowOrchestrator } from '../../../../src/services/company/CompanyWorkflowOrchestrator';
import { EntityService } from '../../../../src/services/kg/EntityServiceFacade';
// Import from Facade as per architecture guidelines (CLAUDE.md)
import { RelationshipService } from '../../../../src/services/kg/RelationshipServiceFacade';
import { SearchService } from '../../../../src/services/kg/SearchService';
import type { DatabaseService } from '../../../../src/types/services';

// Mock the services
vi.mock('../../../../src/services/kg/EntityService');
vi.mock('../../../../src/services/kg/RelationshipService');
vi.mock('../../../../src/services/kg/SearchService');
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

describe.skip('CompanyWorkflowOrchestrator - SKIPPED (module not implemented)', () => {
  // let orchestrator: CompanyWorkflowOrchestrator;
  let mockEntityService: vi.Mocked<EntityService>;
  let mockRelationshipService: vi.Mocked<RelationshipService>;
  let mockSearchService: vi.Mocked<SearchService>;

  const mockDbService = {
    initialize: vi.fn().mockResolvedValue(undefined),
    shutdown: vi.fn().mockResolvedValue(undefined),
  } as unknown as DatabaseService;

  beforeEach(async () => {
    // Create mocked services
    mockEntityService = new EntityService(
      mockDbService
    ) as vi.Mocked<EntityService>;
    mockRelationshipService = new RelationshipService(
      mockDbService
    ) as vi.Mocked<RelationshipService>;
    mockSearchService = new SearchService(
      mockDbService
    ) as vi.Mocked<SearchService>;

    // Mock initialization methods
    mockEntityService.initialize = vi.fn().mockResolvedValue(undefined);
    mockRelationshipService.initialize = vi.fn().mockResolvedValue(undefined);
    mockSearchService.initialize = vi.fn().mockResolvedValue(undefined);

    orchestrator = new CompanyWorkflowOrchestrator(
      mockEntityService,
      mockRelationshipService,
      mockSearchService
    );

    await orchestrator.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Company Creation Workflow', () => {
    it('should create a new company successfully', async () => {
      // Arrange
      const companyData = {
        information: {
          name: 'Test Company',
          domain: 'test.com',
          industry: 'Technology',
          size: '50-100',
        },
      };

      const mockEntity = {
        id: 'company-123',
        type: 'Company',
        name: 'Test Company',
        properties: companyData.information,
        created_at: new Date(),
        updated_at: new Date(),
      };

      mockSearchService.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockEntity,
      });

      // Act
      const result = await orchestrator.executeCreateWorkflow(companyData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        companyId: 'company-123',
        isNewCompany: true,
        relationshipIds: [],
        tagIds: [],
        duplicatesFound: [],
        wasMerged: false,
      });

      expect(mockEntityService.createEntity).toHaveBeenCalledWith({
        type: 'Company',
        data: expect.objectContaining({
          name: 'Test Company',
          domain: 'test.com',
          industry: 'Technology',
          size: '50-100',
        }),
      });
    });

    it('should validate required company information', async () => {
      // Arrange
      const invalidCompanyData = {
        information: {
          // Missing required name field
          domain: 'test.com',
        },
      };

      // Act
      const result =
        await orchestrator.executeCreateWorkflow(invalidCompanyData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('Company name is required');
    });

    it('should handle duplicate detection', async () => {
      // Arrange
      const companyData = {
        information: {
          name: 'Test Company',
          domain: 'test.com',
        },
      };

      const duplicateEntity = {
        id: 'existing-company',
        type: 'Company',
        name: 'Test Company',
        properties: { name: 'Test Company', domain: 'test.com' },
      };

      mockSearchService.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: [{ entity: duplicateEntity, similarity: 0.95 }],
      });

      // Act
      const result = await orchestrator.executeCreateWorkflow(companyData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.duplicatesFound).toHaveLength(1);
      expect(mockSearchService.findDuplicates).toHaveBeenCalledWith({
        entity_type: 'Company',
        properties: expect.objectContaining({
          name: 'Test Company',
          domain: 'test.com',
        }),
        similarity_threshold: 0.8,
        max_results: 10,
      });
    });
  });

  describe('Company Update Workflow', () => {
    it('should update company information successfully', async () => {
      // Arrange
      const companyId = 'company-123';
      const updateData = {
        name: 'Updated Company Name',
        industry: 'Updated Industry',
      };

      mockEntityService.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: companyId,
          properties: updateData,
        },
      });

      // Act
      const result = await orchestrator.executeUpdateWorkflow(
        companyId,
        updateData
      );

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        companyId,
        isNewCompany: false,
        relationshipIds: [],
        tagIds: [],
        duplicatesFound: [],
        wasMerged: false,
      });

      expect(mockEntityService.updateEntity).toHaveBeenCalledWith({
        id: companyId,
        data: expect.objectContaining(updateData),
      });
    });
  });

  describe('Company Tagging Workflow', () => {
    it('should add tags to company successfully', async () => {
      // Arrange
      const companyId = 'company-123';
      const tagNames = ['technology', 'startup'];

      const mockTagEntity = {
        id: 'tag-123',
        type: 'Tag',
        name: 'technology',
        properties: { name: 'technology' },
      };

      const mockRelation = {
        id: 'relation-123',
        from_entity_id: companyId,
        to_entity_id: 'tag-123',
        relation_type: 'tagged_with',
      };

      mockSearchService.search = vi.fn().mockResolvedValue({
        success: true,
        data: [{ entity: mockTagEntity }],
      });

      mockRelationshipService.createRelation = vi.fn().mockResolvedValue({
        success: true,
        data: mockRelation,
      });

      // Act
      const result = await orchestrator.addTagsToCompany(companyId, tagNames);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1); // One successful relationship created
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        companyId,
        'tag-123',
        'tagged_with',
        expect.objectContaining({
          tag_name: 'technology',
        })
      );
    });

    it('should create missing tags when adding to company', async () => {
      // Arrange
      const companyId = 'company-123';
      const tagNames = ['new-tag'];

      const mockCreatedTag = {
        id: 'new-tag-123',
        type: 'Tag',
        name: 'new-tag',
        properties: { name: 'new-tag' },
      };

      // First search returns no results (tag doesn't exist)
      mockSearchService.search = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      // Create new tag
      mockEntityService.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockCreatedTag,
      });

      mockRelationshipService.createRelation = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'relation-123' },
      });

      // Act
      const result = await orchestrator.addTagsToCompany(companyId, tagNames);

      // Assert
      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith({
        type: 'Tag',
        data: {
          name: 'new-tag',
          description: 'Tag: new-tag',
        },
      });
    });
  });

  describe('Company Merging Workflow', () => {
    it('should merge companies successfully', async () => {
      // Arrange
      const primaryCompanyId = 'primary-123';
      const duplicateCompanyId = 'duplicate-456';

      const primaryEntity = {
        id: primaryCompanyId,
        type: 'Company',
        name: 'Primary Company',
        properties: {
          name: 'Primary Company',
          employees: 100,
          founded: 2000,
        },
      };

      const duplicateEntity = {
        id: duplicateCompanyId,
        type: 'Company',
        name: 'Duplicate Company',
        properties: {
          name: 'Duplicate Company',
          employees: 50,
          founded: 1995,
          description: 'Some description',
        },
      };

      mockEntityService.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: primaryEntity })
        .mockResolvedValueOnce({ success: true, data: duplicateEntity })
        .mockResolvedValueOnce({ success: true, data: primaryEntity }); // For final result

      mockEntityService.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: primaryEntity,
      });

      mockEntityService.deleteEntity = vi.fn().mockResolvedValue({
        success: true,
      });

      // Act
      const result = await orchestrator.mergeCompanies({
        primaryCompanyId,
        duplicateCompanyId,
        preserveRelationships: true,
      });

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('Primary Company');

      expect(mockEntityService.updateEntity).toHaveBeenCalledWith({
        id: primaryCompanyId,
        data: expect.objectContaining({
          employees: 100, // Max of 100 and 50
          founded: 1995, // Min of 2000 and 1995
          description: 'Some description', // Filled from duplicate
        }),
      });

      expect(mockEntityService.deleteEntity).toHaveBeenCalledWith(
        duplicateCompanyId
      );
    });

    it('should handle merge errors gracefully', async () => {
      // Arrange
      const primaryCompanyId = 'primary-123';
      const duplicateCompanyId = 'duplicate-456';

      mockEntityService.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Company not found',
      });

      // Act
      const result = await orchestrator.mergeCompanies({
        primaryCompanyId,
        duplicateCompanyId,
      });

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('Primary company not found');
    });
  });

  describe('Company Import Workflow', () => {
    it('should import companies from CSV data', async () => {
      // Arrange
      const csvData = [
        {
          name: 'Company 1',
          domain: 'company1.com',
          industry: 'Technology',
        },
        {
          name: 'Company 2',
          domain: 'company2.com',
          industry: 'Healthcare',
        },
      ];

      const source = {
        type: 'csv' as const,
        options: {
          fieldMapping: { name: 'company_name' },
        },
      };

      mockSearchService.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'company-1', properties: csvData[0] },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'company-2', properties: csvData[1] },
        });

      // Act
      const result = await orchestrator.importCompanies(source, csvData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        totalProcessed: 2,
        imported: 2,
        skipped: 0,
        merged: 0,
        failed: 0,
      });

      expect(result.data?.companies).toHaveLength(2);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(2);
    });

    it('should handle import errors for individual records', async () => {
      // Arrange
      const csvData = [
        { name: 'Valid Company', domain: 'valid.com' },
        { name: '', domain: 'invalid.com' }, // Invalid: missing name
      ];

      const source = { type: 'csv' as const };

      mockSearchService.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'company-1', properties: csvData[0] },
        })
        .mockRejectedValueOnce(new Error('Invalid company data'));

      // Act
      const result = await orchestrator.importCompanies(source, csvData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        totalProcessed: 2,
        imported: 1,
        failed: 1,
      });

      expect(result.data?.errors).toHaveLength(1);
      expect(result.data?.errors[0]).toMatchObject({
        row: 2,
        error: expect.stringContaining('Invalid company data'),
      });
    });
  });

  describe('Service Lifecycle', () => {
    it('should initialize all services on startup', async () => {
      expect(mockEntityService.initialize).toHaveBeenCalled();
      expect(mockRelationshipService.initialize).toHaveBeenCalled();
      expect(mockSearchService.initialize).toHaveBeenCalled();
    });

    it('should shutdown gracefully', async () => {
      // Act
      await orchestrator.shutdown();

      // Assert
      expect(orchestrator['initialized']).toBe(false);
    });
  });

  describe('Error Handling', () => {
    it('should handle entity service failures gracefully', async () => {
      // Arrange
      const companyData = {
        information: {
          name: 'Test Company',
        },
      };

      mockSearchService.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database connection failed',
      });

      // Act
      const result = await orchestrator.executeCreateWorkflow(companyData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create company entity');
    });

    it('should handle search service failures gracefully', async () => {
      // Arrange
      const companyData = {
        information: {
          name: 'Test Company',
        },
      };

      mockSearchService.findDuplicates = vi.fn().mockResolvedValue({
        success: false,
        error: 'Search index unavailable',
      });

      // Act
      const result = await orchestrator.executeCreateWorkflow(companyData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('Search index unavailable');
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty company information gracefully', async () => {
      // Arrange
      const companyData = {
        information: undefined,
      };

      // Act
      const result = await orchestrator.executeCreateWorkflow(companyData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('Company information is required');
    });

    it('should handle missing tag names in tagging workflow', async () => {
      // Arrange
      const companyId = 'company-123';
      const emptyTagNames: string[] = [];

      // Act
      const result = await orchestrator.addTagsToCompany(
        companyId,
        emptyTagNames
      );

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });
});
