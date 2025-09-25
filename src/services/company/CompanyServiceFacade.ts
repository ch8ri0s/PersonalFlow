/**
 * CompanyServiceFacade - Unified interface for Company operations
 *
 * Provides a single entry point for all company-related operations,
 * integrating both legacy Company services and new KG-based workflows.
 */

import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { Company } from '../../types/database';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../utils/serviceErrorHandler';
import { BaseService } from '../BaseService';

// KG Services
import { EntityService } from '../kg/EntityService';
import { RelationshipService } from '../kg/RelationshipService';
import { SearchService } from '../kg/SearchService';

// Entity Converters
import {
  entityToCompany,
  entitiesToCompanies,
  companyToEntityProperties,
} from '../utils/EntityConverters';

// Workflow Orchestrators
import {
  CompanyWorkflowOrchestrator,
  CompanyWorkflowData,
  CompanyWorkflowResult,
  CompanyImportSource,
  CompanyImportResult,
  CompanyMergeOptions,
} from './CompanyWorkflowOrchestrator';

// Legacy CompanyService removed - using KG services only

/**
 * Unified Company Service Facade
 * Routes operations to appropriate KG or legacy services
 */
export class CompanyServiceFacade extends BaseService {
  private workflowOrchestrator: CompanyWorkflowOrchestrator;
  private entityService: EntityService;
  private relationshipService: RelationshipService;
  private searchService: SearchService;

  constructor(
    entityService: EntityService,
    relationshipService: RelationshipService,
    searchService: SearchService,
    db: any
  ) {
    super('CompanyServiceFacade', db);

    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
    this.workflowOrchestrator = new CompanyWorkflowOrchestrator(
      entityService,
      relationshipService,
      searchService,
      db
    );
  }

  protected async initializeService(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Initialize orchestrator
      await this.workflowOrchestrator.initialize();

      this.initialized = true;
      logger.info('CompanyServiceFacade initialized');
    } catch (error) {
      logger.error('CompanyServiceFacade initialization failed', { error });
      throw error;
    }
  }

  async initialize(): Promise<void> {
    await this.initializeService();
  }

  // ============================================
  // Core CRUD Operations (KG-based)
  // ============================================

  /**
   * Create a new company using KG workflow
   */
  async createCompany(
    companyData: CompanyWorkflowData
  ): Promise<ServiceResult<CompanyWorkflowResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.executeCreateWorkflow(
          companyData
        );
      },
      createErrorContext('createCompany', 'CompanyServiceFacade', {
        companyData,
      }),
      'Create Company'
    );
  }

  /**
   * Update an existing company using KG workflow
   */
  async updateCompany(
    companyId: string,
    updateData: CompanyWorkflowData['information']
  ): Promise<ServiceResult<CompanyWorkflowResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.executeUpdateWorkflow(
          companyId,
          updateData
        );
      },
      createErrorContext('updateCompany', 'CompanyServiceFacade', {
        companyId,
        updateData,
      }),
      'Update Company'
    );
  }

  /**
   * Get company by ID (delegates to legacy service for now)
   */
  async getCompanyById(id: string): Promise<ServiceResult<Company | null>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        // Use EntityService to get company by ID
        const result = await this.entityService.getEntity(id);
        if (!result.success || !result.data) {
          return ServiceResultBuilder.success(null);
        }
        const company = entityToCompany(result.data);
        return ServiceResultBuilder.success(company);
      },
      createErrorContext('getCompanyById', 'CompanyServiceFacade', { id }),
      'Get Company By ID'
    );
  }

  /**
   * Get all companies (delegates to legacy service for now)
   */
  async getAllCompanies(): Promise<ServiceResult<Company[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        // Use SearchService to get all companies
        const result = await this.searchService.searchEntities({
          type: 'Company',
          limit: 1000,
        });
        if (!result.success || !result.data) {
          return ServiceResultBuilder.success([]);
        }
        const companies = entitiesToCompanies(result.data);
        return ServiceResultBuilder.success(companies);
      },
      createErrorContext('getAllCompanies', 'CompanyServiceFacade'),
      'Get All Companies'
    );
  }

  /**
   * Delete company (delegates to legacy service for now)
   */
  async deleteCompany(id: string): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        // Use EntityService to delete company
        const result = await this.entityService.deleteEntity(id);
        if (!result.success) {
          return ServiceResultBuilder.error(
            result.error || 'Failed to delete company'
          );
        }
        return ServiceResultBuilder.success(undefined);
      },
      createErrorContext('deleteCompany', 'CompanyServiceFacade', { id }),
      'Delete Company'
    );
  }

  // ============================================
  // Advanced KG Operations
  // ============================================

  /**
   * Find duplicate companies using KG search
   */
  async findDuplicateCompanies(
    companyData: Partial<Company>
  ): Promise<ServiceResult<any[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        // Use SearchService to find duplicates
        const result = await this.searchService.findDuplicates({
          entity_type: 'Company' as any,
          properties: companyData,
          similarity_threshold: 0.8,
          max_results: 10,
        });
        if (!result.success) {
          return ServiceResultBuilder.error(
            result.error || 'Failed to find duplicates'
          );
        }
        const duplicateEntities = result.data
          ? result.data.map((r: any) => r.entity)
          : [];
        const duplicates = entitiesToCompanies(duplicateEntities);
        return ServiceResultBuilder.success(duplicates);
      },
      createErrorContext('findDuplicateCompanies', 'CompanyServiceFacade', {
        companyData,
      }),
      'Find Duplicate Companies'
    );
  }

  /**
   * Merge duplicate companies using KG workflow
   */
  async mergeCompanies(
    options: CompanyMergeOptions
  ): Promise<ServiceResult<Company>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.mergeCompanies(options);
      },
      createErrorContext('mergeCompanies', 'CompanyServiceFacade', options),
      'Merge Companies'
    );
  }

  /**
   * Import companies from external sources
   */
  async importCompanies(
    source: CompanyImportSource,
    data: any[]
  ): Promise<ServiceResult<CompanyImportResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.importCompanies(source, data);
      },
      createErrorContext('importCompanies', 'CompanyServiceFacade', {
        source,
        dataCount: data.length,
      }),
      'Import Companies'
    );
  }

  // ============================================
  // Tagging Operations
  // ============================================

  /**
   * Add tags to a company
   */
  async addTagsToCompany(
    companyId: string,
    tagNames: string[]
  ): Promise<ServiceResult<string[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.addTagsToCompany(
          companyId,
          tagNames
        );
      },
      createErrorContext('addTagsToCompany', 'CompanyServiceFacade', {
        companyId,
        tagNames,
      }),
      'Add Tags to Company'
    );
  }

  /**
   * Remove tags from a company
   */
  async removeTagsFromCompany(
    companyId: string,
    tagIds: string[]
  ): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.removeTagsFromCompany(
          companyId,
          tagIds
        );
      },
      createErrorContext('removeTagsFromCompany', 'CompanyServiceFacade', {
        companyId,
        tagIds,
      }),
      'Remove Tags from Company'
    );
  }

  // ============================================
  // Legacy Service Integration
  // ============================================

  /**
   * Extract company from email (legacy service)
   */
  async extractFromEmail(
    email: string
  ): Promise<ServiceResult<Company | null>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        // Extract domain from email and search for company
        const domain = email.split('@')[1];
        if (!domain) {
          return ServiceResultBuilder.success(null);
        }
        const searchResult = await this.searchService.searchByName(
          domain,
          'Company'
        );
        if (
          searchResult.success &&
          searchResult.data &&
          searchResult.data.length > 0
        ) {
          const company = entityToCompany(searchResult.data[0]);
          return ServiceResultBuilder.success(company);
        }
        return ServiceResultBuilder.success(null);
      },
      createErrorContext('extractFromEmail', 'CompanyServiceFacade', { email }),
      'Extract Company from Email'
    );
  }

  /**
   * Enhance company with AI (legacy service)
   */
  async enhanceWithAI(companyId: string): Promise<ServiceResult<any>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        // Use IntelligenceService for AI enhancement (placeholder)
        // This would typically call an AI service to enhance company data
        const company = await this.getCompanyById(companyId);
        if (!company.success || !company.data) {
          return ServiceResultBuilder.error('Company not found');
        }
        // Return company data for now - AI enhancement would be implemented here
        return ServiceResultBuilder.success(company.data);
      },
      createErrorContext('enhanceWithAI', 'CompanyServiceFacade', {
        companyId,
      }),
      'Enhance Company with AI'
    );
  }

  /**
   * Get company analytics (legacy service)
   */
  async getIndustryDistribution(): Promise<ServiceResult<any>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        // Use SearchService to get all companies and calculate distribution
        const companiesResult = await this.searchService.searchEntities({
          type: 'Company',
          limit: 10000,
        });
        if (!companiesResult.success || !companiesResult.data) {
          return ServiceResultBuilder.success({});
        }

        const distribution: Record<string, number> = {};
        for (const company of companiesResult.data) {
          const industry = (company as any).properties?.industry || 'Unknown';
          distribution[industry] = (distribution[industry] || 0) + 1;
        }
        return ServiceResultBuilder.success(distribution);
      },
      createErrorContext('getIndustryDistribution', 'CompanyServiceFacade'),
      'Get Industry Distribution'
    );
  }

  /**
   * Link contact to company (legacy service for now)
   */
  async linkContactToCompany(
    contactId: string,
    companyId: string,
    employmentData?: any
  ): Promise<ServiceResult<any>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        // Use RelationshipService to link contact to company
        const result = await this.relationshipService.linkContactToCompany(
          contactId,
          companyId,
          employmentData?.role || employmentData?.position
        );
        return result;
      },
      createErrorContext('linkContactToCompany', 'CompanyServiceFacade', {
        contactId,
        companyId,
        employmentData,
      }),
      'Link Contact to Company'
    );
  }

  /**
   * Get contact companies (legacy service for now)
   */
  async getContactCompanies(contactId: string): Promise<ServiceResult<any[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        // Use RelationshipService to get companies linked to contact
        const relationsResult =
          await this.relationshipService.getEntityRelations(
            contactId,
            'outgoing'
          );
        if (!relationsResult.success || !relationsResult.data) {
          return ServiceResultBuilder.success([]);
        }

        const companyIds = relationsResult.data
          .filter((rel: any) => rel.relation_type === 'works_at')
          .map((rel: any) => rel.to_entity_id);

        const companies: Company[] = [];
        for (const companyId of companyIds) {
          const companyResult = await this.entityService.getEntity(companyId);
          if (companyResult.success && companyResult.data) {
            const company = entityToCompany(companyResult.data);
            companies.push(company);
          }
        }
        return ServiceResultBuilder.success(companies);
      },
      createErrorContext('getContactCompanies', 'CompanyServiceFacade', {
        contactId,
      }),
      'Get Contact Companies'
    );
  }

  // ============================================
  // Helper Methods
  // ============================================

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    if (!this.initialized) {
      await this.initializeService();
    }
    return ServiceResultBuilder.success(undefined);
  }

  /**
   * Check if KG mode is enabled
   * This allows for gradual migration from legacy to KG
   */
  private isKGModeEnabled(): boolean {
    // For now, enable KG mode for all new operations
    // This can be made configurable later
    return true;
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    await this.workflowOrchestrator.shutdown();

    this.initialized = false;
    logger.info('CompanyServiceFacade shut down');
  }
}
