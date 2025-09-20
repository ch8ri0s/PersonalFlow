import { IpcMain, BrowserWindow } from 'electron';
import { logger } from '../../utils/logger';
import DatabaseService from '../../services/database';
import { CompanyService, BulkEnrichmentProgress } from '../../services/company';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { z } from 'zod';
import {
  createSuccessResult,
  createErrorResult,
  IpcErrorCode,
} from '../../utils/ipcErrorHandler';
import { EmbeddingCoordinator } from '../services/EmbeddingCoordinator';

let companyService: CompanyService | null = null;

// Overloaded function signatures for backward compatibility
/* eslint-disable max-lines-per-function, max-lines, complexity, max-depth */
export function registerCompanyServiceHandlers(
  ipcMain: IpcMain,
  db: DatabaseService,
  preInitializedCompanyService?: CompanyService
): string[] {
  logger.info('🏭 Registering company service handlers');

  try {
    // Use pre-initialized service if provided (DI container), otherwise create new instance
    if (preInitializedCompanyService) {
      companyService = preInitializedCompanyService;
      logger.info('✅ Using DI-managed company service');
    } else {
      companyService = new CompanyService(db);
      companyService.initialize();
      logger.info('✅ Company service initialized successfully');
    }
  } catch (error) {
    logger.error('❌ Failed to initialize company service', { error });
    throw error;
  }

  const registeredEvents: string[] = [];

  // ==================== Core CRUD Operations ====================

  // Create company
  const createEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:create',
    async (companyData: any) => {
      logger.info('IPC: company:create called', {
        companyName: companyData?.name,
      });
      const result = await companyService!.create(companyData);
      if (result.success && result.data) {
        // best-effort embedding
        void EmbeddingCoordinator.upsertForCompany(result.data);
      }
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Create Company',
      schema: z
        .object({
          name: z.string().min(1),
          domain: z.string().optional(),
          industry: z.string().optional(),
          website: z.string().optional(),
          description: z.string().optional(),
        })
        .strict(),
    }
  );
  registeredEvents.push(createEvent);

  // Get company by ID
  const getByIdEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getById',
    async (id: string) => {
      logger.info('IPC: company:getById called', { id });
      const result = await companyService!.getById(id);
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Get Company By ID',
      requiredParams: ['id'],
      schema: z.tuple([z.string().uuid().or(z.string().min(1))]),
    }
  );
  registeredEvents.push(getByIdEvent);

  // Get all companies
  const getAllEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getAll',
    async () => {
      logger.info('IPC: company:getAll called');
      const result = await companyService!.getAll();
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Get All Companies',
    }
  );
  registeredEvents.push(getAllEvent);

  // Get all companies (alias)
  const getAllCompaniesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getAllCompanies',
    async () => {
      logger.info('IPC: company:getAllCompanies called');
      const result = await companyService!.getAll();
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Get All Companies (Alias)',
    }
  );
  registeredEvents.push(getAllCompaniesEvent);

  // Update company
  const updateEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:update',
    async (id: string, updates: any) => {
      logger.info('IPC: company:update called', { id });
      const result = await companyService!.update(id, updates);
      if (result.success && result.data) {
        void EmbeddingCoordinator.upsertForCompany(result.data);
      }
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Update Company',
      requiredParams: ['id', 'updates'],
      schema: z.tuple([
        z.string().uuid().or(z.string().min(1)),
        z
          .object({
            name: z.string().min(1).optional(),
            domain: z.string().optional(),
            industry: z.string().optional(),
            website: z.string().optional(),
            description: z.string().optional(),
          })
          .strict(),
      ]),
    }
  );
  registeredEvents.push(updateEvent);

  // Delete company
  const deleteEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:delete',
    async (id: string) => {
      logger.info('IPC: company:delete called', { id });
      const result = await companyService!.delete(id);
      if (result.success) {
        void EmbeddingCoordinator.removeForCompany(id);
      }
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Delete Company',
      requiredParams: ['id'],
      schema: z.tuple([z.string().uuid().or(z.string().min(1))]),
    }
  );
  registeredEvents.push(deleteEvent);

  // ==================== Company Extraction & Processing ====================

  // Extract company from email
  const extractFromEmailEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:extractFromEmail',
    async (email: string) => {
      logger.info('IPC: company:extractFromEmail called', {
        email: email?.substring(0, 20) + '...',
      });
      const result = await companyService!.extractFromEmail(email);
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Extract Company from Email',
      requiredParams: ['email'],
      schema: z.tuple([z.string().email()]),
    }
  );
  registeredEvents.push(extractFromEmailEvent);

  // Extract company from email signature
  const extractFromEmailSignatureEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:extractFromEmailSignature',
    async (signature: string, email: string) => {
      logger.info('IPC: company:extractFromEmailSignature called');
      const result = await companyService!.extractFromEmailSignature(
        signature,
        email
      );
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Extract Company from Email Signature',
      requiredParams: ['signature', 'email'],
      schema: z.tuple([z.string().min(1), z.string().email()]),
    }
  );
  registeredEvents.push(extractFromEmailSignatureEvent);

  // Process all contacts
  const processAllContactsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:processAllContacts',
    async () => {
      logger.info('IPC: company:processAllContacts called');
      const result = await companyService!.processAllContacts();
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Process All Contacts',
    }
  );
  registeredEvents.push(processAllContactsEvent);

  // Extract companies from contacts for review
  const extractCompaniesForReviewEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:extractCompaniesForReview',
    async () => {
      logger.info('IPC: company:extractCompaniesForReview called');

      try {
        // Get the extraction service from the services
        const serviceManager = await import('../serviceManager').then((m) =>
          m.getServices()
        );
        const companyExtractionService =
          serviceManager.companyExtractionService;

        if (!companyExtractionService) {
          return createErrorResult(
            'Company extraction service not available',
            IpcErrorCode.SERVICE_UNAVAILABLE,
            'Company Extraction'
          );
        }

        // Use the CompanyExtractionService's new extractCompaniesForReview method
        const extractionResult =
          await companyExtractionService.extractCompaniesForReview();

        if (!extractionResult.success || !extractionResult.data) {
          return createErrorResult(
            extractionResult.error || 'Failed to extract companies for review',
            IpcErrorCode.INTERNAL_ERROR,
            'Company Extraction'
          );
        }

        const { potentialCompanies, summary } = extractionResult.data;

        logger.info('Company extraction for review completed', {
          potentialCompaniesCount: potentialCompanies.length,
          summary,
        });

        return createSuccessResult({
          extractedCompanies: potentialCompanies,
          summary,
        });
      } catch (error) {
        logger.error('Company extraction for review failed:', error as any);
        return createErrorResult(
          `Company extraction failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          IpcErrorCode.INTERNAL_ERROR,
          'Company Extraction'
        );
      }
    },
    {
      context: 'Company Service',
      operation: 'Extract Companies for Review',
    }
  );
  registeredEvents.push(extractCompaniesForReviewEvent);

  // Batch create selected companies
  const batchCreateCompaniesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:batchCreateCompanies',
    async (companiesToCreate: any[]) => {
      logger.info('IPC: company:batchCreateCompanies called', {
        companyCount: companiesToCreate?.length || 0,
      });

      if (!Array.isArray(companiesToCreate) || companiesToCreate.length === 0) {
        return createErrorResult(
          'No companies provided for creation',
          IpcErrorCode.VALIDATION_ERROR,
          'Batch Company Creation'
        );
      }

      try {
        const results = {
          created: 0,
          errors: [] as string[],
          createdCompanies: [] as any[],
        };

        // Process companies one by one to handle errors gracefully
        for (const companyData of companiesToCreate) {
          try {
            const createResult = await companyService!.create({
              name: companyData.name,
              domain: companyData.domain,
              website: companyData.website,
              confidence_score: companyData.confidence_score,
            });

            if (createResult.success && createResult.data) {
              results.created++;
              results.createdCompanies.push(createResult.data);

              // Link to source contact if provided
              if (companyData.sourceContact?.id) {
                try {
                  await companyService!.linkContactToCompany(
                    companyData.sourceContact.id,
                    createResult.data.id,
                    {
                      role: companyData.sourceContact.title,
                      is_primary: true,
                      detection_method: 'email_domain',
                    }
                  );
                } catch (linkError) {
                  logger.warn('Failed to link contact to company', {
                    contactId: companyData.sourceContact.id,
                    companyId: createResult.data.id,
                    error: linkError,
                  });
                }
              }

              // Best-effort embedding
              void EmbeddingCoordinator.upsertForCompany(createResult.data);
            } else {
              results.errors.push(
                `Failed to create ${companyData.name}: ${createResult.error}`
              );
            }
          } catch (error) {
            results.errors.push(
              `Error creating ${companyData.name}: ${error instanceof Error ? error.message : 'Unknown error'}`
            );
          }
        }

        logger.info('Batch company creation completed', results);

        return createSuccessResult(results);
      } catch (error) {
        logger.error('Batch company creation failed:', error as any);
        return createErrorResult(
          `Batch company creation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          IpcErrorCode.INTERNAL_ERROR,
          'Batch Company Creation'
        );
      }
    },
    {
      context: 'Company Service',
      operation: 'Batch Create Companies',
      schema: z.tuple([
        z.array(
          z.object({
            name: z.string().min(1),
            domain: z.string().optional(),
            website: z.string().optional(),
            confidence_score: z.number().optional(),
            sourceContact: z
              .object({
                id: z.string(),
                name: z.string().optional(),
                email: z.string().optional(),
                title: z.string().optional(),
              })
              .optional(),
          })
        ),
      ]),
    }
  );
  registeredEvents.push(batchCreateCompaniesEvent);

  // ==================== Duplicate Detection & Merging ====================

  // Find duplicates
  const findDuplicatesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:findDuplicates',
    async (companyData?: any) => {
      logger.info('IPC: company:findDuplicates called');
      const result = await companyService!.findDuplicates(companyData);
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Find Duplicate Companies',
      schema: z.tuple([z.record(z.string(), z.any()).optional()]),
    }
  );
  registeredEvents.push(findDuplicatesEvent);

  // Find duplicates with backend-driven merge decision
  const findDuplicatesWithDecisionEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:findDuplicatesWithDecision',
    async (companyData: any, options: any = {}) => {
      logger.info('IPC: company:findDuplicatesWithDecision called', {
        companyName: companyData?.name,
        backgroundMode: options.backgroundMode,
      });

      try {
        // Get the deduplication service from the services
        const services = await import('../serviceManager').then((m) =>
          m.getServices()
        );
        const companyDeduplicationService =
          services.companyDeduplicationService;

        if (!companyDeduplicationService) {
          return createErrorResult(
            'Company deduplication service not available',
            IpcErrorCode.SERVICE_UNAVAILABLE,
            'Company Duplicate Detection'
          );
        }

        const result =
          await companyDeduplicationService.findDuplicatesWithDecision(
            companyData,
            options
          );

        logger.info('Company duplicates with decision check completed:', {
          hasDuplicates: result.success ? result.data?.hasDuplicates : false,
          confidence: result.success ? result.data?.confidence : 0,
          recommendedAction: result.success
            ? result.data?.recommendedAction
            : 'error',
          shouldShowMergeScreen: result.success
            ? result.data?.shouldShowMergeScreen
            : false,
        });

        return result.success
          ? createSuccessResult(result.data)
          : createErrorResult(result.error);
      } catch (error) {
        logger.error(
          'Company duplicate detection with decision failed:',
          error as any
        );
        return createErrorResult(
          `Company duplicate detection failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          IpcErrorCode.INTERNAL_ERROR,
          'Company Duplicate Detection'
        );
      }
    },
    {
      context: 'Company Service',
      operation: 'Find Duplicate Companies with Decision',
      schema: z.tuple([
        z.record(z.string(), z.any()),
        z.record(z.string(), z.any()).optional(),
      ]),
    }
  );
  registeredEvents.push(findDuplicatesWithDecisionEvent);

  // Get merge preview
  const getMergePreviewEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getMergePreview',
    async (primaryId: string, duplicateId: string) => {
      logger.info('IPC: company:getMergePreview called', {
        primaryId,
        duplicateId,
      });
      const result = await companyService!.getMergePreview(
        primaryId,
        duplicateId
      );
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Get Merge Preview',
      requiredParams: ['primaryId', 'duplicateId'],
      schema: z.tuple([
        z.string().uuid().or(z.string().min(1)),
        z.string().uuid().or(z.string().min(1)),
      ]),
    }
  );
  registeredEvents.push(getMergePreviewEvent);

  // Merge duplicates
  const mergeDuplicatesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:mergeDuplicates',
    async (primaryId: string, duplicateId: string, mergeOptions?: any) => {
      logger.info('IPC: company:mergeDuplicates called', {
        primaryId,
        duplicateId,
      });
      const result = await companyService!.mergeDuplicates(
        primaryId,
        duplicateId,
        mergeOptions
      );
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Merge Duplicate Companies',
      requiredParams: ['primaryId', 'duplicateId'],
      schema: z.tuple([
        z.string().uuid().or(z.string().min(1)),
        z.string().uuid().or(z.string().min(1)),
        z.record(z.string(), z.any()).optional(),
      ]),
    }
  );
  registeredEvents.push(mergeDuplicatesEvent);

  // ==================== AI Enhancement ====================

  // Enhance with AI
  const enhanceWithAIEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:enhanceWithAI',
    async (companyId: string) => {
      logger.info('IPC: company:enhanceWithAI called', { companyId });
      const result = await companyService!.enhanceWithAI(companyId);
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Enhance Company with AI',
      requiredParams: ['companyId'],
      schema: z.tuple([z.string().uuid().or(z.string().min(1))]),
    }
  );
  registeredEvents.push(enhanceWithAIEvent);

  // Classify industry
  const classifyIndustryEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:classifyIndustry',
    async (companyId: string) => {
      logger.info('IPC: company:classifyIndustry called', { companyId });
      const result = await companyService!.classifyIndustry(companyId);
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Classify Company Industry',
      requiredParams: ['companyId'],
      schema: z.tuple([z.string().uuid().or(z.string().min(1))]),
    }
  );
  registeredEvents.push(classifyIndustryEvent);

  // Verify manually
  const verifyManuallyEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:verifyManually',
    async (companyId: string, verificationData: any) => {
      logger.info('IPC: company:verifyManually called', { companyId });
      const result = await companyService!.verifyManually(
        companyId,
        verificationData
      );
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Verify Company Manually',
      requiredParams: ['companyId', 'verificationData'],
      schema: z.tuple([
        z.string().uuid().or(z.string().min(1)),
        z.record(z.string(), z.any()),
      ]),
    }
  );
  registeredEvents.push(verifyManuallyEvent);

  // Bulk enrichment
  const bulkEnrichmentEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:bulkEnrichment',
    async (companyIds?: string[]) => {
      logger.info('IPC: company:bulkEnrichment called', {
        companyCount: companyIds?.length || 'all',
      });

      const result = await companyService!.bulkEnrichment(
        companyIds,
        (progress: BulkEnrichmentProgress) => {
          // Send progress updates to renderer via BrowserWindow if available
          const mainWindow = BrowserWindow.getAllWindows()[0];
          if (mainWindow) {
            mainWindow.webContents.send(
              'company:bulkEnrichmentProgress',
              progress
            );
          }
        }
      );

      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Bulk Company Enrichment',
    }
  );
  registeredEvents.push(bulkEnrichmentEvent);

  // ==================== Analytics & Insights ====================

  // Note: getStats method not available in CompanyService - removed

  // Get industry distribution
  const getIndustryDistributionEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getIndustryDistribution',
    async () => {
      logger.info('IPC: company:getIndustryDistribution called');
      const result = await companyService!.getIndustryDistribution();
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Get Industry Distribution',
    }
  );
  registeredEvents.push(getIndustryDistributionEvent);

  // Get portfolio analysis
  const getPortfolioAnalysisEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getPortfolioAnalysis',
    async () => {
      logger.info('IPC: company:getPortfolioAnalysis called');
      const result = await companyService!.getPortfolioAnalysis();
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Get Portfolio Analysis',
    }
  );
  registeredEvents.push(getPortfolioAnalysisEvent);

  // Get company insights
  const getCompanyInsightsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getCompanyInsights',
    async (companyId: string) => {
      logger.info('IPC: company:getCompanyInsights called', { companyId });
      const result = await companyService!.getCompanyInsights(companyId);
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Get Company Insights',
      requiredParams: ['companyId'],
      schema: z.tuple([z.string().uuid().or(z.string().min(1))]),
    }
  );
  registeredEvents.push(getCompanyInsightsEvent);

  // ==================== Contact-Company Relations ====================

  // Link contact to company
  const linkContactToCompanyEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:linkContactToCompany',
    async (contactId: string, companyId: string, employmentData?: any) => {
      logger.info('IPC: company:linkContactToCompany called', {
        contactId,
        companyId,
      });
      const result = await companyService!.linkContactToCompany(
        contactId,
        companyId,
        employmentData
      );
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Link Contact to Company',
      requiredParams: ['contactId', 'companyId'],
      schema: z.tuple([
        z.string().uuid().or(z.string().min(1)),
        z.string().uuid().or(z.string().min(1)),
        z.record(z.string(), z.any()).optional(),
      ]),
    }
  );
  registeredEvents.push(linkContactToCompanyEvent);

  // Get contact companies
  const getContactCompaniesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getContactCompanies',
    async (contactId: string) => {
      logger.info('IPC: company:getContactCompanies called', { contactId });
      const result = await companyService!.getContactCompanies(contactId);
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Get Contact Companies',
      requiredParams: ['contactId'],
      schema: z.tuple([z.string().uuid().or(z.string().min(1))]),
    }
  );
  registeredEvents.push(getContactCompaniesEvent);

  // ==================== Validation ====================

  // Validate company
  const validateCompanyEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:validateCompany',
    async (companyData: any) => {
      logger.info('IPC: company:validateCompany called');
      const result = await companyService!.validateCompany(companyData);
      return result.success
        ? createSuccessResult(result.data)
        : createErrorResult(result.error);
    },
    {
      context: 'Company Service',
      operation: 'Validate Company Data',
      requiredParams: ['companyData'],
      schema: z
        .object({
          name: z.string().min(1).optional(),
          domain: z.string().optional(),
          industry: z.string().optional(),
          website: z.string().optional(),
          description: z.string().optional(),
        })
        .strict(),
    }
  );
  registeredEvents.push(validateCompanyEvent);

  logger.info('✅ Company service handlers registered successfully', {
    eventCount: registeredEvents.length,
    events: registeredEvents,
  });

  return registeredEvents;
}

export function unregisterCompanyServiceHandlers(ipcMain: IpcMain) {
  logger.info('🧹 Unregistering company service handlers');

  // List of all company service events
  const companyEvents = [
    'company:create',
    'company:getById',
    'company:getAll',
    'company:getAllCompanies',
    'company:update',
    'company:delete',
    'company:extractFromEmail',
    'company:extractFromEmailSignature',
    'company:processAllContacts',
    'company:extractCompaniesForReview',
    'company:batchCreateCompanies',
    'company:findDuplicates',
    'company:findDuplicatesWithDecision',
    'company:getMergePreview',
    'company:mergeDuplicates',
    'company:enhanceWithAI',
    'company:classifyIndustry',
    'company:verifyManually',
    'company:bulkEnrichment',
    'company:getIndustryDistribution',
    'company:getPortfolioAnalysis',
    'company:getCompanyInsights',
    'company:linkContactToCompany',
    'company:getContactCompanies',
    'company:validateCompany',
  ];

  companyEvents.forEach((event) => {
    ipcMain.removeAllListeners(event);
  });

  logger.info('✅ Company service handlers unregistered successfully');
}
