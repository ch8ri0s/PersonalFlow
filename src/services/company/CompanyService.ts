import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { ServiceResult } from '../../types/services';
import { ServiceError } from '../../utils/errors';
import {
  withServiceErrorHandling as baseWithServiceErrorHandling,
  createErrorContext,
} from '../../utils/errorHandling';
import { parseEmploymentProperties, parseCompanyProperties } from '../../utils/jsonValidation';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'company_operation'
): Promise<ServiceResult<T>> => {
  try {
    const result = await operation();
    return { success: true, data: result };
  } catch (error) {
    logger.error(`CompanyService.${operationName} failed:`, { error: error instanceof Error ? error.message : String(error) });
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
};
import crypto from 'crypto';

// Import sub-services
import { CompanyIntelligenceService } from './CompanyIntelligenceService';
import { CompanyEnhancementService, EnhancementResult } from './CompanyEnhancementService';
import { CompanyExtractionService, ExtractionResult } from './CompanyExtractionService';
import { CompanyValidationService } from './CompanyValidationService';
import { CompanyAnalyticsService } from './CompanyAnalyticsService';
import { CompanyEntityMixin } from './CompanyEntityMixin';

// Import new employment module
import { EmploymentManager, CompanyEmployment as EmploymentData } from './employment/EmploymentManager';

// Types
export interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  size?: string;
  location?: string;
  website?: string;
  linkedin?: string;
  description?: string;
  logo_url?: string;
  confidence_score?: number;
  ceo?: string;
  revenue?: string;
  country?: string;
  stock_symbol?: string;
  employees?: number;
  founded?: number;
  contact_count?: number;
  created_at: string;
  updated_at: string;
}

export interface CompanyEmployment {
  id: string;
  contact_id: string;
  company_id: string;
  role?: string;
  start_date?: string;
  end_date?: string;
  is_primary: boolean;
  confidence_score?: number;
  detection_method: 'email_domain' | 'manual' | 'ai_inference' | 'linkedin';
  created_at: string;
}

export interface BulkEnrichmentProgress {
  total: number;
  processed: number;
  enriched: number;
  failed: number;
  currentCompany?: string;
  status: 'preparing' | 'processing' | 'completed' | 'failed';
  errors: string[];
}

/**
 * CompanyService - Main orchestrator for company-related operations
 * Following the same pattern as ContactService
 */
export class CompanyService extends CompanyEntityMixin {
  private db: DatabaseService;
  private intelligenceService: CompanyIntelligenceService;
  private enhancementService: CompanyEnhancementService;
  private extractionService: CompanyExtractionService;
  private validationService: CompanyValidationService;
  private analyticsService: CompanyAnalyticsService;
  private employmentManager: EmploymentManager;
  private bulkEnrichmentCallbacks: Map<
    string,
    (progress: BulkEnrichmentProgress) => void
  > = new Map();

  constructor(db: DatabaseService) {
    super();
    if (!db) {
      throw new Error('Database service is required');
    }
    this.db = db;

    // Initialize sub-services
    this.intelligenceService = new CompanyIntelligenceService(db);
    this.enhancementService = new CompanyEnhancementService(db);
    this.extractionService = new CompanyExtractionService(db);
    this.validationService = new CompanyValidationService(db);
    this.analyticsService = new CompanyAnalyticsService(db);
    this.employmentManager = new EmploymentManager(db);
  }

  // Transaction helper method to maintain compatibility
  protected async executeInTransaction<T>(
    operation: () => Promise<T>
  ): Promise<T> {
    await this.db.beginTransaction();
    try {
      const result = await operation();
      await this.db.commitTransaction();
      return result;
    } catch (error) {
      await this.db.rollbackTransaction();
      throw error;
    }
  }

  async initialize(): Promise<void> {
    logger.info('Initializing CompanyService');

    // Initialize database connection
    await this.db.initialize();

    // Initialize all sub-services
    await Promise.all([
      this.intelligenceService.initialize(),
      this.enhancementService.initialize(),
      this.extractionService.initialize(),
      this.validationService.initialize(),
      this.analyticsService.initialize(),
    ]);

    logger.info('CompanyService initialized successfully');
  }

  async shutdown(): Promise<void> {
    logger.info('Shutting down CompanyService');

    // Shutdown all sub-services
    await Promise.all([
      this.intelligenceService.shutdown(),
      this.enhancementService.shutdown(),
      this.extractionService.shutdown(),
      this.validationService.shutdown(),
      this.analyticsService.shutdown(),
    ]);

    this.bulkEnrichmentCallbacks.clear();
    logger.info('CompanyService shut down');
  }

  // ==================== Core CRUD Operations ====================

  async create(companyData: Partial<Company>): Promise<ServiceResult<Company>> {
    return withServiceErrorHandling(async () => {
      // Validate company data
      const validationResult =
        await this.validationService.validateCompany(companyData);
      if (!validationResult.isValid) {
        throw new Error(`Invalid company data: ${validationResult.errors.join(', ')}`);
      }

      // Check for duplicates
      const duplicatesResult =
        await this.intelligenceService.findDuplicates(companyData);
      if (duplicatesResult.success && duplicatesResult.data && duplicatesResult.data.length > 0) {
        logger.warn('Potential duplicate companies found', {
          companyName: companyData.name,
          duplicateCount: duplicatesResult.data.length,
        });
      }

      const company = await this.executeInTransaction(async () => {
        const id = crypto.randomUUID();

        const companyDataWithId = {
          ...companyData,
          id,
          name: companyData.name!,
          confidence_score: companyData.confidence_score || 1.0,
        };

        // Use CompanyEntityMixin to create company in entities table only
        const newCompany = await this.createCompanyEntity(
          this.db,
          companyDataWithId
        );

        logger.info('Company created successfully', {
          companyId: id,
          companyName: newCompany.name,
        });
        return newCompany;
      });

      return company;
    }, 'create_company');
  }

  async getById(id: string): Promise<ServiceResult<Company | null>> {
    return withServiceErrorHandling(async () => {
      const company = await this.getCompanyById(this.db, id);
      return company;
    }, 'get_company_by_id');
  }

  async getAll(): Promise<ServiceResult<Company[]>> {
    return withServiceErrorHandling(async () => {
      logger.info('getAll: Starting company retrieval');

      let companies: Company[] = [];
      try {
        companies = await this.getAllCompanies(this.db, 'name ASC');
      } catch (error: any) {
        if (error.message && error.message.includes('no such table')) {
          logger.warn('Entities table does not exist - database may need migration');
          return [];
        }
        throw error;
      }

      // Add contact count for each company
      const companiesWithCounts = await Promise.all(
        companies.map(async (company) => {
          // Count contacts associated with this company through employment relations
          const countResult = await this.db.dbGet(
            `
            SELECT COUNT(DISTINCT r.from_entity_id) as contact_count
            FROM relations r
            WHERE r.to_entity_id = ? AND r.type = 'employment'
          `,
            [company.id]
          );

          return {
            ...company,
            contact_count: countResult?.contact_count || 0,
          };
        })
      );

      logger.info('Retrieved companies from database', {
        count: companiesWithCounts.length,
      });
      return companiesWithCounts;
    }, 'get_all_companies');
  }

  async update(
    id: string,
    updates: Partial<Company>
  ): Promise<ServiceResult<Company>> {
    return withServiceErrorHandling(async () => {
      const context = `update company with id: ${id}`;

      // Validate updates
      const validationResult = await this.validationService.validateCompany(
        updates,
        true
      );
      if (!validationResult.isValid) {
        throw new ServiceError(
          `Invalid company data: ${validationResult.errors.join(', ')}`,
          'VALIDATION_ERROR',
          undefined
        );
      }

      const company = await this.executeInTransaction(async () => {
        // Check if company exists
        const existing = await this.getCompanyById(this.db, id);

        if (!existing) {
          throw new ServiceError('Company not found', 'NOT_FOUND', undefined);
        }

        // Use CompanyEntityMixin to update company in entities table only
        await this.updateCompanyEntity(this.db, id, updates);

        // Get updated company
        const updatedCompany = await this.getCompanyById(this.db, id);

        logger.info('Company updated successfully', { companyId: id });
        return updatedCompany!;
      });

      return company;
    });
  }

  async delete(id: string): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(async () => {
      await this.executeInTransaction(async () => {
        // Delete employment relationships from relations table
        await this.db.dbRun(
          "DELETE FROM relations WHERE to_entity_id = ? AND type = 'employment'",
          [id]
        );

        // Delete the company from entities table only
        const result = await this.db.dbRun(
          "DELETE FROM entities WHERE id = ? AND type = 'company'",
          [id]
        );

        if (result.changes === 0) {
          throw new ServiceError('Company not found', 'NOT_FOUND');
        }

        logger.info('Company deleted successfully', { companyId: id });
      });

      return undefined;
    });
  }

  // ==================== Extraction Operations ====================

  async extractFromEmail(
    email: string
  ): Promise<ServiceResult<Company | null>> {
    return this.extractionService.extractFromEmail(email);
  }

  async extractFromEmailSignature(
    signature: string,
    email: string
  ): Promise<ServiceResult<ExtractionResult | null>> {
    return this.extractionService.extractFromEmailSignature(signature, email);
  }

  async processAllContacts(): Promise<
    ServiceResult<{
      processed: number;
      companiesCreated: number;
      employmentsCreated: number;
      errors: string[];
    }>
  > {
    return this.extractionService.processAllContacts();
  }

  // ==================== Intelligence Operations ====================

  async findDuplicates(
    companyData?: Partial<Company>
  ): Promise<ServiceResult<any[]>> {
    return this.intelligenceService.findDuplicates(companyData);
  }

  async mergeDuplicates(
    primaryId: string,
    duplicateId: string,
    mergeOptions?: any
  ): Promise<ServiceResult<Company>> {
    return this.intelligenceService.mergeDuplicates(
      primaryId,
      duplicateId,
      mergeOptions
    );
  }

  async getMergePreview(
    primaryId: string,
    duplicateId: string
  ): Promise<ServiceResult<any>> {
    return this.intelligenceService.getMergePreview(primaryId, duplicateId);
  }

  // ==================== Enhancement Operations ====================

  async enhanceWithAI(companyId: string): Promise<ServiceResult<EnhancementResult>> {
    return this.enhancementService.enhanceCompany(companyId);
  }

  async classifyIndustry(companyId: string): Promise<
    ServiceResult<{
      industry: string;
      sector: string;
      confidence: number;
      reasoning: string;
    }>
  > {
    return this.enhancementService.classifyIndustry(companyId);
  }

  async bulkEnrichment(
    companyIds?: string[],
    progressCallback?: (progress: BulkEnrichmentProgress) => void
  ): Promise<ServiceResult<BulkEnrichmentProgress>> {
    return withServiceErrorHandling(async () => {
      const enrichmentId = crypto.randomUUID();

      if (progressCallback) {
        this.bulkEnrichmentCallbacks.set(enrichmentId, progressCallback);
      }

      try {
        // Get companies to enrich
        let companies: Company[];
        if (companyIds && companyIds.length > 0) {
          // Get specific companies by IDs using the entity mixin
          companies = [];
          for (const id of companyIds) {
            const company = await this.getCompanyById(this.db, id);
            if (company) {
              companies.push(company);
            }
          }
        } else {
          // Get all companies from entities table
          try {
            // First, get all company entities
            const entities = await this.db.dbAll(`
              SELECT * FROM entities 
              WHERE type = 'company'
              ORDER BY created_at DESC
            `);

            // Convert to companies
            const allCompanies = entities
              .map((e) => this.entityToCompany(e))
              .filter(Boolean) as Company[];

            // Filter companies that need enrichment in memory
            companies = allCompanies.filter((company) => {
              return (
                !company.industry ||
                company.industry === '' ||
                company.industry === 'Other' ||
                !company.sector ||
                company.sector === '' ||
                company.sector === 'General' ||
                !company.description ||
                company.description === ''
              );
            });

            logger.info(
              `Found ${companies.length} companies needing enrichment out of ${allCompanies.length} total`
            );
          } catch (error) {
            logger.error(
              'Error querying companies for bulk enrichment:',
              { error: error instanceof Error ? error.message : String(error) }
            );
            companies = [];
          }
        }

        const progress: BulkEnrichmentProgress = {
          total: companies.length,
          processed: 0,
          enriched: 0,
          failed: 0,
          status: 'processing',
          errors: [],
        };

        // Notify initial progress
        this.notifyProgress(enrichmentId, progress);

        // Process in batches of 5
        const batchSize = 5;
        for (let i = 0; i < companies.length; i += batchSize) {
          const batch = companies.slice(i, i + batchSize);

          await Promise.all(
            batch.map(async (company) => {
              try {
                progress.currentCompany = company.name;
                this.notifyProgress(enrichmentId, progress);

                const result = await this.enhancementService.enhanceCompany(
                  company.id
                );

                if (result.success) {
                  progress.enriched++;
                } else {
                  progress.failed++;
                  progress.errors.push(`${company.name}: ${result.error}`);
                }
              } catch (error) {
                progress.failed++;
                progress.errors.push(`${company.name}: ${error}`);
              }

              progress.processed++;
              this.notifyProgress(enrichmentId, progress);
            })
          );
        }

        progress.status = 'completed';
        progress.currentCompany = undefined;
        this.notifyProgress(enrichmentId, progress);

        logger.info('Bulk enrichment completed', {
          total: progress.total,
          enriched: progress.enriched,
          failed: progress.failed,
        });

        return progress;
      } finally {
        this.bulkEnrichmentCallbacks.delete(enrichmentId);
      }
    });
  }

  // ==================== Analytics Operations ====================

  async getIndustryDistribution(): Promise<ServiceResult<any>> {
    return this.analyticsService.getIndustryDistribution();
  }

  async getCompanyInsights(companyId: string): Promise<ServiceResult<any>> {
    return this.analyticsService.getCompanyInsights(companyId);
  }

  async getPortfolioAnalysis(): Promise<ServiceResult<any>> {
    return this.analyticsService.getPortfolioAnalysis();
  }

  // ==================== Employment Operations ====================

  async linkContactToCompany(
    contactId: string,
    companyId: string,
    employmentData?: Partial<CompanyEmployment>
  ): Promise<ServiceResult<CompanyEmployment>> {
    return withServiceErrorHandling(async () => {
      const { employment } = await this.employmentManager.createEmployment(
        contactId,
        companyId,
        {
          role: employmentData?.role,
          start_date: employmentData?.start_date,
          end_date: employmentData?.end_date,
          is_primary: employmentData?.is_primary,
          confidence_score: employmentData?.confidence_score,
          detection_method: employmentData?.detection_method
        }
      );

      return employment;
    });
  }

  async getContactCompanies(contactId: string): Promise<
    ServiceResult<
      Array<{
        company: Company;
        employment: CompanyEmployment;
      }>
    >
  > {
    return withServiceErrorHandling(async () => {
      const results = await this.db.dbAll(
        `
        SELECT 
          r.*,
          e.id as company_id,
          e.name as company_name,
          e.description as company_description,
          e.properties as company_properties,
          e.created_at as company_created_at,
          e.updated_at as company_updated_at
        FROM relations r
        JOIN entities e ON r.to_entity_id = e.id AND e.type = 'company'
        WHERE r.from_entity_id = ? AND r.type = 'employment'
        ORDER BY JSON_EXTRACT(r.properties, '$.is_primary') DESC, r.created_at DESC
      `,
        [contactId]
      );

      const mapped = results.map((row) => {
        // Parse employment properties from relations table
        const employmentProperties = parseEmploymentProperties(row.properties, {
          context: 'company employment mapping'
        });

        // Parse company properties from entities table
        const companyProperties = parseCompanyProperties(row.company_properties, {
          context: 'company properties mapping'
        });

        return {
          company: {
            id: String(row.company_id),
            name: String(row.company_name),
            domain: typeof companyProperties.domain === 'string' ? companyProperties.domain : undefined,
            industry: typeof companyProperties.industry === 'string' ? companyProperties.industry : undefined,
            sector: typeof companyProperties.sector === 'string' ? companyProperties.sector : undefined,
            size: typeof companyProperties.size === 'string' ? companyProperties.size : undefined,
            location: typeof companyProperties.location === 'string' ? companyProperties.location : undefined,
            website: typeof companyProperties.website === 'string' ? companyProperties.website : undefined,
            linkedin: typeof companyProperties.linkedin === 'string' ? companyProperties.linkedin : undefined,
            description: String(row.company_description),
            logo_url: typeof companyProperties.logo_url === 'string' ? companyProperties.logo_url : undefined,
            confidence_score: typeof companyProperties.confidence_score === 'number' ? companyProperties.confidence_score : 1.0,
            ceo: typeof companyProperties.ceo === 'string' ? companyProperties.ceo : undefined,
            revenue: typeof companyProperties.revenue === 'string' ? companyProperties.revenue : undefined,
            country: typeof companyProperties.country === 'string' ? companyProperties.country : undefined,
            stock_symbol: typeof companyProperties.stock_symbol === 'string' ? companyProperties.stock_symbol : undefined,
            employees: typeof companyProperties.employees === 'number' ? companyProperties.employees : undefined,
            founded: typeof companyProperties.founded === 'number' ? companyProperties.founded : undefined,
            created_at: String(row.company_created_at),
            updated_at: String(row.company_updated_at),
          },
          employment: {
            id: String(row.id),
            contact_id: String(row.from_entity_id),
            company_id: String(row.to_entity_id),
            role: typeof employmentProperties.role === 'string' ? employmentProperties.role : undefined,
            start_date: typeof employmentProperties.start_date === 'string' ? employmentProperties.start_date : undefined,
            end_date: typeof employmentProperties.end_date === 'string' ? employmentProperties.end_date : undefined,
            is_primary: Boolean(employmentProperties.is_primary),
            confidence_score: row.confidence || 1.0,
            detection_method: (typeof employmentProperties.detection_method === 'string' && ['email_domain', 'manual', 'ai_inference', 'linkedin'].includes(employmentProperties.detection_method))
              ? employmentProperties.detection_method as 'email_domain' | 'manual' | 'ai_inference' | 'linkedin'
              : 'manual',
            created_at: String(row.created_at),
          },
        };
      });

      return mapped;
    });
  }

  // ==================== Validation Operations ====================

  async validateCompany(companyData: Partial<Company>): Promise<
    ServiceResult<{
      isValid: boolean;
      errors: string[];
      warnings: string[];
    }>
  > {
    const result = await this.validationService.validateCompany(companyData);
    return { success: true, data: result };
  }

  async verifyManually(
    companyId: string,
    verificationData: {
      industry?: string;
      sector?: string;
      feedback?: string;
    }
  ): Promise<ServiceResult<Company>> {
    return this.enhancementService.verifyManually(companyId, verificationData);
  }

  // ==================== Company Relationship Operations ====================

  /**
   * Gets company relationships including subsidiaries, parent companies, and partnerships
   */
  async getCompanyRelationships(companyId: string): Promise<ServiceResult<{
    subsidiaries: Array<{
      id: string;
      name: string;
      relationship_type: string;
      confidence_score: number;
      created_at: string;
    }>;
    parentCompanies: Array<{
      id: string;
      name: string;
      relationship_type: string;
      confidence_score: number;
      created_at: string;
    }>;
    partnerships: Array<{
      id: string;
      name: string;
      relationship_type: string;
      confidence_score: number;
      created_at: string;
    }>;
    totalRelationships: number;
  }>> {
    return withServiceErrorHandling(async () => {
      // Get all relationships where this company is involved
      const outgoingRelationsQuery = `
        SELECT r.*, e.name as related_company_name
        FROM relations r
        JOIN entities e ON e.id = r.to_entity_id
        WHERE r.from_entity_id = ? AND e.type = 'company'
        AND r.type IN ('subsidiary', 'parent_company', 'partnership', 'acquisition', 'merger')
      `;

      const incomingRelationsQuery = `
        SELECT r.*, e.name as related_company_name
        FROM relations r
        JOIN entities e ON e.id = r.from_entity_id
        WHERE r.to_entity_id = ? AND e.type = 'company'
        AND r.type IN ('subsidiary', 'parent_company', 'partnership', 'acquisition', 'merger')
      `;

      const [outgoingRelations, incomingRelations] = await Promise.all([
        this.db.dbAll(outgoingRelationsQuery, [companyId]),
        this.db.dbAll(incomingRelationsQuery, [companyId])
      ]);

      const subsidiaries: any[] = [];
      const parentCompanies: any[] = [];
      const partnerships: any[] = [];

      // Process outgoing relationships (this company -> others)
      for (const relation of outgoingRelations) {
        const relationshipData = {
          id: relation.to_entity_id,
          name: relation.related_company_name,
          relationship_type: relation.type,
          confidence_score: relation.confidence || 0.8,
          created_at: relation.created_at
        };

        switch (relation.type) {
          case 'subsidiary':
            subsidiaries.push(relationshipData);
            break;
          case 'parent_company':
            parentCompanies.push(relationshipData);
            break;
          case 'partnership':
          case 'acquisition':
          case 'merger':
            partnerships.push(relationshipData);
            break;
        }
      }

      // Process incoming relationships (others -> this company)
      for (const relation of incomingRelations) {
        const relationshipData = {
          id: relation.from_entity_id,
          name: relation.related_company_name,
          relationship_type: relation.type,
          confidence_score: relation.confidence || 0.8,
          created_at: relation.created_at
        };

        switch (relation.type) {
          case 'subsidiary':
            // If another company has this as subsidiary, this is their parent
            parentCompanies.push({
              ...relationshipData,
              relationship_type: 'parent_of_subsidiary'
            });
            break;
          case 'parent_company':
            // If another company has this as parent, this is their subsidiary
            subsidiaries.push({
              ...relationshipData,
              relationship_type: 'subsidiary_of_parent'
            });
            break;
          case 'partnership':
          case 'acquisition':
          case 'merger':
            partnerships.push(relationshipData);
            break;
        }
      }

      const result = {
        subsidiaries: subsidiaries.sort((a, b) => b.confidence_score - a.confidence_score),
        parentCompanies: parentCompanies.sort((a, b) => b.confidence_score - a.confidence_score),
        partnerships: partnerships.sort((a, b) => b.confidence_score - a.confidence_score),
        totalRelationships: subsidiaries.length + parentCompanies.length + partnerships.length
      };

      logger.info('CompanyService: Retrieved company relationships', {
        companyId,
        subsidiaries: result.subsidiaries.length,
        parentCompanies: result.parentCompanies.length,
        partnerships: result.partnerships.length
      });

      return result;
    });
  }

  // ==================== Helper Methods ====================

  private notifyProgress(
    enrichmentId: string,
    progress: BulkEnrichmentProgress
  ): void {
    const callback = this.bulkEnrichmentCallbacks.get(enrichmentId);
    if (callback) {
      callback(progress);
    }
  }
}

// Re-export types
export * from './types';
