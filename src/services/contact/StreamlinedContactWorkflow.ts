import { ServiceResult } from '../../types/services';
import { logger } from '../../utils/logger';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { ContactService } from '../ContactService';
import { CompanyService } from '../company/CompanyService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import { ContactDeduplicationService } from './ContactDeduplicationService';
import { ContactValidator } from './ContactValidator';
import { CompanyResolver } from './CompanyResolver';
import { EmploymentRelationshipManager } from './EmploymentRelationshipManager';
import { DuplicateDecisionEngine } from './DuplicateDecisionEngine';
import { ContactMergeProcessor } from './ContactMergeProcessor';
import { CompanyExtractionService } from '../company/CompanyExtractionService';

// Re-export types from the original file for compatibility
export interface StreamlinedContactData {
  firstName: string;
  lastName: string;
  jobTitle?: string;
  company?: string;
  notes?: string;
  emails?: Array<{ value: string; isPrimary?: boolean }>;
  phones?: Array<{ value: string; isPrimary?: boolean; type?: string }>;
  linkedinUrl?: string;
  meetingIds?: Array<{ meetingId: string; platform: string; isPrimary?: boolean }>;
}

export interface WorkflowOptions {
  skipDuplicateCheck?: boolean;
  skipCompanyExtraction?: boolean;
  backgroundMode?: boolean;
  createMissingCompanies?: boolean;
  showConfirmation?: boolean;
  confirmationTimeout?: number;
  duplicateThreshold?: number;
  autoMergeThreshold?: number;
}

export interface WorkflowResult {
  success: boolean;
  contactId: string;
  isNewContact: boolean;
  companyId?: string;
  isNewCompany?: boolean;
  duplicateAction?: 'none' | 'merged' | 'skipped';
  companyAction?: 'none' | 'created' | 'linked' | 'skipped';
  requiresConfirmation?: boolean;
  confirmationData?: {
    duplicates?: Array<{ id: string; name: string; confidence: number }>;
    companyCreated?: { id: string; name: string };
    companyExtraction?: {
      extractedCompanies: Array<{
        id?: string;
        name: string;
        domain?: string;
        confidence: number;
        source: 'domain' | 'signature' | 'ai_inference';
        isExisting: boolean;
      }>;
      selectedCompany?: {
        id?: string;
        name: string;
        isNew: boolean;
      };
    };
  };
}

/**
 * Simplified streamlined contact workflow orchestrator
 * Coordinates between specialized services for clean separation of concerns
 */
export class StreamlinedContactWorkflow {
  private validator: ContactValidator;
  private companyResolver: CompanyResolver;
  private employmentManager: EmploymentRelationshipManager;
  private mergeProcessor: ContactMergeProcessor;
  private companyExtractionService?: CompanyExtractionService;

  constructor(
    private contactService: ContactService,
    private companyService: CompanyService,
    private knowledgeGraphService: KnowledgeGraphService,
    private deduplicationService?: ContactDeduplicationService,
    companyExtractionService?: CompanyExtractionService
  ) {
    this.validator = new ContactValidator();
    this.companyResolver = new CompanyResolver(companyService);
    this.employmentManager = new EmploymentRelationshipManager(knowledgeGraphService);
    this.mergeProcessor = new ContactMergeProcessor(contactService);
    this.companyExtractionService = companyExtractionService;
  }

  /**
   * Main entry point: Process contact with streamlined workflow
   */
  async processContact(
    contactData: StreamlinedContactData, 
    options: WorkflowOptions = {}
  ): Promise<ServiceResult<WorkflowResult>> {
    logger.info('StreamlinedContactWorkflow: Starting contact processing', { 
      contactName: `${contactData.firstName} ${contactData.lastName}`,
      options 
    });

    try {
      // Phase 1: Validate input data
      const validationResult = await this.validateContactData(contactData);
      if (!validationResult.success) {
        return ServiceResultBuilder.error<WorkflowResult>(validationResult.error || 'Validation failed');
      }

      // Phase 2: Check for duplicates
      let duplicateResult: any = null;
      logger.debug('STREAMLINED_WORKFLOW: Phase 2 - Duplicate check decision', {
        skipDuplicateCheck: options.skipDuplicateCheck,
        willCheckDuplicates: !options.skipDuplicateCheck
      });

      if (!options.skipDuplicateCheck) {
        logger.debug('STREAMLINED_WORKFLOW: Calling checkDuplicates method');
        duplicateResult = await this.checkDuplicates(contactData);
        
        if (duplicateResult?.success && duplicateResult.data?.hasDuplicates) {
          const action = DuplicateDecisionEngine.decideDuplicateAction(duplicateResult.data, options);
          
          if (action === 'merge') {
            return await this.mergeProcessor.executeMergeWorkflow(contactData, duplicateResult.data, options);
          } else if (action === 'confirm' && !options.backgroundMode) {
            // Return for user confirmation with formatted duplicate details
            const duplicatesWithDetails = DuplicateDecisionEngine.formatDuplicatesForUI(
              duplicateResult.data?.possibleDuplicates || []
            );
            
            return ServiceResultBuilder.success({
              success: true,
              contactId: '',
              isNewContact: false,
              requiresConfirmation: true,
              confirmationData: {
                duplicates: duplicatesWithDetails,
                newContactData: contactData
              }
            });
          }
        }
      }

      // Phase 3: Enhanced company auto-extraction with confirmation
      let companyResult: any = null;
      let companyExtractionData: any = null;

      if (!options.skipCompanyExtraction) {
        // Enhanced auto-extraction from contact methods (email/phone)
        if (!contactData.company && contactData.emails?.length) {
          const primaryEmail = contactData.emails.find(e => e.isPrimary) || contactData.emails[0];
          if (primaryEmail?.value && this.companyExtractionService) {
            logger.info('StreamlinedContactWorkflow: Starting enhanced company auto-extraction', {
              email: primaryEmail.value
            });

            // Use CompanyExtractionService for comprehensive extraction
            const extractionResult = await this.companyExtractionService.extractFromEmail(primaryEmail.value);

            if (extractionResult.success && extractionResult.data) {
              const extractedCompany = extractionResult.data;

              // Check if we need user confirmation for company creation
              if (!options.backgroundMode && extractedCompany && !extractedCompany.id) {
                // Company extracted but doesn't exist - require confirmation for creation
                companyExtractionData = {
                  extractedCompanies: [{
                    name: extractedCompany.name,
                    domain: extractedCompany.domain,
                    confidence: extractedCompany.confidence_score || 0.8,
                    source: 'domain' as const,
                    isExisting: false
                  }]
                };

                return ServiceResultBuilder.success({
                  success: true,
                  contactId: '',
                  isNewContact: false,
                  requiresConfirmation: true,
                  confirmationData: {
                    companyExtraction: companyExtractionData,
                    newContactData: contactData
                  }
                });
              } else if (extractedCompany) {
                // Company exists or we're in background mode - proceed automatically
                contactData.company = extractedCompany.name;
                logger.info('StreamlinedContactWorkflow: Auto-extracted existing company', {
                  email: primaryEmail.value,
                  company: extractedCompany.name,
                  companyId: extractedCompany.id
                });
              }
            } else {
              // Fall back to basic domain suggestion
              const suggestionResult = await this.companyResolver.suggestCompanyFromEmail(primaryEmail.value);
              if (suggestionResult.success && suggestionResult.data) {
                contactData.company = suggestionResult.data.name;
                logger.info('StreamlinedContactWorkflow: Fallback company suggestion used', {
                  email: primaryEmail.value,
                  company: suggestionResult.data.name
                });
              }
            }
          }
        }

        // Resolve company if we have one (either provided or extracted)
        if (contactData.company) {
          companyResult = await this.extractCompany(contactData, options);
        }
      }

      // Phase 4: Create contact
      const createResult = await this.createContactInKG(contactData);
      if (!createResult.success) {
        return ServiceResultBuilder.error<WorkflowResult>(createResult.error || 'Failed to create contact');
      }

      // Phase 5: Create employment relationships
      const relationshipIds: string[] = [];
      if (companyResult?.success && companyResult.data?.companyId && createResult.data?.id) {
        const relationshipResult = await this.employmentManager.createEmploymentRelationship(
          createResult.data.id,
          companyResult.data.companyId,
          contactData.jobTitle || 'Unknown'
        );
        if (relationshipResult.success && relationshipResult.data?.relationshipId) {
          relationshipIds.push(relationshipResult.data.relationshipId);
        }
      }

      logger.info('StreamlinedContactWorkflow: Contact processing completed', {
        contactId: createResult.data?.id,
        companyProcessed: !!(companyResult?.success && companyResult.data?.companyId),
        relationshipsCreated: relationshipIds.length
      });

      return ServiceResultBuilder.success({
        success: true,
        contactId: createResult.data?.id || '',
        isNewContact: true,
        companyId: companyResult?.success ? companyResult.data?.companyId : undefined,
        isNewCompany: companyResult?.success ? (companyResult.data?.isNewCompany || false) : false,
        duplicateAction: (duplicateResult?.success && duplicateResult.data?.hasDuplicates) ? 'skipped' : 'none',
        companyAction: companyResult?.success ? (companyResult.data?.isNewCompany ? 'created' : 'linked') : 'none'
      });

    } catch (error: any) {
      logger.error('StreamlinedContactWorkflow: Processing failed', { error });
      return ServiceResultBuilder.fromError(error, 'Contact processing failed');
    }
  }

  /**
   * Background processing with automatic decisions
   */
  async processContactBackground(
    contactData: StreamlinedContactData,
    options: Partial<WorkflowOptions> = {}
  ): Promise<ServiceResult<WorkflowResult>> {
    const backgroundOptions: WorkflowOptions = {
      backgroundMode: true,
      createMissingCompanies: true,
      ...options
    };

    return await this.processContact(contactData, backgroundOptions);
  }

  // Private helper methods (simplified)

  private async validateContactData(contactData: StreamlinedContactData): Promise<ServiceResult<void>> {
    // Convert to format expected by ContactValidator
    const workflowData = {
      information: {
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails || [],
        phones: contactData.phones || []
      }
    };
    
    return this.validator.validateWorkflowData(workflowData);
  }

  private async checkDuplicates(contactData: StreamlinedContactData) {
    logger.debug('STREAMLINED_WORKFLOW: Starting duplicate check', {
      contactName: `${contactData.firstName} ${contactData.lastName}`,
      hasDeduplicationService: !!this.deduplicationService
    });

    if (!this.deduplicationService) {
      logger.debug('STREAMLINED_WORKFLOW: No deduplication service, using basic check');
      return await this.basicDuplicateCheck(contactData);
    }

    try {
      const formData = {
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: (contactData.emails || []).map((email, index) => ({
          id: `email-${index}`,
          value: email.value,
          isPrimary: email.isPrimary || false
        })),
        phones: (contactData.phones || []).map((phone, index) => ({
          id: `phone-${index}`,
          value: phone.value,
          isPrimary: phone.isPrimary || false
        })),
        addresses: [],
        meetingIds: (contactData.meetingIds || []).map((meeting, index) => ({
          id: `meeting-${index}`,
          platform: meeting.platform as 'zoom' | 'google-meet' | 'teams' | 'webex' | 'other',
          meetingId: meeting.meetingId,
          isPrimary: meeting.isPrimary || false
        })),
        company: contactData.company || '',
        jobTitle: contactData.jobTitle || '',
        notes: contactData.notes || '',
        linkedinUrl: contactData.linkedinUrl || ''
      };

      const result = await this.deduplicationService.checkForDuplicates(formData);

      logger.debug('STREAMLINED_WORKFLOW: Deduplication result', {
        hasDuplicates: result.hasDuplicates,
        confidence: result.confidence,
        duplicatesCount: result.possibleDuplicates?.length || 0,
        reasoning: result.reasoning
      });

      return ServiceResultBuilder.success({
        hasDuplicates: result.hasDuplicates,
        confidence: result.confidence || 0,
        possibleDuplicates: result.possibleDuplicates || []
      });

    } catch (error: any) {
      logger.error('StreamlinedContactWorkflow: Duplicate check failed', { error });
      return ServiceResultBuilder.success({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });
    }
  }

  private async basicDuplicateCheck(contactData: StreamlinedContactData) {
    // Fallback duplicate check implementation
    try {
      const allContactsResult = await this.contactService.getAll();
      if (!allContactsResult.success || !allContactsResult.data) {
        return ServiceResultBuilder.success({
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: []
        });
      }

      const duplicates = allContactsResult.data.filter((contact: any) => {
        const firstName1 = contact.first_name?.toLowerCase() || '';
        const lastName1 = contact.last_name?.toLowerCase() || '';
        const firstName2 = contactData.firstName.toLowerCase();
        const lastName2 = contactData.lastName.toLowerCase();
        
        const exactNameMatch = firstName1 === firstName2 && lastName1 === lastName2;
        const emailMatch = contactData.emails?.some(email => 
          contact.email?.toLowerCase() === email.value.toLowerCase()
        ) || false;
        
        return exactNameMatch || emailMatch;
      });

      return ServiceResultBuilder.success({
        hasDuplicates: duplicates.length > 0,
        confidence: duplicates.length > 0 ? 85 : 0,
        possibleDuplicates: duplicates.map((d: any) => ({ ...d, confidence: 85 }))
      });

    } catch (error: any) {
      logger.error('StreamlinedContactWorkflow: Basic duplicate check failed', { error });
      return ServiceResultBuilder.success({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });
    }
  }

  private async extractCompany(contactData: StreamlinedContactData, options: WorkflowOptions) {
    if (!contactData.company?.trim()) {
      return ServiceResultBuilder.success({ companyId: '', isNewCompany: false });
    }

    try {
      const companyResult = await this.companyResolver.resolveCompany({
        company: { name: contactData.company },
        employment: contactData.jobTitle ? {
          title: contactData.jobTitle,
          isCurrent: true
        } : undefined,
        isNewCompany: options.createMissingCompanies
      });

      return companyResult;

    } catch (error: any) {
      logger.error('StreamlinedContactWorkflow: Company extraction failed', { error });
      return ServiceResultBuilder.error('Failed to extract company information');
    }
  }

  private async createContactInKG(contactData: StreamlinedContactData): Promise<ServiceResult<{ id: string }>> {
    try {
      const result = await this.contactService.createContact({
        first_name: contactData.firstName,
        last_name: contactData.lastName,
        job_title: contactData.jobTitle,
        company: contactData.company,
        notes: contactData.notes,
        linkedin: contactData.linkedinUrl,
        emails: contactData.emails || [],
        phones: contactData.phones || []
      });

      if (result?.id) {
        logger.info('StreamlinedContactWorkflow: Contact created in KG', { contactId: result.id });
        
        // Generate embeddings asynchronously (non-blocking)
        this.generateEmbeddingsAsync(result).catch(error => {
          logger.debug('Failed to generate embeddings (non-fatal)', { 
            contactId: result.id, 
            error: error.message 
          });
        });

        return ServiceResultBuilder.success({ id: result.id });
      }

      return ServiceResultBuilder.error('Contact creation failed - no ID returned');

    } catch (error: any) {
      logger.error('StreamlinedContactWorkflow: Contact creation failed', { error });
      return ServiceResultBuilder.fromError(error, 'Contact creation failed');
    }
  }

  private async generateEmbeddingsAsync(contact: any): Promise<void> {
    try {
      const { EmbeddingCoordinator } = await import('../../electron/services/EmbeddingCoordinator');
      await EmbeddingCoordinator.processContactIfNeeded(contact);
    } catch (error) {
      logger.debug('Embedding generation failed (non-fatal)', { error });
    }
  }

  /**
   * Process contact with company confirmation
   * Called after user confirms company creation/selection
   */
  async processContactWithCompanyConfirmation(
    contactData: StreamlinedContactData,
    companyDecision: {
      action: 'create' | 'select' | 'skip';
      companyId?: string;
      companyName?: string;
    },
    options: WorkflowOptions = {}
  ): Promise<ServiceResult<WorkflowResult>> {
    logger.info('StreamlinedContactWorkflow: Processing contact with company confirmation', {
      contactName: `${contactData.firstName} ${contactData.lastName}`,
      companyAction: companyDecision.action,
      companyName: companyDecision.companyName
    });

    try {
      // Apply company decision to contact data
      if (companyDecision.action === 'create' && companyDecision.companyName) {
        contactData.company = companyDecision.companyName;
      } else if (companyDecision.action === 'select' && companyDecision.companyId) {
        // Find existing company and set name
        const companyResult = await this.companyService.getById(companyDecision.companyId);
        if (companyResult.success && companyResult.data) {
          contactData.company = companyResult.data.name;
        }
      } else if (companyDecision.action === 'skip') {
        contactData.company = undefined;
      }

      // Process contact with updated company information
      const updatedOptions = {
        ...options,
        skipDuplicateCheck: true, // Skip duplicate check since we already handled it
        createMissingCompanies: companyDecision.action === 'create'
      };

      return await this.processContact(contactData, updatedOptions);

    } catch (error: any) {
      logger.error('StreamlinedContactWorkflow: Company confirmation processing failed', { error });
      return ServiceResultBuilder.fromError(error, 'Company confirmation processing failed');
    }
  }

  /**
   * Get company suggestions for contact data
   * Used for showing available companies during confirmation
   */
  async getCompanySuggestions(
    contactData: StreamlinedContactData,
    limit = 5
  ): Promise<ServiceResult<Array<{ id: string; name: string; domain?: string }>>> {
    try {
      if (!contactData.emails?.length) {
        return ServiceResultBuilder.success([]);
      }

      const primaryEmail = contactData.emails.find(e => e.isPrimary) || contactData.emails[0];
      const domain = primaryEmail.value.split('@')[1];

      // Search for companies by domain or similar names
      const searchResults = await this.companyResolver.searchCompanies(domain, limit);

      if (searchResults.success) {
        const suggestions = (searchResults.data || []).map(company => ({
          id: company.id,
          name: company.name,
          domain: company.domain
        }));

        logger.debug('StreamlinedContactWorkflow: Company suggestions retrieved', {
          domain,
          suggestionCount: suggestions.length
        });

        return ServiceResultBuilder.success(suggestions);
      }

      return ServiceResultBuilder.success([]);

    } catch (error: any) {
      logger.error('StreamlinedContactWorkflow: Failed to get company suggestions', { error });
      return ServiceResultBuilder.success([]); // Return empty array on error, don't fail
    }
  }
}