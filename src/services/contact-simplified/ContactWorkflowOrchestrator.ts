/**
 * ContactWorkflowOrchestrator - Business Workflows Layer
 *
 * Coordinates complex business workflows involving contacts,
 * including the 6-step streamlined contact creation, import/export,
 * merge workflows, and company association.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { Contact, Company } from '../../types/database';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { withServiceErrorHandling, createErrorContext } from '../../utils/serviceErrorHandler';
import { BaseService } from '../BaseService';
import { ContactCoreService } from './ContactCoreService';
import { ContactDeduplicationService } from './ContactDeduplicationService';
import { ContactIntelligenceService } from './ContactIntelligenceService';
import { ContactKnowledgeGraphAdapter } from './ContactKnowledgeGraphAdapter';
import type { CompanyService } from '../company/CompanyService';

// Re-export existing interfaces for backward compatibility
export interface WorkflowStepData {
  information?: {
    firstName: string;
    lastName: string;
    jobTitle?: string;
    notes?: string;
    emails?: Array<{ value: string; isPrimary?: boolean }>;
    phones?: Array<{ value: string; isPrimary?: boolean; type?: string }>;
  };
  deduplication?: {
    hasDuplicates: boolean;
    confidence?: number;
    possibleDuplicates?: any[];
    action?: 'merge' | 'create_new';
    skipDuplicateCheck?: boolean;
    contactId?: string;
  };
  company?: {
    company?: {
      id?: string;
      name: string;
      domain?: string;
      industry?: string;
      size?: string;
      location?: string;
    };
    employment?: {
      title: string;
      startDate?: string;
      endDate?: string;
      isCurrent: boolean;
      description?: string;
      companyId?: string;
    };
    isNewCompany?: boolean;
    skipCompany?: boolean;
  };
}

export interface WorkflowResult {
  contactId: string;
  isNewContact: boolean;
  companyId?: string;
  isNewCompany?: boolean;
  relationshipIds: string[];
}

export interface ImportSource {
  type: 'csv' | 'json' | 'gmail' | 'apple_contacts';
  data: any;
  options?: {
    skipDuplicates?: boolean;
    mergeStrategy?: 'skip' | 'merge' | 'create_new';
    fieldMapping?: Record<string, string>;
  };
}

export interface ImportResult {
  totalProcessed: number;
  imported: number;
  skipped: number;
  merged: number;
  failed: number;
  contacts: Contact[];
  errors: Array<{ row: number; error: string }>;
}

/**
 * Orchestrates complex contact workflows
 */
export class ContactWorkflowOrchestrator extends BaseService {
  private initialized = false;

  constructor(
    private contactCore: ContactCoreService,
    private deduplication: ContactDeduplicationService,
    private intelligence: ContactIntelligenceService,
    private kgAdapter: ContactKnowledgeGraphAdapter,
    private companyService: CompanyService
  ) {
    super();
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Initialize all dependent services
      await Promise.all([
        this.contactCore.initialize(),
        this.deduplication.initialize(),
        this.intelligence.initialize(),
        this.kgAdapter.initialize()
      ]);

      this.initialized = true;
      logger.info('ContactWorkflowOrchestrator initialized');
    } catch (error) {
      logger.error('ContactWorkflowOrchestrator initialization failed', { error });
      throw error;
    }
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  // ============================================
  // 6-Step Streamlined Contact Creation
  // ============================================

  /**
   * Execute the complete contact creation workflow
   */
  async executeCreateWorkflow(workflowData: WorkflowStepData): Promise<ServiceResult<WorkflowResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        logger.info('Starting contact creation workflow', { workflowData });

        // Step 1: Validate input data
        const validation = this.validateWorkflowData(workflowData);
        if (!validation.success) {
          return ServiceResultBuilder.validationError(validation.errors);
        }

        // Step 2: Check for duplicates
        if (!workflowData.deduplication?.skipDuplicateCheck) {
          const duplicateCheck = await this.checkForDuplicates(workflowData.information!);
          if (!duplicateCheck.success) {
            return duplicateCheck;
          }

          // If duplicates found and user chose to merge
          if (duplicateCheck.data?.hasDuplicates && workflowData.deduplication?.action === 'merge') {
            return await this.executeMergeWorkflow(workflowData);
          }
        }

        // Step 3: Resolve/create company
        let companyId: string | undefined;
        let isNewCompany = false;

        if (workflowData.company && !workflowData.company.skipCompany) {
          const companyResult = await this.resolveCompany(workflowData.company);
          if (!companyResult.success) {
            return ServiceResultBuilder.error(companyResult.error || 'Failed to resolve company');
          }
          companyId = companyResult.data?.companyId;
          isNewCompany = companyResult.data?.isNewCompany || false;
        }

        // Step 4: Create the contact
        const contactData = this.buildContactData(workflowData.information!, companyId);
        const createResult = await this.contactCore.create(contactData);
        if (!createResult.success || !createResult.data) {
          return ServiceResultBuilder.error('Failed to create contact');
        }

        const contact = createResult.data;

        // Step 5: Add contact methods (emails, phones)
        await this.addContactMethods(contact.id, workflowData.information!);

        // Step 6: Post-processing
        const relationshipIds: string[] = [];

        // Create KG entity
        try {
          await this.kgAdapter.createEntityFromContact(contact.id);
        } catch (error) {
          logger.warn('Failed to create KG entity for contact', { contactId: contact.id, error });
        }

        // Create employment relationship if company provided
        if (companyId && workflowData.company?.employment) {
          const relationResult = await this.createEmploymentRelationship(
            contact.id,
            companyId,
            workflowData.company.employment
          );
          if (relationResult.success && relationResult.data) {
            relationshipIds.push(relationResult.data);
          }
        }

        // Enhance contact with AI (background)
        this.enhanceContactInBackground(contact.id);

        // Generate embeddings (background)
        this.generateEmbeddingsInBackground(contact);

        logger.info('Contact creation workflow completed', {
          contactId: contact.id,
          companyId,
          isNewCompany,
          relationshipCount: relationshipIds.length
        });

        return ServiceResultBuilder.success({
          contactId: contact.id,
          isNewContact: true,
          companyId,
          isNewCompany,
          relationshipIds
        });
      },
      createErrorContext('executeCreateWorkflow', 'ContactWorkflowOrchestrator', { workflowData }),
      'Contact Creation Workflow'
    );
  }

  /**
   * Execute update workflow
   */
  async executeUpdateWorkflow(
    contactId: string,
    informationData: WorkflowStepData['information']
  ): Promise<ServiceResult<WorkflowResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Update contact basic info
        const updateData: Partial<Contact> = {
          first_name: informationData?.firstName,
          last_name: informationData?.lastName,
          job_title: informationData?.jobTitle,
          notes: informationData?.notes
        };

        const updateResult = await this.contactCore.update(contactId, updateData);
        if (!updateResult.success) {
          return ServiceResultBuilder.error('Failed to update contact');
        }

        // Update contact methods if provided
        if (informationData?.emails || informationData?.phones) {
          await this.updateContactMethods(contactId, informationData);
        }

        // Sync with KG
        try {
          await this.kgAdapter.syncContactWithEntity(contactId);
        } catch (error) {
          logger.warn('Failed to sync contact with KG entity', { contactId, error });
        }

        return ServiceResultBuilder.success({
          contactId,
          isNewContact: false,
          relationshipIds: []
        });
      },
      createErrorContext('executeUpdateWorkflow', 'ContactWorkflowOrchestrator', {
        contactId,
        informationData
      }),
      'Contact Update Workflow'
    );
  }

  private async executeMergeWorkflow(workflowData: WorkflowStepData): Promise<ServiceResult<WorkflowResult>> {
    if (!workflowData.deduplication?.contactId || !workflowData.deduplication?.possibleDuplicates?.[0]) {
      return ServiceResultBuilder.error('No duplicate contact specified for merge');
    }

    const primaryId = workflowData.deduplication.contactId;
    const duplicateId = workflowData.deduplication.possibleDuplicates[0].id;

    const mergeResult = await this.deduplication.mergeContacts(primaryId, duplicateId, {
      strategy: 'primary_wins'
    });

    if (!mergeResult.success) {
      return ServiceResultBuilder.error('Failed to merge contacts');
    }

    return ServiceResultBuilder.success({
      contactId: primaryId,
      isNewContact: false,
      relationshipIds: []
    });
  }

  // ============================================
  // Import Workflows
  // ============================================

  /**
   * Import contacts from various sources
   */
  async importContacts(source: ImportSource, data: any[]): Promise<ServiceResult<ImportResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const result: ImportResult = {
          totalProcessed: 0,
          imported: 0,
          skipped: 0,
          merged: 0,
          failed: 0,
          contacts: [],
          errors: []
        };

        for (let i = 0; i < data.length; i++) {
          result.totalProcessed++;
          const row = data[i];

          try {
            // Parse contact data based on source type
            const contactData = await this.parseImportData(row, source);

            // Check for duplicates
            const duplicateCheck = await this.deduplication.checkDuplicate(contactData);
            if (!duplicateCheck.success) {
              throw new Error(duplicateCheck.error || 'Duplicate check failed');
            }

            const duplicateResult = duplicateCheck.data!;

            // Handle based on strategy
            if (duplicateResult.hasDuplicates) {
              if (source.options?.mergeStrategy === 'skip') {
                result.skipped++;
                continue;
              } else if (source.options?.mergeStrategy === 'merge') {
                const primaryId = duplicateResult.duplicates[0].contact.id;
                const mergeResult = await this.deduplication.mergeContacts(
                  primaryId,
                  contactData.id || '',
                  { strategy: 'newest_wins' }
                );
                if (mergeResult.success && mergeResult.data) {
                  result.merged++;
                  result.contacts.push(mergeResult.data);
                } else {
                  throw new Error('Merge failed');
                }
                continue;
              }
            }

            // Create new contact
            const createResult = await this.contactCore.create(contactData);
            if (!createResult.success || !createResult.data) {
              throw new Error(createResult.error || 'Failed to create contact');
            }

            result.imported++;
            result.contacts.push(createResult.data);

            // Create KG entity (background)
            this.kgAdapter.createEntityFromContact(createResult.data.id).catch(error => {
              logger.warn('Failed to create KG entity for imported contact', {
                contactId: createResult.data!.id,
                error
              });
            });

          } catch (error) {
            result.failed++;
            result.errors.push({
              row: i + 1,
              error: error instanceof Error ? error.message : String(error)
            });
          }
        }

        logger.info('Contact import completed', result);
        return ServiceResultBuilder.success(result);
      },
      createErrorContext('importContacts', 'ContactWorkflowOrchestrator', { source, dataCount: data.length }),
      'Contact Import'
    );
  }

  /**
   * Process CSV import
   */
  async processCSVImport(csvData: string): Promise<ServiceResult<ImportResult>> {
    return withServiceErrorHandling(
      async () => {
        const rows = this.parseCSV(csvData);
        if (rows.length === 0) {
          return ServiceResultBuilder.error('No data found in CSV');
        }

        const headers = rows[0];
        const data = rows.slice(1).map(row => {
          const obj: any = {};
          headers.forEach((header, index) => {
            obj[header] = row[index];
          });
          return obj;
        });

        return this.importContacts(
          { type: 'csv', data: csvData },
          data
        );
      },
      createErrorContext('processCSVImport', 'ContactWorkflowOrchestrator', { dataLength: csvData.length }),
      'CSV Import'
    );
  }

  private parseCSV(csv: string): string[][] {
    const rows: string[][] = [];
    const lines = csv.split('\n');

    for (const line of lines) {
      if (line.trim()) {
        const row = [];
        let current = '';
        let inQuotes = false;

        for (let i = 0; i < line.length; i++) {
          const char = line[i];
          const nextChar = line[i + 1];

          if (char === '"') {
            if (inQuotes && nextChar === '"') {
              current += '"';
              i++;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (char === ',' && !inQuotes) {
            row.push(current);
            current = '';
          } else {
            current += char;
          }
        }
        row.push(current);
        rows.push(row);
      }
    }

    return rows;
  }

  private async parseImportData(row: any, source: ImportSource): Promise<Partial<Contact>> {
    const mapping = source.options?.fieldMapping || {};

    switch (source.type) {
      case 'csv':
      case 'json':
        return {
          first_name: row[mapping.first_name || 'first_name'] || row.firstName || '',
          last_name: row[mapping.last_name || 'last_name'] || row.lastName || '',
          email: row[mapping.email || 'email'] || null,
          phone: row[mapping.phone || 'phone'] || null,
          company: row[mapping.company || 'company'] || null,
          job_title: row[mapping.job_title || 'job_title'] || row.jobTitle || null,
          notes: row[mapping.notes || 'notes'] || null
        };

      case 'gmail':
        return {
          first_name: row.givenName || '',
          last_name: row.familyName || '',
          email: row.emailAddresses?.[0]?.value || null,
          phone: row.phoneNumbers?.[0]?.value || null,
          company: row.organizations?.[0]?.name || null,
          job_title: row.organizations?.[0]?.title || null
        };

      case 'apple_contacts':
        return {
          first_name: row.firstName || '',
          last_name: row.lastName || '',
          email: row.emails?.[0] || null,
          phone: row.phones?.[0] || null,
          company: row.company || null,
          job_title: row.jobTitle || null
        };

      default:
        throw new Error(`Unsupported import source: ${source.type}`);
    }
  }

  // ============================================
  // Merge Workflows
  // ============================================

  /**
   * Execute merge workflow for multiple duplicates
   */
  async executeMergeWorkflow(
    primaryId: string,
    duplicateIds: string[]
  ): Promise<ServiceResult<Contact>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        let result = await this.contactCore.getById(primaryId);
        if (!result.success || !result.data) {
          return ServiceResultBuilder.error('Primary contact not found');
        }

        let primaryContact = result.data;

        // Merge each duplicate into primary
        for (const duplicateId of duplicateIds) {
          const mergeResult = await this.deduplication.mergeContacts(
            primaryId,
            duplicateId,
            { strategy: 'primary_wins' }
          );

          if (!mergeResult.success || !mergeResult.data) {
            logger.error('Failed to merge duplicate', {
              primaryId,
              duplicateId,
              error: mergeResult.error
            });
          } else {
            primaryContact = mergeResult.data;
          }
        }

        // Sync with KG
        await this.kgAdapter.syncContactWithEntity(primaryId);

        return ServiceResultBuilder.success(primaryContact);
      },
      createErrorContext('executeMergeWorkflow', 'ContactWorkflowOrchestrator', {
        primaryId,
        duplicateIds
      }),
      'Merge Workflow'
    );
  }

  // ============================================
  // Company Association
  // ============================================

  /**
   * Associate contact with company
   */
  async associateWithCompany(
    contactId: string,
    companyHint?: string
  ): Promise<ServiceResult<Company | null>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Try to extract company using AI
        const extractionResult = await this.intelligence.extractCompany(contactId);
        if (!extractionResult.success) {
          return ServiceResultBuilder.success(null);
        }

        const extraction = extractionResult.data;
        if (!extraction || !extraction.company) {
          return ServiceResultBuilder.success(null);
        }

        // Update contact with company
        await this.contactCore.update(contactId, {
          company_id: extraction.company.id,
          company: extraction.company.name
        });

        // Create employment relationship
        await this.createEmploymentRelationship(
          contactId,
          extraction.company.id,
          {
            title: '',
            isCurrent: true
          }
        );

        return ServiceResultBuilder.success(extraction.company);
      },
      createErrorContext('associateWithCompany', 'ContactWorkflowOrchestrator', {
        contactId,
        companyHint
      }),
      'Company Association'
    );
  }

  /**
   * Search companies for workflow
   */
  async searchCompanies(query: string, limit: number = 10): Promise<ServiceResult<Company[]>> {
    return withServiceErrorHandling(
      async () => {
        const searchResult = await this.companyService.searchByName(query);
        if (!searchResult.success) {
          return ServiceResultBuilder.success([]);
        }

        const companies = searchResult.data?.slice(0, limit) || [];
        return ServiceResultBuilder.success(companies);
      },
      createErrorContext('searchCompanies', 'ContactWorkflowOrchestrator', { query, limit }),
      'Company Search'
    );
  }

  // ============================================
  // Helper Methods
  // ============================================

  private validateWorkflowData(data: WorkflowStepData): {
    success: boolean;
    errors?: string[];
  } {
    const errors: string[] = [];

    if (!data.information) {
      errors.push('Contact information is required');
    } else {
      if (!data.information.firstName && !data.information.lastName) {
        errors.push('At least one name field is required');
      }
    }

    return errors.length > 0
      ? { success: false, errors }
      : { success: true };
  }

  private async checkForDuplicates(
    information: WorkflowStepData['information']
  ): Promise<ServiceResult<{ hasDuplicates: boolean; duplicates: any[] }>> {
    const contactData: Partial<Contact> = {
      first_name: information?.firstName || '',
      last_name: information?.lastName || '',
      email: information?.emails?.[0]?.value || null
    };

    const duplicateCheck = await this.deduplication.checkDuplicate(contactData);
    if (!duplicateCheck.success) {
      return duplicateCheck;
    }

    return ServiceResultBuilder.success({
      hasDuplicates: duplicateCheck.data?.hasDuplicates || false,
      duplicates: duplicateCheck.data?.duplicates || []
    });
  }

  private buildContactData(
    information: WorkflowStepData['information'],
    companyId?: string
  ): Partial<Contact> {
    return {
      first_name: information.firstName,
      last_name: information.lastName,
      job_title: information.jobTitle || null,
      notes: information.notes || null,
      email: information.emails?.[0]?.value || null,
      phone: information.phones?.[0]?.value || null,
      company_id: companyId || null
    };
  }

  private async addContactMethods(
    contactId: string,
    information: WorkflowStepData['information']
  ): Promise<void> {
    // Add emails
    if (information.emails) {
      for (const email of information.emails) {
        await this.contactCore.addContactMethod(contactId, {
          method_type: 'email',
          value: email.value,
          is_primary: email.isPrimary || false
        } as any);
      }
    }

    // Add phones
    if (information.phones) {
      for (const phone of information.phones) {
        await this.contactCore.addContactMethod(contactId, {
          method_type: 'phone',
          value: phone.value,
          is_primary: phone.isPrimary || false
        } as any);
      }
    }
  }

  private async updateContactMethods(
    contactId: string,
    information: WorkflowStepData['information']
  ): Promise<void> {
    // For simplicity, we'll just add new methods
    // A more complete implementation would handle updates/deletes
    await this.addContactMethods(contactId, information);
  }

  private async resolveCompany(
    companyData: WorkflowStepData['company']
  ): Promise<ServiceResult<{ companyId: string; isNewCompany: boolean }>> {
    if (companyData?.company?.id) {
      return ServiceResultBuilder.success({
        companyId: companyData.company.id,
        isNewCompany: false
      });
    }

    if (!companyData?.company?.name) {
      return ServiceResultBuilder.error('Company name is required');
    }

    // Search for existing company
    const searchResult = await this.companyService.searchByName(companyData.company.name);
    if (searchResult.success && searchResult.data && searchResult.data.length > 0) {
      return ServiceResultBuilder.success({
        companyId: searchResult.data[0].id,
        isNewCompany: false
      });
    }

    // Create new company
    const createResult = await this.companyService.create({
      name: companyData.company.name,
      domain: companyData.company.domain,
      industry: companyData.company.industry,
      size: companyData.company.size,
      location: companyData.company.location
    });

    if (!createResult.success || !createResult.data) {
      return ServiceResultBuilder.error('Failed to create company');
    }

    return ServiceResultBuilder.success({
      companyId: createResult.data.id,
      isNewCompany: true
    });
  }

  private async createEmploymentRelationship(
    contactId: string,
    companyId: string,
    employment: any
  ): Promise<ServiceResult<string>> {
    try {
      // Create relationship in KG
      const relationResult = await this.kgAdapter.createRelationship(
        contactId,
        companyId,
        'employed_by'
      );

      if (!relationResult.success || !relationResult.data) {
        return ServiceResultBuilder.error('Failed to create employment relationship');
      }

      return ServiceResultBuilder.success(relationResult.data.id);
    } catch (error) {
      logger.error('Failed to create employment relationship', { error });
      return ServiceResultBuilder.error('Failed to create employment relationship');
    }
  }

  private async enhanceContactInBackground(contactId: string): Promise<void> {
    setTimeout(async () => {
      try {
        await this.intelligence.enhanceContact(contactId);
        logger.debug('Contact enhanced in background', { contactId });
      } catch (error) {
        logger.warn('Failed to enhance contact in background', { contactId, error });
      }
    }, 2000);
  }

  private async generateEmbeddingsInBackground(contact: Contact): Promise<void> {
    setTimeout(async () => {
      try {
        // Dynamically import to avoid startup dependency
        const { EmbeddingCoordinator } = await import('../../electron/services/EmbeddingCoordinator');
        await EmbeddingCoordinator.processContactIfNeeded(contact);
        logger.debug('Generated embeddings for contact', { contactId: contact.id });
      } catch (error) {
        logger.debug('Failed to generate embeddings for contact', {
          contactId: contact.id,
          error
        });
      }
    }, 3000);
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('ContactWorkflowOrchestrator shut down');
  }
}