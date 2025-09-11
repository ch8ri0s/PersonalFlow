import { ipcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { UnifiedHandlerFactory } from '../../utils/UnifiedHandlerFactory';
import { logger } from '../../utils/logger';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import DatabaseService from '../../services/database';
import { CompanyIntelligenceCoordinator } from '../../services/company/CompanyIntelligenceCoordinator';
import { CompanyEnrichmentQueue } from '../../services/company/CompanyEnrichmentQueue';
import { CompanyDeduplicationService } from '../../services/company/CompanyDeduplicationService';
import { CompanyEntityMixin } from '../../services/company/CompanyEntityMixin';

let registeredEvents: Array<() => void> = [];
let intelligenceCoordinator: CompanyIntelligenceCoordinator | null = null;
let enrichmentQueue: CompanyEnrichmentQueue | null = null;
let deduplicationService: CompanyDeduplicationService | null = null;
let companyEntityHelper = new CompanyEntityMixin();

/**
 * Initialize company intelligence services and handlers
 */
export async function initializeCompanyIntelligenceHandlers(db: DatabaseService): Promise<void> {
  try {
    // Initialize services
    intelligenceCoordinator = new CompanyIntelligenceCoordinator(db);
    await intelligenceCoordinator.initialize();

    enrichmentQueue = new CompanyEnrichmentQueue(db);
    await enrichmentQueue.initialize();

    deduplicationService = new CompanyDeduplicationService(db);
    await deduplicationService.initialize();

    // Set up progress event forwarding to renderer
    if (enrichmentQueue) {
      enrichmentQueue.onProgress((progress) => {
        // Forward progress to all renderer windows
        const allWindows = require('electron').BrowserWindow.getAllWindows();
        allWindows.forEach((window) => {
          window.webContents.send('company-intelligence-progress', progress);
        });
      });

      enrichmentQueue.onJobComplete((result) => {
        // Forward completion to all renderer windows
        const allWindows = require('electron').BrowserWindow.getAllWindows();
        allWindows.forEach((window) => {
          window.webContents.send('company-intelligence-complete', result);
        });
      });
    }

    // Register IPC handlers
    await registerHandlers();
    
    logger.info('Company intelligence handlers initialized successfully');
  } catch (error) {
    logger.error('Failed to initialize company intelligence handlers', { error });
    throw error;
  }
}

/**
 * Clean up handlers and services
 */
export async function cleanupCompanyIntelligenceHandlers(): Promise<void> {
  // Remove all registered event handlers
  registeredEvents.forEach(cleanup => cleanup());
  registeredEvents = [];

  // Shutdown services
  if (intelligenceCoordinator) {
    await intelligenceCoordinator.shutdown();
    intelligenceCoordinator = null;
  }

  if (enrichmentQueue) {
    await enrichmentQueue.shutdown();
    enrichmentQueue = null;
  }

  if (deduplicationService) {
    await deduplicationService.shutdown();
    deduplicationService = null;
  }

  logger.info('Company intelligence handlers cleaned up');
}

/**
 * Register all company intelligence IPC handlers
 */
async function registerHandlers(): Promise<void> {
  // ================= Bulk Enrichment Handlers =================
  
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:enqueueBulkEnrichment',
      async (event: IpcMainInvokeEvent, { companyIds, options }: {
        companyIds: string[];
        options?: {
          priority?: number;
          batchSize?: number;
          includeDeduplication?: boolean;
          callbackChannel?: string;
          webhookUrl?: string;
        };
      }) => {
        if (!enrichmentQueue) {
          return createErrorResult(
            new Error('Enrichment queue not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:enqueueBulkEnrichment'
          );
        }

        try {
          const result = await enrichmentQueue.enqueueBulkEnrichment(companyIds, {
            priority: options?.priority,
            batchSize: options?.batchSize,
            includeDeduplication: options?.includeDeduplication,
            callbackChannel: options?.callbackChannel,
            webhookUrl: options?.webhookUrl
          });

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to enqueue bulk enrichment'),
              IpcErrorCode.OPERATION_FAILED,
              'company:enqueueBulkEnrichment'
            );
          }

          logger.info('Bulk enrichment job enqueued via IPC', {
            jobId: result.data,
            companyCount: companyIds.length
          });

          return createSuccessResult(result.data, 'Bulk enrichment job enqueued successfully');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:enqueueBulkEnrichment');
        }
      },
      {
        rateLimiting: true,
        validation: (data) => {
          if (!data.companyIds || !Array.isArray(data.companyIds) || data.companyIds.length === 0) {
            throw new Error('companyIds array is required and must not be empty');
          }
          return true;
        }
      }
    )
  );

  // ================= Company Extraction Handlers =================
  
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:enqueueCompanyExtraction',
      async (event: IpcMainInvokeEvent, { contactIds, options }: {
        contactIds: string[];
        options?: {
          priority?: number;
          batchSize?: number;
          callbackChannel?: string;
          webhookUrl?: string;
        };
      }) => {
        if (!enrichmentQueue) {
          return createErrorResult(
            new Error('Enrichment queue not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:enqueueCompanyExtraction'
          );
        }

        try {
          const result = await enrichmentQueue.enqueueCompanyExtraction(contactIds, {
            priority: options?.priority,
            batchSize: options?.batchSize,
            callbackChannel: options?.callbackChannel,
            webhookUrl: options?.webhookUrl
          });

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to enqueue company extraction'),
              IpcErrorCode.OPERATION_FAILED,
              'company:enqueueCompanyExtraction'
            );
          }

          logger.info('Company extraction job enqueued via IPC', {
            jobId: result.data,
            contactCount: contactIds.length
          });

          return createSuccessResult(result.data, 'Company extraction job enqueued successfully');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:enqueueCompanyExtraction');
        }
      },
      {
        rateLimiting: true,
        validation: (data) => {
          if (!data.contactIds || !Array.isArray(data.contactIds) || data.contactIds.length === 0) {
            throw new Error('contactIds array is required and must not be empty');
          }
          return true;
        }
      }
    )
  );

  // ================= Deduplication Handlers =================
  
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:enqueueDeduplicationScan',
      async (event: IpcMainInvokeEvent, { options }: {
        options?: {
          priority?: number;
          confidenceThreshold?: number;
          callbackChannel?: string;
          webhookUrl?: string;
        };
      }) => {
        if (!enrichmentQueue) {
          return createErrorResult(
            new Error('Enrichment queue not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:enqueueDeduplicationScan'
          );
        }

        try {
          const result = await enrichmentQueue.enqueueDeduplicationScan({
            priority: options?.priority,
            confidenceThreshold: options?.confidenceThreshold,
            callbackChannel: options?.callbackChannel,
            webhookUrl: options?.webhookUrl
          });

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to enqueue deduplication scan'),
              IpcErrorCode.OPERATION_FAILED,
              'company:enqueueDeduplicationScan'
            );
          }

          logger.info('Deduplication scan job enqueued via IPC', {
            jobId: result.data
          });

          return createSuccessResult(result.data, 'Deduplication scan job enqueued successfully');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:enqueueDeduplicationScan');
        }
      },
      { rateLimiting: true }
    )
  );

  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:findDuplicates',
      async (event: IpcMainInvokeEvent, { companyId, options }: {
        companyId: string;
        options?: {
          threshold?: number;
          maxResults?: number;
          includeVectorSimilarity?: boolean;
        };
      }) => {
        if (!deduplicationService) {
          return createErrorResult(
            new Error('Deduplication service not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:findDuplicates'
          );
        }

        try {
          // First get the company data
          const companyEntity = await (deduplicationService as any).db.dbGet(
            'SELECT * FROM entities WHERE id = ? AND type = \'company\'',
            [companyId]
          );

          if (!companyEntity) {
            return createErrorResult(
              new Error('Company not found'),
              IpcErrorCode.NOT_FOUND,
              'company:findDuplicates'
            );
          }

          const company = companyEntityHelper['entityToCompany'](companyEntity);
          if (!company) {
            return createErrorResult(
              new Error('Invalid company data'),
              IpcErrorCode.VALIDATION_ERROR,
              'company:findDuplicates'
            );
          }

          const result = await deduplicationService.findPotentialDuplicates(company, {
            threshold: options?.threshold || 0.7,
            maxResults: options?.maxResults || 20,
            includeVectorSimilarity: options?.includeVectorSimilarity !== false
          });

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to find duplicates'),
              IpcErrorCode.OPERATION_FAILED,
              'company:findDuplicates'
            );
          }

          return createSuccessResult(result.data, 'Duplicate search completed');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:findDuplicates');
        }
      },
      {
        rateLimiting: true,
        validation: (data) => {
          if (!data.companyId || typeof data.companyId !== 'string') {
            throw new Error('companyId is required and must be a string');
          }
          return true;
        }
      }
    )
  );

  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:previewMerge',
      async (event: IpcMainInvokeEvent, { primaryCompanyId, duplicateCompanyId }: {
        primaryCompanyId: string;
        duplicateCompanyId: string;
      }) => {
        if (!deduplicationService) {
          return createErrorResult(
            new Error('Deduplication service not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:previewMerge'
          );
        }

        try {
          const result = await deduplicationService.previewMerge(primaryCompanyId, duplicateCompanyId);

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to preview merge'),
              IpcErrorCode.OPERATION_FAILED,
              'company:previewMerge'
            );
          }

          return createSuccessResult(result.data, 'Merge preview generated');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:previewMerge');
        }
      },
      {
        rateLimiting: true,
        validation: (data) => {
          if (!data.primaryCompanyId || !data.duplicateCompanyId) {
            throw new Error('Both primaryCompanyId and duplicateCompanyId are required');
          }
          if (data.primaryCompanyId === data.duplicateCompanyId) {
            throw new Error('Cannot merge company with itself');
          }
          return true;
        }
      }
    )
  );

  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:mergeDuplicates',
      async (event: IpcMainInvokeEvent, { primaryCompanyId, duplicateCompanyId, userDecisions }: {
        primaryCompanyId: string;
        duplicateCompanyId: string;
        userDecisions?: Record<string, any>;
      }) => {
        if (!deduplicationService) {
          return createErrorResult(
            new Error('Deduplication service not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:mergeDuplicates'
          );
        }

        try {
          const result = await deduplicationService.mergeDuplicates(
            primaryCompanyId,
            duplicateCompanyId,
            userDecisions
          );

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to merge duplicates'),
              IpcErrorCode.OPERATION_FAILED,
              'company:mergeDuplicates'
            );
          }

          logger.info('Companies merged via IPC', {
            primaryCompanyId,
            duplicateCompanyId,
            relationshipsTransferred: result.data?.relationshipsTransferred
          });

          return createSuccessResult(result.data, 'Companies merged successfully');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:mergeDuplicates');
        }
      },
      {
        rateLimiting: true,
        validation: (data) => {
          if (!data.primaryCompanyId || !data.duplicateCompanyId) {
            throw new Error('Both primaryCompanyId and duplicateCompanyId are required');
          }
          if (data.primaryCompanyId === data.duplicateCompanyId) {
            throw new Error('Cannot merge company with itself');
          }
          return true;
        }
      }
    )
  );

  // ================= Queue Management Handlers =================
  
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:getJobStatus',
      async (event: IpcMainInvokeEvent, { jobId }: { jobId: string }) => {
        if (!enrichmentQueue) {
          return createErrorResult(
            new Error('Enrichment queue not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:getJobStatus'
          );
        }

        try {
          const result = await enrichmentQueue.getJobStatus(jobId);

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to get job status'),
              IpcErrorCode.OPERATION_FAILED,
              'company:getJobStatus'
            );
          }

          return createSuccessResult(result.data, 'Job status retrieved');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:getJobStatus');
        }
      },
      {
        rateLimiting: true,
        validation: (data) => {
          if (!data.jobId || typeof data.jobId !== 'string') {
            throw new Error('jobId is required and must be a string');
          }
          return true;
        }
      }
    )
  );

  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:cancelJob',
      async (event: IpcMainInvokeEvent, { jobId }: { jobId: string }) => {
        if (!enrichmentQueue) {
          return createErrorResult(
            new Error('Enrichment queue not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:cancelJob'
          );
        }

        try {
          const result = await enrichmentQueue.cancelJob(jobId);

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to cancel job'),
              IpcErrorCode.OPERATION_FAILED,
              'company:cancelJob'
            );
          }

          logger.info('Job cancelled via IPC', { jobId });
          return createSuccessResult(null, 'Job cancelled successfully');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:cancelJob');
        }
      },
      {
        rateLimiting: true,
        validation: (data) => {
          if (!data.jobId || typeof data.jobId !== 'string') {
            throw new Error('jobId is required and must be a string');
          }
          return true;
        }
      }
    )
  );

  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:getActiveJobs',
      async (event: IpcMainInvokeEvent) => {
        if (!enrichmentQueue) {
          return createErrorResult(
            new Error('Enrichment queue not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:getActiveJobs'
          );
        }

        try {
          const result = await enrichmentQueue.getActiveJobs();

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to get active jobs'),
              IpcErrorCode.OPERATION_FAILED,
              'company:getActiveJobs'
            );
          }

          return createSuccessResult(result.data, 'Active jobs retrieved');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:getActiveJobs');
        }
      },
      { rateLimiting: true }
    )
  );

  // ================= Intelligence Coordinator Handlers =================
  
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:triggerComprehensiveRefresh',
      async (event: IpcMainInvokeEvent, { options }: {
        options?: {
          includeExtraction?: boolean;
          includeEnrichment?: boolean;
          includeDeduplication?: boolean;
          priority?: number;
          webhook?: string;
        };
      }) => {
        if (!intelligenceCoordinator) {
          return createErrorResult(
            new Error('Intelligence coordinator not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:triggerComprehensiveRefresh'
          );
        }

        try {
          const result = await intelligenceCoordinator.triggerComprehensiveRefresh({
            source: 'manual_trigger',
            includeExtraction: options?.includeExtraction !== false,
            includeEnrichment: options?.includeEnrichment !== false,
            includeDeduplication: options?.includeDeduplication !== false,
            priority: options?.priority,
            webhook: options?.webhook
          });

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to trigger comprehensive refresh'),
              IpcErrorCode.OPERATION_FAILED,
              'company:triggerComprehensiveRefresh'
            );
          }

          logger.info('Comprehensive refresh triggered via IPC', {
            operationId: result.data
          });

          return createSuccessResult(result.data, 'Comprehensive refresh started');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:triggerComprehensiveRefresh');
        }
      },
      { rateLimiting: true }
    )
  );

  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:getOperationStatus',
      async (event: IpcMainInvokeEvent, { operationId }: { operationId: string }) => {
        if (!intelligenceCoordinator) {
          return createErrorResult(
            new Error('Intelligence coordinator not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:getOperationStatus'
          );
        }

        try {
          const result = await intelligenceCoordinator.getOperationStatus(operationId);

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to get operation status'),
              IpcErrorCode.OPERATION_FAILED,
              'company:getOperationStatus'
            );
          }

          return createSuccessResult(result.data, 'Operation status retrieved');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:getOperationStatus');
        }
      },
      {
        rateLimiting: true,
        validation: (data) => {
          if (!data.operationId || typeof data.operationId !== 'string') {
            throw new Error('operationId is required and must be a string');
          }
          return true;
        }
      }
    )
  );

  // ================= Contact Workflow Integration Handler =================
  
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'company:processContactForExtraction',
      async (event: IpcMainInvokeEvent, { contactId, emailAddress }: {
        contactId: string;
        emailAddress: string;
      }) => {
        if (!intelligenceCoordinator) {
          return createErrorResult(
            new Error('Intelligence coordinator not initialized'),
            IpcErrorCode.SERVICE_NOT_AVAILABLE,
            'company:processContactForExtraction'
          );
        }

        try {
          const result = await intelligenceCoordinator.processContactForCompanyExtraction(
            contactId,
            emailAddress
          );

          if (!result.success) {
            return createErrorResult(
              new Error(result.error || 'Failed to process contact for extraction'),
              IpcErrorCode.OPERATION_FAILED,
              'company:processContactForExtraction'
            );
          }

          return createSuccessResult(result.data, 'Contact processed for company extraction');
        } catch (error) {
          return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:processContactForExtraction');
        }
      },
      {
        rateLimiting: true,
        validation: (data) => {
          if (!data.contactId || !data.emailAddress) {
            throw new Error('Both contactId and emailAddress are required');
          }
          if (!data.emailAddress.includes('@')) {
            throw new Error('emailAddress must be a valid email');
          }
          return true;
        }
      }
    )
  );

  logger.info(`Registered ${registeredEvents.length} company intelligence IPC handlers`);
}

// Legacy compatibility export - maintain backward compatibility with existing code
export function registerCompanyIntelligenceHandlers(ipcMain: any, services: any): void {
  logger.warn('Using legacy registerCompanyIntelligenceHandlers - consider updating to initializeCompanyIntelligenceHandlers');
  // For now, just log the legacy call - the new initialization handles everything
}

export default initializeCompanyIntelligenceHandlers;