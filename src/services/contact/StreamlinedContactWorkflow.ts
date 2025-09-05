import { ServiceResult } from '../../types/services';
import { logger } from '../../utils/logger';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { ContactService } from '../ContactService';
import { CompanyService } from '../company/CompanyService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import { ContactDeduplicationService } from './ContactDeduplicationService';
import { ContactValidator } from './ContactValidator';
import { CompanyResolver } from './CompanyResolver';

export interface StreamlinedContactData {
  // Core required fields
  firstName: string;
  lastName: string;
  
  // Optional core fields
  jobTitle?: string;
  company?: string;
  notes?: string;
  
  // Contact methods
  emails?: Array<{ value: string; isPrimary?: boolean }>;
  phones?: Array<{ value: string; isPrimary?: boolean; type?: string }>;
  
  // LinkedIn/social
  linkedinUrl?: string;
  
  // Meeting context
  meetingIds?: Array<{ meetingId: string; platform: string; isPrimary?: boolean }>;
}

export interface WorkflowOptions {
  // Processing options
  skipDuplicateCheck?: boolean;
  skipCompanyExtraction?: boolean;
  backgroundMode?: boolean; // Skip UI, process automatically
  
  // Duplicate handling
  duplicateThreshold?: number; // 0-100, confidence threshold for duplicates
  autoMergeThreshold?: number; // 0-100, auto-merge if confidence above this
  
  // Company handling
  createMissingCompanies?: boolean;
  
  // UI options
  showConfirmation?: boolean; // Show confirmation popup in background mode
  confirmationTimeout?: number; // Auto-proceed after X seconds
}

export interface WorkflowResult {
  success: boolean;
  contactId: string;
  isNewContact: boolean;
  companyId?: string;
  isNewCompany?: boolean;
  
  // Processing details
  duplicateAction?: 'none' | 'merged' | 'skipped';
  companyAction?: 'none' | 'created' | 'linked' | 'skipped';
  
  // User interaction
  requiresConfirmation?: boolean;
  confirmationData?: {
    duplicates?: Array<{ id: string; name: string; confidence: number }>;
    companyCreated?: { id: string; name: string };
  };
}

export class StreamlinedContactWorkflow {
  private validator: ContactValidator;
  private companyResolver: CompanyResolver;

  constructor(
    private contactService: ContactService, // eslint-disable-line no-unused-vars
    private companyService: CompanyService,
    private knowledgeGraphService: KnowledgeGraphService, // eslint-disable-line no-unused-vars
    private deduplicationService?: ContactDeduplicationService // eslint-disable-line no-unused-vars
  ) {
    this.validator = new ContactValidator();
    this.companyResolver = new CompanyResolver(companyService);
  }

  /**
   * Main entry point: Process contact with streamlined workflow
   */
  // eslint-disable-next-line complexity
  async processContact(
    contactData: StreamlinedContactData, 
    options: WorkflowOptions = {}
  ): Promise<ServiceResult<WorkflowResult>> {
    logger.info('StreamlinedContactWorkflow: Starting contact processing', { 
      contactName: `${contactData.firstName} ${contactData.lastName}`,
      options 
    });

    try {
      // Phase 1: Validate input data (phones and emails)
      const validationResult = await this.validateContactData(contactData);
      if (!validationResult.success) {
        return ServiceResultBuilder.error<WorkflowResult>(validationResult.error || 'Validation failed');
      }

      // Phase 2: Check for duplicates (with vectorization)
      let duplicateResult: ServiceResult<{ hasDuplicates: boolean; confidence: number; possibleDuplicates: any[] }> | null = null;
      if (!options.skipDuplicateCheck) {
        duplicateResult = await this.checkDuplicates(contactData, options);
        
        // Handle duplicate based on confidence and options
        if (duplicateResult?.success && duplicateResult.data?.hasDuplicates) {
          const action = await this.decideDuplicateAction(duplicateResult.data, options);
          
          if (action === 'merge') {
            return await this.executeMergeWorkflow(contactData, duplicateResult.data, options);
          } else if (action === 'confirm' && !options.backgroundMode) {
            // Return for user confirmation with proper duplicate details
            // eslint-disable-next-line complexity
            const duplicatesWithDetails = duplicateResult.data?.possibleDuplicates?.map(dup => ({
              id: dup.id || dup.contact_id,
              name: `${dup.first_name || dup.firstName || ''} ${dup.last_name || dup.lastName || ''}`.trim(),
              confidence: dup.confidence || 85,
              email: dup.email || dup.emails?.[0]?.value || '',
              phone: dup.phone || dup.phones?.[0]?.value || '',
              company: dup.company || '',
              jobTitle: dup.job_title || dup.jobTitle || '',
              ...dup
            })) || [];
            
            return ServiceResultBuilder.success({
              success: true,
              contactId: '',
              isNewContact: false,
              requiresConfirmation: true,
              confirmationData: {
                duplicates: duplicatesWithDetails
              }
            });
          }
        }
      }

      // Phase 3: Extract/resolve company
      let companyResult: ServiceResult<{ companyId: string; isNewCompany: boolean }> | null = null;
      if (!options.skipCompanyExtraction && contactData.company) {
        companyResult = await this.extractCompany(contactData, options);
      }

      // Phase 4: Create contact through Knowledge Graph
      const createResult = await this.createContactInKG(contactData, companyResult?.data?.companyId);
      if (!createResult.success) {
        return ServiceResultBuilder.error<WorkflowResult>(createResult.error || 'Failed to create contact');
      }

      // Phase 5: Create relationships if company was processed
      const relationshipIds: string[] = [];
      if (companyResult?.success && companyResult.data?.companyId && createResult.data?.id) {
        const relationshipResult = await this.createEmploymentRelationship(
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
      showConfirmation: true,
      confirmationTimeout: 5000, // 5 second timeout
      duplicateThreshold: 85, // High confidence required
      autoMergeThreshold: 95, // Very high confidence for auto-merge
      createMissingCompanies: true,
      ...options
    };

    return await this.processContact(contactData, backgroundOptions);
  }

  // Private helper methods

  // eslint-disable-next-line complexity
  private async validateContactData(contactData: StreamlinedContactData): Promise<ServiceResult<void>> {
    // Required fields
    if (!contactData.firstName?.trim() || !contactData.lastName?.trim()) {
      return ServiceResultBuilder.error('First name and last name are required');
    }

    // Email validation
    if (contactData.emails?.length) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      for (const email of contactData.emails) {
        if (!emailRegex.test(email.value)) {
          return ServiceResultBuilder.error(`Invalid email format: ${email.value}`);
        }
      }
    }

    // Phone validation
    if (contactData.phones?.length) {
      const phoneRegex = /^[+]?[\d\s\-().]+$/;
      for (const phone of contactData.phones) {
        if (!phoneRegex.test(phone.value)) {
          return ServiceResultBuilder.error(`Invalid phone format: ${phone.value}`);
        }
        const digitsOnly = phone.value.replace(/\D/g, '');
        if (digitsOnly.length < 7) {
          return ServiceResultBuilder.error(`Phone number too short: ${phone.value}`);
        }
      }
    }

    return ServiceResultBuilder.success(undefined);
  }

  // eslint-disable-next-line complexity
  private async checkDuplicates(
    contactData: StreamlinedContactData, 
    options: WorkflowOptions // eslint-disable-line no-unused-vars
  ): Promise<ServiceResult<{ hasDuplicates: boolean; confidence: number; possibleDuplicates: any[] }>> {
    try {
      if (!this.deduplicationService) {
        // Fallback to simple name/email matching
        return await this.basicDuplicateCheck(contactData);
      }

      // Use vectorization-based deduplication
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
      // Don't fail the entire workflow for duplicate check errors
      return ServiceResultBuilder.success({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });
    }
  }

  private async basicDuplicateCheck(contactData: StreamlinedContactData): Promise<ServiceResult<any>> {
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
        // Name matching
        const firstName1 = contact.first_name?.toLowerCase() || '';
        const lastName1 = contact.last_name?.toLowerCase() || '';
        const firstName2 = contactData.firstName.toLowerCase();
        const lastName2 = contactData.lastName.toLowerCase();
        
        const exactNameMatch = firstName1 === firstName2 && lastName1 === lastName2;
        
        // Email matching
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

  private async decideDuplicateAction(
    duplicateResult: { hasDuplicates: boolean; confidence: number; possibleDuplicates: any[] },
    options: WorkflowOptions
  ): Promise<'proceed' | 'merge' | 'confirm'> {
    if (!duplicateResult.hasDuplicates || !duplicateResult.possibleDuplicates?.length) {
      return 'proceed';
    }

    const maxConfidence = Math.max(...duplicateResult.possibleDuplicates.map(d => d.confidence || 0));
    
    const threshold = options.duplicateThreshold || 85;
    const autoMergeThreshold = options.autoMergeThreshold || 95;
    
    logger.info('StreamlinedContactWorkflow: Deciding duplicate action', {
      hasDuplicates: duplicateResult.hasDuplicates,
      maxConfidence,
      duplicateThreshold: threshold,
      autoMergeThreshold,
      backgroundMode: options.backgroundMode || false
    });
    
    // Auto-merge if confidence is very high
    if (maxConfidence >= autoMergeThreshold) {
      logger.info('StreamlinedContactWorkflow: Auto-merging due to high confidence', { maxConfidence });
      return 'merge';
    }
    
    // Skip if confidence is below threshold
    if (maxConfidence < threshold) {
      logger.info('StreamlinedContactWorkflow: Proceeding - confidence below threshold', { maxConfidence, threshold });
      return 'proceed';
    }
    
    // Otherwise, require confirmation unless in background mode
    if (options.backgroundMode) {
      logger.info('StreamlinedContactWorkflow: Proceeding in background mode', { maxConfidence });
      return 'proceed';
    }
    
    logger.info('StreamlinedContactWorkflow: Requesting user confirmation for duplicates', { maxConfidence });
    return 'confirm';
  }

  private async extractCompany(
    contactData: StreamlinedContactData, 
    options: WorkflowOptions
  ): Promise<ServiceResult<{ companyId: string; isNewCompany: boolean }>> {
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

  private async createContactInKG(
    contactData: StreamlinedContactData, 
    companyId?: string // eslint-disable-line no-unused-vars
  ): Promise<ServiceResult<{ id: string }>> {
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

  private async createEmploymentRelationship(
    contactId: string,
    companyId: string,
    jobTitle: string
  ): Promise<ServiceResult<{ relationshipId: string }>> {
    try {
      const result = await this.knowledgeGraphService.createRelation({
        from_entity_id: contactId,
        to_entity_id: companyId,
        relation_type: 'EMPLOYMENT',
        is_bidirectional: false,
        confidence_score: 95,
        metadata: { title: jobTitle }
      });

      if (result.success && result.data?.id) {
        return ServiceResultBuilder.success({ relationshipId: result.data.id });
      }

      return ServiceResultBuilder.error('Failed to create employment relationship');

    } catch (error: any) {
      logger.error('StreamlinedContactWorkflow: Employment relationship creation failed', { error });
      return ServiceResultBuilder.fromError(error, 'Employment relationship creation failed');
    }
  }

  private async executeMergeWorkflow(
    contactData: StreamlinedContactData,
    duplicateResult: { possibleDuplicates: any[] },
    options: WorkflowOptions // eslint-disable-line no-unused-vars
  ): Promise<ServiceResult<WorkflowResult>> {
    // Find the highest confidence duplicate
    const bestMatch = duplicateResult.possibleDuplicates.reduce((best, current) => 
      (current.confidence || 0) > (best.confidence || 0) ? current : best
    );

    logger.info('StreamlinedContactWorkflow: Merging with existing contact', { 
      existingContactId: bestMatch.id,
      confidence: bestMatch.confidence 
    });

    try {
      // Update the existing contact with new information
      const updateResult = await this.contactService.updateContact(bestMatch.id, {
        first_name: contactData.firstName,
        last_name: contactData.lastName,
        job_title: contactData.jobTitle || bestMatch.job_title,
        company: contactData.company || bestMatch.company,
        notes: contactData.notes || bestMatch.notes,
        linkedin: contactData.linkedinUrl || bestMatch.linkedin
      });

      if (updateResult) {
        return ServiceResultBuilder.success({
          success: true,
          contactId: bestMatch.id,
          isNewContact: false,
          duplicateAction: 'merged'
        });
      }

      return ServiceResultBuilder.error('Failed to merge with existing contact');

    } catch (error: any) {
      logger.error('StreamlinedContactWorkflow: Merge workflow failed', { error });
      return ServiceResultBuilder.fromError(error, 'Merge workflow failed');
    }
  }

  private async generateEmbeddingsAsync(contact: any): Promise<void> {
    try {
      const { EmbeddingCoordinator } = await import('../../electron/services/EmbeddingCoordinator');
      await EmbeddingCoordinator.processContactIfNeeded(contact);
    } catch (error) {
      // Silently fail - embeddings are not critical
      logger.debug('Embedding generation failed (non-fatal)', { error });
    }
  }
}