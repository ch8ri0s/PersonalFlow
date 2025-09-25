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
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../utils/serviceErrorHandler';
import { BaseService } from '../BaseService';
import { EntityService, Entity } from '../kg/EntityService';
import { RelationshipService } from '../kg/RelationshipService';
import { SearchService } from '../kg/SearchService';
import { TransactionManager } from '../kg/TransactionManager';
import { ContactIntelligenceService } from './ContactIntelligenceService';
import { ContactKnowledgeGraphAdapter } from './ContactKnowledgeGraphAdapter';
// Company operations now use EntityService directly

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
  hasDuplicates?: boolean;
  duplicates?: any[];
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
 * Orchestrates complex contact workflows using Knowledge Graph architecture
 */
export class ContactWorkflowOrchestrator extends BaseService {
  private transactionManager: TransactionManager;

  constructor(
    private entityService: EntityService,
    private relationshipService: RelationshipService,
    private searchService: SearchService,
    private intelligence: ContactIntelligenceService,
    private kgAdapter: ContactKnowledgeGraphAdapter,
    // CompanyService removed - using EntityService for company operations
    db: any // DatabaseService dependency for TransactionManager
  ) {
    super('ContactWorkflowOrchestrator', db);
    this.transactionManager = new TransactionManager(db);
  }

  protected async initializeService(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Initialize all dependent services
      await Promise.all([
        this.entityService.initialize(),
        this.relationshipService.initialize(),
        this.searchService.initialize(),
        this.intelligence.initialize(),
        this.kgAdapter.initialize(),
      ]);

      this.initialized = true;
      logger.info('ContactWorkflowOrchestrator initialized');
    } catch (error) {
      logger.error('ContactWorkflowOrchestrator initialization failed', {
        error,
      });
      throw error;
    }
  }

  async initialize(): Promise<void> {
    await this.initializeService();
  }

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    if (!this.initialized) {
      await this.initializeService();
    }
    return ServiceResultBuilder.success(undefined);
  }

  // ============================================
  // 6-Step Streamlined Contact Creation
  // ============================================

  /**
   * Execute the complete contact creation workflow
   */
  async executeCreateWorkflow(
    workflowData: WorkflowStepData
  ): Promise<ServiceResult<WorkflowResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        logger.info('Starting contact creation workflow', { workflowData });

        // Step 1: Validate input data
        const validation = this.validateWorkflowData(workflowData);
        if (!validation.success) {
          return ServiceResultBuilder.validationError<WorkflowResult>(
            validation.errors || []
          );
        }

        // Step 2: Check for duplicates using KG SearchService
        if (!workflowData.deduplication?.skipDuplicateCheck) {
          const duplicateCheck = await this.checkForDuplicatesKG(
            workflowData.information!
          );
          if (!duplicateCheck.success) {
            return duplicateCheck;
          }

          // If duplicates found and user chose to merge
          if (
            duplicateCheck.data?.hasDuplicates &&
            workflowData.deduplication?.action === 'merge'
          ) {
            return await this.executeMergeWorkflow(workflowData);
          }
        }

        // Steps 3-6: Execute within transaction for atomicity
        const transactionResult =
          await this.transactionManager.executeWithRetry(
            async (tx) => {
              // Step 3: Resolve/create company
              let companyId: string | undefined;
              let isNewCompany = false;

              if (workflowData.company && !workflowData.company.skipCompany) {
                const companyResult = await this.resolveCompany(
                  workflowData.company
                );
                if (!companyResult.success) {
                  throw new Error(
                    companyResult.error || 'Failed to resolve company'
                  );
                }
                companyId = companyResult.data?.companyId;
                isNewCompany = companyResult.data?.isNewCompany || false;
              }

              // Step 4: Create contact entity in Knowledge Graph
              if (!workflowData.information) {
                throw new Error('Contact information is required');
              }

              const contactData = this.buildContactEntityData(
                workflowData.information,
                companyId
              );
              const createResult = await this.entityService.createEntity({
                type: 'Contact',
                data: contactData,
                userId: contactData.created_by,
              });
              if (!createResult.success || !createResult.data) {
                throw new Error('Failed to create contact entity');
              }

              const contactEntity = createResult.data;

              // Step 5: Create email/phone entities and relationships
              const relationshipIds = await this.createContactMethodEntities(
                contactEntity.id,
                workflowData.information
              );

              // Step 6: Create employment relationship if company provided
              if (companyId && workflowData.company?.employment) {
                const relationResult =
                  await this.relationshipService.linkContactToCompany(
                    contactEntity.id,
                    companyId,
                    workflowData.company.employment.title
                  );
                if (relationResult.success && relationResult.data) {
                  relationshipIds.push(relationResult.data.id);
                }
              }

              return {
                contactEntity,
                companyId,
                isNewCompany,
                relationshipIds,
              };
            },
            3, // maxRetries
            'ContactCreationWorkflow'
          );

        if (!transactionResult.success || !transactionResult.data) {
          return ServiceResultBuilder.error(
            transactionResult.error || 'Transaction failed'
          );
        }

        const { contactEntity, companyId, isNewCompany, relationshipIds } =
          transactionResult.data;

        // Enhance contact with AI (background)
        this.enhanceContactInBackground(contactEntity.id);

        // Generate embeddings (background)
        this.generateEmbeddingsInBackground(contactEntity);

        logger.info('Contact creation workflow completed', {
          contactId: contactEntity.id,
          companyId,
          isNewCompany,
          relationshipCount: relationshipIds.length,
        });

        return ServiceResultBuilder.success({
          contactId: contactEntity.id,
          isNewContact: true,
          companyId,
          isNewCompany,
          relationshipIds,
        });
      },
      createErrorContext(
        'executeCreateWorkflow',
        'ContactWorkflowOrchestrator',
        { workflowData }
      ),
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

        // Execute update within transaction for atomicity
        const transactionResult =
          await this.transactionManager.executeWithRetry(
            async (tx) => {
              // Update contact entity
              const updateData = {
                first_name: informationData?.firstName,
                last_name: informationData?.lastName,
                job_title: informationData?.jobTitle,
                notes: informationData?.notes,
              };

              const updateResult = await this.entityService.updateEntity({
                id: contactId,
                data: updateData,
              });
              if (!updateResult.success) {
                throw new Error('Failed to update contact entity');
              }

              // Update contact methods if provided
              if (informationData?.emails || informationData?.phones) {
                await this.updateContactMethodEntities(
                  contactId,
                  informationData
                );
              }

              return {
                contactId,
                isNewContact: false,
                relationshipIds: [],
              };
            },
            3, // maxRetries
            'ContactUpdateWorkflow'
          );

        if (!transactionResult.success || !transactionResult.data) {
          return ServiceResultBuilder.error(
            transactionResult.error || 'Update transaction failed'
          );
        }

        return ServiceResultBuilder.success(transactionResult.data);
      },
      createErrorContext(
        'executeUpdateWorkflow',
        'ContactWorkflowOrchestrator',
        {
          contactId,
          informationData,
        }
      ),
      'Contact Update Workflow'
    );
  }

  private async executeMergeWorkflow(
    workflowData: WorkflowStepData
  ): Promise<ServiceResult<WorkflowResult>> {
    if (
      !workflowData.deduplication?.contactId ||
      !workflowData.deduplication?.possibleDuplicates?.[0]
    ) {
      return ServiceResultBuilder.error(
        'No duplicate contact specified for merge'
      );
    }

    const primaryId = workflowData.deduplication.contactId;
    const duplicateId = workflowData.deduplication.possibleDuplicates[0].id;

    // TODO: Implement KG-based contact merging
    // For now, return error as merge logic needs to be implemented for KG
    const mergeResult = ServiceResultBuilder.error(
      'Contact merging not yet implemented for Knowledge Graph architecture'
    );

    if (!mergeResult.success) {
      return ServiceResultBuilder.error('Failed to merge contacts');
    }

    return ServiceResultBuilder.success({
      contactId: primaryId,
      isNewContact: false,
      relationshipIds: [],
    });
  }

  // ============================================
  // Import Workflows
  // ============================================

  /**
   * Import contacts from various sources
   */
  async importContacts(
    source: ImportSource,
    data: any[]
  ): Promise<ServiceResult<ImportResult>> {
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
          errors: [],
        };

        for (let i = 0; i < data.length; i++) {
          result.totalProcessed++;
          const row = data[i];

          // Wrap each contact import in its own transaction
          const importTransactionResult =
            await this.transactionManager.executeWithRetry(
              async (tx) => {
                // Parse contact data based on source type
                const contactData = await this.parseImportData(row, source);

                // Check for duplicates using KG SearchService
                const duplicateCheck = await this.searchService.findDuplicates({
                  entity_type: 'Contact',
                  properties: contactData,
                  similarity_threshold: 0.8,
                });
                if (!duplicateCheck.success) {
                  throw new Error(
                    duplicateCheck.error || 'Duplicate check failed'
                  );
                }

                const duplicateResult = {
                  hasDuplicates: (duplicateCheck.data || []).length > 0,
                  duplicates: (duplicateCheck.data || []).map((result) => ({
                    contact: result.entity,
                  })),
                };

                // Handle based on strategy
                if (duplicateResult.hasDuplicates) {
                  if (source.options?.mergeStrategy === 'skip') {
                    return { action: 'skip' };
                  } else if (source.options?.mergeStrategy === 'merge') {
                    const primaryId = duplicateResult.duplicates[0].contact.id;
                    // TODO: Implement proper KG merge
                    return {
                      action: 'merge',
                      contact: duplicateResult.duplicates[0].contact,
                    };
                  }
                }

                // Create new contact entity
                const createResult = await this.entityService.createEntity({
                  type: 'Contact',
                  data: contactData,
                });
                if (!createResult.success || !createResult.data) {
                  throw new Error(
                    createResult.error || 'Failed to create contact entity'
                  );
                }

                // Convert entity to Contact format for backward compatibility
                const contact = this.entityToContact(createResult.data);
                return { action: 'create', contact };
              },
              2, // maxRetries for imports
              `ContactImport-Row-${i + 1}`
            );

          if (importTransactionResult.success && importTransactionResult.data) {
            const { action, contact } = importTransactionResult.data;

            switch (action) {
              case 'skip':
                result.skipped++;
                break;
              case 'merge':
                result.merged++;
                if (contact) result.contacts.push(contact as Contact);
                break;
              case 'create':
                result.imported++;
                if (contact) result.contacts.push(contact as Contact);
                break;
            }
          } else {
            result.failed++;
            result.errors.push({
              row: i + 1,
              error: importTransactionResult.error || 'Transaction failed',
            });
          }
        }

        logger.info('Contact import completed', result);
        return ServiceResultBuilder.success(result);
      },
      createErrorContext('importContacts', 'ContactWorkflowOrchestrator', {
        source,
        dataCount: data.length,
      }),
      'Contact Import'
    );
  }

  /**
   * Process CSV import
   */
  async processCSVImport(
    csvData: string
  ): Promise<ServiceResult<ImportResult>> {
    return withServiceErrorHandling(
      async () => {
        const rows = this.parseCSV(csvData);
        if (rows.length === 0) {
          return ServiceResultBuilder.error('No data found in CSV');
        }

        const headers = rows[0];
        const data = rows.slice(1).map((row) => {
          const obj: any = {};
          headers.forEach((header, index) => {
            obj[header] = row[index];
          });
          return obj;
        });

        return this.importContacts({ type: 'csv', data: csvData }, data);
      },
      createErrorContext('processCSVImport', 'ContactWorkflowOrchestrator', {
        dataLength: csvData.length,
      }),
      'CSV Import'
    );
  }

  private parseCSV(csv: string): string[][] {
    const rows: string[][] = [];
    const lines = csv.split('\n');

    for (const line of lines) {
      if (line.trim()) {
        const row: string[] = [];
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

  private async parseImportData(
    row: any,
    source: ImportSource
  ): Promise<Partial<Contact>> {
    const mapping = source.options?.fieldMapping || {};

    switch (source.type) {
      case 'csv':
      case 'json':
        return {
          first_name:
            row[mapping.first_name || 'first_name'] || row.firstName || '',
          last_name:
            row[mapping.last_name || 'last_name'] || row.lastName || '',
          email: row[mapping.email || 'email'] || null,
          phone: row[mapping.phone || 'phone'] || null,
          company: row[mapping.company || 'company'] || null,
          job_title:
            row[mapping.job_title || 'job_title'] || row.jobTitle || null,
          notes: row[mapping.notes || 'notes'] || null,
        };

      case 'gmail':
        return {
          first_name: row.givenName || '',
          last_name: row.familyName || '',
          email: row.emailAddresses?.[0]?.value || null,
          phone: row.phoneNumbers?.[0]?.value || null,
          company: row.organizations?.[0]?.name || null,
          job_title: row.organizations?.[0]?.title || null,
        };

      case 'apple_contacts':
        return {
          first_name: row.firstName || '',
          last_name: row.lastName || '',
          email: row.emails?.[0] || null,
          phone: row.phones?.[0] || null,
          company: row.company || null,
          job_title: row.jobTitle || null,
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
  async executeBatchMergeWorkflow(
    primaryId: string,
    duplicateIds: string[]
  ): Promise<ServiceResult<Contact>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        let result = await this.entityService.getEntity(primaryId);
        if (!result.success || !result.data) {
          return ServiceResultBuilder.error('Primary contact entity not found');
        }

        let primaryContactEntity = result.data;
        let primaryContact = this.entityToContact(primaryContactEntity);

        // TODO: Implement KG-based batch contact merging
        // For now, just log the duplicate IDs that would be merged
        for (const duplicateId of duplicateIds) {
          logger.info('Would merge contact entity', {
            primaryId,
            duplicateId,
            note: 'KG merge logic not yet implemented',
          });
        }

        // Entity is already in KG, no sync needed

        return ServiceResultBuilder.success(primaryContact);
      },
      createErrorContext(
        'executeBatchMergeWorkflow',
        'ContactWorkflowOrchestrator',
        {
          primaryId,
          duplicateIds,
        }
      ),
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
        const extractionResult =
          await this.intelligence.extractCompany(contactId);
        if (!extractionResult.success) {
          return ServiceResultBuilder.success(null);
        }

        const extraction = extractionResult.data;
        if (!extraction || !extraction.company) {
          return ServiceResultBuilder.success(null);
        }

        // Update contact entity with company reference
        await this.entityService.updateEntity({
          id: contactId,
          data: {
            company_id: extraction.company.id,
            company: extraction.company.name,
          },
        });

        // Create employment relationship
        await this.relationshipService.linkContactToCompany(
          contactId,
          extraction.company.id,
          '' // Default empty title
        );

        return ServiceResultBuilder.success(extraction.company);
      },
      createErrorContext(
        'associateWithCompany',
        'ContactWorkflowOrchestrator',
        {
          contactId,
          companyHint,
        }
      ),
      'Company Association'
    );
  }

  /**
   * Search companies for workflow
   */
  async searchCompanies(
    query: string,
    limit: number = 10
  ): Promise<ServiceResult<Company[]>> {
    return withServiceErrorHandling(
      async () => {
        // Get all companies using SearchService
        const searchResult = await this.searchService.searchEntities({
          type: 'Company',
          limit: 1000,
        });
        if (!searchResult.success || !searchResult.data) {
          return ServiceResultBuilder.success([]);
        }

        const matchingCompanies = searchResult.data.filter((c: any) =>
          c.name?.toLowerCase().includes(query.toLowerCase())
        );

        // Convert entities to companies
        const companies = matchingCompanies
          .slice(0, limit)
          .map((entity: Entity) => ({
            id: entity.id,
            name: entity.name || '',
            website: entity.properties?.website || '',
            description: entity.properties?.description || '',
            created_at:
              entity.created_at?.toISOString() || new Date().toISOString(),
            updated_at:
              entity.updated_at?.toISOString() || new Date().toISOString(),
          }));

        return ServiceResultBuilder.success(companies);
      },
      createErrorContext('searchCompanies', 'ContactWorkflowOrchestrator', {
        query,
        limit,
      }),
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

    return errors.length > 0 ? { success: false, errors } : { success: true };
  }

  private async checkForDuplicatesKG(
    information: WorkflowStepData['information']
  ): Promise<ServiceResult<WorkflowResult>> {
    const contactData = {
      first_name: information?.firstName || '',
      last_name: information?.lastName || '',
      email: information?.emails?.[0]?.value || null,
    };

    const duplicateCheck = await this.searchService.findDuplicates({
      entity_type: 'Contact',
      properties: contactData,
      similarity_threshold: 0.8,
      max_results: 10,
    });

    if (!duplicateCheck.success) {
      return ServiceResultBuilder.error(
        duplicateCheck.error || 'Duplicate search failed'
      );
    }

    const duplicates = (duplicateCheck.data || []).map((result) => ({
      contact: this.entityToContact(result.entity),
      similarity: result.similarity || 0,
    }));

    // Return WorkflowResult with all required fields
    const result: WorkflowResult = {
      contactId: '', // No contact created yet
      isNewContact: false,
      relationshipIds: [],
      hasDuplicates: duplicates.length > 0,
      duplicates,
    };

    return ServiceResultBuilder.success(result);
  }

  private buildContactEntityData(
    information: WorkflowStepData['information'],
    companyId?: string
  ): Record<string, any> {
    if (!information) {
      throw new Error('Information is required to build contact data');
    }

    return {
      first_name: information.firstName,
      last_name: information.lastName,
      job_title: information.jobTitle || null,
      notes: information.notes || null,
      company_id: companyId || null,
      // Don't include email/phone in contact entity - they'll be separate entities
    };
  }

  private async createContactMethodEntities(
    contactId: string,
    information: WorkflowStepData['information']
  ): Promise<string[]> {
    const relationshipIds: string[] = [];

    if (!information) {
      return relationshipIds;
    }

    // Create email entities and relationships
    if (information.emails) {
      for (const email of information.emails) {
        // Create Email entity
        const emailEntityResult = await this.entityService.createEntity({
          type: 'Email',
          data: { address: email.value },
        });

        if (emailEntityResult.success && emailEntityResult.data) {
          // Create relationship
          const relationResult =
            await this.relationshipService.addEmailToContact(
              contactId,
              emailEntityResult.data.id,
              email.isPrimary || false
            );

          if (relationResult.success && relationResult.data) {
            relationshipIds.push(relationResult.data.id);
          }
        }
      }
    }

    // Create phone entities and relationships
    if (information.phones) {
      for (const phone of information.phones) {
        // Create Phone entity
        const phoneEntityResult = await this.entityService.createEntity({
          type: 'Phone',
          data: { number: phone.value },
        });

        if (phoneEntityResult.success && phoneEntityResult.data) {
          // Create relationship
          const relationResult =
            await this.relationshipService.addPhoneToContact(
              contactId,
              phoneEntityResult.data.id,
              phone.type || 'mobile'
            );

          if (relationResult.success && relationResult.data) {
            relationshipIds.push(relationResult.data.id);
          }
        }
      }
    }

    return relationshipIds;
  }

  private async updateContactMethodEntities(
    contactId: string,
    information: WorkflowStepData['information']
  ): Promise<void> {
    if (!information) {
      return;
    }

    // For simplicity, we'll just add new method entities
    // A more complete implementation would handle updates/deletes of existing entities
    await this.createContactMethodEntities(contactId, information);
  }

  private async resolveCompany(
    companyData: WorkflowStepData['company']
  ): Promise<ServiceResult<{ companyId: string; isNewCompany: boolean }>> {
    if (companyData?.company?.id) {
      return ServiceResultBuilder.success({
        companyId: companyData.company.id,
        isNewCompany: false,
      });
    }

    if (!companyData?.company?.name) {
      return ServiceResultBuilder.error('Company name is required');
    }

    // Search for existing company using EntityService
    const searchResult = await this.entityService.searchByName(
      companyData.company.name,
      'Company'
    );
    if (
      searchResult.success &&
      searchResult.data &&
      searchResult.data.length > 0
    ) {
      return ServiceResultBuilder.success({
        companyId: searchResult.data[0].id,
        isNewCompany: false,
      });
    }

    // Create new company entity
    const createResult = await this.entityService.createEntity({
      type: 'Company',
      data: {
        name: companyData.company.name,
        domain: companyData.company.domain,
        industry: companyData.company.industry,
        size: companyData.company.size,
        location: companyData.company.location,
      },
    });

    if (!createResult.success || !createResult.data) {
      return ServiceResultBuilder.error('Failed to create company entity');
    }

    return ServiceResultBuilder.success({
      companyId: createResult.data.id,
      isNewCompany: true,
    });
  }

  /**
   * Convert KG Entity to legacy Contact format for backward compatibility
   */
  private entityToContact(entity: any): Contact {
    return {
      id: entity.id,
      first_name: entity.properties.first_name || '',
      last_name: entity.properties.last_name || '',
      email: entity.properties.email || null,
      phone: entity.properties.phone || null,
      job_title: entity.properties.job_title || null,
      company: entity.properties.company || null,
      company_id: entity.properties.company_id || null,
      notes: entity.properties.notes || null,
      created_at: entity.created_at,
      updated_at: entity.updated_at,
      // Add other Contact fields as needed
    } as Contact;
  }

  private async enhanceContactInBackground(contactId: string): Promise<void> {
    setTimeout(async () => {
      try {
        await this.intelligence.enhanceContact(contactId);
        logger.debug('Contact enhanced in background', { contactId });
      } catch (error) {
        logger.warn('Failed to enhance contact in background', {
          contactId,
          error,
        });
      }
    }, 2000);
  }

  private async generateEmbeddingsInBackground(
    contactEntity: any
  ): Promise<void> {
    setTimeout(async () => {
      try {
        // Dynamically import to avoid startup dependency
        const { EmbeddingCoordinator } = await import(
          '../../electron/services/EmbeddingCoordinator'
        );
        // Convert entity to contact format for embedding processing
        const contact = this.entityToContact(contactEntity);
        await EmbeddingCoordinator.processContactIfNeeded(contact);
        logger.debug('Generated embeddings for contact entity', {
          contactId: contactEntity.id,
        });
      } catch (error) {
        logger.debug('Failed to generate embeddings for contact entity', {
          contactId: contactEntity.id,
          error,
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
