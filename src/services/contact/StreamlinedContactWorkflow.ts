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

  constructor(
    private contactService: ContactService,
    private companyService: CompanyService,
    private knowledgeGraphService: KnowledgeGraphService,
    private deduplicationService?: ContactDeduplicationService
  ) {
    this.validator = new ContactValidator();
    this.companyResolver = new CompanyResolver(companyService);
    this.employmentManager = new EmploymentRelationshipManager(knowledgeGraphService);
    this.mergeProcessor = new ContactMergeProcessor(contactService);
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
      if (!options.skipDuplicateCheck) {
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

      // Phase 3: Extract/resolve company
      let companyResult: any = null;
      if (!options.skipCompanyExtraction) {
        // Auto-extract company from email if no company provided
        if (!contactData.company && contactData.emails?.length) {
          const primaryEmail = contactData.emails.find(e => e.isPrimary) || contactData.emails[0];
          if (primaryEmail?.value) {
            const suggestionResult = await this.companyResolver.suggestCompanyFromEmail(primaryEmail.value);
            if (suggestionResult.success && suggestionResult.data) {
              contactData.company = suggestionResult.data.name;
              logger.info('StreamlinedContactWorkflow: Auto-extracted company from email', {
                email: primaryEmail.value,
                company: suggestionResult.data.name
              });
            }
          }
        }
        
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
    if (!this.deduplicationService) {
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
}