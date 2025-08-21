import { ServiceResult } from '../../types/services';
import { logger } from '../../utils/logger';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { ContactService } from '../ContactService';
import { CompanyService } from '../company/CompanyService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import { ContactDeduplicationService } from './ContactDeduplicationService';
import { ContactValidator } from './ContactValidator';
import { CompanyResolver } from './CompanyResolver';
import { UnifiedContactFormData } from '../../renderer/src/types/UnifiedContactModal';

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

export class ContactWorkflowOrchestrator {
  private contactValidator: ContactValidator;
  private companyResolver: CompanyResolver;

  constructor(
    private contactService: ContactService,
    private companyService: CompanyService,
    private knowledgeGraphService: KnowledgeGraphService,
    private deduplicationService?: ContactDeduplicationService
  ) {
    this.contactValidator = new ContactValidator();
    this.companyResolver = new CompanyResolver(companyService);
  }

  /**
   * Generate embeddings for a newly created contact
   */
  private async generateEmbeddingsForContact(contact: any): Promise<void> {
    try {
      // Dynamically import to avoid startup dependency
      const { EmbeddingCoordinator } = await import('../../electron/services/EmbeddingCoordinator');
      await EmbeddingCoordinator.processContactIfNeeded(contact);
      logger.debug('Generated embeddings for new contact', { contactId: contact.id });
    } catch (error) {
      logger.debug('Failed to generate embeddings for contact', {
        contactId: contact.id,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  /**
   * Execute the complete contact creation workflow
   */
  async executeCreateWorkflow(workflowData: WorkflowStepData): Promise<ServiceResult<WorkflowResult>> {
    logger.info('ContactWorkflowOrchestrator: Starting create workflow', { workflowData });

    try {
      // Phase 1: Pre-processing validation
      const validationResult = await this.contactValidator.validateWorkflowData(workflowData);
      if (!validationResult.success) {
        return ServiceResultBuilder.fromValidation(validationResult);
      }

      // Phase 2: Handle duplicates if detected
      if (workflowData.deduplication?.hasDuplicates && workflowData.deduplication.action === 'merge') {
        return await this.executeMergeWorkflow(workflowData);
      }

      // Phase 3: Create/resolve company
      let companyId: string | undefined;
      let isNewCompany = false;

      if (workflowData.company && !workflowData.company.skipCompany) {
        const companyResult = await this.companyResolver.resolveCompany(workflowData.company);
        if (!companyResult.success) {
          return {
            success: false,
            error: companyResult.error
          };
        }
        companyId = companyResult.data!.companyId;
        isNewCompany = companyResult.data!.isNewCompany;
      }

      // Phase 4: Create contact
      const contactResult = await this.createContact(workflowData.information!, companyId);
      if (!contactResult.success) {
        return {
          success: false,
          error: contactResult.error
        };
      }

      const contactId = contactResult.data!.id;

      // Phase 5: Post-processing - Create employment relationships
      const relationshipIds: string[] = [];
      if (companyId && workflowData.company?.employment) {
        const relationshipResult = await this.createEmploymentRelationship(
          contactId,
          companyId,
          workflowData.company.employment
        );
        if (relationshipResult.success && relationshipResult.data) {
          relationshipIds.push(relationshipResult.data.relationshipId);
        } else {
          logger.warn('ContactWorkflowOrchestrator: Failed to create employment relationship', {
            error: relationshipResult.error
          });
        }
      }

      logger.info('ContactWorkflowOrchestrator: Workflow completed successfully', {
        contactId,
        companyId,
        isNewCompany,
        relationshipCount: relationshipIds.length
      });

      const result: WorkflowResult = {
        contactId,
        isNewContact: true,
        relationshipIds
      };
      
      if (companyId !== undefined) {
        result.companyId = companyId;
        result.isNewCompany = isNewCompany;
      }
      
      return ServiceResultBuilder.success(result);

    } catch (error: any) {
      logger.error('ContactWorkflowOrchestrator: Workflow execution failed', { error });
      return ServiceResultBuilder.fromError(error, 'Workflow execution failed');
    }
  }

  /**
   * Execute update workflow (simpler, only information updates)
   */
  async executeUpdateWorkflow(contactId: string, informationData: WorkflowStepData['information']): Promise<ServiceResult<WorkflowResult>> {
    logger.info('ContactWorkflowOrchestrator: Starting update workflow', { contactId, informationData });

    try {
      const updateResult = await this.contactService.updateContact(contactId, {
        first_name: informationData!.firstName,
        last_name: informationData!.lastName,
        job_title: informationData!.jobTitle,
        notes: informationData!.notes
      });
      
      // TODO: Handle emails and phones updates through ContactMethodService
      // For now, we'll only update the core contact fields

      if (!updateResult) {
        return ServiceResultBuilder.error('Failed to update contact');
      }

      return ServiceResultBuilder.success({
        contactId,
        isNewContact: false,
        relationshipIds: []
      });

    } catch (error: any) {
      logger.error('ContactWorkflowOrchestrator: Update workflow failed', { error });
      return ServiceResultBuilder.fromError(error, 'Update workflow failed');
    }
  }

  /**
   * Check for duplicate contacts
   */
  async checkDuplicates(contactData: {
    firstName: string;
    lastName: string;
    emails: string[];
    phones: string[];
  }): Promise<ServiceResult<{ hasDuplicates: boolean; confidence: number; possibleDuplicates: any[] }>> {
    logger.debug('ContactWorkflowOrchestrator: Checking for duplicates', { contactData });

    try {
      if (this.deduplicationService) {
        // Use dedicated deduplication service if available
        const formData: UnifiedContactFormData = {
          firstName: contactData.firstName,
          lastName: contactData.lastName,
          emails: contactData.emails.map((email, index) => ({ id: `email-${index}`, value: email, isPrimary: index === 0 })),
          phones: contactData.phones.map((phone, index) => ({ id: `phone-${index}`, value: phone, isPrimary: index === 0, type: 'work' })),
          addresses: [],
          meetingIds: [],
          company: '',
          jobTitle: '',
          notes: '',
          linkedinUrl: ''
        };
        
        const result = await this.deduplicationService.checkForDuplicates(formData);
        return {
          success: true,
          data: {
            hasDuplicates: result.hasDuplicates,
            confidence: result.confidence || 0,
            possibleDuplicates: result.possibleDuplicates || []
          }
        };
      } else {
        // Fallback to simple ContactService approach
        // Check if ContactService has a method that accepts contact data
        let duplicates: any[];
        
        // For the workflow orchestrator, we'll use a custom approach
        if (typeof (this.contactService as any).findDuplicatesForData === 'function') {
          duplicates = await (this.contactService as any).findDuplicatesForData(contactData);
        } else {
          // Get all contacts and do manual matching as fallback
          const allContactsResult = await this.contactService.getAll();
          if (!allContactsResult.success || !allContactsResult.data) {
            logger.warn('Failed to get all contacts for duplicate checking', { error: allContactsResult.error });
            duplicates = [];
          } else {
            const allContacts = allContactsResult.data;
            duplicates = allContacts.filter((contact: any) => {
            // Name similarity matching (exact or similar)
            const firstName1 = contact.first_name?.toLowerCase() || '';
            const lastName1 = contact.last_name?.toLowerCase() || '';
            const firstName2 = contactData.firstName.toLowerCase();
            const lastName2 = contactData.lastName.toLowerCase();
            
            // Exact name match
            const exactNameMatch = firstName1 === firstName2 && lastName1 === lastName2;
            
            // Similar name match (allowing for typos/variations)
            const similarNameMatch = lastName1 === lastName2 && 
              (firstName1 === firstName2 || 
               Math.abs(firstName1.length - firstName2.length) <= 1 && 
               (firstName1.includes(firstName2.substring(0, 3)) || firstName2.includes(firstName1.substring(0, 3))));
            
            // Email match
            const emailMatch = contactData.emails.some(email => 
              contact.email?.toLowerCase() === email.toLowerCase() ||
              (contact.emails && contact.emails.some((ce: any) => ce.email?.toLowerCase() === email.toLowerCase()))
            );
            
            return exactNameMatch || similarNameMatch || emailMatch;
          }).map((contact: any) => ({
            ...contact,
            confidence: 85 // Default confidence for name/email matches
          }));
          }
        }
        
        if (!Array.isArray(duplicates)) {
          throw new Error('Expected array from findDuplicates but got: ' + typeof duplicates);
        }
        
        return {
          success: true,
          data: {
            hasDuplicates: duplicates.length > 0,
            confidence: duplicates.length > 0 ? Math.max(...duplicates.map((d: any) => d.confidence || 0)) : 0,
            possibleDuplicates: duplicates
          }
        };
      }

    } catch (error: any) {
      logger.error('ContactWorkflowOrchestrator: Duplicate check failed', { error });
      return {
        success: false,
        error: error.message || 'Duplicate check failed'
      };
    }
  }

  /**
   * Search companies by query
   */
  async searchCompanies(query: string, limit = 10): Promise<ServiceResult<any[]>> {
    return this.companyResolver.searchCompanies(query, limit);
  }

  // Private helper methods


  private async executeMergeWorkflow(workflowData: WorkflowStepData): Promise<ServiceResult<WorkflowResult>> {
    const existingContactId = workflowData.deduplication!.contactId!;
    
    logger.info('ContactWorkflowOrchestrator: Executing merge workflow', { existingContactId });

    try {
      // Update existing contact with new information
      const updateResult = await this.contactService.updateContact(existingContactId, {
        first_name: workflowData.information!.firstName,
        last_name: workflowData.information!.lastName,
        job_title: workflowData.information!.jobTitle,
        notes: workflowData.information!.notes
      });
      
      // TODO: Handle emails and phones updates through ContactMethodService
      // For now, we'll only update the core contact fields

      if (!updateResult) {
        return {
          success: false,
          error: 'Failed to update contact'
        };
      }

      return {
        success: true,
        data: {
          contactId: existingContactId,
          isNewContact: false,
          relationshipIds: []
        }
      };

    } catch (error: any) {
      logger.error('ContactWorkflowOrchestrator: Merge workflow failed', { error });
      return {
        success: false,
        error: error.message || 'Merge workflow failed'
      };
    }
  }


  private async createContact(informationData: NonNullable<WorkflowStepData['information']>, _companyId?: string): Promise<ServiceResult<{ id: string }>> {
    try {
      const result = await this.contactService.createContact({
        first_name: informationData.firstName,
        last_name: informationData.lastName,
        job_title: informationData.jobTitle,
        notes: informationData.notes,
        emails: informationData.emails || [],
        phones: informationData.phones || []
      });

      if (result) {
        logger.info('ContactWorkflowOrchestrator: Contact created successfully', { 
          contactId: result.id,
          name: `${informationData.firstName} ${informationData.lastName}`
        });

        // Generate embeddings for the new contact asynchronously
        this.generateEmbeddingsForContact(result).catch(error => {
          logger.debug('Failed to generate embeddings for new contact (non-fatal)', {
            contactId: result.id,
            error: error instanceof Error ? error.message : String(error)
          });
        });

        return {
          success: true,
          data: { id: result.id }
        };
      } else {
        logger.error('ContactWorkflowOrchestrator: Contact creation returned null', { 
          inputData: {
            firstName: informationData.firstName,
            lastName: informationData.lastName,
            emailCount: informationData.emails?.length || 0,
            phoneCount: informationData.phones?.length || 0
          }
        });
        return {
          success: false,
          error: 'Failed to create contact - ContactService returned null'
        };
      }

    } catch (error: any) {
      logger.error('ContactWorkflowOrchestrator: Contact creation failed with exception', { 
        error: error.message || 'Unknown error',
        stack: error.stack,
        inputData: {
          firstName: informationData.firstName,
          lastName: informationData.lastName,
          emailCount: informationData.emails?.length || 0,
          phoneCount: informationData.phones?.length || 0
        }
      });
      return {
        success: false,
        error: error.message || 'Contact creation failed'
      };
    }
  }

  private async createEmploymentRelationship(
    contactId: string,
    companyId: string,
    employment: NonNullable<WorkflowStepData['company']>['employment']
  ): Promise<ServiceResult<{ relationshipId: string }>> {
    if (!employment) {
      return {
        success: false,
        error: 'Employment data is required'
      };
    }

    try {
      // Create employment relationship in knowledge graph
      const relationshipResult = await this.knowledgeGraphService.createRelation({
        from_entity_id: contactId,
        to_entity_id: companyId,
        relation_type: 'EMPLOYMENT',
        start_date: employment.startDate,
        end_date: employment.endDate,
        is_bidirectional: false,
        confidence_score: 95
      });

      if (relationshipResult.success && relationshipResult.data) {
        return {
          success: true,
          data: { relationshipId: relationshipResult.data.id }
        };
      } else {
        return {
          success: false,
          error: relationshipResult.error || 'Failed to create relationship'
        };
      }

    } catch (error: any) {
      logger.error('ContactWorkflowOrchestrator: Employment relationship creation failed', { error });
      return {
        success: false,
        error: error.message || 'Employment relationship creation failed'
      };
    }
  }
}