import { logger } from '../../../utils/logger';
import DatabaseService from '../../database';
import { DatabaseTransactionMixin } from '../../DatabaseTransactionMixin';
import { CompanyEntityMixin } from '../CompanyEntityMixin';
import { ServiceResult } from '../../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../../utils/errorHandling';

// Import extraction modules
import { EmailValidator } from './EmailValidator';
import { DomainProcessor } from './DomainProcessor';
import { SignatureParser, EmailSignatureData } from './SignatureParser';

// Import employment modules
import { EmploymentManager, CompanyEmployment } from '../employment/EmploymentManager';

// Import intelligence modules
import { ConfidenceScorer } from '../intelligence/ConfidenceScorer';

// Import types from CompanyService
import { Company } from '../CompanyService';
import crypto from 'crypto';

// Wrapper function that provides default context for extraction operations
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'extraction_operation'
): Promise<{ success: boolean; data?: T; error?: string }> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'ExtractionOrchestrator')
  );
};

/**
 * Extraction result interface
 */
export interface ExtractionResult {
  company: Company;
  signatureData?: EmailSignatureData;
  confidence: number;
  extractionMethod: 'domain' | 'signature' | 'ai_inference';
}

/**
 * Bulk processing result interface
 */
export interface BulkProcessingResult {
  processed: number;
  companiesCreated: number;
  employmentsCreated: number;
  errors: string[];
}

/**
 * ExtractionOrchestrator - Main coordination layer for company extraction
 *
 * Orchestrates all extraction modules to provide clean, high-level operations
 * Replaces the large CompanyExtractionService with focused coordination
 */
export class ExtractionOrchestrator extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();
  private employmentManager: EmploymentManager;

  constructor(db: DatabaseService) {
    super(db);
    this.employmentManager = new EmploymentManager(db);
  }

  async initialize(): Promise<void> {
    logger.info('ExtractionOrchestrator initialized');
  }

  async shutdown(): Promise<void> {
    logger.info('ExtractionOrchestrator shut down');
  }

  /**
   * Extract company from email address domain
   */
  async extractFromEmail(email: string): Promise<ServiceResult<Company | null>> {
    return withServiceErrorHandling(async () => {
      if (!EmailValidator.isValidEmail(email)) {
        logger.warn('Invalid email provided for company extraction', { email });
        return null;
      }

      const domain = EmailValidator.extractDomain(email);

      // Skip personal email domains
      if (DomainProcessor.isPersonalDomain(domain)) {
        logger.info('Skipping personal email domain', { domain });
        return null;
      }

      // Check if company already exists
      let company = await this.findCompanyByDomain(domain);

      if (!company) {
        // Create new company from domain
        try {
          company = await this.createCompanyFromDomain(domain);
          if (!company || !company.id) {
            throw new Error('Company creation returned null or invalid company');
          }
          logger.info('Created new company from domain', {
            domain,
            companyName: company.name,
            companyId: company.id
          });
        } catch (error) {
          logger.error('Failed to create company from domain', { domain, error });
          throw error;
        }
      }

      return company;
    });
  }

  /**
   * Extract company from email signature
   */
  async extractFromEmailSignature(signature: string, email: string): Promise<ServiceResult<ExtractionResult | null>> {
    return withServiceErrorHandling(async () => {
      const { data: signatureData, validation } = SignatureParser.parseAndValidate(signature, 'extraction');
      const domain = EmailValidator.extractDomain(email);

      // Skip if no company info found and domain is personal
      if (!signatureData.companyName && DomainProcessor.isPersonalDomain(domain)) {
        return null;
      }

      // Find or create company
      let company = await this.findCompanyByNameAndDomain(
        signatureData.companyName || '',
        domain
      );

      if (!company) {
        company = await this.createCompanyFromSignature(signatureData, domain);
      }

      // Update company with additional signature data
      if (signatureData.address || signatureData.website || signatureData.phone) {
        await this.updateCompanyFromSignature(company.id, signatureData);
      }

      const confidenceBreakdown = ConfidenceScorer.calculateSignatureConfidence(signatureData, domain);

      const result: ExtractionResult = {
        company,
        signatureData,
        confidence: confidenceBreakdown.total,
        extractionMethod: signatureData.companyName ? 'signature' : 'domain'
      };

      logger.info('Extracted company from email signature', {
        companyId: company.id,
        companyName: company.name,
        confidence: result.confidence,
        signatureQuality: validation.quality
      });

      return result;
    });
  }

  /**
   * Process all contacts to extract companies
   */
  async processAllContacts(): Promise<ServiceResult<BulkProcessingResult>> {
    return withServiceErrorHandling(async () => {
      // Get contacts with emails from contact_methods table
      const contacts = await this.db.dbAll(`
        SELECT DISTINCT c.*, cm.value as email
        FROM contacts c
        JOIN contact_methods cm ON c.id = cm.contact_id
        WHERE cm.method_type = 'email'
          AND cm.value IS NOT NULL
          AND cm.value != ''
        ORDER BY c.created_at DESC
      `);

      const results: BulkProcessingResult = {
        processed: 0,
        companiesCreated: 0,
        employmentsCreated: 0,
        errors: []
      };

      logger.info(`Starting company extraction for ${contacts.length} contacts`);

      // Process in batches to avoid overwhelming the system
      const batchSize = 10;
      for (let i = 0; i < contacts.length; i += batchSize) {
        const batch = contacts.slice(i, i + batchSize);

        await Promise.all(batch.map(async (contact) => {
          try {
            logger.info('Processing contact for company extraction', {
              contactId: contact.id,
              email: contact.email
            });

            const extractResult = await this.extractFromEmail(contact.email);

            if (extractResult.success && extractResult.data) {
              const company = extractResult.data;

              // Validate IDs
              if (!company.id || !contact.id) {
                throw new Error(`Invalid IDs - Company: ${company.id}, Contact: ${contact.id}`);
              }

              // Check if this is a new company
              const isNewCompany = await this.isNewlyCreatedCompany(company.id);
              if (isNewCompany) {
                results.companiesCreated++;
              }

              // Link contact to company using EmploymentManager
              const { employment, isNew } = await this.employmentManager.createEmployment(
                contact.id,
                company.id,
                {
                  role: contact.job_title,
                  is_primary: true,
                  detection_method: 'email_domain'
                }
              );

              if (isNew) {
                results.employmentsCreated++;
              }

              results.processed++;
            } else {
              results.processed++;
            }
          } catch (error) {
            const errorMessage = `Contact ${contact.id}: ${error}`;
            results.errors.push(errorMessage);
            logger.warn('Failed to process contact', {
              contactId: contact.id,
              error
            });
          }
        }));
      }

      logger.info('Company extraction completed', results);
      return results;
    });
  }

  // ==================== Private Helper Methods ====================

  private async findCompanyByDomain(domain: string): Promise<Company | null> {
    // First check by exact domain match in entities table
    let entity = await this.db.dbGet(
      `SELECT * FROM entities
       WHERE type = 'company'
       AND (LOWER(JSON_EXTRACT(properties, '$.domain')) = ?
            OR LOWER(JSON_EXTRACT(properties, '$.website')) LIKE ?)`,
      [domain, `%${domain}%`]
    );

    if (!entity) {
      // Try to find by company name if it's a known mapping
      const knownName = DomainProcessor.inferCompanyName(domain);
      if (knownName) {
        entity = await this.db.dbGet(
          'SELECT * FROM entities WHERE type = \'company\' AND LOWER(name) = ?',
          [knownName.toLowerCase()]
        );
      }
    }

    return this.companyEntityHelper['entityToCompany'](entity);
  }

  private async findCompanyByNameAndDomain(name: string, domain: string): Promise<Company | null> {
    if (!name) {
      return this.findCompanyByDomain(domain);
    }

    // Try exact name match first
    let entity = await this.db.dbGet(
      `SELECT * FROM entities
       WHERE type = 'company'
       AND (LOWER(name) = ?
            OR (LOWER(name) = ? AND LOWER(JSON_EXTRACT(properties, '$.domain')) = ?))`,
      [name.toLowerCase(), name.toLowerCase(), domain]
    );

    if (!entity) {
      // Try fuzzy name match
      entity = await this.db.dbGet(
        `SELECT * FROM entities
         WHERE type = 'company'
         AND LOWER(name) LIKE ?
         AND (JSON_EXTRACT(properties, '$.domain') IS NULL
              OR LOWER(JSON_EXTRACT(properties, '$.domain')) = ?)`,
        [`%${name.toLowerCase()}%`, domain]
      );
    }

    return this.companyEntityHelper['entityToCompany'](entity);
  }

  private async createCompanyFromDomain(domain: string): Promise<Company> {
    logger.info('Creating company from domain', { domain });

    const companyName = DomainProcessor.inferCompanyName(domain);
    const confidenceBreakdown = ConfidenceScorer.calculateDomainConfidence(domain);

    const company: Company = {
      id: crypto.randomUUID(),
      name: companyName,
      domain: domain,
      website: `https://${domain}`,
      confidence_score: confidenceBreakdown.total,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    logger.info('Company data prepared', {
      id: company.id,
      name: company.name,
      domain: company.domain,
      confidence: company.confidence_score
    });

    try {
      const createdCompany = await this.companyEntityHelper['createCompanyEntity'](this.db, company);
      logger.info('Company entity created successfully', {
        id: createdCompany.id,
        name: createdCompany.name
      });
      return createdCompany;
    } catch (error) {
      logger.error('Failed to create company entity', {
        domain,
        companyName,
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
      throw error;
    }
  }

  private async createCompanyFromSignature(
    signatureData: EmailSignatureData,
    domain: string
  ): Promise<Company> {
    const companyName = signatureData.companyName || DomainProcessor.inferCompanyName(domain);
    const confidenceBreakdown = ConfidenceScorer.calculateSignatureConfidence(signatureData, domain);

    const company: Company = {
      id: crypto.randomUUID(),
      name: companyName,
      domain: domain,
      website: signatureData.website || `https://${domain}`,
      location: signatureData.address,
      confidence_score: confidenceBreakdown.total,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    return await this.companyEntityHelper['createCompanyEntity'](this.db, company);
  }

  private async updateCompanyFromSignature(
    companyId: string,
    signatureData: EmailSignatureData
  ): Promise<void> {
    const updates: Partial<Company> = {};

    if (signatureData.address) {
      updates.location = signatureData.address;
    }

    if (signatureData.website) {
      updates.website = signatureData.website;
    }

    if (Object.keys(updates).length > 0) {
      await this.companyEntityHelper['updateCompanyEntity'](this.db, companyId, updates);
    }
  }

  private async isNewlyCreatedCompany(companyId: string): Promise<boolean> {
    const entity = await this.db.dbGet(
      'SELECT created_at FROM entities WHERE id = ? AND type = \'company\'',
      [companyId]
    );

    if (!entity) return false;

    // Consider it new if created in the last minute
    const createdAt = new Date(entity.created_at).getTime();
    const now = Date.now();
    return (now - createdAt) < 60000; // 1 minute
  }
}