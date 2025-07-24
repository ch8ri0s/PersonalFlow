// @ts-nocheck
import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { ServiceResult } from '../../types/services';
import { ServiceError } from '../../utils/errors';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'company_operation'
): Promise<{ success: boolean; data?: T; error?: string }> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyService')
  );
};
import crypto from 'crypto';

// Import sub-services
import { CompanyIntelligenceService } from './CompanyIntelligenceService';
import { CompanyEnhancementService } from './CompanyEnhancementService';
import { CompanyExtractionService } from './CompanyExtractionService';
import { CompanyValidationService } from './CompanyValidationService';
import { CompanyAnalyticsService } from './CompanyAnalyticsService';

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
export class CompanyService extends DatabaseTransactionMixin {
  private intelligenceService: CompanyIntelligenceService;
  private enhancementService: CompanyEnhancementService;
  private extractionService: CompanyExtractionService;
  private validationService: CompanyValidationService;
  private analyticsService: CompanyAnalyticsService;
  private bulkEnrichmentCallbacks: Map<string, (progress: BulkEnrichmentProgress) => void> = new Map();

  constructor(db: DatabaseService) {
    super(db);
    
    // Initialize sub-services
    this.intelligenceService = new CompanyIntelligenceService(db);
    this.enhancementService = new CompanyEnhancementService(db);
    this.extractionService = new CompanyExtractionService(db);
    this.validationService = new CompanyValidationService(db);
    this.analyticsService = new CompanyAnalyticsService(db);
  }

  async initialize(): Promise<void> {
    logger.info('Initializing CompanyService');
    
    // Initialize all sub-services
    await Promise.all([
      this.intelligenceService.initialize(),
      this.enhancementService.initialize(),
      this.extractionService.initialize(),
      this.validationService.initialize(),
      this.analyticsService.initialize()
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
      this.analyticsService.shutdown()
    ]);
    
    this.bulkEnrichmentCallbacks.clear();
    logger.info('CompanyService shut down');
  }

  // ==================== Core CRUD Operations ====================

  async create(companyData: Partial<Company>): Promise<ServiceResult<Company>> {
    return withServiceErrorHandling(async () => {
      const context = createErrorContext('create company', { companyName: companyData.name });
      
      // Validate company data
      const validationResult = await this.validationService.validateCompany(companyData);
      if (!validationResult.isValid) {
        throw new ServiceError(
          `Invalid company data: ${validationResult.errors.join(', ')}`,
          'VALIDATION_ERROR',
          context
        );
      }

      // Check for duplicates
      const duplicates = await this.intelligenceService.findDuplicates(companyData);
      if (duplicates.length > 0) {
        logger.warn('Potential duplicate companies found', { 
          companyName: companyData.name, 
          duplicateCount: duplicates.length 
        });
      }

      const company = await this.executeInTransaction(async () => {
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        
        const newCompany: Company = {
          id,
          name: companyData.name!,
          domain: companyData.domain,
          industry: companyData.industry,
          sector: companyData.sector,
          size: companyData.size,
          location: companyData.location,
          website: companyData.website,
          linkedin: companyData.linkedin,
          description: companyData.description,
          logo_url: companyData.logo_url,
          confidence_score: companyData.confidence_score || 1.0,
          ceo: companyData.ceo,
          revenue: companyData.revenue,
          country: companyData.country,
          stock_symbol: companyData.stock_symbol,
          employees: companyData.employees,
          founded: companyData.founded,
          created_at: now,
          updated_at: now
        };

        await this.db.dbRun(
          `INSERT INTO companies (
            id, name, domain, industry, sector, size, location, website, 
            linkedin, description, logo_url, confidence_score, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newCompany.id,
            newCompany.name,
            newCompany.domain,
            newCompany.industry,
            newCompany.sector,
            newCompany.size,
            newCompany.location,
            newCompany.website,
            newCompany.linkedin,
            newCompany.description,
            newCompany.logo_url,
            newCompany.confidence_score,
            newCompany.created_at,
            newCompany.updated_at
          ]
        );

        logger.info('Company created successfully', { companyId: id, companyName: newCompany.name });
        return newCompany;
      });

      return { success: true, data: company };
    });
  }

  async getById(id: string): Promise<ServiceResult<Company | null>> {
    return withServiceErrorHandling(async () => {
      const company = await this.db.dbGet<Company>(
        'SELECT * FROM companies WHERE id = ?',
        [id]
      );
      return { success: true, data: company };
    });
  }

  async getAll(): Promise<ServiceResult<Company[]>> {
    return withServiceErrorHandling(async () => {
      const companies = await this.db.dbAll<Company>(
        'SELECT * FROM companies ORDER BY name ASC'
      );
      return { success: true, data: companies };
    });
  }

  async update(id: string, updates: Partial<Company>): Promise<ServiceResult<Company>> {
    return withServiceErrorHandling(async () => {
      const context = createErrorContext('update company', { companyId: id });
      
      // Validate updates
      const validationResult = await this.validationService.validateCompany(updates, true);
      if (!validationResult.isValid) {
        throw new ServiceError(
          `Invalid company data: ${validationResult.errors.join(', ')}`,
          'VALIDATION_ERROR',
          context
        );
      }

      const company = await this.executeInTransaction(async () => {
        const existing = await this.db.dbGet<Company>(
          'SELECT * FROM companies WHERE id = ?',
          [id]
        );

        if (!existing) {
          throw new ServiceError('Company not found', 'NOT_FOUND', context);
        }

        const updatedCompany = {
          ...existing,
          ...updates,
          id: existing.id, // Ensure ID cannot be changed
          created_at: existing.created_at, // Preserve creation date
          updated_at: new Date().toISOString()
        };

        const updateFields = Object.keys(updates)
          .filter(key => key !== 'id' && key !== 'created_at')
          .map(key => `${key} = ?`);

        if (updateFields.length > 0) {
          const updateValues = Object.keys(updates)
            .filter(key => key !== 'id' && key !== 'created_at')
            .map(key => updates[key as keyof Company]);

          await this.db.dbRun(
            `UPDATE companies SET ${updateFields.join(', ')}, updated_at = ? WHERE id = ?`,
            [...updateValues, updatedCompany.updated_at, id]
          );
        }

        logger.info('Company updated successfully', { companyId: id });
        return updatedCompany;
      });

      return { success: true, data: company };
    });
  }

  async delete(id: string): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(async () => {
      await this.executeInTransaction(async () => {
        // Delete employment relationships
        await this.db.dbRun(
          'DELETE FROM people_companies WHERE company_id = ?',
          [id]
        );

        // Delete the company
        const result = await this.db.dbRun(
          'DELETE FROM companies WHERE id = ?',
          [id]
        );

        if (result.changes === 0) {
          throw new ServiceError('Company not found', 'NOT_FOUND');
        }

        logger.info('Company deleted successfully', { companyId: id });
      });

      return { success: true, data: undefined };
    });
  }

  // ==================== Extraction Operations ====================

  async extractFromEmail(email: string): Promise<ServiceResult<Company | null>> {
    return this.extractionService.extractFromEmail(email);
  }

  async extractFromEmailSignature(signature: string, email: string): Promise<ServiceResult<Company | null>> {
    return this.extractionService.extractFromEmailSignature(signature, email);
  }

  async processAllContacts(): Promise<ServiceResult<{
    processed: number;
    companiesCreated: number;
    employmentsCreated: number;
    errors: string[];
  }>> {
    return this.extractionService.processAllContacts();
  }

  // ==================== Intelligence Operations ====================

  async findDuplicates(companyData?: Partial<Company>): Promise<ServiceResult<any[]>> {
    return this.intelligenceService.findDuplicates(companyData);
  }

  async mergeDuplicates(
    primaryId: string, 
    duplicateId: string, 
    mergeOptions?: any
  ): Promise<ServiceResult<Company>> {
    return this.intelligenceService.mergeDuplicates(primaryId, duplicateId, mergeOptions);
  }

  async getMergePreview(primaryId: string, duplicateId: string): Promise<ServiceResult<any>> {
    return this.intelligenceService.getMergePreview(primaryId, duplicateId);
  }

  // ==================== Enhancement Operations ====================

  async enhanceWithAI(companyId: string): Promise<ServiceResult<Company>> {
    return this.enhancementService.enhanceCompany(companyId);
  }

  async classifyIndustry(companyId: string): Promise<ServiceResult<{
    industry: string;
    sector: string;
    confidence: number;
    reasoning: string;
  }>> {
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
          const placeholders = companyIds.map(() => '?').join(',');
          companies = await this.db.dbAll<Company>(
            `SELECT * FROM companies WHERE id IN (${placeholders})`,
            companyIds
          );
        } else {
          // Get all companies with incomplete profiles
          companies = await this.db.dbAll<Company>(`
            SELECT * FROM companies 
            WHERE (industry IS NULL OR industry = '' OR industry = 'Other' OR
                   sector IS NULL OR sector = '' OR sector = 'General' OR
                   description IS NULL OR description = '')
            ORDER BY created_at DESC
          `);
        }

        const progress: BulkEnrichmentProgress = {
          total: companies.length,
          processed: 0,
          enriched: 0,
          failed: 0,
          status: 'processing',
          errors: []
        };

        // Notify initial progress
        this.notifyProgress(enrichmentId, progress);

        // Process in batches of 5
        const batchSize = 5;
        for (let i = 0; i < companies.length; i += batchSize) {
          const batch = companies.slice(i, i + batchSize);
          
          await Promise.all(batch.map(async (company) => {
            try {
              progress.currentCompany = company.name;
              this.notifyProgress(enrichmentId, progress);

              const result = await this.enhancementService.enhanceCompany(company.id);
              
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
          }));
        }

        progress.status = 'completed';
        progress.currentCompany = undefined;
        this.notifyProgress(enrichmentId, progress);

        logger.info('Bulk enrichment completed', { 
          total: progress.total,
          enriched: progress.enriched,
          failed: progress.failed
        });

        return { success: true, data: progress };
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
      const employment = await this.executeInTransaction(async () => {
        // Check if employment already exists
        const existing = await this.db.dbGet<CompanyEmployment>(
          'SELECT * FROM people_companies WHERE contact_id = ? AND company_id = ?',
          [contactId, companyId]
        );

        if (existing) {
          logger.info('Employment relationship already exists', { contactId, companyId });
          return existing;
        }

        // If setting as primary, unset other primary employments
        if (employmentData?.is_primary) {
          await this.db.dbRun(
            'UPDATE people_companies SET is_primary = 0 WHERE contact_id = ?',
            [contactId]
          );
        }

        const newEmployment: CompanyEmployment = {
          id: crypto.randomUUID(),
          contact_id: contactId,
          company_id: companyId,
          role: employmentData?.role,
          start_date: employmentData?.start_date,
          end_date: employmentData?.end_date,
          is_primary: employmentData?.is_primary || false,
          confidence_score: employmentData?.confidence_score || 0.8,
          detection_method: employmentData?.detection_method || 'manual',
          created_at: new Date().toISOString()
        };

        await this.db.dbRun(
          `INSERT INTO people_companies 
           (id, contact_id, company_id, role, start_date, end_date, is_primary, 
            confidence_score, detection_method, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newEmployment.id,
            newEmployment.contact_id,
            newEmployment.company_id,
            newEmployment.role,
            newEmployment.start_date,
            newEmployment.end_date,
            newEmployment.is_primary ? 1 : 0,
            newEmployment.confidence_score,
            newEmployment.detection_method,
            newEmployment.created_at
          ]
        );

        logger.info('Created company employment', { contactId, companyId });
        return newEmployment;
      });

      return { success: true, data: employment };
    });
  }

  async getContactCompanies(contactId: string): Promise<ServiceResult<Array<{
    company: Company;
    employment: CompanyEmployment;
  }>>> {
    return withServiceErrorHandling(async () => {
      const results = await this.db.dbAll(`
        SELECT 
          pc.*,
          c.id as company_id,
          c.name as company_name,
          c.domain as company_domain,
          c.industry as company_industry,
          c.sector as company_sector,
          c.size as company_size,
          c.location as company_location,
          c.website as company_website,
          c.linkedin as company_linkedin,
          c.description as company_description,
          c.logo_url as company_logo_url,
          c.confidence_score as company_confidence_score,
          c.created_at as company_created_at,
          c.updated_at as company_updated_at
        FROM people_companies pc
        JOIN companies c ON pc.company_id = c.id
        WHERE pc.contact_id = ?
        ORDER BY pc.is_primary DESC, pc.created_at DESC
      `, [contactId]);

      const mapped = results.map(row => ({
        company: {
          id: row.company_id,
          name: row.company_name,
          domain: row.company_domain,
          industry: row.company_industry,
          sector: row.company_sector,
          size: row.company_size,
          location: row.company_location,
          website: row.company_website,
          linkedin: row.company_linkedin,
          description: row.company_description,
          logo_url: row.company_logo_url,
          confidence_score: row.company_confidence_score,
          created_at: row.company_created_at,
          updated_at: row.company_updated_at
        },
        employment: {
          id: row.id,
          contact_id: row.contact_id,
          company_id: row.company_id,
          role: row.role,
          start_date: row.start_date,
          end_date: row.end_date,
          is_primary: Boolean(row.is_primary),
          confidence_score: row.confidence_score,
          detection_method: row.detection_method,
          created_at: row.created_at
        }
      }));

      return { success: true, data: mapped };
    });
  }

  // ==================== Validation Operations ====================

  async validateCompany(companyData: Partial<Company>): Promise<ServiceResult<{
    isValid: boolean;
    errors: string[];
    warnings: string[];
  }>> {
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

  // ==================== Helper Methods ====================

  private notifyProgress(enrichmentId: string, progress: BulkEnrichmentProgress): void {
    const callback = this.bulkEnrichmentCallbacks.get(enrichmentId);
    if (callback) {
      callback(progress);
    }
  }
}

// Re-export types
export * from './types';