import { ipcMain } from 'electron';
import { getServices } from '../serviceManager';
import { logger } from '../../utils/logger';
import { UnifiedHandlerFactory } from './UnifiedHandlerFactory';
import { StreamlinedContactWorkflow } from '../../services/contact/StreamlinedContactWorkflow';
import { getDeduplicationConfig } from '../../config/deduplication.config';

export function registerStreamlinedContactHandlers() {
  logger.info('Registering streamlined contact handlers');

  // Create streamlined contact workflow instance
  const createWorkflowInstance = (): StreamlinedContactWorkflow => {
    const services = getServices();
    const contactService = services.contactService;
    const companyService = services.companyService;
    const knowledgeGraphService = services.knowledgeGraphService;
    const deduplicationService = services.contactDeduplicationService;
    const companyExtractionService = services.companyExtractionService || null;

    if (!contactService || !companyService || !knowledgeGraphService) {
      throw new Error('Required core services not available for streamlined contact workflow');
    }

    // Deduplication and company extraction services are optional
    logger.debug('Creating StreamlinedContactWorkflow', {
      hasContactService: !!contactService,
      hasCompanyService: !!companyService,
      hasKnowledgeGraphService: !!knowledgeGraphService,
      hasDeduplicationService: !!deduplicationService,
      hasCompanyExtractionService: !!companyExtractionService
    });

    return new StreamlinedContactWorkflow(
      contactService as any,
      companyService as any,
      knowledgeGraphService as any,
      deduplicationService as any, // Can be undefined - workflow handles gracefully
      companyExtractionService as any // Can be undefined - workflow handles gracefully
    );
  };

  // Streamlined contact creation
  const streamlinedCreateEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact:streamlined:create',
    async ({ streamlinedData, workflowOptions = {} }) => {
      logger.debug('Handler: contact:streamlined:create', {
        contactName: `${streamlinedData.firstName} ${streamlinedData.lastName}`,
        options: workflowOptions
      });

      const workflow = createWorkflowInstance();
      
      if (workflowOptions.backgroundMode) {
        return workflow.processContactBackground(streamlinedData, workflowOptions);
      } else {
        return workflow.processContact(streamlinedData, workflowOptions);
      }
    },
    {
      context: 'Streamlined Contact Handler',
      operation: 'Create Contact (Streamlined)',
      requiredParams: ['streamlinedData']
    }
  );

  // Quick background creation (minimal UI)
  const quickCreateEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact:quick:create',
    async (contactData) => {
      logger.debug('Handler: contact:quick:create', { 
        contactName: `${contactData.firstName} ${contactData.lastName}`
      });

      const workflow = createWorkflowInstance();
      
      // Use background processing with smart defaults
      const config = getDeduplicationConfig();
      return workflow.processContactBackground(contactData, {
        backgroundMode: true,
        showConfirmation: true,
        confirmationTimeout: 3000,
        duplicateThreshold: Math.max(config.duplicateThreshold, 90), // High threshold for background
        autoMergeThreshold: config.autoMergeThreshold,
        createMissingCompanies: true
      });
    },
    {
      context: 'Quick Contact Handler',
      operation: 'Quick Create Contact',
      requiredParams: ['firstName', 'lastName']
    }
  );

  // Batch contact creation (for imports/integrations)
  const batchCreateEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact:batch:create',
    async ({ contacts, options = {} }) => {
      logger.debug('Handler: contact:batch:create', { 
        contactCount: contacts.length,
        options 
      });

      const workflow = createWorkflowInstance();
      const results: any[] = [];
      
      // Process contacts in batches to avoid overwhelming the system
      const batchSize = options.batchSize || 5;
      const config = getDeduplicationConfig();
      const defaultOptions = {
        backgroundMode: true,
        showConfirmation: false,
        duplicateThreshold: options.duplicateThreshold || config.duplicateThreshold,
        autoMergeThreshold: options.autoMergeThreshold || config.autoMergeThreshold,
        createMissingCompanies: options.createMissingCompanies ?? true,
        ...options
      };

      for (let i = 0; i < contacts.length; i += batchSize) {
        const batch = contacts.slice(i, i + batchSize);
        
        const batchPromises = batch.map(async (contactData: any, index: number) => {
          try {
            logger.debug('Processing batch contact', { 
              batchIndex: Math.floor(i / batchSize), 
              contactIndex: index,
              name: `${contactData.firstName} ${contactData.lastName}`
            });

            const result = await workflow.processContactBackground(contactData, defaultOptions);
            
            return {
              index: i + index,
              contactName: `${contactData.firstName} ${contactData.lastName}`,
              success: result.success,
              data: result.data,
              error: result.error
            };
          } catch (error: any) {
            logger.error('Batch contact processing failed', { 
              contactIndex: i + index,
              error: error.message 
            });
            
            return {
              index: i + index,
              contactName: `${contactData.firstName} ${contactData.lastName}`,
              success: false,
              error: error.message
            };
          }
        });

        const batchResults = await Promise.all(batchPromises);
        results.push(...batchResults);

        // Add small delay between batches to prevent overwhelming
        if (i + batchSize < contacts.length) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }

      const successCount = results.filter(r => r.success).length;
      const errorCount = results.length - successCount;

      logger.info('Batch contact creation completed', { 
        total: results.length,
        successful: successCount,
        errors: errorCount 
      });

      return {
        success: true,
        data: {
          results,
          summary: {
            total: results.length,
            successful: successCount,
            errors: errorCount,
            successRate: Math.round((successCount / results.length) * 100)
          }
        }
      };
    },
    {
      context: 'Batch Contact Handler',
      operation: 'Batch Create Contacts',
      requiredParams: ['contacts']
    }
  );

  // Validate contact data before processing
  const validateContactEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact:streamlined:validate',
    async (contactData) => {
      logger.debug('Handler: contact:streamlined:validate', { contactData });

      const workflow = createWorkflowInstance();
      
      // Perform validation without creating
      const validationErrors: Record<string, string> = {};

      // Required fields
      if (!contactData.firstName?.trim()) {
        validationErrors.firstName = 'First name is required';
      }
      if (!contactData.lastName?.trim()) {
        validationErrors.lastName = 'Last name is required';
      }

      // Email validation
      if (contactData.emails?.length) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        contactData.emails.forEach((email: any, index: number) => {
          if (!emailRegex.test(email.value)) {
            validationErrors[`email-${index}`] = 'Invalid email format';
          }
        });
      }

      // Phone validation
      if (contactData.phones?.length) {
        const phoneRegex = /^[\+]?[\d\s\-\(\)\.]+$/;
        contactData.phones.forEach((phone: any, index: number) => {
          if (!phoneRegex.test(phone.value)) {
            validationErrors[`phone-${index}`] = 'Invalid phone format';
          }
          const digitsOnly = phone.value.replace(/\D/g, '');
          if (digitsOnly.length < 7) {
            validationErrors[`phone-${index}`] = 'Phone number too short';
          }
        });
      }

      return {
        success: true,
        data: {
          isValid: Object.keys(validationErrors).length === 0,
          errors: validationErrors
        }
      };
    },
    {
      context: 'Contact Validation Handler',
      operation: 'Validate Contact Data',
      requiredParams: ['firstName', 'lastName']
    }
  );

  // Check for duplicates only (no creation)
  const checkDuplicatesEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact:streamlined:checkDuplicates',
    async (contactData) => {
      logger.debug('Handler: contact:streamlined:checkDuplicates', { contactData });

      const workflow = createWorkflowInstance();
      
      // Convert to format expected by deduplication service
      const duplicateCheckData = {
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails?.map((e: any) => e.value) || [],
        phones: contactData.phones?.map((p: any) => p.value) || []
      };

      // Use the workflow's duplicate check method
      try {
        const services = getServices();
        const deduplicationService = services.contactDeduplicationService;
        if (!deduplicationService) {
          throw new Error('Deduplication service not available');
        }
        
        const formData = {
          firstName: contactData.firstName,
          lastName: contactData.lastName,
          emails: contactData.emails || [],
          phones: contactData.phones || [],
          addresses: [],
          meetingIds: [],
          company: contactData.company || '',
          jobTitle: contactData.jobTitle || '',
          notes: contactData.notes || '',
          linkedinUrl: contactData.linkedinUrl || ''
        };
        
        const result = await deduplicationService.checkForDuplicates(formData);
        return {
          success: true,
          data: result
        };
      } catch (error: any) {
        logger.error('Duplicate check failed', { error });
        return {
          success: false,
          error: error.message
        };
      }
    },
    {
      context: 'Contact Duplicate Check Handler',
      operation: 'Check Contact Duplicates'
    }
  );

  // Company confirmation handlers
  const companyConfirmationEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact:streamlined:companyConfirmation',
    async ({ contactData, companyDecision, workflowOptions = {} }) => {
      logger.debug('Handler: contact:streamlined:companyConfirmation', {
        contactName: `${contactData.firstName} ${contactData.lastName}`,
        companyAction: companyDecision.action,
        companyName: companyDecision.companyName
      });

      const workflow = createWorkflowInstance();
      return workflow.processContactWithCompanyConfirmation(contactData, companyDecision, workflowOptions);
    },
    {
      context: 'Company Confirmation Handler',
      operation: 'Process Contact with Company Confirmation',
      requiredParams: ['contactData', 'companyDecision']
    }
  );

  const companySuggestionsEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact:streamlined:companySuggestions',
    async (contactData) => {
      logger.debug('Handler: contact:streamlined:companySuggestions', { contactData });

      const workflow = createWorkflowInstance();
      return workflow.getCompanySuggestions(contactData);
    },
    {
      context: 'Company Suggestions Handler',
      operation: 'Get Company Suggestions for Contact'
    }
  );

  logger.info('Streamlined contact handlers registered successfully', {
    handlers: [
      'contact:streamlined:create',
      'contact:quick:create',
      'contact:batch:create',
      'contact:streamlined:validate',
      'contact:streamlined:checkDuplicates',
      'contact:streamlined:companyConfirmation',
      'contact:streamlined:companySuggestions'
    ]
  });

  return [
    streamlinedCreateEvent,
    quickCreateEvent,
    batchCreateEvent,
    validateContactEvent,
    checkDuplicatesEvent,
    companyConfirmationEvent,
    companySuggestionsEvent
  ];
}